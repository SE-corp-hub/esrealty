-- Paid Location Business Report (2026-12-26). Safe to run twice. Apply with GitHub > Actions >
-- "Apply database migration" BEFORE the report-order function is deployed.
--
-- Three tables, all closed to the public and to every signed-in account: only the report-order
-- function (service key) reads and writes them. Staff see orders through that function, which
-- checks their sign-in and role itself.
--   report_orders        one row per order: pin, answers, contact, payment, the report as data
--   report_events        what happened to an order, one line each (also stops a repeated
--                        PayMongo message from being counted twice)
--   report_funnel_daily  counts by day and step, no visitor details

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
  ready_by timestamptz,
  report jsonb check (report is null or (jsonb_typeof(report) = 'object' and octet_length(report::text) <= 300000)),
  report_version integer not null default 0 check (report_version >= 0),
  checked_by uuid references auth.users (id) on delete set null,
  delivered_at timestamptz,
  first_opened_at timestamptz,
  rating smallint check (rating is null or rating between 1 and 5),
  invoice_no text check (invoice_no is null or length(invoice_no) <= 60),
  pin_changes smallint not null default 0 check (pin_changes between 0 and 1),
  question text check (question is null or length(question) <= 600),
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
    where status in ('ready', 'refunded') and created_at < now() - interval '24 months'
      and (contact_name is not null or contact_email is not null or contact_phone is not null);
  what := 'contact details on location report orders older than 24 months'; rows_found := n; deleted := false;
  if not p_dry_run and n > 0 then
    update public.report_orders set contact_name = null, contact_email = null, contact_phone = null, question = null
      where status in ('ready', 'refunded') and created_at < now() - interval '24 months'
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
