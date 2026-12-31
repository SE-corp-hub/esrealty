\set ON_ERROR_STOP 1
-- Rentals: the tenant and the owner are told what the office did
-- (supabase/migrations/0028_rental_alerts.sql). Runs inside one transaction and rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_user(uid text, em text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', em)::text, true); $$;
create or replace function pg_temp.notices(uid text, t text) returns int language sql security definer as $$
  select count(*)::int from public.notifications where user_id = uid::uuid and title = t; $$;
create or replace function pg_temp.body(uid text, t text) returns text language sql security definer as $$
  select coalesce((select body from public.notifications where user_id = uid::uuid and title = t order by created_at desc limit 1), ''); $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
create temp table results(name text, ok boolean, detail text);
create temp table ids(k text primary key, v text);
grant all on results, ids to authenticated, anon;

-- The sample data already holds a paid payment, so count from here.
insert into ids select 'base', pg_temp.notices('55555555-5555-5555-5555-555555555555', 'Rent came in for House A')::text;

-- Tenant One sends a payment and asks for a repair; the office is told where to look.
set local role authenticated;
select pg_temp.as_user('66666666-6666-6666-6666-666666666666','tenant@x.ph');
insert into ids select 'sent', public.pms_tenant_send_payment('l-1', 10000, (now() at time zone 'Asia/Manila')::date, '2026-11', 'GCash', 'REF 1', '') ->> 'id';
insert into ids select 'bad', public.pms_tenant_send_payment('l-1', 5000, (now() at time zone 'Asia/Manila')::date, '2026-12', 'GCash', 'REF 2', '') ->> 'id';
insert into ids select 'fix', public.pms_tenant_request_repair('l-1', 'Leaking faucet', 'Kitchen', 'Plumbing') ->> 'id';
insert into results select 'office: the payment notice names the new menu', pg_temp.body('77777777-7777-7777-7777-777777777777', 'Payment sent by a tenant') like '%Properties, Rentals, Rent.' , pg_temp.body('77777777-7777-7777-7777-777777777777', 'Payment sent by a tenant');
insert into results select 'office: the repair notice names the new menu', pg_temp.body('77777777-7777-7777-7777-777777777777', 'Repair request from a tenant') like '%Properties, Rentals, Repairs.', pg_temp.body('77777777-7777-7777-7777-777777777777', 'Repair request from a tenant');
insert into results select 'tenant: no notice yet while the office is checking', pg_temp.notices('66666666-6666-6666-6666-666666666666', 'Your payment was confirmed') = 0, '';
insert into results select 'owner: no notice for money that is not confirmed', pg_temp.notices('55555555-5555-5555-5555-555555555555', 'Rent came in for House A') = (select v::int from ids where k = 'base'), '';

-- The office confirms one and does not accept the other.
select pg_temp.as_user('77777777-7777-7777-7777-777777777777','admin@x.ph');
update public.pms_payments set data = data || '{"status":"paid"}' where id = (select v from ids where k = 'sent');
insert into results select 'tenant: told that the payment was confirmed, with the amount and the receipt', pg_temp.notices('66666666-6666-6666-6666-666666666666', 'Your payment was confirmed') = 1
  and pg_temp.body('66666666-6666-6666-6666-666666666666', 'Your payment was confirmed') like '₱10,000 is now counted as paid. Receipt AR-%', pg_temp.body('66666666-6666-6666-6666-666666666666', 'Your payment was confirmed');
insert into results select 'owner: told that rent came in, from whom', pg_temp.notices('55555555-5555-5555-5555-555555555555', 'Rent came in for House A') = (select v::int from ids where k = 'base') + 1
  and pg_temp.body('55555555-5555-5555-5555-555555555555', 'Rent came in for House A') like '₱10,000 from Tenant One.%', pg_temp.body('55555555-5555-5555-5555-555555555555', 'Rent came in for House A');
update public.pms_payments set data = data || '{"status":"rejected","reject_reason":"No such transfer"}' where id = (select v from ids where k = 'bad');
insert into results select 'tenant: told that a payment was not accepted, with the reason', pg_temp.body('66666666-6666-6666-6666-666666666666', 'Your payment was not accepted') like '₱5,000 was not counted: No such transfer.%', pg_temp.body('66666666-6666-6666-6666-666666666666', 'Your payment was not accepted');
update public.pms_payments set data = data || '{"notes":"checked"}' where id = (select v from ids where k = 'sent');
insert into results select 'a later edit of a paid payment sends nothing more', pg_temp.notices('66666666-6666-6666-6666-666666666666', 'Your payment was confirmed') = 1 and pg_temp.notices('55555555-5555-5555-5555-555555555555', 'Rent came in for House A') = (select v::int from ids where k = 'base') + 1, '';

-- A payment the office records itself: the owner is told, the tenant is not.
insert into public.pms_payments (id, data, lease_id, property_id, tenant_id) values ('pay-n1', '{"amount":20000,"status":"paid","date":"2026-12-05"}', 'l-2', 'p-2', 't-2');
insert into results select 'tenant: no notice for a payment the office recorded', pg_temp.notices('88888888-8888-8888-8888-888888888888', 'Your payment was confirmed') = 0, '';
insert into results select 'owner without a login: nothing is sent, the save works', (select count(*) from public.pms_payments where id = 'pay-n1') = 1, '';
insert into public.pms_payments (id, data, lease_id, property_id, tenant_id) values ('pay-n2', '{"amount":420,"status":"paid","date":"2026-12-06","charge_id":"c-1"}', 'l-1', 'p-1', 't-1');
insert into results select 'owner: a paid charge is named as a charge', pg_temp.notices('55555555-5555-5555-5555-555555555555', 'A charge was paid for House A') = 1, '';
insert into public.pms_payments (id, data, lease_id, property_id, tenant_id) values ('pay-n3', '{"amount":"abc","status":"paid","date":"2026-12-07"}', 'l-1', 'p-1', 't-1');
insert into results select 'a strange amount never stops the save', (select count(*) from public.pms_payments where id = 'pay-n3') = 1, '';

-- Repairs: the tenant follows the work.
update public.pms_maintenance set data = data || '{"status":"in progress"}' where id = (select v from ids where k = 'fix');
insert into results select 'tenant: told that the repair is being fixed', pg_temp.body('66666666-6666-6666-6666-666666666666', 'Your repair is being fixed') like 'Leaking faucet.%', '';
update public.pms_maintenance set data = data || '{"status":"completed","cost":500}' where id = (select v from ids where k = 'fix');
insert into results select 'tenant: told that the repair is fixed', pg_temp.notices('66666666-6666-6666-6666-666666666666', 'Your repair is fixed') = 1, '';
update public.pms_maintenance set data = data || '{"status":"completed","cost":700}' where id = (select v from ids where k = 'fix');
insert into results select 'a later edit of the repair sends nothing more', pg_temp.notices('66666666-6666-6666-6666-666666666666', 'Your repair is fixed') = 1, '';
update public.pms_maintenance set data = data || '{"status":"in progress"}' where id = 'm-1';
insert into results select 'a repair the office added itself sends the tenant nothing', pg_temp.notices('66666666-6666-6666-6666-666666666666', 'Your repair is being fixed') = 1, '';

-- Nobody can call the helpers directly.
insert into results select 'the notice functions are not callable by users', not has_function_privilege('authenticated', 'public.pms_payment_notices()', 'execute') and not has_function_privilege('anon', 'public.pms_repair_notices()', 'execute') and not has_function_privilege('authenticated', 'public.pms_peso(text)', 'execute'), '';
reset role;

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
