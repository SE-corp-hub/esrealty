-- One shared record of commissions (back office, 2026-12-30). Safe to run twice.
-- Apply with GitHub > Actions > Apply database migration (test, then apply), after 0025. It does not
-- depend on 0026. The app works before and after it: until it is applied an approval stays with the
-- person who made it, as before.
--
-- Until now an approval, a payment and the usual shares were saved only in the private record of the
-- person who made them (app_state), so nobody else saw them, and two people could see two different
-- amounts for the same sale.
--
--   1. commission_shares: the usual shares. One row for the office (set by a Super Admin) and one for a
--      broker who works with shares of their own. A sale uses its broker's row, else the office's.
--   2. commission_payouts: one row for each closed sale: to approve, approved, paid, by whom and when,
--      and the terms it was approved on, so changing the usual shares later never changes an approved
--      or paid commission.
--   3. commission_move() and commission_shares_save() are the only way to change them. They check who
--      asks, that the sale is closed, that nobody else moved it in between, and write the change log.
--   4. What Super Admins and brokers already approved, paid or set is copied over.
--
-- Read by Super Admins and by the broker of the sale. Agents and customers read nothing here.

-- 1. The usual shares ------------------------------------------------------------------------------
create table if not exists public.commission_shares (
  scope text primary key,                                          -- 'office', or the broker's id
  broker_id uuid unique references auth.users(id) on delete cascade, -- empty for the office
  gross_pct numeric not null check (gross_pct >= 0 and gross_pct <= 20),
  broker_share numeric not null check (broker_share >= 0 and broker_share <= 100),
  agent_share numeric not null check (agent_share >= 0 and agent_share <= 100),
  referral_share numeric not null check (referral_share >= 0 and referral_share <= 100),
  withholding_pct numeric not null default 0 check (withholding_pct >= 0 and withholding_pct <= 30),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint commission_shares_scope check ((scope = 'office' and broker_id is null) or (broker_id is not null and scope = broker_id::text)),
  constraint commission_shares_total check (round(broker_share + agent_share + referral_share, 2) = 100)
);

