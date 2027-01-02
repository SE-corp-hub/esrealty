-- Bookings by the night (Airbnb, Booking.com, Agoda and the other booking apps), 2026-12-31.
--
-- Rentals only knew leases. This adds, for the units a manager rents out by the night:
--   booking_units   how a unit is rented by the night: usual price, cleaning cost, manager's fee, times
--   booking_links   one booking app connected to one unit: the app's calendar link (iCal) and the secret
--                   address of the calendar we give back, so a night sold on one app closes on the others
--   pms_stays       one booking, or nights the staff closed, with its money and cleaning
--   booking_timer   the key and address the database's own timer uses (nobody can read it)
--
-- Rules kept by the database, whatever the app or a calendar says:
--   * two bookings never hold the same night of the same unit. When two apps sold it anyway, the second
--     is saved with clash = true and the managers are told, because hiding it would be worse;
--   * a lease and a booking typed by the staff never share a night;
--   * a calendar that fails to load, or comes back empty, never frees a night;
--   * people write only through the functions below. The app's calendar link can never be read back;
--   * owners get nights and money (pms_owner_stays), never a guest's name or number.
--
-- The reader is the edge function bookings-sync. Apply this file first, then deploy the function.
-- The app works before this file is applied: the Bookings page then says that it is not switched on yet.
-- Safe to run twice.

create extension if not exists btree_gist with schema extensions;

-- 1. Tables ---------------------------------------------------------------------------------------
create table if not exists public.booking_units (
  unit_id text primary key references public.pms_units (id) on delete cascade,
  book_id uuid not null,
  active boolean not null default true,
  price numeric check (price between 0 and 10000000),
  price_weekend numeric check (price_weekend between 0 and 10000000),
  clean_cost numeric check (clean_cost between 0 and 10000000),
  fee_pct numeric check (fee_pct between 0 and 100),
  arrive time not null default '14:00',
  leave time not null default '12:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists booking_units_book_idx on public.booking_units (book_id);

create table if not exists public.booking_links (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  unit_id text not null references public.pms_units (id) on delete cascade,
  source text not null check (source in ('airbnb', 'booking', 'agoda', 'trip', 'klook', 'traveloka', 'vrbo', 'expedia', 'other')),
  url text check (length(url) <= 2000),
  out_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  cut_pct numeric check (cut_pct between 0 and 100),
  state text not null default 'waiting' check (state in ('waiting', 'new', 'ok', 'failing', 'empty')),
  last_read_at timestamptz,
  last_ok_at timestamptz,
  fail_count integer not null default 0,
  last_error text,
  alerted_at timestamptz,
  out_read_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create unique index if not exists booking_links_one_per_app on public.booking_links (unit_id, source) where removed_at is null;
create index if not exists booking_links_book_idx on public.booking_links (book_id);

create table if not exists public.pms_stays (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  unit_id text not null references public.pms_units (id),
  source text not null check (source in ('direct', 'airbnb', 'booking', 'agoda', 'trip', 'klook', 'traveloka', 'vrbo', 'expedia', 'other')),
  -- guest = somebody sleeps there; hold = the staff closed the nights; block = closed inside one app only
  kind text not null default 'guest' check (kind in ('guest', 'hold', 'block')),
  kind_set boolean not null default false,          -- the staff said what it is; the reader keeps it
  -- ignored = left out by the staff ("same booking as the other one"); the reader never brings it back
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'ignored')),
  check_in date not null,
  check_out date not null,
  guest_name text, guest_phone text, guests integer check (guests between 0 and 100), notes text,
  gross numeric check (gross between 0 and 10000000),
  app_fee numeric check (app_fee between 0 and 10000000),
  app_vat numeric check (app_vat between 0 and 10000000),
  withheld numeric check (withheld between 0 and 10000000),
  clean_cost numeric check (clean_cost between 0 and 10000000),
  manager_fee numeric check (manager_fee between 0 and 10000000),
  payout_on date, owner_paid_on date, owner_paid_ref text,
  cleaned_at timestamptz, cleaned_by text, clean_list jsonb not null default '[]'::jsonb, clean_note text,
  link_id uuid references public.booking_links (id) on delete set null,
  ext_uid text, ext_ref text, ext_note text,
  clash boolean not null default false,
  by_app boolean not null default false,            -- cancelled because the app dropped it
  missed_at timestamptz,                            -- first good read without it
  nights_at timestamptz not null default now(),     -- when these dates were set
  old_nights datemultirange, old_at timestamptz,    -- the dates before the last change
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (check_out > check_in),
  check (kind = 'block' or check_out - check_in <= 366)
);
create index if not exists pms_stays_book_idx on public.pms_stays (book_id, check_out);
create index if not exists pms_stays_unit_idx on public.pms_stays (unit_id, check_in);
create index if not exists pms_stays_link_idx on public.pms_stays (link_id);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pms_stays_one_booking_a_night') then
    perform set_config('search_path', 'public, extensions', true);
    alter table public.pms_stays add constraint pms_stays_one_booking_a_night
      exclude using gist (unit_id with =, daterange(check_in, check_out, '[)') with &&)
      where (status = 'booked' and not clash and kind in ('guest', 'hold'));
  end if;
end $$;

create table if not exists public.booking_timer (
  one boolean primary key default true check (one),
  key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  url text not null
);
insert into public.booking_timer (url) values ('https://hdkmvwxgjgzbuycjrbyq.supabase.co/functions/v1/bookings-sync/sync') on conflict do nothing;

-- 2. Who may read ---------------------------------------------------------------------------------
alter table public.booking_units enable row level security;
alter table public.booking_links enable row level security;
alter table public.pms_stays enable row level security;
alter table public.booking_timer enable row level security;
revoke all on public.booking_units, public.booking_links, public.pms_stays, public.booking_timer from public, anon, authenticated;
grant all on public.booking_units, public.booking_links, public.pms_stays, public.booking_timer to service_role;
grant select on public.booking_units, public.pms_stays to authenticated;
-- Everything but the app's own calendar link: it shows every booking to whoever holds it.
grant select (id, book_id, unit_id, source, out_token, cut_pct, state, last_read_at, last_ok_at, fail_count, last_error, out_read_at, removed_at, created_at, updated_at) on public.booking_links to authenticated;

