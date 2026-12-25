"use client";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { CalendarClock, Check, FileSignature, List, Loader2, Map as MapIcon, PenTool, Undo2, Upload, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Alert, EmptyState, Skeleton } from "@/components/ui/misc";
import { formatNumber } from "@/lib/format";
import { aktiveVertraege, freieEinheiten, geplanteTermine, imPolygon, LAUF_COLUMNS, LAUF_STATUS, mitStatus, type LaufAdresse, type LaufStatus, type Punkt } from "@/lib/laufliste";
import type { Tarif, Verkaeufer } from "@/lib/laufliste-queries";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { zuweisen } from "@/app/(portal)/laufliste/actions";
import { AdresseDialog } from "./adresse-dialog";
import { ErfolgDialog, type Erfolg } from "./erfolg-dialog";
import { ImportDialog } from "./import-dialog";
import { SchnellmeldungDialog } from "./schnellmeldung";
import { TerminListe } from "./termine-notizen";

const LauflisteMap = dynamic(() => import("./map").then((m) => m.LauflisteMap), { ssr: false, loading: () => <Skeleton className="h-[62dvh] w-full rounded-2xl" /> });

const PERSON_FARBEN = ["#4f8bff", "#f08550", "#34e3a0", "#fbc94a", "#ec4899", "#22d3ee", "#a78bfa", "#ff7b86", "#84cc16", "#d6a06b"];
const NIEMAND = "niemand";
const LEER: ReadonlySet<string> = new Set();
const LISTE_MAX = 200;

async function ladeAdressen(): Promise<LaufAdresse[]> {
  const db = createClient();
  const all: LaufAdresse[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("laufliste_adressen").select(LAUF_COLUMNS).order("id").range(from, from + 999);
    if (error) throw error;
    all.push(...(data as unknown as LaufAdresse[]).map(mitStatus));
    if (data.length < 1000) return all;
  }
}

/** Ein Punkt je vorkommendem Status, damit gemischte Häuser auffallen. */
function StatusPunkte({ stati }: { stati: LaufStatus[] }) {
  const s = [...new Set(stati)];
  return (
    <span className="flex w-5 shrink-0 flex-wrap justify-center gap-0.5" title={s.map((x) => LAUF_STATUS[x].label).join(", ")}>
      {(s.length ? s : (["kein_potenzial"] as LaufStatus[])).map((x) => <span key={x} aria-hidden className={cn("rounded-full", s.length > 1 ? "size-2" : "size-2.5")} style={{ background: LAUF_STATUS[x].color }} />)}
    </span>
  );
}

