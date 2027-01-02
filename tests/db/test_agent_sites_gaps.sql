\set ON_ERROR_STOP 1
-- Agent websites, the 22 gaps (supabase/migrations/0032): a new broker must confirm, addresses are never reused,
-- listings shown by the broker or the office, who gets a message, licence requests and notices, taking a page down,
-- taking away access, the office list and the alert timer. Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '', true); $$;
create or replace function pg_temp.fails(q text) returns text language plpgsql as $$
begin execute q; return ''; exception when others then return sqlerrm; end $$;
create temp table results(name text, ok boolean, detail text);
create temp table x(v jsonb);
grant all on results, x to authenticated, anon, service_role;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
create or replace function pg_temp.told(who text, t text) returns boolean language sql security definer as $$
  select exists (select 1 from public.notifications where user_id = who::uuid and title like t) $$;

\set MARIA '''11111111-1111-1111-1111-111111111111'''
\set ALPHA '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set BETA '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
\set ADMIN '''77777777-7777-7777-7777-777777777777'''
\set BUYER '''22222222-2222-2222-2222-222222222222'''

update public.profiles set full_name = 'Maria Santos', broker = :ALPHA, phone = '0917 123 4567' where id = :MARIA;
insert into auth.users (id, email, raw_user_meta_data, created_at) values ('99999999-9999-9999-9999-999999999999', 'leo@x.ph', '{}', now()) on conflict do nothing;
update public.profiles set full_name = 'Leo Ramos', role = 'agent', registration_status = 'approved', broker = :ALPHA where id = '99999999-9999-9999-9999-999999999999';
\set LEO '''99999999-9999-9999-9999-999999999999'''

-- 1. Asking for a licence check ---------------------------------------------------------------------
select pg_temp.as_user(:MARIA); set local role authenticated;
insert into x select public.agent_site_open();
insert into results select 'My page offers the phone on the account, and publishes nothing by itself', v ->> 'account_phone' = '+639171234567' and v -> 'draft' -> 'contacts' = '{}'::jsonb and not (v ->> 'public')::boolean, (v -> 'draft')::text from x;
insert into results select 'My listings and About me start switched on', v -> 'draft' -> 'sections' = '["about", "listings"]'::jsonb and v -> 'draft' ->> 'sections_set' = 'false', (v -> 'draft' -> 'sections')::text from x;
delete from x;
insert into results select 'a request needs a number', pg_temp.fails('select public.agent_licence_ask(''{"prc_name":"Maria Santos"}'')') like 'Type the number%', '';
insert into x select public.agent_licence_ask('{"licence_no":"0012345","prc_name":"Maria Santos","valid_until":"2027-08-31"}');
insert into results select 'the request is on record for My page', v -> 'licence_ask' ->> 'licence_no' = '0012345' and v -> 'licence_ask' ->> 'valid_until' = '2027-08-31', (v -> 'licence_ask')::text from x;
delete from x;
select public.agent_licence_ask('{"licence_no":"0012345","prc_name":"Maria Santos"}');
reset role; select pg_temp.as_service();
insert into results select 'the office is told once, however often it is pressed', (select count(*) from public.notifications where user_id = :ADMIN and title = 'Maria Santos asks for a licence check') = 1, '';
select pg_temp.as_user(:BUYER); set local role authenticated;
insert into results select 'a buyer cannot ask for a licence check', pg_temp.fails('select public.agent_licence_ask(''{"licence_no":"1111","prc_name":"Buyer"}'')') like 'Only approved%', '';
reset role;

