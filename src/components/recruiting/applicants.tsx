"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Mail, Phone, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { addApplicant, setApplicantChannel, setStage } from "@/app/(portal)/hv-aufbau/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import type { ActionResult } from "@/lib/actions";
import { APPLICANT_LABELS, type ApplicantStatus } from "@/lib/applicants";
import { formatDate } from "@/lib/format";
import type { NextStep, Stage } from "@/lib/recruiting";
import { cn } from "@/lib/utils";

export type Channel = { key: string; name: string };
export type RecruitingApplicant = {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  status: ApplicantStatus;
  created_on: string;
  channel: string;
  referred: boolean;
  /** erreichte Schritte; true = ergibt sich aus dem CRM */
  stages: Partial<Record<Stage, boolean>>;
  next: NextStep | null;
};

const TOGGLES = [["gespraech", "Gespräch geführt"], ["vertrag", "Vertrag"], ["gestartet", "Gestartet"]] as const;

export function ApplicantRows({ applicants, channels, today }: { applicants: RecruitingApplicant[]; channels: Channel[]; today: string }) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (r.message) toast.success(r.message);
    });
  return (
    <ul className="divide-y" aria-busy={pending}>
      {applicants.map((a) => {
        const overdue = a.next && a.next.due < today;
        return (
          <li key={a.id} className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-center" data-testid="hv-bewerber">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-medium"><span className="truncate">{a.full_name}</span><Badge variant="primary">{APPLICANT_LABELS[a.status]}</Badge></p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>Eingang {formatDate(a.created_on)}</span>
                <a href={`tel:${a.phone}`} className="inline-flex items-center gap-1 py-1 hover:text-foreground"><Phone className="size-3.5" />Anrufen</a>
                <a href={`mailto:${a.email}`} className="inline-flex items-center gap-1 py-1 hover:text-foreground"><Mail className="size-3.5" />E-Mail</a>
              </p>
            </div>
            <div className="min-w-0 text-sm">
              {a.next ? (
                <p>{a.next.text} <span className={cn("block text-xs", overdue ? "text-danger" : "text-muted-foreground")}>{overdue ? "Überfällig seit" : "Bis"} {formatDate(a.next.due)}</span></p>
              ) : (
                <p className="text-muted-foreground">Nichts offen</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label={`Kanal von ${a.full_name}`}
                value={a.channel}
                disabled={a.referred || pending}
                title={a.referred ? "Kam über einen Empfehlungslink" : undefined}
                onChange={(e) => { const v = e.target.value; run(() => setApplicantChannel(a.id, v)); }}
                className="h-9 w-40"
              >
                {channels.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
              </Select>
              {TOGGLES.map(([stage, label]) => {
                const reached = stage in a.stages;
                const auto = a.stages[stage] === true;
                return (
                  <button
                    key={stage}
                    type="button"
                    aria-pressed={reached}
                    disabled={pending || auto}
                    title={auto ? "Ergibt sich aus dem CRM" : undefined}
                    onClick={() => run(() => setStage(a.id, stage, !reached))}
                    className={cn(
                      "inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors",
                      reached ? "border-success/30 bg-success-soft text-success" : "border-white/10 text-muted-foreground hover:border-[#818cf8]/60 hover:text-foreground",
                    )}
                  >
                    {reached ? <Check className="size-3.5" /> : null}{label}
                  </button>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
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
      <DialogTrigger asChild><Button size="sm"><UserPlus />Bewerber eintragen</Button></DialogTrigger>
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

export function PipelineLink() {
  return <Button asChild size="sm" variant="secondary"><Link href="/bewerber">Zur Pipeline</Link></Button>;
}
