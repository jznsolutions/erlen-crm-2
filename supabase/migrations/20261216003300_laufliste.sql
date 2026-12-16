-- Laufliste: Adressen je Gebiet auf der Karte, Status je Tür
create table public.laufliste_adressen (
  id uuid primary key default gen_random_uuid(),
  gebiet text not null,
  ha_id text not null,
  name text not null,
  lat double precision not null,
  lon double precision not null,
  daten jsonb not null default '{}',
  status text not null default 'offen' check (status in ('offen','kein_interesse','erneut','nicht_angetroffen','vertrag','kein_potenzial')),
  status_von uuid references public.profiles(id) on delete set null,
  status_am timestamptz,
  unique (gebiet, ha_id)
);
alter table public.laufliste_adressen enable row level security;
create policy laufliste_select on public.laufliste_adressen for select to authenticated
  using (private.is_active_user((select auth.uid())));
create policy laufliste_insert on public.laufliste_adressen for insert to authenticated
  with check (private.has_permission((select auth.uid()), 'settings.manage'));
create policy laufliste_update on public.laufliste_adressen for update to authenticated
  using (private.has_permission((select auth.uid()), 'settings.manage'))
  with check (private.has_permission((select auth.uid()), 'settings.manage'));
revoke all on public.laufliste_adressen from anon;
grant select, insert, update on public.laufliste_adressen to authenticated;
grant all on public.laufliste_adressen to service_role;

-- Team darf nur den Status ändern, nicht die Adressdaten
create function public.laufliste_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(private.is_active_user(auth.uid()), false) then raise exception 'Kein Zugriff'; end if;
  update public.laufliste_adressen set status = p_status, status_von = auth.uid(), status_am = now() where id = p_id;
end $$;
revoke execute on function public.laufliste_status(uuid, text) from public, anon;
grant execute on function public.laufliste_status(uuid, text) to authenticated;