-- 2. The office saves the checks; the broker confirms --------------------------------------------------
select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.licence_check_save(:ALPHA, jsonb_build_object('licence_type', 'broker', 'licence_no', '0004321', 'prc_name', 'Alfredo B. Reyes', 'valid_until', current_date + 300));
select public.licence_check_save(:BETA, jsonb_build_object('licence_type', 'broker', 'licence_no', '0009999', 'prc_name', 'Beatriz Cruz', 'valid_until', current_date + 300));
select public.licence_check_save(:MARIA, jsonb_build_object('licence_type', 'salesperson', 'licence_no', '0012345', 'prc_name', 'Maria Santos', 'valid_until', current_date + 200));
select public.licence_check_save(:LEO, jsonb_build_object('licence_type', 'salesperson', 'licence_no', '0055555', 'prc_name', 'Leo Ramos', 'valid_until', current_date + 200, 'broker_accepted', true));
reset role; select pg_temp.as_service();
insert into results select 'the person is told when a licence check is saved', pg_temp.told(:MARIA, 'Your licence check is on record'), '';
insert into results select 'their request is closed', (select done_at is not null from public.agent_licence_asks where agent_id = :MARIA), '';
insert into results select 'the broker is asked to confirm', pg_temp.told(:ALPHA, 'Does Maria Santos work under you?') and not pg_temp.told(:ALPHA, 'Does Leo Ramos%'), '';
select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'another broker cannot confirm for them', pg_temp.fails(format('select public.agent_broker_confirm(%L, true)', :MARIA)) like 'Only the broker on record%', '';
reset role; select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'nor can the agent', pg_temp.fails(format('select public.agent_broker_confirm(%L, true)', :MARIA)) like 'Only the broker on record%', '';
reset role; select pg_temp.as_service();
create temp table t0 as select checked_at from public.agent_verifications where agent_id = :MARIA;
select pg_temp.as_user(:ALPHA); set local role authenticated;
select public.agent_broker_confirm(:MARIA, true);
reset role; select pg_temp.as_service();
insert into results select 'the broker''s yes counts, and does not move the date of the licence check', (select v.broker_accepted and v.accepted_broker = :ALPHA and v.checked_at = t0.checked_at from public.agent_verifications v, t0 where v.agent_id = :MARIA), '';
insert into results select 'and the agent hears it', pg_temp.told(:MARIA, 'Your broker confirmed you'), '';

-- 3. Listings on the page -----------------------------------------------------------------------------
insert into public.shared_listings (id, owner_id, title, status, is_published, published_at, offer_type, property_type, price, city, latitude, longitude, payload) values
  ('ag-own', :MARIA, 'Lot in Marawoy', 'available', true, now(), 'sale', 'lot-only', 2000000, 'Lipa City', 13.95, 121.16, '{}'),
  ('ag-pre', :MARIA, 'Tower unit', 'pre-selling', true, now(), 'sale', 'condominium', 4000000, 'Lipa City', null, null, '{}'),
  ('ag-rfo', :MARIA, 'Ready house', 'rfo', true, now(), 'sale', 'house-and-lot', 5000000, 'Lipa City', null, null, '{}'),
  ('ag-sold', :MARIA, 'Sold lot', 'sold', true, now(), 'sale', 'lot-only', 900000, 'Lipa City', null, null, '{}'),
  ('ag-alpha', :ALPHA, 'Alpha house', 'available', true, now(), 'sale', 'house-and-lot', 7000000, 'Malvar', null, null, '{}'),
  ('ag-beta', :BETA, 'Beta house', 'available', true, now(), 'sale', 'house-and-lot', 8000000, 'Rosario', null, null, '{}'),
  ('ag-office', :ADMIN, 'Office lot', 'available', true, now(), 'sale', 'lot-only', 1000000, 'Taal', null, null, '{}');
select pg_temp.as_user(:MARIA); set local role authenticated;
select public.agent_site_save('{"pitch":"Lots in Lipa","towns":["lipa-city"],"contacts":{"viber":"0917 123 4567"},"og_image":"https://abc123.supabase.co/storage/v1/object/public/listing-photos/u1/agent-card-1.png"}');
insert into x select public.agent_site_publish();
reset role; select pg_temp.as_service();
insert into results select 'a published page is public', (v ->> 'public')::boolean and v ->> 'slug' = 'maria-santos', (v -> 'blockers')::text from x;
insert into results select 'pre-selling and ready to move in listings show, a sold one does not',
  (select array_agg(l ->> 'id' order by l ->> 'id') from x, jsonb_array_elements(v -> 'preview' -> 'listings') l) = array['ag-own', 'ag-pre', 'ag-rfo'], (v -> 'preview' -> 'listings')::text from x;
