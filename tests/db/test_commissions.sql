\set ON_ERROR_STOP 1
-- One shared record of commissions (supabase/migrations/0027). Rolls back.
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
update public.profiles set broker = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' where id = '11111111-1111-1111-1111-111111111111';
insert into public.broker_transactions (id, title, payload, broker_id, created_by) values
  ('cm-a', 'Closed by Alpha', '{"stage":"doas","price":5000000,"agentName":"Ana"}', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('cm-open', 'Not closed', '{"stage":"cts","price":1000000}', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('cm-void', 'Cancelled', '{"stage":"done","price":1000000,"voided":true}', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('cm-b', 'Closed by Beta', '{"stage":"done","price":2000000}', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

-- the broker of the sale
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'brokera@x.ph'); set local role authenticated;
insert into results select 'broker: approves their closed sale', pg_temp.outcome($q$select public.commission_move('cm-a', 'pending', 'approved', '{"price":5000000,"grossPct":3}')$q$) = 'ran', '';
insert into results select 'the approval says who, when and on what terms', approved_by_name = 'Broker Alpha' and approved_at is not null and terms ->> 'price' = '5000000' and jsonb_array_length(history) = 1, to_jsonb(p)::text from public.commission_payouts p where transaction_id = 'cm-a';
insert into results select 'broker: not before the deed is signed', pg_temp.outcome($q$select public.commission_move('cm-open', 'pending', 'approved', '{}')$q$) like 'error: The deed%', '';
insert into results select 'broker: not on a cancelled sale', pg_temp.outcome($q$select public.commission_move('cm-void', 'pending', 'approved', '{}')$q$) like 'error: This sale was cancelled%', '';
insert into results select 'broker: not another broker''s sale', pg_temp.outcome($q$select public.commission_move('cm-b', 'pending', 'approved', '{}')$q$) = 'refused', '';
insert into results select 'broker: no writing by hand', pg_temp.outcome($q$insert into public.commission_payouts (transaction_id, status) values ('cm-open', 'paid')$q$) = 'refused' and pg_temp.outcome($q$update public.commission_payouts set status = 'paid'$q$) = 'refused' and pg_temp.outcome($q$delete from public.commission_payouts$q$) = 'refused', '';
insert into results select 'broker: saves shares of their own', pg_temp.outcome('select public.commission_shares_save(5, 30, 60, 10, 10)') = 'ran', '';
insert into results select 'shares that do not add up to 100 are refused', pg_temp.outcome('select public.commission_shares_save(5, 30, 60, 20, 10)') like 'error:%commission_shares_total%', pg_temp.outcome('select public.commission_shares_save(5, 30, 60, 20, 10)');
reset role;

-- the office sees it and goes on with it
select pg_temp.as_user('77777777-7777-7777-7777-777777777777', 'admin@x.ph'); set local role authenticated;
insert into results select 'super admin: sees the broker''s approval', (select status from public.commission_payouts where transaction_id = 'cm-a') = 'approved', '';
insert into results select 'super admin: a stale page cannot approve twice, it shows the latest', (select (public.commission_move('cm-a', 'pending', 'approved', '{"price":1}')).terms ->> 'price') = '5000000', '';
insert into results select 'super admin: marks it paid', (select status || ':' || (paid_at is not null) || ':' || paid_by_name from public.commission_move('cm-a', 'approved', 'paid')) = 'paid:true:admin@x.ph', '';
insert into results select 'super admin: a change made in between is told', pg_temp.outcome($q$select public.commission_move('cm-a', 'approved', 'pending')$q$) like 'error: Someone else changed%', '';
insert into results select 'nothing goes straight to paid', pg_temp.outcome($q$select public.commission_move('cm-b', 'pending', 'paid', '{}')$q$) like 'error: A commission is approved first%', '';
insert into results select 'super admin: sets the office''s shares', (select scope from public.commission_shares_save(4, 40, 50, 10, 0)) = 'office', '';
insert into results select 'super admin: reads every row', (select count(*) from public.commission_shares) = 2, '';
insert into results select 'super admin: approves for the other broker', pg_temp.outcome($q$select public.commission_move('cm-b', 'pending', 'approved', '{"price":2000000}')$q$) = 'ran', '';
insert into results select 'the change log has it', (select count(*) from public.audit_events where event_type in ('commission_approved', 'commission_paid', 'commission_shares') and entity_id in ('cm-a', 'cm-b', 'office')) >= 3, '';
reset role;

-- back again: the payment, then the approval
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'brokera@x.ph'); set local role authenticated;
insert into results select 'broker: sees that the office paid it, and only their own sales', (select string_agg(transaction_id || ':' || status, ',') from public.commission_payouts) = 'cm-a:paid', '';
insert into results select 'broker: the office''s shares and their own', (select string_agg(gross_pct::text, ',' order by gross_pct) from public.commission_shares) = '4,5', '';
insert into results select 'broker: goes back to the office''s shares', (select scope || ':' || gross_pct from public.commission_shares_save(null, null, null, null, null)) = 'office:4', '';
insert into results select 'and their own are gone', (select string_agg(scope, ',') from public.commission_shares) = 'office', '';
insert into results select 'it was not paid yet: the payment goes, the approval stays', (select status || ':' || (paid_at is null) || ':' || approved_by_name from public.commission_move('cm-a', 'paid', 'approved')) = 'approved:true:Broker Alpha', '';
insert into results select 'taking the approval back empties it, the history stays', (select status || ':' || (approved_at is null) || ':' || terms::text || ':' || jsonb_array_length(history) from public.commission_move('cm-a', 'approved', 'pending')) = 'pending:true:{}:4', '';
reset role;

-- everyone else
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'brokerb@x.ph'); set local role authenticated;
insert into results select 'another broker: reads only their own sale and the office''s shares', (select string_agg(transaction_id, ',') from public.commission_payouts) = 'cm-b' and (select string_agg(scope, ',') from public.commission_shares) = 'office', '';
reset role;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'agent@x.ph'); set local role authenticated;
insert into results select 'agent: nothing to read or change', (select count(*) from public.commission_payouts) + (select count(*) from public.commission_shares) = 0 and pg_temp.outcome($q$select public.commission_move('cm-a', 'pending', 'approved', '{}')$q$) = 'refused' and pg_temp.outcome('select public.commission_shares_save(5, 30, 60, 10, 10)') = 'refused', '';
reset role;
select pg_temp.as_user('cccccccc-cccc-cccc-cccc-cccccccccccc', 'brokerc@x.ph'); set local role authenticated;
insert into results select 'a broker who is not approved yet: nothing', (select count(*) from public.commission_shares) = 0 and pg_temp.outcome('select public.commission_shares_save(5, 30, 60, 10, 10)') = 'refused', '';
reset role;
select set_config('request.jwt.claims', '', true); set local role anon;
insert into results select 'visitor: refused', pg_temp.outcome('select * from public.commission_payouts') = 'refused' and pg_temp.outcome('select * from public.commission_shares') = 'refused' and pg_temp.outcome($q$select public.commission_move('cm-a', 'pending', 'approved', '{}')$q$) = 'refused', '';
reset role;

