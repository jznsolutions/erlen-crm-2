"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BellRing, CalendarClock, CalendarPlus, Check, Loader2, Pencil, Save, StickyNote, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/misc";
import { TIME_ZONE, addDays, todayBerlin } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { ERINNERUNG, geplanteTermine, type LaufAdresse, type LaufTermin } from "@/lib/laufliste";
import type { ActionResult } from "@/lib/actions";
import { notizLoeschen, notizSpeichern, terminSpeichern, terminStatus } from "@/app/(portal)/laufliste/actions";

export type Run = (fn: (() => Promise<ActionResult>) | null, ok: string | null, close?: boolean) => Promise<boolean>;

const lang = new Intl.DateTimeFormat("de-DE", { timeZone: TIME_ZONE, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const uhrzeit = new Intl.DateTimeFormat("de-DE", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });

export function terminZeit(iso: string): string {
  const d = new Date(iso);
  const tag = todayBerlin(d);
  if (tag === todayBerlin()) return `Heute, ${uhrzeit.format(d)}`;
  if (tag === addDays(todayBerlin(), 1)) return `Morgen, ${uhrzeit.format(d)}`;
  return lang.format(d);
}

/** „Einheit 2 (Müller)“, beim ganzen Haus leer */
export function einheitName(a: LaufAdresse, nr: number | null): string {
  if (nr === null) return a.einheiten > 1 ? "Ganzes Haus" : "";
  const name = a.laufliste_einheiten.find((e) => e.nr === nr)?.nachname;
  if (a.einheiten === 1) return name ?? "";
  return `Einheit ${nr}${name ? ` (${name})` : ""}`;
}

const vorbei = (t: { beginn: string }) => new Date(t.beginn).getTime() < Date.now();

/** Hinweis, solange dieses Gerät keine Benachrichtigungen bekommt. */
export function PushHinweis() {
  const fehlt = useSyncExternalStore(() => () => undefined, () => typeof Notification === "undefined" || Notification.permission !== "granted", () => false);
  if (!fehlt) return null;
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <BellRing className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <span>Auf diesem Gerät sind Benachrichtigungen aus. <Link href="/benachrichtigungen" className="font-medium text-info underline">Jetzt einschalten</Link>, damit die Erinnerung aufs Handy kommt.</span>
    </p>
  );
}

function EinheitWahl({ a, nrs, nr, setNr }: { a: LaufAdresse; nrs: number[]; nr: number | null; setNr: (n: number | null) => void }) {
  if (a.einheiten === 1) return null;
  return (
    <Select value={nr ?? ""} onChange={(e) => setNr(e.target.value ? Number(e.target.value) : null)} aria-label="Gilt für">
      <option value="">Ganzes Haus</option>
      {nrs.map((n) => <option key={n} value={n}>{einheitName(a, n)}</option>)}
    </Select>
  );
}

export type Formular = { art: "termin"; nr: number | null; termin?: LaufTermin } | { art: "notiz"; nr: number | null };

function TerminFormular({ a, nrs, start, pending, run, onClose }: { a: LaufAdresse; nrs: number[]; start: Extract<Formular, { art: "termin" }>; pending: boolean; run: Run; onClose: () => void }) {
  const t = start.termin;
  const heute = todayBerlin();
  const [nr, setNr] = useState(start.nr);
  const [tag, setTag] = useState(t ? todayBerlin(new Date(t.beginn)) : addDays(heute, 1));
  const [zeit, setZeit] = useState(t ? uhrzeit.format(new Date(t.beginn)) : "17:00");
  const [erinnern, setErinnern] = useState(t?.erinnern_min ?? 60);
  const [notiz, setNotiz] = useState(t?.notiz ?? "");
  return (
    <form
      className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => terminSpeichern({ id: t?.id ?? null, adresse: a.id, nr, tag, zeit, erinnern, notiz }), t ? "Termin geändert" : "Termin gespeichert")) onClose();
      }}
    >
      <EinheitWahl a={a} nrs={nrs} nr={nr} setNr={setNr} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tag" htmlFor="termin-tag"><Input id="termin-tag" type="date" required min={heute} value={tag} onChange={(e) => setTag(e.target.value)} /></Field>
        <Field label="Uhrzeit" htmlFor="termin-zeit"><Input id="termin-zeit" type="time" required value={zeit} onChange={(e) => setZeit(e.target.value)} /></Field>
      </div>
      <Field label="Erinnerung" htmlFor="termin-erinnern">
        <Select id="termin-erinnern" value={erinnern} onChange={(e) => setErinnern(Number(e.target.value))}>
          {Object.entries(ERINNERUNG).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Field>
      <Input value={notiz} onChange={(e) => setNotiz(e.target.value)} maxLength={500} placeholder="Worum geht es? (optional)" aria-label="Notiz zum Termin" autoComplete="off" />
      <PushHinweis />
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}{t ? "Termin ändern" : "Termin speichern"}</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Abbrechen</Button>
      </div>
    </form>
  );
}

