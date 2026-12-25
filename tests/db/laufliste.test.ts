import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, connect, expectDbError, one, type Db } from "./helpers";
import { createOrg, type Org } from "./fixtures";

let db: Db;
let o: Org;
let today = "";
const A: Record<string, string> = {};

beforeAll(async () => {
  db = await connect();
  await db.query("delete from public.laufliste_adressen");
  o = await createOrg(db);
  await db.query(`update public.organization_settings set value = '{"scope": "agentur"}' where key = 'gong'`);
  today = (await one<{ d: string }>(db, "select private.today_berlin()::text d")).d;
});
afterAll(async () => close(db));

async function as(user: string | null) {
  await db.query("reset role");
  if (!user) return;
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
}
const visible = async () => (await db.query("select ha_id from public.laufliste_adressen order by ha_id")).rows.map((r) => r.ha_id);
const row = (ha: string, strasse: string, ne: number, extra = {}) => ({
  ha_id: ha, strasse, plz: "57000", ort: "Musterstadt", lat: 50.85, lon: 8,
  daten: { "HA-ID": ha, "Anzahl NE": String(ne), "Anzahl SV": "0", "SV-Potenzial": String(ne), Kategorie: "GEE / Kein SV", "Kundennamen mit SV": "0", "EFH/MFH": ne > 2 ? "MFH" : "EFH", "GEE liegt vor": "Ja", ...extra },
});
const importRows = [row("HA1", "Musterstraße 1", 1), row("HA2", "Musterstraße 2a", 4, { "Kundennamen mit SV": "Muster Max" }), row("HA3", "Probeweg 35", 1), row("HA4", "Probeweg 36", 1)];
const melden = async (id: string, nrs: number[], user: string | null = null) => {
  await db.query("select public.laufliste_namen($1, $2::jsonb)", [id, JSON.stringify(Object.fromEntries(nrs.map((n) => [n, { vorname: `Vor${n}`, nachname: `Nach${n}` }])))]);
  return db.query("select public.laufliste_vertrag_melden($1, $2::int[], $3, null, null, $4)", [id, nrs, o.product, user]);
};
const kunden = (...n: string[]) => JSON.stringify(n.map((nachname) => ({ vorname: "Kim", nachname })));
const board = async () =>
  Object.fromEntries((await db.query("select user_id, total::int from public.get_leaderboard($1, $1)", [today])).rows.map((r) => [r.user_id, r.total]));
const abgleich = async (rows: object[], buchen: boolean) =>
  (await db.query("select idx, aktion, hinweis, kunde from public.eon_abgleich($1::jsonb, $2)", [JSON.stringify(rows), buchen])).rows;
const status = async (id: string) => (await one<{ s: string }>(db, "select status s from public.laufliste_adressen where id = $1", [id])).s;

