-- Paid Location Business Report (2026-12-26). Safe to run twice. Apply with GitHub > Actions >
-- "Apply database migration" BEFORE the report-order function is deployed.
--
-- Four tables, all closed to the public and to every signed-in account: only the report-order
-- function (service key) reads and writes them. Staff see orders through that function, which
-- checks their sign-in and role itself.
--   report_orders        one row per order: pin, answers, contact, payment, the report as data
--   report_events        what happened to an order, one line each (also stops a repeated
--                        PayMongo message from being counted twice)
--   report_funnel_daily  counts by day and step, no visitor details
--   report_shop_checks   shops somebody of the office called or visited: open or closed, and when

-- 1. Orders -------------------------------------------------------------------------------------
create table if not exists public.report_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique check (order_no ~ '^LR-[A-Z0-9]{8}$'),
  -- SHA-256 of the private link code. The code itself is never stored.
  link_hash text not null check (link_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'preparing', 'ready', 'refunded', 'expired')),
  product text not null default 'location-business-report' check (length(product) <= 60),
  price_centavos integer not null check (price_centavos between 100 and 100000000),
  lat double precision not null check (lat between 4.0 and 21.5),
  lon double precision not null check (lon between 116.0 and 127.5),
  place jsonb not null default '{}'::jsonb check (jsonb_typeof(place) = 'object' and octet_length(place::text) <= 2000),
  snapshot jsonb check (snapshot is null or octet_length(snapshot::text) <= 4000),
  goal jsonb not null default '{}'::jsonb check (jsonb_typeof(goal) = 'object' and octet_length(goal::text) <= 2000),
  lot jsonb not null default '{}'::jsonb check (jsonb_typeof(lot) = 'object' and octet_length(lot::text) <= 2000),
  facts jsonb not null default '{}'::jsonb check (jsonb_typeof(facts) = 'object' and octet_length(facts::text) <= 6000),
  -- What the customer said about the shops near the pin: open, closed, or missing from the map (js/location_shops.js).
  shops jsonb not null default '[]'::jsonb check (jsonb_typeof(shops) = 'array' and octet_length(shops::text) <= 8000),
  contact_name text check (contact_name is null or length(contact_name) <= 160),
  contact_email text check (contact_email is null or length(contact_email) <= 254),
  contact_phone text check (contact_phone is null or length(contact_phone) <= 50),
  consent_at timestamptz not null,
  notice_version text not null check (length(notice_version) <= 20),
  broker_followup boolean not null default false,
  listing_id text check (listing_id is null or length(listing_id) <= 120),
  agent_slug text check (agent_slug is null or length(agent_slug) <= 70),
  lang text not null default 'en' check (lang in ('en', 'fil')),
  idempotency_key text unique check (idempotency_key is null or length(idempotency_key) <= 200),
  -- When the latest checkout was opened. An unpaid order expires one hour after it.
  checkout_at timestamptz,
  paymongo_session_id text check (paymongo_session_id is null or length(paymongo_session_id) <= 120),
  paymongo_payment_id text unique check (paymongo_payment_id is null or length(paymongo_payment_id) <= 120),
  payment_method text check (payment_method is null or length(payment_method) <= 40),
  paid_at timestamptz,
  refund_id text check (refund_id is null or length(refund_id) <= 120),
  refund_reason text check (refund_reason is null or length(refund_reason) <= 400),
  refunded_at timestamptz,
  -- A refund to QR Ph waits until the customer opens this link and says where the money goes (three days).
  refund_link text check (refund_link is null or length(refund_link) <= 500),
  -- sent: PayMongo took it, or it was sent back by hand. claim: waiting for the customer. done, failed: how it ended.
  refund_state text check (refund_state is null or refund_state in ('sent', 'claim', 'done', 'failed')),
  ready_by timestamptz,
  report jsonb check (report is null or (jsonb_typeof(report) = 'object' and octet_length(report::text) <= 600000)),
  report_version integer not null default 0 check (report_version >= 0),
  -- The quick report: written by rule a few minutes after payment and shown as "not yet checked"
  -- until the checked report above replaces it (tools/location/quick_job.js).
  quick_report jsonb check (quick_report is null or (jsonb_typeof(quick_report) = 'object' and octet_length(quick_report::text) <= 600000)),
  quick_at timestamptz,
  quick_tries smallint not null default 0 check (quick_tries between 0 and 9),
  quick_claimed_at timestamptz,
  quick_note text check (quick_note is null or length(quick_note) <= 400),
  -- Set when somebody corrected the shops: the job counts again and replaces the quick report. The old one stays
  -- on the page until then. Three times at most for one order.
  quick_again boolean not null default false,
  quick_agains smallint not null default 0 check (quick_agains between 0 and 4),
  -- When the job was last asked to count again. The page promises a new count for twenty minutes, not for ever.
  quick_asked_at timestamptz,
  checked_by uuid references auth.users (id) on delete set null,
  delivered_at timestamptz,
  first_opened_at timestamptz,
  rating smallint check (rating is null or rating between 1 and 5),
  invoice_no text check (invoice_no is null or length(invoice_no) <= 60),
  pin_changes smallint not null default 0 check (pin_changes between 0 and 1),
  question text check (question is null or length(question) <= 600),
  -- What the customer asked and nobody answered yet: question, wrong, shops, refund. The queue shows these first.
  asks text[] not null default '{}' check (asks <@ array['question', 'wrong', 'shops', 'refund']),
  overdue_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists report_orders_status_idx on public.report_orders (status, ready_by);
