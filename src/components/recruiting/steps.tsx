"use client";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { setStepStatus } from "@/app/(portal)/hv-aufbau/actions";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Step = { id: string; title: string; owner: string; due_on: string; status: string; note: string | null };

const FILTERS = { leon: "Bei dir", claude: "Bei Claude", erledigt: "Erledigt" } as const;
type Filter = keyof typeof FILTERS;

export function StepList({ steps, today, filterable = false }: { steps: Step[]; today: string; filterable?: boolean }) {
  const [filter, setFilter] = useState<Filter>("leon");
  const [items, setDone] = useOptimistic(steps, (state, c: { id: string; status: string }) => state.map((s) => (s.id === c.id ? { ...s, status: c.status } : s)));
  const [, start] = useTransition();
  const inFilter = (s: Step, f: Filter) => (f === "erledigt" ? s.status === "erledigt" : s.status !== "erledigt" && s.owner === f);
  // Auswahl nach dem gespeicherten Stand, damit ein abgehakter Schritt nicht unter dem Finger verschwindet
  const visible = filterable ? items.filter((_, i) => inFilter(steps[i], filter)) : items;

  const toggle = (s: Step) =>
    start(async () => {
      const status = s.status === "erledigt" ? "offen" : "erledigt";
      setDone({ id: s.id, status });
      const r = await setStepStatus(s.id, status);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });

  return (
    <div>
      {filterable ? (
        <div role="group" aria-label="Schritte filtern" className="mb-3 flex flex-wrap gap-2">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn("h-9 rounded-full border px-3 text-xs font-medium transition-colors", filter === f ? "border-[#818cf8]/60 bg-[#818cf8]/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground")}
            >
              {FILTERS[f]} ({steps.filter((s) => inFilter(s, f)).length})
            </button>
          ))}
        </div>
      ) : null}
      {visible.length ? (
        <ul className="divide-y">
          {visible.map((s) => {
            const done = s.status === "erledigt";
            const overdue = !done && s.due_on < today;
            return (
              <li key={s.id}>
                <label className="flex cursor-pointer items-start gap-3 py-3">
                  <Checkbox checked={done} onChange={() => toggle(s)} className="mt-0.5 size-5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm font-medium", done && "text-muted-foreground line-through")}>{s.title}</span>
                    {s.note ? <span className="mt-0.5 block text-xs text-muted-foreground">{s.note}</span> : null}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant={overdue ? "danger" : "neutral"}>{overdue ? "Überfällig, " : ""}{formatDate(s.due_on)}</Badge>
                    {s.status === "in_arbeit" ? <Badge variant="info">In Arbeit</Badge> : null}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-4 text-sm text-muted-foreground">Gerade nichts offen.</p>
      )}
    </div>
  );
}