drop policy if exists "booking_units manager read" on public.booking_units;
create policy "booking_units manager read" on public.booking_units for select to authenticated using (public.pms_can_manage(book_id) or public.is_super_admin());
drop policy if exists "booking_links manager read" on public.booking_links;
create policy "booking_links manager read" on public.booking_links for select to authenticated using (public.pms_can_manage(book_id));
drop policy if exists "pms_stays manager read" on public.pms_stays;
create policy "pms_stays manager read" on public.pms_stays for select to authenticated using (public.pms_can_manage(book_id) or public.is_super_admin());

-- 3. Small helpers --------------------------------------------------------------------------------
create or replace function public.bookings_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Manila')::date $$;

create or replace function public.booking_day(p text) returns date
language plpgsql immutable set search_path = '' as $$
begin return substring(p from '^\d{4}-\d{2}-\d{2}')::date; exception when others then return null; end $$;

create or replace function public.booking_app(p text) returns text
language sql immutable set search_path = '' as $$
  select case p when 'airbnb' then 'Airbnb' when 'booking' then 'Booking.com' when 'agoda' then 'Agoda' when 'trip' then 'Trip.com' when 'klook' then 'Klook'
    when 'traveloka' then 'Traveloka' when 'vrbo' then 'Vrbo' when 'expedia' then 'Expedia' when 'direct' then 'a direct booking' else 'another app' end $$;

create or replace function public.booking_dates(p_in date, p_out date) returns text
language sql stable set search_path = '' as $$
  select to_char(p_in, 'FMMon FMDD') || ' to ' || to_char(p_out, 'FMMon FMDD') || ' (' || (p_out - p_in) || case when p_out - p_in = 1 then ' night)' else ' nights)' end $$;

create or replace function public.booking_place(p_unit text) returns text
language sql stable security definer set search_path = 'public' as $$
  select concat_ws(', ', nullif(p.data ->> 'title', ''), 'Unit ' || nullif(u.data ->> 'unit_number', ''))
  from public.pms_units u left join public.pms_properties p on p.id = u.property_id where u.id = p_unit $$;

