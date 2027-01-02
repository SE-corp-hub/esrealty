\set ON_ERROR_STOP 1
-- Bookings by the night (supabase/migrations/0030_bookings.sql): who may do what, one booking a night, and what
-- the reader does with an app's calendar. Runs inside one transaction and rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create temp table results(n serial, name text, ok boolean, detail text);
create temp table ids(k text primary key, v text);
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.says(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create or replace function pg_temp.d(n int) returns date language sql as $$ select (now() at time zone 'Asia/Manila')::date + n $$;
create or replace function pg_temp.heard(t text) returns int language sql security definer as $$ select count(*)::int from public.notifications where title = t and user_id = '77777777-7777-7777-7777-777777777777' $$;
-- One event of an app's calendar, and one reading of it as the service sends it.
create or replace function pg_temp.ev(u text, a int, b int, k text default 'busy') returns jsonb language sql as $$ select jsonb_build_object('uid', u, 'd1', pg_temp.d(a), 'd2', pg_temp.d(b), 'kind', k) $$;
create or replace function pg_temp.rd(k text, variadic e jsonb[]) returns jsonb language sql security definer as $$ select public.bookings_take((select v::uuid from ids where ids.k = rd.k), true, coalesce((select jsonb_agg(x) from unnest(e) x where x <> 'null'::jsonb), '[]'), null) $$;
-- Everything booked on a unit, as "source kind from-to clash", in order.
create or replace function pg_temp.shows(u text) returns text language sql security definer as $$
  select coalesce(string_agg(source || ':' || kind || ':' || (check_in - pg_temp.d(0)) || '-' || (check_out - pg_temp.d(0)) || case when clash then '!' else '' end, ' ' order by check_in, created_at, source), '') from public.pms_stays where unit_id = u and status = 'booked' $$;
create or replace function pg_temp.told(k text) returns text language sql security definer as $$
  select coalesce(string_agg((x ->> 'd1')::date - pg_temp.d(0) || '-' || ((x ->> 'd2')::date - pg_temp.d(0)), ' ' order by x ->> 'd1'), '') from jsonb_array_elements(public.bookings_ics((select out_token from public.booking_links where id = (select v::uuid from ids where ids.k = told.k)))) x $$;
grant all on results, ids to authenticated, anon; grant all on sequence results_n_seq to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Three units: one of the company with a tenant (the sample data), one free, one of broker Alpha.
insert into public.pms_units (id, data, property_id, book_id) values ('n-1', '{"id":"n-1","unit_number":"9A"}', 'p-1', '00000000-0000-0000-0000-000000000000'), ('n-2', '{"id":"n-2","unit_number":"9B"}', 'p-1', '00000000-0000-0000-0000-000000000000');
insert into public.pms_owners (id, data, book_id) values ('bo-1', '{"id":"bo-1","name":"Alpha Owner"}', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.pms_properties (id, data, owner_id, book_id) values ('bp-1', '{"id":"bp-1","title":"Alpha House"}', 'bo-1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.pms_units (id, data, property_id, book_id) values ('bu-1', '{"id":"bu-1","unit_number":"1"}', 'bp-1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into ids values ('s1', gen_random_uuid()), ('s2', gen_random_uuid()), ('s3', gen_random_uuid()), ('sb', gen_random_uuid());

set local role authenticated;
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
-- Typed by the staff ------------------------------------------------------------------------------
select public.booking_unit_save('n-1', '{"price":"2500","clean_cost":"400","fee_pct":"20","arrive":"15:00"}');
insert into results (name, ok, detail) select 'the settings of a unit are kept', price = 2500 and clean_cost = 400 and fee_pct = 20 and arrive = '15:00' and leave = '12:00', '' from public.booking_units where unit_id = 'n-1';
select public.booking_unit_save('n-1', '{"price":"2600"}');
insert into results (name, ok, detail) select 'only what was sent changes', price = 2600 and clean_cost = 400, '' from public.booking_units where unit_id = 'n-1';
select public.stay_save((select v::uuid from ids where k = 's1'), jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(5), 'check_out', pg_temp.d(8), 'guest_name', ' Ana Reyes ', 'guests', '2'));
insert into results (name, ok, detail) select 'a booking is saved with the usual cleaning cost', guest_name = 'Ana Reyes' and clean_cost = 400 and source = 'direct' and kind = 'guest', '' from public.pms_stays where id = (select v::uuid from ids where k = 's1');
insert into results (name, ok, detail) select 'the same nights again are refused, and the message says why', x like '22023 Those nights are taken: a direct booking, % (3 nights).', x from (select pg_temp.says(format('select public.stay_save(gen_random_uuid(), %L)', jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(7), 'check_out', pg_temp.d(9)))) as x) q;
select public.stay_save((select v::uuid from ids where k = 's2'), jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(8), 'check_out', pg_temp.d(10), 'kind', 'hold'));
insert into results (name, ok, detail) select 'one leaves and the next arrives on the same day', pg_temp.shows('n-1') = 'direct:guest:5-8 direct:hold:8-10', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'leaving before arriving is refused', pg_temp.says(format('select public.stay_save(gen_random_uuid(), %L)', jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(20), 'check_out', pg_temp.d(20)))) like '22023 The day they leave%', '';
insert into results (name, ok, detail) select 'a strange day is refused', pg_temp.says('select public.stay_save(gen_random_uuid(), ''{"unit_id":"n-1","check_in":"2027-02-31","check_out":"2027-03-02"}'')') like '22023 Choose the day%', '';
insert into results (name, ok, detail) select 'nights of a tenant with a lease are refused', x like '22023 Those nights are taken: a tenant''s lease until May 31, 2027.', x from (select pg_temp.says(format('select public.stay_save(gen_random_uuid(), %L)', jsonb_build_object('unit_id', 'u-1', 'check_in', '2027-05-31', 'check_out', '2027-06-02'))) as x) q;
insert into results (name, ok, detail) select 'the night after the lease is free', pg_temp.says(format('select public.stay_save(gen_random_uuid(), %L)', jsonb_build_object('unit_id', 'u-1', 'check_in', '2027-06-01', 'check_out', '2027-06-02'))) = 'ran', '';
select public.stay_save((select v::uuid from ids where k = 's1'), '{"notes":"late arrival","gross":"7500"}');
insert into results (name, ok, detail) select 'changing the money leaves the rest alone', guest_name = 'Ana Reyes' and gross = 7500 and notes = 'late arrival' and check_out - check_in = 3, '' from public.pms_stays where id = (select v::uuid from ids where k = 's1');
insert into results (name, ok, detail) select 'a negative amount is refused', pg_temp.says(format('select public.stay_save(%L, ''{"gross":"-5"}'')', (select v from ids where k = 's1'))) like '23514%', '';
select public.stay_cancel((select v::uuid from ids where k = 's2'));
insert into results (name, ok, detail) select 'a cancelled booking frees its nights', pg_temp.shows('n-1') = 'direct:guest:5-8', pg_temp.shows('n-1');
select public.stay_save((select v::uuid from ids where k = 's3'), jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(9), 'check_out', pg_temp.d(10)));
insert into results (name, ok, detail) select 'it cannot come back when somebody else took the nights', pg_temp.says(format('select public.stay_restore(%L)', (select v from ids where k = 's2'))) like '22023 Those nights are taken now%', '';
select public.stay_cancel((select v::uuid from ids where k = 's3'));
select public.stay_restore((select v::uuid from ids where k = 's2')); select public.stay_cancel((select v::uuid from ids where k = 's2'));