describe("Laufliste: Sichtbarkeit und Verteilung", () => {
  it("nur Leitung lädt hoch; danach sieht kein Vertriebspartner etwas", async () => {
    for (const u of [o.partner1, o.teamleiterA, o.ausbilder]) {
      await as(u);
      await expectDbError(db, "select public.laufliste_import('Test', '[]'::jsonb)", [], /Berechtigung/);
    }
    await as(o.agenturleiter);
    expect((await one<{ n: number }>(db, "select public.laufliste_import('Musterdorf', $1::jsonb) n", [JSON.stringify(importRows)])).n).toBe(4);
    expect(await visible()).toEqual(["HA1", "HA2", "HA3", "HA4"]);
    for (const r of (await db.query("select ha_id, id from public.laufliste_adressen")).rows) A[r.ha_id] = r.id;
    for (const u of [o.partner1, o.teamleiterA]) {
      await as(u);
      expect(await visible()).toEqual([]);
      expect((await db.query("select * from public.laufliste_rohdaten")).rowCount).toBe(0);
    }
  });

  it("Infos an der Tür sind ausgedünnt, Rohdaten sieht nur die Leitung", async () => {
    await as(o.admin);
    const d = await one<{ name: string; daten: Record<string, string>; einheiten: number }>(db, "select name, daten, einheiten from public.laufliste_adressen where id = $1", [A.HA2]);
    expect(d.name).toBe("Musterstraße 2a, 57000 Musterstadt");
    expect(d.einheiten).toBe(4);
    expect(d.daten).toEqual({ "EFH/MFH": "MFH", "GEE liegt vor": "Ja", "Kundennamen mit SV": "Muster Max" });
    expect((await db.query("select * from public.laufliste_rohdaten")).rowCount).toBe(4);
  });

  it("Zuweisen: Person sieht nur ihre Potenziale und bekommt eine Nachricht", async () => {
    await as(o.partner1);
    await expectDbError(db, "select public.laufliste_zuweisen($1::uuid[], $2)", [[A.HA1], o.partner1], /Berechtigung/);
    await as(o.agenturleiter);
    expect((await one<{ n: number }>(db, "select public.laufliste_zuweisen($1::uuid[], $2) n", [[A.HA1, A.HA2, A.HA3], o.partner1])).n).toBe(3);
    await db.query("select public.laufliste_zuweisen($1::uuid[], $2)", [[A.HA4], o.partner2]);
    await expectDbError(db, "select public.laufliste_zuweisen($1::uuid[], $2)", [[A.HA4], o.inaktiv], /nicht aktiv/);
    await as(o.partner1);
    expect(await visible()).toEqual(["HA1", "HA2", "HA3"]);
    expect((await db.query("select * from public.notifications where type = 'laufliste'")).rowCount).toBe(1);
    await as(o.partner2);
    expect(await visible()).toEqual(["HA4"]);
    await expectDbError(db, "select public.laufliste_status($1, 'erneut')", [A.HA1], /Kein Zugriff/);
    await expectDbError(db, "select public.laufliste_namen($1, '{\"1\":{\"nachname\":\"X\"}}')", [A.HA1], /Kein Zugriff/);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{1}', $2)", [A.HA1, o.product], /Kein Zugriff/);
    // direkte Änderungen an den Tabellen sind gesperrt
    await expectDbError(db, "update public.laufliste_adressen set zugewiesen_an = $1", [o.partner2], /permission denied/);
    await expectDbError(db, "insert into public.laufliste_vertraege (adresse_id, nr, verkauft_am) values ($1, 1, current_date)", [A.HA4], /permission denied/);
  });

  it("Nachnamen je Wohneinheit speichern und löschen", async () => {
    await as(o.partner1);
    await db.query("select public.laufliste_namen($1, $2::jsonb)", [A.HA2, JSON.stringify({ 1: { vorname: "Max", nachname: "Müller" }, 2: { nachname: " Yilmaz " } })]);
    await db.query("select public.laufliste_namen($1, '{\"3\":{\"nachname\":\"Schmidt\"}}')", [A.HA2]);
    await db.query("select public.laufliste_namen($1, '{\"3\":{}}')", [A.HA2]);
    expect((await db.query("select nr, vorname, nachname from public.laufliste_einheiten where adresse_id = $1 order by nr", [A.HA2])).rows).toEqual([
      { nr: 1, vorname: "Max", nachname: "Müller" }, { nr: 2, vorname: null, nachname: "Yilmaz" },
    ]);
    await expectDbError(db, "select public.laufliste_namen($1, '{\"5\":{\"nachname\":\"X\"}}')", [A.HA2], /gibt es hier nicht/);
    await as(o.partner2);
    expect((await db.query("select * from public.laufliste_einheiten")).rowCount).toBe(0);
  });
});