-- The managers of a book hear it, and the notice opens Bookings.
create or replace function public.bookings_notify(p_book uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = 'public' as $$
declare r record;
begin
  for r in select id from public.profiles where registration_status = 'approved'
      and ((p_book = public.pms_company_book() and role::text = 'super-admin') or (id = p_book and role::text = 'broker'))
  loop
    begin perform public.notify_user(r.id, 'info', p_title, p_body, 'bookings'); exception when others then null; end;
  end loop;
end $$;

-- The nights a tenant holds, from the leases of the unit (the end day belongs to the tenant).
create or replace function public.booking_lease_nights(p_unit text)
returns table (lease_id text, nights daterange, since timestamptz)
language sql stable security definer set search_path = 'public' as $$
  select x.id, daterange(x.a, x.b, '[]'), x.created_at
  from (select l.id, l.created_at, public.booking_day(l.data ->> 'start') as a,
          case when l.data ->> 'status' = 'terminated' then least(public.booking_day(l.data ->> 'end'), public.booking_day(l.data ->> 'terminated_on')) else public.booking_day(l.data ->> 'end') end as b,
          l.data ->> 'status' as st
        from public.pms_leases l where l.unit_id = p_unit and not l.archived) x
  where x.a is not null and (x.b is null or x.b >= x.a) and not (x.st = 'terminated' and x.b is null) $$;

create or replace function public.booking_is_taken(p_unit text, p_in date, p_out date, p_not uuid, p_any boolean) returns boolean
language sql stable security definer set search_path = 'public' as $$
  select exists (select 1 from public.pms_stays s where s.unit_id = p_unit and s.status = 'booked' and s.kind in ('guest', 'hold') and (p_any or not s.clash)
      and (p_not is null or s.id <> p_not) and s.check_in < p_out and s.check_out > p_in)
    or exists (select 1 from public.booking_lease_nights(p_unit) n where n.nights && daterange(p_in, p_out, '[)')) $$;

-- What is in the way, in words.
create or replace function public.booking_taken_by(p_unit text, p_in date, p_out date, p_not uuid) returns text
language sql stable security definer set search_path = 'public' as $$
  select coalesce(
    (select case when s.kind = 'hold' then 'nights your office closed' else public.booking_app(s.source) end || ', ' || public.booking_dates(s.check_in, s.check_out)
      from public.pms_stays s where s.unit_id = p_unit and s.status = 'booked' and s.kind in ('guest', 'hold') and (p_not is null or s.id <> p_not)
        and s.check_in < p_out and s.check_out > p_in order by s.check_in limit 1),
    (select 'a tenant''s lease' || case when upper_inf(n.nights) then '' else ' until ' || to_char(upper(n.nights) - 1, 'FMMon FMDD, YYYY') end
      from public.booking_lease_nights(p_unit) n where n.nights && daterange(p_in, p_out, '[)') limit 1)) $$;

-- After nights were freed: a booking that had to share them may now hold them alone.
create or replace function public.bookings_reclash(p_unit text) returns void
language plpgsql security definer set search_path = 'public' as $$
declare s record;
begin
  for s in select id, check_in, check_out from public.pms_stays where unit_id = p_unit and status = 'booked' and clash and kind in ('guest', 'hold') order by created_at loop
    if not public.booking_is_taken(p_unit, s.check_in, s.check_out, s.id, false) then
      begin update public.pms_stays set clash = false, updated_at = now() where id = s.id; exception when exclusion_violation then null; end;
    end if;
  end loop;
end $$;

create or replace function public.booking_lock(p_unit text) returns void
language sql set search_path = '' as $$ select pg_advisory_xact_lock(hashtextextended('pms_stays:' || p_unit, 0)) $$;

-- 4. What the staff do ----------------------------------------------------------------------------
create or replace function public.booking_unit_save(p_unit text, p jsonb) returns public.booking_units
language plpgsql security definer set search_path = 'public' as $$
declare v_book uuid; r public.booking_units;
begin
  select book_id into v_book from public.pms_units where id = p_unit and not archived;
  if v_book is null or public.pms_can_manage(v_book) is not true then raise exception 'You can only change units in your own rentals' using errcode = '42501'; end if;
  insert into public.booking_units (unit_id, book_id) values (p_unit, v_book) on conflict (unit_id) do nothing;
  update public.booking_units b set
    active = case when p ? 'active' then coalesce((p ->> 'active')::boolean, true) else b.active end,
    price = case when p ? 'price' then nullif(p ->> 'price', '')::numeric else b.price end,
    price_weekend = case when p ? 'price_weekend' then nullif(p ->> 'price_weekend', '')::numeric else b.price_weekend end,
    clean_cost = case when p ? 'clean_cost' then nullif(p ->> 'clean_cost', '')::numeric else b.clean_cost end,
    fee_pct = case when p ? 'fee_pct' then nullif(p ->> 'fee_pct', '')::numeric else b.fee_pct end,
    arrive = case when p ? 'arrive' then coalesce(nullif(p ->> 'arrive', '')::time, b.arrive) else b.arrive end,
    leave = case when p ? 'leave' then coalesce(nullif(p ->> 'leave', '')::time, b.leave) else b.leave end,
    updated_at = now(), updated_by = auth.uid()
  where unit_id = p_unit returning * into r;
  return r;
end $$;

-- Adds a booking or changes one. Only the fields sent are changed.
create or replace function public.stay_save(p_id uuid, p jsonb) returns public.pms_stays
language plpgsql security definer set search_path = 'public' as $$
declare s public.pms_stays; v_book uuid; v_in date; v_out date; v_kind text; v_source text; v_fixed boolean := false; v_moved boolean;
begin
  if p_id is null then raise exception 'The booking has no number' using errcode = '22023'; end if;
  select * into s from public.pms_stays where id = p_id;
  if s.id is null then
    select book_id into v_book from public.pms_units where id = p ->> 'unit_id' and not archived;
    if v_book is null or public.pms_can_manage(v_book) is not true then raise exception 'Choose a unit in your own rentals' using errcode = '42501'; end if;
    s.unit_id := p ->> 'unit_id'; s.book_id := v_book; s.source := 'direct'; s.kind := 'guest'; s.status := 'booked';
  else
    if public.pms_can_manage(s.book_id) is not true then raise exception 'You can only change bookings in your own rentals' using errcode = '42501'; end if;
    if s.status <> 'booked' then raise exception 'This booking was cancelled. Put it back first.' using errcode = '22023'; end if;
    v_fixed := s.ext_uid is not null and exists (select 1 from public.booking_links l where l.id = s.link_id and l.removed_at is null);
  end if;
  perform public.booking_lock(s.unit_id);
  v_in := case when p ? 'check_in' then public.booking_day(p ->> 'check_in') else s.check_in end;
  v_out := case when p ? 'check_out' then public.booking_day(p ->> 'check_out') else s.check_out end;
  v_kind := case when p ? 'kind' then p ->> 'kind' else s.kind end;
  v_source := case when p ? 'source' and not v_fixed then p ->> 'source' else s.source end;
  if v_in is null or v_out is null then raise exception 'Choose the day they arrive and the day they leave' using errcode = '22023'; end if;
  if v_out <= v_in then raise exception 'The day they leave must be after the day they arrive' using errcode = '22023'; end if;
  if v_kind <> 'block' and v_out - v_in > 366 then raise exception 'That is more than a year. For a long stay, use a lease.' using errcode = '22023'; end if;
  if v_kind not in ('guest', 'hold', 'block') or (v_kind = 'hold' and v_fixed) or (v_kind = 'block' and not v_fixed) then raise exception 'Choose guest or closed nights' using errcode = '22023'; end if;
  if v_fixed and (v_in <> s.check_in or v_out <> s.check_out) then raise exception 'The dates of this booking change in % only. They follow here by themselves.', public.booking_app(s.source) using errcode = '22023'; end if;
  v_moved := s.id is null or v_in <> s.check_in or v_out <> s.check_out;
  -- Nights typed by hand must be free. A booking that an app already took keeps its nights and is marked instead.
  if not v_fixed and (v_moved or v_kind <> s.kind) and v_kind <> 'block' and public.booking_is_taken(s.unit_id, v_in, v_out, p_id, true) then
    raise exception 'Those nights are taken: %.', public.booking_taken_by(s.unit_id, v_in, v_out, p_id) using errcode = '22023';
  end if;
  if s.id is null then
    insert into public.pms_stays (id, book_id, unit_id, source, kind, check_in, check_out, clean_cost, updated_by)
    values (p_id, s.book_id, s.unit_id, coalesce(v_source, 'direct'), v_kind, v_in, v_out,
      case when v_kind = 'guest' then (select clean_cost from public.booking_units where unit_id = s.unit_id) end, auth.uid());
    insert into public.booking_units (unit_id, book_id) values (s.unit_id, s.book_id) on conflict (unit_id) do nothing;
  elsif v_moved then
    update public.pms_stays set old_nights = datemultirange(daterange(check_in, check_out)), old_at = now(), nights_at = now() where id = p_id;
  end if;
  update public.pms_stays t set
    source = coalesce(v_source, 'direct'), kind = v_kind, kind_set = t.kind_set or (v_fixed and v_kind <> t.kind), check_in = v_in, check_out = v_out,
    clash = case when v_fixed and v_kind = 'guest' and t.kind = 'block' then public.booking_is_taken(t.unit_id, v_in, v_out, t.id, false) when not v_fixed then false else t.clash end,
    guest_name = case when p ? 'guest_name' then nullif(left(btrim(p ->> 'guest_name'), 120), '') else t.guest_name end,
    guest_phone = case when p ? 'guest_phone' then nullif(left(btrim(p ->> 'guest_phone'), 60), '') else t.guest_phone end,
    guests = case when p ? 'guests' then nullif(p ->> 'guests', '')::integer else t.guests end,
    notes = case when p ? 'notes' then nullif(left(btrim(p ->> 'notes'), 2000), '') else t.notes end,
    gross = case when p ? 'gross' then nullif(p ->> 'gross', '')::numeric else t.gross end,
    app_fee = case when p ? 'app_fee' then nullif(p ->> 'app_fee', '')::numeric else t.app_fee end,
    app_vat = case when p ? 'app_vat' then nullif(p ->> 'app_vat', '')::numeric else t.app_vat end,
    withheld = case when p ? 'withheld' then nullif(p ->> 'withheld', '')::numeric else t.withheld end,
    clean_cost = case when p ? 'clean_cost' then nullif(p ->> 'clean_cost', '')::numeric else t.clean_cost end,
    manager_fee = case when p ? 'manager_fee' then nullif(p ->> 'manager_fee', '')::numeric else t.manager_fee end,
    updated_at = now(), updated_by = auth.uid()
  where id = p_id returning * into s;
  perform public.bookings_reclash(s.unit_id);
  select * into s from public.pms_stays where id = p_id;
  return s;
exception when exclusion_violation then
  raise exception 'Those nights were just taken. Look at the calendar again.' using errcode = '22023';
end $$;

-- Cancels a booking typed by hand, or leaves out one that came from an app (the same booking seen twice, for example).
create or replace function public.stay_cancel(p_id uuid) returns public.pms_stays
language plpgsql security definer set search_path = 'public' as $$
declare s public.pms_stays;
begin
  select * into s from public.pms_stays where id = p_id;
  if s.id is null or public.pms_can_manage(s.book_id) is not true then raise exception 'You can only change bookings in your own rentals' using errcode = '42501'; end if;
  perform public.booking_lock(s.unit_id);
  update public.pms_stays set status = case when ext_uid is not null then 'ignored' else 'cancelled' end, clash = false, by_app = false, ended_at = now(), updated_at = now(), updated_by = auth.uid()
    where id = p_id and status = 'booked' returning * into s;
  if s.id is null then select * into s from public.pms_stays where id = p_id; return s; end if;
  perform public.bookings_reclash(s.unit_id);
  return s;
end $$;

create or replace function public.stay_restore(p_id uuid) returns public.pms_stays
language plpgsql security definer set search_path = 'public' as $$
declare s public.pms_stays; v_taken boolean;
begin
  select * into s from public.pms_stays where id = p_id;
  if s.id is null or public.pms_can_manage(s.book_id) is not true then raise exception 'You can only change bookings in your own rentals' using errcode = '42501'; end if;
  if s.status = 'booked' then return s; end if;
  if s.by_app then raise exception '% cancelled this booking. If the guest still comes, add it as a new booking.', public.booking_app(s.source) using errcode = '22023'; end if;
  perform public.booking_lock(s.unit_id);
  v_taken := s.kind <> 'block' and public.booking_is_taken(s.unit_id, s.check_in, s.check_out, s.id, false);
  if v_taken and s.ext_uid is null then raise exception 'Those nights are taken now: %.', public.booking_taken_by(s.unit_id, s.check_in, s.check_out, s.id) using errcode = '22023'; end if;
  update public.pms_stays set status = 'booked', clash = v_taken, ended_at = null, missed_at = null, nights_at = now(), updated_at = now(), updated_by = auth.uid() where id = p_id returning * into s;
  return s;
end $$;

create or replace function public.stay_clean(p_id uuid, p_done boolean, p_list jsonb, p_note text) returns public.pms_stays
language plpgsql security definer set search_path = 'public' as $$
declare s public.pms_stays;
begin
  select * into s from public.pms_stays where id = p_id;
  if s.id is null or public.pms_can_manage(s.book_id) is not true then raise exception 'You can only change bookings in your own rentals' using errcode = '42501'; end if;
  if p_list is not null and (jsonb_typeof(p_list) <> 'array' or length(p_list::text) > 2000) then raise exception 'The checklist could not be read' using errcode = '22023'; end if;
  update public.pms_stays set
    cleaned_at = case when p_done then coalesce(cleaned_at, now()) else null end,
    cleaned_by = case when p_done then coalesce(cleaned_by, (select left(full_name, 120) from public.profiles where id = auth.uid())) else null end,
    clean_list = coalesce(p_list, clean_list), clean_note = case when p_note is null then clean_note else nullif(left(btrim(p_note), 1000), '') end,
    updated_at = now(), updated_by = auth.uid()
  where id = p_id returning * into s;
  return s;
end $$;

-- Marks bookings as paid by the app (received) or as sent to the owner. No date takes the mark off again.
create or replace function public.stay_money(p_ids uuid[], p_step text, p_on date, p_ref text) returns integer
language plpgsql security definer set search_path = 'public' as $$
declare n integer; r record;
begin
  if p_step not in ('received', 'owner') then raise exception 'Choose received or sent to the owner' using errcode = '22023'; end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 200 then raise exception 'Choose the bookings first' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_ids) i left join public.pms_stays s on s.id = i where s.id is null or public.pms_can_manage(s.book_id) is not true) then
    raise exception 'You can only change bookings in your own rentals' using errcode = '42501';
  end if;
  if p_on is not null and p_on > public.bookings_today() + 1 then raise exception 'That day has not come yet' using errcode = '22023'; end if;
  if p_on is not null and exists (select 1 from public.pms_stays where id = any (p_ids) and gross is null) then raise exception 'Fill in what the guest paid first' using errcode = '22023'; end if;
  if p_step = 'received' then
    update public.pms_stays set payout_on = p_on, updated_at = now(), updated_by = auth.uid() where id = any (p_ids);
  else
    update public.pms_stays set owner_paid_on = p_on, owner_paid_ref = case when p_on is null then null else nullif(left(btrim(p_ref), 120), '') end, updated_at = now(), updated_by = auth.uid() where id = any (p_ids);
  end if;
  get diagnostics n = row_count;
  if p_step = 'owner' and p_on is not null then
    for r in select o.auth_user_id as who, count(*) as c,
        sum(s.gross - coalesce(s.app_fee, 0) - coalesce(s.app_vat, 0) - coalesce(s.withheld, 0) - coalesce(s.clean_cost, 0) - coalesce(s.manager_fee, 0)) as total
      from public.pms_stays s join public.pms_units u on u.id = s.unit_id join public.pms_properties p on p.id = u.property_id join public.pms_owners o on o.id = p.owner_id and not o.archived
      where s.id = any (p_ids) and o.auth_user_id is not null group by o.auth_user_id
    loop
      begin
        perform public.notify_user(r.who, 'info', 'Your share of the guest bookings was sent', public.pms_peso(r.total::text) || ' for ' || r.c || case when r.c = 1 then ' booking' else ' bookings' end
          || coalesce('. Reference ' || nullif(btrim(p_ref), ''), '') || '. Open My rentals to see it.', 'pms');
      exception when others then null; end;
    end loop;
  end if;
  return n;
