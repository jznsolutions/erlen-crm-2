import { describe, expect, it } from "vitest";
import { bestandskunden, freieEinheiten, gruppieren, imPolygon, infoZeilen, mitStatus, parseEonListe, parseLaufliste, tageszielText, type LaufVertrag, type Punkt, weltPixel } from "@/lib/laufliste";
import { parsePastedTable } from "@/lib/partner-sync";

const CSV = [
  "name;HA-ID;Strasse;Hausnummer;Zusatz;PLZ;Ort;Anzahl NE;Anzahl SV;Kategorie;SV-Potenzial;lat;lon",
  '"Am Beispielgarten 2, 57000 Musterstadt";HA1;Am Beispielgarten;2;a;57000;Musterstadt;3;1;GEE / SV offen;2;50.85;8.01',
  '"Probeweg 35, 57000 Musterstadt";HA2;Probeweg;35;;57000;Musterstadt;1;0;GEE / Kein SV;1;50,86;8,02',
].join("\n");
const vertrag = (nr: number, aktiv = true) => ({ nr, aktiv }) as LaufVertrag;

describe("Laufliste hochladen", () => {
  it("setzt den Adresszusatz direkt in die Adresse und versteht Dezimalkommas", () => {
    const r = parseLaufliste(parsePastedTable(CSV));
    expect(r.map((x) => x.strasse)).toEqual(["Am Beispielgarten 2a", "Probeweg 35"]);
    expect(r[1]).toMatchObject({ ha_id: "HA2", plz: "57000", ort: "Musterstadt", lat: 50.86, lon: 8.02 });
    expect(r[0].daten).toMatchObject({ "Anzahl NE": "3", "HA-ID": "HA1" });
    expect(r[0].daten).not.toHaveProperty("lat");
  });
  it("kommt ohne Straßen-Spalten aus und meldet fehlende Koordinaten verständlich", () => {
    expect(parseLaufliste([["name", "HA-ID", "lat", "lon"], ["Probeweg 1, 57000 Musterstadt", "H", "50", "8"]])[0]).toMatchObject({ strasse: "Probeweg 1", plz: "57000", ort: "Musterstadt" });
    expect(() => parseLaufliste([["name", "HA-ID"], ["Probeweg 1", "H"]])).toThrow(/Koordinaten/);
    expect(() => parseLaufliste([["name", "HA-ID", "lat", "lon"], ["Probeweg 1", "H", "", "8"]])).toThrow(/Zeile 2/);
  });
});

describe("Angaben an der Tür", () => {
  it("fasst SV-Angaben zu einer Zeile zusammen, ohne HA-ID und ohne Adresse", () => {
    const a = { einheiten: 4, sv_vorhanden: 1, laufliste_einheiten: [], laufliste_vertraege: [vertrag(1), vertrag(2, false)], daten: { "GEE liegt vor": "Nein", "MFH-Eigentümername": "Muster", Rabattcode: "ABC", "Rabatt gültig bis": "11/30/2026" } };
    expect(freieEinheiten(a)).toBe(2);
    expect(infoZeilen(a)).toEqual([
      { label: "Potenzial", value: "2 von 4 Einheiten frei" },
      { label: "GEE", value: "Fehlt noch" },
      { label: "Eigentümer", value: "Muster" },
      { label: "Rabattcode", value: "ABC (bis 30.11.2026)" },
    ]);
  });
});

describe("Bestandskunden", () => {
  const haus = (sv: number, namen: string, eigene: string[] = []) => ({
    einheiten: 4, sv_vorhanden: sv, daten: { "Kundennamen mit SV": namen } as Record<string, string>,
    laufliste_einheiten: eigene.map((nachname, i) => ({ nr: i + 1, vorname: "Kim", nachname })), laufliste_vertraege: eigene.map((_, i) => vertrag(i + 1)),
  });
  it("nennt jeden Kunden mit SV, fehlende Namen bleiben sichtbar offen", () => {
    expect(bestandskunden(haus(2, "Max Muster, Eva Beispiel"))).toEqual([{ nr: 3, name: "Max Muster" }, { nr: 4, name: "Eva Beispiel" }]);
    expect(bestandskunden(haus(2, "Max Muster"))).toEqual([{ nr: 3, name: "Max Muster" }, { nr: 4, name: null }]);
    expect(bestandskunden(haus(1, "Max Muster, Eva Beispiel"))).toEqual([{ nr: 4, name: "Max Muster, Eva Beispiel" }]);
    expect(freieEinheiten(haus(2, "Max Muster"))).toBe(2);
  });
  it("zählt einen selbst gewonnenen Kunden nicht doppelt, sobald er in der neuen Liste steht", () => {
    const a = haus(2, "Kim Neu, Max Muster", ["Neu"]);
    expect(bestandskunden(a)).toEqual([{ nr: 4, name: "Max Muster" }]);
    expect(freieEinheiten(a)).toBe(2);
  });
});

