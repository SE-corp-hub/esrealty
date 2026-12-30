\set ON_ERROR_STOP 1
-- "See first": a free first result before payment (supabase/migrations/0026). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '', true); $$;
create or replace function pg_temp.outcome(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused'; when others then return 'error: ' || sqlerrm; end $$;
create temp table results(name text, ok boolean, detail text);
create temp table x(v text);
grant all on results, x to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.as_service();

-- Three orders: one paid, one that asked to see first, one that only waits for its payment.
insert into public.report_orders (id, order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, contact_email, status, paid_at, look_asked_at) values
  ('0b000000-0000-0000-0000-000000000001', 'LR-SEE00001', repeat('a', 64), 49900, 13.826, 121.003, now(), '2026-12-26', 'paid@x.ph', 'paid', now() - interval '1 minute', null),
  ('0b000000-0000-0000-0000-000000000002', 'LR-SEE00002', repeat('b', 64), 49900, 13.827, 121.003, now(), '2026-12-26', 'look@x.ph', 'awaiting_payment', null, now() - interval '5 minutes'),
  ('0b000000-0000-0000-0000-000000000003', 'LR-SEE00003', repeat('c', 64), 49900, 13.828, 121.003, now(), '2026-12-26', 'wait@x.ph', 'awaiting_payment', null, null);

-- 1. Only the service key --------------------------------------------------------------------------
set local role anon;
insert into x select pg_temp.outcome($q$select public.report_looks_today()$q$);
insert into x select pg_temp.outcome($q$select public.report_quick_save('0b000000-0000-0000-0000-000000000002', '{}'::jsonb, '{}'::jsonb)$q$);
insert into x select pg_temp.outcome($q$select count(*) from public.report_quick_claim(3)$q$);
reset role; select pg_temp.as_service();
insert into results select 'the public cannot call the see-first functions', (select count(*) = 3 and bool_and(v = 'refused') from x), (select string_agg(v, ', ') from x); delete from x;

-- 2. Who waits for the job, and in which order ------------------------------------------------------
insert into results select 'one that asked to see first waits for the job, one that only waits to pay does not', public.report_quick_waiting() = 2, public.report_quick_waiting()::text;
insert into results select 'the daily count knows one was asked for today', public.report_looks_today() = 1, public.report_looks_today()::text;
create temp table c1 as select * from public.report_quick_claim(1);
insert into results select 'the paid order is handed out first', (select count(*) = 1 and bool_and(order_no = 'LR-SEE00001' and look = false) from c1), (select string_agg(order_no, ',') from c1);
create temp table c2 as select * from public.report_quick_claim(3);
insert into results select 'then the one that asked to see first, marked as such', (select count(*) = 1 and bool_and(order_no = 'LR-SEE00002' and look = true and tries = 1) from c2), (select string_agg(order_no || ':' || look, ',') from c2);
insert into results select 'no name, email or number leaves the table with it', not exists (select 1 from information_schema.columns where table_name = 'c2' and column_name like 'contact%'), '';

-- 3. Saving ---------------------------------------------------------------------------------------
insert into results select 'an unpaid order cannot be saved without its teaser', public.report_quick_save('0b000000-0000-0000-0000-000000000002', '{"v":1}'::jsonb) = false
  and (select quick_report is null from public.report_orders where order_no = 'LR-SEE00002'), '';
insert into results select 'one that never asked cannot be saved at all', public.report_quick_save('0b000000-0000-0000-0000-000000000003', '{"v":1}'::jsonb, '{"v":1}'::jsonb) = false, '';
create temp table did1 as select public.report_quick_save('0b000000-0000-0000-0000-000000000002', '{"v":1,"about":{"quick":true}}'::jsonb, '{"v":1,"score":62}'::jsonb) as ok;
insert into results select 'with its teaser it is saved', (select ok from did1)
  and (select quick_report is not null and look_teaser ->> 'score' = '62' and quick_again = false and status = 'awaiting_payment' from public.report_orders where order_no = 'LR-SEE00002')
  and exists (select 1 from public.report_events where order_id = '0b000000-0000-0000-0000-000000000002' and kind = 'look_ready'), '';
insert into results select 'and not a second time', public.report_quick_save('0b000000-0000-0000-0000-000000000002', '{"v":2}'::jsonb, '{"v":2}'::jsonb) = false, '';
create temp table did2 as select public.report_quick_save('0b000000-0000-0000-0000-000000000001', '{"v":1}'::jsonb) as ok;
insert into results select 'the paid order is saved as before, with the two-argument call', (select ok from did2)
  and (select look_teaser is null and quick_again = false from public.report_orders where order_no = 'LR-SEE00001')
  and exists (select 1 from public.report_events where order_id = '0b000000-0000-0000-0000-000000000001' and kind = 'quick_ready'), '';
insert into results select 'nothing waits now', public.report_quick_waiting() = 0, '';

-- 4. Paid while the job was still counting it as unpaid: kept, and counted once more as a paid one ----
insert into public.report_orders (id, order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, contact_email, status, look_asked_at)
values ('0b000000-0000-0000-0000-000000000004', 'LR-SEE00004', repeat('d', 64), 49900, 13.829, 121.003, now(), '2026-12-26', 'mid@x.ph', 'awaiting_payment', now());
create temp table c3 as select * from public.report_quick_claim(3);
update public.report_orders set status = 'paid', paid_at = now() where order_no = 'LR-SEE00004';
create temp table did3 as select public.report_quick_save('0b000000-0000-0000-0000-000000000004', '{"v":1}'::jsonb, '{"v":1}'::jsonb) as ok;
insert into results select 'a count that ends after the payment is kept and asked for again', (select ok from did3)
  and (select quick_report is not null and quick_again and quick_tries = 0 and quick_claimed_at is null from public.report_orders where order_no = 'LR-SEE00004'), '';
create temp table c4 as select * from public.report_quick_claim(3);
insert into results select 'the second count is that of a paid order', (select count(*) = 1 and bool_and(order_no = 'LR-SEE00004' and look = false) from c4), '';
create temp table did4 as select public.report_quick_save('0b000000-0000-0000-0000-000000000004', '{"v":2}'::jsonb) as ok;
insert into results select 'and its save ends the asking', (select ok from did4)
  and (select quick_report ->> 'v' = '2' and quick_again = false from public.report_orders where order_no = 'LR-SEE00004'), '';

-- 5. One that cannot be counted: no alarm for staff, because nobody paid ------------------------------
insert into public.report_orders (id, order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, contact_email, status, look_asked_at)
values ('0b000000-0000-0000-0000-000000000005', 'LR-SEE00005', repeat('e', 64), 49900, 13.83, 121.003, now(), '2026-12-26', 'thin@x.ph', 'awaiting_payment', now());
create temp table c5 as select * from public.report_quick_claim(3);
create temp table did5 as select public.report_quick_skip('0b000000-0000-0000-0000-000000000005', 'The data is too thin') as ok;
insert into results select 'thin data on an unpaid order is noted without a notice to staff', (select ok from did5)
  and (select quick_note = 'The data is too thin' from public.report_orders where order_no = 'LR-SEE00005')
  and not exists (select 1 from public.notifications where title like '%LR-SEE00005%'), '';
-- The payment clears the note (the order service does), and then a failure is a paid order's failure.
update public.report_orders set status = 'paid', paid_at = now(), quick_note = null, quick_tries = 0, quick_claimed_at = null where order_no = 'LR-SEE00005';
create temp table c6 as select * from public.report_quick_claim(3);
create temp table did6 as select (select count(*) = 1 from c6) and public.report_quick_skip('0b000000-0000-0000-0000-000000000005', 'The data is too thin') as ok;
insert into results select 'after the payment the same failure reaches staff', (select ok from did6)
  and exists (select 1 from public.notifications where title = 'No quick report: LR-SEE00005'), '';

-- 6. Old asks and a job that was cut off -------------------------------------------------------------
insert into public.report_orders (id, order_no, link_hash, price_centavos, lat, lon, consent_at, notice_version, contact_email, status, look_asked_at, quick_tries, quick_claimed_at) values
  ('0b000000-0000-0000-0000-000000000006', 'LR-SEE00006', repeat('f', 64), 49900, 13.831, 121.003, now(), '2026-12-26', 'old@x.ph', 'awaiting_payment', now() - interval '2 days', 0, null),
  ('0b000000-0000-0000-0000-000000000007', 'LR-SEE00007', repeat('9', 64), 49900, 13.832, 121.003, now(), '2026-12-26', 'cut@x.ph', 'expired', now() - interval '1 hour', 2, now() - interval '20 minutes');
insert into results select 'an ask older than a day is not counted any more', public.report_quick_waiting() = 0, public.report_quick_waiting()::text;
insert into results select 'one cut off twice gets its note, again without a notice', (select quick_note = 'The automatic job was cut off twice' from public.report_orders where order_no = 'LR-SEE00007')
  and not exists (select 1 from public.notifications where title like '%LR-SEE00007%'), '';
insert into results select 'the daily count is by the Manila day', public.report_looks_today() = 4, public.report_looks_today()::text;

-- 7. The counter knows the new step, and still refuses an unknown one --------------------------------
insert into x select pg_temp.outcome($q$select public.report_funnel_hit('look')$q$);
insert into x select pg_temp.outcome($q$select public.report_funnel_hit('nonsense')$q$);
insert into results select 'the visit counter takes the new step and no unknown one', (select string_agg(left(v, 5), ',') = 'ran,error' from x), (select string_agg(v, ', ') from x); delete from x;

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
