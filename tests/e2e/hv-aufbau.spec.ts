import { expect, test } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

const DB = process.env.TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const stamp = Date.now();
const manual = `Hand Test ${stamp}`;
const viaLink = `Link Test ${stamp}`;
const budget = `Testausgabe ${stamp}`;
const step = `Testschritt ${stamp}`;
const sql = async (q: string, p: unknown[] = []) => {
  const db = new pg.Client({ connectionString: DB });
  await db.connect();
  try {
    return (await db.query(q, p)).rows;
  } finally {
    await db.end();
  }
};

// „admin“ steht für die eingetragene Person, „leitung“ bekommt für den Test ebenfalls die Administrator-Rolle
test.beforeAll(async () => {
  await sql("insert into private.recruiting_access (user_id) select id from public.profiles where email = 'admin@erlen.local' on conflict do nothing");
  await sql("update public.profiles set role_id = (select id from public.roles where key = 'admin') where email = 'leitung@erlen.local'");
  await sql("insert into public.recruiting_budget (title, month, status, planned_cents, channel) values ($1, (select min(month) from public.recruiting_months where month >= date_trunc('month', now())), 'angefragt', 2649, 'kleinanzeigen')", [budget]);
  await sql("insert into public.recruiting_steps (title, owner, due_on) values ($1, 'leon', '2026-01-01')", [step]);
});
test.afterAll(async () => {
  await sql("update public.profiles set role_id = (select id from public.roles where key = 'agenturleiter') where email = 'leitung@erlen.local'");
  await sql("delete from public.recruiting_budget where title = $1", [budget]);
  await sql("delete from public.recruiting_steps where title = $1", [step]);
  await sql("delete from public.recruiting_progress where applicant_id in (select id from public.applicants where full_name = any($1))", [[manual, viaLink]]);
  await sql("delete from public.bookings where full_name = any($1)", [[manual, viaLink]]);
  await sql("delete from public.applicants where full_name = any($1)", [[manual, viaLink]]);
  await sql("delete from public.recruiting_progress where applicant_id is null");
});

test("andere Administratoren sehen weder Menüpunkt noch Seite", async ({ page }) => {
  await login(page, "leitung");
  await expect(page.getByRole("link", { name: "Bewerber", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "HV-Aufbau" })).toHaveCount(0);
  await page.goto("/hv-aufbau");
  await expect(page.getByText("Seite nicht gefunden")).toBeVisible();
  await expect(page.getByText(budget)).toHaveCount(0);
});

