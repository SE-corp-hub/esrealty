-- Pre-selling: due dates that keep their day, sums that add up, and the papers of a unit.
--
-- Before this:
--   * a unit reserved on the 31st got due dates on the 31st, the 28th, then the
--     28th for ever, because each month was counted from the month before. Now
--     every date is counted from the day of the reservation (Philippine time);
--   * changing the plan after some payments were made left a total that no longer
--     matched the down payment. Now what is left is spread over the months left,
--     and the last month takes the centavos;
--   * a loan without interest stopped with "division by zero";
--   * the four papers ticked on a unit were kept nowhere. They are now a list of
--     names on the unit (papers).
--   * a project could not be saved as "Ready to move in", and one made from an
--     investment check was seen by nobody else. Such a project now starts as
--     "draft": only the Super Admin sees it until it is put on sale.
-- Money of an earlier buyer of the unit ("Earlier buyer, ...", status waived) is
-- never counted: the app writes it that way when a unit is made free again.
-- Safe to run twice.

alter table public.presell_units add column if not exists papers jsonb not null default '[]'::jsonb;

-- The page offered "Ready to move in", which this rule refused. "draft" is new: a project that is
-- still being prepared (no License to Sell yet) is seen by the Super Admin only.
alter table public.presell_projects drop constraint if exists presell_projects_status_check;
alter table public.presell_projects add constraint presell_projects_status_check
  check (status in ('draft', 'active', 'ready_for_occupancy', 'sold_out', 'archived'));

drop policy if exists "presell projects read auth" on public.presell_projects;
create policy "presell projects read auth" on public.presell_projects as permissive for select to public
  using (is_super_admin() or (status <> 'draft' and listing_current_user_is_approved()));

create or replace function public.presell_unit_board()
returns table(id uuid, project_id uuid, unit_no text, tower text, floor integer, unit_type text,
  price numeric, total_contract_price numeric, status text, reserved_by uuid, reserved_at timestamptz)
language sql stable security definer set search_path to 'public' as $board$
  select u.id, u.project_id, u.unit_no, u.tower, u.floor, u.unit_type, u.price, u.total_contract_price, u.status,
    case when m.mine then auth.uid() end, case when m.mine then u.reserved_at end
  from public.presell_units u
  join public.presell_projects p on p.id = u.project_id
  cross join lateral (select u.reserved_by = auth.uid() or (u.client_email <> '' and lower(u.client_email) = lower(auth.email())) as mine) m
  where public.listing_current_user_is_approved() and (p.status <> 'draft' or public.is_super_admin())
  order by u.unit_no;
$board$;
revoke all on function public.presell_unit_board() from public, anon, authenticated;
grant execute on function public.presell_unit_board() to authenticated, service_role;

