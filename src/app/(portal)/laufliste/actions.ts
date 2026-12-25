"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fromDbError, fromZodError, type ActionResult } from "@/lib/actions";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ungültiges Datum");
const optVariant = uuid.nullish();
const name = z.string().trim().max(80, "Ein Name ist zu lang (höchstens 80 Zeichen).");

/** Adressen hochladen (paketweise). Bestehende Zuweisungen, Namen und Verträge bleiben erhalten. */
export async function importAdressen(gebiet: string, rows: unknown): Promise<ActionResult> {
  await requirePermission("laufliste.manage");
  const p = z
    .array(
      z.object({
        ha_id: z.string().trim().min(1).max(60), strasse: z.string().trim().min(1).max(160), plz: z.string().trim().max(10), ort: z.string().trim().max(80),
        lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), daten: z.record(z.string().max(120), z.string().max(500)),
      }),
    )
    .min(1)
    .max(500)
    .safeParse(rows);
  if (!p.success) return { ok: false, error: "Die Datei enthält ungültige Zeilen." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("laufliste_import", { p_gebiet: gebiet, p_rows: p.data });
  return error ? fromDbError(error) : { ok: true, data: { anzahl: data } };
}

export async function zuweisen(ids: string[], userId: string | null): Promise<ActionResult> {
  await requirePermission("laufliste.manage");
  const p = z.object({ ids: z.array(uuid).min(1).max(5000), userId: uuid.nullable() }).safeParse({ ids, userId });
  if (!p.success) return { ok: false, error: "Bitte Adressen und eine Person auswählen." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("laufliste_zuweisen", { p_ids: p.data.ids, p_user: p.data.userId });
  return error ? fromDbError(error) : { ok: true, data: { anzahl: data } };
}

export async function setStatus(id: string, status: string): Promise<ActionResult> {
  await requireUser();
  const p = z.object({ id: uuid, status: z.enum(["offen", "nicht_angetroffen", "erneut", "kein_interesse", "kein_potenzial"]) }).safeParse({ id, status });
  if (!p.success) return { ok: false, error: "Ungültiger Status." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("laufliste_status", { p_id: p.data.id, p_status: p.data.status });
  return error ? fromDbError(error) : { ok: true };
}

export async function saveNamen(id: string, namen: Record<string, { vorname: string; nachname: string }>): Promise<ActionResult> {
  await requireUser();
  const p = z.object({ id: uuid, namen: z.record(z.string().regex(/^\d{1,3}$/), z.object({ vorname: name, nachname: name })) }).safeParse({ id, namen });
  if (!p.success) return { ok: false, error: "Ein Name ist zu lang (höchstens 80 Zeichen)." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("laufliste_namen", { p_id: p.data.id, p_namen: p.data.namen });
  return error ? fromDbError(error) : { ok: true };
}

export async function vertragMelden(raw: unknown): Promise<ActionResult> {
  await requireUser();
  const p = z
    .object({ id: uuid, einheiten: z.array(z.number().int().min(1).max(200)).min(1, "Bitte eine Wohneinheit auswählen."), product: uuid, variant: optVariant, datum: isoDate, user: uuid.nullish() })
    .safeParse(raw);
  if (!p.success) return fromZodError(p.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("laufliste_vertrag_melden", {
    p_id: p.data.id, p_einheiten: p.data.einheiten, p_product: p.data.product, p_variant: p.data.variant ?? undefined, p_datum: p.data.datum, p_user: p.data.user ?? undefined,
  });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true, data: { anzahl: data } };
}

export async function vertragZurueck(id: string, nr: number): Promise<ActionResult> {
  await requireUser();
  const p = z.object({ id: uuid, nr: z.number().int().min(1).max(200) }).safeParse({ id, nr });
  if (!p.success) return { ok: false, error: "Ungültige Eingabe." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("laufliste_vertrag_zurueck", { p_id: p.data.id, p_nr: p.data.nr });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function schnellmeldung(raw: unknown): Promise<ActionResult> {
  await requireUser();
  const p = z
    .object({
      strasse: z.string().trim().min(3, "Bitte Straße und Hausnummer angeben.").max(120), plz: z.string().trim().regex(/^\d{5}$/, "Bitte eine gültige PLZ angeben."),
      ort: z.string().trim().min(2, "Bitte den Ort angeben.").max(80), namen: z.array(z.object({ vorname: name.min(1, "Bitte je Vertrag den Vornamen angeben."), nachname: name.min(1, "Bitte je Vertrag den Nachnamen angeben.") })).min(1).max(20),
      product: uuid, variant: optVariant, datum: isoDate,
    })
    .safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Bitte prüfe die Eingaben." };
  const d = p.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("laufliste_schnellmeldung", {
    p_strasse: d.strasse, p_plz: d.plz, p_ort: d.ort, p_namen: d.namen, p_product: d.product, p_variant: d.variant ?? undefined, p_datum: d.datum,
  });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true };
}