describe("Laufliste: Vertrag melden", () => {
  it("zählt sofort im Ranking, aber nicht als bestätigt (keine Provision)", async () => {
    await as(o.partner1);
    await melden(A.HA2, [1, 2]);
    await melden(A.HA1, [1]);
    expect(await board()).toEqual({ [o.partner1]: 3 });
    expect(await status(A.HA2)).toBe("vertrag");
    await as(null);
    expect((await db.query("select status, count(*)::int c from public.performance_records where user_id = $1 group by 1", [o.partner1])).rows).toEqual([{ status: "eingereicht", c: 3 }]);
    // Gong bei der Meldung (höchstens einer je 10 Minuten)
    expect((await db.query("select * from public.notifications where type = 'gong' and user_id = $1", [o.partner2])).rowCount).toBe(1);
  });

  it("ohne Vor- und Nachnamen keine Meldung", async () => {
    await as(o.partner1);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{1}', $2)", [A.HA3, o.product], /Vor- und Nachname/);
    await expectDbError(db, "select public.laufliste_schnellmeldung('Neuweg 1', '57000', 'Musterstadt', '[{\"nachname\":\"X\"}]', $1)", [o.product], /Vor- und Nachname/);
    await expectDbError(db, "select public.laufliste_namen($1, '{\"1\":{}}')", [A.HA1], /stehen bleiben/);
  });

  it("nichts doppelt, keine fremden Einheiten, kein Verkauf für andere", async () => {
    await as(o.partner1);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{2,3}', $2)", [A.HA2, o.product], /Einheit 2 ist schon/);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{9}', $2)", [A.HA2, o.product], /gibt es hier nicht/);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{3}', $2)", [A.HA2, o.productRef], /Glasfaser-Tarif/);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{3}', $2, null, null, $3)", [A.HA2, o.product, o.partner2], /Berechtigung/);
    await expectDbError(db, "select public.laufliste_status($1, 'kein_interesse')", [A.HA2], /schon ein Vertrag/);
    await expectDbError(db, "select public.laufliste_status($1, 'vertrag')", [A.HA3], /Vertrag melden/);
  });

  it("Meldung zurücknehmen und neu melden", async () => {
    await as(o.partner1);
    await db.query("select public.laufliste_vertrag_zurueck($1, 1)", [A.HA1]);
    expect(await status(A.HA1)).toBe("offen");
    expect(await board()).toEqual({ [o.partner1]: 2 });
    await melden(A.HA1, [1]);
    expect(await board()).toEqual({ [o.partner1]: 3 });
  });

  it("erneutes Hochladen behält Zuweisung, Status, Namen und Verträge", async () => {
    await as(o.admin);
    await db.query("select public.laufliste_import('Musterdorf', $1::jsonb)", [JSON.stringify([row("HA2", "Musterstraße 2a", 1)])]);
    const r = await one<{ s: string; z: string; e: number }>(db, "select status s, zugewiesen_an z, einheiten e from public.laufliste_adressen where id = $1", [A.HA2]);
    expect(r).toEqual({ s: "vertrag", z: o.partner1, e: 2 });
  });

  it("Schnellmeldung ohne Laufliste; bekannte Adresse wird abgelehnt", async () => {
    await as(o.partner2);
    const sql = "select public.laufliste_schnellmeldung($1, '57000', 'Musterstadt', $2::jsonb, $3) id";
    await expectDbError(db, sql, ["Musterstr. 2 A", kunden("Meier"), o.product], /steht schon in einer Laufliste/);
    A.quick = (await one<{ id: string }>(db, sql, ["Testblick 18", kunden("Meier", "Kaya"), o.product])).id;
    expect((await board())[o.partner2]).toBe(2);
    await as(o.partner1);
    expect(await visible()).toEqual(["HA1", "HA2", "HA3"]);
  });
});

