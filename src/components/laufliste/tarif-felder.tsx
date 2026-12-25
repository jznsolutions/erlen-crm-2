"use client";
import { Field, Input, Select } from "@/components/ui/input";
import type { Tarif } from "@/lib/laufliste-queries";

const KEY = "erlen-laufliste-tarif";
/** Zuletzt benutzter Tarif, sonst der erste. */
export function startTarif(tarife: Tarif[]): string {
  let last: string | null = null;
  try {
    last = localStorage.getItem(KEY);
  } catch {
    // Speicher gesperrt (z. B. privater Modus)
  }
  return tarife.find((t) => t.value === last)?.value ?? tarife[0]?.value ?? "";
}
export function merkeTarif(value: string) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // nicht wichtig
  }
}

export function TarifFelder({ id, tarife, tarif, setTarif, datum, setDatum, today }: {
  id: string; tarife: Tarif[]; tarif: string; setTarif: (v: string) => void; datum: string; setDatum: (v: string) => void; today: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Tarif" htmlFor={`${id}-tarif`}>
        <Select id={`${id}-tarif`} value={tarif} onChange={(e) => setTarif(e.target.value)}>
          {tarife.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Select>
      </Field>
      <Field label="Unterschrieben am" htmlFor={`${id}-datum`}>
        <Input id={`${id}-datum`} type="date" value={datum} max={today} onChange={(e) => setDatum(e.target.value)} />
      </Field>
    </div>
  );
}
