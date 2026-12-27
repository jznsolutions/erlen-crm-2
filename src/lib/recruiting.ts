import { addDays, todayBerlin } from "@/lib/dates";
import type { ApplicantStatus } from "@/lib/applicants";

/** Kanäle, die ein Link auf die Website mitgeben darf: /?quelle=instagram#bewerben */
export const LINK_SOURCES = ["arbeitsagentur", "instagram", "tiktok", "whatsapp", "facebook", "kleinanzeigen", "indeed"] as const;

export function linkSource(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (LINK_SOURCES as readonly string[]).includes(v) ? v : null;
}

export const STAGES = ["bewerbung", "gespraech", "vertrag", "gestartet"] as const;
export type Stage = (typeof STAGES)[number];

export type Progress = { applicant_id: string | null; stage: string; channel: string; auto: boolean };
export type Goal = { due_on: string; applications: number; interviews: number; contracts: number; started: number };
export type BudgetItem = { month: string | null; status: string; planned_cents: number | null; spent_cents: number; channel: string | null };

export const STAGE_GOAL = { bewerbung: "applications", gespraech: "interviews", vertrag: "contracts", gestartet: "started" } as const;

export const BUDGET_LABELS: Record<string, string> = {
  vorschlag: "Eingeplant",
  angefragt: "Wartet auf dich",
  freigegeben: "Freigegeben",
  abgelehnt: "Abgelehnt",
  kostenlos: "Kostenlos",
  zurueckgestellt: "Zurückgestellt",
  preis_offen: "Preis offen",
};

export function countStages(progress: Progress[], channel?: string): Record<Stage, number> {
  const out: Record<Stage, number> = { bewerbung: 0, gespraech: 0, vertrag: 0, gestartet: 0 };
  for (const p of progress) if ((!channel || p.channel === channel) && p.stage in out) out[p.stage as Stage]++;
  return out;
}

/** Die Etappe, auf die gerade hingearbeitet wird (nach dem letzten Stichtag: die letzte). goals aufsteigend sortiert. */
export function currentGoal(goals: Goal[], today: string): Goal | null {
  return goals.find((g) => g.due_on >= today) ?? goals.at(-1) ?? null;
}

export function monthBudget(items: BudgetItem[], month: string, cap: number) {
  const rows = items.filter((i) => i.month === month);
  const approved = rows.filter((i) => i.status === "freigegeben");
  return {
    approved: approved.reduce((s, i) => s + (i.planned_cents ?? 0), 0),
    spent: rows.reduce((s, i) => s + i.spent_cents, 0),
    // Solange eine freigegebene Ausgabe noch nicht eingetragen ist, zählt der geplante Betrag
    free: cap - rows.reduce((s, i) => s + (i.spent_cents || (i.status === "freigegeben" ? (i.planned_cents ?? 0) : 0)), 0),
  };
}

export type NextStep = { text: string; due: string };

/** Nächster Schritt je Bewerbung nach dem vereinbarten Ablauf (Fristen: docs/HV_AUFBAU.md). */
export function nextStep(
  a: { status: ApplicantStatus; created_at: string; updated_at: string; next_booking: string | null; last_booking: string | null },
  reached: ReadonlySet<string>,
): NextStep | null {
  const changed = todayBerlin(new Date(a.updated_at));
  if (a.status === "abgelehnt" || reached.has("gestartet")) return null;
  if (reached.has("vertrag")) return { text: "Unterlagen und Einarbeitung bis zum ersten Lead", due: addDays(changed, 7) };
  if (reached.has("gespraech")) {
    return a.status === "angenommen" ? { text: "Vertrag und Unterlagen einholen", due: addDays(changed, 7) } : { text: "Zusagen oder absagen", due: addDays(changed, 2) };
  }
  if (a.next_booking) return { text: "Gespräch führen", due: todayBerlin(new Date(a.next_booking)) };
  if (a.last_booking) return { text: "Hat das Gespräch stattgefunden?", due: todayBerlin(new Date(a.last_booking)) };
  if (a.status === "neu") return { text: "Antworten und Termin anbieten", due: todayBerlin(new Date(a.created_at)) };
  if (a.status === "kontaktiert") return { text: "Nachfassen", due: addDays(changed, 2) };
  return { text: "Gesprächstermin festlegen", due: addDays(changed, 2) };
}
