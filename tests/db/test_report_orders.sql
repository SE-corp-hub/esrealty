\set ON_ERROR_STOP 1
-- Paid Location Business Report orders (supabase/migrations/0024). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '', true); $$;
create or replace function pg_temp.outcome(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused'; when others then return 'error: ' || sqlerrm; end $$;
create temp table results(name text, ok boolean, detail text);
create temp table x(v text);
grant all on results, x to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1. The service key can save an order ------------------------------------------------------------
select pg_temp.as_service();
insert into public.report_orders (id, order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, contact_email, status, ready_by, paymongo_payment_id)
values ('0a000000-0000-0000-0000-000000000001', 'LR-TEST0001', repeat('a', 64), 99900, 13.826, 121.003, now(), '2026-12-26', 'ana@x.ph', 'paid', now() - interval '2 hours', 'pay_one');
insert into results select 'the service key can save an order', exists (select 1 from public.report_orders where order_no = 'LR-TEST0001'), '';

-- 2. Nobody else can read or write ----------------------------------------------------------------
set local role anon;
insert into x select pg_temp.outcome($q$select count(*) from public.report_orders$q$);
insert into results select 'the public cannot read orders', (select v = 'refused' from x), (select v from x); delete from x;
insert into x select pg_temp.outcome($q$update public.report_orders set status = 'paid'$q$);
insert into results select 'the public cannot mark an order paid', (select v = 'refused' from x), (select v from x); delete from x;
insert into x select pg_temp.outcome($q$select count(*) from public.report_events$q$);
insert into results select 'the public cannot read order events', (select v = 'refused' from x), (select v from x); delete from x;
insert into x select pg_temp.outcome($q$select public.report_funnel_hit('paid')$q$);
insert into results select 'the public cannot push the counters', (select v = 'refused' from x), (select v from x); delete from x;
insert into x select pg_temp.outcome($q$select public.report_notify_staff('x', 'y')$q$);
insert into results select 'the public cannot write staff alerts', (select v = 'refused' from x), (select v from x); delete from x;
reset role;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
set local role authenticated;
insert into x select pg_temp.outcome($q$select count(*) from public.report_orders$q$);
insert into results select 'a signed-in buyer cannot read orders', (select v = 'refused' from x), (select v from x); delete from x;
insert into x select pg_temp.outcome($q$insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version) values ('LR-TEST0009', repeat('b', 64), 100, 13.8, 121.0, now(), 'x')$q$);
insert into results select 'a signed-in buyer cannot create an order', (select v = 'refused' from x), (select v from x); delete from x;
reset role;
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
set local role authenticated;
insert into x select pg_temp.outcome($q$select count(*) from public.report_orders$q$);
insert into results select 'even a Super Admin reads orders only through the function', (select v = 'refused' from x), (select v from x); delete from x;
reset role;
select pg_temp.as_service();

-- 3. Limits ---------------------------------------------------------------------------------------
insert into results select 'a payment number is saved once only',
  pg_temp.outcome($q$insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, paymongo_payment_id) values ('LR-TEST0002', repeat('c', 64), 99900, 13.8, 121.0, now(), 'x', 'pay_one')$q$) like 'error:%duplicate%', '';
insert into results select 'a pin outside the Philippines is refused',
  pg_temp.outcome($q$insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version) values ('LR-TEST0003', repeat('c', 64), 99900, 35.6, 139.7, now(), 'x')$q$) like 'error:%', '';
insert into results select 'an unknown status is refused',
  pg_temp.outcome($q$update public.report_orders set status = 'free' where order_no = 'LR-TEST0001'$q$) like 'error:%', '';
insert into results select 'a report over 300 KB is refused',
  pg_temp.outcome($q$update public.report_orders set report = jsonb_build_object('junk', repeat('a', 300001)) where order_no = 'LR-TEST0001'$q$) like 'error:%', '';
insert into results select 'a report of normal size is saved',
  pg_temp.outcome($q$update public.report_orders set report = jsonb_build_object('verdict', repeat('a', 2000)) where order_no = 'LR-TEST0001'$q$) = 'ran', '';
insert into results select 'the same event key is recorded once',
  pg_temp.outcome($q$insert into public.report_events (order_id, kind, event_key) values ('0a000000-0000-0000-0000-000000000001', 'paid', 'paid:pay_one')$q$) = 'ran'
  and pg_temp.outcome($q$insert into public.report_events (order_id, kind, event_key) values ('0a000000-0000-0000-0000-000000000001', 'paid', 'paid:pay_one')$q$) like 'error:%duplicate%', '';

-- 4. Counters -------------------------------------------------------------------------------------
select public.report_funnel_hit('snapshot'); select public.report_funnel_hit('snapshot');
insert into results select 'a counter adds up by day and step',
  (select n = 2 from public.report_funnel_daily where step = 'snapshot' and day = (now() at time zone 'Asia/Manila')::date), '';
insert into results select 'an unknown step is refused', pg_temp.outcome($q$select public.report_funnel_hit('hacked')$q$) like 'error:%', '';

-- 5. Overdue alert --------------------------------------------------------------------------------
insert into results select 'a dry run lists the overdue order and sends nothing',
  (select count(*) = 1 and bool_and(not alerted) from public.report_orders_overdue_sweep(true))
  and not exists (select 1 from public.notifications where title = 'Location report overdue: LR-TEST0001'), '';
create temp table sw as select * from public.report_orders_overdue_sweep(false);
insert into results select 'a real run alerts the Super Admin',
  (select count(*) = 1 and bool_and(alerted) from sw)
  and exists (select 1 from public.notifications where title = 'Location report overdue: LR-TEST0001' and user_id = '77777777-7777-7777-7777-777777777777'), '';
insert into results select 'the same order is not flagged twice', (select count(*) = 0 from public.report_orders_overdue_sweep(false)), '';

-- 6. Clean-up -------------------------------------------------------------------------------------
insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, created_at)
values ('LR-TESTOLD1', repeat('d', 64), 99900, 13.8, 121.0, now(), 'x', now() - interval '8 days');
insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, created_at, status, contact_email, contact_phone, report)
values ('LR-TESTOLD2', repeat('e', 64), 99900, 13.8, 121.0, now(), 'x', now() - interval '25 months', 'ready', 'old@x.ph', '0917 000 1111', '{"verdict":"kept"}');
insert into results select 'a clean-up dry run counts and removes nothing',
  (select bool_and(not deleted) from public.retention_sweep(true))
  and exists (select 1 from public.report_orders where order_no = 'LR-TESTOLD1'), '';
select count(*) from public.retention_sweep(false);
insert into results select 'clean-up removes an unpaid order after 7 days', not exists (select 1 from public.report_orders where order_no = 'LR-TESTOLD1'), '';
insert into results select 'clean-up clears contact details after 24 months and keeps the report',
  (select contact_email is null and contact_phone is null and report->>'verdict' = 'kept' from public.report_orders where order_no = 'LR-TESTOLD2'), '';
insert into results select 'a recent paid order keeps its contact details',
  (select contact_email = 'ana@x.ph' from public.report_orders where order_no = 'LR-TEST0001'), '';

-- 7. The switch starts off ------------------------------------------------------------------------
insert into results select 'the page is off until the owner saves its settings',
  not exists (select 1 from public.site_settings where key = 'locationReport'), '';

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