-- Cleaning and money ------------------------------------------------------------------------------
select public.stay_clean((select v::uuid from ids where k = 's1'), true, '["Beds","Bathroom"]', 'one towel missing');
insert into results (name, ok, detail) select 'cleaning is kept with who and what', cleaned_at is not null and cleaned_by is not null and clean_list = '["Beds","Bathroom"]' and clean_note = 'one towel missing', '' from public.pms_stays where id = (select v::uuid from ids where k = 's1');
select public.stay_save((select v::uuid from ids where k = 's1'), '{"app_fee":"500","manager_fee":"1400"}');
insert into results (name, ok, detail) select 'money cannot be marked before the amount is known', pg_temp.says(format('select public.stay_money(array[%L]::uuid[], ''received'', pg_temp.d(0), null)', (select v from ids where k = 's2'))) like '22023 Fill in%', '';
select public.stay_money(array[(select v::uuid from ids where k = 's1')], 'received', pg_temp.d(0), null), public.stay_money(array[(select v::uuid from ids where k = 's1')], 'owner', pg_temp.d(0), 'GCash 77');
insert into results (name, ok, detail) select 'money received and sent to the owner is dated', payout_on = pg_temp.d(0) and owner_paid_on = pg_temp.d(0) and owner_paid_ref = 'GCash 77', '' from public.pms_stays where id = (select v::uuid from ids where k = 's1');
insert into results (name, ok, detail) select 'a day that has not come is refused', pg_temp.says(format('select public.stay_money(array[%L]::uuid[], ''owner'', pg_temp.d(9), null)', (select v from ids where k = 's1'))) like '22023 That day%', '';
reset role;
insert into results (name, ok, detail) select 'the owner hears the right amount', body like '₱5,200 for 1 booking. Reference GCash 77.%', body from public.notifications where title = 'Your share of the guest bookings was sent' and user_id = '55555555-5555-5555-5555-555555555555';

