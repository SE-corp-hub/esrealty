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
insert into results select 'a report over 600 KB is refused, and one with its pictures (450 KB) is not',
  pg_temp.outcome($q$update public.report_orders set report = jsonb_build_object('junk', repeat('a', 600001)) where order_no = 'LR-TEST0001'$q$) like 'error:%'
  and pg_temp.outcome($q$update public.report_orders set report = jsonb_build_object('junk', repeat('a', 450000)) where order_no = 'LR-TEST0001'$q$) = 'ran', '';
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

-- 5b. The quick report job ------------------------------------------------------------------------
update public.report_orders set status = 'paid', paid_at = now() where order_no = 'LR-TEST0001';
insert into results select 'a paid order waits for its quick report', public.report_quick_waiting() = 1, '';
select pg_temp.as_user('11111111-1111-1111-1111-111111111111'); set local role authenticated;
insert into x select pg_temp.outcome($q$select public.report_quick_waiting()$q$);
insert into x select pg_temp.outcome($q$select count(*) from public.report_quick_claim(3)$q$);
insert into x select pg_temp.outcome($q$select public.report_quick_save('0a000000-0000-0000-0000-000000000001', '{}'::jsonb)$q$);
insert into x select pg_temp.outcome($q$select public.report_quick_skip('0a000000-0000-0000-0000-000000000001', 'x')$q$);
reset role; select pg_temp.as_service();
insert into results select 'a signed-in user cannot call the quick report job', (select count(*) = 4 and bool_and(v = 'refused') from x where true), (select string_agg(v, ',') from x);
delete from x;
create temp table claim1 as select * from public.report_quick_claim(3);
insert into results select 'the job is handed the pin and the answers, and no contact details',
  (select count(*) = 1 and bool_and(order_no = 'LR-TEST0001' and tries = 1) from claim1)
  and not exists (select 1 from information_schema.columns where table_name = 'claim1' and column_name ~ 'contact|email|phone|link'), '';
insert into results select 'an order just handed out is not handed out again', (select count(*) = 0 from public.report_quick_claim(3)) and public.report_quick_waiting() = 0, '';
update public.report_orders set quick_claimed_at = now() - interval '11 minutes' where order_no = 'LR-TEST0001';
insert into results select 'a stuck try is handed out once more after ten minutes', (select count(*) = 1 and bool_and(tries = 2) from public.report_quick_claim(3)), '';
update public.report_orders set quick_claimed_at = now() - interval '11 minutes' where order_no = 'LR-TEST0001';
insert into results select 'and never a third time', (select count(*) = 0 from public.report_quick_claim(3)), '';
create temp table sv as select 1 as n, public.report_quick_save('0a000000-0000-0000-0000-000000000001', '{"v":1,"about":{"quick":true}}'::jsonb) as ok;
insert into sv select 2, public.report_quick_save('0a000000-0000-0000-0000-000000000001', '{"v":2}'::jsonb);
insert into results select 'the quick report is saved once',
  (select ok from sv where n = 1) and not (select ok from sv where n = 2)
  and (select quick_report->>'v' = '1' and quick_at is not null and status = 'paid' from public.report_orders where order_no = 'LR-TEST0001')
  and (select count(*) = 1 from public.report_events where order_id = '0a000000-0000-0000-0000-000000000001' and kind = 'quick_ready'), '';
insert into public.report_orders (id, order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, status, paid_at)
values ('0a000000-0000-0000-0000-000000000005', 'LR-TEST0005', repeat('f', 64), 99900, 13.8, 121.0, now(), 'x', 'paid', now());
create temp table sk as select 1 as n, public.report_quick_skip('0a000000-0000-0000-0000-000000000005', 'The data is too thin') as ok;
insert into sk select 2, public.report_quick_skip('0a000000-0000-0000-0000-000000000005', 'again');
insert into results select 'thin data is noted once and the Super Admin hears',
  (select ok from sk where n = 1) and not (select ok from sk where n = 2)
  and public.report_quick_waiting() = 0
  and exists (select 1 from public.notifications where title = 'No quick report: LR-TEST0005' and user_id = '77777777-7777-7777-7777-777777777777'), '';
update public.report_orders set quick_note = null, quick_tries = 0, quick_claimed_at = null where order_no = 'LR-TEST0005';
insert into public.site_settings (key, value) values ('locationReport', '{"enabled":true,"quick":false}'::jsonb);
insert into results select 'the job gets nothing while the owner has the quick report off', public.report_quick_waiting() = 0 and (select count(*) = 0 from public.report_quick_claim(3)), '';
delete from public.site_settings where key = 'locationReport';
insert into results select 'and gets the order again when it is back on', public.report_quick_waiting() = 1, '';