create index if not exists report_orders_created_idx on public.report_orders (created_at desc);
create index if not exists report_orders_checked_by_idx on public.report_orders (checked_by);
alter table public.report_orders enable row level security;
revoke all on public.report_orders from public, anon, authenticated;
grant all on public.report_orders to service_role;

create or replace function public.report_orders_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function public.report_orders_stamp() from public, anon, authenticated;
drop trigger if exists report_orders_stamp on public.report_orders;
create trigger report_orders_stamp before update on public.report_orders
  for each row execute function public.report_orders_stamp();

-- 2. Events -------------------------------------------------------------------------------------
create table if not exists public.report_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.report_orders (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z][a-z_]{1,39}$'),
  detail jsonb not null default '{}'::jsonb check (octet_length(detail::text) <= 4000),
  -- Set for things that must be recorded once only, such as one PayMongo payment.
  event_key text unique check (event_key is null or length(event_key) <= 160),
  actor uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists report_events_order_idx on public.report_events (order_id, created_at);
create index if not exists report_events_actor_idx on public.report_events (actor);
alter table public.report_events enable row level security;
revoke all on public.report_events from public, anon, authenticated;
grant all on public.report_events to service_role;

-- 3. Counters -----------------------------------------------------------------------------------
create table if not exists public.report_funnel_daily (
  day date not null,
  step text not null check (step in ('snapshot', 'order_started', 'paid', 'delivered', 'refunded', 'broker_lead')),
  n integer not null default 0 check (n >= 0),
  primary key (day, step)
);
alter table public.report_funnel_daily enable row level security;
revoke all on public.report_funnel_daily from public, anon, authenticated;
grant all on public.report_funnel_daily to service_role;

-- Adds one to today's count (Philippine date) for a step.
create or replace function public.report_funnel_hit(p_step text)
returns void language sql security definer set search_path to 'public' as $function$
  insert into public.report_funnel_daily (day, step, n)
  values ((now() at time zone 'Asia/Manila')::date, p_step, 1)
  on conflict (day, step) do update set n = public.report_funnel_daily.n + 1;
$function$;
revoke all on function public.report_funnel_hit(text) from public, anon, authenticated;
grant execute on function public.report_funnel_hit(text) to service_role;

-- 4. A note in every Super Admin's bell ----------------------------------------------------------
create or replace function public.report_notify_staff(p_title text, p_body text)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  insert into public.notifications (user_id, type, title, body, link_view)
  select p.id, 'info', left(coalesce(p_title, ''), 160), left(coalesce(p_body, ''), 600), 'admin:report-orders'
  from public.profiles p
  where p.role = 'super-admin' and p.registration_status = 'approved';
  get diagnostics n = row_count;
  return n;
end;
$function$;
revoke all on function public.report_notify_staff(text, text) from public, anon, authenticated;
grant execute on function public.report_notify_staff(text, text) to service_role;

-- 5. Paid orders past their promised time (called hourly by tools/report_orders_overdue.js) ------
-- Each order is flagged once. With p_dry_run it only lists them.
create or replace function public.report_orders_overdue_sweep(p_dry_run boolean default true)
returns table(order_no text, hours_late numeric, alerted boolean)
language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  for r in
    select o.id, o.order_no as no, round((extract(epoch from now() - o.ready_by) / 3600)::numeric, 1) as late
    from public.report_orders o
    where o.status in ('paid', 'preparing') and o.ready_by is not null and o.ready_by < now()
      and o.overdue_alerted_at is null
    order by o.ready_by
  loop
    order_no := r.no; hours_late := r.late; alerted := false;
    if not p_dry_run then
      perform public.report_notify_staff('Location report overdue: ' || r.no,
        'This paid order is past its promised time. Publish the report or refund it.');
      update public.report_orders set overdue_alerted_at = now() where id = r.id;
      alerted := true;
    end if;
    return next;
  end loop;
