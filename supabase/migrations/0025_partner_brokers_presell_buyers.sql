-- Shared deals and pre-selling buyers, from the back-office check of 2026-12-30. Safe to run twice.
-- Apply with GitHub > Actions > Apply database migration (test, then apply), after 0024.
-- Apply it right after the app version that uses it is live (sw.js v103 or later): that version works
-- without it too, while an older one would show buyers and agents no units.
--
--   1. list_cobroke_partners also gives the partner's email. A shared deal is saved by the partner's
--      email, so picking a name from the list could never be saved. A Super Admin may use the list too.
--   2. A Super Admin may share a listing with another broker (the save was refused).
--   3. presell_units.client_email: the buyer's email, so the buyer finds the unit in "My list" after
--      signing up with that email.
--   4. Buyers' names and notes on units are for Super Admins and the buyer only. Until now any approved
--      account could read them through the API. Everyone else reads presell_unit_board(), which gives
--      each unit's price and whether it is free, without the buyer.

-- 1. Partner list ----------------------------------------------------------------------------------
drop function if exists public.list_cobroke_partners();
create function public.list_cobroke_partners()
returns table(user_id uuid, full_name text, agency text, role text, email text)
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not (public.listing_current_user_can_publish() or public.is_super_admin()) then
    raise exception 'Approved publishers only';
  end if;
  return query
    select p.id, p.full_name, coalesce(p.agency, ''), p.role::text, lower(u.email)::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role in ('broker', 'agent')
      and p.registration_status = 'approved'
      and p.id <> auth.uid()
    order by p.full_name;
end;
$function$;
revoke all on function public.list_cobroke_partners() from public, anon, authenticated;
grant execute on function public.list_cobroke_partners() to authenticated, service_role;

-- 2. A Super Admin may share a listing ---------------------------------------------------------------
drop policy if exists "cobroke insert owner" on public.cobroke_agreements;
create policy "cobroke insert owner" on public.cobroke_agreements as permissive for insert to public
  with check (listing_broker_id = auth.uid() and (listing_current_user_can_publish() or is_super_admin()));

-- 3. The buyer's email on a unit ---------------------------------------------------------------------
alter table public.presell_units add column if not exists client_email text not null default '';
alter table public.presell_units drop constraint if exists presell_units_client_email_size;
alter table public.presell_units add constraint presell_units_client_email_size check (char_length(client_email) <= 200);
create index if not exists presell_units_client_email_idx on public.presell_units (lower(client_email)) where client_email <> '';

-- 4. Who sees the buyer ------------------------------------------------------------------------------
create or replace function public.presell_unit_is_mine(p_unit_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (
    select 1 from public.presell_units u
    where u.id = p_unit_id
      and (u.reserved_by = auth.uid() or (u.client_email <> '' and lower(u.client_email) = lower(auth.email())))
  ) and public.listing_current_user_is_approved();
$function$;
revoke all on function public.presell_unit_is_mine(uuid) from public, anon, authenticated;
grant execute on function public.presell_unit_is_mine(uuid) to anon, authenticated, service_role;

drop policy if exists "presell units read auth" on public.presell_units;
drop policy if exists "presell units read admin or own" on public.presell_units;
create policy "presell units read admin or own" on public.presell_units as permissive for select to public
  using (is_super_admin() or presell_unit_is_mine(id));

create or replace function public.presell_unit_board()
returns table(id uuid, project_id uuid, unit_no text, tower text, floor integer, unit_type text,
  price numeric, total_contract_price numeric, status text, reserved_by uuid, reserved_at timestamptz)
language sql stable security definer set search_path to 'public' as $function$
  select u.id, u.project_id, u.unit_no, u.tower, u.floor, u.unit_type, u.price, u.total_contract_price, u.status,
    case when m.mine then auth.uid() end, case when m.mine then u.reserved_at end
  from public.presell_units u
  cross join lateral (select u.reserved_by = auth.uid() or (u.client_email <> '' and lower(u.client_email) = lower(auth.email())) as mine) m
  where public.listing_current_user_is_approved()
  order by u.unit_no;
$function$;
revoke all on function public.presell_unit_board() from public, anon, authenticated;
grant execute on function public.presell_unit_board() to authenticated, service_role;

-- Check: partner_email 1, share_rule 1, email_column 1, old_read_rule 0, new_read_rule 1, board 1.
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'list_cobroke_partners' and 'email' = any(proargnames))::int as partner_email,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'cobroke_agreements' and policyname = 'cobroke insert owner' and with_check like '%is_super_admin%')::int as share_rule,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'presell_units' and column_name = 'client_email')::int as email_column,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'presell_units' and policyname = 'presell units read auth')::int as old_read_rule,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'presell_units' and policyname = 'presell units read admin or own')::int as new_read_rule,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'presell_unit_board')::int as board;
