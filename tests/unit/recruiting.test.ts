import { describe, expect, it } from "vitest";
import { countStages, currentGoal, linkSource, monthBudget, nextStep } from "@/lib/recruiting";

const goal = (due_on: string) => ({ due_on, applications: 1, interviews: 1, started: 1 });
const goals = [goal("2027-01-25"), goal("2027-02-28"), goal("2027-03-31")];

describe("HV-Aufbau", () => {
  it("nimmt nur bekannte Kanäle aus dem Link", () => {
    expect(linkSource(" Instagram ")).toBe("instagram");
    for (const v of ["kleinanzeigen", "indeed", "arbeitsagentur", "empfehlung", "terminbuchung", "<script>", "", null, undefined, 5]) expect(linkSource(v)).toBeNull();
  });

  it("wählt die laufende Etappe, am Stichtag selbst noch die alte", () => {
    expect(currentGoal(goals, "2026-12-27")?.due_on).toBe("2027-01-25");
    expect(currentGoal(goals, "2027-01-25")?.due_on).toBe("2027-01-25");
    expect(currentGoal(goals, "2027-01-26")?.due_on).toBe("2027-02-28");
    expect(currentGoal(goals, "2027-05-01")?.due_on).toBe("2027-03-31");
    expect(currentGoal([], "2027-05-01")).toBeNull();
  });

  it("zählt Schritte je Kanal", () => {
    const p = [
      { applicant_id: "a", stage: "bewerbung", channel: "indeed", auto: true },
      { applicant_id: null, stage: "bewerbung", channel: "tiktok", auto: true },
      { applicant_id: "a", stage: "gespraech", channel: "indeed", auto: false },
    ];
    expect(countStages(p)).toEqual({ bewerbung: 2, gespraech: 1, gestartet: 0 });
    expect(countStages(p, "indeed").bewerbung).toBe(1);
  });

  it("rechnet mit dem geplanten Betrag, bis der bezahlte eingetragen ist", () => {
    const item = (status: string, planned_cents: number, spent_cents = 0, month = "2027-01-01") => ({ month, status, planned_cents, spent_cents, channel: null });
    expect(monthBudget([item("freigegeben", 2649), item("vorschlag", 2351), item("freigegeben", 900, 0, "2027-02-01")], "2027-01-01", 5000)).toEqual({ approved: 2649, spent: 0, free: 2351 });
    expect(monthBudget([item("freigegeben", 2649, 1299)], "2027-01-01", 5000)).toEqual({ approved: 2649, spent: 1299, free: 3701 });
  });

  it("schlägt den nächsten Schritt mit Frist vor", () => {
    const now = new Date("2027-01-06T12:00:00Z");
    const a = { status: "neu" as const, created_at: "2027-01-04T09:00:00Z", updated_at: "2027-01-05T09:00:00Z", bookings: [] };
    const at = (starts_at: string, kind = "gespraech") => ({ bookings: [{ kind, starts_at }] });
    const none = new Set<string>();
    const talked = new Set(["gespraech"]);
    expect(nextStep(a, none, now)).toEqual({ text: "Antworten und Termin anbieten", due: "2027-01-04" });
    expect(nextStep({ ...a, status: "kontaktiert" }, none, now)).toEqual({ text: "Nachfassen", due: "2027-01-07" });
    expect(nextStep({ ...a, ...at("2027-01-08T23:30:00Z") }, none, now)).toEqual({ text: "Gespräch führen", due: "2027-01-09", on: true });
    expect(nextStep({ ...a, ...at("2027-01-06T10:00:00Z") }, none, now)?.text).toBe("Hat das Gespräch stattgefunden?");
    expect(nextStep(a, talked, now)?.text).toBe("Probetag vereinbaren oder absagen");
    const p = { ...a, status: "probetag" as const };
    expect(nextStep(p, talked, now)?.text).toBe("Termin für den Probetag eintragen");
    expect(nextStep({ ...p, ...at("2027-01-08T08:00:00Z", "probetag") }, talked, now)).toEqual({ text: "Probetag", due: "2027-01-08", on: true });
    expect(nextStep({ ...p, ...at("2027-01-05T08:00:00Z", "probetag") }, talked, now)).toEqual({ text: "Zusagen oder absagen", due: "2027-01-07" });
    expect(nextStep({ ...a, status: "angenommen" }, talked, now)?.text).toBe("Unterlagen und Einarbeitung");
    expect(nextStep(a, new Set(["gespraech", "gestartet"]), now)).toBeNull();
    expect(nextStep({ ...a, status: "abgelehnt" }, none, now)).toBeNull();
  });
});