insert into results select 'with their stage and their place', (select bool_or(l ->> 'id' = 'ag-pre' and l ->> 'status' = 'pre-selling') and bool_or(l ->> 'id' = 'ag-own' and (l ->> 'latitude')::numeric = 13.95) from x, jsonb_array_elements(v -> 'preview' -> 'listings') l), '';
insert into results select 'the best listings can be picked from all three', jsonb_array_length(v -> 'choices') = 3, '' from x;
delete from x;
select pg_temp.as_user(:ALPHA); set local role authenticated;
select public.listing_show_on('ag-alpha', :MARIA, true);
insert into results select 'a broker cannot show another team''s listing', pg_temp.fails(format('select public.listing_show_on(%L, %L, true)', 'ag-beta', :MARIA)) like 'You can show your own%', '';
insert into results select 'the Listings screen can ask where it shows', public.listing_shown_on('ag-alpha') = to_jsonb(array[:MARIA]), public.listing_shown_on('ag-alpha')::text;
reset role; select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'an agent cannot take a colleague''s listing by themselves', pg_temp.fails(format('select public.listing_show_on(%L, %L, true)', 'ag-office', :MARIA)) like 'You can show your own%', '';
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.listing_show_on('ag-office', :MARIA, true);
insert into results select 'the office cannot mix two teams', pg_temp.fails(format('select public.listing_show_on(%L, %L, true)', 'ag-beta', :MARIA)) like '%another broker%', '';
reset role; select pg_temp.as_service(); set local role service_role;
insert into x select public.public_agent('maria-santos');
insert into results select 'visitors see her own listings and the two shown for her', (v ->> 'listing_count')::int = 5 and not (v ? 'sections_set'), (v ->> 'listing_count') from x;
delete from x;
insert into results select 'Find an agent counts the same', (public.public_agents() -> 'agents' -> 0 ->> 'listing_count')::int = 5, '';

-- 4. Who gets a message --------------------------------------------------------------------------------
insert into results select 'a message without a listing goes to the person whose page it is', public.agent_message_to(:MARIA) = :MARIA, '';
insert into results select 'a question about her own listing goes to her broker, who handles it', public.agent_message_to(:MARIA, 'ag-own') = :ALPHA, '';
insert into results select 'about the broker''s listing: to that broker', public.agent_message_to(:MARIA, 'ag-alpha') = :ALPHA, '';
insert into results select 'about a company listing: to the broker of the page', public.agent_message_to(:MARIA, 'ag-office') = :ALPHA and public.agent_message_to(:BETA, 'ag-office') = :BETA, '';
reset role;
insert into public.crm_leads (id, name, created_by, assigned_to_id, payload) values
  ('ag-l1', 'One', :ADMIN, :ALPHA, jsonb_build_object('channel', 'agent-page', 'agentPageId', :MARIA, 'agentSlug', 'maria-santos', 'status', 'new')),
  ('ag-l2', 'Two', :ADMIN, :MARIA, '{"channel":"value-guide","agentSlug":"maria-santos","status":"new"}'),
  ('ag-l3', 'Three', :ADMIN, :MARIA, '{"channel":"agent-page","status":"new"}'),
  ('ag-l4', 'Four', :ADMIN, :MARIA, '{"channel":"website","status":"new"}');
insert into results select 'messages, Value Guide requests and ones the broker answers are all counted', public.agent_page_leads(:MARIA, now() - interval '1 hour') = 3, public.agent_page_leads(:MARIA, now() - interval '1 hour')::text;