function Kachel({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-display text-xl font-bold tabular">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}

export function LauflisteView({ startAdresse, leitung, me, people, tarife, today }: { startAdresse?: string; leitung: boolean; me: string; people: Verkaeufer[]; tarife: Tarif[]; today: string }) {
  const [rows, setRows] = useState<LaufAdresse[] | null>(null);
  const [fehler, setFehler] = useState(false);
  const [gebiet, setGebiet] = useState("");
  const [status, setStatus] = useState<LaufStatus | "">("");
  const [person, setPerson] = useState("");
  const [suche, setSuche] = useState("");
  const [ansicht, setAnsicht] = useState<"karte" | "liste" | "termine">("karte");
  const [farbe, setFarbe] = useState<"status" | "person">("status");
  const [offen, setOffen] = useState<string | null>(startAdresse ?? null);
  const [dialog, setDialog] = useState<"import" | "schnell" | null>(null);
  const [erfolg, setErfolg] = useState<Erfolg | null>(null);
  const [zeichnen, setZeichnen] = useState(false);
  const [polygon, setPolygon] = useState<Punkt[]>([]);
  const [nurFreie, setNurFreie] = useState(true);
  const [ziel, setZiel] = useState("");
  const [pending, start] = useTransition();

  const load = useCallback(async () => {
    try {
      setRows(await ladeAdressen());
      setFehler(false);
    } catch {
      setFehler(true);
    }
  }, []);
  // Änderungen des Teams alle 30 Sekunden nachladen (nur wenn die Seite sichtbar ist)
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const gebiete = useMemo(() => [...new Set((rows ?? []).map((r) => r.gebiet))].sort((a, b) => a.localeCompare(b, "de")), [rows]);
  const imGebiet = useMemo(() => (rows ?? []).filter((r) => !gebiet || r.gebiet === gebiet), [rows, gebiet]);
  const shown = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return imGebiet.filter(
      (r) =>
        (!status || r.stati.includes(status)) &&
        (!person || (person === NIEMAND ? !r.zugewiesen_an : r.zugewiesen_an === person)) &&
        (!q || r.name.toLowerCase().includes(q) || r.laufliste_einheiten.some((e) => `${e.vorname ?? ""} ${e.nachname ?? ""}`.toLowerCase().includes(q))),
    );
  }, [imGebiet, status, person, suche]);

  const nameOf = useCallback((id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? "Ehemaliger Mitarbeiter" : "Nicht verteilt"), [people]);
  // Je Wohneinheit eine Farbe
  const farbenOf = useCallback(
    (a: LaufAdresse) => {
      if (farbe === "status") return (a.stati.length ? a.stati : [a.status]).map((s) => LAUF_STATUS[s].color);
      const i = people.findIndex((p) => p.id === a.zugewiesen_an);
      return [i < 0 ? "#7c8aa8" : PERSON_FARBEN[i % PERSON_FARBEN.length]];
    },
    [farbe, people],
  );

  const markiert = useMemo(
    () => (zeichnen && polygon.length > 2 ? shown.filter((r) => r.lat !== null && r.lon !== null && (!nurFreie || !r.zugewiesen_an) && imPolygon([r.lat, r.lon], polygon)) : []),
    [zeichnen, polygon, shown, nurFreie],
  );
  const markiertIds = useMemo(() => (markiert.length ? new Set(markiert.map((r) => r.id)) : LEER), [markiert]);
  const addPoint = useCallback((p: Punkt) => setPolygon((old) => [...old, p]), []);
  const zeichnenEnde = () => { setZeichnen(false); setPolygon([]); };

  const verteilen = (user: string | null) =>
    start(async () => {
      const r = await zuweisen(markiert.map((m) => m.id), user);
      if (!r.ok) return void toast.error(r.error);
      await load();
      setPolygon([]);
      toast.success(user ? `${r.data?.anzahl} Adressen an ${nameOf(user)} verteilt` : `Zuweisung bei ${r.data?.anzahl} Adressen aufgehoben`);
    });

  const verteilung = useMemo(
    () =>
      people
        .map((p, i) => {
          const own = imGebiet.filter((r) => r.zugewiesen_an === p.id);
          return { ...p, farbe: PERSON_FARBEN[i % PERSON_FARBEN.length], anzahl: own.length, erledigt: own.filter((r) => !r.stati.includes("offen")).length, vertraege: own.reduce((s, r) => s + aktiveVertraege(r).length, 0) };
        })
        .filter((p) => p.anzahl > 0),
    [people, imGebiet],
  );

  if (fehler && !rows) return <Alert tone="danger">Die Laufliste konnte nicht geladen werden. <button className="underline" onClick={() => void load()}>Noch einmal versuchen</button></Alert>;
  if (!rows) return <div className="space-y-4"><Skeleton className="h-20 w-full rounded-2xl" /><Skeleton className="h-[62dvh] w-full rounded-2xl" /></div>;

  const aktuell = offen ? rows.find((r) => r.id === offen) : undefined;
  const stati = imGebiet.flatMap((r) => r.stati);
  const anzahl = (...s: LaufStatus[]) => stati.filter((x) => s.includes(x)).length;
  const offene = anzahl("offen");
  const vertraege = imGebiet.reduce((s, r) => s + aktiveVertraege(r).length, 0);
  const unverteilt = imGebiet.filter((r) => !r.zugewiesen_an).length;
  const bearbeitet = stati.length - offene;
  const termine = shown.flatMap((r) => geplanteTermine(r).map((t) => ({ ...t, r }))).sort((x, y) => x.beginn.localeCompare(y.beginn));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {leitung ? <Button onClick={() => setDialog("import")}><Upload />Liste hochladen</Button> : null}
        {leitung && rows.length ? (
          <Button variant="secondary" aria-pressed={zeichnen} onClick={() => { if (zeichnen) zeichnenEnde(); else { setAnsicht("karte"); setZeichnen(true); } }}><PenTool />{zeichnen ? "Verteilen beenden" : "Gebiet verteilen"}</Button>
        ) : null}
        {tarife.length ? <Button variant="secondary" onClick={() => setDialog("schnell")}><FileSignature />Vertrag ohne Laufliste</Button> : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={MapIcon} title={leitung ? "Noch keine Laufliste" : "Dir sind noch keine Potenziale zugewiesen"} description={leitung ? "Lade eine Liste hoch und verteile sie anschließend auf der Karte." : "Sobald die Leitung dir ein Gebiet zuteilt, siehst du es hier und bekommst eine Nachricht."} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kachel label="Adressen" value={formatNumber(imGebiet.length)} hint={`${formatNumber(imGebiet.reduce((s, r) => s + freieEinheiten(r), 0))} freie Einheiten`} />
            <Kachel label="Noch offen" value={formatNumber(offene)} hint={`Wohneinheiten · ${formatNumber(bearbeitet)} bearbeitet`} />
            <Kachel label="Verträge" value={formatNumber(vertraege)} hint={bearbeitet ? `${formatNumber(Math.round((vertraege / bearbeitet) * 100))} % der bearbeiteten` : undefined} />
            {leitung ? <Kachel label="Nicht verteilt" value={formatNumber(unverteilt)} hint={`${verteilung.length} ${verteilung.length === 1 ? "Person" : "Personen"} im Gebiet`} /> : <Kachel label="Erneut angehen" value={formatNumber(anzahl("erneut", "nicht_angetroffen"))} hint="inkl. nicht angetroffen" />}
          </div>

          <Card className="space-y-3 p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:[&>*]:w-auto lg:[&>input]:flex-1">
              {gebiete.length > 1 ? (
                <Select value={gebiet} onChange={(e) => setGebiet(e.target.value)} aria-label="Gebiet"><option value="">Alle Gebiete</option>{gebiete.map((g) => <option key={g}>{g}</option>)}</Select>
              ) : null}
              <Select value={status} onChange={(e) => setStatus(e.target.value as LaufStatus | "")} aria-label="Status">
                <option value="">Alle Status</option>
                {Object.entries(LAUF_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
              </Select>
              {leitung ? (
                <Select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Zugewiesen an">
                  <option value="">Alle Personen</option><option value={NIEMAND}>Nicht verteilt</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              ) : null}
              <Input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Straße oder Nachname" aria-label="Suche" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex w-fit gap-1 rounded-full border border-white/10 p-1">
                {([["karte", "Karte", MapIcon], ["liste", "Liste", List], ["termine", termine.length ? `Termine (${termine.length})` : "Termine", CalendarClock]] as const).map(([k, l, Icon]) => (
                  <button key={k} type="button" aria-pressed={ansicht === k} onClick={() => { setAnsicht(k); if (k !== "karte") zeichnenEnde(); }} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition", ansicht === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5")}><Icon className="size-4" />{l}</button>
                ))}
              </div>
              {leitung && ansicht === "karte" ? (
                <Select className="w-auto" value={farbe} onChange={(e) => setFarbe(e.target.value as "status" | "person")} aria-label="Farben"><option value="status">Farbe: Status</option><option value="person">Farbe: Person</option></Select>
              ) : null}
            </div>

            {zeichnen ? (
              <div className="space-y-3 rounded-xl border border-[#818cf8]/30 bg-[#818cf8]/10 p-3" data-testid="verteilen">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">
                    {polygon.length < 3 ? "Tippe auf der Karte die Ecken des Gebiets an (mindestens 3)." : <><strong className="tabular">{markiert.length} Adressen</strong> mit {markiert.reduce((s, r) => s + freieEinheiten(r), 0)} freien Einheiten ausgewählt</>}
                  </p>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" disabled={!polygon.length} onClick={() => setPolygon(polygon.slice(0, -1))}><Undo2 />Punkt zurück</Button>
                    <Button size="sm" variant="ghost" disabled={!polygon.length} onClick={() => setPolygon([])}><X />Neu</Button>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={nurFreie} onChange={(e) => setNurFreie(e.target.checked)} />Nur noch nicht verteilte Adressen</label>
                <div className="flex flex-wrap gap-2">
                  <Select className="min-w-44 flex-1" value={ziel} onChange={(e) => setZiel(e.target.value)} aria-label="Verteilen an">
                    <option value="">– Person wählen –</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                  <Button disabled={pending || !ziel || !markiert.length} onClick={() => verteilen(ziel)}>{pending ? <Loader2 className="animate-spin" /> : <Check />}Verteilen</Button>
                  {!nurFreie ? <Button variant="secondary" disabled={pending || !markiert.some((m) => m.zugewiesen_an)} onClick={() => verteilen(null)}><UserMinus />Zuweisung aufheben</Button> : null}
                </div>
              </div>
            ) : null}

            {ansicht === "karte" ? (
              <>
                <LauflisteMap rows={shown} farbenOf={farbenOf} selected={markiertIds} drawing={zeichnen} polygon={polygon} onAddPoint={addPoint} onOpen={setOffen} fitKey={`${gebiet}|${person}`} />
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {(farbe === "status" ? Object.values(LAUF_STATUS).map((s) => [s.label, s.color]) : [...verteilung.map((v) => [v.name, v.farbe]), ["Nicht verteilt", "#7c8aa8"]]).map(([l, c]) => (
                    <li key={l} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full" style={{ background: c }} />{l}</li>
                  ))}
                </ul>
              </>
            ) : ansicht === "termine" ? (
              <TerminListe termine={termine} nameOf={leitung ? nameOf : null} onOpen={setOffen} />
            ) : shown.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {[...shown].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true })).slice(0, LISTE_MAX).map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setOffen(r.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-white/[0.04]">
                      <StatusPunkte stati={r.stati} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.strasse ?? r.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{[r.laufliste_einheiten.map((e) => e.nachname).filter(Boolean).join(", ") || r.ort, leitung ? nameOf(r.zugewiesen_an) : null].filter(Boolean).join(" · ")}</span>
                      </span>
                      <Badge>{freieEinheiten(r)} frei</Badge>
                    </button>
                  </li>
                ))}
                {shown.length > LISTE_MAX ? <li className="px-2 py-3 text-xs text-muted-foreground">{shown.length - LISTE_MAX} weitere – bitte Suche oder Filter nutzen.</li> : null}
              </ul>
            ) : null}
            {shown.length === 0 && ansicht !== "termine" ? <p className="py-2 text-center text-sm text-muted-foreground">Keine Adressen für diese Auswahl.</p> : null}
          </Card>

          {leitung && verteilung.length ? (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Verteilung</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {verteilung.map((v) => (
                  <button key={v.id} type="button" aria-pressed={person === v.id} onClick={() => setPerson(person === v.id ? "" : v.id)} className={cn("glass-card rounded-2xl border p-4 text-left", person === v.id && "ring-2 ring-ring")}>
                    <span className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden className="size-2.5 rounded-full" style={{ background: v.farbe }} />{v.name}</span>
                    <span className="mt-1 block text-xs text-muted-foreground tabular">{v.anzahl} Adressen · {v.erledigt} bearbeitet · {v.vertraege} {v.vertraege === 1 ? "Vertrag" : "Verträge"}</span>
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-[image:var(--brand-gradient)]" style={{ width: `${(v.erledigt / v.anzahl) * 100}%` }} /></span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      {aktuell ? <AdresseDialog key={aktuell.id} a={aktuell} leitung={leitung} me={me} people={people} tarife={tarife} today={today} onClose={() => setOffen(null)} onChanged={load} onVertrag={setErfolg} /> : null}
      {dialog === "import" ? <ImportDialog gebiete={gebiete.filter((g) => g !== "Ohne Laufliste")} onClose={() => setDialog(null)} onDone={async (g) => { await load(); setGebiet(g); setDialog(null); }} /> : null}
      {dialog === "schnell" ? <SchnellmeldungDialog tarife={tarife} today={today} onClose={() => setDialog(null)} onChanged={load} onVertrag={(anzahl) => setErfolg({ anzahl, user: me, name: null })} /> : null}
      {erfolg ? <ErfolgDialog erfolg={erfolg} onClose={() => setErfolg(null)} /> : null}
    </div>
  );
}