describe("E.ON-Abgleich", () => {
  const z = (vertragsnr: string, strasse: string, kennung: string, s = "Aktiv") => ({ vertragsnr, strasse, kennung, status: s, plz: "57000", kunde: "" });
  const liste = () => [
    z("FBN-V1", "Musterstrasse 1", "PP-ES-Eins"), z("FBN-V2", "Musterstr. 2 a", "PP-ES-Eins"), z("FBN-V3", "Musterstraße 2A", "pp-es-eins", "Abgebrochen"),
    z("FBN-V4", "Testblick 18", "PP-ES-Eins"), z("FBN-V5", "Nirgendweg 1", "PP-ES-Zwei"),
  ];

  it("nur Leitung; unbekannte Kennung wird gemeldet statt gebucht", async () => {
    await as(o.partner1);
    await expectDbError(db, "select * from public.eon_abgleich('[]'::jsonb)", [], /Berechtigung/);
    await expectDbError(db, "select public.eon_kennung_setzen($1, 'x')", [o.partner1], /Berechtigung/);
    await as(o.agenturleiter);
    expect((await abgleich([liste()[0]], true))[0]).toMatchObject({ aktion: "abweichung" });
    await db.query("select public.eon_kennung_setzen($1, 'PP-ES-Eins')", [o.partner1]);
    await db.query("select public.eon_kennung_setzen($1, 'PP-ES-Zwei')", [o.partner2]);
    await expectDbError(db, "select public.eon_kennung_setzen($1, 'pp-es-eins')", [o.partner3], /schon einer anderen/);
  });

  it("Vorschau ändert nichts, Buchen bestätigt und storniert, zweites Mal passiert nichts", async () => {
    await as(o.agenturleiter);
    const soll = ["bestaetigt", "bestaetigt", "storniert", "abweichung", "nicht_gemeldet"];
    expect((await abgleich(liste(), false)).map((r) => r.aktion)).toEqual(soll);
    await as(null);
    expect((await db.query("select 1 from public.performance_records where status = 'bestaetigt'")).rowCount).toBe(0);
    await as(o.agenturleiter);
    expect((await abgleich(liste(), true)).map((r) => r.aktion)).toEqual(soll);
    expect((await abgleich(liste(), true)).map((r) => r.aktion)).toEqual(["unveraendert", "unveraendert", "unveraendert", "abweichung", "nicht_gemeldet"]);
    await as(null);
    expect((await db.query("select status, count(*)::int c from public.performance_records where user_id = $1 group by 1 order by 1", [o.partner1])).rows).toEqual([
      { status: "bestaetigt", c: 2 }, { status: "storniert", c: 1 },
    ]);
    // Einheit 2 ist wieder frei, Einheit 1 bleibt
    expect((await db.query("select nr from public.laufliste_vertraege where adresse_id = $1 and aktiv", [A.HA2])).rows).toEqual([{ nr: 1 }]);
    await as(o.partner1);
    await expectDbError(db, "select public.laufliste_vertrag_zurueck($1, 1)", [A.HA1], /schon bestätigt/);
    await melden(A.HA2, [2]);
  });

  it("steht ein Name in der Liste, entscheidet er über die Wohneinheit", async () => {
    await as(o.agenturleiter);
    const haus = z("FBN-V7", "Doppelweg 1", "PP-ES-Eins", "Storniert");
    await db.query("select public.laufliste_import('Test', $1::jsonb)", [JSON.stringify([row("HA9", "Doppelweg 1", 3)])]);
    const id = (await one<{ id: string }>(db, "select id from public.laufliste_adressen where ha_id = 'HA9'")).id;
    await db.query("select public.laufliste_zuweisen(array[$1::uuid], $2)", [id, o.partner1]);
    await as(o.partner1);
    await melden(id, [1, 2]);
    await as(o.agenturleiter);
    expect((await abgleich([haus], false))[0]).toMatchObject({ aktion: "storniert", kunde: "Vor1 Nach1", hinweis: expect.stringContaining("Mehrere Verträge") });
    expect((await abgleich([{ ...haus, kunde: "Nach2, Vor2" }], false))[0]).toMatchObject({ aktion: "storniert", kunde: "Vor2 Nach2", hinweis: null });
    expect((await abgleich([{ ...haus, kunde: "Fremd" }], false))[0]).toMatchObject({ hinweis: "Name laut E.ON: Fremd" });
    await as(o.partner1);
    for (const n of [1, 2]) await db.query("select public.laufliste_vertrag_zurueck($1, $2)", [id, n]);
  });

  it("nachtragen geht genau einmal", async () => {
    await as(o.agenturleiter);
    const sql = "select public.eon_nachtragen('FBN-V5', $1, $2, $3)";
    await db.query(sql, [o.partner2, o.product, today]);
    await expectDbError(db, sql, [o.partner2, o.product, today], /schon erfasst/);
    expect((await abgleich([liste()[4]], true))[0].aktion).toBe("unveraendert");
  });

  it("von Hand erfasste Verträge werden nicht noch einmal gebucht", async () => {
    await as(null);
    await db.query("update public.laufliste_adressen set status = 'vertrag' where id = $1", [A.HA3]);
    await db.query("insert into public.laufliste_vertraege (adresse_id, nr, verkauft_von, verkauft_am) values ($1, 1, $2, $3)", [A.HA3, o.partner1, today]);
    const n = (await db.query("select 1 from public.performance_records")).rowCount;
    await as(o.partner1);
    await expectDbError(db, "select public.laufliste_vertrag_melden($1, '{1}', $2)", [A.HA3, o.product], /schon ein Vertrag/);
    await expectDbError(db, "select public.laufliste_vertrag_zurueck($1, 1)", [A.HA3], /von Hand erfasst/);
    await as(o.agenturleiter);
    expect((await abgleich([z("FBN-V9", "Probeweg 35", "PP-ES-Eins")], true))[0].aktion).toBe("altbestand");
    await as(null);
    expect((await db.query("select 1 from public.performance_records")).rowCount).toBe(n);
  });

  it("Storno unter Leistungen gibt die Adresse wieder frei", async () => {
    await as(o.agenturleiter);
    const rec = (await one<{ r: string }>(db, "select record_id r from public.laufliste_vertraege where adresse_id = $1 and aktiv", [A.HA1])).r;
    await db.query("select public.performance_transition($1, 'stornieren', 'Kunde widerruft')", [rec]);
    expect(await status(A.HA1)).toBe("erneut");
  });
});