-- Who may see and touch what ----------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
insert into results (name, ok, detail) select 'an owner cannot open the bookings themselves', (select count(*) from public.pms_stays) = 0 and (select count(*) from public.booking_units) = 0 and (select count(*) from public.booking_links) = 0, '';
insert into results (name, ok, detail) select 'an owner gets nights and money without a name', jsonb_array_length(x -> 'stays') = 2 and jsonb_array_length(x -> 'units') >= 1 and x::text not like '%Ana%' and x::text not like '%late arrival%' and x::text like '%7500%', left(x::text, 200) from (select public.pms_owner_stays() as x) q;
insert into results (name, ok, detail) select 'an owner cannot change a booking', pg_temp.says(format('select public.stay_cancel(%L)', (select v from ids where k = 's1'))) like '42501%', '';
select pg_temp.as_user('66666666-6666-6666-6666-666666666666');
insert into results (name, ok, detail) select 'a tenant sees none of it', (select count(*) from public.pms_stays) = 0 and public.pms_owner_stays() = '{"units": [], "stays": []}'::jsonb, '';
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into results (name, ok, detail) select 'an agent sees none of it and cannot add', (select count(*) from public.pms_stays) = 0 and pg_temp.says(format('select public.stay_save(gen_random_uuid(), %L)', jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(30), 'check_out', pg_temp.d(31)))) like '42501%', '';
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into results (name, ok, detail) select 'a broker cannot touch the company''s or another broker''s units', pg_temp.says(format('select public.stay_save(gen_random_uuid(), %L)', jsonb_build_object('unit_id', 'n-1', 'check_in', pg_temp.d(30), 'check_out', pg_temp.d(31)))) like '42501%'
  and pg_temp.says('select public.booking_unit_save(''bu-1'', ''{}'')') like '42501%' and pg_temp.says('select public.booking_link_save(null, ''{"unit_id":"bu-1","source":"airbnb"}'')') like '42501%' and (select count(*) from public.pms_stays) = 0, '';
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
select public.stay_save((select v::uuid from ids where k = 'sb'), jsonb_build_object('unit_id', 'bu-1', 'check_in', pg_temp.d(1), 'check_out', pg_temp.d(3)));
insert into ids select 'lb', public.booking_link_save(null, '{"unit_id":"bu-1","source":"airbnb"}');
insert into results (name, ok, detail) select 'a broker works in their own book', (select count(*) from public.pms_stays) = 1 and (select count(*) from public.booking_links) = 1, '';
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into results (name, ok, detail) select 'the Super Admin reads a broker''s bookings but does not change them, and not their app links', (select count(*) from public.pms_stays where unit_id = 'bu-1') = 1 and (select count(*) from public.booking_links where unit_id = 'bu-1') = 0
  and pg_temp.says(format('select public.stay_cancel(%L)', (select v from ids where k = 'sb'))) like '42501%', '';
