import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileSignature, Inbox, MessagesSquare, Rocket } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { hasRecruitingAccess } from "@/lib/recruiting-access";
import { BUDGET_LABELS, countStages, currentGoal, LINK_SOURCES, monthBudget, nextStep, STAGE_GOAL, type Stage } from "@/lib/recruiting";
import { todayBerlin, TIME_ZONE } from "@/lib/dates";
import { siteUrl } from "@/lib/env";
import { formatCents, formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { StatTile, type Accent } from "@/components/dashboard/stat";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, EmptyState, PageHeader } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AddApplicant, ApplicantRows, PipelineLink, type RecruitingApplicant } from "@/components/recruiting/applicants";
import { BudgetDecision, SpentForm } from "@/components/recruiting/budget";
import { ChannelLink } from "@/components/recruiting/channel-link";
import { LiveRefresh } from "@/components/recruiting/live";
import { StepList } from "@/components/recruiting/steps";

export const metadata: Metadata = { title: "HV-Aufbau" };

const TILES: { stage: Stage; label: string; icon: typeof Inbox; accent: Accent }[] = [
  { stage: "gestartet", label: "Gestartete HVs", icon: Rocket, accent: "emerald" },
  { stage: "vertrag", label: "Verträge", icon: FileSignature, accent: "violet" },
  { stage: "gespraech", label: "Geführte Gespräche", icon: MessagesSquare, accent: "cyan" },
  { stage: "bewerbung", label: "Bewerbungen", icon: Inbox, accent: "blue" },
];
const BUDGET_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = { freigegeben: "success", kostenlos: "success", angefragt: "warning", abgelehnt: "danger" };
const monthName = (iso: string) => new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default async function RecruitingPage() {
  await requireUser();
  if (!(await hasRecruitingAccess())) notFound();
  const supabase = await createClient();
  const { error: syncError } = await supabase.rpc("recruiting_sync");
  const [channels, goals, months, budget, steps, levels, log, progress, applicants, bookings] = await Promise.all([
    supabase.from("recruiting_channels").select("key, name").order("sort_order"),
    supabase.from("recruiting_goals").select("*").order("due_on"),
    supabase.from("recruiting_months").select("*").order("month"),
    supabase.from("recruiting_budget").select("*").order("sort_order").order("created_at"),
    supabase.from("recruiting_steps").select("id, title, owner, due_on, status, note").order("due_on").order("created_at").order("title"),
    supabase.from("recruiting_levels").select("*").order("sort_order"),
    supabase.from("recruiting_log").select("*").order("created_at", { ascending: false }).limit(20),
    supabase.from("recruiting_progress").select("applicant_id, stage, channel, auto").limit(10000),
    supabase.from("applicants").select("id, full_name, phone, email, status, created_at, updated_at, referred_by").neq("status", "abgelehnt").order("created_at", { ascending: false }).limit(500),
    supabase.from("bookings").select("applicant_id, starts_at").eq("status", "gebucht").not("applicant_id", "is", null).order("starts_at"),
  ]);
  const failed = syncError ?? [channels, goals, months, budget, steps, levels, log, progress, applicants, bookings].find((r) => r.error)?.error;
  if (failed) throw new Error(`HV-Aufbau: ${failed.message}`);

  const now = new Date();
  const today = todayBerlin(now);
  const channelList = channels.data ?? [];
  const progressList = progress.data ?? [];
  const totals = countStages(progressList);
  const goalList = goals.data ?? [];
  const goal = currentGoal(goalList, today);
  const final = goalList.at(-1) ?? null;

  const stagesOf = new Map<string, { channel: string; stages: Partial<Record<Stage, boolean>> }>();
  for (const p of progressList) {
    if (!p.applicant_id) continue;
    const entry = stagesOf.get(p.applicant_id) ?? { channel: p.channel, stages: {} };
    entry.stages[p.stage as Stage] = p.auto;
    stagesOf.set(p.applicant_id, entry);
  }
  const rows: RecruitingApplicant[] = [];
  let older = 0;
  for (const a of applicants.data ?? []) {
    const entry = stagesOf.get(a.id);
    if (!entry) {
      if (a.status !== "angenommen") older++;
      continue;
    }
    const own = (bookings.data ?? []).filter((b) => b.applicant_id === a.id);
    const upcoming = own.find((b) => new Date(b.starts_at) > now)?.starts_at ?? null;
    const past = own.filter((b) => new Date(b.starts_at) <= now).at(-1)?.starts_at ?? null;
    rows.push({
      id: a.id,
      full_name: a.full_name,
      phone: a.phone,
      email: a.email,
      status: a.status,
      created_on: todayBerlin(new Date(a.created_at)),
      channel: entry.channel,
      referred: a.referred_by !== null,
      stages: entry.stages,
      next: nextStep({ ...a, next_booking: upcoming, last_booking: past }, new Set(Object.keys(entry.stages))),
    });
  }
  // Dringendstes zuerst, Fertige ans Ende
  rows.sort((x, y) => (x.next?.due ?? "9999").localeCompare(y.next?.due ?? "9999"));

  const budgetList = budget.data ?? [];
  const waiting = budgetList.filter((b) => b.status === "angefragt");
  const stepList = steps.data ?? [];
  const mine = stepList.filter((s) => s.owner === "leon" && s.status !== "erledigt").slice(0, 5);
  const later = budgetList.filter((b) => !b.month);
  const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }).format(now);

  const budgetRow = (b: (typeof budgetList)[number]) => (
    <li key={b.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-medium">{b.title}</p>
        {b.note ? <p className="mt-0.5 text-xs text-muted-foreground">{b.note}</p> : null}
        {b.status === "freigegeben" ? <SpentForm id={b.id} title={b.title} cents={b.spent_cents} /> : null}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="tabular text-sm font-medium">{b.planned_cents === null ? "–" : formatCents(b.planned_cents)}</span>
        <Badge variant={BUDGET_TONE[b.status] ?? "neutral"}>{BUDGET_LABELS[b.status] ?? b.status}</Badge>
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="HV-Aufbau" description="So läuft die Gewinnung neuer Handelsvertreter. Nur du siehst diese Seite." actions={<LiveRefresh time={time} />} />

      <Card data-testid="hv-bei-dir">
        <CardHeader><div><CardTitle>Das liegt bei dir</CardTitle><CardDescription>{waiting.length ? "Freigaben zuerst, dann deine nächsten Schritte." : "Deine nächsten Schritte. Gerade wartet keine Freigabe."}</CardDescription></div></CardHeader>
        <CardContent>
          {waiting.length ? (
            <ul className="mb-3 space-y-2">
              {waiting.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/25 bg-warning-soft p-4">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-medium">{b.title}: {formatCents(b.planned_cents)}</p>
                    <p className="text-sm text-foreground/80">{b.month ? monthName(b.month) : ""}{b.note ? `. ${b.note}` : ""}</p>
                  </div>
                  <BudgetDecision id={b.id} title={b.title} amount={formatCents(b.planned_cents)} />
                </li>
              ))}
            </ul>
          ) : null}
          <StepList steps={mine} today={today} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TILES.map((t) => {
          const key = STAGE_GOAL[t.stage];
          const target = final?.[key] ?? 0;
          return (
            <StatTile
              key={t.stage}
              label={t.label}
              value={formatNumber(totals[t.stage])}
              icon={t.icon}
              accent={t.accent}
              sub={
                final && goal ? (
                  <>
                    Ziel {formatNumber(target)} bis {formatDate(final.due_on)}
                    <Progress value={target ? totals[t.stage] / target : 0} className="my-2" label={`${t.label}: ${totals[t.stage]} von ${target}`} />
                    {goal !== final ? `Etappe bis ${formatDate(goal.due_on)}: ${formatNumber(goal[key])}` : "Letzte Etappe"}
                  </>
                ) : null
              }
            />
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <div><CardTitle>Bewerber</CardTitle><CardDescription>Bewerbungen seit dem 27.12.2026. Gespräch, Vertrag und Start zählt das CRM selbst, sobald sie dort stehen, sonst tippst du sie hier an.</CardDescription></div>
          <div className="flex flex-wrap gap-2"><PipelineLink /><AddApplicant channels={channelList} /></div>
        </CardHeader>
        <CardContent>
          {older ? <Alert tone="info" className="mb-3">{older === 1 ? "Eine offene Bewerbung ist" : `${older} offene Bewerbungen sind`} älter und {older === 1 ? "zählt" : "zählen"} hier nicht mit. Du findest sie in der Pipeline.</Alert> : null}
          {rows.length ? <ApplicantRows applicants={rows} channels={channelList} today={today} /> : <EmptyState icon={Inbox} title="Noch keine Bewerbungen" description="Bewerbungen von der Website erscheinen hier von selbst." />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Kanäle</CardTitle><CardDescription>Nutze je Kanal den eigenen Link. Dann wird jede Bewerbung automatisch richtig zugeordnet.</CardDescription></div></CardHeader>
        <Table>
          <THead><TR><TH>Kanal</TH><TH className="text-right">Bewerbungen</TH><TH className="text-right">Gespräche</TH><TH className="text-right">Verträge</TH><TH className="text-right">Gestartet</TH><TH className="text-right">Ausgegeben</TH><TH className="text-right">Je Bewerbung</TH><TH className="text-right">Bewerbungslink</TH></TR></THead>
          <TBody>
            {channelList.map((c) => {
              const n = countStages(progressList, c.key);
              const spent = budgetList.filter((b) => b.channel === c.key).reduce((s, b) => s + b.spent_cents, 0);
              return (
                <TR key={c.key} data-channel={c.key}>
                  <TD className="font-medium">{c.name}</TD>
                  <TD className="text-right tabular">{n.bewerbung}</TD>
                  <TD className="text-right tabular">{n.gespraech}</TD>
                  <TD className="text-right tabular">{n.vertrag}</TD>
                  <TD className="text-right tabular">{n.gestartet}</TD>
                  <TD className="text-right tabular">{formatCents(spent)}</TD>
                  <TD className="text-right tabular">{n.bewerbung ? formatCents(Math.round(spent / n.bewerbung)) : "–"}</TD>
                  <TD className="text-right">{(LINK_SOURCES as readonly string[]).includes(c.key) ? <ChannelLink name={c.name} url={`${siteUrl()}/?quelle=${c.key}#bewerben`} /> : null}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        <Card>
          <CardHeader><div><CardTitle>Budget</CardTitle><CardDescription>Ausgegeben wird nur, was du freigegeben hast.</CardDescription></div></CardHeader>
          <CardContent className="space-y-5">
            {(months.data ?? []).map((m) => {
              const sum = monthBudget(budgetList, m.month, m.cap_cents);
              return (
                <section key={m.month} aria-label={`Budget ${monthName(m.month)}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-semibold">{monthName(m.month)}</h4>
                    <p className="text-sm text-muted-foreground">{formatCents(sum.spent)} von {formatCents(m.cap_cents)} ausgegeben, {sum.free >= 0 ? `${formatCents(sum.free)} frei` : `${formatCents(-sum.free)} über der Grenze`}</p>
                  </div>
                  <Progress value={m.cap_cents ? (m.cap_cents - sum.free) / m.cap_cents : 0} tone={sum.free < 0 ? "warning" : "primary"} className="mt-2" label={`Verplantes Budget ${monthName(m.month)}`} />
                  <ul className="divide-y">{budgetList.filter((b) => b.month === m.month).map(budgetRow)}</ul>
                </section>
              );
            })}
            {later.length ? (
              <details>
                <summary className="cursor-pointer py-1 text-sm font-medium">Später oder noch ohne Preis ({later.length})</summary>
                <ul className="divide-y">{later.map(budgetRow)}</ul>
              </details>
            ) : null}
            <details>
              <summary className="cursor-pointer py-1 text-sm font-medium">Wann wir mehr Geld einsetzen</summary>
              <ul className="divide-y">
                {(levels.data ?? []).map((l) => (
                  <li key={l.sort_order} className="flex justify-between gap-4 py-3 text-sm">
                    <div><p className="font-medium">{l.level}: {l.trigger_text}</p><p className="text-xs text-muted-foreground">{l.action}</p></div>
                    <span className="tabular shrink-0">{formatCents(l.cost_cents)}</span>
                  </li>
                ))}
              </ul>
            </details>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Alle Schritte</CardTitle></CardHeader>
            <CardContent><StepList steps={stepList} today={today} filterable /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Verlauf</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {(log.data ?? []).map((l) => (
                  <li key={l.id} className="text-sm"><p>{l.text}</p><p className="text-xs text-muted-foreground">{l.author === "leon" ? "Du" : "Claude"}, {formatDateTime(l.created_at)}</p></li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
