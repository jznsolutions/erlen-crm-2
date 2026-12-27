"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const INTERVAL = 30_000;

/** Holt die Zahlen alle 30 Sekunden neu, solange die Seite sichtbar ist – und sofort beim Zurückkehren. */
export function LiveRefresh({ time }: { time: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") start(() => router.refresh());
    };
    const timer = setInterval(refresh, INTERVAL);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return (
    <button type="button" onClick={() => start(() => router.refresh())} aria-label={`Stand ${time} Uhr, jetzt aktualisieren`} className="inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-xs text-muted-foreground hover:text-foreground">
      <RefreshCw className={cn("size-3.5", pending && "animate-spin")} />{time}
    </button>
  );
}