end $$;

-- 5. Connecting an app ----------------------------------------------------------------------------
-- The hosts each app gives calendar links on. The reader checks the same list again on every hop.
create or replace function public.booking_url_problem(p_source text, p_url text) returns text
language plpgsql immutable set search_path = '' as $$
declare v_host text := lower(substring(p_url from '^https://([^/?#]+)')); v_all jsonb := jsonb_build_object(
  'airbnb', '["airbnb.com","airbnb.com.ph","airbnb.com.sg","airbnb.com.au","airbnb.com.hk","airbnb.com.my","airbnb.co.uk","airbnb.co.kr","airbnb.co.in","airbnb.ca","airbnb.jp","airbnb.de","airbnb.fr","airbnb.es","airbnb.it","airbnb.nl"]'::jsonb,
  'booking', '["booking.com"]'::jsonb, 'agoda', '["agoda.com"]'::jsonb, 'trip', '["trip.com","ctrip.com"]'::jsonb, 'klook', '["klook.com"]'::jsonb, 'traveloka', '["traveloka.com"]'::jsonb,
  'vrbo', '["vrbo.com","homeaway.com"]'::jsonb, 'expedia', '["expedia.com","expediapartnercentral.com"]'::jsonb, 'other', '["calendar.google.com","outlook.live.com","outlook.office365.com"]'::jsonb);
  v_of text;
