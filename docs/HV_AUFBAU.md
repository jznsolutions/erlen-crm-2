# HV-Aufbau (`/hv-aufbau`)

Die Seite zeigt live, wie die Gewinnung neuer Handelsvertreter läuft. Sie ist fürs Handy gebaut und bewusst knapp: oben das Ziel, darunter was bei Leon liegt (drei Schritte, Rest auf Wunsch), dann je ein Reiter für Bewerber, Kanäle und Budget. Sie aktualisiert sich alle 30 Sekunden.

## Wer sie sieht

Nur Personen in `private.recruiting_access`. Die Administrator-Rolle reicht nicht. Menüpunkt, Seite, Tabellen (RLS) und Datenbankfunktionen prüfen dieselbe Liste. Änderungen gehen nur per SQL:

```sql
insert into private.recruiting_access (user_id) values ('<Profil-ID>');
delete from private.recruiting_access where user_id = '<Profil-ID>';
```

Zwei Grenzen: Wer Zugang zum Supabase-Projekt hat, kann alle Daten lesen. Bewerbungen selbst stehen weiterhin auch unter „Bewerber“ (Recht `applicants.read`).

## Was automatisch gezählt wird

| Zahl | zählt, sobald |
|---|---|
| Bewerbungen | eine Bewerbung ab dem 27.12.2026 eingeht |
| Geführte Gespräche | die Bewerbung in der Pipeline auf „Probetag“ oder „Eingestellt“ steht |
| Gestartete HVs | die erste Leistung im Bereich Leads bestätigt ist (Einladung aus der Bewerbung heraus) |

Alles andere wird auf der Seite angetippt. Ein späterer Schritt setzt die früheren mit. Beim Löschen einer Bewerbung bleibt nur die Zahl je Kanal, ohne Bezug zur Person.

**Kanal:** Links der Form `https://www.erlen-sales.de/?quelle=instagram#bewerben` ordnen Bewerbungen automatisch zu. Erlaubt sind `instagram`, `tiktok`, `whatsapp`, `facebook`. Bei Jobbörsen (Kleinanzeigen, Indeed, Agentur für Arbeit) melden sich Bewerber direkt, dort wählt ihr den Kanal beim Eintragen aus. Empfehlungslinks (`?ref=`) zählen immer als Empfehlung.

**Fristen für den nächsten Schritt:** Antworten am selben Tag, nachfassen nach 2 Tagen, Probetag vereinbaren nach 2 Tagen, zusagen oder absagen 2 Tage nach dem Probetag, Unterlagen und Einarbeitung nach 7 Tagen (`nextStep` in `src/lib/recruiting.ts`).

## Probetag und Termine

„Probetag vereinbart“ setzt den Pipeline-Status „Probetag“ und zählt das Gespräch als geführt. Zurücknehmen stellt die Bewerbung wieder auf „Gespräch“.

„Termin eintragen“ speichert ein Gespräch oder einen Probetag in `bookings` (`internal = true`) und trägt ihn in den Outlook-Kalender des Postfachs aus Termine → Einstellungen ein (`kontakt@erlen-sales.de`, abweichend über `MS_CALENDAR_USER`). Dafür braucht die Microsoft-App die Berechtigung `Calendars.ReadWrite`, siehe [ANLEITUNG_OUTLOOK_EMAIL.md](ANLEITUNG_OUTLOOK_EMAIL.md), Teil 5. Ohne sie kommt der Termin als Kalenderdatei per E-Mail an dieses Postfach.

* Der Bewerber bekommt zu diesen Terminen keine automatischen E-Mails, weder Bestätigung noch Erinnerung noch Absage.
* Die Termine stehen auch unter „Termine“ und sind dort für alle mit `applicants.read` sichtbar. Wer den Kalender sieht, sieht Name und Kontaktdaten.
* Während eines eingetragenen Termins ist auf der Website kein Gespräch buchbar.
* Änderungen in Outlook kommen nicht ins CRM zurück.
* Wird eine Bewerbung gelöscht, bleibt der Eintrag in Outlook stehen und muss dort gelöscht werden.

## Inhalte pflegen (ohne Code)

Per SQL in der Produktionsdatenbank.

```sql
-- Schritt anlegen oder abhaken (owner: leon | claude; status: offen | in_arbeit | erledigt)
insert into public.recruiting_steps (title, owner, due_on, note) values ('…', 'leon', '2027-01-20', '…');
update public.recruiting_steps set status = 'erledigt', done_at = now() where id = '…';

-- Leon um eine Freigabe bitten: erscheint oben auf der Seite mit Knöpfen
update public.recruiting_budget set status = 'angefragt', note = 'Warum jetzt' where id = '…';
```

Ziele stehen in `recruiting_goals`, Monatsgrenzen in `recruiting_months`, Kanäle in `recruiting_channels` (Beträge in Cent).

Regeln:

* `freigegeben` und `abgelehnt` setzt nur Leon, über die Knöpfe auf der Seite.
* Ziele und Monatsgrenzen ändern sich nur auf Leons Ansage.
* Keine Provisionssätze und keine Bewerbernamen in Schritte oder Budget schreiben.
* Keine erfundenen Bewerbungen oder Zahlen.
