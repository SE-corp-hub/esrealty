-- The client connects their own booking app (2026-12-31), on top of 0030_bookings.sql.
--
-- A manager often does not have the sign-in of the client's Airbnb, Booking.com or Agoda account, and must never ask for
-- the password. Now the manager makes a private link for one unit and sends it. The client opens it on a phone, without
-- an account, allows it with a name, and pastes the calendar link of the app. The page is connect.html; it talks only to
-- the edge function bookings-sync (.../client), and that only to booking_client() below.
--
-- Rules kept by the database, whatever the page asks:
--   * the link opens one unit and the apps the manager chose, nothing else;
--   * nothing is read or saved before the client allowed it. The name, the time and the exact words are kept;
--   * after 7 days nothing can be connected with it any more, and the manager can cancel it sooner;
--   * it never shows a guest, an amount, or a calendar link that was saved before;
--   * the client can stop the connection with the same link, also after the 7 days. The managers are told.
--
-- Apply this file, then deploy bookings-sync. The app works before that: the button for clients is then left out.
-- Safe to run twice.

-- 1. The private links ----------------------------------------------------------------------------
create table if not exists public.booking_invites (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  unit_id text not null references public.pms_units (id) on delete cascade,
  apps text[] not null check (cardinality(apps) between 1 and 9 and apps <@ array['airbnb', 'booking', 'agoda', 'trip', 'klook', 'traveloka', 'vrbo', 'expedia', 'other']),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  made_by uuid,
  made_at timestamptz not null default now(),
  until timestamptz not null default now() + interval '7 days',
  opened_at timestamptz,
  allowed_at timestamptz,
  client_name text check (length(client_name) <= 120),
  allowed_words text,
  given text[] not null default '{}',       -- the apps where the client says they pasted our calendar
  tries integer not null default 0,
  stopped_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists booking_invites_unit_idx on public.booking_invites (unit_id);
create index if not exists booking_invites_book_idx on public.booking_invites (book_id);
-- Which permission a connected app came with. Stopping takes away these, never an app the manager connected.
alter table public.booking_links add column if not exists invite_id uuid references public.booking_invites (id) on delete set null;
create index if not exists booking_links_invite_idx on public.booking_links (invite_id) where invite_id is not null;

alter table public.booking_invites enable row level security;
revoke all on public.booking_invites from public, anon, authenticated;
grant all on public.booking_invites to service_role;
grant select (id, book_id, unit_id, apps, token, made_at, until, opened_at, allowed_at, client_name, allowed_words, stopped_at, cancelled_at) on public.booking_invites to authenticated;
grant select (invite_id) on public.booking_links to authenticated;
drop policy if exists "booking_invites manager read" on public.booking_invites;
create policy "booking_invites manager read" on public.booking_invites for select to authenticated using (public.pms_can_manage(book_id));

-- 2. For the manager ------------------------------------------------------------------------------
-- A new link takes the place of an older one for the same unit that nobody has allowed yet.
create or replace function public.booking_invite_make(p_unit text, p_apps text[]) returns jsonb
language plpgsql security definer set search_path = 'public' as $$
declare v_book uuid; i public.booking_invites; v_apps text[];
begin
  select book_id into v_book from public.pms_units where id = p_unit and not archived;
  if v_book is null or public.pms_can_manage(v_book) is not true then raise exception 'Choose a unit in your own rentals' using errcode = '42501'; end if;
  select array_agg(a order by n) into v_apps from (select a, min(n) as n from unnest(p_apps) with ordinality x(a, n) where a is not null group by a) y;
  if v_apps is null or not v_apps <@ array['airbnb', 'booking', 'agoda', 'trip', 'klook', 'traveloka', 'vrbo', 'expedia', 'other'] then raise exception 'Choose the apps your client uses' using errcode = '22023'; end if;
  update public.booking_invites set cancelled_at = now(), updated_at = now(), updated_by = auth.uid() where unit_id = p_unit and allowed_at is null and cancelled_at is null;
  insert into public.booking_invites (book_id, unit_id, apps, made_by, updated_by) values (v_book, p_unit, v_apps, auth.uid(), auth.uid()) returning * into i;
  insert into public.booking_units (unit_id, book_id) values (p_unit, v_book) on conflict (unit_id) do nothing;
  return jsonb_build_object('id', i.id, 'token', i.token, 'until', i.until);
end $$;

-- Cancelled, the link opens nothing. If the client already connected an app with it, it can only connect nothing more:
-- the client keeps the way to stop.
create or replace function public.booking_invite_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = 'public' as $$
declare i public.booking_invites;
begin
  select * into i from public.booking_invites where id = p_id for update;
  if i.id is null or public.pms_can_manage(i.book_id) is not true then raise exception 'You can only change links in your own rentals' using errcode = '42501'; end if;
  if exists (select 1 from public.booking_links where invite_id = i.id and removed_at is null) then
    update public.booking_invites set until = least(until, now()), updated_at = now(), updated_by = auth.uid() where id = i.id;
  else
    update public.booking_invites set cancelled_at = coalesce(cancelled_at, now()), updated_at = now(), updated_by = auth.uid() where id = i.id;
  end if;
end $$;

-- When a permission ended: stopped, cancelled, or the last app that came with it was taken away. Null while it lasts.
create or replace function public.booking_invite_ended(p_id uuid) returns timestamptz
language sql stable security definer set search_path = 'public' as $$
  select case when i.stopped_at is not null or i.cancelled_at is not null then coalesce(i.stopped_at, i.cancelled_at)
    when exists (select 1 from public.booking_links l where l.invite_id = i.id and l.removed_at is null) then null
    else greatest(i.until, (select max(l.removed_at) from public.booking_links l where l.invite_id = i.id)) end
  from public.booking_invites i where i.id = p_id $$;

-- 3. For the client's page ------------------------------------------------------------------------
-- What the page may know about one link.
create or replace function public.booking_client_view(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = 'public' as $$
declare i public.booking_invites; v_state text; v_who text; v_office text; v_apps jsonb; v_place text; v_names text;
begin
  select * into i from public.booking_invites where id = p_id;
  if i.id is null then return jsonb_build_object('state', 'none'); end if;
  v_state := case when i.cancelled_at is not null then 'cancelled' when i.stopped_at is not null then 'stopped'
    when i.allowed_at is null then case when i.until <= now() then 'old' else 'ask' end when i.until <= now() then 'over' else 'open' end;
  if i.book_id = public.pms_company_book() then
    v_office := 'SEA ESTATES';
    select nullif(btrim(full_name), '') into v_who from public.profiles where id = i.made_by and role::text = 'super-admin';
  else
    select nullif(btrim(full_name), ''), nullif(btrim(agency), '') into v_who, v_office from public.profiles where id = i.book_id;
  end if;
  if v_who is null then v_who := coalesce(v_office, 'your property manager'); v_office := null; end if;
  if v_office = v_who then v_office := null; end if;
  -- A link that opens nothing says only whom to ask.
  if v_state in ('cancelled', 'old') then return jsonb_build_object('state', v_state, 'manager', v_who); end if;
  v_place := coalesce(public.booking_place(i.unit_id), 'your unit');
  if v_state = 'stopped' then return jsonb_build_object('state', v_state, 'manager', v_who, 'office', v_office, 'unit', v_place, 'stopped', i.stopped_at); end if;
  select regexp_replace(string_agg(case a when 'other' then 'another calendar' else public.booking_app(a) end, ', ' order by n), ', ([^,]+)$', ' and \1') into v_names from unnest(i.apps) with ordinality x(a, n);
  select coalesce(jsonb_agg(jsonb_build_object('source', x.a, 'state', case when l.id is null or l.state = 'waiting' then 'todo' when l.state = 'failing' then 'bad' else 'ok' end)
      || case when v_state = 'open' and l.invite_id = i.id then jsonb_build_object('ours', l.out_token, 'given', x.a = any (i.given) or l.out_read_at is not null)
         else jsonb_build_object('given', l.id is not null) end order by x.n), '[]'::jsonb) into v_apps
    from unnest(i.apps) with ordinality x(a, n) left join public.booking_links l on l.unit_id = i.unit_id and l.source = x.a and l.removed_at is null
    where v_state <> 'over' or l.invite_id = i.id;
  return jsonb_build_object('state', v_state, 'manager', v_who, 'office', v_office, 'unit', v_place, 'until', i.until, 'apps', v_apps, 'allowed', i.allowed_at,
    'words', coalesce(i.allowed_words, 'I allow ' || v_who || coalesce(' (' || v_office || ')', '') || ' to read which nights are taken in ' || v_names || ' for ' || v_place
      || ', and to give our shared calendar of taken nights to the same apps, until I stop it.'));
end $$;

-- Everything the page can do. Only bookings-sync may call it, with the private link's code.
create or replace function public.booking_client(p_token text, p_do text, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = 'public' as $$
declare i public.booking_invites; l public.booking_links; v jsonb; v_app text := p ->> 'source'; v_url text := nullif(btrim(p ->> 'url'), ''); v_name text := left(btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g')), 120); v_no text; v_names text;
begin
  select * into i from public.booking_invites where token = p_token for update;
  if i.id is null then return jsonb_build_object('state', 'none'); end if;
  if i.opened_at is null and i.cancelled_at is null and i.until > now() then update public.booking_invites set opened_at = now() where id = i.id; end if;
  v := public.booking_client_view(i.id);
  if p_do = 'open' then return v; end if;

  if p_do = 'allow' then
    if v ->> 'state' <> 'ask' then return v; end if;
    if length(v_name) < 2 then raise exception 'Write your name' using errcode = '22023'; end if;
    update public.booking_invites set allowed_at = now(), client_name = v_name, allowed_words = v ->> 'words', updated_at = now() where id = i.id;
    return public.booking_client_view(i.id);
  end if;

  if p_do = 'stop' then
    if v ->> 'state' not in ('open', 'over') then return v; end if;
    select string_agg(public.booking_app(source), ', ' order by created_at) into v_names from public.booking_links where invite_id = i.id and removed_at is null;
    delete from public.pms_stays s using public.booking_links k where k.invite_id = i.id and k.removed_at is null and s.link_id = k.id and s.kind = 'block' and not s.kind_set;
    update public.booking_links set removed_at = now(), url = null, updated_at = now(), updated_by = null where invite_id = i.id and removed_at is null;
    update public.booking_invites set stopped_at = now(), updated_at = now() where id = i.id;
    perform public.bookings_notify(i.book_id, coalesce(i.client_name, 'Your client') || ' stopped the connection', (v ->> 'unit') || coalesce(': new bookings on ' || v_names || ' no longer reach the calendar. Call them before you sell a night.', ': nothing was connected yet.'));
    return public.booking_client_view(i.id);
  end if;

  -- From here on something is connected: only while the link works, after the permission, and for the chosen apps.
  if v ->> 'state' <> 'open' then return v; end if;
  if v_app is null or not v_app = any (i.apps) then raise exception 'This page is not for that app' using errcode = '22023'; end if;
  if p_do = 'given' then
    update public.booking_invites set given = array_append(array_remove(given, v_app), v_app), updated_at = now() where id = i.id;
    return public.booking_client_view(i.id);
  end if;
  if p_do not in ('check', 'save') or p_do is null then raise exception 'Unknown step' using errcode = '22023'; end if;

  if v_url is null then raise exception 'Paste the link first' using errcode = '22023'; end if;
  if p_do = 'check' then
    if i.tries >= 60 then raise exception 'That was tried too often. Ask % for a new link.', v ->> 'manager' using errcode = '22023'; end if;
    update public.booking_invites set tries = tries + 1 where id = i.id;
  end if;
  v_no := public.booking_url_problem(v_app, v_url);
  if v_no is null and exists (select 1 from public.booking_links o where o.url = v_url and o.removed_at is null and o.book_id = i.book_id and not (o.unit_id = i.unit_id and o.source = v_app)) then
    v_no := 'This link is already used for another unit. Each unit has its own link in the app'; end if;
  if v_no is not null then return jsonb_build_object('no', v_no); end if;
  if p_do = 'check' then return v; end if;

  select * into l from public.booking_links where unit_id = i.unit_id and source = v_app and removed_at is null for update;
  if l.id is null then
    insert into public.booking_links (book_id, unit_id, source) values (i.book_id, i.unit_id, v_app) returning * into l;
    update public.booking_invites set given = array_remove(given, v_app) where id = i.id;   -- a new row has a new calendar of ours
  end if;
  update public.booking_links set state = 'new', last_read_at = null, last_ok_at = null, fail_count = 0, last_error = null, alerted_at = null where id = l.id and url is distinct from v_url;
  update public.booking_links set url = v_url, invite_id = i.id, updated_at = now(), updated_by = null where id = l.id;
  if l.url is distinct from v_url then
    perform public.bookings_notify(i.book_id, i.client_name || ' connected ' || public.booking_app(v_app), (v ->> 'unit') || ': its bookings now come in by themselves. Open Bookings, Apps.');
  end if;
  return public.booking_client_view(i.id) || jsonb_build_object('link', l.id);
end $$;

do $$
declare f text;
begin
  foreach f in array array['booking_invite_ended(uuid)', 'booking_client_view(uuid)', 'booking_client(text, text, jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['booking_invite_make(text, text[])', 'booking_invite_cancel(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

-- 4. Moving a broker's book takes the private links along (extends 0030) ---------------------------
create or replace function public.pms_transfer_book(p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare t text; n bigint; counts jsonb := '{}'::jsonb;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'Choose two different books' using errcode = '22023'; end if;
  if p_to <> public.pms_company_book() and not exists (
    select 1 from public.profiles where id = p_to and role::text = 'broker' and registration_status = 'approved') then
    raise exception 'The new book must be the company or an approved broker' using errcode = '22023';
  end if;
  perform set_config('pms.transfer', 'on', true);
  foreach t in array array['pms_owners','pms_tenants','pms_properties','pms_units','pms_leases','pms_payments','pms_maintenance','pms_expenses','pms_documents','booking_units','booking_links','booking_invites','pms_stays'] loop
    execute format('update public.%I set book_id = $1, updated_by = auth.uid() where book_id = $2', t) using p_to, p_from;
    get diagnostics n = row_count;
    counts := counts || jsonb_build_object(t, n);
  end loop;
  perform set_config('pms.transfer', '', true);
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'pms_transfer_book', 'pms_book', p_from::text, jsonb_build_object('to', p_to, 'moved', counts));
  return counts;
end $function$;
revoke all on function public.pms_transfer_book(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pms_transfer_book(uuid, uuid) to authenticated, service_role;

-- 5. Clean-up of old personal data (extends 0030; off until RETENTION_CLEANUP = on) ----------------
create or replace function public.retention_sweep(p_dry_run boolean default true)
returns table(what text, rows_found bigint, deleted boolean)
language plpgsql security definer set search_path to 'public' as $function$
declare n bigint;
begin
  select count(*) into n from public.notifications where read_at is not null and created_at < now() - interval '180 days';
  what := 'read notifications older than 180 days'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then delete from public.notifications where read_at is not null and created_at < now() - interval '180 days'; deleted := true; end if;
  return next;
  select count(*) into n from public.password_resets where status <> 'pending' and coalesce(resolved_at, created_at) < now() - interval '30 days';
  what := 'resolved password reset requests older than 30 days'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then delete from public.password_resets where status <> 'pending' and coalesce(resolved_at, created_at) < now() - interval '30 days'; deleted := true; end if;
  return next;
  select (select count(*) from public.listing_inquiries where status = 'spam' and created_at < now() - interval '90 days')
       + (select count(*) from public.storefront_inquiries where status = 'spam' and created_at < now() - interval '90 days') into n;
  what := 'inquiries marked spam more than 90 days ago'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then
    delete from public.listing_inquiries where status = 'spam' and created_at < now() - interval '90 days';
    delete from public.storefront_inquiries where status = 'spam' and created_at < now() - interval '90 days';
    deleted := true;
  end if;
  return next;
  select count(*) into n from public.agent_steps where created_at < now() - interval '180 days';
  what := 'Autopilot steps older than 180 days'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then delete from public.agent_steps where created_at < now() - interval '180 days'; deleted := true; end if;
  return next;
  -- Location report orders that were never paid.
  select count(*) into n from public.report_orders where status in ('awaiting_payment', 'expired') and created_at < now() - interval '7 days';
  what := 'unpaid location report orders older than 7 days'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then delete from public.report_orders where status in ('awaiting_payment', 'expired') and created_at < now() - interval '7 days'; deleted := true; end if;
  return next;
  -- Paid orders keep the report; the person's details go after 24 months.
  select count(*) into n from public.report_orders
    where status in ('paid', 'preparing', 'ready', 'refunded') and created_at < now() - interval '24 months'
      and (contact_name is not null or contact_email is not null or contact_phone is not null);
  what := 'contact details on location report orders older than 24 months'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then
    -- The history keeps what happened and when, not the customer's own words, which may hold a name or a number.
    update public.report_events e set detail = '{}'::jsonb from public.report_orders o
      where e.order_id = o.id and e.detail ? 'text' and o.created_at < now() - interval '24 months';
    update public.report_orders set contact_name = null, contact_email = null, contact_phone = null, question = null, facts = '{}'::jsonb
      where status in ('paid', 'preparing', 'ready', 'refunded') and created_at < now() - interval '24 months'
        and (contact_name is not null or contact_email is not null or contact_phone is not null);
    deleted := true;
  end if;
  return next;
  -- Guest bookings keep nights and money; who the guest was goes a year after they left.
  select count(*) into n from public.pms_stays where check_out < current_date - 365 and (guest_name is not null or guest_phone is not null or notes is not null or ext_note is not null);
  what := 'guest names and numbers on bookings older than 12 months'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then
    update public.pms_stays set guest_name = null, guest_phone = null, notes = null, ext_note = null
      where check_out < current_date - 365 and (guest_name is not null or guest_phone is not null or notes is not null or ext_note is not null);
    deleted := true;
  end if;
  return next;
  -- Private links for clients: one nobody allowed goes a month after it stopped working. A permission that ended keeps
  -- its days for a year, then the client's name goes too.
  select count(*) into n from public.booking_invites i where (i.allowed_at is null and i.until < now() - interval '30 days')
    or (i.client_name is not null and public.booking_invite_ended(i.id) < now() - interval '365 days');
  what := 'old private links for clients, and names on permissions that ended a year ago'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then
    delete from public.booking_invites where allowed_at is null and until < now() - interval '30 days';
    update public.booking_invites set client_name = null where client_name is not null and public.booking_invite_ended(id) < now() - interval '365 days';
    deleted := true;
  end if;
  return next;
end;
$function$;
revoke all on function public.retention_sweep(boolean) from public, anon, authenticated;
grant execute on function public.retention_sweep(boolean) to service_role;

-- The check the workflow prints.
select (select count(*) from pg_tables where schemaname = 'public' and tablename = 'booking_invites') as tables_of_1,
  exists (select 1 from information_schema.columns where table_name = 'booking_links' and column_name = 'invite_id') as knows_the_permission,
  not has_function_privilege('anon', 'public.booking_client(text, text, jsonb)', 'execute') as closed_to_visitors;
