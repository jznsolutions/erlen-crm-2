"use client";
import { useEffect, useState } from "react";
import { PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/misc";
import { confetti } from "@/lib/confetti";
import { tageszielText } from "@/lib/laufliste";
import { getTagesziel, type Tagesziel } from "@/app/(portal)/laufliste/actions";

const SPRUECHE = [
  "Stark! Der sitzt.", "Genau so macht man das!", "Läuft bei dir!", "Saubere Arbeit!", "Und wieder einer mehr!", "Das war Klasse!",
  "Dranbleiben zahlt sich aus!", "Du hast einen Lauf!", "Wieder ein Haus am Glasfasernetz!", "Klingeln, überzeugen, abschließen!",
];

export type Erfolg = { anzahl: number; user: string; /** nur wenn für jemand anderen gemeldet */ name: string | null };

/** Feiert eine Vertragsmeldung und zeigt, was bis zum Tagesziel noch fehlt. */
export function ErfolgDialog({ erfolg, onClose }: { erfolg: Erfolg; onClose: () => void }) {
  const [spruch] = useState(() => SPRUECHE[Math.floor(Math.random() * SPRUECHE.length)]);
  const [z, setZ] = useState<Tagesziel | null | undefined>(undefined);
  useEffect(() => {
    confetti(200);
    let da = true;
    getTagesziel(erfolg.user)
      .then((r) => {
        if (!da) return;
        setZ(r);
        if (r?.ziel && r.heute >= r.ziel) confetti(320);
      })
      .catch(() => da && setZ(null));
    return () => {
      da = false;
    };
  }, [erfolg.user]);
  const text = z ? tageszielText(z) : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={text?.geschafft ? "Tagesziel geschafft!" : spruch} description={`${erfolg.anzahl === 1 ? "Vertrag" : `${erfolg.anzahl} Verträge`} gemeldet${erfolg.name ? ` für ${erfolg.name}` : ""} – zählt sofort im Ranking.`}>
        <div className="space-y-5 text-center" data-testid="erfolg">
          <span className="mx-auto grid size-20 place-items-center rounded-full bg-success-soft text-success"><PartyPopper className="size-10" /></span>
          {z === undefined ? <Skeleton className="h-16 w-full" /> : null}
          {z && text ? (
            <div className="space-y-3" aria-live="polite">
              <p className="font-display text-2xl font-bold">{text.haupt}</p>
              {z.ziel ? (
                <div className="space-y-1.5">
                  <div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[image:var(--brand-gradient)] transition-[width] duration-700" style={{ width: `${Math.min(100, (z.heute / z.ziel) * 100)}%` }} /></div>
                  <p className="text-sm text-muted-foreground tabular">Heute {z.heute} von {z.ziel}</p>
                </div>
              ) : null}
              {text.neben ? <p className="text-sm text-muted-foreground tabular">{text.neben}</p> : null}
            </div>
          ) : null}
          <Button size="lg" className="w-full" onClick={onClose}>Weiter geht’s</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
