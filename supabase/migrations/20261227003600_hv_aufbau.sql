-- =============================================================================
-- ERLEN CRM – HV-Aufbau: Live-Seite für die Gewinnung neuer Handelsvertreter
--   Sichtbar nur für ausdrücklich eingetragene Personen (private.recruiting_access).
--   Die Rolle „Systemadministrator“ allein reicht NICHT. Deshalb schreiben diese
--   Tabellen auch nicht ins Audit-Log, das alle Administratoren lesen können.
--   Pflege der Inhalte: docs/HV_AUFBAU.md
-- =============================================================================

-- ---------------------------------------------------------------- Zugriff
create table private.recruiting_access (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Leon (Profil-ID der Produktionsdatenbank; in anderen Datenbanken ohne Wirkung)
insert into private.recruiting_access (user_id)
select id from public.profiles where id = '73c3ac20-8627-48d0-8d41-7a3b3d6640b0';

create function private.recruiting_allowed(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  -- is_active_user prüft zusätzlich die Zwei-Faktor-Anmeldung
  select private.is_active_user(p_user)
     and exists (select 1 from private.recruiting_access where user_id = p_user);
$$;

create function public.recruiting_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.recruiting_allowed(auth.uid()), false);
$$;

create function private.recruiting_require()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(private.recruiting_allowed(auth.uid()), false) then
    raise exception 'Keine Berechtigung' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------- Tabellen
create table public.recruiting_channels (
  key text primary key check (key ~ '^[a-z-]{2,30}$'),
  name text not null check (char_length(name) between 2 and 60),
  sort_order int not null default 0
);

create table public.recruiting_goals (
  due_on date primary key,
  applications int not null check (applications >= 0),
  interviews int not null check (interviews >= 0),
  started int not null check (started >= 0)
);

create table public.recruiting_months (
  month date primary key check (extract(day from month) = 1),
  cap_cents int not null check (cap_cents >= 0)
);

create table public.recruiting_budget (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 160),
  month date check (month is null or extract(day from month) = 1),
  -- vorschlag = eingeplant, angefragt = wartet auf Freigabe
  status text not null default 'vorschlag'
    check (status in ('vorschlag', 'angefragt', 'freigegeben', 'abgelehnt', 'kostenlos', 'zurueckgestellt', 'preis_offen')),
  planned_cents int check (planned_cents >= 0),
  spent_cents int not null default 0 check (spent_cents >= 0),
  channel text references public.recruiting_channels (key) on delete set null,
  note text check (char_length(note) <= 1000),
  decided_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (status <> 'angefragt' or (planned_cents is not null and month is not null))
);

create table public.recruiting_steps (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 200),
  owner text not null check (owner in ('leon', 'claude')),
  due_on date not null,
  status text not null default 'offen' check (status in ('offen', 'in_arbeit', 'erledigt')),
  note text check (char_length(note) <= 1000),
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- Erreichte Schritte je Bewerbung, ohne Personendaten: Die Zahlen bleiben richtig,
-- auch wenn eine Bewerbung nach dem Löschkonzept entfernt wird.
create table public.recruiting_progress (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid references public.applicants (id) on delete set null,
  stage text not null check (stage in ('bewerbung', 'gespraech', 'gestartet')),
  channel text not null default 'sonstiges' references public.recruiting_channels (key) on update cascade,
  reached_on date not null,
  auto boolean not null default true,
  unique (applicant_id, stage)
);