begin
  if v_host is null then return 'Paste the whole link. It starts with https://'; end if;
  if length(p_url) > 2000 or p_url ~ '\s' then return 'That link could not be read. Copy it again.'; end if;
  if v_host like '%.supabase.co' then return 'That is our own link. It goes into the app. Here you paste the link that the app gives you.'; end if;
  if v_host !~ '^[a-z0-9.-]+$' then return 'That link could not be read. Copy it again.'; end if;
  select k into v_of from jsonb_each(v_all) as t(k, hosts), jsonb_array_elements_text(hosts) h where v_host = h or v_host like '%.' || h limit 1;
  if v_of is null then return 'We only read calendar links of the booking apps and Google Calendar. This one is from ' || v_host || '.'; end if;
  if p_source <> 'other' and v_of <> p_source then return 'This link is from ' || v_host || ', not from ' || public.booking_app(p_source) || '.'; end if;
  return null;
end $$;

create or replace function public.booking_link_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = 'public' as $$
declare l public.booking_links; v_book uuid; v_url text := nullif(btrim(p ->> 'url'), ''); v_no text;
begin
  if p_id is null then
    select book_id into v_book from public.pms_units where id = p ->> 'unit_id' and not archived;
    if v_book is null or public.pms_can_manage(v_book) is not true then raise exception 'Choose a unit in your own rentals' using errcode = '42501'; end if;
    select * into l from public.booking_links where unit_id = p ->> 'unit_id' and source = p ->> 'source' and removed_at is null;
    if l.id is null then
      insert into public.booking_links (book_id, unit_id, source, updated_by) values (v_book, p ->> 'unit_id', p ->> 'source', auth.uid()) returning * into l;
      insert into public.booking_units (unit_id, book_id) values (l.unit_id, v_book) on conflict (unit_id) do nothing;
    end if;
  else
    select * into l from public.booking_links where id = p_id and removed_at is null for update;
    if l.id is null or public.pms_can_manage(l.book_id) is not true then raise exception 'You can only change apps in your own rentals' using errcode = '42501'; end if;
  end if;
  if v_url is not null and v_url is distinct from l.url then
    v_no := public.booking_url_problem(l.source, v_url);
    if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
    select public.booking_place(o.unit_id) into v_no from public.booking_links o where o.url = v_url and o.removed_at is null and o.id <> l.id and o.book_id = l.book_id limit 1;
    if v_no is not null then raise exception 'This link is already used for %. Each unit has its own link in the app.', v_no using errcode = '22023'; end if;
    update public.booking_links set url = v_url, state = 'new', last_read_at = null, last_ok_at = null, fail_count = 0, last_error = null, alerted_at = null where id = l.id;
  end if;
  update public.booking_links set cut_pct = case when p ? 'cut_pct' then nullif(p ->> 'cut_pct', '')::numeric else cut_pct end, updated_at = now(), updated_by = auth.uid() where id = l.id;
  return l.id;
end $$;

-- Stops reading an app. Its bookings stay and can be changed by hand; the days it had closed go.
create or replace function public.booking_link_remove(p_id uuid) returns void
language plpgsql security definer set search_path = 'public' as $$
declare l public.booking_links;
begin
  select * into l from public.booking_links where id = p_id for update;
  if l.id is null or public.pms_can_manage(l.book_id) is not true then raise exception 'You can only change apps in your own rentals' using errcode = '42501'; end if;
  update public.booking_links set removed_at = coalesce(removed_at, now()), url = null, updated_at = now(), updated_by = auth.uid() where id = p_id;
  delete from public.pms_stays where link_id = p_id and kind = 'block' and not kind_set;
end $$;

-- The app's calendar came back empty and the staff looked: the bookings are really gone.
create or replace function public.booking_link_emptied(p_id uuid) returns integer
language plpgsql security definer set search_path = 'public' as $$
declare l public.booking_links; n integer;
begin
  select * into l from public.booking_links where id = p_id and removed_at is null for update;
  if l.id is null or public.pms_can_manage(l.book_id) is not true then raise exception 'You can only change apps in your own rentals' using errcode = '42501'; end if;
  if l.state <> 'empty' then raise exception 'This calendar has bookings again' using errcode = '22023'; end if;
  perform public.booking_lock(l.unit_id);
  update public.pms_stays set status = 'cancelled', by_app = true, clash = false, ended_at = now(), updated_at = now(), updated_by = auth.uid()
    where link_id = l.id and status = 'booked' and ext_uid is not null and check_in > public.bookings_today();
  get diagnostics n = row_count;
  update public.booking_links set state = 'ok', last_ok_at = now(), alerted_at = null where id = l.id;
  perform public.bookings_reclash(l.unit_id);
  return n;
end $$;

-- "Check now": which of my own apps may be read again (at most once a minute each).
create or replace function public.booking_links_ask(p_link uuid default null) returns setof uuid
language sql stable security definer set search_path = 'public' as $$
  select id from public.booking_links where removed_at is null and url is not null and public.pms_can_manage(book_id) and (p_link is null or id = p_link)
    and (last_read_at is null or last_read_at < now() - interval '1 minute') order by last_read_at nulls first limit 60 $$;

-- 6. The reader's side (service role only) ---------------------------------------------------------
create or replace function public.booking_links_claim(p_ids uuid[], p_limit integer) returns table (id uuid, source text, url text)
language sql security definer set search_path = 'public' as $$
  update public.booking_links l set last_read_at = now()
  where l.id in (select b.id from public.booking_links b join public.pms_units u on u.id = b.unit_id and not u.archived
      where b.removed_at is null and b.url is not null and (p_ids is null or b.id = any (p_ids))
        and (b.last_read_at is null or b.last_read_at < now() - case when p_ids is null then interval '10 minutes' else interval '1 minute' end)
      order by b.last_read_at nulls first limit least(greatest(p_limit, 1), 100) for update of b skip locked)
  returning l.id, l.source, l.url $$;

