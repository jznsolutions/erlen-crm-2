"use client";
import { useState, useTransition } from "react";
import { FileSignature, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import type { Tarif } from "@/lib/laufliste-queries";
import { schnellmeldung } from "@/app/(portal)/laufliste/actions";
import { merkeTarif, startTarif, TarifFelder } from "./tarif-felder";

const LEER = { vorname: "", nachname: "" };

/** Vertrag an einer Adresse, die in keiner Laufliste steht. */
export function SchnellmeldungDialog({ tarife, today, onClose, onChanged }: { tarife: Tarif[]; today: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const [f, setF] = useState({ strasse: "", plz: "", ort: "" });
  const [namen, setNamen] = useState([LEER]);
  const [tarif, setTarif] = useState(() => startTarif(tarife));
  const [datum, setDatum] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const t = tarife.find((x) => x.value === tarif);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent title="Vertrag ohne Laufliste" description="Für Adressen, die nicht auf deiner Karte sind.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!t) return;
            start(async () => {
              setError(null);
              const r = await schnellmeldung({ ...f, namen, product: t.product, variant: t.variant, datum });
              if (!r.ok) return setError(r.error);
              merkeTarif(t.value);
              await onChanged();
              toast.success(namen.length === 1 ? "Vertrag gemeldet – stark!" : `${namen.length} Verträge gemeldet – stark!`);
              onClose();
            });
          }}
        >
          <Field label="Straße, Hausnummer und Zusatz" htmlFor="sm-str"><Input id="sm-str" required value={f.strasse} onChange={(e) => setF({ ...f, strasse: e.target.value })} placeholder="Waldstraße 12a" autoComplete="off" /></Field>
          <div className="grid grid-cols-[7rem_1fr] gap-3">
            <Field label="PLZ" htmlFor="sm-plz"><Input id="sm-plz" required inputMode="numeric" pattern="\d{5}" maxLength={5} value={f.plz} onChange={(e) => setF({ ...f, plz: e.target.value })} autoComplete="off" /></Field>
            <Field label="Ort" htmlFor="sm-ort"><Input id="sm-ort" required value={f.ort} onChange={(e) => setF({ ...f, ort: e.target.value })} autoComplete="off" /></Field>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Kunde je Vertrag</p>
            {namen.map((n, i) => (
              <div key={i} className="flex gap-2">
                {(["vorname", "nachname"] as const).map((k) => (
                  <Input key={k} required value={n[k]} maxLength={80} placeholder={k === "vorname" ? "Vorname" : "Nachname"} aria-label={`${k === "vorname" ? "Vorname" : "Nachname"} ${i + 1}`} autoComplete="off" onChange={(e) => setNamen(namen.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
                ))}
                {namen.length > 1 ? <Button type="button" variant="ghost" size="icon" aria-label={`Kunde ${i + 1} entfernen`} onClick={() => setNamen(namen.filter((_, j) => j !== i))}><X /></Button> : null}
              </div>
            ))}
            {namen.length < 20 ? <Button type="button" variant="secondary" size="sm" onClick={() => setNamen([...namen, LEER])}><Plus />Weiterer Vertrag im Haus</Button> : null}
          </div>
          <TarifFelder id="sm" tarife={tarife} tarif={tarif} setTarif={setTarif} datum={datum} setDatum={setDatum} today={today} />
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" size="lg" className="w-full" disabled={pending || !t}>{pending ? <Loader2 className="animate-spin" /> : <FileSignature />}Vertrag melden</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
