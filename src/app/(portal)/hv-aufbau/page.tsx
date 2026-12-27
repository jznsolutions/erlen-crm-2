import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasRecruitingAccess } from "@/lib/recruiting-access";
import { countStages, currentGoal, LINK_SOURCES, monthBudget, nextStep, type Stage } from "@/lib/recruiting";
import { startOfMonth, todayBerlin, TIME_ZONE } from "@/lib/dates";
import { siteUrl } from "@/lib/env";
import { formatCents, formatDate, formatDateTime, formatNumber, formatShortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AddApplicant, ApplicantRows, type RecruitingApplicant } from "@/components/recruiting/applicants";
import { BudgetDecision, SpentButton } from "@/components/recruiting/budget";
import { ChannelRows } from "@/components/recruiting/channels";
import { LiveRefresh } from "@/components/recruiting/live";
import { StepList } from "@/components/recruiting/steps";
import { RecruitingTabs } from "@/components/recruiting/tabs";

export const metadata: Metadata = { title: "HV-Aufbau" };

const monthName = (iso: string) => new Intl.DateTimeFormat("de-DE", { month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const count = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`;

export default async function RecruitingPage() {
  await requireUser();
  if (!(await hasRecruitingAccess())) notFound();
  const supabase = await createClient();
  const { error: syncError } = await supabase.rpc("recruiting_sync");
  const [channels, goals, months, budget, steps, progress, applicants, bookings] = await Promise.all([
    supabase.from("recruiting_channels").select("key, name").order("sort_order"),
    supabase.from("recruiting_goals").select("*").order("due_on"),
    supabase.from("recruiting_months").select("*").order("month"),
    supabase.from("recruiting_budget").select("*").order("month").order("sort_order").order("created_at"),
    supabase.from("recruiting_steps").select("id, title, owner, due_on, note").neq("status", "erledigt").order("due_on").order("created_at").order("title"),
    supabase.from("recruiting_progress").select("applicant_id, stage, channel, auto").limit(10000),
    supabase.from("applicants").select("id, full_name, phone, email, status, created_at, updated_at, referred_by").neq("status", "abgelehnt").order("created_at", { ascending: false }).limit(500),
    supabase.from("bookings").select("id, applicant_id, starts_at, ends_at, kind, internal, message").eq("status", "gebucht").not("applicant_id", "is", null).order("starts_at"),
  ]);
  const failed = syncError ?? [channels, goals, months, budget, steps, progress, applicants, bookings].find((r) => r.error)?.error;
  if (failed) throw new Error(`HV-Aufbau: ${failed.message}`);

  const now = new Date();
  const today = todayBerlin(now);
  const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }).format(now);
  const channelList = channels.data ?? [];
  const progressList = progress.data ?? [];
  const totals = countStages(progressList);
  const goalList = goals.data ?? [];
  const goal = currentGoal(goalList, today);
  const final = goalList.at(-1) ?? null;

  const byApplicant = new Map<string, { channel: string; stages: Partial<Record<Stage, boolean>> }>();
  for (const p of progressList) {
    if (!p.applicant_id) continue;
    const entry = byApplicant.get(p.applicant_id) ?? { channel: p.channel, stages: {} };
    entry.stages[p.stage as Stage] = p.auto;
    byApplicant.set(p.applicant_id, entry);
  }
  const rows: RecruitingApplicant[] = (applicants.data ?? []).flatMap((a) => {
    const entry = byApplicant.get(a.id);
    if (!entry) return [];
    const own = (bookings.data ?? []).filter((b) => b.applicant_id === a.id);
    return [{
      id: a.id,
      full_name: a.full_name,
      phone: a.phone,
      email: a.email,
      channel: entry.channel,
      referred: a.referred_by !== null,
      stages: entry.stages,
      status: a.status,
      appointments: own
        .filter((b) => new Date(b.ends_at) > now)
        .map((b) => ({ id: b.id, kind: b.kind, when: formatDateTime(b.starts_at), note: b.internal ? b.message : null, internal: b.internal })),
      next: nextStep({ ...a, bookings: own }, new Set(Object.keys(entry.stages)), now),
    }];
  });
  // Dringendstes zuerst, Fertige ans Ende
  rows.sort((x, y) => (x.next?.due ?? "9999").localeCompare(y.next?.due ?? "9999"));

  const budgetList = budget.data ?? [];
  const waiting = budgetList.filter((b) => b.status === "angefragt");
  // Laufender Monat, vor dem Start der erste geplante
  const monthList = months.data ?? [];
  const month = monthList.find((m) => m.month >= startOfMonth(today)) ?? monthList.at(-1) ?? null;
  const sum = month ? monthBudget(budgetList, month.month, month.cap_cents) : null;
  const thisMonth = budgetList.filter((b) => b.month === month?.month && (b.status === "freigegeben" || b.status === "kostenlos"));
  // Auch ältere freigegebene Ausgaben bleiben stehen, bis der Betrag eingetragen ist
  const unpaid = budgetList.filter((b) => b.status === "freigegeben" && !b.spent_cents && b.month && month && b.month < month.month);
  const planned = budgetList.filter((b) => ["vorschlag", "zurueckgestellt", "preis_offen"].includes(b.status));

  const channelRows = channelList
    .map((c) => {
      const n = countStages(progressList, c.key);
      const spent = budgetList.filter((b) => b.channel === c.key).reduce((s, b) => s + b.spent_cents, 0);
      const parts = [count(n.bewerbung, "Bewerbung", "Bewerbungen")];
      if (n.gestartet) parts.push(`${formatNumber(n.gestartet)} gestartet`);
      if (spent) parts.push(`${formatCents(spent)} ausgegeben`);
      return { key: c.key, name: c.name, n: n.bewerbung, summary: parts.join(", "), url: (LINK_SOURCES as readonly string[]).includes(c.key) ? `${siteUrl()}/?quelle=${c.key}#bewerben` : null };
    })
    .filter((c) => c.url || c.n || c.key !== "sonstiges")
    .sort((a, b) => b.n - a.n);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight"><span className="text-gradient">HV-Aufbau</span></h1>
        <LiveRefresh time={time} />
      </div>

      <Card className="p-5" data-testid="hv-ziel">
        <p className="flex items-baseline gap-2">
          <span className="font-display text-5xl font-extrabold tabular">{formatNumber(totals.gestartet)}</span>
          <span className="text-muted-foreground">{final ? `von ${formatNumber(final.started)} HVs gestartet` : "HVs gestartet"}</span>
        </p>
        {final ? <Progress value={final.started ? totals.gestartet / final.started : 0} tone="success" className="mt-3" label={`${totals.gestartet} von ${final.started} HVs gestartet`} /> : null}
        {goal && final ? (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted-foreground">Bewerbungen</dt><dd className="tabular text-lg font-semibold">{formatNumber(totals.bewerbung)} <span className="text-sm font-normal text-muted-foreground">von {formatNumber(goal.applications)}</span></dd></div>
              <div><dt className="text-muted-foreground">Gespräche</dt><dd className="tabular text-lg font-semibold">{formatNumber(totals.gespraech)} <span className="text-sm font-normal text-muted-foreground">von {formatNumber(goal.interviews)}</span></dd></div>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">Bewerbungen und Gespräche bis {formatShortDate(goal.due_on)}, HVs bis {formatDate(final.due_on)}</p>
          </>
        ) : null}
      </Card>

      <Card className="p-5 pb-3" data-testid="hv-bei-dir">
        <h2 className="font-semibold">Das liegt bei dir</h2>
        {waiting.map((b) => (
          <div key={b.id} data-testid="hv-freigabe" className="mt-3 rounded-xl border border-warning/25 bg-warning-soft p-4">
            <p className="font-medium">{b.title}: {formatCents(b.planned_cents)}</p>
            {b.note ? <p className="mt-0.5 text-sm text-foreground/80">{b.note}</p> : null}
            <BudgetDecision id={b.id} title={b.title} amount={formatCents(b.planned_cents)} />
          </div>
        ))}
        <StepList steps={steps.data ?? []} today={today} />
      </Card>

      <RecruitingTabs
        tabs={[
          {
            key: "bewerber",
            label: "Bewerber",
            content: (
              <Card className="p-5 pt-3">
                {rows.length ? <ApplicantRows applicants={rows} channels={channelList} today={today} /> : <p className="py-4 text-center text-sm text-muted-foreground">Noch keine Bewerbungen. Neue erscheinen hier von selbst.</p>}
                <AddApplicant channels={channelList} />
              </Card>
            ),
          },
          {
            key: "kanaele",
            label: "Kanäle",
            content: (
              <Card className="p-5 pt-3">
                <p className="py-1 text-xs text-muted-foreground">Links gibt es für eure eigenen Kanäle. Bei Jobbörsen wählst du den Kanal beim Bewerber aus.</p>
                <ChannelRows rows={channelRows} />
              </Card>
            ),
          },
          {
            key: "budget",
            label: "Budget",
            content: (
              <Card className="p-5">
                {month && sum ? (
                  <>
                    <p className="text-sm"><span className="text-2xl font-bold tabular">{formatCents(sum.free)}</span> <span className="text-muted-foreground">von {formatCents(month.cap_cents)} frei im {monthName(month.month)}</span></p>
                    <Progress value={month.cap_cents ? (month.cap_cents - sum.free) / month.cap_cents : 0} tone={sum.free < 0 ? "warning" : "primary"} className="mt-3" label={`Verplantes Budget im ${monthName(month.month)}`} />
                  </>
                ) : null}
                <ul className="mt-2 divide-y">
                  {[...unpaid, ...thisMonth].map((b) => (
                    <li key={b.id} data-testid="hv-ausgabe" className="flex min-h-14 items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0"><p className="text-sm font-medium">{b.title}</p><p className="text-xs text-muted-foreground">{b.status === "kostenlos" ? "Kostenlos" : b.spent_cents ? `${formatCents(b.spent_cents)} bezahlt` : `Freigegeben bis ${formatCents(b.planned_cents)}`}</p></div>
                      {b.status === "freigegeben" ? <SpentButton id={b.id} title={b.title} cents={b.spent_cents} /> : null}
                    </li>
                  ))}
                </ul>
                {planned.length ? (
                  <details className="mt-2 border-t pt-1">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Für später geplant ({planned.length})</summary>
                    <ul className="divide-y">
                      {planned.map((b) => (
                        <li key={b.id} className="flex justify-between gap-3 py-2.5 text-sm">
                          <div className="min-w-0"><p>{b.title}{b.month ? `, ${monthName(b.month)}` : ""}</p>{b.note ? <p className="text-xs text-muted-foreground">{b.note}</p> : null}</div>
                          <span className="tabular shrink-0 text-muted-foreground">{b.planned_cents === null ? "Preis offen" : formatCents(b.planned_cents)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}