-- Takes in one reading of one app's calendar. p_events: [{uid, d1, d2, kind, ref, note}], where kind is guest (the app says
-- somebody booked), block (closed inside the app) or busy (the app does not say which of the two).
create or replace function public.bookings_take(p_link uuid, p_ok boolean, p_events jsonb, p_error text default null) returns jsonb
language plpgsql security definer set search_path = 'public' as $$
declare
  l public.booking_links; s public.pms_stays; e record; r daterange;
  v_today date := public.bookings_today(); v_app text; v_place text; v_first boolean; v_uid text; v_n integer; v_clash boolean;
  v_seen uuid[] := '{}'; v_done text[] := '{}'; v_told datemultirange := '{}'; v_left datemultirange;
  v_new text[] := '{}'; v_moved text[] := '{}'; v_gone text[] := '{}'; v_bad text[] := '{}';
begin
  select * into l from public.booking_links where id = p_link for update;
  if l.id is null or l.removed_at is not null then return jsonb_build_object('skipped', true); end if;
  perform public.booking_lock(l.unit_id);
  v_app := case when l.source = 'other' then 'the other calendar' else public.booking_app(l.source) end; v_place := coalesce(public.booking_place(l.unit_id), 'your unit');

  if not p_ok then
    update public.booking_links set fail_count = fail_count + 1, last_error = left(p_error, 200), state = case when fail_count >= 1 or last_ok_at is null then 'failing' else state end where id = l.id returning * into l;
    if l.alerted_at is null and l.fail_count >= 3 and coalesce(l.last_ok_at, l.created_at) < now() - interval '2 hours' then
      update public.booking_links set alerted_at = now() where id = l.id;
      perform public.bookings_notify(l.book_id, 'We cannot read ' || v_app, v_place || ': new bookings there do not reach the calendar until the link works again. Open Bookings, Apps.');
    end if;
    return jsonb_build_object('failed', true);
  end if;

  v_first := l.last_ok_at is null;
  drop table if exists pg_temp.bk_in;
  create temp table bk_in on commit drop as
    select coalesce(nullif(left(x.uid, 300), ''), x.d1 || '/' || x.d2) as uid, x.d1, least(x.d2, v_today + 730) as d2, x.kind, left(x.ref, 60) as ref, left(x.note, 200) as note
    from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as x(uid text, d1 date, d2 date, kind text, ref text, note text)
    where x.d1 is not null and x.d2 > x.d1 and x.d1 < v_today + 730 and x.d2 >= v_today - case when v_first then 0 else 30 end and x.kind in ('guest', 'block', 'busy') and x.d2 - x.d1 <= 3000
    order by x.d1 limit 500;

  -- An empty calendar where bookings were is more often a broken link than two cancellations at once.
  select count(*) into v_n from public.pms_stays where link_id = l.id and status = 'booked' and kind = 'guest' and check_in > v_today;
  if v_n >= 2 and not exists (select 1 from bk_in where kind <> 'block' and d2 > v_today) then
    update public.booking_links set state = 'empty', fail_count = 0, last_error = null, alerted_at = coalesce(alerted_at, now()) where id = l.id;
    if l.alerted_at is null then perform public.bookings_notify(l.book_id, v_app || ' shows no bookings any more', v_place || ': we had ' || v_n || ' coming. We changed nothing. Open Bookings, Apps, and say if they are really cancelled.'); end if;
    return jsonb_build_object('empty', true);
  end if;

  -- First what is already known: the same booking on the same dates.
  for e in select * from bk_in loop
    select * into s from public.pms_stays t where t.unit_id = l.unit_id and t.source = l.source and not t.id = any (v_seen)
      and t.check_in = e.d1 and t.check_out = e.d2 and (e.kind <> 'block' or t.kind_set) and (t.kind <> 'block' or t.kind_set)
      and (t.ext_uid = e.uid or (t.status = 'booked' and t.kind <> 'hold' and not exists (select 1 from bk_in b where b.uid = t.ext_uid)))
      and (t.status <> 'cancelled' or t.by_app)
      order by (t.ext_uid = e.uid) desc nulls last, (t.status = 'booked') desc, t.created_at desc limit 1;
    if s.id is null then continue; end if;
    v_seen := v_seen || s.id; v_done := v_done || (e.uid || '|' || e.d1);
    if s.status = 'cancelled' then
      update public.pms_stays set status = 'booked', by_app = false, ended_at = null, nights_at = now(), clash = public.booking_is_taken(l.unit_id, e.d1, e.d2, s.id, false) where id = s.id;
      if e.d2 > v_today then v_new := v_new || public.booking_dates(e.d1, e.d2); end if;
    end if;
    update public.pms_stays set link_id = l.id, ext_uid = e.uid, ext_ref = coalesce(e.ref, ext_ref), ext_note = coalesce(e.note, ext_note), missed_at = null
      where id = s.id and (link_id is distinct from l.id or ext_uid is distinct from e.uid or missed_at is not null or (e.ref is not null and ext_ref is distinct from e.ref) or (e.note is not null and ext_note is distinct from e.note));
  end loop;

  -- What this app knows from us: nights of the other apps, of our own bookings and of leases that it had already read in
  -- our calendar, and nights that were freed so lately that the app may still show them.
  if l.out_read_at is not null then
    select coalesce(range_agg(x.n), '{}') into v_told from (
      select daterange(t.check_in, t.check_out) as n from public.pms_stays t where t.unit_id = l.unit_id and t.link_id is distinct from l.id and t.kind in ('guest', 'hold')
        and t.nights_at < l.out_read_at and (t.status = 'booked' or t.ended_at > l.out_read_at - interval '6 hours')
      union all select unnest(t.old_nights) from public.pms_stays t where t.unit_id = l.unit_id and t.link_id is distinct from l.id and t.kind in ('guest', 'hold') and t.old_at > l.out_read_at - interval '6 hours'
      union all select g.nights from public.booking_lease_nights(l.unit_id) g where g.since < l.out_read_at) x;
  end if;

  for e in select * from bk_in where kind <> 'block' and not (uid || '|' || d1) = any (v_done) order by d1 loop
    v_left := datemultirange(daterange(e.d1, e.d2));
    if e.kind = 'busy' then
      v_left := v_left - v_told;
      -- The app joined a booking we know with nights it got from us: the booking stays as it is, also when both share a night.
      select * into s from public.pms_stays t where t.link_id = l.id and t.status = 'booked' and not t.id = any (v_seen) and (t.kind = 'guest' or t.kind_set)
        and t.check_in >= e.d1 and t.check_out <= e.d2 and not isempty(v_left) and v_left <@ datemultirange(daterange(t.check_in, t.check_out)) limit 1;
      if s.id is not null then
        v_seen := v_seen || s.id;
        update public.pms_stays set missed_at = null where id = s.id and missed_at is not null;
        continue;
      end if;
    end if;
    v_n := 0;
    for r in select unnest(v_left) loop
      v_n := v_n + 1; v_uid := e.uid || case when v_n = 1 then '' else '#' || v_n end;
      if upper(r) - lower(r) > 366 then continue; end if;   -- closed for good, not a guest
      select * into s from public.pms_stays t where t.unit_id = l.unit_id and t.source = l.source and not t.id = any (v_seen) and (t.kind <> 'block' or t.kind_set) and t.kind <> 'hold'
        and (t.status <> 'cancelled' or t.by_app)
        and (t.ext_uid = v_uid or (t.status = 'booked' and t.link_id = l.id and t.check_in < upper(r) and t.check_out > lower(r) and not exists (select 1 from bk_in b where b.uid = t.ext_uid)))
        order by (t.ext_uid = v_uid) desc nulls last, (t.status = 'booked') desc, t.created_at desc limit 1;
      if s.id is not null then
        v_seen := v_seen || s.id;
        if s.check_in = lower(r) and s.check_out = upper(r) and s.status <> 'cancelled' then
          update public.pms_stays set missed_at = null, ext_uid = v_uid, link_id = l.id where id = s.id and (missed_at is not null or ext_uid is distinct from v_uid or link_id is distinct from l.id);
          continue;
        end if;
        v_clash := s.kind = 'guest' and s.status <> 'ignored' and public.booking_is_taken(l.unit_id, lower(r), upper(r), s.id, false);
        update public.pms_stays set status = case when status = 'cancelled' then 'booked' else status end, by_app = false, ended_at = case when status = 'ignored' then ended_at end, missed_at = null,
          old_nights = datemultirange(daterange(check_in, check_out)), old_at = now(), nights_at = now(), check_in = lower(r), check_out = upper(r), clash = v_clash,
          link_id = l.id, ext_uid = v_uid, ext_ref = coalesce(e.ref, ext_ref), ext_note = coalesce(e.note, ext_note), updated_at = now() where id = s.id;
        if s.status = 'cancelled' then v_new := v_new || public.booking_dates(lower(r), upper(r));
        elsif s.status = 'booked' and s.kind = 'guest' then v_moved := v_moved || (public.booking_dates(s.check_in, s.check_out) || ' is now ' || public.booking_dates(lower(r), upper(r))); end if;
      else
        v_clash := public.booking_is_taken(l.unit_id, lower(r), upper(r), null, false);
        insert into public.pms_stays (book_id, unit_id, source, kind, check_in, check_out, clean_cost, link_id, ext_uid, ext_ref, ext_note, clash)
          values (l.book_id, l.unit_id, l.source, 'guest', lower(r), upper(r), (select clean_cost from public.booking_units where unit_id = l.unit_id), l.id, v_uid, e.ref, e.note, v_clash) returning * into s;
        v_seen := v_seen || s.id;
        if upper(r) > v_today then v_new := v_new || public.booking_dates(lower(r), upper(r)); end if;
      end if;
      if v_clash and upper(r) > v_today then v_bad := v_bad || (public.booking_dates(lower(r), upper(r)) || ' was already taken by ' || coalesce(public.booking_taken_by(l.unit_id, lower(r), upper(r), s.id), 'another booking')); end if;
    end loop;
  end loop;

  -- Days closed inside the app: shown, never passed on to the other apps.
  delete from public.pms_stays t where t.link_id = l.id and t.kind = 'block' and not t.kind_set and not exists (select 1 from bk_in b where b.kind = 'block' and b.d1 = t.check_in and b.d2 = t.check_out);
  insert into public.pms_stays (book_id, unit_id, source, kind, check_in, check_out, link_id, ext_uid)
    select distinct on (b.d1, b.d2) l.book_id, l.unit_id, l.source, 'block', b.d1, b.d2, l.id, b.uid from bk_in b
    where b.kind = 'block' and not (b.uid || '|' || b.d1) = any (v_done)
      and not exists (select 1 from public.pms_stays t where t.link_id = l.id and t.kind = 'block' and not t.kind_set and t.check_in = b.d1 and t.check_out = b.d2);

  -- Gone from the app. Only a second good reading ten minutes later counts, and never for a stay that has begun:
  -- apps drop those from the calendar too.
  for s in select * from public.pms_stays t where t.link_id = l.id and t.status = 'booked' and t.ext_uid is not null and (t.kind = 'guest' or t.kind_set) and not t.id = any (v_seen) and t.check_in > v_today loop
    if s.missed_at is null then update public.pms_stays set missed_at = now() where id = s.id;
    elsif s.missed_at < now() - interval '10 minutes' then
      update public.pms_stays set status = 'cancelled', by_app = true, clash = false, ended_at = now(), missed_at = null, updated_at = now() where id = s.id;
      if s.kind = 'guest' then v_gone := v_gone || public.booking_dates(s.check_in, s.check_out); end if;
    end if;
  end loop;

  perform public.bookings_reclash(l.unit_id);
  update public.booking_links set state = 'ok', last_ok_at = now(), fail_count = 0, last_error = null, alerted_at = null where id = l.id;

  if array_length(v_bad, 1) > 0 then perform public.bookings_notify(l.book_id, 'Two bookings on the same nights', v_place || ', ' || v_app || ': ' || array_to_string(v_bad[1:3], '. ') || '. Open Bookings now.'); end if;
  if not v_first then
    v_n := array_length(v_new, 1);
    if v_n > 0 then perform public.bookings_notify(l.book_id, case when v_n = 1 then 'New booking on ' || v_app else v_n || ' new bookings on ' || v_app end, v_place || ': ' || array_to_string(v_new[1:5], ', ') || '.'); end if;
    if array_length(v_moved, 1) > 0 then perform public.bookings_notify(l.book_id, 'A booking on ' || v_app || ' has new dates', v_place || ': ' || array_to_string(v_moved[1:5], ', ') || '.'); end if;
    if array_length(v_gone, 1) > 0 then perform public.bookings_notify(l.book_id, 'A booking on ' || v_app || ' was cancelled', v_place || ': ' || array_to_string(v_gone[1:5], ', ') || '. Those nights are free again.'); end if;
  end if;
  return jsonb_build_object('new', coalesce(array_length(v_new, 1), 0), 'moved', coalesce(array_length(v_moved, 1), 0), 'gone', coalesce(array_length(v_gone, 1), 0), 'clash', coalesce(array_length(v_bad, 1), 0));