-- 5. A corrected name -----------------------------------------------------------------------------------
select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.licence_check_save(:MARIA, jsonb_build_object('licence_type', 'salesperson', 'licence_no', '0012345', 'prc_name', 'Maria Santos Dela Cruz', 'valid_until', current_date + 200, 'broker_accepted', true));
reset role; select pg_temp.as_service(); set local role service_role;
insert into results select 'the address follows a corrected name, and the old one leads to it', public.public_agent('maria-santos') ->> 'slug' = 'maria-santos-dela-cruz' and public.public_agent('maria-santos-dela-cruz') ->> 'slug' = 'maria-santos-dela-cruz', '';
insert into results select 'the share picture with the old name is gone', public.public_agent('maria-santos') ->> 'og_image' = '', '';
reset role;
insert into results select 'and the page waits for a new one', (select card_stale from public.agent_sites where agent_id = :MARIA), '';
select pg_temp.as_user(:LEO); set local role authenticated;
insert into results select 'nobody else can change that picture', pg_temp.fails(format('select public.agent_site_card(%L, %L)', :MARIA, 'https://abc123.supabase.co/storage/v1/object/public/listing-photos/u1/new.png')) like '%somebody else%', '';
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.agent_site_card(:MARIA, 'https://abc123.supabase.co/storage/v1/object/public/listing-photos/u1/new.png');
insert into results select 'the office can read the page to draw it', public.agent_site_page(:MARIA) ->> 'name' = 'Maria Santos Dela Cruz', '';
reset role; select pg_temp.as_service();
insert into results select 'the new picture is on the page', (select data ->> 'og_image' like '%new.png' and not card_stale from public.agent_sites where agent_id = :MARIA), '';
-- Leo becomes another Maria Santos on paper: the address she once had is not his.
select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.licence_check_save(:LEO, jsonb_build_object('licence_type', 'salesperson', 'licence_no', '0055555', 'prc_name', 'Maria Santos', 'valid_until', current_date + 200, 'broker_accepted', true));
reset role; select pg_temp.as_user(:LEO); set local role authenticated;
select public.agent_site_save('{"contacts":{"call":"0918 000 0000"}}');
insert into results select 'a namesake gets another address', public.agent_site_publish() ->> 'slug' = 'maria-santos-2', '';
reset role; select pg_temp.as_service();
delete from public.profiles where id = :LEO;
insert into results select 'an address stays taken after the account is gone', public.agent_site_slug('Maria Santos', :BETA) = 'maria-santos-3' and exists (select 1 from public.agent_site_slugs where slug = 'maria-santos-2' and agent_id is null), public.agent_site_slug('Maria Santos', :BETA);
set local role service_role;
insert into results select 'and leads nowhere', public.public_agent('maria-santos-2') is null, '';
reset role;

-- 6. Moving to another broker -----------------------------------------------------------------------------
select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.admin_assign_broker(:MARIA, :BETA);
reset role; select pg_temp.as_service(); set local role service_role;
insert into results select 'the page hides until the new broker confirms', public.public_agent('maria-santos-dela-cruz') is null and public.public_agent_count() = 0, '';
reset role;
insert into results select 'the new broker is asked, and she is told', pg_temp.told(:BETA, 'Does Maria Santos Dela Cruz work under you?') and pg_temp.told(:MARIA, 'Your website is hidden for now'), '';
insert into results select 'the old team''s listings leave her page, the company''s stays (0033: a listing stays with the broker who handles it)', (select array_agg(id order by id) from public.agent_listing_ids(:MARIA)) = array['ag-office'], (select array_agg(id order by id)::text from public.agent_listing_ids(:MARIA));
insert into results select 'her website customers stayed with the old broker, who was told', (select count(*) from public.crm_leads where id in ('ag-l2', 'ag-l3', 'ag-l4') and assigned_to_id = :ALPHA) = 3 and pg_temp.told(:ALPHA, '% customers are back with you'), '';
-- Three customers and her listings reach her at her new team, for the steps below.
update public.crm_leads set assigned_to_id = :MARIA where id in ('ag-l2', 'ag-l3', 'ag-l4');
update public.shared_listings set broker_id = :BETA where owner_id = :MARIA;
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'the old broker cannot answer any more', pg_temp.fails(format('select public.agent_broker_confirm(%L, true)', :MARIA)) like 'Only the broker%', '';
insert into results select 'nor see her in the team', not exists (select 1 from jsonb_array_elements(public.agent_sites_list()) e where e ->> 'agent_id' = :MARIA), '';
reset role; select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'the new broker sees what is waiting', exists (select 1 from jsonb_array_elements(public.agent_sites_list()) e where e ->> 'agent_id' = :MARIA and e ->> 'state' = 'hidden' and e ->> 'broker_ok' = 'false'), public.agent_sites_list()::text;
select public.agent_broker_confirm(:MARIA, false);
select public.agent_broker_confirm(:MARIA, true);
reset role; select pg_temp.as_service(); set local role service_role;
insert into results select 'after the yes the page shows, naming the new broker', public.public_agent('maria-santos') -> 'broker' ->> 'name' = 'Beatriz Cruz', '';
reset role;
insert into results select 'a no reaches the office', pg_temp.told(:ADMIN, 'Beatriz Cruz says%not on their team'), '';

