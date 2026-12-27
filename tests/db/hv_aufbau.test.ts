import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, asUserKeep, close, connect, expectDbError, one, type Db } from "./helpers";
import { createOrg, type Org } from "./fixtures";

let db: Db;
let o: Org;

const TABLES = ["channels", "goals", "months", "budget", "steps", "levels", "log", "progress"];
const applicant = async (email: string, extra: { created?: string; source?: string; referredBy?: string } = {}) =>
  (await one<{ id: string }>(
    db,
    "insert into public.applicants (full_name, email, phone, consent_at, created_at, source, referred_by) values ('Test Person', $1, '0170 1234567', now(), $2, $3, $4) returning id",
    [email, extra.created ?? "2027-01-05T10:00:00Z", extra.source ?? "website", extra.referredBy ?? null],
  )).id;
const stages = async (id: string) =>
  (await db.query("select stage from public.recruiting_progress where applicant_id = $1 order by array_position(array['bewerbung','gespraech','vertrag','gestartet'], stage)", [id])).rows.map((r) => r.stage);
const sync = () => db.query("select private.recruiting_sync()");

// „agenturleiter“ steht hier für die eingetragene Person, „admin“ für einen weiteren Administrator
beforeAll(async () => {
  db = await connect();
  o = await createOrg(db);
  await db.query("insert into private.recruiting_access (user_id) values ($1)", [o.agenturleiter]);
});
afterAll(async () => close(db));

describe("HV-Aufbau: Zugriff", () => {
  it("nur eingetragene Personen lesen die Daten – andere Administratoren nicht", async () => {
    await applicant("zugriff@example.com");
    await sync();
    for (const [user, allowed] of [[o.agenturleiter, true], [o.admin, false], [o.teamleiterA, false], [o.partner1, false]] as const) {
      await asUser(db, user, async () => {
        expect((await one<{ ok: boolean }>(db, "select public.recruiting_access() as ok")).ok).toBe(allowed);
        for (const t of TABLES) {
          const { n } = await one<{ n: number }>(db, `select count(*)::int as n from public.recruiting_${t}`);
          if (allowed) expect(n, t).toBeGreaterThan(0);
          else expect(n, t).toBe(0);
        }
      });
    }
    await asUser(db, null, async () => {
      await expectDbError(db, "select * from public.recruiting_budget", [], /permission denied/);
      await expectDbError(db, "select public.recruiting_access()", [], /permission denied/);
    });
  });

  it("andere Administratoren können nichts ändern und sich nicht selbst eintragen", async () => {
    const id = await applicant("sperre@example.com");
    await asUser(db, o.admin, async () => {
      const x = "00000000-0000-0000-0000-000000000000";
      for (const call of [
        "recruiting_sync()", `recruiting_step_status('${x}', 'erledigt')`, `recruiting_budget_decide('${x}', true)`, `recruiting_budget_spent('${x}', 1)`,
        "recruiting_applicant_add('Neu Person', '0170 1234567', 'neu@example.com', 'website', null)", `recruiting_applicant_channel('${id}', 'indeed')`, `recruiting_stage_set('${id}', 'vertrag', true)`,
      ]) await expectDbError(db, `select public.${call}`, [], /Keine Berechtigung/);
      await expectDbError(db, "insert into private.recruiting_access (user_id) values ($1)", [o.admin], /permission denied/);
      await expectDbError(db, "update public.recruiting_budget set status = 'freigegeben'", [], /permission denied/);
    });
  });

  it("deaktivierte Personen verlieren den Zugriff, nichts landet im Audit-Log", async () => {
    await db.query("insert into private.recruiting_access (user_id) values ($1)", [o.inaktiv]);
    await asUser(db, o.inaktiv, async () => {
      expect((await one<{ ok: boolean }>(db, "select public.recruiting_access() as ok")).ok).toBe(false);
    });
    expect((await one<{ n: number }>(db, "select count(*)::int as n from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relname like 'recruiting\\_%' and not t.tgisinternal")).n).toBe(0);
  });
});

