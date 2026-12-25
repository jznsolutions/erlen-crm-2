// Laufliste: gemeinsame Typen und reine Hilfsfunktionen (Browser und Server).
import type { PerformanceStatus } from "@/lib/metrics";

export type LaufStatus = "offen" | "nicht_angetroffen" | "erneut" | "kein_interesse" | "kein_potenzial" | "vertrag";

export const LAUF_STATUS: Record<LaufStatus, { label: string; color: string }> = {
  offen: { label: "Offen", color: "#12b5ff" },
  nicht_angetroffen: { label: "Nicht angetroffen", color: "#b06bff" },
  erneut: { label: "Erneut angehen", color: "#ffc400" },
  kein_interesse: { label: "Kein Interesse", color: "#ff3355" },
  kein_potenzial: { label: "Kein Potenzial", color: "#7c8aa8" },
  vertrag: { label: "Vertrag", color: "#00e58a" },
};

export type LaufVertrag = {
  nr: number;
  aktiv: boolean;
  verkauft_von: string | null;
  verkauft_am: string;
  record_id: string | null;
  vertragsnummer: string | null;
  performance_records: { status: PerformanceStatus } | null;
};

export type LaufEinheit = { nr: number; vorname: string | null; nachname: string | null; status?: Exclude<LaufStatus, "vertrag"> };
/** nr leer = ganzes Haus */
export type LaufTermin = { id: string; nr: number | null; beginn: string; notiz: string | null; erinnern_min: number; status: "geplant" | "erledigt" | "abgesagt" };
export type LaufNotiz = { id: string; nr: number | null; text: string; autor: string | null; autor_name: string; erstellt_am: string };

export type LaufAdresse = {
  id: string;
  gebiet: string;
  name: string;
  strasse: string | null;
  plz: string | null;
  ort: string | null;
  lat: number | null;
  lon: number | null;
  einheiten: number;
  sv_vorhanden: number;
  daten: Record<string, string>;
  zugewiesen_an: string | null;
  laufliste_einheiten: LaufEinheit[];
  laufliste_vertraege: LaufVertrag[];
  laufliste_termine: LaufTermin[];
  laufliste_notizen: LaufNotiz[];
  /** Status jeder Einheit, die kein Bestandskunde ist (aus den Daten abgeleitet) */
  stati: LaufStatus[];
  /** Das Wichtigste davon – für Farbe und Liste */
  status: LaufStatus;
};

export const LAUF_COLUMNS =
  "id, gebiet, name, strasse, plz, ort, lat, lon, einheiten, sv_vorhanden, daten, zugewiesen_an, " +
  "laufliste_einheiten(nr, vorname, nachname, status), laufliste_termine(id, nr, beginn, notiz, erinnern_min, status), laufliste_notizen(id, nr, text, autor, autor_name, erstellt_am), laufliste_vertraege(nr, aktiv, verkauft_von, verkauft_am, record_id, vertragsnummer, performance_records(status))";

export const aktiveVertraege = (a: Pick<LaufAdresse, "laufliste_vertraege">) => a.laufliste_vertraege.filter((v) => v.aktiv);

type Belegung = Pick<LaufAdresse, "einheiten" | "sv_vorhanden" | "daten" | "laufliste_einheiten" | "laufliste_vertraege">;

/**
 * Bestandskunden (SV aus der Laufliste): hier nicht klingeln. Sie belegen die hinteren Einheiten ohne eigenen Vertrag.
 * Steht ein selbst gemeldeter Kunde inzwischen auch in der Liste, zählt er nicht doppelt.
 */
