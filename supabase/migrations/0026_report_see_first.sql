-- 0026: the paid Location Business Report can show a first result BEFORE payment ("see first").
--
-- With the switch `seeFirst` on (site_settings, key "locationReport"; off by default) a customer who
-- filled in the form may ask for a free first result instead of paying at once. The order is saved
-- unpaid with look_asked_at set, the quick report job counts it like a paid one (without the Claude
-- check, so a free result costs nothing), and the order page shows a short teaser of that count:
-- the score, two of the eleven answers and how the rest came out. The full report stays locked until
-- the order is paid. Paying uses the same order, so nothing is typed twice.
--
-- What changes:
--   report_orders.look_asked_at, look_teaser   new columns
--   report_quick_waiting / _claim              also hand out unpaid orders that asked to see first,
--                                              paid orders always before them; claim says which (look)
--   report_quick_save                          takes the teaser; an unpaid order may only be saved with one
--   report_quick_skip                          no staff notice for an unpaid order: nobody has to prepare it
--   report_looks_today                         how many were asked for today, for the daily limit
--
-- Safe to apply before or after the code: the old job calls the two-argument save, which still works.

alter table public.report_orders add column if not exists look_asked_at timestamptz;
alter table public.report_orders add column if not exists look_teaser jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'report_orders_look_teaser_size') then
    alter table public.report_orders add constraint report_orders_look_teaser_size check (look_teaser is null or pg_column_size(look_teaser) <= 8000);
  end if;
end $$;
create index if not exists report_orders_look_idx on public.report_orders (look_asked_at) where look_asked_at is not null;

-- An unpaid order that asked to see first waits for the job for one day.
create or replace function public.report_quick_skip(p_id uuid, p_note text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare no text; unpaid boolean;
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
  returning order_no, status in ('awaiting_payment', 'expired') into no, unpaid;
  if no is null then return false; end if;
  insert into public.report_events (order_id, kind, detail) values (p_id, 'quick_skipped', jsonb_build_object('why', left(coalesce(p_note, ''), 400)));
  -- Nobody paid, so nobody has to prepare it by hand. When the customer pays, the job is asked once more.
  if not unpaid then
    perform public.report_notify_staff('No quick report: ' || no, 'The automatic report was not made (' || left(coalesce(p_note, ''), 300) || '). Prepare this one by hand.');
  end if;
  return true;
end;
$function$;
revoke all on function public.report_quick_skip(uuid, text) from public, anon, authenticated;
grant execute on function public.report_quick_skip(uuid, text) to service_role;

create or replace function public.report_quick_waiting()
returns integer language sql security definer set search_path to 'public' as $function$
  select public.report_quick_skip(d.id, 'The automatic job was cut off twice') from public.report_orders d
    where (d.status in ('paid', 'preparing') or (d.status in ('awaiting_payment', 'expired') and d.look_asked_at is not null))
      and (d.quick_again or (d.quick_report is null and d.quick_note is null)) and d.quick_tries >= 2 and d.quick_claimed_at < now() - interval '10 minutes';
  select case when exists (select 1 from public.site_settings s where s.key = 'locationReport' and s.value ->> 'quick' = 'false') then 0
    else (select count(*)::integer from public.report_orders w
      where (w.quick_again or (w.quick_report is null and w.quick_note is null)) and w.quick_tries < 2
        and (w.quick_claimed_at is null or w.quick_claimed_at < now() - interval '10 minutes')
        and ((w.status in ('paid', 'preparing') and (w.quick_again or w.paid_at > now() - interval '1 day'))
          or (w.status in ('awaiting_payment', 'expired') and w.look_asked_at > now() - interval '1 day'))) end;
$function$;
revoke all on function public.report_quick_waiting() from public, anon, authenticated;
grant execute on function public.report_quick_waiting() to service_role;

-- Paid orders first, oldest first; then those who asked to see first. `look` tells the job which is which:
-- it reads no Claude check for an unpaid one and saves a teaser with it.
drop function if exists public.report_quick_claim(integer);
create or replace function public.report_quick_claim(p_max integer default 3)
returns table(id uuid, order_no text, lat double precision, lon double precision, place jsonb, goal jsonb, lot jsonb, tries smallint, shops jsonb, checks jsonb, look boolean)
language plpgsql security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  if public.report_quick_waiting() = 0 then return; end if;
  return query
  update public.report_orders o set quick_tries = o.quick_tries + 1, quick_claimed_at = now()
  where o.id in (
    select w.id from public.report_orders w
    where (w.quick_again or (w.quick_report is null and w.quick_note is null)) and w.quick_tries < 2
      and (w.quick_claimed_at is null or w.quick_claimed_at < now() - interval '10 minutes')
      and ((w.status in ('paid', 'preparing') and (w.quick_again or w.paid_at > now() - interval '1 day'))
        or (w.status in ('awaiting_payment', 'expired') and w.look_asked_at > now() - interval '1 day'))
    order by (w.status in ('awaiting_payment', 'expired')), coalesce(w.paid_at, w.look_asked_at) limit greatest(1, least(coalesce(p_max, 3), 5)) for update skip locked)
  returning o.id, o.order_no, o.lat, o.lon, o.place, o.goal, o.lot, o.quick_tries, o.shops, public.report_shops_near(o.lat, o.lon), o.status in ('awaiting_payment', 'expired');
end;
$function$;
revoke all on function public.report_quick_claim(integer) from public, anon, authenticated;
grant execute on function public.report_quick_claim(integer) to service_role;

-- Saves the quick report. An unpaid order is saved only with its teaser, and only while it asked to see first.
-- Paid while the job was counting it as unpaid: the report is kept and counted once more, as a paid one is.
drop function if exists public.report_quick_save(uuid, jsonb);
create or replace function public.report_quick_save(p_id uuid, p_report jsonb, p_teaser jsonb default null)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  update public.report_orders set quick_report = p_report, quick_at = now(),
    look_teaser = coalesce(p_teaser, look_teaser),
    quick_again = (p_teaser is not null and status in ('paid', 'preparing')),
    quick_tries = case when p_teaser is not null and status in ('paid', 'preparing') then 0 else quick_tries end,
    quick_claimed_at = case when p_teaser is not null and status in ('paid', 'preparing') then null else quick_claimed_at end
  where id = p_id and (quick_report is null or quick_again) and quick_claimed_at is not null
    and (status in ('paid', 'preparing') or (status in ('awaiting_payment', 'expired') and look_asked_at is not null and p_teaser is not null));
  get diagnostics n = row_count;
  if n > 0 then insert into public.report_events (order_id, kind) values (p_id, case when p_teaser is null then 'quick_ready' else 'look_ready' end); end if;
  return n > 0;
end;
$function$;
revoke all on function public.report_quick_save(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.report_quick_save(uuid, jsonb, jsonb) to service_role;

-- How many free first results were asked for since midnight in Manila. The order service refuses more than the
-- owner's daily limit, so a flood of them cannot hold up the reports of paying customers.
create or replace function public.report_looks_today()
returns integer language sql stable security definer set search_path to 'public' as $function$
  select count(*)::integer from public.report_orders
  where look_asked_at >= (date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila');
$function$;
revoke all on function public.report_looks_today() from public, anon, authenticated;
grant execute on function public.report_looks_today() to service_role;

-- The daily counters learn one more step: a free first result asked for.
alter table public.report_funnel_daily drop constraint if exists report_funnel_daily_step_check;
alter table public.report_funnel_daily add constraint report_funnel_daily_step_check
  check (step in ('snapshot', 'order_started', 'paid', 'delivered', 'refunded', 'broker_lead', 'look'));
