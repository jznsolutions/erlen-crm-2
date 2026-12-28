"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarPlus, Check, ChevronRight, Mail, Phone, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { cancelBooking } from "@/app/(portal)/termine/actions";
import { addApplicant, addAppointment, setApplicantChannel, setProbetag, setStage } from "@/app/(portal)/hv-aufbau/actions";
import { ConfirmAction } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import type { ActionResult } from "@/lib/actions";
import type { ApplicantStatus } from "@/lib/applicants";
import { formatShortDate } from "@/lib/format";
import type { NextStep, Stage } from "@/lib/recruiting";
import { cn } from "@/lib/utils";

export type Channel = { key: string; name: string };
export type RecruitingApplicant = {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  channel: string;
  referred: boolean;
  /** erreichte Schritte; true = ergibt sich aus dem CRM */
  stages: Partial<Record<Stage, boolean>>;
  status: ApplicantStatus;
  /** kommende Termine; internal = von uns eingetragen statt über die Website gebucht */
  appointments: { id: string; kind: string; when: string; note: string | null; internal: boolean }[];
  next: NextStep | null;
};

const KINDS: Record<string, string> = { gespraech: "Gespräch", probetag: "Probetag" };
const SHORT = 5;

/** Kurze Liste; alles Weitere (Anrufen, Kanal, Fortschritt) öffnet sich beim Antippen. */
export function ApplicantRows({ applicants, channels, today }: { applicants: RecruitingApplicant[]; channels: Channel[]; today: string }) {
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const open = applicants.find((a) => a.id === openId) ?? null;
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (r.message) toast.success(r.message);
    });
  const due = (n: NextStep) => (n.due < today ? "überfällig" : n.due === today ? "heute" : `${n.on ? "am" : "bis"} ${formatShortDate(n.due)}`);

  return (
    <>
      <ul className="divide-y">
        {(all ? applicants : applicants.slice(0, SHORT)).map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => setOpenId(a.id)} className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left" data-testid="hv-bewerber">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{a.full_name}</span>
                <span className="block text-xs text-muted-foreground">{a.next ? a.next.text : "gestartet" in a.stages ? "Gestartet" : "Nichts offen"}</span>
              </span>
              {a.next ? <span className={cn("shrink-0 text-xs", a.next.due < today ? "font-semibold text-danger" : "text-muted-foreground")}>{due(a.next)}</span> : <Check className="size-4 text-success" />}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      {applicants.length > SHORT ? <Button variant="ghost" className="h-11 w-full text-muted-foreground" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Weniger anzeigen" : `Alle ${applicants.length} anzeigen`}</Button> : null}

      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpenId(null)}>
        {open ? (
          <DialogContent title={open.full_name} description={open.next ? `${open.next.text}, ${due(open.next)}` : undefined}>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Button asChild className="h-12"><a href={`tel:${open.phone}`}><Phone />Anrufen</a></Button>
                <Button asChild variant="secondary" className="h-12"><a href={`mailto:${open.email}`}><Mail />E-Mail</a></Button>
              </div>
              <div className="space-y-2" role="group" aria-label="Fortschritt">
                {([
                  { label: "Gespräch geführt", on: "gespraech" in open.stages, locked: open.stages.gespraech === true, set: (v: boolean) => setStage(open.id, "gespraech", v) },
                  { label: "Probetag vereinbart", on: open.status === "probetag", locked: open.status === "angenommen", set: (v: boolean) => setProbetag(open.id, v) },
                  { label: "Gestartet", on: "gestartet" in open.stages, locked: open.stages.gestartet === true, set: (v: boolean) => setStage(open.id, "gestartet", v) },
                ]).map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    aria-pressed={t.on}
                    disabled={pending || t.locked}
                    onClick={() => run(() => t.set(!t.on))}
                    className={cn(
                      "flex h-12 w-full items-center gap-3 rounded-xl border px-4 text-left text-sm font-medium transition-colors",
                      t.on ? "border-success/30 bg-success-soft text-success" : "border-white/10 text-muted-foreground hover:border-[#818cf8]/60 hover:text-foreground",
                    )}
                  >
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", t.on ? "border-success" : "border-white/25")}>{t.on ? <Check className="size-3.5" /> : null}</span>
                    {t.label}
                  </button>
                ))}
              </div>
              {open.appointments.length ? (
                <ul className="divide-y rounded-xl border px-4">
                  {open.appointments.map((t) => (
                    <li key={t.id} data-testid="hv-termin" className="flex min-h-14 items-center justify-between gap-3 py-2">
                      <div className="min-w-0"><p className="text-sm font-medium">{KINDS[t.kind]}, {t.when}</p>{t.note ? <p className="truncate text-xs text-muted-foreground">{t.note}</p> : null}</div>
                      <ConfirmAction
                        action={cancelBooking}
                        hidden={{ id: t.id }}
                        title="Termin absagen?"
                        description={t.internal ? "Der Termin verschwindet auch aus dem Kalender. Der Bewerber bekommt keine automatische E-Mail, sag bitte selbst Bescheid." : "Der Bewerber hat selbst gebucht und erhält eine Absage per E-Mail."}
                        confirmLabel="Absagen"
                        tone="danger"
                        trigger={<Button variant="ghost" className="h-11 shrink-0 text-muted-foreground">Absagen</Button>}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              <AddAppointment key={open.id} applicant={open} today={today} />
              <Field label="Kam über" htmlFor="hv-row-channel" hint={open.referred ? "Kam über einen Empfehlungslink." : undefined}>
                <Select id="hv-row-channel" value={open.channel} disabled={open.referred || pending} onChange={(e) => { const v = e.target.value; run(() => setApplicantChannel(open.id, v)); }} className="h-12">
                  {channels.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                </Select>
              </Field>
              <Button asChild variant="ghost" className="h-11 w-full"><Link href="/bewerber">Notizen und Status in der Pipeline</Link></Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}

const DURATIONS = [[30, "30 Minuten"], [60, "1 Stunde"], [120, "2 Stunden"], [240, "4 Stunden"], [480, "8 Stunden"]] as const;

function AddAppointment({ applicant, today }: { applicant: RecruitingApplicant; today: string }) {
  const [open, setOpen] = useState(false);
  const suggested = "gespraech" in applicant.stages ? "probetag" : "gespraech";
  const [kind, setKind] = useState<string>(suggested);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const failed = result && !result.ok ? result : null;
  const e = failed?.fieldErrors ?? {};
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    start(async () => {
      const r = await addAppointment(null, fd);
      setResult(r);
      if (!r.ok) return;
      toast.success(r.message);
      setOpen(false);
    });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setResult(null); setKind(suggested); }}>
      <DialogTrigger asChild><Button variant="secondary" className="h-12 w-full"><CalendarPlus />Termin eintragen</Button></DialogTrigger>
      <DialogContent title="Termin eintragen" description={`Mit ${applicant.full_name}. Wird im Portal und im Kalender gespeichert.`}>
        <form onSubmit={submit} noValidate className="space-y-4">
          {failed ? <Alert tone="danger">{failed.error}</Alert> : null}
          <input type="hidden" name="id" value={applicant.id} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Art" htmlFor="hv-t-kind"><Select id="hv-t-kind" name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)} className="h-12">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Dauer" htmlFor="hv-t-minutes" error={e.minutes}><Select key={kind} id="hv-t-minutes" name="minutes" defaultValue={kind === "probetag" ? 480 : 30} className="h-12">{DURATIONS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}</Select></Field>
            <Field label="Datum" htmlFor="hv-t-date" error={e.date}><Input id="hv-t-date" name="date" type="date" min={today} required className="h-12" /></Field>
            <Field label="Uhrzeit" htmlFor="hv-t-time" error={e.time}><Input id="hv-t-time" name="time" type="time" required className="h-12" /></Field>
          </div>
          <Field label="Ort oder Notiz (optional)" htmlFor="hv-t-note" error={e.note}><Input id="hv-t-note" name="note" maxLength={200} className="h-12" /></Field>
          <Button type="submit" disabled={pending} className="h-12 w-full">{pending ? "Wird gespeichert …" : "Termin speichern"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddApplicant({ channels }: { channels: Channel[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const failed = result && !result.ok ? result : null;
  const e = failed?.fieldErrors ?? {};
  // Bewusst per onSubmit statt action: So bleiben die Eingaben nach einer Fehlermeldung stehen
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    start(async () => {
      const r = await addApplicant(null, fd);
      setResult(r);
      if (!r.ok) return;
      toast.success(r.message);
      setOpen(false);
    });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setResult(null); }}>
      <DialogTrigger asChild><Button variant="secondary" className="mt-2 h-11 w-full"><UserPlus />Bewerber eintragen</Button></DialogTrigger>
      <DialogContent title="Bewerber eintragen" description="Für Kontakte, die nicht über die Website kommen. Der Eintrag erscheint auch in der Bewerber-Pipeline.">
        <form onSubmit={submit} noValidate className="space-y-4">
          {failed ? <Alert tone="danger">{failed.error}</Alert> : null}
          <Field label="Name" htmlFor="hv-name" error={e.full_name}><Input id="hv-name" name="full_name" required /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefon" htmlFor="hv-phone" error={e.phone}><Input id="hv-phone" name="phone" type="tel" required /></Field>
            <Field label="E-Mail" htmlFor="hv-email" error={e.email}><Input id="hv-email" name="email" type="email" required /></Field>
          </div>
          <Field label="Kanal" htmlFor="hv-channel" error={e.channel}>
            <Select id="hv-channel" name="channel">{channels.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</Select>
          </Field>
          <Field label="Notiz" htmlFor="hv-notes" error={e.notes}><Textarea id="hv-notes" name="notes" rows={2} /></Field>
          <div>
            <label className="flex items-start gap-2 text-sm"><Checkbox name="consent" className="mt-0.5 shrink-0" />Die Person ist einverstanden, dass wir ihre Angaben für die Bewerbung speichern.</label>
            {e.consent ? <p className="mt-1 text-xs text-danger" role="alert">{e.consent}</p> : null}
          </div>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Wird gespeichert …" : "Eintragen"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