-- a deleted sale takes its commission along
delete from public.broker_transactions where id = 'cm-a';
insert into results select 'a deleted sale leaves no commission behind', (select count(*) from public.commission_payouts where transaction_id = 'cm-a') = 0, '';

-- what was saved the old way is copied, the furthest state wins, and a second run changes nothing
delete from public.commission_payouts; delete from public.commission_shares;
insert into public.broker_transactions (id, title, payload, broker_id, created_by) values ('cm-a', 'Closed by Alpha', '{"stage":"done","price":5000000}', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.app_state (owner_id, payload) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '{"commission":{"settings":{"grossPct":5,"brokerShare":30,"agentShare":60,"referralShare":10},"payouts":[{"transactionId":"cm-a","status":"approved","approvedBy":"Broker Alpha","approvedAt":"2026-12-01T02:00:00Z","history":[{"to":"approved"}]},{"transactionId":"cm-b","status":"paid"},{"transactionId":"gone","status":"paid"}]}}'),
  ('77777777-7777-7777-7777-777777777777', '{"commission":{"settings":{"grossPct":3,"brokerShare":40,"agentShare":50,"referralShare":10},"payouts":[{"transactionId":"cm-a","status":"paid","approvedBy":"Office","approvedAt":"2026-12-02T02:00:00Z","paidBy":"Office","paidAt":"not a date"},{"transactionId":"cm-b","status":"pending"}]}}'),
  ('22222222-2222-2222-2222-222222222222', '{"commission":{"payouts":[{"transactionId":"cm-b","status":"paid"}]}}')
  on conflict (owner_id) do update set payload = excluded.payload;
\o /dev/null
\i supabase/migrations/0027_commissions.sql
\i supabase/migrations/0027_commissions.sql
\o
insert into results select 'old approvals are copied: the furthest state, only for sales they may approve', (select string_agg(transaction_id || ':' || status || ':' || approved_by_name || ':' || (paid_at is null), ',' order by transaction_id) from public.commission_payouts) = 'cm-a:paid:Office:true', (select string_agg(to_jsonb(p)::text, ',') from public.commission_payouts p);
insert into results select 'with the numbers that person was looking at', (select terms from public.commission_payouts where transaction_id = 'cm-a') @> '{"price":5000000,"grossPct":3,"agentShare":50,"withholdingPct":0}'::jsonb, (select terms::text from public.commission_payouts where transaction_id = 'cm-a');
insert into results select 'old shares are copied, the built-in ones are not', (select string_agg(scope || ':' || gross_pct, ',') from public.commission_shares) = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa:5', (select string_agg(scope || ':' || gross_pct, ',') from public.commission_shares);

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