function NotizFormular({ a, nrs, start, pending, run, onClose }: { a: LaufAdresse; nrs: number[]; start: Formular; pending: boolean; run: Run; onClose: () => void }) {
  const [nr, setNr] = useState(start.nr);
  const [text, setText] = useState("");
  return (
    <form
      className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => notizSpeichern(a.id, nr, text), "Notiz gespeichert")) onClose();
      }}
    >
      <EinheitWahl a={a} nrs={nrs} nr={nr} setNr={setNr} />
      <Textarea required value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="z. B. abends ab 18 Uhr da" aria-label="Notiz" />
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={pending || !text.trim()}>{pending ? <Loader2 className="animate-spin" /> : <Save />}Notiz speichern</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Abbrechen</Button>
      </div>
    </form>
  );
}

/** Termine und Notizen einer Adresse mit den Formularen dazu. */
export function TermineNotizen({ a, nrs, leitung, me, formular, setFormular, pending, run }: {
  a: LaufAdresse; nrs: number[]; leitung: boolean; me: string; formular: Formular | null; setFormular: (f: Formular | null) => void; pending: boolean; run: Run;
}) {
  const termine = geplanteTermine(a);
  const notizen = [...a.laufliste_notizen].sort((x, y) => y.erstellt_am.localeCompare(x.erstellt_am));
  const einzeln = a.einheiten === 1 ? 1 : null;
  return (
    <>
      <section className="space-y-2" data-testid="lauf-termine">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Termine</h3>
          <Button size="sm" variant="secondary" onClick={() => setFormular({ art: "termin", nr: einzeln })}><CalendarPlus />Termin</Button>
        </div>
        {formular?.art === "termin" ? <TerminFormular key={`${formular.termin?.id}|${formular.nr}`} a={a} nrs={nrs} start={formular} pending={pending} run={run} onClose={() => setFormular(null)} /> : null}
        {termine.length ? (
          <ul className="space-y-2">
            {termine.map((t) => (
              <li key={t.id} className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-medium tabular">{terminZeit(t.beginn)} Uhr{vorbei(t) ? <Badge variant="warning">Vorbei</Badge> : null}</p>
                  {[einheitName(a, t.nr), t.notiz].filter(Boolean).length ? <p className="break-words text-xs text-muted-foreground">{[einheitName(a, t.nr), t.notiz].filter(Boolean).join(" · ")}</p> : null}
                </div>
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon-sm" disabled={pending} aria-label="Termin erledigt" title="Erledigt" onClick={() => run(() => terminStatus(t.id, "erledigt"), "Termin erledigt")}><Check /></Button>
                  <Button variant="ghost" size="icon-sm" disabled={pending} aria-label="Termin ändern" title="Ändern" onClick={() => setFormular({ art: "termin", nr: t.nr, termin: t })}><Pencil /></Button>
                  <Button variant="ghost" size="icon-sm" disabled={pending} aria-label="Termin absagen" title="Absagen" onClick={() => run(() => terminStatus(t.id, "abgesagt"), "Termin abgesagt")}><X /></Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-2" data-testid="lauf-notizen">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Notizen</h3>
          <Button size="sm" variant="secondary" onClick={() => setFormular({ art: "notiz", nr: einzeln })}><StickyNote />Notiz</Button>
        </div>
        {formular?.art === "notiz" ? <NotizFormular key={formular.nr} a={a} nrs={nrs} start={formular} pending={pending} run={run} onClose={() => setFormular(null)} /> : null}
        {notizen.length ? (
          <ul className="space-y-2">
            {notizen.map((n) => (
              <li key={n.id} className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words text-sm">{n.text}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{[a.einheiten > 1 ? einheitName(a, n.nr) : null, n.autor_name, formatDateTime(n.erstellt_am)].filter(Boolean).join(" · ")}</p>
                </div>
                {leitung || n.autor === me ? <Button variant="ghost" size="icon-sm" disabled={pending} aria-label="Notiz löschen" title="Löschen" onClick={() => run(() => notizLoeschen(n.id), "Notiz gelöscht")}><Trash2 /></Button> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}

/** Alle geplanten Termine der sichtbaren Adressen, der nächste zuerst. */
export function TerminListe({ termine, nameOf, onOpen }: { termine: (LaufTermin & { r: LaufAdresse })[]; nameOf: ((id: string | null) => string) | null; onOpen: (id: string) => void }) {
  return (
    <div className="space-y-3">
      <PushHinweis />
      {termine.length ? (
        <ul className="divide-y divide-white/[0.06]">
          {termine.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onOpen(t.r.id)} className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-white/[0.04]">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-info" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium tabular">{terminZeit(t.beginn)} Uhr{vorbei(t) ? <Badge variant="warning">Vorbei</Badge> : null}</span>
                  <span className="block truncate text-sm">{t.r.strasse ?? t.r.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[einheitName(t.r, t.nr), t.notiz, nameOf?.(t.r.zugewiesen_an)].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={CalendarClock} title="Keine geplanten Termine" description="Termine legst du direkt bei einem Potenzial an." />
      )}
    </div>
  );
}