end;
$function$;
revoke all on function public.report_orders_overdue_sweep(boolean) from public, anon, authenticated;
grant execute on function public.report_orders_overdue_sweep(boolean) to service_role;

-- 5a. Shops that were checked by a person ------------------------------------------------------------
-- One row for each shop, the latest check. `id` is the first eight characters of its id on the open map.
-- No customer details: a shop is a public place. A check counts for 180 days, then the map is trusted again.
create table if not exists public.report_shop_checks (
  id text primary key check (id ~ '^[0-9a-f]{8}$'),
  name text not null check (length(name) between 1 and 60),
  lat double precision not null check (lat between 4.0 and 21.5),
  lon double precision not null check (lon between 116.0 and 127.5),
  state text not null check (state in ('open', 'closed')),
  how text not null default 'visit' check (how in ('call', 'page', 'map', 'visit')),
  checked_on date not null default (now() at time zone 'Asia/Manila')::date,
  checked_by uuid references auth.users (id) on delete set null
);
create index if not exists report_shop_checks_place_idx on public.report_shop_checks (lat, lon);
create index if not exists report_shop_checks_checked_by_idx on public.report_shop_checks (checked_by);
alter table public.report_shop_checks enable row level security;
revoke all on public.report_shop_checks from public, anon, authenticated;
grant all on public.report_shop_checks to service_role;

-- The checks that still count around a pin: about 1.3 km each way, a little more than any business reaches.
create or replace function public.report_shops_near(p_lat double precision, p_lon double precision)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'state', c.state, 'on', c.checked_on) order by c.id), '[]'::jsonb)
  from public.report_shop_checks c
  where c.lat between p_lat - 0.012 and p_lat + 0.012 and c.lon between p_lon - 0.0125 and p_lon + 0.0125
    and c.checked_on > (now() at time zone 'Asia/Manila')::date - 180;
$function$;
revoke all on function public.report_shops_near(double precision, double precision) from public, anon, authenticated;
grant execute on function public.report_shops_near(double precision, double precision) to service_role;

-- Asks the job to count an order again after its shops were corrected (three times at most) or its pin was moved
-- (once, always). True when it will. After a move the first report is taken away: it was about another spot.
create or replace function public.report_quick_again(p_id uuid, p_moved boolean default false)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  if p_moved then update public.report_orders set quick_report = null, quick_at = null, quick_again = false, quick_claimed_at = null where id = p_id and status in ('paid', 'preparing'); end if;
  if exists (select 1 from public.site_settings s where s.key = 'locationReport' and s.value ->> 'quick' = 'false') then return false; end if;
  -- Already in line and not picked up yet: the next run reads the newest answers anyway.
  if exists (select 1 from public.report_orders where id = p_id and status in ('paid', 'preparing') and quick_again and quick_claimed_at is null) then return true; end if;
  -- Without a claim a run that is still counting the old answers can no longer save them (report_quick_save).
  update public.report_orders set quick_again = p_moved or quick_report is not null, quick_note = null, quick_tries = 0, quick_claimed_at = null, quick_agains = quick_agains + 1, quick_asked_at = now()
  where id = p_id and status in ('paid', 'preparing') and quick_agains < (case when p_moved then 4 else 3 end) and paid_at > now() - interval '7 days';
  get diagnostics n = row_count;
  if n > 0 then insert into public.report_events (order_id, kind) values (p_id, 'quick_again'); end if;
  return n > 0;
end;
$function$;
revoke all on function public.report_quick_again(uuid, boolean) from public, anon, authenticated;
grant execute on function public.report_quick_again(uuid, boolean) to service_role;

