import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getProducts, getProductVariants, getVisibleEmployees } from "@/lib/queries";

export type Tarif = { value: string; label: string; product: string; variant: string | null };
export type Verkaeufer = { id: string; name: string; eon_kennung: string | null };

/** Aktive Glasfaser-Tarife, bei Provisionsstufen je Stufe ein Eintrag. */
export async function getTarife(areaId: string): Promise<Tarif[]> {
  const [products, variants] = await Promise.all([getProducts(), getProductVariants()]);
  return products
    .filter((p) => p.area_id === areaId)
    .flatMap((p) => {
      const own = variants.filter((v) => v.product_id === p.id);
      return own.length
        ? own.map((v) => ({ value: `${p.id}:${v.id}`, label: `${p.name} – ${v.name}`, product: p.id, variant: v.id as string | null }))
        : [{ value: p.id, label: p.name, product: p.id, variant: null }];
    });
}

/** Aktive Personen, die für Glasfaser freigeschaltet sind (nur für die Leitung). */
export async function getVerkaeufer(areaId: string): Promise<Verkaeufer[]> {
  const supabase = await createClient();
  const [employees, { data: areas }, { data: details }] = await Promise.all([
    getVisibleEmployees(),
    supabase.from("user_areas").select("user_id").eq("area_id", areaId),
    supabase.from("employee_details").select("user_id, eon_kennung"),
  ]);
  const ok = new Set((areas ?? []).map((a) => a.user_id));
  const kennung = new Map((details ?? []).map((d) => [d.user_id, d.eon_kennung]));
  return employees
    .filter((e) => e.status === "aktiv" && ok.has(e.id))
    .map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name}`, eon_kennung: kennung.get(e.id) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}
