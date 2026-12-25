-- =============================================================================
-- ERLEN CRM – Laufliste 2.0
--   * Nur die Leitung (laufliste.manage) sieht und verteilt alle Adressen.
--     Vertriebspartner sehen ausschließlich die ihnen zugewiesenen Potenziale.
--   * Zuweisung per Polygon (die Karte liefert die Adress-IDs im Gebiet).
--   * Nachnamen je Nutzungseinheit.
--   * Vertragsmeldung an der Tür: zählt sofort im Ranking (Status „eingereicht“),
--     Provision erst nach Bestätigung durch die monatliche E.ON-Liste.
--   * E.ON-Abgleich: Zuordnung über Adresse + Verkäufer, Vertragsnummer, Stornos.
-- =============================================================================

-- ---------------------------------------------------------------- Berechtigung
insert into public.permissions (key, category, description) values
  ('laufliste.manage', 'Leistung', 'Lauflisten hochladen, Gebiete verteilen und mit der E.ON-Liste abgleichen')
on conflict (key) do nothing;
insert into public.role_permissions (role_id, permission_key)
select id, 'laufliste.manage' from public.roles where key in ('admin', 'agenturleiter')
on conflict do nothing;

-- ---------------------------------------------------------------- Adressschlüssel
-- „57080“, „Siegen“, „Waldstraße 12 a“ → „57080|waldstr12a“ (für den Abgleich mit der E.ON-Liste)
create or replace function private.ll_key(p_plz text, p_strasse text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(coalesce(p_plz, '')) || '|' || regexp_replace(
    regexp_replace(
      replace(replace(replace(replace(lower(coalesce(p_strasse, '')), 'ß', 'ss'), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'),
      '(strasse|str\.)', 'str', 'g'),
    '[^a-z0-9]', '', 'g');
$$;

create or replace function private.ll_int(p text, p_default int)
returns int
language sql
immutable
set search_path = ''
as $$ select case when trim(p) ~ '^\d{1,3}$' then trim(p)::int else p_default end $$;

-- ---------------------------------------------------------------- Adressen
alter table public.laufliste_adressen
  add column strasse text,
  add column plz text,
  add column ort text,
  add column einheiten int not null default 1 check (einheiten between 1 and 200),
  add column sv_vorhanden int not null default 0 check (sv_vorhanden >= 0),
  add column adress_key text,
  add column zugewiesen_an uuid references public.profiles(id) on delete set null,
  add column zugewiesen_am timestamptz,
  add column zugewiesen_von uuid references public.profiles(id) on delete set null,
  alter column lat drop not null,
  alter column lon drop not null;
create index laufliste_zugewiesen_idx on public.laufliste_adressen (zugewiesen_an);
create index laufliste_key_idx on public.laufliste_adressen (adress_key);

-- Vollständige Originalzeile der hochgeladenen Liste: nur für die Leitung
create table public.laufliste_rohdaten (
  adresse_id uuid primary key references public.laufliste_adressen(id) on delete cascade,
  daten jsonb not null default '{}'
);

-- Was an der Tür gebraucht wird – alles andere bleibt in den Rohdaten
create or replace function private.ll_infos(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
    from jsonb_each_text(p) e(k, v)
   where nullif(trim(v), '') is not null
     and (k in ('EFH/MFH', 'GEE liegt vor', 'MFH-Eigentümername', 'Rabattcode', 'Rabatt gültig bis',
                'Datum des abgestimmten Montagetermins', 'Datum der abgeschlossenen Montage')
          or (k = 'Kundennamen mit SV' and trim(v) <> '0')
          or (k = 'Internet direkt Verfügbar' and trim(v) = 'Ja')
          or (k = 'Adresse Gesperrt' and trim(v) not in ('Nicht Gesperrt', 'Nein')));
$$;

-- Bestand übernehmen
insert into public.laufliste_rohdaten (adresse_id, daten) select id, daten from public.laufliste_adressen;
update public.laufliste_adressen a set
  strasse = trim(concat_ws(' ', a.daten ->> 'Strasse', (a.daten ->> 'Hausnummer') || coalesce(a.daten ->> 'Zusatz', ''))),
  plz = a.daten ->> 'PLZ',
  ort = a.daten ->> 'Ort'
where coalesce(a.daten ->> 'Strasse', '') <> '';
update public.laufliste_adressen a set
  strasse = trim(split_part(a.name, ',', 1)),
  plz = substring(a.name from ',\s*(\d{5})'),
  ort = nullif(trim(substring(a.name from ',\s*\d{5}\s+(.*)$')), '')
where a.strasse is null;
update public.laufliste_adressen a set
  name = a.strasse || coalesce(', ' || nullif(trim(concat_ws(' ', a.plz, a.ort)), ''), ''),
  einheiten = greatest(1, private.ll_int(a.daten ->> 'Anzahl NE', 1)),
  sv_vorhanden = private.ll_int(a.daten ->> 'Anzahl SV', 0),
  adress_key = private.ll_key(a.plz, a.strasse),
  daten = private.ll_infos(a.daten);

-- ---------------------------------------------------------------- Nachnamen und Verträge je Einheit
create table public.laufliste_einheiten (
  adresse_id uuid not null references public.laufliste_adressen(id) on delete cascade,
  nr int not null check (nr between 1 and 200),
  vorname text check (char_length(vorname) <= 80),
  nachname text check (char_length(nachname) <= 80),
  geaendert_von uuid references public.profiles(id) on delete set null,
  geaendert_am timestamptz not null default now(),
  primary key (adresse_id, nr)
);

create table public.laufliste_vertraege (
  id uuid primary key default gen_random_uuid(),
  adresse_id uuid not null references public.laufliste_adressen(id) on delete cascade,
  nr int not null check (nr between 1 and 200),
  -- leer = vor der Umstellung von Hand erfasst
  record_id uuid references public.performance_records(id) on delete cascade,
  vertragsnummer text unique,
  verkauft_von uuid references public.profiles(id) on delete set null,
  verkauft_am date not null,
  aktiv boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index laufliste_vertrag_aktiv_idx on public.laufliste_vertraege (adresse_id, nr) where aktiv;
create index laufliste_vertrag_record_idx on public.laufliste_vertraege (record_id);

-- Schon als „Vertrag“ markierte Adressen wurden bereits von Hand erfasst → nicht noch einmal meldbar
insert into public.laufliste_vertraege (adresse_id, nr, verkauft_von, verkauft_am)
select id, 1, status_von, coalesce((status_am at time zone 'Europe/Berlin')::date, private.today_berlin())
  from public.laufliste_adressen where status = 'vertrag';

-- Kennung im E.ON-Portal (z. B. PP-ES-…), getrennt von der Kennung im PV-Portal
alter table public.employee_details add column eon_kennung text;
create unique index employee_eon_kennung_idx on public.employee_details (lower(eon_kennung));

-- ---------------------------------------------------------------- Zugriff
create or replace function private.ll_access(p_viewer uuid, p_adresse uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission(p_viewer, 'laufliste.manage')
      or (private.is_active_user(p_viewer)
          and exists (select 1 from public.laufliste_adressen where id = p_adresse and zugewiesen_an = p_viewer));
$$;

alter table public.laufliste_rohdaten enable row level security;
alter table public.laufliste_einheiten enable row level security;
alter table public.laufliste_vertraege enable row level security;

drop policy laufliste_select on public.laufliste_adressen;
drop policy laufliste_insert on public.laufliste_adressen;
drop policy laufliste_update on public.laufliste_adressen;
create policy laufliste_select on public.laufliste_adressen for select to authenticated
  using ((select private.has_permission((select auth.uid()), 'laufliste.manage'))
         or (zugewiesen_an = (select auth.uid()) and (select private.is_active_user((select auth.uid())))));
create policy laufliste_rohdaten_select on public.laufliste_rohdaten for select to authenticated
  using ((select private.has_permission((select auth.uid()), 'laufliste.manage')));
create policy laufliste_einheiten_select on public.laufliste_einheiten for select to authenticated
  using (exists (select 1 from public.laufliste_adressen a where a.id = adresse_id));
create policy laufliste_vertraege_select on public.laufliste_vertraege for select to authenticated
  using (exists (select 1 from public.laufliste_adressen a where a.id = adresse_id));

revoke all on public.laufliste_adressen, public.laufliste_rohdaten, public.laufliste_einheiten, public.laufliste_vertraege from anon, authenticated;
grant select on public.laufliste_adressen, public.laufliste_rohdaten, public.laufliste_einheiten, public.laufliste_vertraege to authenticated;
grant all on public.laufliste_adressen, public.laufliste_rohdaten, public.laufliste_einheiten, public.laufliste_vertraege to service_role;

-- ---------------------------------------------------------------- Hochladen (Leitung)
-- Zeilen {ha_id, strasse, plz, ort, lat, lon, daten}. Erneutes Hochladen aktualisiert die
-- Adressdaten; Status, Zuweisung, Nachnamen und Verträge bleiben erhalten.
create or replace function public.laufliste_import(p_gebiet text, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gebiet text := nullif(trim(p_gebiet), '');
  v_n int;
begin
  perform private.require_permission('laufliste.manage');
  if v_gebiet is null or char_length(v_gebiet) > 80 then raise exception 'Bitte einen Namen für das Gebiet angeben.'; end if;
  if v_gebiet = 'Ohne Laufliste' then raise exception 'Dieser Gebietsname ist reserviert.'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'Höchstens 1000 Adressen pro Paket.'; end if;
  if exists (select 1 from jsonb_array_elements(p_rows) r
              where coalesce(trim(r ->> 'ha_id'), '') = '' or coalesce(trim(r ->> 'strasse'), '') = ''
                 or (r ->> 'lat')::float not between -90 and 90 or (r ->> 'lon')::float not between -180 and 180
                 or r ->> 'lat' is null or r ->> 'lon' is null) then
    raise exception 'Mindestens eine Zeile hat keine Adresse, HA-ID oder Koordinaten.';
  end if;

  insert into public.laufliste_adressen as a (gebiet, ha_id, name, strasse, plz, ort, lat, lon, einheiten, sv_vorhanden, adress_key, daten)
  select distinct on (trim(r ->> 'ha_id'))
         v_gebiet, trim(r ->> 'ha_id'),
         trim(r ->> 'strasse') || coalesce(', ' || nullif(trim(concat_ws(' ', r ->> 'plz', r ->> 'ort')), ''), ''),
         trim(r ->> 'strasse'), nullif(trim(r ->> 'plz'), ''), nullif(trim(r ->> 'ort'), ''),
         (r ->> 'lat')::float, (r ->> 'lon')::float,
         least(200, greatest(1, private.ll_int(r -> 'daten' ->> 'Anzahl NE', 1))),
         private.ll_int(r -> 'daten' ->> 'Anzahl SV', 0),
         private.ll_key(r ->> 'plz', r ->> 'strasse'), private.ll_infos(coalesce(r -> 'daten', '{}'::jsonb))
    from jsonb_array_elements(p_rows) r
  on conflict (gebiet, ha_id) do update set
    name = excluded.name, strasse = excluded.strasse, plz = excluded.plz, ort = excluded.ort,
    lat = excluded.lat, lon = excluded.lon,
    einheiten = greatest(excluded.einheiten, (select coalesce(max(v.nr), 1) from public.laufliste_vertraege v where v.adresse_id = a.id)),
    sv_vorhanden = excluded.sv_vorhanden, adress_key = excluded.adress_key, daten = excluded.daten;
  get diagnostics v_n = row_count;

  insert into public.laufliste_rohdaten (adresse_id, daten)
  select distinct on (a.id) a.id, coalesce(r -> 'daten', '{}'::jsonb)
    from jsonb_array_elements(p_rows) r
    join public.laufliste_adressen a on a.gebiet = v_gebiet and a.ha_id = trim(r ->> 'ha_id')
  on conflict (adresse_id) do update set daten = excluded.daten;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------- Verteilen (Leitung)
create or replace function public.laufliste_zuweisen(p_ids uuid[], p_user uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  perform private.require_permission('laufliste.manage');
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Keine Adressen ausgewählt.'; end if;
  if cardinality(p_ids) > 5000 then raise exception 'Höchstens 5000 Adressen auf einmal.'; end if;
  if p_user is not null then
    if not exists (select 1 from public.profiles where id = p_user and status = 'aktiv') then raise exception 'Mitarbeiter nicht aktiv.'; end if;
    if not private.has_area(p_user, (select id from public.business_areas where key = 'glasfaser')) then
      raise exception 'Diese Person ist nicht für den Bereich Glasfaser freigeschaltet.';
    end if;
  end if;
  update public.laufliste_adressen
     set zugewiesen_an = p_user,
         zugewiesen_am = case when p_user is not null then now() end,
         zugewiesen_von = case when p_user is not null then auth.uid() end
   where id = any (p_ids) and zugewiesen_an is distinct from p_user;
  get diagnostics v_n = row_count;
  if p_user is not null and p_user <> auth.uid() and v_n > 0 then
    perform private.notify(p_user, 'laufliste', 'Neue Potenziale für dich',
      v_n || case when v_n = 1 then ' Adresse wurde' else ' Adressen wurden' end || ' dir zugewiesen.', '/laufliste');
  end if;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------- An der Tür: Status und Nachnamen
create or replace function public.laufliste_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.ll_access(auth.uid(), p_id), false) then raise exception 'Kein Zugriff' using errcode = '42501'; end if;
  if p_status = 'vertrag' then raise exception 'Verträge bitte über „Vertrag melden“ eintragen.'; end if;
  if exists (select 1 from public.laufliste_vertraege where adresse_id = p_id and aktiv) then
    raise exception 'Hier ist schon ein Vertrag gemeldet. Bitte zuerst die Meldung zurücknehmen.';
  end if;
  update public.laufliste_adressen set status = p_status, status_von = auth.uid(), status_am = now() where id = p_id;
end;
$$;

-- p_namen: {"1": {"vorname": "Max", "nachname": "Müller"}, "2": {}} – leer löscht den Namen
create or replace function public.laufliste_namen(p_id uuid, p_namen jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int;
begin
  if not coalesce(private.ll_access(auth.uid(), p_id), false) then raise exception 'Kein Zugriff' using errcode = '42501'; end if;
  select einheiten into v_max from public.laufliste_adressen where id = p_id;
  if jsonb_typeof(p_namen) <> 'object'
     or exists (select 1 from jsonb_each(p_namen) e(k, v) where k !~ '^\d{1,3}$' or jsonb_typeof(v) <> 'object'
                  or char_length(v ->> 'vorname') > 80 or char_length(v ->> 'nachname') > 80) then
    raise exception 'Ungültige Namen.';
  end if;
  if exists (select 1 from jsonb_object_keys(p_namen) k where k::int not between 1 and v_max) then raise exception 'Diese Wohneinheit gibt es hier nicht.'; end if;
  delete from public.laufliste_einheiten
   where adresse_id = p_id and nr in (select k::int from jsonb_each(p_namen) e(k, v) where trim(concat(v ->> 'vorname', v ->> 'nachname')) = '');
  insert into public.laufliste_einheiten (adresse_id, nr, vorname, nachname, geaendert_von)
  select p_id, k::int, nullif(trim(v ->> 'vorname'), ''), nullif(trim(v ->> 'nachname'), ''), auth.uid()
    from jsonb_each(p_namen) e(k, v) where trim(concat(v ->> 'vorname', v ->> 'nachname')) <> ''
  on conflict (adresse_id, nr) do update set vorname = excluded.vorname, nachname = excluded.nachname, geaendert_von = excluded.geaendert_von, geaendert_am = now()
    where (laufliste_einheiten.vorname, laufliste_einheiten.nachname) is distinct from (excluded.vorname, excluded.nachname);
  if exists (select 1 from public.laufliste_vertraege x left join public.laufliste_einheiten e on e.adresse_id = x.adresse_id and e.nr = x.nr
              where x.adresse_id = p_id and x.aktiv and x.record_id is not null and x.nr in (select k::int from jsonb_object_keys(p_namen) k)
                and (e.vorname is null or e.nachname is null)) then
    raise exception 'Bei gemeldeten Verträgen müssen Vor- und Nachname stehen bleiben.';
  end if;
end;
$$;

-- ---------------------------------------------------------------- Vertrag melden
create or replace function public.laufliste_vertrag_melden(
  p_id uuid, p_einheiten int[], p_product uuid, p_variant uuid default null, p_datum date default null, p_user uuid default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_user uuid := v_actor;
  a public.laufliste_adressen;
  v_datum date := coalesce(p_datum, private.today_berlin());
  v_area uuid := (select id from public.business_areas where key = 'glasfaser');
  v_nr int;
  v_record uuid;
  v_n int := 0;
begin
  if not coalesce(private.ll_access(v_actor, p_id), false) then raise exception 'Kein Zugriff' using errcode = '42501'; end if;
  if p_user is not null and p_user <> v_actor then
    perform private.require_permission('laufliste.manage');
    v_user := p_user;
  end if;
  select * into a from public.laufliste_adressen where id = p_id for update;
  if not private.is_active_user(v_user) and not exists (select 1 from public.profiles where id = v_user and status = 'aktiv') then
    raise exception 'Mitarbeiter nicht aktiv.';
  end if;
  if not private.has_area(v_user, v_area) then raise exception 'Verkäufer ist nicht für den Bereich Glasfaser freigeschaltet.'; end if;
  if not exists (select 1 from public.products where id = p_product and is_active and area_id = v_area) then raise exception 'Bitte einen Glasfaser-Tarif auswählen.'; end if;
  if p_variant is null and exists (select 1 from public.product_variants where product_id = p_product and is_active) then
    raise exception 'Bitte die Provisionsstufe auswählen.';
  end if;
  if v_datum > private.today_berlin() or v_datum < private.today_berlin() - 31 then raise exception 'Das Datum muss in den letzten 31 Tagen liegen.'; end if;
  if coalesce(cardinality(p_einheiten), 0) = 0 then raise exception 'Bitte mindestens eine Wohneinheit auswählen.'; end if;

  for v_nr in select distinct x from unnest(p_einheiten) x order by 1 loop
    if v_nr is null or v_nr not between 1 and a.einheiten then raise exception 'Diese Wohneinheit gibt es hier nicht.'; end if;
    if exists (select 1 from public.laufliste_vertraege where adresse_id = p_id and nr = v_nr and aktiv) then
      raise exception 'Für Einheit % ist schon ein Vertrag gemeldet.', v_nr;
    end if;
    if not exists (select 1 from public.laufliste_einheiten where adresse_id = p_id and nr = v_nr and vorname is not null and nachname is not null) then
      raise exception 'Bitte Vor- und Nachname des Kunden eintragen.';
    end if;
    insert into public.performance_records (user_id, team_id, product_id, variant_id, occurred_on, quantity, external_ref, note, status, created_by, submitted_at)
    values (v_user, private.current_team_id(v_user), p_product, p_variant, v_datum, 1, 'LL:' || p_id || ':' || v_nr,
            'Laufliste: wartet auf E.ON-Bestätigung', 'eingereicht', v_actor, now())
    returning id into v_record;
    insert into public.laufliste_vertraege (adresse_id, nr, record_id, verkauft_von, verkauft_am)
    values (p_id, v_nr, v_record, v_user, v_datum);
    v_n := v_n + 1;
  end loop;
  update public.laufliste_adressen set status = 'vertrag', status_von = v_actor, status_am = now() where id = p_id;
  return v_n;
end;
$$;

-- Vertippt? Solange E.ON noch nichts bestätigt hat, kann die Meldung zurückgenommen werden.
create or replace function public.laufliste_vertrag_zurueck(p_id uuid, p_nr int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.laufliste_vertraege;
  v_status public.performance_status;
begin
  if not coalesce(private.ll_access(auth.uid(), p_id), false) then raise exception 'Kein Zugriff' using errcode = '42501'; end if;
  select * into v from public.laufliste_vertraege where adresse_id = p_id and nr = p_nr and aktiv for update;
  if v.id is null then raise exception 'Kein gemeldeter Vertrag gefunden.'; end if;
  if v.verkauft_von is distinct from auth.uid() and not private.has_permission(auth.uid(), 'laufliste.manage') then
    raise exception 'Diesen Vertrag hat eine andere Person gemeldet.' using errcode = '42501';
  end if;
  if v.record_id is null then raise exception 'Dieser Vertrag wurde von Hand erfasst. Bitte unter „Leistungen“ ändern.'; end if;
  select status into v_status from public.performance_records where id = v.record_id;
  if v_status <> 'eingereicht' then raise exception 'Der Vertrag ist schon bestätigt und kann nur storniert werden.'; end if;
  delete from public.performance_records where id = v.record_id; -- entfernt die Meldung mit (cascade), steht im Audit-Log
  if not exists (select 1 from public.laufliste_vertraege where adresse_id = p_id and aktiv) then
    update public.laufliste_adressen set status = 'offen', status_von = auth.uid(), status_am = now() where id = p_id;
  end if;
end;
$$;

-- Vertrag außerhalb der eigenen Laufliste
create or replace function public.laufliste_schnellmeldung(
  p_strasse text, p_plz text, p_ort text, p_namen jsonb, p_product uuid, p_variant uuid default null, p_datum date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_key text := private.ll_key(p_plz, p_strasse);
  v_n int := case when jsonb_typeof(p_namen) = 'array' then jsonb_array_length(p_namen) end;
  v_id uuid;
begin
  if v_actor is null or not private.is_active_user(v_actor) then raise exception 'Keine Berechtigung' using errcode = '42501'; end if;
  if coalesce(trim(p_strasse), '') !~ '\d' or char_length(p_strasse) > 120 then raise exception 'Bitte Straße und Hausnummer angeben.'; end if;
  if coalesce(trim(p_plz), '') !~ '^\d{5}$' then raise exception 'Bitte eine gültige PLZ angeben.'; end if;
  if coalesce(trim(p_ort), '') = '' or char_length(p_ort) > 80 then raise exception 'Bitte den Ort angeben.'; end if;
  if coalesce(v_n, 0) not between 1 and 20 or exists (
       select 1 from jsonb_array_elements(p_namen) x
        where coalesce(trim(x ->> 'vorname'), '') = '' or coalesce(trim(x ->> 'nachname'), '') = '' or char_length(x ->> 'vorname') > 80 or char_length(x ->> 'nachname') > 80) then
    raise exception 'Bitte je Vertrag Vor- und Nachname angeben.';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_key));
  if exists (select 1 from public.laufliste_adressen where adress_key = v_key) then
    raise exception 'Diese Adresse steht schon in einer Laufliste. Bitte dort melden oder die Leitung fragen.';
  end if;
  v_id := gen_random_uuid();
  insert into public.laufliste_adressen (id, gebiet, ha_id, name, strasse, plz, ort, einheiten, adress_key, zugewiesen_an, zugewiesen_am, zugewiesen_von)
  values (v_id, 'Ohne Laufliste', 'M-' || v_id, trim(p_strasse) || ', ' || trim(p_plz) || ' ' || trim(p_ort), trim(p_strasse), trim(p_plz), trim(p_ort),
          v_n, v_key, v_actor, now(), v_actor);
  insert into public.laufliste_einheiten (adresse_id, nr, vorname, nachname, geaendert_von)
  select v_id, x.nr, trim(x.n ->> 'vorname'), trim(x.n ->> 'nachname'), v_actor from jsonb_array_elements(p_namen) with ordinality x(n, nr);
  perform public.laufliste_vertrag_melden(v_id, (select array_agg(g)::int[] from generate_series(1, v_n) g), p_product, p_variant, p_datum, null);
  return v_id;
end;
$$;

-- Wird der Verkauf storniert, abgelehnt oder korrigiert, zieht die Laufliste nach
create or replace function private.ll_on_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adresse uuid;
begin
  if tg_op = 'INSERT' then
    if new.corrects_record_id is not null then
      update public.laufliste_vertraege set record_id = new.id, verkauft_von = new.user_id, verkauft_am = new.occurred_on where record_id = new.corrects_record_id;
    end if;
    return new;
  end if;
  if new.status in ('storniert', 'abgelehnt') and old.status is distinct from new.status then
    update public.laufliste_vertraege set aktiv = false where record_id = new.id and aktiv returning adresse_id into v_adresse;
    if v_adresse is not null and not exists (select 1 from public.laufliste_vertraege where adresse_id = v_adresse and aktiv) then
      update public.laufliste_adressen set status = 'erneut', status_am = now() where id = v_adresse;
    end if;
  end if;
  return new;
end;
$$;
create trigger performance_records_laufliste after insert or update of status on public.performance_records
  for each row execute function private.ll_on_record_change();

-- ---------------------------------------------------------------- E.ON-Liste (monatlich über den Partner)
create or replace function public.eon_kennung_setzen(p_user uuid, p_kennung text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v text := nullif(trim(p_kennung), '');
begin
  perform private.require_permission('laufliste.manage');
  if char_length(v) > 60 then raise exception 'Kennung ist zu lang.'; end if;
  if exists (select 1 from public.employee_details where lower(eon_kennung) = lower(v) and user_id <> p_user) then
    raise exception 'Diese Kennung ist schon einer anderen Person zugeordnet.';
  end if;
  insert into public.employee_details (user_id, eon_kennung) values (p_user, v)
  on conflict (user_id) do update set eon_kennung = excluded.eon_kennung;
end;
$$;

-- Zeilen {vertragsnr, kennung, status, plz, strasse, kunde}. Die E.ON-Liste enthält üblicherweise keine Namen; falls doch,
-- entscheidet der Nachname, welche Wohneinheit gemeint ist. p_buchen = false: nur Vorschau.
-- Ergebnis je Zeile: bestaetigt | storniert | unveraendert | offen | altbestand | abweichung | nicht_gemeldet | fehler
create or replace function public.eon_abgleich(p_rows jsonb, p_buchen boolean default false)
returns table (idx int, aktion text, verkaeufer uuid, hinweis text, kunde text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  row_ jsonb;
  i int := 0;
  v_nr text;
  v_kennung text;
  v_status text;
  v_user uuid;
  v public.laufliste_vertraege;
  rec public.performance_records;
  v_used uuid[] := '{}';
  v_storno boolean;
  v_aktiv boolean;
  v_grund text := 'Storno laut E.ON-Liste';
  v_kunde text;
  v_nachname text;
  v_mehrere boolean;
begin
  perform private.require_permission('laufliste.manage');
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Höchstens 2000 Zeilen pro Abgleich.'; end if;
  for row_ in select * from jsonb_array_elements(p_rows) loop
    i := i + 1; idx := i; verkaeufer := null; hinweis := null; kunde := null; v_nachname := null; v_mehrere := false; v := null; rec := null; v_user := null;
    begin
      v_nr := upper(nullif(trim(row_ ->> 'vertragsnr'), ''));
      v_kennung := nullif(trim(row_ ->> 'kennung'), '');
      v_status := coalesce(row_ ->> 'status', '');
      v_kunde := lower(coalesce(row_ ->> 'kunde', ''));
      if v_nr is null or char_length(v_nr) > 60 then raise exception 'Vertragsnummer fehlt'; end if;
      v_storno := v_status ~* '(storn|abgebroch|abgelehn|widerr|gek(ü|ue)nd|cancel|inaktiv)';
      v_aktiv := not v_storno and v_status ~* '(aktiv|best(ä|ae)tigt|geschaltet)';
      select user_id into v_user from public.employee_details where lower(eon_kennung) = lower(v_kennung);

      -- 1) bekannte Vertragsnummer, 2) gleiche Adresse (eigene Meldung des Verkäufers zuerst)
      select * into v from public.laufliste_vertraege x where x.vertragsnummer = v_nr;
      if v.id is null then
        select x.* into v from public.laufliste_vertraege x
          join public.laufliste_adressen a on a.id = x.adresse_id
          left join public.laufliste_einheiten e on e.adresse_id = x.adresse_id and e.nr = x.nr
         where a.adress_key = private.ll_key(row_ ->> 'plz', row_ ->> 'strasse')
           and x.aktiv and x.vertragsnummer is null and x.id <> all (v_used)
         order by (v_kunde <> '' and position(lower(coalesce(e.nachname, '#')) in v_kunde) > 0) desc, (x.verkauft_von is not distinct from v_user) desc, x.verkauft_am, x.nr limit 1;
        v_mehrere := v.id is not null and (select count(*) > 1 from public.laufliste_vertraege x where x.adresse_id = v.adresse_id and x.aktiv and (x.vertragsnummer is null or x.id = any (v_used)));
        if v.id is not null and v.record_id is not null and v_kennung is not null then
          if v_user is null then
            aktion := 'abweichung'; hinweis := 'Kennung ' || v_kennung || ' ist noch niemandem zugeordnet.'; return next; continue;
          elsif v.verkauft_von is distinct from v_user then
            aktion := 'abweichung'; verkaeufer := v.verkauft_von; hinweis := 'Laut E.ON hat eine andere Person verkauft (' || v_kennung || ').'; return next; continue;
          end if;
        end if;
      end if;

      if v.id is not null then
        select nullif(concat_ws(' ', e.vorname, e.nachname), ''), lower(e.nachname) into kunde, v_nachname
          from public.laufliste_einheiten e where e.adresse_id = v.adresse_id and e.nr = v.nr;
      end if;
      if v.id is null then
        select * into rec from public.performance_records r where lower(r.external_ref) = lower(v_nr) order by r.created_at desc limit 1;
        if rec.id is null then
          verkaeufer := v_user;
          aktion := case when v_storno then 'unveraendert' else 'nicht_gemeldet' end;
          hinweis := case when v_storno then 'Storno, war bei uns nie gemeldet' end;
          return next; continue;
        end if;
      else
        v_used := v_used || v.id;
        if p_buchen and v.vertragsnummer is null then update public.laufliste_vertraege set vertragsnummer = v_nr where id = v.id; end if;
        if v.record_id is null then
          verkaeufer := v.verkauft_von;
          aktion := case when v_storno and v.aktiv then 'abweichung' else 'altbestand' end;
          hinweis := case when v_storno and v.aktiv then 'Storno, aber von Hand erfasst: bitte unter „Leistungen“ stornieren.' else 'Von Hand erfasst' end;
          return next; continue;
        end if;
        select * into rec from public.performance_records r where r.id = v.record_id;
      end if;

      verkaeufer := rec.user_id;
      if v_storno and rec.status in ('eingereicht', 'bestaetigt') then
        aktion := 'storniert';
        if p_buchen then
          update public.performance_records set status = 'storniert', cancelled_at = now(), cancelled_by = v_actor, status_reason = v_grund where id = rec.id;
          insert into public.performance_adjustments (record_id, action, from_status, to_status, reason, actor_id)
          values (rec.id, 'storniert', rec.status, 'storniert', v_grund, v_actor);
          perform private.notify(rec.user_id, 'leistung_storniert', 'Glasfaser-Vertrag storniert', v_grund || ' (Vertrag vom ' || to_char(rec.occurred_on, 'DD.MM.YYYY') || ')', '/leistungen');
        end if;
      elsif v_aktiv and rec.status = 'eingereicht' then
        aktion := 'bestaetigt';
        if p_buchen then
          update public.performance_records set status = 'bestaetigt', confirmed_at = now(), confirmed_by = v_actor, status_reason = null, note = 'E.ON ' || v_nr where id = rec.id;
          insert into public.performance_approvals (record_id, decision, comment, actor_id) values (rec.id, 'bestaetigt', 'Laut E.ON-Liste', v_actor);
          perform private.check_target_achievements(rec.user_id, rec.occurred_on);
        end if;
      elsif v_aktiv and rec.status in ('storniert', 'abgelehnt') then
        aktion := 'abweichung'; hinweis := 'Bei uns storniert, laut E.ON aber aktiv.';
      elsif not v_storno and not v_aktiv then
        aktion := 'offen'; hinweis := 'Status „' || left(v_status, 40) || '“';
      else
        aktion := 'unveraendert';
      end if;
      if hinweis is null and v_kunde <> '' and position(v_nachname in v_kunde) = 0 then
        hinweis := 'Name laut E.ON: ' || left(row_ ->> 'kunde', 80);
      elsif hinweis is null and v_storno and v_mehrere and v_kunde = '' then
        hinweis := 'Mehrere Verträge an dieser Adresse, E.ON nennt keinen Namen: bitte prüfen, wer storniert hat.';
      end if;
      return next;
    exception when others then
      aktion := 'fehler'; hinweis := sqlerrm; return next;
    end;
  end loop;
end;
$$;

-- Vertrag steht bei E.ON, wurde aber nie gemeldet → einzeln nachtragen
create or replace function public.eon_nachtragen(p_vertragsnr text, p_user uuid, p_product uuid, p_datum date, p_variant uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nr text := upper(nullif(trim(p_vertragsnr), ''));
  v_area uuid := (select id from public.business_areas where key = 'glasfaser');
  v_id uuid;
begin
  perform private.require_permission('laufliste.manage');
  if v_nr is null or char_length(v_nr) > 60 then raise exception 'Vertragsnummer fehlt'; end if;
  perform pg_advisory_xact_lock(hashtext(v_nr));
  if exists (select 1 from public.performance_records where lower(external_ref) = lower(v_nr))
     or exists (select 1 from public.laufliste_vertraege where vertragsnummer = v_nr) then
    raise exception 'Dieser Vertrag ist schon erfasst.';
  end if;
  if not exists (select 1 from public.products where id = p_product and is_active and area_id = v_area) then raise exception 'Bitte einen Glasfaser-Tarif auswählen.'; end if;
  if p_datum is null or p_datum > private.today_berlin() or p_datum < private.today_berlin() - 400 then raise exception 'Ungültiges Datum'; end if;
  insert into public.performance_records (user_id, team_id, product_id, variant_id, occurred_on, quantity, external_ref, note, status, created_by, submitted_at, confirmed_at, confirmed_by)
  values (p_user, private.current_team_id(p_user), p_product, p_variant, p_datum, 1, v_nr, 'Aus E.ON-Liste nachgetragen', 'bestaetigt', auth.uid(), now(), now(), auth.uid())
  returning id into v_id;
  insert into public.performance_approvals (record_id, decision, comment, actor_id) values (v_id, 'bestaetigt', 'Laut E.ON-Liste nachgetragen', auth.uid());
  perform private.check_target_achievements(p_user, p_datum);
end;
$$;

-- ---------------------------------------------------------------- Ranking und Gong: gemeldete Verträge zählen sofort
CREATE OR REPLACE FUNCTION public.get_leaderboard(p_from date, p_to date, p_product_id uuid DEFAULT NULL::uuid, p_team_id uuid DEFAULT NULL::uuid, p_area_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(rank bigint, user_id uuid, display_name text, team_name text, total bigint, is_me boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_viewer uuid := auth.uid();
  v_settings jsonb := private.setting('rankings');
  v_role text;
begin
  if not private.has_permission(v_viewer, 'rankings.read') then
    raise exception 'Keine Berechtigung' using errcode = '42501';
  end if;
  if not coalesce((v_settings ->> 'enabled')::boolean, false) then
    raise exception 'Rankings sind deaktiviert.';
  end if;
  if p_to < p_from or (p_to - p_from) > 400 then
    raise exception 'Ungültiger Zeitraum';
  end if;
  select r.key into v_role from public.profiles p join public.roles r on r.id = p.role_id where p.id = v_viewer;

  if p_team_id is null then
    if not (v_settings -> 'agency_roles') ? v_role then
      raise exception 'Das Agenturranking ist für deine Rolle nicht freigegeben.' using errcode = '42501';
    end if;
  else
    if not (v_settings -> 'team_roles') ? v_role then
      raise exception 'Das Teamranking ist für deine Rolle nicht freigegeben.' using errcode = '42501';
    end if;
    if not (p_team_id = private.current_team_id(v_viewer)
            or p_team_id in (select private.led_team_ids(v_viewer))
            or private.has_permission(v_viewer, 'performance.read.all')) then
      raise exception 'Keine Berechtigung für dieses Team' using errcode = '42501';
    end if;
  end if;

  return query
    with totals as (
      select r.user_id, sum(r.quantity)::bigint as total
      from public.performance_records r
      where (r.status = 'bestaetigt' or (r.status = 'eingereicht' and r.external_ref like 'LL:%'))
        and r.occurred_on between p_from and p_to
        and (p_product_id is null or r.product_id = p_product_id)
        and (p_area_id is null or r.product_id in (select pr.id from public.products pr where pr.area_id = p_area_id))
        and (p_team_id is null or r.team_id = p_team_id)
      group by r.user_id
    )
    select rank() over (order by t.total desc), p.id, p.first_name || ' ' || left(p.last_name, 1) || '.',
           tm.name, t.total, p.id = v_viewer
    from totals t
    join public.profiles p on p.id = t.user_id and p.status = 'aktiv'
    left join public.teams tm on tm.id = private.current_team_id(p.id)
    order by 1, 3
    limit 200;
end;
$function$;

CREATE OR REPLACE FUNCTION private.gong_on_confirm()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_scope text := coalesce((select value ->> 'scope' from public.organization_settings where key = 'gong'), 'team');
  v_name text;
  v_product text;
  v_team uuid;
begin
  -- Laufliste: der Gong ertönt bei der Meldung an der Tür, nicht noch einmal bei der E.ON-Bestätigung
  if v_scope = 'off' or (tg_op = 'UPDATE' and old.status = 'bestaetigt')
     or not (case when coalesce(new.external_ref, '') like 'LL:%' then tg_op = 'INSERT' and new.status = 'eingereicht'
                  else new.status = 'bestaetigt' end) then
    return new;
  end if;
  -- Nur aktuelle Abschlüsse (nicht nachgetragene alte Leistungen)
  if new.occurred_on < private.today_berlin() - 1 then return new; end if;
  -- Höchstens ein Gong je Verkäufer in 10 Minuten
  if exists (select 1 from private.gong_last g where g.user_id = new.user_id and g.rung_at > now() - interval '10 minutes') then
    return new;
  end if;
  insert into private.gong_last (user_id, rung_at) values (new.user_id, now())
  on conflict (user_id) do update set rung_at = excluded.rung_at;

  select p.first_name || ' ' || left(p.last_name, 1) || '.' into v_name from public.profiles p where p.id = new.user_id;
  select name into v_product from public.products where id = new.product_id;
  v_team := coalesce(new.team_id, private.current_team_id(new.user_id));

  perform private.notify(p.id, 'gong',
    '🔔 ' || v_name || ' hat abgeschlossen!',
    new.quantity || '× ' || coalesce(v_product, 'Abschluss') || ' – stark!',
    '/ziele')
  from public.profiles p
  left join public.user_preferences up on up.user_id = p.id
  where p.status = 'aktiv'
    and p.id <> new.user_id
    and not coalesce(up.gong_muted, false)
    and private.has_permission(p.id, 'rankings.read')
    and (v_scope = 'agentur'
         or (v_team is not null and (p.id in (select tm.user_id from public.team_memberships tm where tm.team_id = v_team and tm.ended_at is null))));
  return new;
end;
$function$;

-- ---------------------------------------------------------------- Rechte
revoke execute on function
  public.laufliste_import(text, jsonb), public.laufliste_zuweisen(uuid[], uuid), public.laufliste_status(uuid, text),
  public.laufliste_namen(uuid, jsonb), public.laufliste_vertrag_melden(uuid, int[], uuid, uuid, date, uuid),
  public.laufliste_vertrag_zurueck(uuid, int), public.laufliste_schnellmeldung(text, text, text, jsonb, uuid, uuid, date),
  public.eon_kennung_setzen(uuid, text), public.eon_abgleich(jsonb, boolean), public.eon_nachtragen(text, uuid, uuid, date, uuid)
  from public, anon;
grant execute on function
  public.laufliste_import(text, jsonb), public.laufliste_zuweisen(uuid[], uuid), public.laufliste_status(uuid, text),
  public.laufliste_namen(uuid, jsonb), public.laufliste_vertrag_melden(uuid, int[], uuid, uuid, date, uuid),
  public.laufliste_vertrag_zurueck(uuid, int), public.laufliste_schnellmeldung(text, text, text, jsonb, uuid, uuid, date),
  public.eon_kennung_setzen(uuid, text), public.eon_abgleich(jsonb, boolean), public.eon_nachtragen(text, uuid, uuid, date, uuid)
  to authenticated, service_role;
revoke execute on function private.ll_key(text, text), private.ll_int(text, int), private.ll_infos(jsonb), private.ll_access(uuid, uuid), private.ll_on_record_change() from public, anon;
grant execute on function private.ll_key(text, text), private.ll_int(text, int), private.ll_infos(jsonb), private.ll_access(uuid, uuid) to authenticated, service_role;

insert into private.schema_migrations (name) values ('20261225003400_laufliste_gebiete.sql') on conflict do nothing;