-- 5b. The quick report job (tools/location/quick_job.js, every five minutes) ---------------------
-- No quick report for this order (thin data, or the job failed twice): the reason is kept and the
-- Super Admins hear once, so a person prepares it by hand.
create or replace function public.report_quick_skip(p_id uuid, p_note text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare no text;
begin
  -- A second count that fails leaves the first report where it is; the person who checks it hears.
  update public.report_orders set quick_again = false where id = p_id and quick_again and quick_report is not null returning order_no into no;
  if no is not null then
    insert into public.report_events (order_id, kind, detail) values (p_id, 'quick_again_failed', jsonb_build_object('why', left(coalesce(p_note, ''), 400)));
    perform public.report_notify_staff('Count the shops by hand: ' || no, 'The customer or the office corrected the shops, but the automatic report could not be made again (' || left(coalesce(p_note, ''), 300) || ').');
    return true;
  end if;
  update public.report_orders set quick_note = left(coalesce(nullif(p_note, ''), 'No reason given'), 400), quick_again = false
  where id = p_id and quick_report is null and quick_note is null
  returning order_no into no;
  if no is null then return false; end if;
  insert into public.report_events (order_id, kind, detail) values (p_id, 'quick_skipped', jsonb_build_object('why', left(coalesce(p_note, ''), 400)));
  perform public.report_notify_staff('No quick report: ' || no, 'The automatic report was not made (' || left(coalesce(p_note, ''), 300) || '). Prepare this one by hand.');
  return true;
end;
$function$;
revoke all on function public.report_quick_skip(uuid, text) from public, anon, authenticated;
grant execute on function public.report_quick_skip(uuid, text) to service_role;

-- How many paid orders still wait for their quick report. Zero when the owner switched it off
-- (settings row with quick = false). First, an order whose second and last try was cut off half way
-- goes to a person: nobody else would hear of it.
create or replace function public.report_quick_waiting()
returns integer language sql security definer set search_path to 'public' as $function$
  select public.report_quick_skip(d.id, 'The automatic job was cut off twice') from public.report_orders d
    where d.status in ('paid', 'preparing') and (d.quick_again or (d.quick_report is null and d.quick_note is null)) and d.quick_tries >= 2 and d.quick_claimed_at < now() - interval '10 minutes';
  select case when exists (select 1 from public.site_settings s where s.key = 'locationReport' and s.value ->> 'quick' = 'false') then 0
    else (select count(*)::integer from public.report_orders w
      where w.status in ('paid', 'preparing') and (w.quick_again or (w.quick_report is null and w.quick_note is null)) and w.quick_tries < 2
        and (w.quick_claimed_at is null or w.quick_claimed_at < now() - interval '10 minutes')
        and (w.quick_again or w.paid_at > now() - interval '1 day')) end;
$function$;
revoke all on function public.report_quick_waiting() from public, anon, authenticated;
grant execute on function public.report_quick_waiting() to service_role;

-- Hands those orders to the job, oldest first: two tries each at most, and not again within ten
-- minutes of the last try. Only what the calculator needs leaves the table: the pin, the place,
-- the goal, the lot answers, and what is known of the shops nearby (the customer's words and the office's
-- own checks). No name, email or number of a customer.
drop function if exists public.report_quick_claim(integer);
create or replace function public.report_quick_claim(p_max integer default 3)
returns table(id uuid, order_no text, lat double precision, lon double precision, place jsonb, goal jsonb, lot jsonb, tries smallint, shops jsonb, checks jsonb)
language plpgsql security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  if public.report_quick_waiting() = 0 then return; end if;
  return query
  update public.report_orders o set quick_tries = o.quick_tries + 1, quick_claimed_at = now()
  where o.id in (
    select w.id from public.report_orders w
    where w.status in ('paid', 'preparing') and (w.quick_again or (w.quick_report is null and w.quick_note is null)) and w.quick_tries < 2
      and (w.quick_claimed_at is null or w.quick_claimed_at < now() - interval '10 minutes')
      and (w.quick_again or w.paid_at > now() - interval '1 day')
    order by w.paid_at limit greatest(1, least(coalesce(p_max, 3), 5)) for update skip locked)
  returning o.id, o.order_no, o.lat, o.lon, o.place, o.goal, o.lot, o.quick_tries, o.shops, public.report_shops_near(o.lat, o.lon);
end;
$function$;
revoke all on function public.report_quick_claim(integer) from public, anon, authenticated;
grant execute on function public.report_quick_claim(integer) to service_role;

-- Saves the quick report, once (and once more after each correction of the shops), and only while the order still
-- waits for the checked one and nobody changed its answers since the job picked it up.
create or replace function public.report_quick_save(p_id uuid, p_report jsonb)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  update public.report_orders set quick_report = p_report, quick_at = now(), quick_again = false
  where id = p_id and status in ('paid', 'preparing') and (quick_report is null or quick_again) and quick_claimed_at is not null;
  get diagnostics n = row_count;
  if n > 0 then insert into public.report_events (order_id, kind) values (p_id, 'quick_ready'); end if;
  return n > 0;
end;
$function$;
revoke all on function public.report_quick_save(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.report_quick_save(uuid, jsonb) to service_role;

-- 6. Clean-up of old personal data (extends migration 0010; off until RETENTION_CLEANUP = on) ----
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
end;
$function$;
revoke all on function public.retention_sweep(boolean) from public, anon, authenticated;
grant execute on function public.retention_sweep(boolean) to service_role;

-- 7. The switch lives in site_settings under the key "locationReport" (public). No row means the
-- page is off; the back office creates the row when the owner first saves the settings.