export function bestandskunden(a: Belegung): { nr: number; name: string | null }[] {
  const belegt = new Set(aktiveVertraege(a).map((v) => v.nr));
  const eigene = a.laufliste_einheiten.filter((e) => belegt.has(e.nr) && e.nachname).map((e) => e.nachname!.toLowerCase());
  const alle = (a.daten["Kundennamen mit SV"] ?? "").split(/[,;\n]/).map((n) => n.trim()).filter(Boolean);
  const namen = alle.filter((n) => {
    const i = eigene.findIndex((e) => n.toLowerCase().split(/\s+/).includes(e));
    if (i >= 0) eigene.splice(i, 1);
    return i < 0;
  });
  const frei = Array.from({ length: a.einheiten }, (_, i) => a.einheiten - i).filter((nr) => !belegt.has(nr));
  const nrs = frei.slice(0, Math.max(0, a.sv_vorhanden - (alle.length - namen.length))).reverse();
  // Mehr Namen als Einheiten: beim letzten zusammenfassen, damit keiner fehlt.
  return nrs.map((nr, i) => ({ nr, name: (i === nrs.length - 1 ? namen.slice(i).join(", ") : namen[i]) || null }));
}

/** Freie Einheiten: Wohneinheiten minus Bestandskunden (SV) minus eigene Verträge. */
export function freieEinheiten(a: Belegung): number {
  return Math.max(0, a.einheiten - bestandskunden(a).length - aktiveVertraege(a).length);
}

export function einheitStatus(a: Belegung, nr: number): LaufStatus {
  if (aktiveVertraege(a).some((v) => v.nr === nr)) return "vertrag";
  return a.laufliste_einheiten.find((e) => e.nr === nr)?.status ?? "offen";
}

/** Was an der Adresse am ehesten zu tun ist, steht vorne. */
const VORRANG: LaufStatus[] = ["erneut", "nicht_angetroffen", "offen", "vertrag", "kein_interesse", "kein_potenzial"];

/** Rohdaten aus der Datenbank um die abgeleiteten Status ergänzen. */
export function mitStatus<T extends Belegung>(a: T): T & Pick<LaufAdresse, "stati" | "status"> {
  const bestand = new Set(bestandskunden(a).map((b) => b.nr));
  const stati = Array.from({ length: a.einheiten }, (_, i) => i + 1).filter((nr) => !bestand.has(nr)).map((nr) => einheitStatus(a, nr));
  return { ...a, stati, status: VORRANG.find((s) => stati.includes(s)) ?? "kein_potenzial" };
}

export const geplanteTermine = (a: Pick<LaufAdresse, "laufliste_termine">) =>
  a.laufliste_termine.filter((t) => t.status === "geplant").sort((x, y) => x.beginn.localeCompare(y.beginn));

const ZEITRAUM: Record<string, string> = { woche: "Wochenziel", monat: "Monatsziel", zeitraum: "Gesamtziel" };

/** Text nach einer Vertragsmeldung: wie viel fehlt bis zum Tagesziel? */
export function tageszielText(z: { heute: number; ziel: number | null; gesamt_ist: number | null; gesamt_ziel: number | null; zeitraum: string | null }): { haupt: string; neben: string | null; geschafft: boolean } {
  const vertraege = (n: number) => `${n} ${n === 1 ? "Vertrag" : "Verträge"}`;
  const ganz = ZEITRAUM[z.zeitraum ?? ""] ?? "Ziel";
  const neben = z.gesamt_ziel ? `${ganz}: ${z.gesamt_ist ?? 0} von ${z.gesamt_ziel}` : null;
  if (z.ziel === null) return { haupt: `${vertraege(z.heute)} heute`, neben, geschafft: false };
  if (z.gesamt_ziel && (z.gesamt_ist ?? 0) >= z.gesamt_ziel) return { haupt: `${ganz} erreicht!`, neben, geschafft: true };
  if (z.heute >= z.ziel) return { haupt: z.heute > z.ziel ? `${vertraege(z.heute - z.ziel)} über dem Tagesziel` : "Tagesziel erreicht!", neben, geschafft: true };
  return { haupt: `Noch ${vertraege(z.ziel - z.heute)} bis zum Tagesziel`, neben, geschafft: false };
}

export const ERINNERUNG: Record<number, string> = { 15: "15 Minuten vorher", 30: "30 Minuten vorher", 60: "1 Stunde vorher", 120: "2 Stunden vorher", 1440: "1 Tag vorher" };

