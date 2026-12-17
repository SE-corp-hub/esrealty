\set ON_ERROR_STOP 1
-- Size limits and tidy-up (supabase/migrations/0023). Rolls back.
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); $$;
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '', true); $$;
create or replace function pg_temp.outcome(q text) returns text language plpgsql as $$
begin execute q; return 'ran'; exception when insufficient_privilege then return 'refused'; when others then return 'error: ' || sqlerrm; end $$;
-- Random text does not compress, so its stored size is close to its length.
create or replace function pg_temp.noise(kb int) returns text language sql as $$
  select string_agg(encode(extensions.gen_random_bytes(768), 'base64'), '') from generate_series(1, kb); $$;
create temp table results(name text, ok boolean, detail text);
create temp table x(v text);
grant all on results, x to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1. app_state ----------------------------------------------------------------------------------
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
set local role authenticated;
insert into results select 'a pending account can save a normal settings record',
  pg_temp.outcome($q$insert into public.app_state (owner_id, payload) values ('33333333-3333-3333-3333-333333333333', '{"theme":"light"}') on conflict (owner_id) do update set payload = excluded.payload$q$) = 'ran', '';
insert into x select pg_temp.outcome(format($q$update public.app_state set payload = jsonb_build_object('junk', %L) where owner_id = '33333333-3333-3333-3333-333333333333'$q$, pg_temp.noise(1024)));
insert into results select 'but not a 1 MB one', (select v like 'error: Settings record too large%' from x), (select v from x);
delete from x;
reset role;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
set local role authenticated;
insert into x select pg_temp.outcome(format($q$insert into public.app_state (owner_id, payload) values ('22222222-2222-2222-2222-222222222222', jsonb_build_object('deals', %L)) on conflict (owner_id) do update set payload = excluded.payload$q$, pg_temp.noise(1024)));
insert into results select 'an approved account can save a 1 MB record', (select v = 'ran' from x), (select v from x);
delete from x;
reset role;

-- 2. listing_inquiries --------------------------------------------------------------------------
select pg_temp.as_service();
insert into public.shared_listings (id, owner_id, title, is_published, published_at) values ('sz-l1', '11111111-1111-1111-1111-111111111111', 'Size test', true, now());
insert into results select 'an inquiry the form allows is saved',
  pg_temp.outcome($q$insert into public.listing_inquiries (listing_id, full_name, phone, message, consent_at) values ('sz-l1', 'Ana', '0917 111 2222', repeat('a', 5000), now())$q$) = 'ran', '';
insert into results select 'an inquiry with a longer message than the form allows is refused',
  pg_temp.outcome($q$insert into public.listing_inquiries (listing_id, full_name, phone, message, consent_at) values ('sz-l1', 'Ana', '0917 111 2222', repeat('a', 5001), now())$q$) like 'error:%listing_inquiries_sizes%', '';

-- 3. push_subscriptions -------------------------------------------------------------------------
insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  select 'https://push.example/' || i, '22222222-2222-2222-2222-222222222222', 'k', 'a' from generate_series(1, 20) i;
insert into results select 'a 21st phone for the same account is refused',
  pg_temp.outcome($q$insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://push.example/21', '22222222-2222-2222-2222-222222222222', 'k', 'a')$q$) like 'error: Too many phones%', '';

-- 4. temporary passwords ------------------------------------------------------------------------
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
set local role authenticated;
insert into x select public.admin_reset_password('22222222-2222-2222-2222-222222222222');
insert into x select public.admin_reset_password('22222222-2222-2222-2222-222222222222');
insert into results select 'a reset gives a 12-character password from the safe alphabet, different each time',
  (select bool_and(v ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]{12}$') and count(distinct v) = 2 from x), (select string_agg(v, ',') from x);
delete from x;
reset role;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
set local role authenticated;
insert into results select 'and only a Super Admin can reset', pg_temp.outcome($q$select public.admin_reset_password('11111111-1111-1111-1111-111111111111')$q$) like 'error: Super Admin access required%', '';
reset role;

-- 5. previous price -----------------------------------------------------------------------------
select pg_temp.as_service();
insert into public.shared_listings (id, owner_id, title, is_published) values ('sz-l2', '11111111-1111-1111-1111-111111111111', 'Unpublished', false);
insert into public.listing_price_changes (listing_id, old_price, new_price) values ('sz-l1', 5000000, 4500000), ('sz-l2', 5000000, 4500000);
set local role anon;
insert into results select 'the previous price shows for a published listing', public.listing_previous_price('sz-l1') = 5000000, '';
insert into results select 'and not for an unpublished one', public.listing_previous_price('sz-l2') is null, '';
reset role;

-- 6. forgot-password requests -------------------------------------------------------------------
insert into public.password_resets (user_id, email, status, created_at)
  select '11111111-1111-1111-1111-111111111111', 'x' || i || '@x.ph', 'done', now() from generate_series(1, 30) i;
set local role anon;
select public.admin_request_password_reset('admin@x.ph');
reset role;
insert into results select 'past 30 requests in an hour, a new one is not filed',
  not exists (select 1 from public.password_resets where user_id = '77777777-7777-7777-7777-777777777777' and status = 'pending'), '';

-- 7. leftover table -----------------------------------------------------------------------------
insert into results select 'the empty table "es realty" is gone', to_regclass('public."es realty"') is null, '';

select case when ok then 'PASS ' else 'FAIL ' end || name || case when ok then '' else ' :: ' || coalesce(detail, '') end from results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from results;
rollback;
