"use client";
import { useMemo, useState, useTransition } from "react";
import { CheckCircle2, Loader2, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { parseEonListe, type EonAktion, type EonZeile } from "@/lib/laufliste";
import type { Tarif, Verkaeufer } from "@/lib/laufliste-queries";
import { readTableFile } from "@/lib/table-file";
import { eonAbgleich, kennungSpeichern, nachtragen, type EonErgebnis } from "@/app/(portal)/leistungen/eon-abgleich/actions";

const AKTION: Record<EonAktion, { label: string; variant: "success" | "danger" | "neutral" | "info" | "warning" }> = {
  abweichung: { label: "Bitte prüfen", variant: "warning" },
  nicht_gemeldet: { label: "Nicht gemeldet", variant: "warning" },
  fehler: { label: "Fehler", variant: "danger" },
  storniert: { label: "Storno", variant: "danger" },
  bestaetigt: { label: "Bestätigen", variant: "success" },
  offen: { label: "Noch in Arbeit", variant: "info" },
  altbestand: { label: "Von Hand erfasst", variant: "neutral" },
  unveraendert: { label: "Schon verbucht", variant: "neutral" },
};
const REIHENFOLGE = Object.keys(AKTION) as EonAktion[];

export function EonAbgleich({ people, tarife, today }: { people: Verkaeufer[]; tarife: Tarif[]; today: string }) {
  const [zeilen, setZeilen] = useState<EonZeile[]>([]);
  const [ergebnis, setErgebnis] = useState<EonErgebnis[]>([]);
  const [gebucht, setGebucht] = useState(false);
  const [zuordnung, setZuordnung] = useState<Record<string, string>>({});
  const [datum, setDatum] = useState(today);
  const [tarif, setTarif] = useState(tarife[0]?.value ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const bekannt = useMemo(() => new Map(people.filter((p) => p.eon_kennung).map((p) => [p.eon_kennung!.toLowerCase(), p.id])), [people]);
  const unbekannt = [...new Set(zeilen.map((z) => z.kennung).filter((k) => k && !bekannt.has(k.toLowerCase())))];
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? "–";
  const anzahl = (a: EonAktion) => ergebnis.filter((e) => e.aktion === a).length;
  const t = tarife.find((x) => x.value === tarif);

  const pruefen = async (z: EonZeile[], buchen = false) => {
    const r = await eonAbgleich(z.map(({ vertragsnr, kennung, status, plz, strasse, kunde }) => ({ vertragsnr, kennung, status, plz, strasse, kunde })), buchen);
    if (!r.ok) return setError(r.error);
    setErgebnis(r.ergebnis);
    setGebucht(buchen);
  };

  const laden = (f: File) =>
    start(async () => {
      setError(null);
      setZeilen([]);
      setErgebnis([]);
      try {
        const z = parseEonListe(await readTableFile(f));
        if (!z.length) return setError("Keine Verträge erkannt. In der Datei müssen Vertragsnummern (FBN-…) stehen.");
        setZeilen(z);
        await pruefen(z);
      } catch (x) {
        setError(x instanceof Error ? x.message : "Die Datei konnte nicht gelesen werden.");
      }
    });

  const sortiert = ergebnis.map((e) => ({ e, z: zeilen[e.idx - 1] })).filter((x) => x.z).sort((a, b) => REIHENFOLGE.indexOf(a.e.aktion) - REIHENFOLGE.indexOf(b.e.aktion));
  const zuBuchen = anzahl("bestaetigt") + anzahl("storniert");

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-dashed border-white/15 p-5 text-center" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) laden(f); }}>
        <Button asChild size="lg" aria-disabled={pending}>
          <label className="cursor-pointer">
            {pending ? <Loader2 className="animate-spin" /> : <Upload />}E.ON-Liste auswählen
            <input type="file" accept=".xlsx,.csv,.txt" className="sr-only" aria-label="E.ON-Liste auswählen" disabled={pending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) laden(f); }} />
          </label>
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">Excel oder CSV. Du siehst zuerst eine Vorschau, gebucht wird erst nach deinem Klick.</p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {zeilen.length && unbekannt.length ? (
        <section className="space-y-3" data-testid="eon-kennungen">
          <h2 className="text-base font-semibold">Einmalig zuordnen: Wer ist wer?</h2>
          {unbekannt.map((k) => (
            <div key={k} className="flex flex-wrap items-center gap-2">
              <span className="min-w-40 font-mono text-sm">{k}</span>
              <Select className="w-auto min-w-44 flex-1 sm:flex-none" value={zuordnung[k] ?? ""} onChange={(e) => setZuordnung({ ...zuordnung, [k]: e.target.value })} aria-label={`Person für ${k}`}>
                <option value="">– Person wählen –</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Button size="sm" variant="secondary" disabled={pending || !zuordnung[k]} onClick={() => start(async () => { const r = await kennungSpeichern(zuordnung[k], k); if (!r.ok) return void toast.error(r.error); toast.success("Gespeichert"); await pruefen(zeilen); })}>Speichern</Button>
            </div>
          ))}
        </section>
      ) : null}

      {ergebnis.length ? (
        <section className="space-y-3" data-testid="eon-ergebnis">
          <h2 className="text-base font-semibold">{gebucht ? "Verbucht" : "Vorschau"}: {zeilen.length} Verträge in der Liste</h2>
          <div className="flex flex-wrap gap-2">{REIHENFOLGE.filter(anzahl).map((a) => <Badge key={a} variant={AKTION[a].variant}>{anzahl(a)} × {AKTION[a].label}</Badge>)}</div>
          {gebucht ? (
            <Alert tone="success">Fertig. Bestätigte Verträge zählen jetzt für die Provision.</Alert>
          ) : zuBuchen ? (
            <Button size="lg" disabled={pending} onClick={() => start(async () => { setError(null); await pruefen(zeilen, true); })}>{pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}{anzahl("bestaetigt")} bestätigen, {anzahl("storniert")} stornieren</Button>
          ) : null}
          {anzahl("nicht_gemeldet") ? (
            <div className="space-y-2 rounded-xl border border-warning/20 bg-warning-soft p-3 text-sm">
              <p>Diese Verträge kennt E.ON, wurden aber nie über die Laufliste gemeldet. Verträge, die ihr früher von Hand eingetragen habt, stehen auch hier: Die bitte <strong>nicht</strong> nachtragen, sonst zählen sie doppelt.</p>
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" className="w-auto" value={datum} max={today} onChange={(e) => setDatum(e.target.value)} aria-label="Verkaufsdatum zum Nachtragen" />
                <Select className="w-auto" value={tarif} onChange={(e) => setTarif(e.target.value)} aria-label="Tarif zum Nachtragen">{tarife.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</Select>
              </div>
            </div>
          ) : null}
          <div className="max-h-[32rem] overflow-auto rounded-xl border border-white/10">
            <Table>
              <THead><tr><TH>Ergebnis</TH><TH>Kunde</TH><TH>Verkäufer</TH><TH>Vertrag</TH></tr></THead>
              <TBody>
                {sortiert.map(({ e, z }) => {
                  const user = e.verkaeufer ?? bekannt.get(z.kennung.toLowerCase()) ?? null;
                  return (
                    <TR key={e.idx} data-testid="eon-zeile">
                      <TD>
                        <Badge variant={AKTION[e.aktion].variant}>{AKTION[e.aktion].label}</Badge>
                        {e.hinweis ? <p className="mt-1 max-w-64 text-xs text-muted-foreground">{e.hinweis}</p> : null}
                        {e.aktion === "nicht_gemeldet" && user && t ? (
                          <Button size="sm" variant="secondary" className="mt-2 flex" disabled={pending || !datum} onClick={() => start(async () => { const r = await nachtragen({ vertragsnr: z.vertragsnr, user, product: t.product, variant: t.variant, datum }); if (!r.ok) return void toast.error(r.error); toast.success("Nachgetragen"); await pruefen(zeilen); })}><Plus />Nachtragen</Button>
                        ) : null}
                      </TD>
                      <TD className="min-w-40">{e.kunde || z.kunde ? <span className="block font-medium">{e.kunde ?? z.kunde}</span> : null}{z.strasse}<span className="block text-xs text-muted-foreground">{z.plz}</span></TD>
                      <TD className="whitespace-nowrap">{user ? name(user) : <span className="font-mono text-xs">{z.kennung || "–"}</span>}</TD>
                      <TD className="whitespace-nowrap"><span className="font-mono text-xs">{z.vertragsnr}</span><span className="block text-xs text-muted-foreground">{z.status}</span></TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
