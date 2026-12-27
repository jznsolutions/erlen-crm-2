import { addDays, todayBerlin } from "@/lib/dates";
import type { ApplicantStatus } from "@/lib/applicants";

/** Kanäle, die ein Link auf die Website mitgeben darf: /?quelle=instagram#bewerben
    Jobbörsen fehlen bewusst: Dort melden sich Bewerber direkt, der Kanal wird beim Bewerber gewählt. */
export const LINK_SOURCES = ["instagram", "tiktok", "whatsapp", "facebook"] as const;

export function linkSource(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (LINK_SOURCES as readonly string[]).includes(v) ? v : null;
}

export const STAGES = ["bewerbung", "gespraech", "gestartet"] as const;
export type Stage = (typeof STAGES)[number];

export type Progress = { applicant_id: string | null; stage: string; channel: string; auto: boolean };
export type Goal = { due_on: string; applications: number; interviews: number; started: number };
export type BudgetItem = { month: string | null; status: string; planned_cents: number | null; spent_cents: number; channel: string | null };

export function countStages(progress: Progress[], channel?: string): Record<Stage, number> {
  const out: Record<Stage, number> = { bewerbung: 0, gespraech: 0, gestartet: 0 };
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

/** on = fester Termin statt Frist */
export type NextStep = { text: string; due: string; on?: true };

export type Booking = { kind: string; starts_at: string };

/** Nächster Schritt je Bewerbung nach dem vereinbarten Ablauf (Fristen: docs/HV_AUFBAU.md). bookings aufsteigend sortiert. */
export function nextStep(
  a: { status: ApplicantStatus; created_at: string; updated_at: string; bookings: Booking[] },
  reached: ReadonlySet<string>,
  now: Date = new Date(),
): NextStep | null {
  const changed = todayBerlin(new Date(a.updated_at));
  const day = (b: Booking) => todayBerlin(new Date(b.starts_at));
  const find = (kind: string) => {
    const own = a.bookings.filter((b) => b.kind === kind);
    return { next: own.find((b) => new Date(b.starts_at) > now), last: own.filter((b) => new Date(b.starts_at) <= now).at(-1) };
  };
  if (a.status === "abgelehnt" || reached.has("gestartet")) return null;
  if (a.status === "angenommen") return { text: "Unterlagen und Einarbeitung", due: addDays(changed, 7) };
  if (a.status === "probetag") {
    const probetag = find("probetag");
    if (probetag.next) return { text: "Probetag", due: day(probetag.next), on: true };
    if (probetag.last) return { text: "Zusagen oder absagen", due: addDays(day(probetag.last), 2) };
    return { text: "Termin für den Probetag eintragen", due: addDays(changed, 2) };
  }
  if (reached.has("gespraech")) return { text: "Probetag vereinbaren oder absagen", due: addDays(changed, 2) };
  const talk = find("gespraech");
  if (talk.next) return { text: "Gespräch führen", due: day(talk.next), on: true };
  if (talk.last) return { text: "Hat das Gespräch stattgefunden?", due: day(talk.last) };
  if (a.status === "neu") return { text: "Antworten und Termin anbieten", due: todayBerlin(new Date(a.created_at)) };
  if (a.status === "kontaktiert") return { text: "Nachfassen", due: addDays(changed, 2) };
  return { text: "Gesprächstermin festlegen", due: addDays(changed, 2) };
}