-- 7. Taking a page down -------------------------------------------------------------------------------------
select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'nobody takes down their own through the office button', pg_temp.fails(format('select public.agent_site_hold(%L, %L)', :MARIA, 'x')) like 'Only the office%', '';
insert into results select 'an agent cannot read the list', pg_temp.fails('select public.agent_sites_list()') like 'Only the office%', '';
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.agent_site_hold(:MARIA, 'The photo shows somebody else.');
insert into results select 'the office list says so', exists (select 1 from jsonb_array_elements(public.agent_sites_list()) e where e ->> 'agent_id' = :MARIA and e ->> 'state' = 'held' and e ->> 'can_release' = 'true'), '';
insert into results select 'the list has visits, messages and the licence date for everyone', (select count(*) from jsonb_array_elements(public.agent_sites_list()) e where e ? 'views' and e ? 'messages' and e ? 'licence_until') = 3, '';
reset role; select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'publishing again does not get around it', pg_temp.fails('select public.agent_site_publish()') like '%taken down by our office: The photo shows somebody else. Call us%', pg_temp.fails('select public.agent_site_publish()');
reset role; select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'her broker cannot undo what the office did', pg_temp.fails(format('select public.agent_site_release(%L)', :MARIA)) like 'Our office took%', '';
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.agent_site_release(:MARIA);
reset role; select pg_temp.as_service(); set local role service_role;
insert into results select 'the office puts it back', public.public_agent('maria-santos-dela-cruz') is not null, '';
reset role;

-- 8. Licences that end --------------------------------------------------------------------------------------
update public.agent_verifications set valid_until = (now() at time zone 'Asia/Manila')::date + 25 where agent_id = :BETA;
create temp table sw as select * from public.agent_licence_sweep(true);
insert into results select 'a trial run tells nobody', (select count(*) from sw) = 3 and not pg_temp.told(:BETA, 'Your licence ends%'), (select count(*)::text from sw);
select count(*) from public.agent_licence_sweep(false);
insert into results select 'a broker''s licence that ends is told to the broker, the office and the team',
  pg_temp.told(:BETA, 'Your licence ends within 30 days') and pg_temp.told(:ADMIN, 'Beatriz Cruz: licence ends within 30 days') and pg_temp.told(:MARIA, 'Your broker''s licence ends within 30 days'), '';
insert into results select 'once', (select count(*) from public.agent_licence_sweep(false)) = 0, '';
update public.agent_verifications set valid_until = (now() at time zone 'Asia/Manila')::date + 6 where agent_id = :BETA;
insert into results select 'again at 7 days', (select count(*) from public.agent_licence_sweep(false)) = 3, '';
update public.agent_verifications set valid_until = (now() at time zone 'Asia/Manila')::date where agent_id = :BETA;
insert into results select 'on the day', (select count(*) from public.agent_licence_sweep(false)) = 3 and pg_temp.told(:MARIA, 'Your broker''s licence ends today'), '';
insert into results select 'the page still shows on the last day', cardinality(public.agent_page_blockers(:BETA)) = 0, '';
update public.agent_verifications set valid_until = (now() at time zone 'Asia/Manila')::date - 1 where agent_id = :BETA;
insert into results select 'and hides the day after, with a notice', cardinality(public.agent_page_blockers(:MARIA)) = 1 and (select count(*) from public.agent_licence_sweep(false)) = 3, '';
select pg_temp.as_user(:MARIA); set local role authenticated;
insert into results select 'My page knows it is hidden although it was published', (select o ->> 'published_at' is not null and not (o ->> 'public')::boolean and jsonb_array_length(o -> 'blockers') = 1 from public.agent_site_open() o), '';
reset role; select pg_temp.as_service();
update public.agent_verifications set valid_until = current_date + 300 where agent_id = :BETA;

