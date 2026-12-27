"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    <Button variant="secondary" size="sm" onClick={() => start(() => router.refresh())} title="Aktualisiert sich alle 30 Sekunden von selbst">
      <RefreshCw className={cn(pending && "animate-spin")} />
      Stand {time} Uhr
    </Button>
  );
}
