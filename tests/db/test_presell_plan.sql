\set ON_ERROR_STOP 1
-- The payment plan of a pre-selling unit and its papers (supabase/migrations/0029). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_user(uid text, mail text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', mail)::text, true); $$;
create or replace function pg_temp.outcome(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused'; when others then return 'error: ' || sqlerrm; end $$;
create temp table results(name text, ok boolean, detail text);
grant all on results to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
insert into public.presell_projects (id, name) values ('00000000-0000-0000-0000-0000000000b2', 'Plan Tower');
insert into public.presell_units (id, project_id, unit_no, price, status, reserved_for, client_email, reserved_at, total_contract_price, reservation_fee, downpayment_months, loan_percent) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b2', 'P1', 3500000, 'reserved', 'Ben Buyer', 'buyer@x.ph', '2026-12-31 07:00+08', 3500000, 25000, 7, 80),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b2', 'P2', 1200000, 'reserved', 'Olga Owner', '', '2026-12-31 07:00+08', 1200000, 0, 12, 50);

select pg_temp.as_user('77777777-7777-7777-7777-777777777777', 'admin@x.ph'); set local role authenticated;
insert into results select 'the plan is made: fee and seven months', public.generate_presell_schedule('00000000-0000-0000-0000-0000000000d1') = 8, '';
insert into results select 'reserved at 7 AM in the Philippines counts from that day', (select due_date from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and label = 'Reservation Fee') = '2026-12-31', '';
insert into results select 'every month keeps its last day', x = '2027-01-31,2027-02-28,2027-03-31,2027-04-30,2027-05-31,2027-06-30,2027-07-31', x from
  (select string_agg(due_date::text, ',' order by due_date) x from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and label like 'Equity%') t;
insert into results select 'the months add up to the down payment', x = 700000, x::text from
  (select sum(amount) x from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and label like 'Equity%') t;
update public.presell_payments set status = 'paid' where unit_id = '00000000-0000-0000-0000-0000000000d1' and label in ('Equity 1 of 7', 'Equity 2 of 7');
update public.presell_units set downpayment_months = 12 where id = '00000000-0000-0000-0000-0000000000d1';
select public.generate_presell_schedule('00000000-0000-0000-0000-0000000000d1');
insert into results select 'a longer plan after two payments still adds up', x = '700000.00 in 12', x from
  (select sum(amount) || ' in ' || count(*) x from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and label like 'Equity%') t;
insert into results select 'the two paid ones were kept', (select count(*) from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and status = 'paid' and amount = 100000) = 2, '';
update public.presell_units set downpayment_months = 2 where id = '00000000-0000-0000-0000-0000000000d1';
insert into results select 'fewer months than already paid is refused, in words', x like 'error: 2 payments of the down payment%', x from
  (select pg_temp.outcome($q$select public.generate_presell_schedule('00000000-0000-0000-0000-0000000000d1')$q$) x) t;
insert into results select 'and nothing was lost by the refusal', (select count(*) from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and label like 'Equity%') = 12, '';

update public.presell_units set loan_start_date = '2027-01-31', loan_term_years = 1, loan_rate_annual = 0 where id = '00000000-0000-0000-0000-0000000000d2';
insert into results select 'a loan without interest works', x = 'ran', x from (select pg_temp.outcome($q$select public.generate_presell_schedule('00000000-0000-0000-0000-0000000000d2')$q$) x) t;
insert into results select 'its months are the loan divided', x = '50000.00 on 2027-02-28', x from
  (select amount || ' on ' || due_date x from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d2' and label = 'Amortization 2 of 12') t;

-- the unit is made free and taken by somebody else: the first buyer's money stays apart
update public.presell_payments set label = 'Earlier buyer, ' || label, status = 'waived' where unit_id = '00000000-0000-0000-0000-0000000000d1' and status = 'paid';
delete from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and status = 'pending';
select public.generate_presell_schedule('00000000-0000-0000-0000-0000000000d1');
insert into results select 'the next buyer starts with a full plan', x = '700000.00 in 2', x from
  (select sum(amount) || ' in ' || count(*) x from public.presell_payments where unit_id = '00000000-0000-0000-0000-0000000000d1' and label like 'Equity%') t;

insert into results select 'a project can be ready to move in', x = 'ran', x from (select pg_temp.outcome($q$update public.presell_projects set status = 'ready_for_occupancy' where name = 'Plan Tower'$q$) x) t;
insert into results select 'and one can wait for its License to Sell', x = 'ran', x from (select pg_temp.outcome($q$insert into public.presell_projects (id, name, status) values ('00000000-0000-0000-0000-0000000000b3', 'Waiting Tower', 'draft')$q$) x) t;
insert into public.presell_units (project_id, unit_no, price) values ('00000000-0000-0000-0000-0000000000b3', 'W1', 900000);
insert into results select 'the office sees the waiting one', (select count(*) from public.presell_projects where name = 'Waiting Tower') = 1 and (select count(*) from public.presell_unit_board() where unit_no = 'W1') = 1, '';
insert into results select 'papers are saved', pg_temp.outcome($q$update public.presell_units set papers = '["Contract to Sell"]' where unit_no = 'P1'$q$) = 'ran', '';
insert into results select 'and read back', (select papers from public.presell_units where unit_no = 'P1') = '["Contract to Sell"]', '';
reset role;
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'brokera@x.ph'); set local role authenticated;
insert into results select 'a broker does not see a project that is still waiting', (select count(*) from public.presell_projects where name = 'Waiting Tower') + (select count(*) from public.presell_unit_board() where unit_no = 'W1') = 0, '';
insert into results select 'and still sees the others', (select count(*) from public.presell_projects where name = 'Plan Tower') = 1 and (select count(*) from public.presell_unit_board() where unit_no in ('P1', 'P2')) = 2, '';
insert into results select 'a broker cannot make a plan', x like 'error: Super Admin access required%', x from (select pg_temp.outcome($q$select public.generate_presell_schedule('00000000-0000-0000-0000-0000000000d1')$q$) x) t;
reset role;
insert into results select 'a visitor cannot call it', not has_function_privilege('anon', 'public.generate_presell_schedule(uuid)', 'execute'), '';

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