create or replace function public.generate_presell_schedule(p_unit uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  u record;
  tcp numeric;
  start_on date;
  eq_total numeric;
  eq_paid numeric;
  eq_left numeric;
  eq_months int;
  months_paid int;
  months_left int;
  monthly numeric;
  part numeric;
  principal numeric;
  r numeric;
  m int;
  amort numeric;
  i int;
  created int := 0;
begin
  if not public.is_super_admin() then
    raise exception 'Super Admin access required';
  end if;

  select * into u from public.presell_units where id = p_unit;
  if not found then raise exception 'Unit not found'; end if;

  tcp := coalesce(nullif(u.total_contract_price, 0), u.price, 0);
  if tcp <= 0 then raise exception 'Set the total contract price first'; end if;
  start_on := coalesce((u.reserved_at at time zone 'Asia/Manila')::date, (now() at time zone 'Asia/Manila')::date);

  -- down payment (interest-free). Labels are 'Equity i of N'; the older bare 'Equity i' counts too.
  eq_months := greatest(coalesce(u.downpayment_months, 24), 1);
  eq_total := round(tcp * (100 - coalesce(u.loan_percent, 90)) / 100, 2);
  select coalesce(sum(amount), 0), count(*) into eq_paid, months_paid
    from public.presell_payments where unit_id = p_unit and status <> 'pending' and lower(coalesce(label, '')) ~ '^equity [0-9]+';
  eq_left := greatest(eq_total - eq_paid, 0);
  months_left := eq_months - months_paid;
  if eq_left > 0 and months_left < 1 then
    raise exception '% payments of the down payment are already marked paid. Choose more months.', months_paid;
  end if;

  -- keep history; drop only untouched pending rows
  delete from public.presell_payments where unit_id = p_unit and status = 'pending';

  -- reservation fee
  if not exists (
    select 1 from public.presell_payments
    where unit_id = p_unit and lower(coalesce(label, '')) like 'reservation%'
  ) then
    insert into public.presell_payments (unit_id, due_date, label, amount, status)
    values (p_unit, start_on, 'Reservation Fee', coalesce(u.reservation_fee, 0), 'paid');
    created := created + 1;
  end if;

  if months_left > 0 then
    monthly := round(eq_left / months_left, 2);
    for i in 1..eq_months loop
      if months_left > 0 and not exists (
        select 1 from public.presell_payments
        where unit_id = p_unit
          and (lower(coalesce(label, '')) = 'equity ' || i
               or lower(coalesce(label, '')) like 'equity ' || i || ' of %')
      ) then
        part := case when months_left = 1 then eq_left else least(monthly, eq_left) end;
        insert into public.presell_payments (unit_id, due_date, label, amount, status)
        values (p_unit, (start_on + make_interval(months => i))::date, 'Equity ' || i || ' of ' || eq_months, part, 'pending');
        created := created + 1; eq_left := eq_left - part; months_left := months_left - 1;
      end if;
    end loop;
  end if;

  -- payments of the bank loan
  m := least(greatest(coalesce(u.loan_term_years, 0), 0) * 12, 360);
  if coalesce(u.loan_percent, 0) > 0 and u.loan_start_date is not null and m > 0 then
    principal := tcp * coalesce(u.loan_percent, 90) / 100;
    r := coalesce(u.loan_rate_annual, 7.5) / 100 / 12;
    amort := round(case when r > 0 then principal * r / (1 - power(1 + r, -m)) else principal / m end, 2);
    for i in 1..m loop
      if not exists (
        select 1 from public.presell_payments
        where unit_id = p_unit
          and (lower(coalesce(label, '')) = 'amortization ' || i
               or lower(coalesce(label, '')) like 'amortization ' || i || ' of %')
      ) then
        insert into public.presell_payments (unit_id, due_date, label, amount, status)
        values (p_unit, (u.loan_start_date + make_interval(months => i - 1))::date, 'Amortization ' || i || ' of ' || m, amort, 'pending');
        created := created + 1;
      end if;
    end loop;
  end if;

  return created;
end;
$function$;
revoke all on function public.generate_presell_schedule(uuid) from public, anon;
grant execute on function public.generate_presell_schedule(uuid) to authenticated, service_role;

-- "Delete the account" asks who takes a person's records. It did not count their rental
-- records, so a broker who only kept a rental book was deleted without the question, and
-- the book stayed behind with nobody to open it. The hand-over itself already moves it.
create or replace function public.admin_records_owned(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'leads', (select count(*) from public.crm_leads where created_by = p_user or assigned_to_id = p_user),
    'listings', (select count(*) from public.shared_listings where owner_id = p_user),
    'deals', (select count(*) from public.broker_transactions where broker_id = p_user or created_by = p_user),
    'ledger_entries', (select count(*) from public.cash_entries where owner_id = p_user),
    'ledger_accounts', (select count(*) from public.portfolio_accounts where owner_id = p_user),
    'construction_projects', (select count(*) from public.construction_projects where owner_id = p_user),
    'cobroke', (select count(*) from public.cobroke_agreements where listing_broker_id = p_user),
    'compliance', (select count(*) from public.compliance_records where owner = p_user),
    'ads', (select count(*) from public.ad_posts where created_by = p_user),
    'rentals', (select count(*) from public.pms_owners where book_id = p_user) + (select count(*) from public.pms_tenants where book_id = p_user)
             + (select count(*) from public.pms_properties where book_id = p_user) + (select count(*) from public.pms_units where book_id = p_user)
             + (select count(*) from public.pms_leases where book_id = p_user) + (select count(*) from public.pms_payments where book_id = p_user)
             + (select count(*) from public.pms_maintenance where book_id = p_user) + (select count(*) from public.pms_expenses where book_id = p_user)
             + (select count(*) from public.pms_documents where book_id = p_user),
    'agents', (select count(*) from public.profiles where broker = p_user));
end;
$function$;
revoke all on function public.admin_records_owned(uuid) from public, anon, authenticated;
grant execute on function public.admin_records_owned(uuid) to authenticated, service_role;

-- Deleting an account left no line in the change log. Now it does, with the name and the
-- role, so that the older lines about that person can still say who it was.
create or replace function public.admin_delete_account(target_id uuid)
returns void language plpgsql security definer set search_path to 'public', 'auth', 'extensions' as $function$
declare gone public.profiles;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required'; end if;
  select * into gone from public.profiles where id = target_id;
  if target_id is null or gone.id is null then raise exception 'Account not found'; end if;
  if target_id = auth.uid() then raise exception 'You cannot delete your own account'; end if;
  -- The profile, the saved settings and what was not handed over go with the sign-in.
  delete from auth.users where id = target_id;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'account_deleted', 'profile', target_id::text, jsonb_build_object('name', coalesce(nullif(btrim(gone.full_name), ''), 'someone without a name'), 'role', gone.role::text));
end;
$function$;
revoke all on function public.admin_delete_account(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_account(uuid) to authenticated, service_role;
