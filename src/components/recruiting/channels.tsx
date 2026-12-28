"use client";
import { Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export type ChannelRow = { key: string; name: string; summary: string; url: string | null };

export function ChannelRows({ rows }: { rows: ChannelRow[] }) {
  const copy = async (url: string, name: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Link für ${name} kopiert.`);
    } catch {
      toast.error(`Kopieren nicht möglich. Der Link lautet: ${url}`);
    }
  };
  return (
    <ul className="divide-y">
      {rows.map((c) => (
        <li key={c.key} data-channel={c.key} className="flex min-h-14 items-center justify-between gap-3 py-2">
          <div className="min-w-0"><p className="text-sm font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{c.summary}</p></div>
          {c.url ? <Button variant="secondary" className="h-11 shrink-0" onClick={() => copy(c.url!, c.name)} aria-label={`Bewerbungslink für ${c.name} kopieren`}><Link2 />Link</Button> : null}
        </li>
      ))}
    </ul>
  );
}
