\set ON_ERROR_STOP 1
-- Share, market and chat (supabase/migrations/0034). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.fails(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused: ' || sqlerrm; when others then return 'error: ' || sqlerrm; end $$;
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.nobody() returns void language sql as $$ select set_config('request.jwt.claims', '', true); $$;
create or replace function pg_temp.told(who text, t text) returns integer language sql security definer as $$
  select count(*)::int from public.notifications where user_id = who::uuid and title like t $$;
create or replace function pg_temp.lead(p text) returns public.crm_leads language sql security definer as $$ select * from public.crm_leads where id = p $$;
create or replace function pg_temp.post(p text) returns public.ad_posts language sql security definer as $$ select * from public.ad_posts where id = p $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
create temp table results(name text, ok boolean, detail text);
create temp table kept(k text primary key, v jsonb);
grant all on results, kept to authenticated, anon;

\set ADMIN '''77777777-7777-7777-7777-777777777777'''
\set ALPHA '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set BETA '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
\set MARIA '''11111111-1111-1111-1111-111111111111'''
\set RICO '''13131313-1313-1313-1313-131313131313'''
\set BUYER '''22222222-2222-2222-2222-222222222222'''
insert into auth.users (id, email, raw_user_meta_data, created_at) values (:RICO, 'rico@x.ph', '{}', now());
update public.profiles set full_name = 'Maria Santos', broker = :ALPHA where id = :MARIA;
update public.profiles set full_name = 'Rico Tan', role = 'agent', registration_status = 'approved', broker = :BETA where id = :RICO;
update public.profiles set full_name = 'The Office' where id = :ADMIN;
update public.profiles set phone = '0917 555 0001' where id = :ALPHA;
delete from public.notifications;
insert into public.shared_listings (id, owner_id, title, city, address, property_type, offer_type, price, status, is_published, published_at, payload) values
  ('k-alpha', :ALPHA, 'House of Alpha', 'Lipa City', 'Sabang', 'house', 'sale', 5000000, 'active', true, now(), '{}'),
  ('k-maria', :MARIA, 'Lot of Maria', 'Lipa City', 'Antipolo', 'lot', 'sale', 2000000, 'active', true, now(), '{}'),
  ('k-near', :MARIA, 'House near it', 'Lipa City', 'Marawoy', 'house', 'sale', 5500000, 'active', true, now(), '{}'),
  ('k-beta', :BETA, 'House of Beta', 'Malvar', 'Bagong Pook', 'house', 'sale', 9000000, 'active', true, now(), '{}'),
  ('k-draft', :ALPHA, 'Secret draft', 'Lipa City', 'X', 'house', 'sale', 5100000, 'active', false, null, '{}'),
  ('k-pre', :ALPHA, 'New condo', 'Lipa City', 'Sabang', 'condo', 'sale', 3000000, 'pre-selling', true, now(), '{"developer":"Good Homes","licenseToSell":"LTS-1"}');

-- 1. The short code ---------------------------------------------------------------------------------------------
insert into results select 'every listing has a code of its own from SE-101', (select count(distinct code_no) = count(*) and min(code_no) >= 101 from public.shared_listings), '';
insert into results select 'the website reads it as SE-…', (select code = 'SE-' || (select code_no from public.shared_listings where id = 'k-alpha') from public.public_listing_catalog where id = 'k-alpha'), '';
insert into kept select 'code', to_jsonb(code_no) from public.shared_listings where id = 'k-alpha';
update public.shared_listings set code_no = 5, title = 'House of Alpha 2' where id = 'k-alpha';
insert into results select 'a code never changes', (select to_jsonb(code_no) = (select v from kept where k = 'code') and title = 'House of Alpha 2' from public.shared_listings where id = 'k-alpha'), '';

-- 2. Before any ad of pre-selling -------------------------------------------------------------------------------
insert into results select 'pre-selling says what is missing', (select public.listing_ad_gaps(l) = array['a License to Sell that is still good', 'the approval number of the ad', 'the completion date'] from public.shared_listings l where id = 'k-pre'),
  (select array_to_string(public.listing_ad_gaps(l), ', ') from public.shared_listings l where id = 'k-pre');
insert into results select 'a finished house needs none of it', (select cardinality(public.listing_ad_gaps(l)) = 0 from public.shared_listings l where id = 'k-alpha'), '';

-- 3. Links ------------------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user(:MARIA);
insert into kept select 'link', to_jsonb(public.share_link_make('listing', 'k-alpha', 'facebook-group', 'square', ''));
insert into results select 'a link has six letters and numbers', (select v #>> '{}' ~ '^[2-9a-hjkmnp-z]{6}$' from kept where k = 'link'), (select v #>> '{}' from kept where k = 'link');
insert into results select 'the same piece keeps its link', (select v #>> '{}' from kept where k = 'link') = public.share_link_make('listing', 'k-alpha', 'facebook-group', 'square', ''), '';
insert into results select 'another place gets another link', (select v #>> '{}' from kept where k = 'link') <> public.share_link_make('listing', 'k-alpha', 'viber', 'story', ''), '';
insert into results select 'no link to a listing that is not on the website', pg_temp.fails('select public.share_link_make(''listing'', ''k-draft'')') like 'error: Put this listing on the website first%', '';
insert into results select 'and none to pre-selling before its papers', pg_temp.fails('select public.share_link_make(''listing'', ''k-pre'')') like 'error: This is pre-selling. Before any ad it needs a License%', pg_temp.fails('select public.share_link_make(''listing'', ''k-pre'')');
insert into results select 'a service has links too', public.share_link_make('service', 'sell', 'facebook') is not null, '';
insert into results select 'nobody reads the table itself', pg_temp.fails('select * from public.share_links') like 'refused%', '';
insert into results select 'nor opens links without the website', pg_temp.fails('select public.share_link_open(''abcdef'')') like 'refused%', '';
select pg_temp.as_user(:BUYER);
insert into results select 'a buyer makes no links', pg_temp.fails('select public.share_link_make(''service'', ''sell'')') like 'refused%', '';
reset role; select pg_temp.nobody();
insert into results select 'opening a link counts a visit and says whose it is', (select o ->> 'key' = 'k-alpha' and o ->> 'by_name' = 'Maria Santos' and o ->> 'channel' = 'facebook-group' from public.share_link_open((select v #>> '{}' from kept where k = 'link')) o), '';
insert into results select 'a preview does not count', public.share_link_open((select v #>> '{}' from kept where k = 'link'), false) is not null and (select visits = 1 from public.share_links where code = (select v #>> '{}' from kept where k = 'link')), '';
insert into results select 'an unknown link opens nothing', public.share_link_open('zzzzzz') is null, '';

-- 4. Counts -----------------------------------------------------------------------------------------------------
select public.page_tap('listing:k-alpha', 'open', 'facebook', (select v #>> '{}' from kept where k = 'link')), public.page_tap('listing:k-alpha', 'open', 'facebook', (select v #>> '{}' from kept where k = 'link')),
  public.page_tap('listing:k-alpha', 'messenger', 'facebook', (select v #>> '{}' from kept where k = 'link')), public.page_tap('listing:k-beta', 'open', 'google', '');
insert into results select 'taps add up by day, place and where from', (select n = 2 from public.page_taps where place = 'listing:k-alpha' and kind = 'open'), '';

-- 5. Whom the bar reaches ---------------------------------------------------------------------------------------
insert into results select 'the bar names the broker who handles it', (select c ->> 'name' = 'Broker Alpha' and c -> 'call' is null from public.listing_contact('k-maria') c), public.listing_contact('k-maria')::text;
insert into public.site_settings (key, value, is_public) values ('marketing', '{"brokerPhone": true}', false) on conflict (key) do update set value = excluded.value;
insert into results select 'and their number only when the office says so', (select c ->> 'call' = '0917 555 0001' from public.listing_contact('k-maria') c), '';
insert into public.share_links (code, kind, key, created_by) values ('mmmmmm', 'listing', 'k-maria', :MARIA), ('nnnnnn', 'listing', 'k-maria', :RICO);
insert into results select 'their own agent when that agent shared the link', public.listing_contact('k-maria', 'mmmmmm') ->> 'name' = 'Maria Santos', '';
insert into results select 'never an agent of another team', public.listing_contact('k-maria', 'nnnnnn') ->> 'name' = 'Broker Alpha', '';

-- 6. An old post of a sold property -----------------------------------------------------------------------------
insert into results select 'a draft is not found', public.listing_gone('k-draft') is null and public.listing_gone('nothing') is null, '';
update public.shared_listings set status = 'sold', is_published = false where id = 'k-alpha';
insert into results select 'a sold house says so, by its code too', (select g ->> 'state' = 'sold' and g ->> 'title' = 'House of Alpha 2' from public.listing_gone('SE-' || (select v #>> '{}' from kept where k = 'code')) g), '';
insert into results select 'and shows what is like it, nearest first', (select g -> 'similar' ->> 0 = 'k-near' and not g -> 'similar' ? 'k-draft' and jsonb_array_length(g -> 'similar') between 2 and 4 from public.listing_gone('k-alpha') g), public.listing_gone('k-alpha')::text;
update public.shared_listings set status = 'active', is_published = true where id = 'k-alpha';

-- 7. A post waits for the broker, and goes on the Page once -----------------------------------------------------
set local role authenticated;
select pg_temp.as_user(:MARIA);
insert into public.ad_posts (id, listing_id, caption, channel, status, url, payload, created_by, updated_at) values
  ('p-kit', 'k-alpha', 'Ready words', 'fb', 'posted', '', '{"changed":false,"listingTitle":"House of Alpha"}', :MARIA, now()),
  ('p-own', 'k-alpha', 'Cheapest house ever', 'fb', 'posted', '', '{"changed":true,"listingTitle":"House of Alpha"}', :MARIA, now());
insert into results select 'ready words need no yes', (select approval = '' and status = 'posted' from pg_temp.post('p-kit')), '';
insert into results select 'changed words wait and are not posted yet', (select approval = 'asked' and status = 'draft' from pg_temp.post('p-own')), '';
insert into results select 'the broker is told once', pg_temp.told(:ALPHA, 'Maria Santos changed the words%') = 1, '';
update public.ad_posts set approval = 'yes', page_state = 'posted' where id = 'p-own';
insert into results select 'nobody says yes to themself', (select approval = 'asked' and page_state = '' from pg_temp.post('p-own')) and pg_temp.fails('select public.post_answer(''p-own'', true)') like 'refused%', '';
select pg_temp.as_user(:BETA);
insert into results select 'nor another broker', pg_temp.fails('select public.post_answer(''p-own'', true)') like 'refused%', '';
select pg_temp.as_user(:ALPHA);
select public.post_answer('p-own', true, 'Good');
insert into results select 'their broker does', (select approval = 'yes' from pg_temp.post('p-own')) and pg_temp.told(:MARIA, 'You can post it now') = 1, '';
select pg_temp.as_user(:MARIA);
insert into public.ad_posts (id, listing_id, caption, channel, status, url, payload, created_by, updated_at) values ('p-own', 'k-alpha', 'Cheapest house ever', 'fb', 'posted', '', '{"changed":true}', :MARIA, now())
  on conflict (id) do update set status = excluded.status, caption = excluded.caption, payload = excluded.payload;
insert into results select 'then it can be posted, and a save keeps the yes', (select approval = 'yes' and status = 'posted' from pg_temp.post('p-own')), (select approval || ' ' || status from pg_temp.post('p-own'));
update public.ad_posts set caption = 'Other words' where id = 'p-own';
insert into results select 'new words ask again', (select approval = 'asked' from pg_temp.post('p-own')), '';
select public.post_page_ask('p-kit');
insert into results select 'an agent asks for the Page and the office hears it', (select page_state = 'asked' from pg_temp.post('p-kit')) and pg_temp.told(:ADMIN, 'Maria Santos has a post for our Page') = 1, '';
insert into results select 'the Page itself is for the services', pg_temp.fails('select public.post_page_take(''77777777-7777-7777-7777-777777777777'', ''p-kit'')') like 'refused%', '';
reset role; select pg_temp.nobody();
insert into results select 'an agent never puts it on the Page', public.post_page_take(:MARIA, 'p-kit') ->> 'error' like 'Our office puts%', '';
set local role authenticated;
select pg_temp.as_user(:ADMIN);
select public.post_answer('p-kit', false, 'Next week');
reset role;
insert into results select 'not now for the Page leaves the words as they were', (select page_state = '' and approval = '' from public.ad_posts where id = 'p-kit') and exists (select 1 from public.notifications where user_id = :MARIA and title = 'Not on our Page for now'), (select page_state || approval from public.ad_posts where id = 'p-kit');
insert into results select 'a broker only when the office allows it', public.post_page_take(:ALPHA, 'p-kit') ->> 'error' like 'Our office puts%', '';
insert into results select 'words that wait never go out', public.post_page_take(:ADMIN, 'p-own') ->> 'error' = 'Say yes to the words first.', '';
insert into results select 'the office does, once', public.post_page_take(:ADMIN, 'p-kit') ->> 'words' = 'Ready words' and public.post_page_take(:ADMIN, 'p-kit') ->> 'error' like 'It is on the Page already%', '';
select public.post_page_done('p-kit', 'posted', '111_222');
insert into results select 'and the post remembers it', (select page_state = 'posted' and page_post_id = '111_222' and status = 'posted' from pg_temp.post('p-kit')), '';

-- 8. Add from chat ----------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user(:MARIA);
insert into kept select 'chat1', public.lead_from_chat('{"name":"Ana Cruz","phone":"0917 111 2222","where":"marketplace","listingId":"k-alpha","words":"is this available?"}');
insert into results select 'a listing of her own team: the customer stays with her, no clock', (select (v ->> 'mine')::boolean and l.assigned_to_id = :MARIA and l.broker_id = :ALPHA and l.due_at is null and l.payload ->> 'source' = 'facebook' from kept, pg_temp.lead(v ->> 'id') l where k = 'chat1'), (select v::text from kept where k = 'chat1');
insert into kept select 'chat2', public.lead_from_chat('{"name":"Ben Lim","phone":"0917 111 3333","where":"viber","listingId":"k-beta","words":"magkano po"}');
insert into results select 'a listing of another team: to that broker, who accepts it', (select not (v ->> 'mine')::boolean and l.assigned_to_id = :BETA and l.flow = 'sent' and l.due_at is not null and l.payload::text like '%Added by Maria Santos from Viber.%' from kept, pg_temp.lead(v ->> 'id') l where k = 'chat2'), (select v::text from kept where k = 'chat2');
insert into kept select 'chat3', public.lead_from_chat('{"name":"No Listing","phone":"","where":"messenger"}');
insert into results select 'without a listing it stays with who added it', (select (v ->> 'mine')::boolean from kept where k = 'chat3'), '';
insert into results select 'a name or a number is needed', pg_temp.fails('select public.lead_from_chat(''{"words":"hi"}'')') like 'error: Write a name%', '';
select pg_temp.as_user(:BUYER);
insert into results select 'only staff add customers from a chat', pg_temp.fails('select public.lead_from_chat(''{"name":"x"}'')') like 'refused%', '';
select pg_temp.as_user(:ADMIN);
insert into kept select 'chat4', public.lead_from_chat('{"name":"Carla","phone":"0917 111 4444","where":"facebook-group","listingId":"k-alpha"}');
insert into results select 'the office adds one: it goes to the listing''s broker', (select l.assigned_to_id = :ALPHA and l.flow = 'sent' from kept, pg_temp.lead(v ->> 'id') l where k = 'chat4'), (select v::text from kept where k = 'chat4');
reset role; select pg_temp.nobody();

-- 9. The Page's chats -------------------------------------------------------------------------------------------
insert into kept select 'fb1', public.fb_in('{"page":"P","psid":"u1","name":"Dina","mid":"m1","body":"Hi is this available","listing":"k-beta"}');
insert into results select 'a chat about a listing makes a customer for its broker', (select (v ->> 'made')::boolean and l.assigned_to_id = :BETA and l.from_site and l.payload ->> 'channel' = 'messenger' and l.name = 'Dina' from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb1'), (select v::text from kept where k = 'fb1');
insert into results select 'the first answer is due sooner than a call', (select l.due_at <= public.office_due(now(), 0.5) + interval '1 minute' from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb1'), '';
insert into results select 'the same message twice is one', (select (public.fb_in('{"page":"P","psid":"u1","mid":"m1","body":"Hi is this available"}') ->> 'again')::boolean), '';
insert into results select 'a number in the chat goes on the customer', (select public.fb_in('{"page":"P","psid":"u1","mid":"m2","body":"0917 222 3333","phone":"0917 222 3333"}') ->> 'phone' = '0917 222 3333') and (select l.payload ->> 'phone' = '0917 222 3333' and jsonb_array_length(l.payload -> 'activity') >= 2 from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb1'), '';
insert into kept select 'fb2', public.fb_in('{"page":"P","psid":"u2","name":"Ed","mid":"m3","body":"Hello"}');
insert into results select 'a chat about nothing yet waits with the office', (select l.assigned_to_id is null and l.flow = 'office' from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb2'), '';
select public.fb_in('{"page":"P","psid":"u2","mid":"m4","body":"SE-1","listing":"k-alpha"}');
insert into results select 'once they name a property it goes to its broker', (select l.assigned_to_id = :ALPHA and l.payload ->> 'listingId' = 'k-alpha' and l.flow = 'sent' from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb2'), (select l.flow || ' ' || coalesce(l.assigned_to, '-') from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb2');
select public.fb_out('{"page":"P","psid":"u2","mid":"a1","way":"auto","body":"The price is"}');
insert into results select 'a machine''s answer does not end the clock', (select l.payload ->> 'status' = 'new' and c.auto from kept, pg_temp.lead(v ->> 'lead') l, public.fb_chats c where k = 'fb2' and c.lead_id = l.id), '';
set local role authenticated;
select pg_temp.as_user(:ALPHA);
insert into results select 'the broker sees the chat, and that it waits', (select (c ->> 'waits')::boolean and jsonb_array_length(c -> 'messages') = 3 from kept, public.chat_of_lead(v ->> 'lead') c where k = 'fb2') and jsonb_array_length(public.chats_waiting()) = 1, public.chats_waiting()::text;
select pg_temp.as_user(:BETA);
insert into results select 'another broker does not', (select public.chat_of_lead(v ->> 'lead') is null from kept where k = 'fb2'), '';
reset role; select pg_temp.nobody();
insert into results select 'a person''s answer is refused to outsiders', (select public.chat_rights(:MARIA, v ->> 'lead') is null and public.chat_rights(:ALPHA, v ->> 'lead') ->> 'psid' = 'u2' from kept where k = 'fb2'), '';
select public.fb_out(jsonb_build_object('page', 'P', 'psid', 'u2', 'mid', 'h1', 'way', 'person', 'by', :ALPHA, 'body', 'Hi Ed'));
insert into results select 'a person''s answer ends the clock and stops the machine', (select l.payload ->> 'status' = 'contacted' and l.flow = 'working' and l.due_at is null and not c.auto from kept, pg_temp.lead(v ->> 'lead') l, public.fb_chats c where k = 'fb2' and c.lead_id = l.id),
  (select l.payload ->> 'status' || ' ' || l.flow from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb2');
delete from public.notifications;
select public.fb_in('{"page":"P","psid":"u2","mid":"m5","body":"Thanks"}'), public.fb_in('{"page":"P","psid":"u2","mid":"m6","body":"and the price?"}');
insert into results select 'they write again: one alert, not one a line', pg_temp.told(:ALPHA, 'Ed wrote again') = 1, pg_temp.told(:ALPHA, '%')::text;
insert into results select 'the first question under a post gets one answer', (select (public.fb_comment('{"id":"c1","post":"111_222","psid":"u3","name":"Fe","body":"HM po"}') ->> 'answer')::boolean and public.fb_comment('{"id":"c1","post":"111_222","psid":"u3","body":"HM po"}') ->> 'new' = 'false'), '';
insert into results select 'the post tells which property', (select listing_id = 'k-alpha' from public.fb_comments where id = 'c1'), '';
select public.fb_comment_done('c1', null);
insert into results select 'and only one a person a post', not (public.fb_comment('{"id":"c2","post":"111_222","psid":"u3","body":"up"}') ->> 'answer')::boolean and (public.fb_comment('{"id":"c3","post":"111_222","psid":"u4","body":"up"}') ->> 'answer')::boolean, '';
-- Facebook's own instant reply comes back seconds later; a person in Facebook's inbox comes back later.
select public.fb_in('{"page":"P","psid":"u5","name":"Gina","mid":"g1","body":"Hello po"}');
select public.fb_out('{"page":"P","psid":"u5","mid":"g2","way":"person","copy":"true","body":"Thanks for your message"}');
insert into results select 'Facebook''s own instant reply is not taken for a person', (select c.auto and c.last_person_at is null and m.way = 'auto' from public.fb_chats c join public.fb_messages m on m.id = 'g2' where c.psid = 'u5'), '';
update public.fb_chats set last_in_at = now() - interval '5 minutes' where psid = 'u5';
select public.fb_out('{"page":"P","psid":"u5","mid":"g3","way":"person","copy":"true","body":"Good day, this is Ana"}');
insert into results select 'an answer written in Facebook''s inbox is a person''s', (select not c.auto and c.last_person_at is not null from public.fb_chats c where c.psid = 'u5'), '';
select public.fb_about('P', 'u5', 'k-beta'), public.fb_about('P', 'u5', 'no-such-listing');
insert into results select 'coming back through a property''s link tells what the next question is about', (select listing_id = 'k-beta' from public.fb_chats where psid = 'u5'), '';
insert into public.share_links (code, kind, key, channel, piece, post_id, created_by, by_name) values ('fbtst2', 'listing', 'k-alpha', 'viber', 'square', 'p-kit', :ALPHA, 'Broker Alpha');
insert into kept select 'fb6', public.fb_in('{"page":"P","psid":"u6","name":"Hana","mid":"i1","body":"Hi","listing":"k-alpha","link":"fbtst2"}');
insert into results select 'a chat that came through a shared link counts for that link and its post', (select l.payload -> 'cameFrom' ->> 'link' = 'fbtst2' and l.payload -> 'cameFrom' ->> 'from' = 'viber' and l.payload ->> 'adId' = 'p-kit' from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb6'), (select l.payload::text from kept, pg_temp.lead(v ->> 'lead') l where k = 'fb6');
insert into results select 'a comment names the post it stands under', (select public.fb_comment('{"id":"c9","post":"111_222","psid":"u7","body":"hm"}') ->> 'ad' = 'p-kit'), '';
-- A post that was to go out by itself.
select set_config('market.ok', '1', true); update public.ad_posts set page_state = 'scheduled', page_post_id = '900' where id = 'p-kit'; select set_config('market.ok', '', true);
insert into kept select 'live', public.post_page_live('111_901', '900');
insert into results select 'a post that went out by itself is marked, and gives its first comment', (select v ->> 'id' = 'p-kit' and v ? 'comment' from kept where k = 'live') and (select page_state = 'posted' and page_post_id = '111_901' from public.ad_posts where id = 'p-kit'), (select v::text from kept where k = 'live');
insert into results select 'only once', public.post_page_live('111_901', '900') is null, '';
update public.ad_posts set page_post_id = '111_222' where id = 'p-kit';
delete from public.crm_leads where id in (select lead_id from public.fb_chats where psid in ('u5', 'u6')); delete from public.share_links where code = 'fbtst2'; delete from public.fb_comments where id = 'c9';
delete from public.crm_leads where id = (select v ->> 'lead' from kept where k = 'fb2');
insert into results select 'erasing a customer erases the chat', not exists (select 1 from public.fb_chats where psid = 'u2') and not exists (select 1 from public.fb_messages where id = 'm4'), '';

-- 10. What it brought -------------------------------------------------------------------------------------------
insert into public.crm_leads (id, ref, name, created_by, payload) values ('kw', 'KW', 'Kay', :ADMIN, jsonb_build_object('status', 'new', 'source', 'listing', 'listingId', 'k-alpha', 'phone', '0917 1', 'cameFrom', jsonb_build_object('from', 'facebook', 'link', (select v #>> '{}' from kept where k = 'link')),
  'calendarEvents', '[{"type":"showing","date":"2027-01-05"},{"type":"showing","status":"cancelled"},{"type":"call"}]'::jsonb));
set local role authenticated;
select pg_temp.as_user(:MARIA);
insert into kept select 'board', public.market_board(30);
insert into results select 'her link shows visits, contacts, customers and viewings', exists (select 1 from kept, jsonb_array_elements(v -> 'links') x where k = 'board' and (x ->> 'visits')::int = 1 and (x ->> 'contacts')::int = 1 and (x ->> 'leads')::int = 1 and (x ->> 'viewings')::int = 1), (select (v -> 'links')::text from kept where k = 'board');
insert into results select 'and nobody else''s', not exists (select 1 from kept, jsonb_array_elements(v -> 'links') x where k = 'board' and not (x ->> 'mine')::boolean), '';
select pg_temp.as_user(:ALPHA);
insert into results select 'a broker sees the team''s links and their listings'' numbers', (select b -> 'links' @> '[{"mine": false}]' and b -> 'places' @> '[{"place": "listing:k-alpha", "open": 2, "fb": 2, "messenger": 1}]' and not b::text like '%k-beta%' from public.market_board(30) b), '';
select pg_temp.as_user(:ADMIN);
insert into results select 'the office sees all six numbers', (select (w ->> 'fbOpens')::int = 2 and (w ->> 'fbContacts')::int = 1 and (w ->> 'chats')::int = 1 and (w ->> 'chatsNamed')::int = 1 and (w ->> 'added')::int = 4 and (w ->> 'numbers')::int >= 4 from (select public.market_board(30) -> 'week' as w) x), (select (public.market_board(30) -> 'week')::text);
reset role;
insert into public.listing_price_changes (listing_id, old_price, new_price, changed_at) values ('k-alpha', 5000000, 4500000, now() - interval '2 days'), ('k-beta', 3000000, 3200000, now() - interval '1 day');
set local role authenticated;
select pg_temp.as_user(:ALPHA);
insert into results select 'the Market page knows which prices went down, and if our Page is linked', (select (b -> 'drops' -> 'k-alpha' ->> 'from')::numeric = 5000000 and not b -> 'drops' ? 'k-beta' and b -> 'page' ? 'on' from public.market_board(30) b), (select (public.market_board(30) -> 'drops')::text);
select pg_temp.as_user(:ALPHA);
insert into results select 'the report to an owner counts and names nobody', (select (r ->> 'questions')::int = 3 and (r ->> 'viewings')::int = 1 and r -> 'came' ->> 'facebook' = '2' and jsonb_array_length(r -> 'posts') = 2 and r::text not like '%Kay%' and r::text not like '%Ana%' from public.listing_report('k-alpha') r), (select public.listing_report('k-alpha')::text);
select pg_temp.as_user(:BETA);
insert into results select 'and is only for who looks after it', pg_temp.fails('select public.listing_report(''k-alpha'')') like 'refused%', '';
select pg_temp.as_user(:BUYER);
insert into results select 'visitors see none of these numbers', pg_temp.fails('select public.market_board(30)') like 'refused%' and pg_temp.fails('select * from public.page_taps') like 'refused%' and pg_temp.fails('select * from public.fb_messages') like 'refused%', '';
reset role;

select case when ok then 'PASS ' else 'FAIL ' end || name || case when not coalesce(ok, false) and detail <> '' then ' :: ' || detail else '' end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
