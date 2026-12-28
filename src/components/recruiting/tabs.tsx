"use client";
import { Tabs } from "radix-ui";

/** Zeigt immer nur einen Bereich, damit die Seite auf dem Handy kurz bleibt. */
export function RecruitingTabs({ tabs }: { tabs: { key: string; label: string; content: React.ReactNode }[] }) {
  return (
    <Tabs.Root defaultValue={tabs[0]?.key}>
      <Tabs.List aria-label="Bereiche" className="mb-3 grid auto-cols-fr grid-flow-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
        {tabs.map((t) => (
          <Tabs.Trigger key={t.key} value={t.key} className="h-11 rounded-xl text-sm font-medium text-muted-foreground transition-colors data-[state=active]:bg-[#818cf8]/20 data-[state=active]:text-foreground">
            {t.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {tabs.map((t) => <Tabs.Content key={t.key} value={t.key}>{t.content}</Tabs.Content>)}
    </Tabs.Root>
  );
}