test("Freigeben, abhaken, Bewerber eintragen und Schritte setzen", async ({ page }) => {
  await login(page, "admin");
  await page.getByRole("link", { name: "HV-Aufbau" }).click();
  const mine = page.getByTestId("hv-bei-dir");

  await mine.getByTestId("hv-freigabe").filter({ hasText: budget }).getByRole("button", { name: "Freigeben" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Freigeben" }).click();
  await expect(mine.getByText(budget)).toHaveCount(0);
  await page.getByRole("tab", { name: "Budget" }).click();
  await page.getByRole("button", { name: `Bezahlten Betrag für ${budget} eintragen` }).click();
  await page.getByLabel("Betrag in Euro").fill("12,99");
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByTestId("hv-ausgabe").filter({ hasText: budget })).toContainText("12,99 € bezahlt");
  await page.getByRole("tab", { name: "Kanäle" }).click();
  await expect(page.locator("li[data-channel=kleinanzeigen]")).toContainText("12,99 € ausgegeben");
  await expect(page.getByRole("button", { name: "Bewerbungslink für Instagram kopieren" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Bewerbungslink für (Kleinanzeigen|Indeed|Agentur für Arbeit)/ })).toHaveCount(0);

  await mine.getByRole("checkbox", { name: new RegExp(step) }).click();
  await expect.poll(async () => (await sql("select status from public.recruiting_steps where title = $1", [step]))[0].status).toBe("erledigt");
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(mine.getByRole("checkbox", { name: new RegExp(step) })).toBeEnabled();
  await expect.poll(async () => (await sql("select status from public.recruiting_steps where title = $1", [step]))[0].status).toBe("offen");
  await page.getByRole("tab", { name: "Bewerber" }).click();

  await page.getByRole("button", { name: "Bewerber eintragen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(manual);
  await dialog.getByLabel("Telefon").fill("0170 1234567");
  await dialog.getByLabel("E-Mail").fill(`hand-${stamp}@example.com`);
  await dialog.getByLabel("Kanal").selectOption("indeed");
  await dialog.getByRole("button", { name: "Eintragen" }).click();
  await expect(dialog.getByText("Ohne Zustimmung bitte nicht eintragen", { exact: false })).toBeVisible();
  await expect(dialog.getByLabel("Name")).toHaveValue(manual);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Eintragen" }).click();

  const row = page.getByTestId("hv-bewerber").filter({ hasText: manual });
  await expect(row).toContainText("Antworten und Termin anbieten");
  await row.click();
  const detail = page.getByRole("dialog", { name: manual });
  await expect(detail.getByLabel("Kam über")).toHaveValue("indeed");
  // Termin ohne Kalenderzugang: gespeichert wird trotzdem, der Hinweis sagt es ehrlich
  await detail.getByRole("button", { name: "Termin eintragen" }).click();
  const form = page.getByRole("dialog", { name: "Termin eintragen" });
  await form.getByLabel("Art").selectOption("probetag");
  await expect(form.getByLabel("Dauer")).toHaveValue("480");
  await form.getByRole("button", { name: "Termin speichern" }).click();
  await expect(form.getByText("Uhrzeit fehlt")).toBeVisible();
  await form.getByLabel("Datum").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await form.getByLabel("Uhrzeit").fill("09:00");
  await form.getByLabel("Ort oder Notiz").fill("Treffpunkt Köln");
  await form.getByRole("button", { name: "Termin speichern" }).click();
  await expect(page.getByText(/^Termin gespeichert/)).toBeVisible();
  await expect(detail.getByTestId("hv-termin")).toContainText("Probetag");
  await expect(detail.getByTestId("hv-termin")).toContainText("Treffpunkt Köln");
  const probetag = detail.getByRole("button", { name: "Probetag vereinbart" });
  await expect(probetag).toHaveAttribute("aria-pressed", "true");
  await detail.getByTestId("hv-termin").getByRole("button", { name: "Absagen" }).click();
  await page.getByRole("dialog", { name: "Termin absagen?" }).getByRole("button", { name: "Absagen" }).click();
  await expect(detail.getByTestId("hv-termin")).toHaveCount(0);
  await probetag.click();
  await expect(probetag).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await sql("select status from public.applicants where full_name = $1", [manual]))[0].status).toBe("gespraech");

  await detail.getByRole("button", { name: "Gestartet" }).click();
  await expect(detail.getByRole("button", { name: "Gespräch geführt" })).toHaveAttribute("aria-pressed", "true");
  await detail.getByRole("button", { name: "Schließen" }).click();
  await expect(row).toContainText("Gestartet");
});

test("Bewerbung über einen Kanal-Link erscheint live beim richtigen Kanal", async ({ page, browser }) => {
  await login(page, "admin");
  await page.goto("/hv-aufbau");
  await expect(page.getByRole("heading", { name: "HV-Aufbau" })).toBeVisible();

  const context = await browser.newContext();
  const visitor = await context.newPage();
  await visitor.goto("/?quelle=instagram#bewerben");
  await visitor.fill("#ap-name", viaLink);
  await visitor.fill("#ap-phone", "0170 7654321");
  await visitor.fill("#ap-email", `link-${stamp}@example.com`);
  await visitor.locator("form").filter({ has: visitor.locator("#ap-name") }).locator("input[name=consent]").check();
  await visitor.getByRole("button", { name: "Bewerbung absenden" }).click();
  await expect(visitor.getByText("Danke für deine Bewerbung!")).toBeVisible();
  await context.close();

  // ohne Neuladen: die Seite holt neue Zahlen selbst
  const row = page.getByTestId("hv-bewerber").filter({ hasText: viaLink });
  await expect(row).toBeVisible({ timeout: 40_000 });
  await row.click();
  await expect(page.getByLabel("Kam über")).toHaveValue("instagram");
});
