\set ON_ERROR_STOP 1
-- From the website to the right broker (supabase/migrations/0033). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.fails(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused: ' || sqlerrm; when others then return 'error: ' || sqlerrm; end $$;
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.nobody() returns void language sql as $$ select set_config('request.jwt.claims', '', true); $$;
create or replace function pg_temp.told(who text, t text) returns boolean language sql security definer as $$
  select exists (select 1 from public.notifications where user_id = who::uuid and title like t) $$;
create or replace function pg_temp.lead(p text) returns public.crm_leads language sql security definer as $$ select * from public.crm_leads where id = p $$;
-- The website saves a customer: nobody is signed in.
create or replace function pg_temp.web(p_id text, p jsonb, p_to text default null) returns void language plpgsql security definer as $$
declare was text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', '', true);
  insert into public.crm_leads (id, ref, name, payload, created_by, assigned_to_id) values (p_id, upper(p_id), initcap(p_id), '{"status":"new"}'::jsonb || p, '77777777-7777-7777-7777-777777777777', p_to::uuid);
  perform set_config('request.jwt.claims', coalesce(was, ''), true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
create temp table results(name text, ok boolean, detail text);
grant all on results to authenticated, anon;

\set ADMIN '''77777777-7777-7777-7777-777777777777'''
\set ALPHA '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set BETA '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
\set MARIA '''11111111-1111-1111-1111-111111111111'''
\set JOEL '''12121212-1212-1212-1212-121212121212'''
\set RICO '''13131313-1313-1313-1313-131313131313'''
\set NEWA '''14141414-1414-1414-1414-141414141414'''
insert into auth.users (id, email, raw_user_meta_data, created_at) values (:JOEL, 'joel@x.ph', '{}', now()), (:RICO, 'rico@x.ph', '{}', now());
update public.profiles set full_name = 'Maria Santos', broker = :ALPHA where id = :MARIA;
update public.profiles set full_name = 'Joel Ramos', role = 'agent', registration_status = 'approved', broker = :ALPHA where id = :JOEL;
update public.profiles set full_name = 'Rico Tan', role = 'agent', registration_status = 'approved', broker = :BETA where id = :RICO;
update public.profiles set full_name = 'The Office' where id = :ADMIN;
delete from public.notifications;

-- 1. One broker on every listing -------------------------------------------------------------------------------
insert into public.shared_listings (id, owner_id, title, city, is_published) values
  ('l-alpha', :ALPHA, 'House of Alpha', 'Lipa City', true), ('l-maria', :MARIA, 'Lot of Maria', 'Lipa City', true),
  ('l-office', :ADMIN, 'Office house', 'Malvar', true), ('l-office2', :ADMIN, 'Office lot', 'Malvar', true), ('l-beta', :BETA, 'House of Beta', 'Malvar', true);
insert into results select 'a broker handles their own listing', (select broker_id from public.shared_listings where id = 'l-alpha') = :ALPHA, '';
insert into results select 'an agent''s listing is handled by their broker', (select broker_id from public.shared_listings where id = 'l-maria') = :ALPHA, '';
insert into results select 'a listing of the office has no broker yet', (select broker_id is null from public.shared_listings where id = 'l-office'), '';
insert into results select '"Listed by" names the agent, and the broker over them', (select agent_name = 'Maria Santos' and broker_name = 'Broker Alpha' and named_id = :MARIA from public.public_listing_catalog where id = 'l-maria'), '';
insert into results select 'and never the office''s own account', (select agent_name is null and named_id is null from public.public_listing_catalog where id = 'l-office'), '';

-- 2. The one rule for every form -------------------------------------------------------------------------------
select pg_temp.web('w-alpha', '{"source":"listing","listingId":"l-alpha","listingTitle":"House of Alpha","phone":"0917 000 0001"}', :ALPHA);
insert into results select 'an inquiry on a broker''s listing goes to that broker, who still has to accept', (select assigned_to_id = :ALPHA and broker_id = :ALPHA and flow = 'sent' and due_at > now() and from_site from pg_temp.lead('w-alpha')), '';
insert into results select 'the broker hears until when', exists (select 1 from public.notifications where user_id = :ALPHA and title = 'New lead for you: W-Alpha' and body like 'About House of Alpha. Accept it before %'), (select body from public.notifications where user_id = :ALPHA limit 1);
select pg_temp.web('w-maria', '{"source":"listing","listingId":"l-maria","listingTitle":"Lot of Maria","phone":"0917 000 0002"}', :MARIA);
insert into results select 'an inquiry on an agent''s listing goes to the broker, with that agent as the first choice', (select assigned_to_id = :ALPHA and first_choice = :MARIA from pg_temp.lead('w-maria')), '';
insert into results select 'and the agent is not told yet', not pg_temp.told(:MARIA, '%'), '';
select pg_temp.web('w-office', '{"source":"listing","listingId":"l-office","listingTitle":"Office house","phone":"0917 000 0003"}', :ADMIN);
insert into results select 'a listing without a broker: the office, with the reason', (select assigned_to_id is null and flow = 'office' and flow_why = 'This listing has no broker yet.' from pg_temp.lead('w-office')), (select flow_why from pg_temp.lead('w-office'));
insert into results select 'the office is told to send it', exists (select 1 from public.notifications where user_id = :ADMIN and title = 'New lead: W-Office' and body like '%Send it to a broker.'), '';
select pg_temp.web('w-page', jsonb_build_object('source', 'agent page', 'agentPageId', :MARIA, 'phone', '0917 000 0004'), :MARIA);
insert into results select 'a message on an agent''s page goes to that agent, and their broker is told', (select assigned_to_id = :MARIA and broker_id = :ALPHA and flow = 'given' from pg_temp.lead('w-page')) and pg_temp.told(:MARIA, 'New lead for you: W-Page') and pg_temp.told(:ALPHA, 'New lead for Maria Santos: W-Page'), '';
select pg_temp.web('w-advice', jsonb_build_object('source', 'website', 'channel', 'broker-consultation', 'phone', '0917 000 0005'), :MARIA);
insert into results select 'advice from a broker never lands with a salesperson', (select assigned_to_id = :ALPHA and first_choice is null from pg_temp.lead('w-advice')), '';
select pg_temp.web('w-known', '{"source":"website","phone":"+63 917 000 0002"}');
insert into results select 'a customer we know goes to the broker who has them', (select assigned_to_id = :ALPHA and payload ->> 'possibleDuplicateOf' = 'w-maria' from pg_temp.lead('w-known')), '';
select pg_temp.web('w-both', '{"source":"listing","listingId":"l-beta","listingTitle":"House of Beta","phone":"0917 000 0001"}');
insert into results select 'the listing comes first: another broker''s listing goes to that broker', (select assigned_to_id = :BETA from pg_temp.lead('w-both')), '';
insert into results select 'who does not read whose customer it is', (select payload ->> 'possibleDuplicateOf' is null and payload::text not like '%W-ALPHA%' from pg_temp.lead('w-both')), '';
insert into results select 'the office does', exists (select 1 from public.lead_handovers where lead_id = 'w-both' and kind = 'same_customer' and note like 'Same phone or email as W-ALPHA, who is with Broker Alpha.'), (select string_agg(note, '|') from public.lead_handovers where lead_id = 'w-both');
select pg_temp.web('w-new', '{"source":"website","phone":"0917 000 0009"}');
insert into results select 'a general message with nobody to send it to waits at the office', (select flow = 'office' and assigned_to_id is null from pg_temp.lead('w-new')), '';
insert into public.site_settings (key, value, is_public) values ('leadRouting', jsonb_build_object('enabled', true, 'brokers', jsonb_build_array(:ALPHA, :BETA), 'next', 1, 'towns', jsonb_build_object('malvar', jsonb_build_array(:BETA))), false) on conflict (key) do update set value = excluded.value;
select pg_temp.web('w-town', '{"source":"listing","listingId":"l-office","phone":"0917 000 0010"}');
insert into results select 'a listing without a broker follows the town rule of its town', (select assigned_to_id = :BETA from pg_temp.lead('w-town')), '';
select pg_temp.web('w-turn', '{"source":"facebook","phone":"0917 000 0011"}', :ADMIN);
insert into results select 'any other form: brokers in turn', (select assigned_to_id = :BETA from pg_temp.lead('w-turn')) and (select (value ->> 'next')::int = 2 from public.site_settings where key = 'leadRouting'), '';
update public.site_settings set value = '{"enabled": false}' where key = 'leadRouting';

-- 3. Nobody but the right team ---------------------------------------------------------------------------------
select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'the agent does not see an inquiry the broker still holds', (select count(*) from public.crm_leads where id = 'w-maria') = 0, '';
reset role; select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'a broker sees what the team has', (select count(*) from public.crm_leads where id in ('w-alpha', 'w-maria', 'w-page')) = 3, '';
insert into results select 'and nothing of another broker or the office', (select count(*) from public.crm_leads where id in ('w-both', 'w-new', 'w-office')) = 0, '';
delete from public.crm_leads where id = 'w-alpha';
insert into results select 'a broker cannot delete a customer from the website', (select count(*) from public.crm_leads where id = 'w-alpha') = 1, '';
update public.crm_leads set assigned_to_id = :BETA, broker_id = :BETA, flow = 'working', payload = payload || jsonb_build_object('assignedToId', :BETA, 'assignedTo', 'Broker Beta', 'notes', 'Called twice') where id = 'w-alpha';
insert into results select 'saving a customer never moves them, and the rest is saved', (select assigned_to_id = :ALPHA and broker_id = :ALPHA and flow = 'sent' and payload ->> 'assignedTo' = 'Broker Alpha' and payload ->> 'notes' = 'Called twice' from pg_temp.lead('w-alpha')), '';
insert into results select 'a broker cannot pass a customer to another broker', pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-alpha', :BETA)) like 'refused: You can give a customer to your own agents only%', pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-alpha', :BETA));
insert into results select 'nor to another broker''s agent', pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-alpha', :RICO)) like 'refused: You can give a customer to your own agents only%', '';
insert into results select 'nor touch somebody else''s', pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-both', :MARIA)) like 'refused: This customer is not with your team%', '';
reset role; select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'an agent cannot take a customer', pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-alpha', :MARIA)) like 'refused%', '';
insert into results select 'or accept one for the broker', pg_temp.fails('select public.lead_accept(''w-alpha'')') like 'refused%', '';
insert into results select 'the database functions behind it are closed to the app', pg_temp.fails(format('select public.lead_move(%L, %L, null, ''sent'', '''')', 'w-alpha', :MARIA)) like 'refused%' and pg_temp.fails('select public.lead_flow_sweep()') like 'refused%' and pg_temp.fails('select * from public.lead_handovers') like 'refused%', '';

-- 4. Accept, give, call, send back -----------------------------------------------------------------------------
reset role; select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'accepting starts the time for the first call', (select r ->> 'flow' = 'accepted' and r ->> 'due_at' is not null and r ->> 'accepted_at' is not null from public.lead_accept('w-alpha') r), '';
insert into results select 'the broker gives a customer to an agent', (select r ->> 'flow' = 'given' and r ->> 'assigned_to_id' = :MARIA from public.lead_send('w-maria', :MARIA, 'She knows the road') r), '';
reset role;
insert into results select 'the agent is told until when to call', exists (select 1 from public.notifications where user_id = :MARIA and title = 'Lead assigned to you: W-Maria' and body like 'About Lot of Maria. She knows the road. Call them before %'), (select string_agg(body, ' | ') from public.notifications where user_id = :MARIA);
select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'now the agent sees them', (select count(*) from public.crm_leads where id = 'w-maria') = 1, '';
update public.crm_leads set payload = payload || '{"status":"contacted"}' where id = 'w-maria';
insert into results select 'the first call ends the clock', (select flow = 'working' and due_at is null and first_contacted_by = :MARIA from pg_temp.lead('w-maria')), (select flow from pg_temp.lead('w-maria'));
insert into results select 'the history says who had them', (select jsonb_agg(h ->> 'kind') from jsonb_array_elements(public.lead_history('w-maria')) h) = '["sent", "given", "called"]', public.lead_history('w-maria')::text;
insert into results select 'an agent gives a customer back to the broker', (select r ->> 'assigned_to_id' = :ALPHA and r ->> 'flow' = 'accepted' from public.lead_return('w-page', 'busy', 'On the road') r), '';
insert into results select 'and does not see them any more', (select count(*) from public.crm_leads where id = 'w-page') = 0, '';
reset role; select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'the broker hears who gave them back, and why', exists (select 1 from public.notifications where title like 'Maria Santos gave back %' and body like '%I cannot take them now. On the road. Call them before %'), (select string_agg(title || ': ' || body, ' | ') from public.notifications);
insert into results select 'sending back needs a reason', pg_temp.fails('select public.lead_return(''w-advice'', '''')') = 'error: Say why you send it back.' and pg_temp.fails('select public.lead_return(''w-advice'', ''other'')') = 'error: Write the reason in a few words.', '';
select public.lead_return('w-advice', 'area', 'Too far');
insert into results select 'what is sent back leaves the broker', (select count(*) from public.crm_leads where id = 'w-advice') = 0, '';
reset role;
insert into results select 'and waits at the office with the reason', (select flow = 'office' and flow_why = 'Not my town or kind of property. Too far' and assigned_to_id is null and broker_id is null from pg_temp.lead('w-advice')) and pg_temp.told(:ADMIN, 'Sent back to you: W-Advice'), (select flow_why from pg_temp.lead('w-advice'));
select pg_temp.as_user(:ALPHA); set local role authenticated;
select public.lead_return('w-known', 'not_real', 'Wrong number');
insert into results select 'not a real customer: closed on the spot, and the office can still look', (select assigned_to_id = :ALPHA and flow = 'working' and payload ->> 'status' = 'lost' and payload ->> 'lostReason' = 'not-real' from pg_temp.lead('w-known')), '';

-- 5. The office moves a customer -------------------------------------------------------------------------------
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
insert into results select 'the office sends to a broker, never straight to an agent', pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-new', :MARIA)) like 'error: Choose a broker.%', '';
select public.lead_send('w-new', :BETA, 'Please call today');
insert into results select 'one tap sends a waiting one to a broker', (select assigned_to_id = :BETA and flow = 'sent' and flow_why = 'Please call today' from pg_temp.lead('w-new')), '';
select public.lead_send('w-alpha', :BETA);
reset role;
insert into results select 'the broker who had them before is told they moved', pg_temp.told(:ALPHA, 'W-Alpha was moved by our office'), '';
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'and that team cannot open, change or take them back any more', (select count(*) from public.crm_leads where id = 'w-alpha') = 0 and pg_temp.fails(format('select public.lead_send(%L, %L)', 'w-alpha', :ALPHA)) like 'refused%' and pg_temp.fails('select public.lead_history(''w-alpha'')') like 'refused%', '';
update public.crm_leads set payload = payload || '{"notes":"mine"}' where id = 'w-alpha';
reset role;
insert into results select 'not even by an old copy left open', (select payload ->> 'notes' = 'Called twice' from pg_temp.lead('w-alpha')), '';
select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'the new broker does not read who had them before', public.lead_history('w-alpha')::text not like '%Alpha%', public.lead_history('w-alpha')::text;
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
insert into results select 'the office reads all of it', public.lead_history('w-alpha')::text like '%Broker Alpha%' and public.lead_history('w-alpha')::text like '%Broker Beta%', '';
insert into results select 'the office can keep one', (select r ->> 'flow' = 'accepted' and r ->> 'assigned_to_id' = :ADMIN and r ->> 'due_at' is null from public.lead_send('w-office', :ADMIN) r), '';
select pg_temp.web('m-1', '{"source":"website","phone":"0918 000 0001"}'); select pg_temp.web('m-2', '{"source":"website","phone":"0918 000 0002"}');
insert into results select 'several at once make one alert', jsonb_array_length(public.lead_send_many(array['m-1', 'm-2'], :BETA)) = 2, '';
reset role;
insert into results select '(one)', pg_temp.told(:BETA, '2 customers for you') and not pg_temp.told(:BETA, '%M-1%') and not pg_temp.told(:BETA, '%M-2%'), '';

-- 6. Listings of the office get a broker -----------------------------------------------------------------------
select pg_temp.web('w-wait', '{"source":"listing","listingId":"l-office2","listingTitle":"Office lot","phone":"0918 000 0003"}');
insert into public.listing_inquiries (listing_id, full_name, phone, message, consent_at, source, crm_lead_id) values ('l-office2', 'W Wait', '0918', 'Is it still free?', now(), 'website-api', 'w-wait');
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'only the office chooses who handles a listing', pg_temp.fails(format('select public.listing_set_broker(array[''l-office''], %L)', :ALPHA)) like 'refused%', '';
insert into results select 'before that a broker cannot change it or read its inquiries', not public.listing_mine('l-office2') and (select count(*) from public.listing_inquiries where crm_lead_id = 'w-wait') = 0, '';
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
insert into results select 'the office gives several listings to one broker', public.listing_set_broker(array['l-office', 'l-office2'], :ALPHA) = '{"listings": 2, "customers": 1}'::jsonb, '';
insert into results select 'it can only be a broker', pg_temp.fails(format('select public.listing_set_broker(array[''l-office''], %L)', :MARIA)) = 'error: Choose an approved broker.', '';
reset role;
insert into results select 'the inquiry that waited went along', (select assigned_to_id = :ALPHA and flow = 'sent' from pg_temp.lead('w-wait')) and pg_temp.told(:ALPHA, '2 listings are yours to handle'), '';
insert into results select 'and the website names that broker', (select agent_name = 'Broker Alpha' and named_id = :ALPHA from public.public_listing_catalog where id = 'l-office'), '';
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'the broker may change it now, and reads the customer''s own words', public.listing_mine('l-office2') and (select message from public.listing_inquiries where crm_lead_id = 'w-wait') = 'Is it still free?', '';
reset role; select pg_temp.nobody();
insert into results select 'the service knows what each may do', public.listing_rights(:ALPHA, 'l-maria') @> '{"edit": true, "publish": true, "remove": true}' and public.listing_rights(:MARIA, 'l-maria') @> '{"edit": true, "publish": false, "remove": false}'
  and public.listing_rights(:MARIA, 'l-alpha') @> '{"edit": false}' and public.listing_rights(:BETA, 'l-maria') @> '{"edit": false, "remove": false}' and public.listing_rights(:MARIA) @> '{"edit": true, "publish": false}', '';

-- 7. The clock ---------------------------------------------------------------------------------------------------
insert into results select 'office hours: two hours from 9 AM', public.office_due('2027-01-04 09:00+08', 2) = '2027-01-04 11:00+08', public.office_due('2027-01-04 09:00+08', 2)::text;
insert into results select 'a message at midnight starts at 8 AM', public.office_due('2027-01-04 00:10+08', 2) = '2027-01-04 10:00+08', '';
insert into results select 'and one at 5 PM ends the next morning', public.office_due('2027-01-04 17:00+08', 2) = '2027-01-05 09:00+08', '';
insert into results select 'answer time counts office hours only', public.office_minutes('2027-01-04 21:00+08', '2027-01-05 08:10+08') = 10 and public.office_minutes('2027-01-04 09:00+08', '2027-01-04 09:25+08') = 25, public.office_minutes('2027-01-04 21:00+08', '2027-01-05 08:10+08')::text;
insert into results select 'a broken setting falls back to the usual times', (select public.lead_flow_cfg() ->> 'accept_hours' = '2'), '';
insert into public.site_settings (key, value, is_public) values ('leadFlow', '{"accept_hours": "soon", "call_hours": 999, "open": 7}', false);
insert into results select '(broken values one by one)', public.lead_flow_cfg() @> '{"accept_hours": 2, "call_hours": 48, "open": 7, "close": 18}', public.lead_flow_cfg()::text;
delete from public.site_settings where key = 'leadFlow';
delete from public.notifications;
insert into public.crm_leads (id, name, payload, created_by, created_at) values ('old-1', 'Old Olga', '{"status":"new","source":"website"}', :ADMIN, now() - interval '40 days');
update public.crm_leads set flow = null, sent_at = null, due_at = null where id = 'old-1';
select pg_temp.web('c-1', '{"source":"listing","listingId":"l-alpha","listingTitle":"House of Alpha","phone":"0919 000 0001"}');
create temp table was as select id, updated_at from public.crm_leads where id = 'c-1';
select public.lead_flow_sweep(public.office_due(now(), 1.2));
insert into results select 'half way: the broker is reminded', pg_temp.told(:ALPHA, 'Accept C-1 before %') and (select late_at is null from pg_temp.lead('c-1')), '';
insert into results select 'the office is not bothered yet', not pg_temp.told(:ADMIN, '%C-1%'), '';
select public.lead_flow_sweep(public.office_due(now(), 2.1));
insert into results select 'too late: the office is told, and it counts once', (select late_at is not null and assigned_to_id = :ALPHA from pg_temp.lead('c-1')) and pg_temp.told(:ADMIN, 'Broker Alpha did not accept C-1'), '';
select public.lead_flow_sweep(public.office_due(now(), 5));
insert into results select '(once)', (select count(*) from public.notifications where user_id = :ADMIN and title = 'Broker Alpha did not accept C-1') = 1 and (select count(*) from public.lead_handovers where lead_id = 'c-1' and kind = 'late') = 1, '';
insert into results select 'a stamp of the clock is not a change by a person', (select l.updated_at = w.updated_at from public.crm_leads l join was w using (id)), '';
insert into results select 'an inquiry from before this change is left alone', (select flow is null and late_at is null from pg_temp.lead('old-1')) and not pg_temp.told(:ADMIN, 'Old Olga still%'), '';
select pg_temp.as_user(:ALPHA); set local role authenticated;
select public.lead_accept('c-1'); select public.lead_send('c-1', :JOEL);
reset role; select pg_temp.nobody();
select public.lead_flow_sweep(public.office_due(now(), 2.1));
insert into results select 'the agent did not call: the broker is told', pg_temp.told(:ALPHA, 'Joel Ramos did not call C-1 yet') and pg_temp.told(:JOEL, 'C-1 is still waiting for your call'), '';
update public.crm_leads set updated_at = now() where id = 'w-maria';
select public.lead_flow_sweep(now() + interval '8 days');
insert into results select 'a week without a step: the broker is reminded', pg_temp.told(:ALPHA, 'Nothing happened with W-Maria for 7 days'), '';

-- 8. A broker's own choices ------------------------------------------------------------------------------------
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'a broker says: the agent who wrote it calls', public.desk_save('{"give":"writer"}') ->> 'give' = 'writer', '';
select pg_temp.web('d-1', '{"source":"listing","listingId":"l-maria","phone":"0920 000 0001"}');
insert into results select '(that agent has it at once)', (select assigned_to_id = :MARIA and broker_id = :ALPHA and flow = 'given' from pg_temp.lead('d-1')), '';
select public.desk_save('{"give":"turns"}');
select pg_temp.web('d-2', '{"source":"listing","listingId":"l-alpha","phone":"0920 000 0002"}'); select pg_temp.web('d-3', '{"source":"listing","listingId":"l-alpha","phone":"0920 000 0003"}');
insert into results select 'or: my agents take turns', (select array_agg(assigned_to_id::text order by id) from public.crm_leads where id in ('d-2', 'd-3')) = array[:JOEL, :MARIA], '';
insert into results select 'the broker can take one back without it going round again', (select r ->> 'assigned_to_id' = :ALPHA and r ->> 'flow' = 'accepted' from public.lead_send('d-2', :ALPHA) r), '';
select public.desk_save('{"give":"me"}');
insert into results select 'a day in the past is refused', pg_temp.fails('select public.desk_save(''{"away_until":"2020-01-01"}'')') like 'error: Choose a day%', '';
select public.desk_save(jsonb_build_object('away_until', ((now() at time zone 'Asia/Manila')::date + 3)::text));
select pg_temp.web('d-4', '{"source":"listing","listingId":"l-alpha","phone":"0920 000 0004"}');
reset role;
insert into results select 'away: the office gets it, with the reason', (select flow = 'office' and flow_why = 'Broker Alpha is away. They handle this listing.' from pg_temp.lead('d-4')) and pg_temp.told(:ADMIN, 'Broker Alpha is away until %'), (select flow_why from pg_temp.lead('d-4'));
select pg_temp.as_user(:ALPHA); set local role authenticated;
select public.desk_save('{"away_until":""}');
select pg_temp.as_user(:MARIA);
insert into results select 'an agent has no such choices', pg_temp.fails('select public.desk_save(''{"give":"me"}'')') like 'refused%', '';
insert into results select 'and nobody sets them for somebody else', pg_temp.fails(format('select public.desk_save(''{"give":"me"}'', %L)', :ALPHA)) like 'refused%', '';
reset role;

-- 9. Agents join a broker ----------------------------------------------------------------------------------------
select pg_temp.nobody();
insert into auth.users (id, email, raw_user_meta_data, created_at) values (:NEWA, 'new@x.ph', jsonb_build_object('full_name', 'Nena Cruz', 'requested_role', 'agent', 'requested_prc', '0055555', 'requested_broker_id', :BETA), now());
insert into results select 'signing up asks the broker they chose', pg_temp.told(:BETA, 'Nena Cruz asks to join your team'), '';
set local role anon;
insert into results select 'the sign-up form lists approved brokers by name only', public.brokers_to_join() = jsonb_build_array(jsonb_build_object('id', :ALPHA, 'name', 'Broker Alpha'), jsonb_build_object('id', :BETA, 'name', 'Broker Beta')), public.brokers_to_join()::text;
reset role;
insert into results select 'a broker''s own link names that broker', (select public.brokers_to_join(join_code) = jsonb_build_array(jsonb_build_object('id', :ALPHA, 'name', 'Broker Alpha')) from public.broker_desks where broker_id = :ALPHA) and public.brokers_to_join('nothing') = '[]', '';
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'another broker cannot let them in', pg_temp.fails(format('select public.broker_let_in(%L, true)', :NEWA)) like 'refused%', '';
select pg_temp.as_user(:BETA);
insert into results select 'the broker sees who asks, with the licence number they gave', (select a ->> 'name' = 'Nena Cruz' and a ->> 'prc' = '0055555' from jsonb_array_elements(public.lead_flow_state() -> 'asks') a), public.lead_flow_state()::text;
select public.broker_let_in(:NEWA, true);
reset role;
insert into results select 'and lets them in: an approved agent on that team', (select role::text = 'agent' and registration_status = 'approved' and broker = :BETA and prc = '0055555' from public.profiles where id = :NEWA) and pg_temp.told(:ADMIN, 'Broker Beta let in Nena Cruz'), '';
select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'only once', pg_temp.fails(format('select public.broker_let_in(%L, true)', :NEWA)) like 'refused%', '';
insert into results select 'nobody can be let in who did not ask', pg_temp.fails(format('select public.broker_let_in(%L, true)', '22222222-2222-2222-2222-222222222222')) like 'refused%' and pg_temp.fails(format('select public.broker_let_in(%L, true)', :MARIA)) like 'refused%', '';
select public.lead_accept('m-1'); select public.lead_send('m-1', :NEWA);
select public.broker_let_go(:NEWA, 'She moved away');
reset role;
insert into results select 'taken off the team: her website customers are back with the broker', (select assigned_to_id = :BETA and flow = 'accepted' from pg_temp.lead('m-1')) and (select broker is null and registration_status = 'approved' from public.profiles where id = :NEWA) and pg_temp.told(:ADMIN, 'Broker Beta took Nena Cruz off the team'), (select flow from pg_temp.lead('m-1'));
select pg_temp.as_user(:NEWA); set local role authenticated;
select public.team_ask(:ALPHA);
insert into results select 'she can ask another broker', public.lead_flow_state() -> 'ask' ->> 'name' = 'Broker Alpha', '';
select pg_temp.as_user(:MARIA);
insert into results select 'an agent who has a broker cannot', pg_temp.fails(format('select public.team_ask(%L)', :BETA)) like 'refused%', '';
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into results select 'and neither can a buyer', pg_temp.fails(format('select public.team_ask(%L)', :BETA)) like 'refused%', '';
insert into results select 'a buyer gets nothing from these functions', public.lead_flow_state() = '{}' and pg_temp.fails('select public.broker_board()') like 'refused%', '';

-- 10. The brokers page, and a typed-in customer --------------------------------------------------------------------
select pg_temp.as_user(:ADMIN);
insert into results select 'the office sees one row a broker', (select jsonb_agg(b ->> 'name' order by b ->> 'name') from jsonb_array_elements(public.broker_board()) b) = '["Broker Alpha", "Broker Beta"]'
  and (select (b ->> 'agents')::int = 2 and (b ->> 'returned')::int = 1 and (b ->> 'missed')::int = 3 and (b ->> 'called')::int = 2 from jsonb_array_elements(public.broker_board()) b where b ->> 'name' = 'Broker Alpha'), public.broker_board()::text;
insert into public.crm_leads (id, name, payload, created_by, assigned_to_id) values ('t-1', 'Phoned the office', '{"status":"new"}', :ADMIN, :MARIA);
insert into results select 'a customer the office types in goes through the broker too', (select assigned_to_id = :ALPHA and first_choice = :MARIA and flow = 'sent' and not from_site from pg_temp.lead('t-1')), '';
select pg_temp.as_user(:ALPHA);
insert into results select 'a broker sees one row an agent', (select jsonb_agg(b ->> 'name' order by b ->> 'name') from jsonb_array_elements(public.broker_board()) b) = '["Joel Ramos", "Maria Santos"]', '';
select pg_temp.as_user(:MARIA);
insert into public.crm_leads (id, name, payload, created_by, assigned_to_id) values ('t-2', 'Neighbour', '{"status":"new"}', :MARIA, :BETA);
insert into results select 'an agent''s own customer stays with the agent and is seen by the broker, with no clock', (select assigned_to_id = :MARIA and broker_id = :ALPHA and flow is null from pg_temp.lead('t-2')), '';
delete from public.crm_leads where id = 't-2';
insert into results select 'and can be deleted, because they typed it', (select count(*) from public.crm_leads where id = 't-2') = 0, '';

-- 11. A broker stops -----------------------------------------------------------------------------------------------
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
insert into results select 'a broker with a team cannot just be switched off', pg_temp.fails(format('select public.admin_set_profile_access(%L, ''broker'', ''rejected'')', :ALPHA)) like 'error: They still have%', pg_temp.fails(format('select public.admin_set_profile_access(%L, ''broker'', ''rejected'')', :ALPHA));
insert into results select 'an agent cannot lead the team', pg_temp.fails(format('select public.admin_stop_access(%L, %L, true)', :ALPHA, :RICO)) = 'error: Choose a broker to take over the team. An agent cannot lead one.', '';
select public.admin_stop_access(:ALPHA, :BETA, true);
reset role;
insert into results select 'in one step the team, the listings and the customers go to the next broker', (select count(*) from public.profiles where id in (:MARIA, :JOEL) and broker = :BETA) = 2
  and not exists (select 1 from public.shared_listings where broker_id = :ALPHA) and (select broker_id = :BETA and owner_id = :MARIA from public.shared_listings where id = 'l-maria')
  and not exists (select 1 from public.crm_leads where (assigned_to_id = :ALPHA or broker_id = :ALPHA) and coalesce(payload ->> 'status', 'new') not in ('closed', 'lost')), (select string_agg(id || ':' || coalesce(assigned_to_id::text, '-') || ':' || coalesce(broker_id::text, '-'), ' ') from public.crm_leads where (assigned_to_id = :ALPHA or broker_id = :ALPHA));
insert into results select 'an agent keeps the customers they were working on', (select assigned_to_id = :MARIA and broker_id = :BETA from pg_temp.lead('w-maria')), (select assigned_to_id::text || ' ' || broker_id::text from pg_temp.lead('w-maria'));
update public.shared_listings set broker_id = :ALPHA where id = 'l-office';
select pg_temp.web('z-1', '{"source":"listing","listingId":"l-office","phone":"0921 000 0001"}');
insert into results select 'a listing left with a broker without access: the office, and no name on the website', (select flow = 'office' and flow_why like 'The broker of this listing has no access%' from pg_temp.lead('z-1')) and (select agent_name is null and broker_name is null from public.public_listing_catalog where id = 'l-office'), '';

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
