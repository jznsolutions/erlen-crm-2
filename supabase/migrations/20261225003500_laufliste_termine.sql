-- =============================================================================
-- ERLEN CRM – Laufliste: Status je Wohneinheit, Notizen, Termine mit Erinnerung, Tagesziel
--   * Der Status steht jetzt je Einheit. Ein aktiver Vertrag hat immer Vorrang.
--   * Notizen und Termine gelten für eine Einheit oder (nr leer) das ganze Haus.
--   * Die Erinnerung geht an die Person, der die Adresse zugewiesen ist. Sie wird vom
--     vorhandenen Zeitplaner (alle 5 Minuten) ausgelöst und kommt im Portal und als Push.
-- =============================================================================

-- ---------------------------------------------------------------- Status je Einheit
alter table public.laufliste_einheiten
  add column status text not null default 'offen'
    check (status in ('offen', 'nicht_angetroffen', 'erneut', 'kein_interesse', 'kein_potenzial')),
  add column status_von uuid references public.profiles(id) on delete set null,
  add column status_am timestamptz;

-- Bisheriger Status galt für die ganze Adresse → auf alle Einheiten ohne Vertrag und ohne Bestandskunden (SV) übernehmen
insert into public.laufliste_einheiten (adresse_id, nr, status, status_von, status_am)
select a.id, g, a.status, a.status_von, a.status_am
  from public.laufliste_adressen a
 cross join lateral generate_series(1, greatest(1, a.einheiten - a.sv_vorhanden)) g
 where a.status not in ('offen', 'vertrag')
   and not exists (select 1 from public.laufliste_vertraege v where v.adresse_id = a.id and v.nr = g and v.aktiv)
on conflict (adresse_id, nr) do update set status = excluded.status, status_von = excluded.status_von, status_am = excluded.status_am;
comment on column public.laufliste_adressen.status is 'Veraltet: Der Status steht je Einheit in laufliste_einheiten, Verträge in laufliste_vertraege.';

-- ---------------------------------------------------------------- Notizen und Termine
create table public.laufliste_notizen (
  id uuid primary key default gen_random_uuid(),
  adresse_id uuid not null references public.laufliste_adressen(id) on delete cascade,
  nr int check (nr between 1 and 200),
  text text not null check (char_length(text) between 1 and 1000),
  autor uuid references public.profiles(id) on delete set null,
  autor_name text not null,
  erstellt_am timestamptz not null default now()
);
create index laufliste_notizen_adresse_idx on public.laufliste_notizen (adresse_id);

create table public.laufliste_termine (
  id uuid primary key default gen_random_uuid(),
  adresse_id uuid not null references public.laufliste_adressen(id) on delete cascade,
  nr int check (nr between 1 and 200),
  beginn timestamptz not null,
  notiz text check (char_length(notiz) <= 500),
  erinnern_min int not null default 60 check (erinnern_min in (15, 30, 60, 120, 1440)),
  erinnern_am timestamptz not null,
  erinnert_am timestamptz,
  status text not null default 'geplant' check (status in ('geplant', 'erledigt', 'abgesagt')),
  erstellt_von uuid references public.profiles(id) on delete set null,
  erstellt_am timestamptz not null default now()
);
create index laufliste_termine_adresse_idx on public.laufliste_termine (adresse_id);
create index laufliste_termine_faellig_idx on public.laufliste_termine (erinnern_am) where status = 'geplant' and erinnert_am is null;

alter table public.laufliste_notizen enable row level security;
alter table public.laufliste_termine enable row level security;
create policy laufliste_notizen_select on public.laufliste_notizen for select to authenticated
  using (exists (select 1 from public.laufliste_adressen a where a.id = adresse_id));
create policy laufliste_termine_select on public.laufliste_termine for select to authenticated
  using (exists (select 1 from public.laufliste_adressen a where a.id = adresse_id));
