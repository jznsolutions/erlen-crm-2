import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const appointment = { id: "b1", kind: "probetag" as const, start: "2027-01-08T08:00:00.000Z", end: "2027-01-08T16:00:00.000Z", full_name: "Test Person", phone: "0170 1", email: "t@example.com", note: "Köln" };
let calls: { url: string; method: string; body: string }[];
let eventStatus: number;

beforeEach(() => {
  for (const [k, v] of Object.entries({ MS_TENANT_ID: "t", MS_CLIENT_ID: "c", MS_CLIENT_SECRET: "s", EMAIL_FROM: "portal@example.com" })) vi.stubEnv(k, v);
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { method: string; body?: unknown }) => {
    calls.push({ url, method: init.method, body: String(init.body) });
    if (url.includes("login.microsoftonline.com")) return Response.json({ access_token: "x", expires_in: 3600 });
    if (url.includes("/sendMail")) return new Response(null, { status: 202 });
    if (eventStatus === 204) return new Response(null, { status: 204 });
    return Response.json(eventStatus < 300 ? { id: "evt" } : { error: { code: "ErrorAccessDenied" } }, { status: eventStatus });
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const load = async () => {
  const { DEFAULT_BOOKING } = await import("@/lib/booking");
  return { ...(await import("@/lib/calendar")), cfg: { ...DEFAULT_BOOKING, notify_email: "kalender@example.com" } };
};

describe("Outlook-Kalender", () => {
  it("trägt den Termin direkt ein und verschickt dann keine E-Mail", async () => {
    eventStatus = 201;
    const { addToCalendar, cfg } = await load();
    expect(await addToCalendar(appointment, cfg)).toEqual({ via: "outlook", eventId: "evt" });
    const post = calls.find((c) => c.url.endsWith("/users/kalender%40example.com/events"))!;
    expect(JSON.parse(post.body)).toMatchObject({ subject: "Probetag: Test Person", start: { dateTime: "2027-01-08T08:00:00.000", timeZone: "UTC" }, transactionId: "b1" });
    expect(calls.some((c) => c.url.includes("/sendMail"))).toBe(false);
  });

  it("schickt ohne Kalender-Berechtigung eine Kalenderdatei an uns, nicht an den Bewerber", async () => {
    eventStatus = 403;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { addToCalendar, cfg } = await load();
    expect(await addToCalendar(appointment, cfg)).toEqual({ via: "email" });
    const { message } = JSON.parse(calls.find((c) => c.url.includes("/sendMail"))!.body);
    expect(message.toRecipients).toEqual([{ emailAddress: { address: "kalender@example.com" } }]);
    expect(message.attachments[0].name).toBe("termin.ics");
  });

  it("entfernt den Eintrag; bereits gelöschte Einträge sind kein Fehler", async () => {
    const { removeFromCalendar, cfg } = await load();
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [status, ok] of [[204, true], [404, true], [403, false]] as const) {
      eventStatus = status;
      expect(await removeFromCalendar("evt", cfg)).toBe(ok);
    }
  });
});
