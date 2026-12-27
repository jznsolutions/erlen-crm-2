"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronRight, Mail, Phone, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { addApplicant, setApplicantChannel, setStage } from "@/app/(portal)/hv-aufbau/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import type { ActionResult } from "@/lib/actions";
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
  next: NextStep | null;
};

const TOGGLES = [["gespraech", "Gespräch geführt"], ["gestartet", "Gestartet"]] as const;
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
  const due = (n: NextStep) => (n.due < today ? "überfällig" : n.due === today ? "heute" : `bis ${formatShortDate(n.due)}`);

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
              <div className="grid grid-cols-2 gap-2">
                {TOGGLES.map(([stage, label]) => {
                  const reached = stage in open.stages;
                  const auto = open.stages[stage] === true;
                  return (
                    <button
                      key={stage}
                      type="button"
                      aria-pressed={reached}
                      disabled={pending || auto}
                      onClick={() => run(() => setStage(open.id, stage, !reached))}
                      className={cn(
                        "inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-medium transition-colors",
                        reached ? "border-success/30 bg-success-soft text-success" : "border-white/10 text-muted-foreground hover:border-[#818cf8]/60 hover:text-foreground",
                      )}
                    >
                      {reached ? <Check className="size-4" /> : null}{label}
                    </button>
                  );
                })}
              </div>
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