revoke all on public.laufliste_notizen, public.laufliste_termine from anon, authenticated;
grant select on public.laufliste_notizen, public.laufliste_termine to authenticated;
grant all on public.laufliste_notizen, public.laufliste_termine to service_role;

-- Zugriff auf die Adresse und gültige Einheit (leer = ganzes Haus)
create or replace function private.ll_pruefen(p_id uuid, p_nr int)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.ll_access(auth.uid(), p_id), false) then raise exception 'Kein Zugriff' using errcode = '42501'; end if;
  if p_nr is not null and not exists (select 1 from public.laufliste_adressen where id = p_id and p_nr between 1 and einheiten) then
    raise exception 'Diese Wohneinheit gibt es hier nicht.';
  end if;
end;
$$;

-- p_einheiten leer = alle Einheiten ohne Vertrag und ohne Bestandskunden
drop function public.laufliste_status(uuid, text);
create function public.laufliste_status(p_id uuid, p_status text, p_einheiten int[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nr int;
  v_nrs int[] := p_einheiten;
begin
  perform private.ll_pruefen(p_id, null);
  if p_status = 'vertrag' then raise exception 'Verträge bitte über „Vertrag melden“ eintragen.'; end if;
  if v_nrs is null then
    select array_agg(g) into v_nrs from public.laufliste_adressen a, generate_series(1, greatest(1, a.einheiten - a.sv_vorhanden)) g
     where a.id = p_id and not exists (select 1 from public.laufliste_vertraege v where v.adresse_id = p_id and v.nr = g and v.aktiv);
  end if;
  if coalesce(cardinality(v_nrs), 0) = 0 then raise exception 'Hier ist schon ein Vertrag gemeldet. Bitte zuerst die Meldung zurücknehmen.'; end if;
  foreach v_nr in array v_nrs loop
    if v_nr is null then raise exception 'Diese Wohneinheit gibt es hier nicht.'; end if;
    perform private.ll_pruefen(p_id, v_nr);
    if exists (select 1 from public.laufliste_vertraege where adresse_id = p_id and nr = v_nr and aktiv) then
      raise exception 'Hier ist schon ein Vertrag gemeldet. Bitte zuerst die Meldung zurücknehmen.';
    end if;
    insert into public.laufliste_einheiten (adresse_id, nr, status, status_von, status_am, geaendert_von)
    values (p_id, v_nr, p_status, auth.uid(), now(), auth.uid())
    on conflict (adresse_id, nr) do update set status = excluded.status, status_von = excluded.status_von, status_am = excluded.status_am;
    if p_status in ('kein_interesse', 'kein_potenzial') then
      update public.laufliste_termine set status = 'erledigt' where adresse_id = p_id and nr = v_nr and status = 'geplant';
    end if;
  end loop;
end;
$$;

create function public.laufliste_notiz(p_adresse uuid, p_nr int, p_text text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.ll_pruefen(p_adresse, p_nr);
  if coalesce(trim(p_text), '') = '' then raise exception 'Bitte einen Text eingeben.'; end if;
  if char_length(trim(p_text)) > 1000 then raise exception 'Die Notiz ist zu lang (höchstens 1000 Zeichen).'; end if;
  insert into public.laufliste_notizen (adresse_id, nr, text, autor, autor_name)
  select p_adresse, p_nr, trim(p_text), id, first_name || ' ' || left(last_name, 1) || '.' from public.profiles where id = auth.uid()
  returning id into v_id;
  return v_id;
end;
$$;

create function public.laufliste_notiz_loeschen(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.laufliste_notizen;
begin
  select * into n from public.laufliste_notizen where id = p_id;
  if n.id is null then raise exception 'Notiz nicht gefunden.'; end if;
  perform private.ll_pruefen(n.adresse_id, null);
  if n.autor is distinct from auth.uid() and not private.has_permission(auth.uid(), 'laufliste.manage') then
    raise exception 'Diese Notiz hat eine andere Person geschrieben.' using errcode = '42501';
  end if;
  delete from public.laufliste_notizen where id = p_id;
end;
$$;

-- „Müller · Musterstraße 5, 57000 Musterstadt (Einheit 2)“
create or replace function private.ll_termin_text(p_adresse uuid, p_nr int)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select concat_ws(' · ', nullif(trim(e.nachname), ''), a.name || case when p_nr is not null and a.einheiten > 1 then ' (Einheit ' || p_nr || ')' else '' end)
    from public.laufliste_adressen a
    left join public.laufliste_einheiten e on e.adresse_id = a.id and e.nr = coalesce(p_nr, case when a.einheiten = 1 then 1 end)
   where a.id = p_adresse;
$$;

-- Termin anlegen (p_id leer) oder verschieben. Tag und Uhrzeit gelten immer in deutscher Zeit.
create function public.laufliste_termin_speichern(p_id uuid, p_adresse uuid, p_nr int, p_tag date, p_zeit time, p_erinnern int default 60, p_notiz text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_beginn timestamptz := (p_tag + p_zeit) at time zone 'Europe/Berlin';
  v_erinnern timestamptz := v_beginn - make_interval(mins => p_erinnern);
  v_id uuid := p_id;
  v_person uuid;
begin
  perform private.ll_pruefen(p_adresse, p_nr);
  if v_beginn is null then raise exception 'Bitte Tag und Uhrzeit angeben.'; end if;
  if v_beginn <= now() then raise exception 'Der Termin muss in der Zukunft liegen.'; end if;
  if p_tag > private.today_berlin() + 730 then raise exception 'Der Termin liegt zu weit in der Zukunft.'; end if;
  if p_erinnern is null or p_erinnern not in (15, 30, 60, 120, 1440) then raise exception 'Bitte eine Erinnerung auswählen.'; end if;
  if char_length(p_notiz) > 500 then raise exception 'Die Notiz ist zu lang (höchstens 500 Zeichen).'; end if;
  -- Kurzfristiger Termin: Zeitpunkt der Erinnerung ist schon vorbei → 10 Minuten vorher
  if v_erinnern <= now() then v_erinnern := v_beginn - interval '10 minutes'; end if;
  if v_id is null then
    insert into public.laufliste_termine (adresse_id, nr, beginn, notiz, erinnern_min, erinnern_am, erstellt_von)
    values (p_adresse, p_nr, v_beginn, nullif(trim(p_notiz), ''), p_erinnern, v_erinnern, auth.uid()) returning id into v_id;
  else
    update public.laufliste_termine
       set nr = p_nr, beginn = v_beginn, notiz = nullif(trim(p_notiz), ''), erinnern_min = p_erinnern, erinnern_am = v_erinnern, erinnert_am = null
     where id = v_id and adresse_id = p_adresse and status = 'geplant';
    if not found then raise exception 'Der Termin ist nicht mehr geplant.'; end if;
  end if;
  -- Wer einen Termin macht, will wiederkommen
  update public.laufliste_einheiten set status = 'erneut', status_von = auth.uid(), status_am = now()
   where adresse_id = p_adresse and nr = p_nr and status in ('offen', 'nicht_angetroffen');
  if p_nr is not null then
    insert into public.laufliste_einheiten (adresse_id, nr, status, status_von, status_am, geaendert_von)
    values (p_adresse, p_nr, 'erneut', auth.uid(), now(), auth.uid()) on conflict (adresse_id, nr) do nothing;
  end if;
  select zugewiesen_an into v_person from public.laufliste_adressen where id = p_adresse;
  if v_person is not null and v_person <> auth.uid() then
    perform private.notify(v_person, 'laufliste',
      case when p_id is null then 'Neuer Termin für dich' else 'Termin geändert' end || ': ' || to_char(p_tag + p_zeit, 'DD.MM.YYYY HH24:MI') || ' Uhr',
      private.ll_termin_text(p_adresse, p_nr), '/laufliste?adresse=' || p_adresse);
  end if;
  return v_id;
end;
$$;

create function public.laufliste_termin_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adresse uuid := (select adresse_id from public.laufliste_termine where id = p_id);
begin
  if v_adresse is null then raise exception 'Termin nicht gefunden.'; end if;
  perform private.ll_pruefen(v_adresse, null);
  if p_status not in ('erledigt', 'abgesagt') then raise exception 'Ungültiger Status.'; end if;
  update public.laufliste_termine set status = p_status where id = p_id and status = 'geplant';
end;
$$;

-- Fällige Erinnerungen (Zeitplaner alle 5 Minuten; bis zu 3 Minuten früher statt zu spät)
create function public.laufliste_termin_watch()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  v_n int := 0;
  v_lokal timestamp;
begin
  for t in
    select x.id, x.adresse_id, x.nr, x.beginn, x.notiz, coalesce(a.zugewiesen_an, x.erstellt_von) as person
      from public.laufliste_termine x join public.laufliste_adressen a on a.id = x.adresse_id
     where x.status = 'geplant' and x.erinnert_am is null and x.erinnern_am <= now() + interval '3 minutes' and x.beginn > now() - interval '15 minutes'
     for update of x skip locked
  loop
    update public.laufliste_termine set erinnert_am = now() where id = t.id;
    continue when t.person is null or not exists (select 1 from public.profiles where id = t.person and status = 'aktiv');
    v_lokal := t.beginn at time zone 'Europe/Berlin';
    perform private.notify(t.person, 'laufliste',
      '⏰ Termin ' || case v_lokal::date - private.today_berlin() when 0 then 'heute' when 1 then 'morgen' else 'am ' || to_char(v_lokal, 'DD.MM.') end || ' um ' || to_char(v_lokal, 'HH24:MI') || ' Uhr',
      concat_ws(' – ', private.ll_termin_text(t.adresse_id, t.nr), t.notiz), '/laufliste?adresse=' || t.adresse_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------- Angepasste Funktionen (Status je Einheit statt je Adresse)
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
  update public.laufliste_einheiten set vorname = null, nachname = null, geaendert_von = auth.uid(), geaendert_am = now()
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
    -- Nimmt jemand die Meldung zurück, ist die Einheit wieder offen; geplante Termine haben sich erledigt.
    update public.laufliste_einheiten set status = 'offen', status_von = v_actor, status_am = now() where adresse_id = p_id and nr = v_nr;
    update public.laufliste_termine set status = 'erledigt' where adresse_id = p_id and nr = v_nr and status = 'geplant';
    v_n := v_n + 1;
  end loop;
  perform private.check_target_achievements(v_user, v_datum);
  return v_n;
end;
$$;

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
end;
$$;

-- Wird der Verkauf storniert oder abgelehnt, steht diese Einheit wieder auf „Erneut angehen“
create or replace function private.ll_on_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  if tg_op = 'INSERT' then
    if new.corrects_record_id is not null then
      update public.laufliste_vertraege set record_id = new.id, verkauft_von = new.user_id, verkauft_am = new.occurred_on where record_id = new.corrects_record_id;
    end if;
    return new;
  end if;
  if new.status in ('storniert', 'abgelehnt') and old.status is distinct from new.status then
    update public.laufliste_vertraege set aktiv = false where record_id = new.id and aktiv returning adresse_id, nr into v;
    if v.adresse_id is not null then
      insert into public.laufliste_einheiten (adresse_id, nr, status, status_am) values (v.adresse_id, v.nr, 'erneut', now())
      on conflict (adresse_id, nr) do update set status = 'erneut', status_von = null, status_am = now();
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- Ziele: gemeldete Laufliste-Verträge zählen sofort (wie im Ranking)
create or replace function private.target_actual(p_target uuid, p_from date, p_to date)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(r.quantity), 0)
  from public.targets t
  join public.performance_records r
    on (r.status = 'bestaetigt' or (r.status = 'eingereicht' and r.external_ref like 'LL:%'))
   and r.occurred_on between p_from and p_to
   and (t.product_id is null or r.product_id = t.product_id)
   and (t.area_id is null or r.product_id in (select pr.id from public.products pr where pr.area_id = t.area_id))
  where t.id = p_target
    and case t.scope
          when 'mitarbeiter' then r.user_id = t.user_id
          when 'team' then r.team_id = t.team_id
          else true end;
$$;

-- Stand zum Tagesziel. Gibt es kein eigenes Tagesziel, wird es aus dem Wochen- oder Monatsziel berechnet:
-- offener Rest zu Beginn des Tages ÷ verbleibende Arbeitstage (Montag bis Samstag, heute eingeschlossen).
create function public.laufliste_tagesziel(p_user uuid default null)
returns table (heute int, ziel int, gesamt_ist int, gesamt_ziel int, zeitraum text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_heute date := private.today_berlin();
  v_area uuid := (select id from public.business_areas where key = 'glasfaser');
  t public.targets;
  w record;
  v_tage int;
begin
  if v_user is distinct from auth.uid() then perform private.require_permission('laufliste.manage'); end if;
  if not private.is_active_user(auth.uid()) then raise exception 'Keine Berechtigung' using errcode = '42501'; end if;
  select x.* into t from public.targets x left join public.products p on p.id = x.product_id
   where x.scope = 'mitarbeiter' and x.user_id = v_user and v_heute between x.starts_on and x.ends_on
     and coalesce(x.area_id, p.area_id, v_area) = v_area
   order by array_position(array['tag', 'woche', 'monat', 'zeitraum'], x.period::text), x.product_id is not null, x.created_at desc
   limit 1;
  if t.id is null then
    select coalesce(sum(r.quantity), 0)::int into heute from public.performance_records r join public.products p on p.id = r.product_id
     where r.user_id = v_user and r.occurred_on = v_heute and p.area_id = v_area
       and (r.status = 'bestaetigt' or (r.status = 'eingereicht' and r.external_ref like 'LL:%'));
    return next;
    return;
  end if;
  heute := private.target_actual(t.id, v_heute, v_heute);
  if t.period = 'tag' then
    ziel := t.target_value;
    return next;
    return;
  end if;
  select * into w from private.target_window(t.period, t.starts_on, t.ends_on, v_heute);
  select greatest(1, count(*)) into v_tage from generate_series(v_heute, w.window_end, interval '1 day') g where extract(isodow from g) < 7;
  gesamt_ist := private.target_actual(t.id, w.window_start, w.window_end);
  gesamt_ziel := t.target_value;
  zeitraum := t.period::text;
  ziel := ceil(greatest(0, t.target_value - (gesamt_ist - heute))::numeric / v_tage);
  return next;
end;
$$;

-- ---------------------------------------------------------------- Rechte
revoke execute on function
  public.laufliste_status(uuid, text, int[]), public.laufliste_notiz(uuid, int, text), public.laufliste_notiz_loeschen(uuid),
  public.laufliste_termin_speichern(uuid, uuid, int, date, time, int, text), public.laufliste_termin_status(uuid, text), public.laufliste_termin_watch(), public.laufliste_tagesziel(uuid),
  private.ll_pruefen(uuid, int), private.ll_termin_text(uuid, int)
  from public, anon;
grant execute on function
  public.laufliste_status(uuid, text, int[]), public.laufliste_notiz(uuid, int, text), public.laufliste_notiz_loeschen(uuid),
  public.laufliste_termin_speichern(uuid, uuid, int, date, time, int, text), public.laufliste_termin_status(uuid, text), public.laufliste_tagesziel(uuid)
  to authenticated, service_role;
revoke execute on function public.laufliste_termin_watch(), private.ll_pruefen(uuid, int), private.ll_termin_text(uuid, int) from authenticated;
grant execute on function public.laufliste_termin_watch() to service_role;
