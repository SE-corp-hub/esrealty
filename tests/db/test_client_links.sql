\set ON_ERROR_STOP 1
-- The client connects their own booking app (supabase/migrations/0031_client_links.sql): what a private link opens,
-- when it stops, what is kept of the permission, and what nobody can do with it. Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create temp table results(n serial, name text, ok boolean, detail text);
create temp table ids(k text primary key, v text);
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.says(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create or replace function pg_temp.heard(who uuid, t text) returns int language sql security definer as $$ select count(*)::int from public.notifications where title = t and user_id = who $$;
create or replace function pg_temp.tok(k text) returns text language sql security definer as $$ select token from public.booking_invites where id = (select v::uuid from ids where ids.k = tok.k) $$;
-- One press on the client's page.
create or replace function pg_temp.page(k text, p_do text, p jsonb default '{}') returns jsonb language sql security definer as $$ select public.booking_client(pg_temp.tok(k), p_do, p) $$;
create or replace function pg_temp.app(v jsonb, a text) returns jsonb language sql as $$ select x from jsonb_array_elements(v -> 'apps') x where x ->> 'source' = a $$;
grant all on results, ids to authenticated, anon; grant all on sequence results_n_seq to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into public.pms_units (id, data, property_id, book_id) values ('n-1', '{"id":"n-1","unit_number":"9A"}', 'p-1', '00000000-0000-0000-0000-000000000000'), ('n-2', '{"id":"n-2","unit_number":"9B"}', 'p-1', '00000000-0000-0000-0000-000000000000');
insert into public.pms_owners (id, data, book_id) values ('bo-1', '{"id":"bo-1","name":"Alpha Owner"}', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.pms_properties (id, data, owner_id, book_id) values ('bp-1', '{"id":"bp-1","title":"Alpha House"}', 'bo-1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.pms_units (id, data, property_id, book_id) values ('bu-1', '{"id":"bu-1","unit_number":"1"}', 'bp-1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
update public.profiles set full_name = 'Alpha Broker', agency = 'Alpha Realty' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- Making one ---------------------------------------------------------------------------------------
set local role authenticated; select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into ids select 'a', public.booking_invite_make('bu-1', '{airbnb,agoda,airbnb}') ->> 'id';
insert into results (name, ok, detail) select 'a broker makes one for their own unit, each app once', apps = '{airbnb,agoda}' and token ~ '^[0-9a-f]{64}$' and until between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', apps::text from public.booking_invites;
insert into results (name, ok, detail) select 'not for a unit of the company', x like '42501%', x from (select pg_temp.says($q$select public.booking_invite_make('n-1', '{airbnb}')$q$) x) y;
insert into results (name, ok, detail) select 'an app must be chosen, and one we know', a like '22023 Choose the apps%' and b like '22023%' and c like '22023%', a || b || c from (select pg_temp.says($q$select public.booking_invite_make('bu-1', '{}')$q$) a, pg_temp.says($q$select public.booking_invite_make('bu-1', '{facebook}')$q$) b, pg_temp.says($q$select public.booking_invite_make('bu-1', null)$q$) c) y;
insert into results (name, ok, detail) select 'nobody writes the list by hand', a like '42501%' and b like '42501%', a || b from (select pg_temp.says($q$update public.booking_invites set until = now() + interval '1 year'$q$) a, pg_temp.says($q$insert into public.booking_invites (book_id, unit_id, apps) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bu-1', '{airbnb}')$q$) b) y;
insert into results (name, ok, detail) select 'a signed-in person cannot play the client''s page', a like '42501%' and b like '42501%', a from (select pg_temp.says($q$select public.booking_client('x', 'open')$q$) a, pg_temp.says(format('select public.booking_client_view(%L)', (select v from ids where k = 'a'))) b) y;
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into results (name, ok, detail) select 'a Super Admin does not see a broker''s links, nor cancel them', not exists (select 1 from public.booking_invites) and pg_temp.says(format('select public.booking_invite_cancel(%L)', (select v from ids where k = 'a'))) like '42501%', '';
insert into ids select 'c0', public.booking_invite_make('n-1', '{airbnb}') ->> 'id';
insert into ids select 'c', public.booking_invite_make('n-1', '{airbnb,booking}') ->> 'id';
insert into results (name, ok, detail) select 'a new link takes the place of the one before', (select cancelled_at is not null from public.booking_invites where id = (select v::uuid from ids where k = 'c0')) and (select cancelled_at is null from public.booking_invites where id = (select v::uuid from ids where k = 'c')), '';
reset role; set local role anon; select pg_temp.as_user(null);
insert into results (name, ok, detail) select 'a visitor reaches nothing directly', pg_temp.says('select * from public.booking_invites') like '42501%' and pg_temp.says($q$select public.booking_client('x', 'open')$q$) like '42501%' and pg_temp.says($q$select public.booking_invite_make('n-1', '{airbnb}')$q$) like '42501%', '';
reset role;

-- What it opens ------------------------------------------------------------------------------------
insert into results (name, ok, detail) select 'a made-up link opens nothing', public.booking_client(repeat('0', 64), 'open') = '{"state":"none"}', '';
insert into results (name, ok, detail) select 'a cancelled one says only whom to ask', x ->> 'state' = 'cancelled' and x ? 'manager' and not x ? 'unit' and not x ? 'apps', x::text from (select pg_temp.page('c0', 'open') x) y;
insert into results (name, ok, detail) select 'before the permission: the unit, the manager, the apps, the words', x ->> 'state' = 'ask' and x ->> 'unit' = 'Alpha House, Unit 1' and x ->> 'manager' = 'Alpha Broker' and x ->> 'office' = 'Alpha Realty' and jsonb_array_length(x -> 'apps') = 2 and x ->> 'words' = 'I allow Alpha Broker (Alpha Realty) to read which nights are taken in Airbnb and Agoda for Alpha House, Unit 1, and to give our shared calendar of taken nights to the same apps, until I stop it.' and x::text not like '%ours%', x::text from (select pg_temp.page('a', 'open') x) y;
insert into results (name, ok, detail) select 'the manager sees that it was opened', opened_at is not null, '' from public.booking_invites where id = (select v::uuid from ids where k = 'a');
insert into results (name, ok, detail) select 'the company''s link names the company', x ->> 'office' = 'SEA ESTATES' or x ->> 'manager' = 'SEA ESTATES', x::text from (select pg_temp.page('c', 'open') x) y;
insert into results (name, ok, detail) select 'nothing is saved before the permission', x ->> 'state' = 'ask' and not exists (select 1 from public.booking_links where unit_id = 'bu-1'), x::text from (select pg_temp.page('a', 'save', '{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/1.ics?s=a"}') x) y;

-- The permission -----------------------------------------------------------------------------------
insert into results (name, ok, detail) select 'a name is needed', x like '22023 Write your name%', x from (select pg_temp.says(format('select public.booking_client(%L, ''allow'', ''{"name":" "}'')', pg_temp.tok('a'))) x) y;
insert into results (name, ok, detail) select 'then it is open', pg_temp.page('a', 'allow', '{"name":"  Ana   Reyes "}') ->> 'state' = 'open', '';
insert into results (name, ok, detail) select 'the name, the time and the shown words are kept', client_name = 'Ana Reyes' and allowed_at is not null and allowed_words like 'I allow Alpha Broker%until I stop it.', client_name from public.booking_invites where id = (select v::uuid from ids where k = 'a');
select pg_temp.page('a', 'allow', '{"name":"Someone Else"}');
insert into results (name, ok, detail) select 'nobody writes over it', client_name = 'Ana Reyes', client_name from public.booking_invites where id = (select v::uuid from ids where k = 'a');

-- Pasting the app's link ---------------------------------------------------------------------------
insert into results (name, ok, detail) select 'a wrong address is refused in plain words', a ->> 'no' like 'This link is from www.agoda.com, not from Airbnb%' and b ->> 'no' like 'We only read%' and c ->> 'no' like 'That is our own link%', a::text || b || c from (select pg_temp.page('a', 'check', '{"source":"airbnb","url":"https://www.agoda.com/x.ics"}') a, pg_temp.page('a', 'save', '{"source":"airbnb","url":"https://evil.example/x.ics"}') b, pg_temp.page('a', 'check', '{"source":"airbnb","url":"https://hdkmvwxgjgzbuycjrbyq.supabase.co/x"}') c) y;
insert into results (name, ok, detail) select 'only the apps the manager chose', x like '22023 This page is not for that app%', x from (select pg_temp.says(format('select public.booking_client(%L, ''save'', ''{"source":"vrbo","url":"https://www.vrbo.com/x.ics"}'')', pg_temp.tok('a'))) x) y;
insert into results (name, ok, detail) select 'a check alone saves nothing', pg_temp.page('a', 'check', '{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/1.ics?s=a"}') ->> 'state' = 'open' and not exists (select 1 from public.booking_links where unit_id = 'bu-1'), '';
insert into ids select 'l', pg_temp.page('a', 'save', '{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/1.ics?s=a"}') ->> 'link';
insert into results (name, ok, detail) select 'saved: in the broker''s book, with the permission', l.unit_id = 'bu-1' and l.book_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and l.state = 'new' and l.invite_id = (select v::uuid from ids where k = 'a'), l.state from public.booking_links l where id = (select v::uuid from ids where k = 'l');
insert into results (name, ok, detail) select 'the broker is told, nobody else', pg_temp.heard('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana Reyes connected Airbnb') = 1 and pg_temp.heard('77777777-7777-7777-7777-777777777777', 'Ana Reyes connected Airbnb') = 0, '';
select public.bookings_take((select v::uuid from ids where k = 'l'), true, jsonb_build_array(jsonb_build_object('uid', 'g1', 'd1', current_date + 5, 'd2', current_date + 8, 'kind', 'guest', 'ref', 'HMABCD1234', 'note', 'Phone ends in 5678'), jsonb_build_object('uid', 'b1', 'd1', current_date + 20, 'd2', current_date + 22, 'kind', 'block')));
insert into results (name, ok, detail) select 'the page gets our calendar for the app, never theirs, a guest or a booking number', pg_temp.app(x, 'airbnb') ->> 'state' = 'ok' and pg_temp.app(x, 'airbnb') ->> 'ours' = (select out_token from public.booking_links where id = (select v::uuid from ids where k = 'l')) and x::text not like '%airbnb.com%' and x::text not like '%HMABCD%' and x::text not like '%5678%' and pg_temp.app(x, 'agoda') ->> 'state' = 'todo', x::text from (select pg_temp.page('a', 'open') x) y;
insert into results (name, ok, detail) select 'and remembers that they pasted ours', pg_temp.app(pg_temp.page('a', 'given', '{"source":"airbnb"}'), 'airbnb') ->> 'given' = 'true', '';
select pg_temp.page('a', 'save', '{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/1.ics?s=a"}');
insert into results (name, ok, detail) select 'pasting the same again changes nothing and tells nobody', (select count(*) from public.booking_links where unit_id = 'bu-1') = 1 and pg_temp.heard('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana Reyes connected Airbnb') = 1 and (select state from public.booking_links where id = (select v::uuid from ids where k = 'l')) = 'ok', '';
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into ids select 'm', public.booking_link_save(null, '{"unit_id":"n-2","source":"airbnb","url":"https://www.airbnb.com/calendar/ical/2.ics?s=b"}');
insert into ids select 'mb', public.booking_link_save(null, '{"unit_id":"n-1","source":"booking","url":"https://ical.booking.com/v1/export?t=mine"}');
reset role;
select pg_temp.page('c', 'allow', '{"name":"Ben Cruz"}');
insert into results (name, ok, detail) select 'a link of another unit is refused without naming that unit', x ->> 'no' like 'This link is already used for another unit%' and x::text not like '%9B%', x::text from (select pg_temp.page('c', 'save', '{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/2.ics?s=b"}') x) y;
insert into results (name, ok, detail) select 'an app the manager connected is shown as done, without its links', pg_temp.app(x, 'booking') = '{"source":"booking","state":"ok","given":true}', (pg_temp.app(x, 'booking'))::text from (select pg_temp.page('c', 'open') x) y;
update public.booking_invites set tries = 60 where id = (select v::uuid from ids where k = 'c');
insert into results (name, ok, detail) select 'endless trying ends', x like '22023 That was tried too often%', x from (select pg_temp.says(format('select public.booking_client(%L, ''check'', ''{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/9.ics"}'')', pg_temp.tok('c'))) x) y;

set local role authenticated; select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into results (name, ok, detail) select 'the broker reads which permission an app came with, never its link', (select invite_id from public.booking_links where unit_id = 'bu-1') = (select v::uuid from ids where k = 'a') and pg_temp.says('select url from public.booking_links') like '42501%' and pg_temp.says('select tries from public.booking_invites') like '42501%', '';
reset role;

-- The end ------------------------------------------------------------------------------------------
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
select public.booking_invite_cancel((select v::uuid from ids where k = 'c'));
insert into results (name, ok, detail) select 'cancelled before anything was connected: it opens nothing', pg_temp.page('c', 'open') ->> 'state' = 'cancelled', '';
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
select public.booking_invite_cancel((select v::uuid from ids where k = 'a'));
reset role;
insert into results (name, ok, detail) select 'cancelled after: nothing more can be connected, the client can still stop', x ->> 'state' = 'over' and jsonb_array_length(x -> 'apps') = 1 and x::text not like '%ours%', x::text from (select pg_temp.page('a', 'save', '{"source":"agoda","url":"https://www.agoda.com/x.ics"}') x) y;
insert into results (name, ok, detail) select 'while the permission lasts it has no end', public.booking_invite_ended((select v::uuid from ids where k = 'a')) is null and public.booking_invite_ended((select v::uuid from ids where k = 'c')) is not null, '';
insert into results (name, ok, detail) select 'the client stops it', x ->> 'state' = 'stopped' and x::text not like '%apps%', x::text from (select pg_temp.page('a', 'stop') x) y;
insert into results (name, ok, detail) select 'the app''s link is wiped, its closed days go, the bookings stay', (select removed_at is not null and url is null from public.booking_links where id = (select v::uuid from ids where k = 'l')) and (select string_agg(kind || status, ',') from public.pms_stays where link_id = (select v::uuid from ids where k = 'l')) = 'guestbooked', '';
insert into results (name, ok, detail) select 'the broker is told to call', pg_temp.heard('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana Reyes stopped the connection') = 1, '';
select pg_temp.page('a', 'stop'); select pg_temp.page('a', 'save', '{"source":"airbnb","url":"https://www.airbnb.com/calendar/ical/1.ics?s=a"}');
insert into results (name, ok, detail) select 'stopped stays stopped, and is told once', pg_temp.heard('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana Reyes stopped the connection') = 1 and not exists (select 1 from public.booking_links where unit_id = 'bu-1' and removed_at is null), '';
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into ids select 'd', public.booking_invite_make('n-1', '{airbnb,booking}') ->> 'id';
reset role;
select pg_temp.page('d', 'allow', '{"name":"Ben Cruz"}'); select pg_temp.page('d', 'stop');
insert into results (name, ok, detail) select 'stopping never touches an app the manager connected', removed_at is null and url is not null, '' from public.booking_links where id = (select v::uuid from ids where k = 'mb');
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into ids select 'e', public.booking_invite_make('n-1', '{airbnb}') ->> 'id';
reset role; update public.booking_invites set until = now() - interval '1 minute' where id = (select v::uuid from ids where k = 'e');
insert into results (name, ok, detail) select 'after 7 days it cannot be allowed any more', x ->> 'state' = 'old' and not x ? 'unit' and (select allowed_at is null and opened_at is null from public.booking_invites where id = (select v::uuid from ids where k = 'e')), x::text from (select pg_temp.page('e', 'allow', '{"name":"Late Person"}') x) y;

-- Moving a book, and the clean-up ------------------------------------------------------------------
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into results (name, ok, detail) select 'moving a broker''s book takes the private links along', x ->> 'booking_invites' = '1' and x ->> 'booking_links' = '1', x::text from (select public.pms_transfer_book('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000') x) y;
reset role;
insert into results (name, ok, detail) select 'nothing to clean up yet', rows_found = 0, rows_found::text from public.retention_sweep(true) where what like 'old private links%';
update public.booking_invites set until = now() - interval '31 days' where id = (select v::uuid from ids where k = 'e');
update public.booking_invites set stopped_at = now() - interval '366 days' where id = (select v::uuid from ids where k = 'a');
insert into results (name, ok, detail) select 'a month later the unused link goes, a year later the name', rows_found = 2 and deleted, rows_found::text from public.retention_sweep(false) where what like 'old private links%';
insert into results (name, ok, detail) select 'the days of the permission stay', client_name is null and allowed_at is not null and not exists (select 1 from public.booking_invites where id = (select v::uuid from ids where k = 'e')), '' from public.booking_invites where id = (select v::uuid from ids where k = 'a');

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results order by n;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
