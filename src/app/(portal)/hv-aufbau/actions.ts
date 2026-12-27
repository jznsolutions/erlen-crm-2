"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formToObject, fromDbError, fromZodError, type ActionResult } from "@/lib/actions";
import { parseEuroToCents } from "@/lib/format";
import { checkbox, email, optionalText, phone, uuid } from "@/lib/validation";

// Die Berechtigung prüft jede dieser Datenbankfunktionen selbst (private.recruiting_require).
type Db = Awaited<ReturnType<typeof createClient>>;

async function run(call: (db: Db) => PromiseLike<{ error: { message: string; code?: string } | null }>, message?: string): Promise<ActionResult> {
  await requireUser();
  const { error } = await call(await createClient());
  if (error) return fromDbError(error);
  revalidatePath("/hv-aufbau");
  return { ok: true, message };
}
const invalid: ActionResult = { ok: false, error: "Ungültige Eingabe" };

export async function setStepStatus(id: string, status: "offen" | "erledigt"): Promise<ActionResult> {
  const p = z.object({ id: uuid, status: z.enum(["offen", "erledigt"]) }).safeParse({ id, status });
  if (!p.success) return invalid;
  return run((db) => db.rpc("recruiting_step_status", { p_id: p.data.id, p_status: p.data.status }), p.data.status === "erledigt" ? "Erledigt." : "Wieder offen.");
}

export async function decideBudget(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const p = z.object({ id: uuid, decision: z.enum(["ja", "nein"]) }).safeParse(formToObject(fd));
  if (!p.success) return invalid;
  const yes = p.data.decision === "ja";
  return run((db) => db.rpc("recruiting_budget_decide", { p_id: p.data.id, p_approve: yes }), yes ? "Ausgabe freigegeben." : "Ausgabe abgelehnt.");
}

export async function setSpent(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = uuid.safeParse(fd.get("id"));
  const cents = parseEuroToCents(String(fd.get("amount") ?? ""));
  if (!id.success || cents === null || cents < 0 || cents > 100_000_000) return { ok: false, error: "Bitte einen Betrag eingeben, z. B. 12,99" };
  return run((db) => db.rpc("recruiting_budget_spent", { p_id: id.data, p_cents: cents }), "Ausgabe eingetragen.");
}

export async function addApplicant(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const p = z
    .object({
      full_name: z.string({ message: "Pflichtfeld" }).trim().min(2, "Bitte den Namen eingeben").max(160),
      phone: z.string({ message: "Pflichtfeld" }).pipe(phone),
      email,
      channel: z.string().regex(/^[a-z-]{2,30}$/),
      notes: optionalText(5000),
      consent: checkbox.refine((v) => v, "Ohne Zustimmung bitte nicht eintragen, sondern den Bewerbungslink schicken"),
    })
    .safeParse(formToObject(fd));
  if (!p.success) return fromZodError(p.error);
  const d = p.data;
  const result = await run(
    (db) => db.rpc("recruiting_applicant_add", { p_name: d.full_name, p_phone: d.phone, p_email: d.email, p_channel: d.channel, p_note: d.notes ?? "" }),
    "Bewerber eingetragen.",
  );
  revalidatePath("/bewerber");
  return result;
}

export async function setApplicantChannel(id: string, channel: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success || !/^[a-z-]{2,30}$/.test(channel)) return invalid;
  return run((db) => db.rpc("recruiting_applicant_channel", { p_id: id, p_channel: channel }), "Kanal geändert.");
}

export async function setStage(id: string, stage: "gespraech" | "vertrag" | "gestartet", reached: boolean): Promise<ActionResult> {
  const p = z.object({ id: uuid, stage: z.enum(["gespraech", "vertrag", "gestartet"]), reached: z.boolean() }).safeParse({ id, stage, reached });
  if (!p.success) return invalid;
  return run((db) => db.rpc("recruiting_stage_set", { p_id: p.data.id, p_stage: p.data.stage, p_reached: p.data.reached }));
}
