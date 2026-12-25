"use client";
import { useState, useTransition } from "react";
import { BellOff, CheckCircle2, FileSignature, Loader2, MapPin, Save, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { formatDate } from "@/lib/format";
import { aktiveVertraege, bestandskunden, infoZeilen, LAUF_STATUS, type LaufAdresse, type LaufStatus, type LaufVertrag } from "@/lib/laufliste";
import type { Tarif, Verkaeufer } from "@/lib/laufliste-queries";
import type { ActionResult } from "@/lib/actions";
import { saveNamen, setStatus, vertragMelden, vertragZurueck, zuweisen } from "@/app/(portal)/laufliste/actions";
import { merkeTarif, startTarif, TarifFelder } from "./tarif-felder";

const KNOEPFE: Exclude<LaufStatus, "vertrag">[] = ["nicht_angetroffen", "erneut", "kein_interesse", "kein_potenzial", "offen"];

function VertragBadge({ v }: { v: LaufVertrag }) {
  if (v.performance_records?.status === "bestaetigt") return <Badge variant="success"><CheckCircle2 className="size-3" />Bestätigt</Badge>;
  if (v.record_id === null) return <Badge variant="success">Vertrag</Badge>;
  return <Badge variant="info">Gemeldet</Badge>;
}

export function AdresseDialog({ a, leitung, me, people, tarife, today, onClose, onChanged }: {
  a: LaufAdresse; leitung: boolean; me: string; people: Verkaeufer[]; tarife: Tarif[]; today: string; onClose: () => void; onChanged: () => Promise<void>;
}) {
  const bestand = bestandskunden(a);
  const nrs = Array.from({ length: a.einheiten }, (_, i) => i + 1).filter((nr) => !bestand.some((b) => b.nr === nr));
  const gespeichert = (nr: number) => {
    const e = a.laufliste_einheiten.find((x) => x.nr === nr);
    return { vorname: e?.vorname ?? "", nachname: e?.nachname ?? "" };
  };
  const [namen, setNamen] = useState<Record<number, { vorname: string; nachname: string }>>({});
  const wert = (nr: number) => namen[nr] ?? gespeichert(nr);
  const [auswahl, setAuswahl] = useState<number[]>([]);
  const [tarif, setTarif] = useState(() => startTarif(tarife));
  const [datum, setDatum] = useState(today);
  const [verkaeufer, setVerkaeufer] = useState(a.zugewiesen_an ?? (people.some((p) => p.id === me) ? me : ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const vertraege = new Map(aktiveVertraege(a).map((v) => [v.nr, v]));
  const geaendert = Object.fromEntries(Object.entries(namen).filter(([nr, n]) => n.vorname.trim() !== gespeichert(Number(nr)).vorname || n.nachname.trim() !== gespeichert(Number(nr)).nachname));
  const dirty = Object.keys(geaendert).length > 0;
  const freieNrs = nrs.filter((n) => !vertraege.has(n));
  const melden = a.einheiten === 1 ? freieNrs : auswahl.filter((n) => freieNrs.includes(n));

  // Eingetippte Namen gehen nie verloren: sie werden vor jeder Aktion mitgespeichert.
  const run = (fn: (() => Promise<ActionResult>) | null, ok: string, close = false) =>
    start(async () => {
      setError(null);
      if (dirty) {
        const n = await saveNamen(a.id, geaendert);
        if (!n.ok) return setError(n.error);
      }
      const r = fn ? await fn() : ({ ok: true } as ActionResult);
      if (!r.ok) {
        setError(r.error);
        if (dirty) await onChanged();
        return;
      }
      await onChanged();
      setNamen({});
      setAuswahl([]);
      toast.success(ok);
      if (close) onClose();
    });

  const t = tarife.find((x) => x.value === tarif);
  const plzOrt = [a.plz, a.ort].filter(Boolean).join(" ");
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.lat !== null ? `${a.lat},${a.lon}` : a.name)}`;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent title={a.strasse ?? a.name} description={plzOrt || undefined} className="p-5" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge style={{ color: LAUF_STATUS[a.status].color }}>
              <span aria-hidden className="size-2 rounded-full" style={{ background: LAUF_STATUS[a.status].color }} />{LAUF_STATUS[a.status].label}
            </Badge>
            {a.daten["EFH/MFH"] ? <Badge>{a.daten["EFH/MFH"] === "MFH" ? "Mehrfamilienhaus" : "Einfamilienhaus"}</Badge> : null}
            <a href={maps} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-info hover:underline"><MapPin className="size-3.5" />Route</a>
          </div>

          <dl className="divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-white/[0.02] text-sm" data-testid="lauf-infos">
            {infoZeilen(a).map((z) => (
              <div key={z.label} className="flex justify-between gap-4 px-3 py-2">
                <dt className="shrink-0 text-muted-foreground">{z.label}</dt>
                <dd className={z.label === "Achtung" ? "text-right font-medium text-warning" : "text-right font-medium"}>{z.value}</dd>
              </div>
            ))}
          </dl>

          {bestand.length ? (
            <section className="space-y-2 rounded-xl border border-danger/25 bg-danger-soft p-3" data-testid="lauf-bestand">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><BellOff className="size-4 shrink-0 text-danger" />Hier nicht klingeln – schon Kunde</h3>
              <ul className="space-y-2">
                {bestand.map((b) => (
                  <li key={b.nr} className="text-sm font-medium">
                    {b.name ?? <Input value={wert(b.nr).nachname} onChange={(e) => setNamen({ ...namen, [b.nr]: { ...wert(b.nr), nachname: e.target.value } })} placeholder="Name fehlt – hier nachtragen" maxLength={80} autoComplete="off" aria-label="Name des Bestandskunden" />}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="space-y-2">
            {nrs.length ? <h3 className="text-sm font-semibold">{a.einheiten === 1 ? "Kunde" : bestand.length ? `Weitere Wohneinheiten (${nrs.length})` : `Wohneinheiten (${a.einheiten})`}</h3> : null}
            <ul className="space-y-2">
              {nrs.map((nr) => {
                const v = vertraege.get(nr);
                const eigener = v && (leitung || v.verkauft_von === me);
                return (
                  <li key={nr} className="flex items-start gap-2" data-testid="lauf-einheit">
                    {a.einheiten > 1 ? <span className="w-5 shrink-0 pt-3 text-center text-xs font-semibold text-muted-foreground tabular">{nr}</span> : null}
                    <div className={a.einheiten > 1 ? "min-w-0 flex-1 space-y-2" : "grid min-w-0 flex-1 grid-cols-2 gap-2"}>
                      {/* Vorname ist erst beim Vertrag nötig – bei vielen Einheiten bleibt die Liste so kurz. */}
                      {a.einheiten === 1 || v || auswahl.includes(nr) || gespeichert(nr).vorname ? (
                        <Input value={wert(nr).vorname} onChange={(e) => setNamen({ ...namen, [nr]: { ...wert(nr), vorname: e.target.value } })} placeholder="Vorname" maxLength={80} autoComplete="off" aria-label={a.einheiten > 1 ? `Vorname Einheit ${nr}` : "Vorname"} />
                      ) : null}
                      <Input value={wert(nr).nachname} onChange={(e) => setNamen({ ...namen, [nr]: { ...wert(nr), nachname: e.target.value } })} placeholder="Nachname" maxLength={80} autoComplete="off" aria-label={a.einheiten > 1 ? `Nachname Einheit ${nr}` : "Nachname"} />
                    </div>
                    {v ? (
                      <span className="flex min-h-10 shrink-0 items-center gap-1">
                        <VertragBadge v={v} />
                        {eigener && v.performance_records?.status === "eingereicht" ? (
                          <Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`Meldung zurücknehmen${a.einheiten > 1 ? ` (Einheit ${nr})` : ""}`} title="Meldung zurücknehmen" onClick={() => run(() => vertragZurueck(a.id, nr), "Meldung zurückgenommen")}><Undo2 /></Button>
                        ) : null}
                      </span>
                    ) : a.einheiten > 1 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={auswahl.includes(nr) ? "success" : "secondary"}
                        aria-pressed={auswahl.includes(nr)}
                        aria-label={`Vertrag Einheit ${nr}`}
                        className="shrink-0"
                        onClick={() => setAuswahl(auswahl.includes(nr) ? auswahl.filter((x) => x !== nr) : [...auswahl, nr])}
                      >
                        Vertrag
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {dirty ? <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(null, "Namen gespeichert")}><Save />Namen speichern</Button> : null}
          </section>

          {melden.length && tarife.length ? (
            <section className="space-y-3 rounded-xl border border-success/20 bg-success-soft p-3">
              <TarifFelder id="vertrag" tarife={tarife} tarif={tarif} setTarif={setTarif} datum={datum} setDatum={setDatum} today={today} />
              {leitung ? (
                <Field label="Verkauft von" htmlFor="vertrag-von">
                  <Select id="vertrag-von" value={verkaeufer} onChange={(e) => setVerkaeufer(e.target.value)}>
                    <option value="">– wählen –</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </Field>
              ) : null}
              <Button
                variant="success"
                size="lg"
                className="w-full"
                disabled={pending || !t || (leitung && !verkaeufer)}
                onClick={() => {
                  if (!t) return;
                  const fehlt = melden.find((n) => !wert(n).vorname.trim() || !wert(n).nachname.trim());
                  if (fehlt) return setError(`Bitte Vor- und Nachname des Kunden eintragen${a.einheiten > 1 ? ` (Einheit ${fehlt})` : ""}.`);
                  merkeTarif(t.value);
                  run(
                    () => vertragMelden({ id: a.id, einheiten: melden, product: t.product, variant: t.variant, datum, user: leitung ? verkaeufer : null }),
                    melden.length === 1 ? "Vertrag gemeldet – stark!" : `${melden.length} Verträge gemeldet – stark!`,
                    true,
                  );
                }}
              >
                {pending ? <Loader2 className="animate-spin" /> : <FileSignature />}{melden.length === 1 ? "Vertrag melden" : `${melden.length} Verträge melden`}
              </Button>
            </section>
          ) : null}

          {vertraege.size === 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Kein Vertrag?</h3>
              <div className="grid grid-cols-2 gap-2">
                {KNOEPFE.filter((k) => k !== "offen" || a.status !== "offen").map((k) => (
                  <Button key={k} variant="secondary" disabled={pending} aria-pressed={a.status === k} className={a.status === k ? "border-white/40 bg-white/[0.12]" : ""} onClick={() => run(() => setStatus(a.id, k), `${LAUF_STATUS[k].label} gespeichert`, true)}>
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: LAUF_STATUS[k].color }} />{k === "offen" ? "Zurück auf offen" : LAUF_STATUS[k].label}
                  </Button>
                ))}
              </div>
            </section>
          ) : (
            <p className="text-xs text-muted-foreground">
              {[...vertraege.values()].map((v) => `${a.einheiten > 1 ? `Einheit ${v.nr}: ` : ""}verkauft am ${formatDate(v.verkauft_am)}${v.vertragsnummer ? ` · ${v.vertragsnummer}` : ""}`).join(" · ")}
              {[...vertraege.values()].some((v) => v.performance_records?.status === "eingereicht") ? " – zählt im Ranking, Provision nach der E.ON-Bestätigung." : ""}
            </p>
          )}

          {error ? <Alert tone="danger">{error}</Alert> : null}

          {leitung ? (
            <Field label="Zugewiesen an" htmlFor="zugewiesen">
              <Select id="zugewiesen" value={a.zugewiesen_an ?? ""} disabled={pending} onChange={(e) => { const u = e.target.value || null; run(() => zuweisen([a.id], u), u ? "Zugewiesen" : "Zuweisung aufgehoben"); }}>
                <option value="">– niemand –</option>
                {a.zugewiesen_an && !people.some((p) => p.id === a.zugewiesen_an) ? <option value={a.zugewiesen_an}>Ehemaliger Mitarbeiter</option> : null}
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