insert into results (name, ok, detail) select 'nobody writes a table directly', pg_temp.says('insert into public.pms_stays (book_id, unit_id, source, check_in, check_out) values (''00000000-0000-0000-0000-000000000000'', ''n-1'', ''direct'', ''2028-01-01'', ''2028-01-02'')') like '42501%'
  and pg_temp.says('update public.pms_stays set gross = 1') like '42501%' and pg_temp.says('delete from public.booking_links') like '42501%' and pg_temp.says('update public.booking_units set fee_pct = 0') like '42501%', '';

-- Connecting an app -------------------------------------------------------------------------------
insert into ids select 'air', public.booking_link_save(null, '{"unit_id":"n-1","source":"airbnb"}');
insert into ids select 'bk', public.booking_link_save(null, '{"unit_id":"n-1","source":"booking","cut_pct":"15"}');
insert into results (name, ok, detail) select 'an app waits for its link', state = 'waiting' and length(out_token) = 64, state from public.booking_links where id = (select v::uuid from ids where k = 'air');
insert into results (name, ok, detail) select 'connecting the same app twice gives the same place', public.booking_link_save(null, '{"unit_id":"n-1","source":"airbnb"}')::text = (select v from ids where k = 'air'), '';
create temp table urls(u text, want text); grant all on urls to authenticated;
insert into urls values ('http://www.airbnb.com/calendar/ical/1.ics', 'Paste the whole link%'), ('https://evil.example/airbnb.com/1.ics', 'We only read%evil.example.'), ('https://airbnb.com.evil.example/1.ics', 'We only read%'), ('https://user@www.airbnb.com/1.ics', '%could not be read%'),
  ('https://www.airbnb.com:8443/1.ics', '%could not be read%'), ('https://169.254.169.254/latest', 'We only read%'), ('https://ical.booking.com/v1/export?t=1', 'This link is from ical.booking.com, not from Airbnb.'), ('https://hdkmvwxgjgzbuycjrbyq.supabase.co/functions/v1/bookings-sync/ics/1.ics', 'That is our own link%');
