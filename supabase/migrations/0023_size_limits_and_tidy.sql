-- Size limits and tidy-up from the 2026-12-08 full check. Safe to run twice.
-- Apply with GitHub > Actions > Apply database migration (test, then apply), after 0022.
--
--   1. app_state (each account's own settings record) gets a size limit. Sign-up is open and a
--      pending account could write its row, so one account could store hundreds of MB and fill the
--      free database. Approved accounts: 10 MB stored; anyone else: 512 KB (a new account's
--      record is a few KB).
--   2. listing_inquiries: the same length limits the listing function already enforces, so a
--      signed-in account writing the table directly cannot store more than the form allows.
--      NOT VALID: rows already saved are left alone; new and changed rows are checked.
--   3. push_subscriptions: lengths for the browser-supplied fields, and at most 20 per account.
--   4. The temporary password from a Super Admin reset is drawn from gen_random_bytes, not random().
--   5. listing_previous_price answers for published listings only.
--   6. Forgot-password requests: at most 30 new requests an hour in total, so nobody can flood
--      the Super Admin's list (each account already has at most one pending request).
--   7. The empty, unused table "es realty" is dropped.

-- 1. app_state size --------------------------------------------------------------------------------
create or replace function public.app_state_size_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_size int := pg_column_size(new.payload);
  v_limit int := 512 * 1024;
begin
  if exists (select 1 from public.profiles p where p.id = new.owner_id and p.registration_status = 'approved') then
    v_limit := 10 * 1024 * 1024;
  end if;
  if v_size > v_limit then
    raise exception 'Settings record too large (% KB; the limit is % KB)', v_size / 1024, v_limit / 1024
      using errcode = '54000';
  end if;
  return new;
end;
$function$;
revoke all on function public.app_state_size_guard() from public, anon, authenticated;
drop trigger if exists app_state_size_guard on public.app_state;
create trigger app_state_size_guard before insert or update of payload on public.app_state
  for each row execute function public.app_state_size_guard();

-- 2. listing_inquiries lengths ---------------------------------------------------------------------
do $$ begin
  alter table public.listing_inquiries add constraint listing_inquiries_sizes check (
    char_length(full_name) <= 200 and char_length(phone) <= 60
    and char_length(coalesce(email, '')) <= 320 and char_length(coalesce(message, '')) <= 5000
    and pg_column_size(metadata) <= 32000
  ) not valid;
exception when duplicate_object then null; end $$;

-- 3. push_subscriptions ----------------------------------------------------------------------------
do $$ begin
  alter table public.push_subscriptions add constraint push_subscriptions_sizes check (
    char_length(coalesce(endpoint, '')) <= 1000 and char_length(coalesce(p256dh, '')) <= 200
    and char_length(coalesce(auth, '')) <= 100 and char_length(coalesce(user_agent, '')) <= 500
  ) not valid;
exception when duplicate_object then null; end $$;

create or replace function public.push_subscriptions_cap() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if (select count(*) from public.push_subscriptions s where s.user_id = new.user_id) >= 20 then
    raise exception 'Too many phones signed up for alerts on this account (20 at most)' using errcode = '54000';
  end if;
  return new;
end;
$function$;
revoke all on function public.push_subscriptions_cap() from public, anon, authenticated;
drop trigger if exists push_subscriptions_cap on public.push_subscriptions;
create trigger push_subscriptions_cap before insert on public.push_subscriptions
  for each row execute function public.push_subscriptions_cap();

-- 4. Temporary passwords from a cryptographic source -----------------------------------------------
create or replace function public.admin_reset_password(target_id uuid) returns text
language plpgsql security definer set search_path to 'public', 'auth', 'extensions' as $function$
declare
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  v_password text := '';
  v_byte int;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required'; end if;
  if target_id is null or not exists (select 1 from public.profiles where id = target_id) then
    raise exception 'Account not found';
  end if;
  -- 12 characters from 56. Bytes of 224 and up are skipped, so every character is equally likely.
  while char_length(v_password) < 12 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 224 then
      v_password := v_password || substr(v_chars, 1 + (v_byte % 56), 1);
    end if;
  end loop;
  update auth.users
  set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"must_change_password":true}'::jsonb,
      updated_at = now()
  where id = target_id;
  update public.password_resets set status = 'done', resolved_at = now()
  where user_id = target_id and status = 'pending';
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'reset_password', 'profile', target_id::text, jsonb_build_object('must_change_password', true));
  return v_password;
end;
$function$;

-- 5. Previous price for published listings only ----------------------------------------------------
create or replace function public.listing_previous_price(p_listing text) returns numeric
language sql stable security definer set search_path to 'public' as $function$
  select c.old_price
  from public.listing_price_changes c
  join public.shared_listings l on l.id = c.listing_id and l.is_published
  where c.listing_id = p_listing and c.changed_at > now() - interval '90 days'
  order by c.changed_at desc, c.id desc
  limit 1;
$function$;

-- 6. Forgot-password requests: a ceiling per hour --------------------------------------------------
create or replace function public.admin_request_password_reset(p_email text) returns void
language plpgsql security definer set search_path to 'public', 'auth' as $function$
declare
  v_user_id uuid;
begin
  if p_email is null or btrim(p_email) = '' or char_length(p_email) > 320 then return; end if;
  if (select count(*) from public.password_resets where created_at > now() - interval '1 hour') >= 30 then return; end if;
  select id into v_user_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_user_id is null then return; end if;
  if not exists (select 1 from public.password_resets where user_id = v_user_id and status = 'pending') then
    insert into public.password_resets (user_id, email, status) values (v_user_id, lower(btrim(p_email)), 'pending');
  end if;
end;
$function$;

-- 7. Leftover table --------------------------------------------------------------------------------
drop table if exists public."es realty";