-- 9. Taking away access ---------------------------------------------------------------------------------------
select pg_temp.as_user(:ADMIN); set local role authenticated;
insert into results select 'the office sees what is still open', public.admin_open_work(:MARIA) = '{"leads": 3, "agents": 0, "listings": 3}'::jsonb, public.admin_open_work(:MARIA)::text;
insert into results select 'access cannot end while clients wait', pg_temp.fails(format('select public.admin_set_profile_access(%L, ''agent'', ''rejected'')', :MARIA)) = 'They still have 3 open clients. Choose who takes over first.', pg_temp.fails(format('select public.admin_set_profile_access(%L, ''agent'', ''rejected'')', :MARIA));
insert into results select 'nor can they go to somebody without access', pg_temp.fails(format('select public.admin_stop_access(%L, %L)', :MARIA, :BUYER)) like 'Choose an approved%', '';
insert into results select 'one step moves them and ends the access', public.admin_stop_access(:MARIA, :BETA, true) @> '{"leads": 3, "listings": 3}'::jsonb, '';
reset role; select pg_temp.as_service();
insert into results select 'the clients are with the new person', (select count(*) from public.crm_leads where id in ('ag-l2', 'ag-l3', 'ag-l4') and assigned_to_id = :BETA and payload ->> 'assignedTo' = 'Broker Beta') = 3, '';
insert into results select 'and the access is off', (select registration_status from public.profiles where id = :MARIA) = 'rejected', '';
select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'a broker cannot do this', pg_temp.fails(format('select public.admin_stop_access(%L, %L)', :ALPHA, :BETA)) like 'Super Admin%', '';
reset role;

-- 10. Handing a listing over, and reviews ------------------------------------------------------------------------
select pg_temp.as_user(:BETA); set local role authenticated;
insert into results select 'only the office hands a listing over', pg_temp.fails(format('select public.listing_hand_over(%L, %L)', 'ag-alpha', :BETA)) like 'Super Admin%', '';
reset role; select pg_temp.as_user(:ADMIN); set local role authenticated;
select public.listing_hand_over('ag-alpha', :BETA);
reset role; select pg_temp.as_service();
insert into results select 'and both people are told', (select owner_id from public.shared_listings where id = 'ag-alpha') = :BETA and pg_temp.told(:BETA, 'A listing is yours now') and pg_temp.told(:ALPHA, 'A listing moved to%'), '';
insert into public.agent_reviews (agent_id, deal_id, token_hash) values (:BETA, 'ag-deal', 'ag-hash');
update public.agent_reviews set status = 'submitted', client_label = 'Rhea D.' where token_hash = 'ag-hash';
update public.agent_reviews set status = 'approved' where token_hash = 'ag-hash';
insert into results select 'a review tells the office, then the agent', pg_temp.told(:ADMIN, 'A client sent a review of Beatriz Cruz') and pg_temp.told(:BETA, 'A client''s review is on your website'), '';

-- 11. The alert timer ----------------------------------------------------------------------------------------------
insert into public.crm_leads (id, name, created_by, assigned_to_id, payload, created_at) values ('ag-old', 'Waiting Wilma', :ADMIN, :ALPHA, '{"status":"new"}', now() - interval '30 hours');
select public.staff_alert_tick();
insert into results select 'waiting clients are not told until the owner switches it on', not pg_temp.told(:ALPHA, 'Not contacted yet: Waiting Wilma'), '';
select pg_temp.as_user(:ADMIN); set local role authenticated;
insert into results select 'Settings shows it off, and how many wait', (select s ->> 'leads' = 'false' and (s ->> 'waiting')::int >= 1 and (s ->> 'first_send')::int >= 1 and s ? 'last_run' from public.staff_alerts_state() s), public.staff_alerts_state()::text;
insert into public.site_settings (key, value, is_public) values ('staffAlerts', '{"leads": true, "reminders": true}', false) on conflict (key) do update set value = excluded.value;
reset role; select pg_temp.as_service();
select public.staff_alert_tick();
insert into results select 'after that the assigned person is told', pg_temp.told(:ALPHA, 'Not contacted yet: Waiting Wilma'), '';
select pg_temp.as_user(:ALPHA); set local role authenticated;
insert into results select 'only the office reads that', pg_temp.fails('select public.staff_alerts_state()') like 'Super Admin%', '';
insert into results select 'the new tables are closed to the app', pg_temp.fails('select * from public.agent_site_slugs') like 'permission denied%' and pg_temp.fails('select * from public.listing_agents') like 'permission denied%' and pg_temp.fails('select * from public.agent_licence_asks') like 'permission denied%', '';
reset role;

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
rollback;