-- 5c. Shops that were corrected: counted again ----------------------------------------------------
create temp table ag as select 1 as n, public.report_quick_again('0a000000-0000-0000-0000-000000000001') as ok;
insert into results select 'a corrected shop puts the order in line again, and the first quick report stays',
  (select ok from ag where n = 1) and (select quick_again and quick_report->>'v' = '1' and quick_tries = 0 from public.report_orders where order_no = 'LR-TEST0001')
  and public.report_quick_waiting() = 2, '';
insert into ag select 2, public.report_quick_again('0a000000-0000-0000-0000-000000000001');
insert into results select 'a second correction before the job runs stands in the same place', (select ok from ag where n = 2) and (select quick_agains = 1 from public.report_orders where order_no = 'LR-TEST0001'), '';
insert into public.report_shop_checks (id, name, lat, lon, state, how) values ('1de5a404', 'Near and checked', 13.8265, 121.0035, 'closed', 'visit'), ('1de5a405', 'Too far', 13.86, 121.003, 'closed', 'visit');
insert into public.report_shop_checks (id, name, lat, lon, state, how, checked_on) values ('1de5a406', 'Checked long ago', 13.8265, 121.0035, 'closed', 'call', current_date - 200);
update public.report_orders set shops = '[{"id":"1de5a404","name":"Near and checked","state":"open"}]' where order_no = 'LR-TEST0001';
create temp table claim2 as select * from public.report_quick_claim(3);
insert into results select 'the job is handed the customer''s words and the office''s fresh checks nearby',
  (select shops->0->>'state' = 'open' and jsonb_array_length(checks) = 1 and checks->0->>'id' = '1de5a404' and checks->0->>'state' = 'closed' from claim2 where order_no = 'LR-TEST0001'), (select checks::text from claim2 where order_no = 'LR-TEST0001');
insert into ag select 3, public.report_quick_again('0a000000-0000-0000-0000-000000000001');
insert into results select 'a run that still counted the old answers cannot save them',
  (select ok from ag where n = 3) and not public.report_quick_save('0a000000-0000-0000-0000-000000000001', '{"v":9}'::jsonb)
  and (select quick_report->>'v' = '1' from public.report_orders where order_no = 'LR-TEST0001'), '';
create temp table claim3 as select * from public.report_quick_claim(3);
insert into sv select 3, public.report_quick_save('0a000000-0000-0000-0000-000000000001', '{"v":3}'::jsonb);
insert into results select 'the new count replaces the first quick report, once',
  (select ok from sv where n = 3) and not public.report_quick_save('0a000000-0000-0000-0000-000000000001', '{"v":4}'::jsonb)
  and (select quick_report->>'v' = '3' and not quick_again from public.report_orders where order_no = 'LR-TEST0001'), '';
insert into ag select 4, public.report_quick_again('0a000000-0000-0000-0000-000000000001');
create temp table sk2 as select public.report_quick_skip('0a000000-0000-0000-0000-000000000001', 'The automatic job failed twice') as ok;
insert into results select 'a second count that fails keeps the report the customer has, and the Super Admin hears',
  (select ok from ag where n = 4) and (select ok from sk2)
  and (select quick_report->>'v' = '3' and quick_note is null and not quick_again from public.report_orders where order_no = 'LR-TEST0001')
  and exists (select 1 from public.notifications where title = 'Count the shops by hand: LR-TEST0001'), '';
insert into ag select 5, public.report_quick_again('0a000000-0000-0000-0000-000000000001');
insert into results select 'one order is counted again three times at most', (select not ok from ag where n = 5), '';
-- A pin that was moved: the first report was about another spot, so it goes away, even after three recounts.
insert into ag select 6, public.report_quick_again('0a000000-0000-0000-0000-000000000001', true);
insert into results select 'a moved pin takes the old spot''s report away and is always counted again',
  (select ok from ag where n = 6) and (select quick_report is null and quick_at is null and quick_again and quick_asked_at is not null from public.report_orders where order_no = 'LR-TEST0001'), '';
update public.report_orders set quick_tries = 2, quick_claimed_at = now() - interval '11 minutes' where order_no = 'LR-TEST0001';
create temp table cut as select public.report_quick_waiting() as n;
insert into results select 'a job cut off half way twice: the order goes to a person, and the Super Admin hears',
  (select quick_note = 'The automatic job was cut off twice' and not quick_again from public.report_orders where order_no = 'LR-TEST0001')
  and exists (select 1 from public.notifications where title = 'No quick report: LR-TEST0001'), '';
