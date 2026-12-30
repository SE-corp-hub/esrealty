\set ON_ERROR_STOP 1
-- Partner emails, Super Admin shares, and buyers' names on units (supabase/migrations/0025). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_user(uid text, mail text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', mail)::text, true); $$;
create or replace function pg_temp.outcome(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused'; when others then return 'error: ' || sqlerrm; end $$;
create temp table results(name text, ok boolean, detail text);
grant all on results to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
insert into public.shared_listings (id, owner_id, title, is_published) values ('pb-l1', '77777777-7777-7777-7777-777777777777', 'Office listing', true), ('pb-l2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alpha listing', true);
insert into public.presell_projects (id, name) values ('00000000-0000-0000-0000-0000000000a2', 'Tower Two');
insert into public.presell_units (id, project_id, unit_no, status, reserved_for, reserved_by, client_email, notes) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2', 'A1', 'reserved', 'Ben Buyer', '22222222-2222-2222-2222-222222222222', '', 'wants parking'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', 'A2', 'reserved', 'Olga Owner', null, 'Owner@x.ph', 'call after 5'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a2', 'A3', 'available', '', null, '', '');
insert into public.presell_payments (unit_id, due_date, label, amount) values
  ('00000000-0000-0000-0000-0000000000c1', '2026-12-01', 'Equity 1', 1), ('00000000-0000-0000-0000-0000000000c2', '2026-12-01', 'Equity 1', 1);

-- 1 and 2. Shared deals
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'brokera@x.ph'); set local role authenticated;
insert into results select 'broker: the partner list has emails, without themselves or pending people',
  (select string_agg(email, ',' order by email) from public.list_cobroke_partners()) = 'agent@x.ph,brokerb@x.ph', (select string_agg(email, ',' order by email) from public.list_cobroke_partners());
insert into results select 'broker: still shares their own listing', pg_temp.outcome($q$insert into public.cobroke_agreements (listing_id, listing_broker_id, partner_email) values ('pb-l2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'brokerb@x.ph')$q$) = 'ran', '';
insert into results select 'broker: not in another person''s name', pg_temp.outcome($q$insert into public.cobroke_agreements (listing_id, listing_broker_id, partner_email) values ('pb-l1', '77777777-7777-7777-7777-777777777777', 'brokerb@x.ph')$q$) = 'refused', '';
reset role;
select pg_temp.as_user('77777777-7777-7777-7777-777777777777', 'admin@x.ph'); set local role authenticated;
insert into results select 'super admin: sees the partner list', (select count(*) from public.list_cobroke_partners()) = 3, '';
insert into results select 'super admin: shares a listing', pg_temp.outcome($q$insert into public.cobroke_agreements (listing_id, listing_broker_id, partner_email) values ('pb-l1', '77777777-7777-7777-7777-777777777777', 'brokerb@x.ph')$q$) = 'ran', '';
insert into results select 'super admin: reads every unit with its buyer', (select count(*) from public.presell_units where project_id = '00000000-0000-0000-0000-0000000000a2' and (reserved_for <> '' or status = 'available')) = 3, '';
insert into results select 'super admin: saves a buyer''s email', pg_temp.outcome($q$update public.presell_units set client_email = 'x@x.ph' where unit_no = 'A3'$q$) = 'ran', '';
reset role;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222', 'buyer@x.ph'); set local role authenticated;
insert into results select 'buyer: no partner list', pg_temp.outcome('select * from public.list_cobroke_partners()') like 'error: Approved publishers only%', '';
insert into results select 'buyer: cannot share a listing', pg_temp.outcome($q$insert into public.cobroke_agreements (listing_id, listing_broker_id, partner_email) values ('pb-l1', '22222222-2222-2222-2222-222222222222', 'brokerb@x.ph')$q$) = 'refused', '';

-- 3 and 4. Units
insert into results select 'buyer: reads only their own unit row', (select string_agg(unit_no, ',') from public.presell_units) = 'A1', '';
insert into results select 'buyer: the board shows every unit and marks their own', (select string_agg(unit_no || ':' || status || ':' || (reserved_by is not null), ',' order by unit_no) from public.presell_unit_board() where project_id = '00000000-0000-0000-0000-0000000000a2') = 'A1:reserved:true,A2:reserved:false,A3:available:false', '';
insert into results select 'buyer: cannot change a unit', pg_temp.outcome($q$update public.presell_units set status = 'sold' where unit_no = 'A3'$q$) = 'ran' and (select status from public.presell_unit_board() where unit_no = 'A3') = 'available', '';
reset role;
select pg_temp.as_user('55555555-5555-5555-5555-555555555555', 'owner@x.ph'); set local role authenticated;
insert into results select 'a buyer found by email reads their unit', (select string_agg(unit_no, ',') from public.presell_units) = 'A2', '';
insert into results select 'and its payments, not the others', (select count(*) from public.presell_payments) = 1, '';
reset role;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'agent@x.ph'); set local role authenticated;
insert into results select 'agent: no buyer names', (select count(*) from public.presell_units) = 0, '';
insert into results select 'agent: sees the board', (select count(*) from public.presell_unit_board() where project_id = '00000000-0000-0000-0000-0000000000a2') = 3, '';
reset role;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333', 'pending@x.ph'); set local role authenticated;
insert into results select 'pending account: no units at all', (select count(*) from public.presell_unit_board()) + (select count(*) from public.presell_units) = 0, '';
reset role;
select set_config('request.jwt.claims', '', true); set local role anon;
insert into results select 'visitor: no units, no partner list', pg_temp.outcome('select * from public.presell_unit_board()') = 'refused' and pg_temp.outcome('select * from public.list_cobroke_partners()') = 'refused' and (select count(*) from public.presell_units) = 0, '';
reset role;

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
