"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fromDbError, type ActionResult } from "@/lib/actions";
import type { EonAktion } from "@/lib/laufliste";

export type EonErgebnis = { idx: number; aktion: EonAktion; verkaeufer: string | null; hinweis: string | null; kunde: string | null };

export async function eonAbgleich(rows: unknown, buchen: boolean): Promise<{ ok: true; ergebnis: EonErgebnis[] } | { ok: false; error: string }> {
  await requirePermission("laufliste.manage");
  const p = z
    .array(z.object({ vertragsnr: z.string().trim().min(1).max(60), kennung: z.string().trim().max(60), status: z.string().trim().max(120), plz: z.string().trim().max(10), strasse: z.string().trim().max(160), kunde: z.string().trim().max(200) }))
    .min(1)
    .max(2000)
    .safeParse(rows);
  if (!p.success) return { ok: false, error: "Keine gültigen Verträge erkannt." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("eon_abgleich", { p_rows: p.data, p_buchen: buchen });
  if (error) {
    const r = fromDbError(error);
    return { ok: false, error: r.ok ? "Fehler" : r.error };
  }
  if (buchen) revalidatePath("/", "layout");
  return { ok: true, ergebnis: (data ?? []) as EonErgebnis[] };
}

export async function kennungSpeichern(userId: string, kennung: string): Promise<ActionResult> {
  await requirePermission("laufliste.manage");
  const p = z.object({ userId: z.string().uuid(), kennung: z.string().trim().max(60) }).safeParse({ userId, kennung });
  if (!p.success) return { ok: false, error: "Bitte eine Person auswählen." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("eon_kennung_setzen", { p_user: p.data.userId, p_kennung: p.data.kennung });
  if (error) return fromDbError(error);
  revalidatePath("/leistungen/eon-abgleich");
  return { ok: true };
}

export async function nachtragen(raw: unknown): Promise<ActionResult> {
  await requirePermission("laufliste.manage");
  const p = z
    .object({ vertragsnr: z.string().trim().min(1).max(60), user: z.string().uuid(), product: z.string().uuid(), variant: z.string().uuid().nullish(), datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
    .safeParse(raw);
  if (!p.success) return { ok: false, error: "Bitte Person, Tarif und Datum auswählen." };
  const d = p.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("eon_nachtragen", { p_vertragsnr: d.vertragsnr, p_user: d.user, p_product: d.product, p_datum: d.datum, p_variant: d.variant ?? undefined });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true };
}