describe("Status je Wohneinheit", () => {
  const haus = (stati: Record<number, "erneut" | "kein_interesse" | "offen">, vertraege: number[] = [], sv = 0) =>
    mitStatus({ einheiten: 4, sv_vorhanden: sv, daten: {}, laufliste_einheiten: Object.entries(stati).map(([nr, status]) => ({ nr: Number(nr), vorname: null, nachname: null, status })), laufliste_vertraege: vertraege.map((n) => vertrag(n)) });
  it("mischt Vertrag, Erneut angehen und offen in einem Haus", () => {
    expect(haus({ 2: "erneut" }, [1])).toMatchObject({ stati: ["vertrag", "erneut", "offen", "offen"], status: "erneut" });
    // ein Vertrag überdeckt offene Einheiten nicht
    expect(haus({}, [1])).toMatchObject({ status: "offen" });
    expect(haus({ 1: "erneut" }, [1, 2, 3, 4])).toMatchObject({ status: "vertrag" });
  });
  it("zählt Bestandskunden nicht mit", () => {
    expect(haus({ 1: "kein_interesse" }, [], 3)).toMatchObject({ stati: ["kein_interesse"], status: "kein_interesse" });
    expect(haus({}, [], 4)).toMatchObject({ stati: [], status: "kein_potenzial" });
  });
});

describe("Tagesziel nach einem Vertrag", () => {
  const z = (heute: number, ziel: number | null, ist: number | null = null, soll: number | null = null) => tageszielText({ heute, ziel, gesamt_ist: ist, gesamt_ziel: soll, zeitraum: soll ? "monat" : null });
  it("sagt, was noch fehlt", () => {
    expect(z(1, 2, 21, 60)).toEqual({ haupt: "Noch 1 Vertrag bis zum Tagesziel", neben: "Monatsziel: 21 von 60", geschafft: false });
    expect(z(2, 5).haupt).toBe("Noch 3 Verträge bis zum Tagesziel");
    expect(z(2, 2)).toMatchObject({ haupt: "Tagesziel erreicht!", geschafft: true });
    expect(z(4, 2).haupt).toBe("2 Verträge über dem Tagesziel");
    expect(z(1, 0, 60, 60).haupt).toBe("Monatsziel erreicht!");
    expect(z(1, null).haupt).toBe("1 Vertrag heute");
  });
});

describe("Karte", () => {
  it("rechnet Koordinaten in Karten-Pixel um", () => {
    expect(weltPixel([0, 0], 0)).toEqual({ x: 128, y: 128 });
    expect(weltPixel([85.0511287798, -180], 1).y).toBeCloseTo(0, 3);
  });
  it("fasst nahe Punkte zusammen und verliert keinen", () => {
    expect(gruppieren([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 5, y: 5 }, { x: 104, y: 0 }, { x: 300, y: 0 }], 20)).toEqual([[0, 2], [1, 3], [4]]);
  });
});

describe("Polygon", () => {
  const form: Punkt[] = [[0, 0], [0, 10], [10, 10], [10, 6], [4, 6], [4, 0]]; // L-Form
  it("erkennt Punkte auch bei eingebuchteten Gebieten", () => {
    expect(imPolygon([2, 2], form)).toBe(true);
    expect(imPolygon([8, 8], form)).toBe(true);
    expect(imPolygon([8, 2], form)).toBe(false);
    expect(imPolygon([2, 2], form.slice(0, 2))).toBe(false);
  });
});

describe("E.ON-Liste", () => {
  it("liest die Liste ohne Überschriften und trennt den Ort von der Straße", () => {
    const zeile = (nr: string, status: string, adresse: string, ort: string) => [nr, "1", "E.ON Highspeed 1000_V2", status, "PP-ES-Test", "0", "1", "0", "0", "0", "0", "0", "BVM", "", adresse, ort];
    const r = parseEonListe([
      zeile("FBN-V01", "Aktiv", "57000 Musterstadt Unter dem Muster 15", "Musterstadt"),
      zeile("FBN-V02", "Abgebrochen", "61348 Bad Homburg Am Weg 3 b ", "Bad Homburg"),
      zeile("FBN-V02", "Abgebrochen", "61348 Bad Homburg Am Weg 3 b ", "Bad Homburg"),
      ["Summe", "2"],
    ]);
    expect(r).toEqual([
      { vertragsnr: "FBN-V01", kennung: "PP-ES-Test", produkt: "E.ON Highspeed 1000_V2", status: "Aktiv", plz: "57000", strasse: "Unter dem Muster 15", kunde: "" },
      { vertragsnr: "FBN-V02", kennung: "PP-ES-Test", produkt: "E.ON Highspeed 1000_V2", status: "Abgebrochen", plz: "61348", strasse: "Am Weg 3 b", kunde: "" },
    ]);
  });
  it("übernimmt Kundennamen, falls die Liste welche mit Überschrift enthält", () => {
    const r = parseEonListe([["Vertrag", "Vorname", "Nachname", "Status", "Adresse"], ["FBN-1", "Max", "Muster", "Aktiv", "57000 Musterstadt Probeweg 1"]]);
    expect(r[0].kunde).toBe("Max Muster");
  });
});
