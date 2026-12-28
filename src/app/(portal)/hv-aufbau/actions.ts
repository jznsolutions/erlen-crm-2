"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formToObject, fromDbError, fromZodError, type ActionResult } from "@/lib/actions";
import { parseEuroToCents } from "@/lib/format";
import { addToCalendar } from "@/lib/calendar";
import { getBookingSettings } from "@/lib/booking";
import { berlinLocalToUtc } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkbox, email, intRange, isoDate, optionalText, phone, uuid } from "@/lib/validation";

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

export async function setStage(id: string, stage: "gespraech" | "gestartet", reached: boolean): Promise<ActionResult> {
  const p = z.object({ id: uuid, stage: z.enum(["gespraech", "gestartet"]), reached: z.boolean() }).safeParse({ id, stage, reached });
  if (!p.success) return invalid;
  return run((db) => db.rpc("recruiting_stage_set", { p_id: p.data.id, p_stage: p.data.stage, p_reached: p.data.reached }));
}

export async function setProbetag(id: string, agreed: boolean): Promise<ActionResult> {
  const p = z.object({ id: uuid, agreed: z.boolean() }).safeParse({ id, agreed });
  if (!p.success) return invalid;
  revalidatePath("/bewerber");
  return run((db) => db.rpc("recruiting_probetag", { p_id: p.data.id, p_agreed: p.data.agreed }));
}

/** Speichert den Termin im CRM und trägt ihn in den verknüpften Kalender ein. */
export async function addAppointment(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireUser();
  const p = z
    .object({
      id: uuid,
      kind: z.enum(["gespraech", "probetag"]),
      date: isoDate,
      time: z.string({ message: "Uhrzeit fehlt" }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Uhrzeit fehlt"),
      minutes: intRange(15, 720),
      note: optionalText(200),
    })
    .safeParse(formToObject(fd));
  if (!p.success) return fromZodError(p.error);
  const d = p.data;
  const start = berlinLocalToUtc(`${d.date}T${d.time}`);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("recruiting_appointment_add", { p_id: d.id, p_kind: d.kind, p_starts_at: start, p_minutes: d.minutes, p_note: d.note ?? "" });
  if (error) return fromDbError(error);
  for (const path of ["/hv-aufbau", "/termine", "/bewerber"]) revalidatePath(path);

  const failed: ActionResult = { ok: true, message: "Termin gespeichert, aber nicht im Kalender. Bitte dort selbst eintragen." };
  try {
    const admin = createAdminClient();
    const { data: b } = await admin.from("bookings").select("ends_at, full_name, phone, email").eq("id", id).single();
    if (!b) return failed;
    const result = await addToCalendar({ id, kind: d.kind, start, end: new Date(b.ends_at).toISOString(), full_name: b.full_name, phone: b.phone, email: b.email, note: d.note }, await getBookingSettings());
    if (result.via === "email") return { ok: true, message: "Termin gespeichert. Der Kalendereintrag kommt per E-Mail." };
    if (!("eventId" in result)) return failed;
    await admin.from("bookings").update({ calendar_event_id: result.eventId }).eq("id", id);
    return { ok: true, message: "Termin gespeichert und im Outlook-Kalender eingetragen." };
  } catch (e) {
    console.error("[hv-aufbau] Kalender", (e as Error).message);
    return failed;
  }
}
