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

**Kanal:** Links der Form `https://www.erlen-sales.de/?quelle=instagram#bewerben` ordnen Bewerbungen automatisch zu. Erlaubt sind `arbeitsagentur`, `instagram`, `tiktok`, `whatsapp`, `facebook`, `kleinanzeigen`, `indeed`. Empfehlungslinks (`?ref=`) zählen immer als Empfehlung.

**Fristen für den nächsten Schritt:** Antworten am selben Tag, nachfassen nach 2 Tagen, entscheiden nach 2 Tagen, Unterlagen und Einarbeitung nach 7 Tagen (`nextStep` in `src/lib/recruiting.ts`).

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
