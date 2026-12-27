"use client";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { setStepStatus } from "@/app/(portal)/hv-aufbau/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Step = { id: string; title: string; owner: string; due_on: string; note: string | null };

const SHORT = 3;

/** Offene Schritte: erst die drei dringendsten, der Rest auf Wunsch. Erwartet nur offene Schritte, nach Datum sortiert. */
export function StepList({ steps, today }: { steps: Step[]; today: string }) {
  const [all, setAll] = useState(false);
  const [done, markDone] = useOptimistic<ReadonlySet<string>, string>(new Set(), (state, id) => new Set([...state, id]));
  const [, start] = useTransition();
  const mine = steps.filter((s) => s.owner === "leon");
  const claude = steps.filter((s) => s.owner === "claude");

  const save = (id: string, status: "offen" | "erledigt") =>
    start(async () => {
      if (status === "erledigt") markDone(id);
      const r = await setStepStatus(id, status);
      if (!r.ok) toast.error(r.error);
      else if (status === "erledigt") toast.success("Erledigt.", { action: { label: "Rückgängig", onClick: () => save(id, "offen") } });
    });

  const date = (s: Step) => <span className={cn("tabular shrink-0 text-xs", s.due_on < today ? "font-semibold text-danger" : "text-muted-foreground")}>{s.due_on < today ? "überfällig" : `bis ${formatShortDate(s.due_on)}`}</span>;

  return (
    <div>
      {mine.length ? (
        <ul className="divide-y">
          {(all ? mine : mine.slice(0, SHORT)).map((s) => (
            <li key={s.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2.5">
                <Checkbox checked={done.has(s.id)} disabled={done.has(s.id)} onChange={() => save(s.id, "erledigt")} className="size-6 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-medium", done.has(s.id) && "text-muted-foreground line-through")}>{s.title}</span>
                  {all && s.note ? <span className="mt-0.5 block text-xs text-muted-foreground">{s.note}</span> : null}
                </span>
                {date(s)}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-3 text-sm text-muted-foreground">Gerade nichts offen.</p>
      )}
      {all && claude.length ? (
        <div className="mt-3 border-t pt-3">
          <p className="text-xs font-semibold text-muted-foreground">Macht Claude</p>
          <ul>{claude.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{s.title}</span>{date(s)}</li>)}</ul>
        </div>
      ) : null}
      {mine.length > SHORT || claude.length ? (
        <Button variant="ghost" className="mt-1 h-11 w-full text-muted-foreground" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Weniger anzeigen" : `Alle ${steps.length} Schritte`}</Button>
      ) : null}
    </div>
  );
}