/** US-Datum aus der Netzbetreiber-Liste (MM/TT/JJJJ) → TT.MM.JJJJ */
export function deDate(v: string): string {
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[2].padStart(2, "0")}.${m[1].padStart(2, "0")}.${m[3]}` : v;
}

/** Zeilen für die Detailansicht: nur, was an der Tür hilft – jede Angabe genau einmal. */
export function infoZeilen(a: Belegung): { label: string; value: string }[] {
  const d = a.daten;
  const out: { label: string; value: string }[] = [];
  const add = (label: string, value?: string | null) => {
    if (value) out.push({ label, value });
  };
  add("Potenzial", `${freieEinheiten(a)} von ${a.einheiten} ${a.einheiten === 1 ? "Einheit" : "Einheiten"} frei`);
  add("GEE", d["GEE liegt vor"] === "Ja" ? "Liegt vor" : d["GEE liegt vor"] ? "Fehlt noch" : null);
  add("Eigentümer", d["MFH-Eigentümername"]);
  add("Internet", d["Internet direkt Verfügbar"] ? "Sofort verfügbar" : null);
  add("Rabattcode", d["Rabattcode"] ? d["Rabattcode"] + (d["Rabatt gültig bis"] ? ` (bis ${deDate(d["Rabatt gültig bis"])})` : "") : null);
  if (d["Datum der abgeschlossenen Montage"]) add("Montage", `Erledigt am ${deDate(d["Datum der abgeschlossenen Montage"])}`);
  else if (d["Datum des abgestimmten Montagetermins"]) add("Montage", `Termin am ${deDate(d["Datum des abgestimmten Montagetermins"])}`);
  add("Achtung", d["Adresse Gesperrt"]);
  return out;
}

/** Nah beieinander liegende Punkte (Bildschirm-Pixel) zu Gruppen zusammenfassen. Liefert die Positionen im Eingabe-Array. */
export function gruppieren(pts: { x: number; y: number }[], radius: number): number[][] {
  const frei = new Set(pts.keys());
  const out: number[][] = [];
  for (const i of pts.keys()) {
    if (!frei.has(i)) continue;
    const g = [...frei].filter((j) => (pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2 <= radius ** 2);
    g.forEach((j) => frei.delete(j));
    out.push(g);
  }
  return out;
}

export type Punkt = [lat: number, lon: number];

/** Position auf der Weltkarte in Pixeln (Web-Mercator, 256er-Kacheln) – unabhängig von Ausschnitt und Drehung. */
export function weltPixel([lat, lon]: Punkt, zoom: number): { x: number; y: number } {
  const w = 256 * 2 ** zoom;
  return { x: ((lon + 180) / 360) * w, y: (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) * w };
}

/** Liegt der Punkt im gezeichneten Gebiet? (Strahlverfahren) */
export function imPolygon([y, x]: Punkt, poly: Punkt[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export type ImportZeile = { ha_id: string; strasse: string; plz: string; ort: string; lat: number; lon: number; daten: Record<string, string> };

const zahl = (v: string | undefined) => {
  const s = (v ?? "").trim().replace(",", ".");
  return s === "" ? NaN : Number(s);
};

/** Hochgeladene Tabelle (erste Zeile = Überschriften) → Adressen. Wirft einen verständlichen Fehler. */
export function parseLaufliste(table: string[][]): ImportZeile[] {
  const [rawHead, ...rows] = table;
  const head = (rawHead ?? []).map((h) => h.replace(/^\uFEFF/, "").trim());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h.toLowerCase()));
  const c = {
    ha: col("ha-id", "ha id", "haid"), name: col("name", "adresse"), str: col("strasse", "straße"), nr: col("hausnummer", "hausnr", "hnr"),
    zus: col("zusatz", "adresszusatz", "hausnummerzusatz"), plz: col("plz", "postleitzahl"), ort: col("ort", "stadt"),
    lat: col("lat", "latitude", "breitengrad"), lon: col("lon", "lng", "longitude", "längengrad"),
  };
  if (c.ha < 0 || (c.name < 0 && c.str < 0)) throw new Error("Die Datei passt nicht: Es fehlen die Spalten „HA-ID“ und „Strasse“ oder „name“.");
  if (c.lat < 0 || c.lon < 0) throw new Error("In der Datei fehlen die Koordinaten (Spalten „lat“ und „lon“). Ohne sie kann die Karte nichts anzeigen.");
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const out = rows
    .filter((r) => r.some((v) => v.trim() !== ""))
    .map((r, i): ImportZeile => {
      const [vorKomma, nachKomma = ""] = get(r, c.name).split(/,(.*)/s);
      const plzOrt = nachKomma.trim().match(/^(\d{5})\s*(.*)$/);
      const strasse = c.str >= 0 && get(r, c.str) ? `${get(r, c.str)} ${get(r, c.nr)}${get(r, c.zus)}`.trim() : vorKomma.trim();
      const lat = zahl(get(r, c.lat));
      const lon = zahl(get(r, c.lon));
      const ha_id = get(r, c.ha);
      if (!ha_id || !strasse || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error(`Zeile ${i + 2}: Adresse, HA-ID oder Koordinaten fehlen.`);
      const daten = Object.fromEntries(head.map((h, j) => [h, get(r, j)]).filter(([h, v]) => h && v && !["lat", "lon", "name"].includes(h.toLowerCase())));
      return { ha_id, strasse, plz: get(r, c.plz) || (plzOrt?.[1] ?? ""), ort: get(r, c.ort) || (plzOrt?.[2] ?? ""), lat, lon, daten };
    });
  if (!out.length) throw new Error("In der Datei stehen keine Adressen.");
  return out;
}

export type EonZeile = { vertragsnr: string; kennung: string; produkt: string; status: string; plz: string; strasse: string; kunde: string };

/**
 * E.ON-Liste vom Partner lesen. Die Datei hat keine Überschriften, deshalb werden die Spalten
 * am Inhalt erkannt: FBN-… · PP-… · Status · „57080 Siegen Waldstraße 12“ · Ort.
 */
export function parseEonListe(table: string[][]): EonZeile[] {
  const out: EonZeile[] = [];
  // Namen stehen nur manchmal in der Liste – dann mit Überschrift (Kunde, Name, Vorname, Nachname).
  const kopf = table.find((r) => r.some((v) => /^(kunde|kundenname|name|vorname|nachname)$/i.test(v.trim())) && !r.some((v) => /^FBN-?\w+/i.test(v.trim())));
  const nameSpalten = (kopf ?? []).flatMap((v, i) => (/^(kunde|kundenname|name|vorname|nachname)$/i.test(v.trim()) ? [i] : []));
  for (const r of table) {
    const cells = r.map((v) => v.replace(/\s+/g, " ").trim());
    const vertragsnr = cells.find((v) => /^FBN-?\w+/i.test(v));
    if (!vertragsnr) continue;
    const adresse = cells.find((v) => /^\d{5} \S/.test(v)) ?? "";
    const plz = adresse.slice(0, 5);
    let strasse = adresse.slice(6);
    const ort = cells.filter((v) => v && strasse.toLowerCase().startsWith(v.toLowerCase() + " ")).sort((a, b) => b.length - a.length)[0];
    strasse = ort ? strasse.slice(ort.length + 1) : strasse.replace(/^\S+ /, "");
    out.push({
      vertragsnr: vertragsnr.toUpperCase(),
      kennung: cells.find((v) => /^PP-/i.test(v)) ?? "",
      produkt: cells.find((v) => /highspeed|glasfaser|e\.?on/i.test(v)) ?? "",
      status: cells.find((v) => /^(in)?aktiv|abgebroch|storn|abgelehn|widerr|gek(ü|ue)nd|bearbeitung|offen|bestätigt|geschaltet|neu$/i.test(v)) ?? "",
      plz,
      strasse: strasse.trim(),
      kunde: nameSpalten.map((i) => cells[i]).filter(Boolean).join(" "),
    });
  }
  return [...new Map(out.map((z) => [z.vertragsnr, z])).values()];
}

export type EonAktion = "bestaetigt" | "storniert" | "unveraendert" | "offen" | "altbestand" | "abweichung" | "nicht_gemeldet" | "fehler";