end $$;

-- The calendar we give one app: every night taken elsewhere, without a name. The app's own bookings are left out.
create or replace function public.bookings_ics(p_token text) returns jsonb
language plpgsql security definer set search_path = 'public' as $$
declare l public.booking_links; v_today date := public.bookings_today(); v jsonb;
begin
  select * into l from public.booking_links where out_token = p_token and removed_at is null;
  if l.id is null then return null; end if;
  if l.out_read_at is null or l.out_read_at < now() - interval '1 minute' then update public.booking_links set out_read_at = now() where id = l.id; end if;
  select coalesce(jsonb_agg(jsonb_build_object('uid', x.uid, 'd1', x.d1, 'd2', x.d2) order by x.d1, x.uid), '[]'::jsonb) into v from (
    select t.id::text as uid, t.check_in as d1, t.check_out as d2 from public.pms_stays t
      where t.unit_id = l.unit_id and t.status = 'booked' and t.kind in ('guest', 'hold') and t.link_id is distinct from l.id and t.check_out >= v_today - 30
    union all
    select 'lease-' || md5(g.lease_id), greatest(lower(g.nights), v_today - 30), least(coalesce(upper(g.nights), v_today + 730), v_today + 730) from public.booking_lease_nights(l.unit_id) g
      where (upper_inf(g.nights) or upper(g.nights) > v_today - 30) and lower(g.nights) < v_today + 730) x;
  return v;