alter table private.recruiting_access enable row level security;
do $$
declare t text;
begin
  foreach t in array array['channels', 'goals', 'months', 'budget', 'steps', 'progress'] loop
    execute format('alter table public.recruiting_%s enable row level security', t);
    execute format('create policy recruiting_%1$s_select on public.recruiting_%1$s for select to authenticated using ((select private.recruiting_allowed((select auth.uid()))))', t);
    execute format('revoke all on public.recruiting_%s from anon, authenticated', t);
    execute format('grant select on public.recruiting_%s to authenticated', t);
    execute format('grant all on public.recruiting_%s to service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- Live-Zahlen
create function private.recruiting_channel(p_source text, p_referred_by uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_referred_by is not null then 'empfehlung'
    when p_source = 'terminbuchung' then 'website'
    else coalesce((select c.key from public.recruiting_channels c where c.key = p_source), 'sonstiges')
  end;
$$;

/* Leitet die Schritte aus dem ab, was im CRM passiert:
   bewerbung – Eingang ab Projektstart (27.12.2026)
   gespraech – Bewerbung steht auf „Probetag“ oder „Eingestellt“
   gestartet – erste bestätigte Leistung im Bereich Leads (über die Einladung der Bewerbung)
   Von Hand gesetzte Schritte (auto = false) bleiben; spätere Schritte setzen frühere voraus. */
create function private.recruiting_soll()
returns table (applicant_id uuid, stage text, reached_on date)
language sql stable security definer set search_path = '' as $$
  with a as (
    select id, status, (created_at at time zone 'Europe/Berlin')::date as eingang
      from public.applicants
     where (created_at at time zone 'Europe/Berlin')::date >= date '2026-12-27'
  ), person as (
    select a.id, i.accepted_user_id as user_id
      from a join public.invitations i on i.applicant_id = a.id
     where i.accepted_user_id is not null
  ), erreicht as (
    select id, 1 as nr, eingang as am from a
    union all
    select id, 2, (now() at time zone 'Europe/Berlin')::date from a where status in ('probetag', 'angenommen')
    union all
    select p.id, 3, r.occurred_on
      from person p
      join public.performance_records r on r.user_id = p.user_id and r.status = 'bestaetigt'
      join public.products pr on pr.id = r.product_id
      join public.business_areas ba on ba.id = pr.area_id and ba.key = 'leads'
    union all
    select g.applicant_id, array_position(array['bewerbung', 'gespraech', 'gestartet'], g.stage), g.reached_on
      from public.recruiting_progress g join a on a.id = g.applicant_id
     where not g.auto
  )
  select e.id, (array['bewerbung', 'gespraech', 'gestartet'])[n.nr], min(e.am)
    from erreicht e cross join generate_series(1, 3) n(nr)
   where n.nr <= e.nr
   group by e.id, n.nr;
$$;

create function private.recruiting_sync()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('recruiting_sync'));
  -- Zurückgeschobene Bewerbungen korrigieren. Bei einer Absage bleibt das Erreichte stehen.
  delete from public.recruiting_progress g
   using public.applicants a
   where g.auto and a.id = g.applicant_id and a.status <> 'abgelehnt'
     and not exists (select 1 from private.recruiting_soll() s where s.applicant_id = g.applicant_id and s.stage = g.stage);

  insert into public.recruiting_progress (applicant_id, stage, channel, reached_on)
  select s.applicant_id, s.stage, private.recruiting_channel(a.source, a.referred_by), s.reached_on
    from private.recruiting_soll() s join public.applicants a on a.id = s.applicant_id
  on conflict (applicant_id, stage) do nothing;

  update public.recruiting_progress g
     set channel = private.recruiting_channel(a.source, a.referred_by)
    from public.applicants a
   where a.id = g.applicant_id and g.channel <> private.recruiting_channel(a.source, a.referred_by);
end $$;

create function public.recruiting_sync()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  perform private.recruiting_sync();
end $$;

-- Eine Bewerbung zählt auch dann, wenn sie gelöscht wird, bevor jemand die Seite öffnet.
create function private.recruiting_before_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_sync();
  return null;
end $$;
create trigger applicants_recruiting before delete on public.applicants
  for each statement execute function private.recruiting_before_delete();

-- ---------------------------------------------------------------- Bearbeiten auf der Seite
create function public.recruiting_step_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  if p_status not in ('offen', 'in_arbeit', 'erledigt') then raise exception 'Unbekannter Status'; end if;
  update public.recruiting_steps
     set status = p_status, done_at = case when p_status = 'erledigt' then now() end
   where id = p_id;
  if not found then raise exception 'Schritt nicht gefunden'; end if;
end $$;

create function public.recruiting_budget_decide(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  update public.recruiting_budget
     set status = case when p_approve then 'freigegeben' else 'abgelehnt' end, decided_at = now()
   where id = p_id and status = 'angefragt';
  if not found then raise exception 'Diese Ausgabe wartet nicht mehr auf eine Freigabe'; end if;
end $$;

create function public.recruiting_budget_spent(p_id uuid, p_cents int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  if p_cents is null or p_cents < 0 then raise exception 'Ungültiger Betrag'; end if;
  update public.recruiting_budget set spent_cents = p_cents where id = p_id and status = 'freigegeben';
  if not found then raise exception 'Nur freigegebene Ausgaben können eingetragen werden'; end if;
end $$;

create function public.recruiting_applicant_add(p_name text, p_phone text, p_email text, p_channel text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  if not exists (select 1 from public.recruiting_channels where key = p_channel) then raise exception 'Unbekannter Kanal'; end if;
  if exists (select 1 from public.applicants where lower(email) = lower(trim(p_email)) and status <> 'abgelehnt') then
    raise exception 'Zu dieser E-Mail-Adresse gibt es schon eine Bewerbung';
  end if;
  insert into public.applicants (full_name, phone, email, source, notes, consent_at, handled_by)
  values (trim(p_name), trim(p_phone), lower(trim(p_email)), p_channel, nullif(trim(p_note), ''), now(), auth.uid());
end $$;

create function public.recruiting_applicant_channel(p_id uuid, p_channel text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  if not exists (select 1 from public.recruiting_channels where key = p_channel) then raise exception 'Unbekannter Kanal'; end if;
  update public.applicants set source = p_channel where id = p_id and referred_by is null;
  if not found then raise exception 'Der Kanal kann hier nicht geändert werden'; end if;
end $$;

create function public.recruiting_stage_set(p_id uuid, p_stage text, p_reached boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  if p_stage not in ('gespraech', 'gestartet') then raise exception 'Unbekannter Schritt'; end if;
  perform private.recruiting_sync();
  if not exists (select 1 from public.recruiting_progress where applicant_id = p_id and stage = 'bewerbung') then
    raise exception 'Bewerbung nicht gefunden';
  end if;
  if p_reached then
    insert into public.recruiting_progress (applicant_id, stage, channel, reached_on, auto)
    select a.id, p_stage, private.recruiting_channel(a.source, a.referred_by), (now() at time zone 'Europe/Berlin')::date, false
      from public.applicants a where a.id = p_id
    on conflict (applicant_id, stage) do nothing;
  else
    delete from public.recruiting_progress where applicant_id = p_id and stage = p_stage and not auto;
    if not found then raise exception 'Dieser Schritt ergibt sich aus dem CRM und kann hier nicht zurückgenommen werden'; end if;
  end if;
  perform private.recruiting_sync();
end $$;

-- „Probetag vereinbart“ ist der Pipeline-Status „Probetag“. Das Gespräch davor gilt als geführt.
create function public.recruiting_probetag(p_id uuid, p_agreed boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.recruiting_require();
  if p_agreed then perform public.recruiting_stage_set(p_id, 'gespraech', true); end if;
  update public.applicants
     set status = case when p_agreed then 'probetag' else 'gespraech' end::public.applicant_status, handled_by = auth.uid()
   where id = p_id and status = any (case when p_agreed then array['neu', 'kontaktiert', 'gespraech', 'probetag'] else array['probetag'] end::public.applicant_status[]);
  if not found then raise exception 'Der Status dieser Bewerbung kann hier nicht mehr geändert werden'; end if;
  perform private.recruiting_sync();
end $$;

-- ---------------------------------------------------------------- Termine, die wir selbst eintragen
-- internal = von uns eingetragen statt über die Website gebucht. calendar_event_id = Eintrag im Outlook-Kalender.
alter table public.bookings
  add column kind text not null default 'gespraech' check (kind in ('gespraech', 'probetag')),
  add column internal boolean not null default false,
  add column calendar_event_id text;
-- Gespräche dürfen sich weiterhin nicht überschneiden; Probetage laufen auch parallel.
alter table public.bookings drop constraint bookings_no_overlap;
alter table public.bookings add constraint bookings_no_overlap
  exclude using gist (tstzrange(starts_at, ends_at) with &&) where (status = 'gebucht' and kind = 'gespraech');

create function public.recruiting_appointment_add(p_id uuid, p_kind text, p_starts_at timestamptz, p_minutes int, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.applicants;
  v_id uuid;
begin
  perform private.recruiting_require();
  select * into a from public.applicants where id = p_id and status <> 'abgelehnt';
  if not found then raise exception 'Bewerbung nicht gefunden'; end if;
  if p_kind is null or p_kind not in ('gespraech', 'probetag') then raise exception 'Unbekannte Terminart'; end if;
  if p_starts_at is null or p_starts_at <= now() then raise exception 'Der Termin muss in der Zukunft liegen'; end if;
  if p_minutes is null or p_minutes not between 15 and 720 then raise exception 'Ungültige Dauer'; end if;
  begin
    insert into public.bookings (kind, internal, starts_at, ends_at, full_name, email, phone, message, applicant_id)
    values (p_kind, true, p_starts_at, p_starts_at + make_interval(mins => p_minutes), a.full_name, a.email, a.phone, nullif(trim(p_note), ''), a.id)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Zu dieser Zeit gibt es schon ein Gespräch';
  end;
  if p_kind = 'probetag' then
    if a.status <> 'angenommen' then perform public.recruiting_probetag(p_id, true); end if;
  else
    update public.applicants set status = 'gespraech', handled_by = auth.uid() where id = p_id and status in ('neu', 'kontaktiert');
  end if;
  return v_id;
end $$;

-- Automatische Erinnerungen an Bewerber nur für Buchungen über die Website (sonst unverändert)
create or replace function public.booking_claim_reminders()
returns table (id uuid, starts_at timestamptz, ends_at timestamptz, full_name text, email text, phone text, cancel_token_hash text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_minutes int := coalesce((select (value ->> 'reminder_minutes')::int from public.organization_settings where key = 'booking'), 120);
begin
  return query
    update public.bookings b set reminder_sent_at = now()
     where b.status = 'gebucht' and b.reminder_sent_at is null and not b.internal
       and b.starts_at > now() and b.starts_at <= now() + make_interval(mins => v_minutes)
       -- Kurzfristige Buchungen (innerhalb des Erinnerungsfensters) erhalten keine zusätzliche Erinnerung
       and b.created_at < b.starts_at - make_interval(mins => v_minutes)
    returning b.id, b.starts_at, b.ends_at, b.full_name, b.email, b.phone, b.cancel_token_hash;
end;
$$;

-- ---------------------------------------------------------------- Rechte
revoke execute on function
  private.recruiting_allowed(uuid), private.recruiting_require(), private.recruiting_channel(text, uuid),
  private.recruiting_soll(), private.recruiting_sync(), private.recruiting_before_delete(),
  public.recruiting_access(), public.recruiting_sync(), public.recruiting_step_status(uuid, text),
  public.recruiting_budget_decide(uuid, boolean), public.recruiting_budget_spent(uuid, int),
  public.recruiting_applicant_add(text, text, text, text, text), public.recruiting_applicant_channel(uuid, text),
  public.recruiting_stage_set(uuid, text, boolean), public.recruiting_probetag(uuid, boolean),
  public.recruiting_appointment_add(uuid, text, timestamptz, int, text)
  from public, anon, authenticated;
grant execute on function private.recruiting_allowed(uuid) to authenticated, service_role;
grant execute on function
  public.recruiting_access(), public.recruiting_sync(), public.recruiting_step_status(uuid, text),
  public.recruiting_budget_decide(uuid, boolean), public.recruiting_budget_spent(uuid, int),
  public.recruiting_applicant_add(text, text, text, text, text), public.recruiting_applicant_channel(uuid, text),
  public.recruiting_stage_set(uuid, text, boolean), public.recruiting_probetag(uuid, boolean),
  public.recruiting_appointment_add(uuid, text, timestamptz, int, text)
  to authenticated;

-- ---------------------------------------------------------------- Startinhalte (Stand 27.12.2026)
insert into public.recruiting_channels (key, name, sort_order) values
  ('empfehlung', 'Empfehlung', 1), ('website', 'Website', 2), ('arbeitsagentur', 'Agentur für Arbeit', 3),
  ('instagram', 'Instagram', 4), ('tiktok', 'TikTok', 5), ('whatsapp', 'WhatsApp', 6), ('facebook', 'Facebook', 7),
  ('kleinanzeigen', 'Kleinanzeigen', 8), ('indeed', 'Indeed', 9), ('sonstiges', 'Sonstiges', 10);

insert into public.recruiting_goals (due_on, applications, interviews, started) values
  ('2027-01-25', 15, 6, 0), ('2027-02-28', 45, 18, 3), ('2027-03-31', 100, 40, 10);

insert into public.recruiting_months (month, cap_cents) values ('2027-01-01', 5000), ('2027-02-01', 5000), ('2027-03-01', 5000);

insert into public.recruiting_budget (sort_order, title, month, status, planned_cents, channel, note, decided_at) values
  (1, 'Testanzeige Köln, 30 Tage', '2027-01-01', 'freigegeben', 2649, 'kleinanzeigen', 'Kostet 12,99 bis 26,49 €, gerechnet wird mit dem Höchstpreis.', '2026-12-27 21:28+00'),
  (2, 'Testanzeige Frankfurt', '2027-01-01', 'kostenlos', 0, 'indeed', 'Nur kostenlos schalten. Verlangt Indeed Geld, erst Leon fragen.', null),
  (3, 'Anzeige Köln verlängern', '2027-02-01', 'vorschlag', 2649, 'kleinanzeigen', 'Nur wenn über Kleinanzeigen mindestens 3 Bewerbungen oder 1 Gespräch kamen.', null),
  (4, 'Reserve für zweite Anzeige', '2027-02-01', 'vorschlag', 2351, 'kleinanzeigen', 'Nur wenn über Kleinanzeigen ein HV zugesagt hat und beide Anzeigen in die 50 € passen.', null),
  (5, 'Anzeige Köln verlängern', '2027-03-01', 'vorschlag', 2649, 'kleinanzeigen', 'Nur wenn die Anzeige im Februar weiter Gespräche bringt.', null),
  (6, 'Zweite Anzeige verlängern', '2027-03-01', 'vorschlag', 2351, 'kleinanzeigen', 'Nur wenn die zweite Anzeige im Februar Gespräche bringt.', null),
  (7, 'Fachbörse handelsvertreter.de, 30 Tage', null, 'zurueckgestellt', 21182, null, '178 € plus 19 % MwSt. Erst wenn 2 neue HVs vergütete Leads bringen.', null),
  (8, 'Vermittlung durch die CDH', null, 'zurueckgestellt', 119000, null, '500 € plus 500 € bei Erfolg, dazu 19 % MwSt. Erst ab 5 gestarteten HVs.', null),
  (9, 'Handelsvertretervertrag vom Anwalt prüfen lassen', null, 'preis_offen', null, null, 'Angebot einholen. Zählt noch nicht in den Plan.', null),
  (10, 'Reisegewerbekarte für ERLEN, falls nötig', null, 'preis_offen', null, null, 'Erst klären, ob sie schon vorliegt oder gebraucht wird.', null);

insert into public.recruiting_steps (title, owner, due_on, status, note, done_at) values
  ('Kanalplan erstellen', 'claude', '2026-12-27', 'erledigt', null, '2026-12-27 21:00+00'),
  ('Bewerberübersicht anlegen', 'claude', '2026-12-27', 'erledigt', null, '2026-12-27 21:00+00'),
  ('Text für Kleinanzeigen und Indeed freigeben', 'leon', '2026-12-27', 'erledigt', null, '2026-12-27 21:26+00'),
  ('Arbeitgeberkonto bei der Arbeitsagentur beantragen', 'leon', '2027-01-03', 'offen', 'Kostenlos. Dazusagen, dass selbstständige Handelsvertreter gesucht werden.', null),
  ('Beim Ordnungsamt nach der Reisegewerbekarte fragen', 'leon', '2027-01-08', 'offen', 'Auch klären, ob ERLEN selbst eine Karte braucht.', null),
  ('10 bis 20 Leute aus dem eigenen Netzwerk anrufen', 'leon', '2027-01-10', 'offen', 'Kostet nichts und wirkt voraussichtlich am schnellsten.', null),
  ('Karriereseite veröffentlichen', 'claude', '2027-01-10', 'offen', 'Claude bereitet vor, Leon gibt frei.', null),
  ('Anzeige bei der Arbeitsagentur veröffentlichen', 'leon', '2027-01-10', 'offen', 'Braucht zuerst das Arbeitgeberkonto.', null),
  ('Erste drei Reels posten', 'leon', '2027-01-10', 'offen', 'Skripte stehen im Textpaket.', null),
  ('Anzeige bei Kleinanzeigen einstellen, Standort Köln', 'leon', '2027-01-11', 'offen', 'Danach den tatsächlichen Preis unter Budget eintragen.', null),
  ('Anzeige bei Indeed einstellen, Standort Frankfurt', 'leon', '2027-01-11', 'offen', 'Abbrechen, falls Indeed Geld verlangt.', null),
  ('Drei weitere Reels posten', 'leon', '2027-01-17', 'offen', null, null),
  ('Zwei bis drei überregionale Facebook-Gruppen nutzen', 'leon', '2027-01-17', 'offen', 'Vorher die Regeln der Gruppe lesen.', null),
  ('Zahlen je Kanal zusammenstellen', 'claude', '2027-01-24', 'offen', null, null),
  ('Über Kanäle und nächste Budgetstufe entscheiden', 'leon', '2027-01-25', 'offen', 'Claude legt eine Empfehlung vor.', null);

insert into private.schema_migrations (name) values ('20261227003600_hv_aufbau.sql') on conflict do nothing;