insert into results (name, ok, detail) select 'a wrong link is refused: ' || u, x like '22023 ' || want, x from (select u, want, pg_temp.says(format('select public.booking_link_save(%L, %L)', (select v from ids where k = 'air'), jsonb_build_object('url', u))) as x from urls) q;
select public.booking_link_save((select v::uuid from ids where k = 'air'), '{"url":"https://www.airbnb.com/calendar/ical/1.ics?s=abc"}'), public.booking_link_save((select v::uuid from ids where k = 'bk'), '{"url":"https://ical.booking.com/v1/export?t=abc"}');
insert into results (name, ok, detail) select 'the right link is taken', count(*) = 2, '' from public.booking_links where state = 'new' and unit_id = 'n-1';
insert into results (name, ok, detail) select 'the app''s link can never be read back', pg_temp.says('select url from public.booking_links') like '42501%' and pg_temp.says('select * from public.booking_links') like '42501%', '';
insert into ids select 'air2', public.booking_link_save(null, '{"unit_id":"n-2","source":"airbnb"}');
insert into results (name, ok, detail) select 'one link for two units is refused', x like '22023 This link is already used for House A, Unit 9A.%', x from (select pg_temp.says(format('select public.booking_link_save(%L, ''{"url":"https://www.airbnb.com/calendar/ical/1.ics?s=abc"}'')', (select v from ids where k = 'air2'))) as x) q;
insert into results (name, ok, detail) select 'check now lists my own apps only', (select count(*) from public.booking_links_ask()) = 2, '';
insert into results (name, ok, detail) select 'the reader''s side is closed to people', bool_and(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')), '' from unnest(array['public.bookings_take(uuid, boolean, jsonb, text)', 'public.booking_links_claim(uuid[], integer)', 'public.bookings_ics(text)', 'public.booking_timer_ok(text)', 'public.bookings_timer_tick()', 'public.bookings_notify(uuid, text, text)', 'public.booking_taken_by(text, date, date, uuid)']) f;
insert into results (name, ok, detail) select 'visitors reach nothing of it', bool_and(not has_function_privilege('anon', f, 'execute')) and not has_table_privilege('anon', 'public.pms_stays', 'select'), '' from unnest(array['public.stay_save(uuid, jsonb)', 'public.stay_money(uuid[], text, date, text)', 'public.pms_owner_stays()', 'public.booking_link_save(uuid, jsonb)']) f;
insert into results (name, ok, detail) select 'nobody reads the timer''s key', pg_temp.says('select key from public.booking_timer') like '42501%', '';
reset role;

-- The reader --------------------------------------------------------------------------------------
insert into results (name, ok, detail) select 'the reader gets the links that are due, once', (select count(*) from public.booking_links_claim(null, 25)) = 2 and (select count(*) from public.booking_links_claim(null, 25)) = 0, '';
insert into results (name, ok, detail) select 'the timer''s key is checked', public.booking_timer_ok((select key from public.booking_timer)) and not public.booking_timer_ok('x') and not coalesce(public.booking_timer_ok(null), false), '';

-- First reading of Airbnb: one booking, one closed stretch that includes our own direct booking.
insert into results (name, ok, detail) select 'first reading: the booking comes in', pg_temp.rd('air', pg_temp.ev('a1', 12, 15, 'guest'), pg_temp.ev('x1', 5, 8, 'block')) = '{"new":1,"moved":0,"gone":0,"clash":0}', '';
insert into results (name, ok, detail) select 'closed days of an app are shown apart', pg_temp.shows('n-1') = 'airbnb:block:5-8 direct:guest:5-8 airbnb:guest:12-15', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'nobody is woken by the first reading', pg_temp.heard('New booking on Airbnb') = 0, '';
insert into results (name, ok, detail) select 'the calendar for Booking.com has our nights and Airbnb''s, not Airbnb''s closed days', pg_temp.told('bk') = '5-8 12-15', pg_temp.told('bk');
insert into results (name, ok, detail) select 'the calendar for Airbnb leaves out its own booking', pg_temp.told('air') = '5-8', pg_temp.told('air');
insert into results (name, ok, detail) select 'an unknown address gives nothing', public.bookings_ics('nope') is null, '';
-- Booking.com has read our calendar and gives our own nights back: no new bookings.
update public.pms_stays set nights_at = now() - interval '3 hours'; update public.booking_links set out_read_at = now() - interval '1 hour' where id = (select v::uuid from ids where k = 'bk');
insert into results (name, ok, detail) select 'nights that an app only repeats are not a booking', pg_temp.rd('bk', pg_temp.ev('b1', 5, 8), pg_temp.ev('b2', 12, 15)) ->> 'new' = '0', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'a booking joined to a repeated stretch is found', pg_temp.rd('bk', pg_temp.ev('b1', 5, 8), pg_temp.ev('b2', 12, 18)) ->> 'new' = '1' and pg_temp.shows('n-1') like '%booking:guest:15-18', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'the managers hear of a new booking, with the unit and the nights', pg_temp.heard('New booking on Booking.com') = 1 and (select body like 'House A, Unit 9A: % (3 nights).' from public.notifications where title = 'New booking on Booking.com' limit 1), '';
insert into results (name, ok, detail) select 'reading the same again changes nothing', pg_temp.rd('bk', pg_temp.ev('b1', 5, 8), pg_temp.ev('b2', 12, 18)) = '{"new":0,"moved":0,"gone":0,"clash":0}' and pg_temp.shows('n-1') = 'airbnb:block:5-8 direct:guest:5-8 airbnb:guest:12-15 booking:guest:15-18', pg_temp.shows('n-1');
-- Both apps sell the same night before either had heard of the other.
insert into results (name, ok, detail) select 'a booking on taken nights is kept and marked', pg_temp.rd('air', pg_temp.ev('a1', 12, 15, 'guest'), pg_temp.ev('a2', 17, 20, 'guest')) ->> 'clash' = '1' and pg_temp.shows('n-1') like '%booking:guest:15-18 airbnb:guest:17-20!', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'the managers hear it at once, with both', pg_temp.heard('Two bookings on the same nights') = 1 and (select body like '%was already taken by Booking.com, %' from public.notifications where title = 'Two bookings on the same nights' limit 1), (select body from public.notifications where title = 'Two bookings on the same nights' limit 1);
-- Once Booking.com has read Airbnb's nights the clash must not shrink away.
update public.pms_stays set nights_at = now() - interval '2 hours'; update public.booking_links set out_read_at = now() where id = (select v::uuid from ids where k = 'bk');
insert into results (name, ok, detail) select 'a known double booking stays whole', pg_temp.rd('bk', pg_temp.ev('b1', 5, 8), pg_temp.ev('b2', 12, 20)) is not null and pg_temp.shows('n-1') like '%booking:guest:15-18 airbnb:guest:17-20!', pg_temp.shows('n-1');

-- Leaving out, and coming back --------------------------------------------------------------------
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
select public.stay_cancel(id) from public.pms_stays where unit_id = 'n-1' and source = 'booking' and status = 'booked';
insert into results (name, ok, detail) select 'after one is left out the other holds the nights alone', pg_temp.shows('n-1') like '%airbnb:guest:17-20' and pg_temp.shows('n-1') not like '%booking:guest%', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'dates of an app''s booking are not changed by hand', pg_temp.says(format('select public.stay_save(%L, %L)', (select id from public.pms_stays where ext_uid = 'a1'), jsonb_build_object('check_out', pg_temp.d(16)))) like '22023 The dates of this booking change in Airbnb only%', '';
select public.stay_save((select id from public.pms_stays where ext_uid = 'a1'), '{"guest_name":"Ben Cruz","gross":"9000"}');
reset role;
select pg_temp.rd('bk', pg_temp.ev('b1', 5, 8), pg_temp.ev('b2', 12, 18));
insert into results (name, ok, detail) select 'a booking the staff left out is not brought back', pg_temp.shows('n-1') not like '%booking:guest:15%', pg_temp.shows('n-1');

-- Changed and cancelled in the app ----------------------------------------------------------------
insert into results (name, ok, detail) select 'new dates follow the app and keep what we typed', pg_temp.rd('air', pg_temp.ev('a1', 11, 14, 'guest'), pg_temp.ev('a2', 17, 20, 'guest')) ->> 'moved' = '1' and pg_temp.shows('n-1') like '%airbnb:guest:11-14%', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'and what we typed stays', guest_name = 'Ben Cruz' and gross = 9000, '' from public.pms_stays where ext_uid = 'a1';
insert into results (name, ok, detail) select 'one reading without a booking does not cancel it', pg_temp.rd('air', pg_temp.ev('a1', 11, 14, 'guest')) ->> 'gone' = '0' and pg_temp.shows('n-1') like '%airbnb:guest:17-20%', '';
insert into results (name, ok, detail) select 'nor does a second one right after', pg_temp.rd('air', pg_temp.ev('a1', 11, 14, 'guest')) ->> 'gone' = '0', '';
update public.pms_stays set missed_at = missed_at - interval '15 minutes' where missed_at is not null;
insert into results (name, ok, detail) select 'fifteen minutes later it is cancelled, and the managers hear it', pg_temp.rd('air', pg_temp.ev('a1', 11, 14, 'guest')) ->> 'gone' = '1' and pg_temp.shows('n-1') not like '%17-20%' and pg_temp.heard('A booking on Airbnb was cancelled') = 1, '';
insert into results (name, ok, detail) select 'nights freed a moment ago, still shown by the other app, are not a new booking', pg_temp.rd('bk', pg_temp.ev('b1', 5, 8), pg_temp.ev('b2', 11, 15), pg_temp.ev('b9', 17, 20)) ->> 'new' = '0', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'a booking the app shows again comes back', pg_temp.rd('air', pg_temp.ev('a1', 11, 14, 'guest'), pg_temp.ev('a2', 17, 20, 'guest')) ->> 'new' = '1' and pg_temp.shows('n-1') like '%airbnb:guest:17-20', pg_temp.shows('n-1');

-- An app that gives every booking a new number each time (Agoda does) -------------------------------
update public.booking_links set source = 'agoda', last_ok_at = null where id = (select v::uuid from ids where k = 'air2');
select pg_temp.rd('air2', pg_temp.ev('r1', 3, 5), pg_temp.ev('r2', 7, 9)); select pg_temp.rd('air2', pg_temp.ev('r3', 3, 5), pg_temp.ev('r4', 7, 9)); update public.pms_stays set missed_at = missed_at - interval '15 minutes' where missed_at is not null;
insert into results (name, ok, detail) select 'new numbers on the same nights are the same bookings', pg_temp.rd('air2', pg_temp.ev('r5', 3, 5), pg_temp.ev('r6', 7, 10)) = '{"new":0,"moved":1,"gone":0,"clash":0}' and pg_temp.shows('n-2') = 'agoda:guest:3-5 agoda:guest:7-10' and (select count(*) from public.pms_stays where unit_id = 'n-2') = 2, pg_temp.shows('n-2');
insert into results (name, ok, detail) select 'an empty calendar cancels nothing', pg_temp.rd('air2', null::jsonb) = '{"empty":true}' and pg_temp.shows('n-2') = 'agoda:guest:3-5 agoda:guest:7-10' and pg_temp.heard('Agoda shows no bookings any more') = 1, '';
select pg_temp.rd('air2', null::jsonb);
insert into results (name, ok, detail) select 'and it is said once', pg_temp.heard('Agoda shows no bookings any more') = 1, '';
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into results (name, ok, detail) select 'when the staff says so, they are cancelled', public.booking_link_emptied((select v::uuid from ids where k = 'air2')) = 2 and pg_temp.shows('n-2') = '', pg_temp.shows('n-2');
reset role;

-- A calendar that cannot be read --------------------------------------------------------------------
select public.bookings_take((select v::uuid from ids where k = 'air'), false, null, 'The app did not answer'), public.bookings_take((select v::uuid from ids where k = 'air'), false, null, 'The app did not answer');
insert into results (name, ok, detail) select 'a failed reading changes no booking', pg_temp.shows('n-1') like '%airbnb:guest:11-14%airbnb:guest:17-20' and pg_temp.heard('We cannot read Airbnb') = 0 and (select state from public.booking_links where id = (select v::uuid from ids where k = 'air')) = 'failing', pg_temp.shows('n-1');
update public.booking_links set last_ok_at = now() - interval '3 hours' where id = (select v::uuid from ids where k = 'air');
select public.bookings_take((select v::uuid from ids where k = 'air'), false, null, 'x'), public.bookings_take((select v::uuid from ids where k = 'air'), false, null, 'x');
insert into results (name, ok, detail) select 'after two hours the managers hear it, once', pg_temp.heard('We cannot read Airbnb') = 1, '';
select pg_temp.rd('air', pg_temp.ev('a1', 11, 14, 'guest'), pg_temp.ev('a2', 17, 20, 'guest'));
insert into results (name, ok, detail) select 'and it is well again after a good one', state = 'ok' and fail_count = 0 and alerted_at is null, state from public.booking_links where id = (select v::uuid from ids where k = 'air');

-- Stays that have begun, leases, closed-only nights -------------------------------------------------
update public.pms_stays set check_in = pg_temp.d(-1), check_out = pg_temp.d(2) where ext_uid = 'a1' and unit_id = 'n-1';
select pg_temp.rd('air', pg_temp.ev('a2', 17, 20, 'guest')); update public.pms_stays set missed_at = now() - interval '1 hour' where ext_uid = 'a1'; select pg_temp.rd('air', pg_temp.ev('a2', 17, 20, 'guest'));
insert into results (name, ok, detail) select 'a guest who is already there is not cancelled when the app drops them', pg_temp.shows('n-1') like '%airbnb:guest:-1-2%', pg_temp.shows('n-1');
with x as (insert into public.booking_links (book_id, unit_id, source, state) values ('00000000-0000-0000-0000-000000000000', 'u-1', 'booking', 'new') returning id) insert into ids select 'lu', id from x;
insert into results (name, ok, detail) select 'a tenant''s nights are in the calendar we give', pg_temp.told('lu') like '-30-%', pg_temp.told('lu');
-- Moving a book, and the yearly clean-up -----------------------------------------------------------
set local role authenticated; select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into results (name, ok, detail) select 'moving a broker''s book takes the bookings and the app links along', x ->> 'pms_stays' = '1' and x ->> 'booking_links' = '1' and x ->> 'booking_units' = '1', x::text from (select public.pms_transfer_book('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000') as x) q;
insert into results (name, ok, detail) select 'and the new manager can change them', pg_temp.says(format('select public.stay_cancel(%L)', (select v from ids where k = 'sb'))) = 'ran', '';
select public.booking_link_remove((select v::uuid from ids where k = 'air'));
insert into results (name, ok, detail) select 'taking an app away keeps its bookings and drops its closed days', pg_temp.shows('n-1') like '%airbnb:guest:17-20%' and pg_temp.shows('n-1') not like '%block%', pg_temp.shows('n-1');
insert into results (name, ok, detail) select 'and they can be changed by hand from then on', pg_temp.says(format('select public.stay_save(%L, %L)', (select id from public.pms_stays where ext_uid = 'a2'), jsonb_build_object('check_out', pg_temp.d(21)))) = 'ran', '';
insert into ids select 'air3', public.booking_link_save(null, '{"unit_id":"n-1","source":"airbnb","url":"https://www.airbnb.com/calendar/ical/1.ics?s=new"}');
reset role;
select pg_temp.rd('air3', pg_temp.ev('a2', 17, 20, 'guest'));
insert into results (name, ok, detail) select 'connecting it again finds the same bookings, not new ones', (select count(*) from public.pms_stays where ext_uid = 'a2') = 1 and pg_temp.shows('n-1') like '%airbnb:guest:17-20%', pg_temp.shows('n-1');
update public.pms_stays set check_in = current_date - 402, check_out = current_date - 400 where id = (select v::uuid from ids where k = 's1');
insert into results (name, ok, detail) select 'the yearly clean-up counts first', rows_found = 1 and not deleted, '' from public.retention_sweep(true) where what like 'guest names%';
insert into results (name, ok, detail) select 'then takes the name and keeps the money', deleted, '' from public.retention_sweep(false) where what like 'guest names%';
insert into results (name, ok, detail) select 'the money stays', guest_name is null and notes is null and gross = 7500, '' from public.pms_stays where id = (select v::uuid from ids where k = 's1');
insert into results (name, ok, detail) select 'the timer is quiet when no app is connected', pg_temp.says('do $x$ begin update public.booking_links set url = null; perform public.bookings_timer_tick(); end $x$') = 'ran', '';

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results order by n;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