-- 2. The commission of a closed sale ---------------------------------------------------------------
create table if not exists public.commission_payouts (
  transaction_id text primary key references public.broker_transactions(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid')),
  terms jsonb not null default '{}'::jsonb check (jsonb_typeof(terms) = 'object' and pg_column_size(terms) <= 4000),
  approved_by uuid,                                                -- who, kept with the name as it was then
  approved_by_name text not null default '',
  approved_at timestamptz,
  paid_by uuid,
  paid_by_name text not null default '',
  paid_at timestamptz,
  history jsonb not null default '[]'::jsonb check (jsonb_typeof(history) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.commission_shares enable row level security;
alter table public.commission_payouts enable row level security;
revoke all on public.commission_shares, public.commission_payouts from public, anon, authenticated;
grant select on public.commission_shares, public.commission_payouts to authenticated;
grant all on public.commission_shares, public.commission_payouts to service_role;

drop policy if exists "commission shares read" on public.commission_shares;
create policy "commission shares read" on public.commission_shares as permissive for select to authenticated
  using (is_super_admin() or (transaction_current_user_is_broker() and (scope = 'office' or broker_id = auth.uid())));

create or replace function public.commission_mine(p_sale text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select public.is_super_admin() or (public.transaction_current_user_is_broker() and exists (
    select 1 from public.broker_transactions t where t.id = p_sale and t.broker_id = auth.uid()));
$function$;
revoke all on function public.commission_mine(text) from public, anon, authenticated;
grant execute on function public.commission_mine(text) to authenticated, service_role;

drop policy if exists "commission payouts read" on public.commission_payouts;
create policy "commission payouts read" on public.commission_payouts as permissive for select to authenticated
  using (commission_mine(transaction_id));

-- 3. Changing them ---------------------------------------------------------------------------------
-- p_from is the state the person saw. p_terms is what they approved: the price, the shares and the names.
create or replace function public.commission_move(p_sale text, p_from text, p_to text, p_terms jsonb default null)
returns public.commission_payouts language plpgsql security definer set search_path to 'public' as $function$
declare
  sale public.broker_transactions; row public.commission_payouts; who text;
begin
  if not public.commission_mine(p_sale) then
    raise exception 'Only the broker of this sale or a Super Admin can do that.' using errcode = '42501';
  end if;
  select * into sale from public.broker_transactions where id = p_sale for update;
  if not found then raise exception 'This sale is no longer on the list.'; end if;
  if coalesce((sale.payload ->> 'voided')::boolean, false) then raise exception 'This sale was cancelled, so it has no commission.'; end if;
  if coalesce(sale.payload ->> 'stage', '') not in ('doas', 'done') then raise exception 'The deed of this sale is not signed yet.'; end if;

  insert into public.commission_payouts (transaction_id) values (p_sale) on conflict (transaction_id) do nothing;
  select * into row from public.commission_payouts where transaction_id = p_sale for update;
  if row.status = p_to then return row; end if;     -- someone was faster and did the same
  if row.status is distinct from p_from then
    raise exception 'Someone else changed this commission just now. It shows the latest again.' using errcode = '40001';
  end if;
  if not ((row.status = 'pending' and p_to = 'approved') or (row.status = 'approved' and p_to in ('paid', 'pending')) or (row.status = 'paid' and p_to = 'approved')) then
    raise exception 'A commission is approved first, then paid.';
  end if;
  if row.status = 'pending' and (p_terms is null or jsonb_typeof(p_terms) <> 'object') then
    raise exception 'The shares are missing. Open the commission again.';
  end if;

  select coalesce(nullif(trim(p.full_name), ''), u.email, '') into who
    from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  update public.commission_payouts c set
    status = p_to,
    terms = case when row.status = 'pending' then p_terms when p_to = 'pending' then '{}'::jsonb else c.terms end,
    approved_by = case when row.status = 'pending' then auth.uid() when p_to = 'pending' then null else c.approved_by end,
    approved_by_name = case when row.status = 'pending' then who when p_to = 'pending' then '' else c.approved_by_name end,
    approved_at = case when row.status = 'pending' then now() when p_to = 'pending' then null else c.approved_at end,
    paid_by = case when p_to = 'paid' then auth.uid() end,
    paid_by_name = case when p_to = 'paid' then who else '' end,
    paid_at = case when p_to = 'paid' then now() end,
    history = case when jsonb_array_length(c.history) < 200 then c.history else c.history - 0 end
      || jsonb_build_array(jsonb_build_object('at', now(), 'by', who, 'from', row.status, 'to', p_to)),
    updated_at = now()
  where c.transaction_id = p_sale returning * into row;
  perform public.audit_log('commission_' || p_to, 'broker_transaction', p_sale, jsonb_build_object('from', p_from, 'to', p_to));
  return row;
end;
$function$;
revoke all on function public.commission_move(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.commission_move(text, text, text, jsonb) to authenticated, service_role;

-- A Super Admin saves the office's shares; a broker saves their own. A broker who sends nothing goes
-- back to the office's.
create or replace function public.commission_shares_save(p_gross numeric, p_broker numeric, p_agent numeric, p_referral numeric, p_tax numeric)
returns public.commission_shares language plpgsql security definer set search_path to 'public' as $function$
declare
  mine uuid := case when public.is_super_admin() then null else auth.uid() end; row public.commission_shares;
begin
  if not (public.is_super_admin() or public.transaction_current_user_is_broker()) then
    raise exception 'Only a broker or a Super Admin can set the shares.' using errcode = '42501';
  end if;
  if p_gross is null and mine is not null then
    delete from public.commission_shares where scope = mine::text;
    select * into row from public.commission_shares where scope = 'office';
    return row;
  end if;
  insert into public.commission_shares (scope, broker_id, gross_pct, broker_share, agent_share, referral_share, withholding_pct, updated_by)
  values (coalesce(mine::text, 'office'), mine, p_gross, p_broker, p_agent, p_referral, coalesce(p_tax, 0), auth.uid())
  on conflict (scope) do update set gross_pct = excluded.gross_pct, broker_share = excluded.broker_share, agent_share = excluded.agent_share,
    referral_share = excluded.referral_share, withholding_pct = excluded.withholding_pct, updated_by = excluded.updated_by, updated_at = now()
  returning * into row;
  perform public.audit_log('commission_shares', 'commission_shares', row.scope,
    jsonb_build_object('gross', p_gross, 'broker', p_broker, 'agent', p_agent, 'referral', p_referral, 'tax', p_tax));
  return row;
end;
$function$;
revoke all on function public.commission_shares_save(numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.commission_shares_save(numeric, numeric, numeric, numeric, numeric) to authenticated, service_role;

-- 4. What was already approved, paid or set ----------------------------------------------------------
-- For each closed sale the furthest state counts. Nothing already in the new tables is touched.
create or replace function pg_temp.at_or_null(v text) returns timestamptz language plpgsql as $$
begin return v::timestamptz; exception when others then return null; end $$;
create or replace function pg_temp.num_or(v text, d numeric) returns numeric language plpgsql as $$
begin return coalesce(nullif(v, '')::numeric, d); exception when others then return d; end $$;

insert into public.commission_payouts (transaction_id, status, terms, approved_by, approved_by_name, approved_at, paid_by, paid_by_name, paid_at, history)
select distinct on (t.id) t.id, x.p ->> 'status',
  -- the price, the names and the shares this person was looking at
  case when jsonb_typeof(x.p -> 'terms') = 'object' then x.p -> 'terms' else jsonb_strip_nulls(jsonb_build_object(
    'price', pg_temp.num_or(replace(t.payload ->> 'price', ',', ''), 0), 'agentName', coalesce(t.payload ->> 'agentName', ''), 'referralName', coalesce(t.payload ->> 'referralName', ''),
    'grossPct', pg_temp.num_or(t.payload #>> '{commission,grossPct}', pg_temp.num_or(s.payload #>> '{commission,settings,grossPct}', 3)),
    'brokerShare', pg_temp.num_or(t.payload #>> '{commission,brokerShare}', pg_temp.num_or(s.payload #>> '{commission,settings,brokerShare}', 40)),
    'agentShare', pg_temp.num_or(t.payload #>> '{commission,agentShare}', pg_temp.num_or(s.payload #>> '{commission,settings,agentShare}', 50)),
    'referralShare', pg_temp.num_or(t.payload #>> '{commission,referralShare}', pg_temp.num_or(s.payload #>> '{commission,settings,referralShare}', 10)),
    'withholdingPct', pg_temp.num_or(s.payload #>> '{commission,settings,withholdingPct}', 0),
    'cobrokeName', t.payload #>> '{commission,cobrokeName}', 'cobrokePct', pg_temp.num_or(t.payload #>> '{commission,cobrokePct}', null))) end,
  s.owner_id, left(coalesce(x.p ->> 'approvedBy', ''), 200), pg_temp.at_or_null(x.p ->> 'approvedAt'),
  case when x.p ->> 'status' = 'paid' then s.owner_id end, case when x.p ->> 'status' = 'paid' then left(coalesce(x.p ->> 'paidBy', ''), 200) else '' end,
  case when x.p ->> 'status' = 'paid' then pg_temp.at_or_null(x.p ->> 'paidAt') end,
  case when jsonb_typeof(x.p -> 'history') = 'array' and jsonb_array_length(x.p -> 'history') <= 200 then x.p -> 'history' else '[]'::jsonb end
from public.app_state s
join public.profiles me on me.id = s.owner_id and me.registration_status = 'approved' and me.role in ('super-admin', 'broker')
cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload #> '{commission,payouts}') = 'array' then s.payload #> '{commission,payouts}' else '[]'::jsonb end) x(p)
join public.broker_transactions t on t.id = x.p ->> 'transactionId' and (me.role = 'super-admin' or t.broker_id = me.id)
where x.p ->> 'status' in ('approved', 'paid')
order by t.id, (x.p ->> 'status' = 'paid') desc, pg_temp.at_or_null(x.p ->> 'approvedAt') desc nulls last
on conflict (transaction_id) do nothing;

insert into public.commission_shares (scope, broker_id, gross_pct, broker_share, agent_share, referral_share, withholding_pct, updated_by, updated_at)
select distinct on (scope) scope, broker_id, g, b, a, r, w, owner_id, updated_at from (
  select case when me.role = 'broker' then s.owner_id::text else 'office' end as scope, case when me.role = 'broker' then s.owner_id end as broker_id,
    pg_temp.num_or(c.v ->> 'grossPct', 3) as g, pg_temp.num_or(c.v ->> 'brokerShare', 40) as b, pg_temp.num_or(c.v ->> 'agentShare', 50) as a,
    pg_temp.num_or(c.v ->> 'referralShare', 10) as r, pg_temp.num_or(c.v ->> 'withholdingPct', 0) as w, s.owner_id, s.updated_at
  from public.app_state s
  join public.profiles me on me.id = s.owner_id and me.registration_status = 'approved' and me.role in ('super-admin', 'broker')
  cross join lateral (select s.payload #> '{commission,settings}' as v) c
  where jsonb_typeof(c.v) = 'object'
) z
where round(b + a + r, 2) = 100 and least(g, b, a, r, w) >= 0 and g <= 20 and greatest(b, a, r) <= 100 and w <= 30
  and (g, b, a, r, w) is distinct from (3, 40, 50, 10, 0)
order by scope, updated_at desc
on conflict (scope) do nothing;

-- Check: tables 2, read_rules 2, ways_in 2, open_to_visitors 0, writable_by_hand 0.
select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname in ('commission_shares', 'commission_payouts') and relrowsecurity)::int as tables,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('commission_shares', 'commission_payouts') and cmd = 'SELECT')::int as read_rules,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('commission_move', 'commission_shares_save'))::int as ways_in,
  (has_table_privilege('anon', 'public.commission_payouts', 'select') or has_table_privilege('anon', 'public.commission_shares', 'select')
    or has_function_privilege('anon', 'public.commission_move(text, text, text, jsonb)', 'execute'))::int as open_to_visitors,
  (has_table_privilege('authenticated', 'public.commission_payouts', 'insert,update,delete') or has_table_privilege('authenticated', 'public.commission_shares', 'insert,update,delete'))::int as writable_by_hand;