insert into results select 'only known kinds of requests and refund states can be stored',
  pg_temp.outcome($q$update public.report_orders set asks = '{hello}' where order_no = 'LR-TEST0001'$q$) like 'error:%'
  and pg_temp.outcome($q$update public.report_orders set refund_state = 'maybe' where order_no = 'LR-TEST0001'$q$) like 'error:%', '';
insert into results select 'a shop''s check needs a real id, a place in the country and an answer',
  pg_temp.outcome($q$insert into public.report_shop_checks (id, name, lat, lon, state) values ('nope', 'x', 13.8, 121, 'open')$q$) like 'error:%'
  and pg_temp.outcome($q$insert into public.report_shop_checks (id, name, lat, lon, state) values ('1de5a409', 'x', 35, 139, 'open')$q$) like 'error:%'
  and pg_temp.outcome($q$insert into public.report_shop_checks (id, name, lat, lon, state) values ('1de5a409', 'x', 13.8, 121, 'maybe')$q$) like 'error:%', '';
select pg_temp.as_user('11111111-1111-1111-1111-111111111111'); set local role authenticated;
insert into x select pg_temp.outcome($q$select count(*) from public.report_shop_checks$q$);
insert into x select pg_temp.outcome($q$select public.report_quick_again('0a000000-0000-0000-0000-000000000001')$q$);
insert into x select pg_temp.outcome($q$select public.report_quick_again('0a000000-0000-0000-0000-000000000001', true)$q$);
insert into x select pg_temp.outcome($q$select public.report_shops_near(13.8, 121)$q$);
reset role; select pg_temp.as_service();
insert into results select 'a signed-in user can neither read the checks nor ask for a count', (select count(*) = 4 and bool_and(v = 'refused') from x), (select string_agg(v, ',') from x);
delete from x;
delete from public.report_orders where order_no = 'LR-TEST0005';
update public.report_orders set status = 'paid' where order_no = 'LR-TEST0001';

-- 6. Clean-up -------------------------------------------------------------------------------------
insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, created_at)
values ('LR-TESTOLD1', repeat('d', 64), 99900, 13.8, 121.0, now(), 'x', now() - interval '8 days');
insert into public.report_orders (order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, created_at, status, contact_email, contact_phone, report)
values ('LR-TESTOLD2', repeat('e', 64), 99900, 13.8, 121.0, now(), 'x', now() - interval '25 months', 'ready', 'old@x.ph', '0917 000 1111', '{"verdict":"kept"}');
update public.report_orders set facts = '{"other":"Call Ana at 0917 000 1111"}', question = 'I am Ana' where order_no = 'LR-TESTOLD2';
insert into public.report_events (order_id, kind, detail) select id, 'question', '{"text":"I am Ana, 0917 000 1111"}' from public.report_orders where order_no = 'LR-TESTOLD2';
insert into public.report_events (order_id, kind, detail) select id, 'question', '{"text":"Is there parking?"}' from public.report_orders where order_no = 'LR-TEST0001';
insert into results select 'a clean-up dry run counts and removes nothing',
  (select bool_and(not deleted) from public.retention_sweep(true))
  and exists (select 1 from public.report_orders where order_no = 'LR-TESTOLD1'), '';
select count(*) from public.retention_sweep(false);
insert into results select 'clean-up removes an unpaid order after 7 days', not exists (select 1 from public.report_orders where order_no = 'LR-TESTOLD1'), '';
insert into results select 'clean-up clears contact details after 24 months and keeps the report',
  (select contact_email is null and contact_phone is null and report->>'verdict' = 'kept' from public.report_orders where order_no = 'LR-TESTOLD2'), '';
insert into results select 'the customer''s own words go too: extra answers, question and history',
  (select question is null and facts = '{}' from public.report_orders where order_no = 'LR-TESTOLD2')
  and not exists (select 1 from public.report_events where detail::text like '%0917 000 1111%')
  and exists (select 1 from public.report_events where detail->>'text' = 'Is there parking?'), '';
insert into results select 'a recent paid order keeps its contact details',
  (select contact_email = 'ana@x.ph' from public.report_orders where order_no = 'LR-TEST0001'), '';

-- 7. The switch starts off ------------------------------------------------------------------------
insert into results select 'the page is off until the owner saves its settings',
  not exists (select 1 from public.site_settings where key = 'locationReport'), '';

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