end $$;

create or replace function public.booking_timer_ok(p_key text) returns boolean
language sql stable security definer set search_path = 'public' as $$ select exists (select 1 from public.booking_timer where key = p_key) $$;

-- 7. What an owner sees: nights and money of their own units, no guest names ------------------------
create or replace function public.pms_owner_stays() returns jsonb
language sql stable security definer set search_path = 'public' as $$
  with mine as (select u.id from public.pms_units u where u.property_id in (select public.pms_my_property_ids()))
  select jsonb_build_object(
    'units', (select coalesce(jsonb_agg(b.unit_id order by b.unit_id), '[]'::jsonb) from public.booking_units b where b.active and b.unit_id in (select id from mine)),
    'stays', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'unit_id', s.unit_id, 'source', s.source, 'kind', s.kind, 'status', s.status, 'check_in', s.check_in, 'check_out', s.check_out,
        'gross', s.gross, 'app_fee', s.app_fee, 'app_vat', s.app_vat, 'withheld', s.withheld, 'clean_cost', s.clean_cost, 'manager_fee', s.manager_fee,
        'payout_on', s.payout_on, 'owner_paid_on', s.owner_paid_on, 'owner_paid_ref', s.owner_paid_ref) order by s.check_in), '[]'::jsonb)
      from public.pms_stays s
      where s.unit_id in (select id from mine) and s.status = 'booked' and s.kind in ('guest', 'hold') and s.check_out > public.bookings_today() - 400)) $$;

-- 8. Rights on the functions ----------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['bookings_today()', 'booking_day(text)', 'booking_app(text)', 'booking_dates(date, date)', 'booking_place(text)', 'bookings_notify(uuid, text, text)', 'booking_lease_nights(text)',
      'booking_is_taken(text, date, date, uuid, boolean)', 'booking_taken_by(text, date, date, uuid)', 'bookings_reclash(text)', 'booking_lock(text)', 'booking_url_problem(text, text)',
      'booking_links_claim(uuid[], integer)', 'bookings_take(uuid, boolean, jsonb, text)', 'bookings_ics(text)', 'booking_timer_ok(text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['booking_unit_save(text, jsonb)', 'stay_save(uuid, jsonb)', 'stay_cancel(uuid)', 'stay_restore(uuid)', 'stay_clean(uuid, boolean, jsonb, text)', 'stay_money(uuid[], text, date, text)',
      'booking_link_save(uuid, jsonb)', 'booking_link_remove(uuid)', 'booking_link_emptied(uuid)', 'booking_links_ask(uuid)', 'pms_owner_stays()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

-- 9. Moving a broker's book takes the bookings along ------------------------------------------------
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
  foreach t in array array['pms_owners','pms_tenants','pms_properties','pms_units','pms_leases','pms_payments','pms_maintenance','pms_expenses','pms_documents','booking_units','booking_links','pms_stays'] loop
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

-- 10. Clean-up of old personal data (extends 0024; off until RETENTION_CLEANUP = on) ---------------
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
end;
$function$;
revoke all on function public.retention_sweep(boolean) from public, anon, authenticated;
grant execute on function public.retention_sweep(boolean) to service_role;

-- 11. The timer: every 15 minutes the database asks the reader to look at the calendars that are due. A database without
-- the two extensions (the tests) simply has no timer; the Bookings page then checks when somebody opens it.
create or replace function public.bookings_timer_tick() returns void
language plpgsql security definer set search_path = 'public' as $$
declare v public.booking_timer;
begin
  if not exists (select 1 from public.booking_links where removed_at is null and url is not null) then return; end if;
  select * into v from public.booking_timer;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    using v.url, jsonb_build_object('Content-Type', 'application/json', 'x-bookings-key', v.key), '{}'::jsonb;
end $$;
revoke all on function public.bookings_timer_tick() from public, anon, authenticated;
do $$ begin
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  perform cron.schedule('bookings-sync', '*/15 * * * *', 'select public.bookings_timer_tick()');
exception when others then
  raise notice 'No timer here (%): calendars are read when Bookings is opened.', sqlerrm;
end $$;

-- The check the workflow prints.
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('booking_units', 'booking_links', 'pms_stays', 'booking_timer')) as tables_of_4,
  exists (select 1 from pg_constraint where conname = 'pms_stays_one_booking_a_night') as one_booking_a_night,
  exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') as timer;