describe("HV-Aufbau: Zahlen", () => {
  it("zählt ab Projektstart und ordnet den Kanal zu", async () => {
    const alt = await applicant("alt@example.com", { created: "2026-10-26T10:00:00Z" });
    const web = await applicant("web@example.com", { source: "terminbuchung" });
    const ig = await applicant("ig@example.com", { source: "instagram" });
    const emp = await applicant("emp@example.com", { source: "instagram", referredBy: o.partner1 });
    const x = await applicant("x@example.com", { source: "irgendwas" });
    await sync();
    expect(await stages(alt)).toEqual([]);
    const ch = async (id: string) => (await one<{ channel: string }>(db, "select channel from public.recruiting_progress where applicant_id = $1", [id])).channel;
    expect([await ch(web), await ch(ig), await ch(emp), await ch(x)]).toEqual(["website", "instagram", "empfehlung", "sonstiges"]);
  });

  it("Gespräch folgt der Pipeline und bleibt nach einer Absage stehen", async () => {
    const id = await applicant("pipeline@example.com");
    const move = async (s: string) => {
      await db.query("update public.applicants set status = $2::public.applicant_status where id = $1", [id, s]);
      await sync();
      return stages(id);
    };
    expect(await move("gespraech")).toEqual(["bewerbung"]);
    expect(await move("probetag")).toEqual(["bewerbung", "gespraech"]);
    expect(await move("kontaktiert")).toEqual(["bewerbung"]);
    expect(await move("probetag")).toEqual(["bewerbung", "gespraech"]);
    expect(await move("abgelehnt")).toEqual(["bewerbung", "gespraech"]);
  });

  it("Vertrag und erster bestätigter Lead zählen automatisch über die Einladung", async () => {
    const id = await applicant("auto@example.com");
    await db.query(
      `insert into public.invitations (email, first_name, last_name, role_id, token_hash, expires_at, accepted_at, accepted_user_id, applicant_id)
       values ('auto@example.com', 'Test', 'Person', (select id from public.roles where key = 'vertriebspartner'), repeat('a', 64), now(), now(), $1, $2)`,
      [o.partner3, id],
    );
    const tpl = (await one<{ id: string }>(db, "insert into public.contract_templates (title, storage_path, file_name) values ('Vertrag', 'x/hv.pdf', 'hv.pdf') returning id")).id;
    await db.query("insert into public.contract_requests (user_id, template_id, status, signed_at) values ($1, $2, 'unterschrieben', '2027-01-10T10:00:00Z')", [o.partner3, tpl]);
    await sync();
    expect(await stages(id)).toEqual(["bewerbung", "gespraech", "vertrag"]);
    const lead = async (area: string, status: string) => {
      const p = (await one<{ id: string }>(db, "insert into public.products (name, unit_label, area_id) values ($1, 'Stück', (select id from public.business_areas where key = $2)) returning id", [`${area}-${status}`, area])).id;
      await db.query("insert into public.performance_records (user_id, product_id, occurred_on, quantity, status, created_by) values ($1, $2, '2027-01-12', 1, $3::public.performance_status, $1)", [o.partner3, p, status]);
      await sync();
      return stages(id);
    };
    expect(await lead("glasfaser", "bestaetigt")).not.toContain("gestartet");
    expect(await lead("leads", "eingereicht")).not.toContain("gestartet");
    expect(await lead("leads", "bestaetigt")).toContain("gestartet");
  });

  it("Zahlen bleiben nach dem Löschen einer Bewerbung erhalten – ohne Bezug zur Person", async () => {
    const id = await applicant("weg@example.com", { source: "tiktok" });
    await db.query("delete from public.applicants where id = $1", [id]);
    expect(await one(db, "select applicant_id, stage, auto from public.recruiting_progress where channel = 'tiktok'")).toEqual({ applicant_id: null, stage: "bewerbung", auto: true });
  });
});

describe("HV-Aufbau: Bearbeiten", () => {
  it("Schritte von Hand setzen und zurücknehmen", async () => {
    const id = await applicant("hand@example.com");
    await asUser(db, o.agenturleiter, async () => {
      await db.query("select public.recruiting_stage_set($1, 'vertrag', true)", [id]);
      expect(await stages(id)).toEqual(["bewerbung", "gespraech", "vertrag"]);
      await expectDbError(db, "select public.recruiting_stage_set($1, 'gespraech', false)", [id], /ergibt sich/);
      await db.query("select public.recruiting_stage_set($1, 'vertrag', false)", [id]);
      expect(await stages(id)).toEqual(["bewerbung"]);
    });
  });

  it("Freigabe gilt genau einmal und nur für angefragte Ausgaben", async () => {
    const id = (await one<{ id: string }>(db, "insert into public.recruiting_budget (title, month, status, planned_cents) values ('Anzeige Test', '2027-02-01', 'angefragt', 2649) returning id")).id;
    await asUserKeep(db, o.agenturleiter, async () => {
      await expectDbError(db, "select public.recruiting_budget_spent($1, 100)", [id], /Nur freigegebene/);
      await db.query("select public.recruiting_budget_decide($1, true)", [id]);
      await expectDbError(db, "select public.recruiting_budget_decide($1, false)", [id], /wartet nicht mehr/);
      await db.query("select public.recruiting_budget_spent($1, 1299)", [id]);
      await expectDbError(db, "select public.recruiting_budget_spent($1, -1)", [id], /Ungültig/);
    });
    expect(await one(db, "select status, spent_cents, decided_at is not null as am from public.recruiting_budget where id = $1", [id])).toEqual({ status: "freigegeben", spent_cents: 1299, am: true });
    expect((await one<{ text: string }>(db, "select text from public.recruiting_log where author = 'leon'")).text).toBe("Freigegeben: Anzeige Test (26,49 €)");
  });

  it("Kontakt eintragen: Kanal wird übernommen, keine doppelte Bewerbung", async () => {
    await asUser(db, o.agenturleiter, async () => {
      const add = "select public.recruiting_applicant_add('Neu Person', '0170 1234567', 'Neu@Example.com', $1, null)";
      await db.query(add, ["kleinanzeigen"]);
      expect(await one(db, "select email, source, status from public.applicants where email = 'neu@example.com'")).toEqual({ email: "neu@example.com", source: "kleinanzeigen", status: "neu" });
      await expectDbError(db, add, ["indeed"], /schon eine Bewerbung/);
      await expectDbError(db, add, ["zeitung"], /Unbekannter Kanal/);
    });
  });
});
