import "server-only";
import { bookingIcs, formatSlot, type BookingSettings } from "@/lib/booking";
import { emailProvider, graphRequest, sendEmail } from "@/lib/email";

// Termine, die wir selbst eintragen, landen im Outlook-Kalender des Postfachs aus den Termin-Einstellungen
// (kontakt@erlen-sales.de) oder aus MS_CALENDAR_USER. Dafür braucht die Microsoft-App des Portals zusätzlich
// die Anwendungsberechtigung „Calendars.ReadWrite“ (docs/ANLEITUNG_OUTLOOK_EMAIL.md, Teil 5).

export type Appointment = { id: string; kind: "gespraech" | "probetag"; start: string; end: string; full_name: string; phone: string; email: string; note?: string | null };

const calendarOwner = (cfg: BookingSettings) => process.env.MS_CALENDAR_USER?.trim() || cfg.notify_email;
const titleOf = (a: Appointment) => `${a.kind === "probetag" ? "Probetag" : "Bewerbungsgespräch"}: ${a.full_name}`;
const detailsOf = (a: Appointment) => [a.full_name, a.phone, a.email, a.note].filter(Boolean).join("\n");

/** Trägt den Termin in den Kalender ein. Klappt das nicht, kommt er als Kalenderdatei per E-Mail. */
export async function addToCalendar(a: Appointment, cfg: BookingSettings): Promise<{ via: "outlook"; eventId: string } | { via: "email" | "none" }> {
  const owner = calendarOwner(cfg);
  if (!owner) return { via: "none" };
  if (emailProvider() === "graph") {
    try {
      const res = await graphRequest(`/users/${encodeURIComponent(owner)}/events`, "POST", {
        subject: titleOf(a),
        body: { contentType: "text", content: detailsOf(a) },
        start: { dateTime: a.start.replace(/Z$/, ""), timeZone: "UTC" },
        end: { dateTime: a.end.replace(/Z$/, ""), timeZone: "UTC" },
        location: a.note ? { displayName: a.note } : undefined,
        isReminderOn: true,
        reminderMinutesBeforeStart: 60,
        // verhindert doppelte Einträge, falls die Anfrage wiederholt wird
        transactionId: a.id,
      });
      return { via: "outlook", eventId: ((await res.json()) as { id: string }).id };
    } catch (e) {
      console.error("[kalender]", (e as Error).message);
    }
  }
  const sent = await sendEmail({
    to: owner,
    subject: `${titleOf(a)}, ${formatSlot(a.start)}`,
    text: `Neuer Termin aus dem Portal:\n\n${titleOf(a)}\n${formatSlot(a.start)}\n\n${detailsOf(a)}\n\nZum Eintragen in den Kalender den Anhang öffnen.`,
    attachments: [bookingIcs({ id: a.id, start: a.start, end: a.end, title: titleOf(a), location: a.note ?? `Tel. ${a.phone}`, description: detailsOf(a) })],
  });
  return { via: sent ? "email" : "none" };
}

/** Entfernt den Eintrag wieder. true, wenn er danach nicht mehr im Kalender steht. */
export async function removeFromCalendar(eventId: string, cfg: BookingSettings): Promise<boolean> {
  try {
    await graphRequest(`/users/${encodeURIComponent(calendarOwner(cfg))}/events/${encodeURIComponent(eventId)}`, "DELETE");
    return true;
  } catch (e) {
    const message = (e as Error).message;
    if (message.startsWith("MS_GRAPH 404")) return true; // in Outlook schon gelöscht
    console.error("[kalender]", message);
    return false;
  }
}
