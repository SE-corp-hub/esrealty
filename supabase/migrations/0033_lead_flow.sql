-- How a customer reaches the right broker (2026-12-31). Safe to run twice.
-- Apply with GitHub > Actions > Apply database migration (test, then apply), AFTER 0032, and BEFORE deploying
-- `listing-api`, `location-report`, `report-order` and `fb-leads`. The app works before and after it.
--
-- The owner's rules (31 December): the office manages brokers, a broker manages their own agents, and an inquiry goes
-- to the broker who handles the listing, by itself, right away.
--
--   shared_listings.broker_id   the broker who handles a listing. The one who typed it stays in owner_id.
--   crm_leads.broker_id         the broker whose team has the customer. Another team cannot open them any more.
--   crm_leads.flow              office    nobody has them: the office sends them to a broker
--                               sent      with a broker who has not accepted yet
--                               accepted  the broker has them and still has to call or give them to an agent
--                               given     with an agent who still has to call
--                               working   somebody made the first step; no time limit runs any more
--                               (empty)   a customer typed in by hand, or an inquiry from before this change
--   crm_leads_route()           ONE rule for all six forms of the website: listing, agent page, a customer we know,
--                               town, brokers in turn, office.
--   lead_send(), lead_accept(), lead_return()   the only ways to move a customer. Saving the form never moves one.
--   lead_handovers              who had them, when and why.
--   lead_flow_sweep()           the time limits, every five minutes. Only for inquiries that arrive after this change.
--   broker_desks, team_asks     a broker's own choices (away, who calls) and agents who ask to join a team.

-- 1. Columns and tables ----------------------------------------------------------------------------

alter table public.shared_listings add column if not exists broker_id uuid references auth.users(id) on delete set null;
alter table public.shared_listings add column if not exists publish_asked_at timestamptz;
create index if not exists shared_listings_broker_idx on public.shared_listings (broker_id);

alter table public.crm_leads add column if not exists broker_id uuid references auth.users(id) on delete set null;
alter table public.crm_leads add column if not exists from_site boolean not null default false;
alter table public.crm_leads add column if not exists flow text;
alter table public.crm_leads add column if not exists flow_why text not null default '';
alter table public.crm_leads add column if not exists first_choice uuid;
alter table public.crm_leads add column if not exists sent_at timestamptz;
alter table public.crm_leads add column if not exists due_at timestamptz;
alter table public.crm_leads add column if not exists accepted_at timestamptz;
alter table public.crm_leads add column if not exists late_at timestamptz;
alter table public.crm_leads add column if not exists reminded_at timestamptz;
alter table public.crm_leads add column if not exists quiet_at timestamptz;
alter table public.crm_leads drop constraint if exists crm_leads_flow_check;
alter table public.crm_leads add constraint crm_leads_flow_check check (flow is null or flow in ('office', 'sent', 'accepted', 'given', 'working'));
create index if not exists crm_leads_broker_idx on public.crm_leads (broker_id);
create index if not exists crm_leads_flow_idx on public.crm_leads (flow) where flow in ('office', 'sent', 'accepted', 'given');

create table if not exists public.lead_handovers (
  id bigint generated always as identity primary key,
  lead_id text not null references public.crm_leads(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('arrived', 'sent', 'given', 'accepted', 'returned', 'taken', 'late', 'not_called', 'called', 'not_real', 'same_customer')),
  by_id uuid,
  from_id uuid,
  to_id uuid,
  broker_id uuid,
  other_lead text,
  note text not null default ''
);
create index if not exists lead_handovers_lead on public.lead_handovers (lead_id, at);
create index if not exists lead_handovers_broker on public.lead_handovers (broker_id, at);
alter table public.lead_handovers enable row level security;
revoke all on public.lead_handovers from anon, authenticated;

create table if not exists public.broker_desks (
  broker_id uuid primary key references public.profiles(id) on delete cascade,
  away_until date,
  give text not null default 'me' check (give in ('me', 'writer', 'turns')),
  next integer not null default 0,
  agents_publish boolean not null default false,
  join_code text unique,
  updated_at timestamptz not null default now()
);
alter table public.broker_desks enable row level security;
revoke all on public.broker_desks from anon, authenticated;

create table if not exists public.team_asks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  broker_id uuid not null references public.profiles(id) on delete cascade,
  asked_at timestamptz not null default now(),
  answered_at timestamptz,
  answer boolean,
  note text not null default ''
);
create index if not exists team_asks_broker on public.team_asks (broker_id) where answered_at is null;
alter table public.team_asks enable row level security;
revoke all on public.team_asks from anon, authenticated;

-- 2. Small helpers ---------------------------------------------------------------------------------

create or replace function public.is_live_broker(p uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = p and role::text = 'broker' and registration_status = 'approved') $$;

-- The broker somebody answers to: themselves for a broker, their broker for an agent. Empty when that broker is not approved.
create or replace function public.lead_home_broker(p uuid) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select b.id from public.profiles me
    join public.profiles b on b.id = case me.role::text when 'broker' then me.id when 'agent' then me.broker end
   where me.id = p and me.registration_status = 'approved' and b.role::text = 'broker' and b.registration_status = 'approved' $$;

create or replace function public.broker_is_away(p uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.broker_desks where broker_id = p and away_until >= (now() at time zone 'Asia/Manila')::date) $$;

create or replace function public.listing_handler(p_listing text) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select l.broker_id from public.shared_listings l where l.id = p_listing and public.is_live_broker(l.broker_id) $$;

-- The owner's time limits (site setting leadFlow), with a safe answer for a broken value.
create or replace function public.lead_flow_cfg() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with s as (select coalesce((select value from public.site_settings where key = 'leadFlow' and jsonb_typeof(value) = 'object'), '{}'::jsonb) as v),
       d(k, dflt, lo, hi) as (values ('accept_hours', 2, 0.25, 48), ('call_hours', 2, 0.25, 48), ('open', 8, 0, 23), ('close', 18, 1, 24), ('quiet_days', 7, 1, 60))
  select jsonb_object_agg(k, case when s.v ->> k ~ '^\d{1,3}(\.\d+)?$' then least(greatest((s.v ->> k)::numeric, lo), hi) else dflt end) from d, s $$;

-- The moment p_hours office hours after p_from, on Philippine time. Every day counts.
create or replace function public.office_due(p_from timestamptz, p_hours numeric) returns timestamptz
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  cfg jsonb := public.lead_flow_cfg();
  o interval := make_interval(secs => (cfg ->> 'open')::numeric * 3600);
  c interval := make_interval(secs => (cfg ->> 'close')::numeric * 3600);
  t timestamp := p_from at time zone 'Asia/Manila';
  need interval := make_interval(secs => greatest(p_hours, 0) * 3600);
begin
  if c <= o then return p_from + need; end if;
  for i in 1..400 loop
    if t < date_trunc('day', t) + o then t := date_trunc('day', t) + o; end if;
    if t < date_trunc('day', t) + c then
      if t + need <= date_trunc('day', t) + c then return (t + need) at time zone 'Asia/Manila'; end if;
      need := need - (date_trunc('day', t) + c - t);
    end if;
    t := date_trunc('day', t) + interval '1 day' + o;
  end loop;
  return t at time zone 'Asia/Manila';
end $function$;

-- "3:15 PM today", "9:00 AM tomorrow", "9:00 AM on January 4".
create or replace function public.flow_time(p timestamptz) returns text
language sql stable set search_path to 'public' as $$
  select to_char(p at time zone 'Asia/Manila', 'FMHH12:MI AM') || case (p at time zone 'Asia/Manila')::date - (now() at time zone 'Asia/Manila')::date
    when 0 then ' today' when 1 then ' tomorrow' else ' on ' || to_char(p at time zone 'Asia/Manila', 'FMMonth FMDD') end $$;

-- Words somebody typed, before the next sentence: with its full stop, or nothing.
create or replace function public.flow_note(p text) returns text
language sql immutable as $$ select coalesce(regexp_replace(nullif(btrim(p), ''), '([^.!?])$', '\1.') || ' ', '') $$;

create or replace function public.flow_line(p_payload jsonb, p_text text) returns jsonb
language sql stable set search_path to 'public' as $$
  select coalesce(p_payload, '{}'::jsonb) || jsonb_build_object('activity',
    case when jsonb_typeof(p_payload -> 'activity') = 'array' then p_payload -> 'activity' else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object('date', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'text', p_text))) $$;

-- 3. Who may see a customer ------------------------------------------------------------------------

-- The broker whose team has the customer.
create or replace function public.lead_of_my_team(p_broker uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select p_broker is not null and p_broker = auth.uid() and public.is_live_broker(auth.uid()) $$;

-- Somebody who typed a customer in keeps seeing them while the customer is still with their own team.
create or replace function public.lead_still_here(p_broker uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select p_broker is null or p_broker = auth.uid() or p_broker = public.lead_home_broker(auth.uid()) $$;

drop policy if exists "crm_leads select own or team" on public.crm_leads;
create policy "crm_leads select own or team" on public.crm_leads for select using (
  public.is_super_admin() or (public.crm_current_user_is_approved() and (
    assigned_to_id = auth.uid() or public.lead_of_my_team(broker_id)
    or (created_by = auth.uid() and not from_site and public.lead_still_here(broker_id)))));
drop policy if exists "crm_leads update own or team" on public.crm_leads;
create policy "crm_leads update own or team" on public.crm_leads for update using (
  public.is_super_admin() or (public.crm_current_user_is_approved() and (
    assigned_to_id = auth.uid() or public.lead_of_my_team(broker_id)
    or (created_by = auth.uid() and not from_site and public.lead_still_here(broker_id)))))
  with check (
  public.is_super_admin() or (public.crm_current_user_is_approved() and (
    assigned_to_id = auth.uid() or public.lead_of_my_team(broker_id)
    or (created_by = auth.uid() and not from_site and public.lead_still_here(broker_id)))));
-- A customer from the website is marked lost, never deleted. Only the office deletes one.
drop policy if exists "crm_leads delete own or team" on public.crm_leads;
create policy "crm_leads delete own or team" on public.crm_leads for delete using (
  public.is_super_admin() or (public.crm_current_user_is_approved() and not from_site
    and (public.lead_of_my_team(broker_id) or (created_by = auth.uid() and public.lead_still_here(broker_id)))));

-- 4. Where a customer goes -------------------------------------------------------------------------

-- Which agent gets an inquiry at once, when the broker chose that: the one who wrote the listing, or the next in turn.
create or replace function public.desk_pick(p_broker uuid, p_first uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare d record; ids uuid[]; n integer;
begin
  select * into d from public.broker_desks where broker_id = p_broker for update;
  if d.broker_id is null or d.give = 'me' then return null; end if;
  if d.give = 'writer' then return case when p_first <> p_broker and public.lead_home_broker(p_first) = p_broker then p_first end; end if;
  select array_agg(id order by full_name, id) into ids from public.profiles where broker = p_broker and role::text = 'agent' and registration_status = 'approved';
  if coalesce(cardinality(ids), 0) = 0 then return null; end if;
  n := mod(greatest(d.next, 0), cardinality(ids));
  update public.broker_desks set next = n + 1 where broker_id = p_broker;
  return ids[n + 1];
end $function$;

-- Writes on a lead who has it now and until when. It saves nothing: the caller does.
-- p_to empty: the office. p_keep: the broker takes it personally, so it counts as accepted.
create or replace function public.lead_place(l public.crm_leads, p_to uuid, p_first uuid, p_why text, p_keep boolean default false) returns public.crm_leads
language plpgsql security definer set search_path to 'public' as $function$
declare
  cfg jsonb := public.lead_flow_cfg();
  who record; pick uuid; begun boolean; day_hours numeric; old boolean;
begin
  begun := coalesce(nullif(l.payload ->> 'status', ''), 'new') <> 'new';
  -- An old customer who is handed on gets one office day instead of the usual hours.
  old := l.created_at < now() - interval '3 days';
  day_hours := greatest((cfg ->> 'close')::numeric - (cfg ->> 'open')::numeric, 1);
  l.sent_at := now(); l.due_at := null; l.accepted_at := null; l.late_at := null; l.reminded_at := null; l.first_choice := null;
  l.flow_why := left(coalesce(btrim(p_why), ''), 300);
  select id, role::text as role, coalesce(nullif(btrim(full_name), ''), 'Agent') as name into who from public.profiles
   where id = p_to and registration_status = 'approved' and role::text in ('super-admin', 'broker', 'agent');
  if who.id is null then
    l.flow := 'office'; l.assigned_to_id := null; l.assigned_to := ''; l.broker_id := null;
  else
    if who.role = 'broker' then
      l.broker_id := who.id;
      pick := case when p_keep then null else public.desk_pick(who.id, p_first) end;
      if pick is not null then select id, 'agent' as role, coalesce(nullif(btrim(full_name), ''), 'Agent') as name into who from public.profiles where id = pick; end if;
    else
      l.broker_id := public.lead_home_broker(who.id);
    end if;
    l.assigned_to_id := who.id; l.assigned_to := who.name;
    if who.role = 'broker' and not p_keep then
      l.flow := 'sent';
      l.first_choice := case when p_first <> who.id and public.lead_home_broker(p_first) = who.id then p_first end;
      l.due_at := public.office_due(now(), case when old then greatest((cfg ->> 'accept_hours')::numeric, day_hours) else (cfg ->> 'accept_hours')::numeric end);
    else
      l.accepted_at := now();
      l.flow := case when begun then 'working' when who.role = 'agent' then 'given' else 'accepted' end;
      if not begun and who.role <> 'super-admin' then
        l.due_at := public.office_due(now(), case when old then greatest((cfg ->> 'call_hours')::numeric, day_hours) else (cfg ->> 'call_hours')::numeric end);
      end if;
    end if;
  end if;
  l.payload := coalesce(l.payload, '{}'::jsonb) || jsonb_build_object('assignedToId', coalesce(l.assigned_to_id::text, ''), 'assignedTo', l.assigned_to);
  return l;
end $function$;

-- The people a town or the turns point at, as brokers: an agent stands for their broker and is offered as the first
-- choice. Brokers who are away or no longer approved are skipped.
create or replace function public.routing_brokers(p_list jsonb, p_brokers_only boolean, out ids uuid[], out firsts uuid[])
language sql stable security definer set search_path to 'public' as $$
  with p as (
    select x.id, x.ord, coalesce(public.lead_home_broker(x.id), x.id) as home
      from unnest(public.routing_people(p_list, p_brokers_only)) with ordinality as x(id, ord)
  ), one as (select distinct on (home) home, id, ord from p where not public.broker_is_away(home) order by home, ord)
  select coalesce(array_agg(home order by ord), '{}'), coalesce(array_agg(case when id <> home then id end order by ord), '{}') from one $$;

-- The newest earlier lead with the same phone or email.
create or replace function public.lead_same_person(p_id text, p_payload jsonb) returns public.crm_leads
language sql stable security definer set search_path to 'public' as $$
  select l.* from public.crm_leads l
   where l.id <> p_id
     and ((public.crm_norm_phone(p_payload ->> 'phone') is not null and public.crm_norm_phone(l.payload ->> 'phone') = public.crm_norm_phone(p_payload ->> 'phone'))
       or (public.crm_norm_email(p_payload ->> 'email') is not null and public.crm_norm_email(l.payload ->> 'email') = public.crm_norm_email(p_payload ->> 'email')))
   order by l.created_at desc limit 1 $$;

-- The one rule. A form of the website saves a lead with nobody signed in; whom the form wrote on it does not matter
-- when a listing says who handles it.
create or replace function public.crm_leads_route() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  me record; lst record; prev public.crm_leads; cfg jsonb; ids uuid[] := '{}'; firsts uuid[] := '{}';
  given uuid := new.assigned_to_id;
  page uuid; target uuid; first uuid; hb uuid; pick integer;
  why text := ''; town text := ''; stop boolean := false; turn text[]; line text;
begin
  new.flow := null; new.flow_why := ''; new.first_choice := null; new.sent_at := null; new.due_at := null;
  new.accepted_at := null; new.late_at := null; new.reminded_at := null; new.quiet_at := null; new.broker_id := null;

  -- Typed in by somebody of the staff.
  select id, role::text as role, coalesce(nullif(btrim(full_name), ''), 'Agent') as name into me from public.profiles
   where id = auth.uid() and role::text in ('super-admin', 'broker', 'agent');
  if me.id is not null then
    new.from_site := false;
    if me.role = 'super-admin' then
      hb := public.lead_home_broker(given);
      if hb is not null then new := public.lead_place(new, hb, case when hb <> given then given end, 'From our office'); end if;
      return new;
    end if;
    new.broker_id := public.lead_home_broker(me.id);
    if given is not null and given <> me.id then
      if me.role = 'broker' and given <> me.id and public.lead_home_broker(given) = me.id then
        return public.lead_place(new, given, null, '');
      end if;
      -- Another team's person: the customer stays with whoever typed them in.
      new.assigned_to_id := me.id; new.assigned_to := me.name;
      new.payload := coalesce(new.payload, '{}'::jsonb) || jsonb_build_object('assignedToId', me.id::text, 'assignedTo', me.name);
    end if;
    return new;
  end if;

  new.from_site := true;
  begin
    select l.id, l.title, l.owner_id, l.broker_id, l.city into lst from public.shared_listings l where l.id = nullif(new.payload ->> 'listingId', '');
    -- The person whose page it came from, or whom the form chose. On a listing without a page that is only its writer.
    select p.id into page from public.profiles p
     where p.registration_status = 'approved' and p.role::text in ('broker', 'agent')
       and p.id::text = coalesce(nullif(new.payload ->> 'agentPageId', ''), case when lst.id is null then given::text end);
    prev := public.lead_same_person(new.id, new.payload);

    if lst.id is not null then
      target := public.listing_handler(lst.id);
      if target is not null then
        why := 'they handle the listing';
        first := case when lst.owner_id <> target and public.lead_home_broker(lst.owner_id) = target then lst.owner_id
                      when page <> target and public.lead_home_broker(page) = target then page end;
      elsif page is not null and public.lead_home_broker(page) is not null then
        target := public.lead_home_broker(page); first := page; why := 'from the page of ' || public.person_name(page);
      elsif lst.broker_id is not null then
        stop := true; why := 'The broker of this listing has no access any more.';
      else
        town := public.agent_town_slug(lst.city);
      end if;
    elsif page is not null then
      hb := public.lead_home_broker(page);
      -- Advice from a broker and an appraisal are never for a salesperson.
      if hb is not null and coalesce(new.payload ->> 'channel', '') in ('broker-consultation', 'professional-appraisal-request') then target := hb; first := page;
      else target := page; end if;
      why := 'from the page of ' || public.person_name(page);
    end if;

    if target is null and not stop and prev.id is not null then
      hb := coalesce(public.lead_home_broker(prev.assigned_to_id), case when public.is_live_broker(prev.broker_id) then prev.broker_id end);
      if hb is not null then
        target := hb; first := prev.assigned_to_id; why := 'this customer is with them already';
      elsif exists (select 1 from public.profiles where id = prev.assigned_to_id and registration_status = 'approved' and role::text = 'agent') then
        target := prev.assigned_to_id; why := 'this customer is with them already';
      end if;
    end if;
    if public.broker_is_away(target) then
      stop := true; why := public.person_name(target) || ' is away. ' || case when lst.id is not null then 'They handle this listing.' else '' end; target := null; first := null;
    end if;

    if target is null and not stop then
      select value into cfg from public.site_settings where key = 'leadRouting' for update;
      if coalesce(cfg ->> 'enabled', '') = 'true' then
        if new.payload ? 'fullReport' then
          town := public.agent_town_slug(coalesce(new.payload -> 'fullReport' -> 'inputs' ->> 'municipality', new.payload -> 'fullReport' -> 'location' ->> 'town'));
        elsif town = '' then town := public.agent_town_slug(new.payload ->> 'town'); end if;
        if town <> '' then
          select r.ids, r.firsts into ids, firsts from public.routing_brokers(cfg -> 'towns' -> town, false) r;
          turn := array['townNext', town]; why := 'town rule';
          if cardinality(ids) > 0 and jsonb_typeof(cfg -> 'townNext') is distinct from 'object' then cfg := cfg || '{"townNext": {}}'; end if;
        end if;
        if cardinality(ids) = 0 then
          select r.ids, r.firsts into ids, firsts from public.routing_brokers(cfg -> 'brokers', true) r;
          turn := array['next']; why := 'in turn';
        end if;
        if cardinality(ids) > 0 then
          pick := mod(greatest(case when cfg #>> turn ~ '^\d{1,8}$' then (cfg #>> turn)::integer else 0 end, 0), cardinality(ids));
          target := ids[pick + 1]; first := firsts[pick + 1]; why := 'lead sharing, ' || why;
          update public.site_settings set value = jsonb_set(cfg, turn, to_jsonb(pick + 1)) where key = 'leadRouting';
        end if;
      end if;
      if target is null then why := case when lst.id is not null then 'This listing has no broker yet.' else '' end; end if;
    end if;

    new := public.lead_place(new, target, first, case when target is null then why else upper(left(why, 1)) || substr(why, 2) end);
    if new.created_at < now() then new.sent_at := new.created_at; end if;
    if coalesce(new.payload ->> 'channel', '') in ('broker-consultation', 'professional-appraisal-request') then new.first_choice := null; end if;
    -- The same customer: the team that has them already reads it here. When it is another team, only the office is told
    -- (crm_leads_flow_log).
    line := '';
    if prev.id is not null and (new.broker_id = prev.broker_id or new.assigned_to_id = prev.assigned_to_id) then
      new.payload := new.payload || jsonb_build_object('possibleDuplicateOf', prev.id, 'possibleDuplicateRef', coalesce(prev.ref, ''));
      line := 'Same phone or email as lead ' || coalesce(nullif(prev.ref, ''), prev.id) || ': possibly the same person. ';
    end if;
    if new.assigned_to_id is not null then line := line || 'Assigned to ' || new.assigned_to || ' automatically (' || why || ')'; end if;
    if line <> '' then new.payload := public.flow_line(new.payload, line); end if;
  exception when others then
    raise warning 'crm_leads_route: %', sqlerrm;  -- this must never stop a customer from being saved
    new.flow := 'office'; new.flow_why := ''; new.assigned_to_id := null; new.assigned_to := ''; new.broker_id := null; new.sent_at := now();
  end;
  return new;
end $function$;
drop trigger if exists crm_leads_dedupe on public.crm_leads;
drop function if exists public.crm_leads_dedupe();

-- 5. Saving a customer never moves them ------------------------------------------------------------

-- The app, an old copy left open on a phone, or anybody with the address of the database: who has a customer changes
-- only through the functions in part 6.
create or replace function public.crm_leads_a_keep() returns trigger
language plpgsql set search_path to 'public' as $function$
begin
  if current_user in ('authenticated', 'anon') then
    new.assigned_to_id := old.assigned_to_id; new.assigned_to := old.assigned_to; new.broker_id := old.broker_id; new.from_site := old.from_site;
    new.flow := old.flow; new.flow_why := old.flow_why; new.first_choice := old.first_choice; new.sent_at := old.sent_at; new.due_at := old.due_at;
    new.accepted_at := old.accepted_at; new.late_at := old.late_at; new.reminded_at := old.reminded_at; new.quiet_at := old.quiet_at; new.created_at := old.created_at;
    new.payload := new.payload || jsonb_build_object('assignedToId', coalesce(old.assigned_to_id::text, ''), 'assignedTo', old.assigned_to);
  end if;
  return new;
end $function$;
drop trigger if exists crm_leads_a_keep on public.crm_leads;
create trigger crm_leads_a_keep before update on public.crm_leads for each row execute function public.crm_leads_a_keep();

-- The first step ends the clock. And a move made by an older function (a person who leaves) follows the same rules.
create or replace function public.crm_leads_follow() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  was text := coalesce(nullif(old.payload ->> 'status', ''), 'new');
  is_now text := coalesce(nullif(new.payload ->> 'status', ''), 'new');
begin
  if new.assigned_to_id is distinct from old.assigned_to_id and coalesce(current_setting('flow.move', true), '') <> '1' then
    if old.flow in ('sent', 'accepted', 'given') then new := public.lead_place(new, new.assigned_to_id, null, new.flow_why);
    elsif new.assigned_to_id is not null then new.broker_id := public.lead_home_broker(new.assigned_to_id); if new.flow = 'office' then new.flow := null; end if; end if;
  end if;
  if is_now <> was and is_now <> 'new' and new.flow in ('office', 'sent', 'accepted', 'given') and new.flow is not distinct from old.flow then
    if new.assigned_to_id is null and auth.uid() is not null then
      new.assigned_to_id := auth.uid();
      select coalesce(nullif(btrim(full_name), ''), 'Agent') into new.assigned_to from public.profiles where id = auth.uid();
      new.payload := new.payload || jsonb_build_object('assignedToId', new.assigned_to_id::text, 'assignedTo', new.assigned_to);
    end if;
    new.flow := 'working'; new.due_at := null; new.late_at := null; new.accepted_at := coalesce(new.accepted_at, now());
    insert into public.lead_handovers (lead_id, kind, by_id, to_id, broker_id) values (new.id, 'called', auth.uid(), new.assigned_to_id, new.broker_id);
  end if;
  return new;
end $function$;
drop trigger if exists crm_leads_follow on public.crm_leads;
create trigger crm_leads_follow before update on public.crm_leads for each row execute function public.crm_leads_follow();

-- updated_at is what the app compares before it saves. A stamp of the clock is not somebody's change.
create or replace function public.crm_leads_touch() returns trigger
language plpgsql set search_path to 'public' as $function$
begin
  if row(new.payload, new.name, new.ref, new.assigned_to_id, new.created_by) is not distinct from row(old.payload, old.name, old.ref, old.assigned_to_id, old.created_by) then
    new.updated_at := old.updated_at;
  else new.updated_at := now(); end if;
  return new;
end $function$;
drop trigger if exists crm_leads_set_updated_at on public.crm_leads;
create trigger crm_leads_set_updated_at before update on public.crm_leads for each row execute function public.crm_leads_touch();

create or replace function public.crm_leads_flow_log() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare prev public.crm_leads;
begin
  begin
    if new.flow is not null then
      insert into public.lead_handovers (lead_id, kind, by_id, to_id, broker_id, note)
      values (new.id, case new.flow when 'office' then 'arrived' when 'sent' then 'sent' else 'given' end, auth.uid(), new.assigned_to_id, new.broker_id, new.flow_why);
    end if;
    if new.from_site then
      prev := public.lead_same_person(new.id, new.payload);
      if prev.id is not null and new.payload ->> 'possibleDuplicateOf' is null then
        insert into public.lead_handovers (lead_id, kind, other_lead, to_id, note)
        values (new.id, 'same_customer', prev.id, prev.assigned_to_id, 'Same phone or email as ' || coalesce(nullif(prev.ref, ''), nullif(prev.name, ''), 'an earlier lead')
          || case when prev.assigned_to_id is not null then ', who is with ' || public.person_name(prev.assigned_to_id) else '' end || '.');
      end if;
    end if;
  exception when others then raise warning 'crm_leads_flow_log: %', sqlerrm; end;
  return new;
end $function$;
drop trigger if exists crm_leads_flow_log on public.crm_leads;
create trigger crm_leads_flow_log after insert on public.crm_leads for each row execute function public.crm_leads_flow_log();

-- Who hears about it. Titles stay as they were; the text says until when.
create or replace function public.notify_on_lead() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  r record;
  back boolean;
  actor uuid := auth.uid();
  who text := coalesce(nullif(btrim(new.name), ''), 'a new lead');
  src text := case when nullif(btrim(new.payload ->> 'listingTitle'), '') is not null then 'About ' || btrim(new.payload ->> 'listingTitle') || '. '
                   else coalesce('From ' || nullif(btrim(new.payload ->> 'source'), '') || '. ', '') end;
  act text := case when new.due_at is null then 'Open Leads to call them.' when new.flow = 'sent' then 'Accept it before ' || public.flow_time(new.due_at) || '.'
                   else 'Call them before ' || public.flow_time(new.due_at) || '.' end;
begin
  if coalesce(current_setting('flow.quiet', true), '') = '1' then return new; end if;
  begin
    if new.assigned_to_id is null then
      if tg_op = 'UPDATE' and (old.assigned_to_id is null or new.flow is distinct from 'office') then return new; end if;
      for r in select id from public.profiles where registration_status = 'approved' and role::text = 'super-admin' and id is distinct from actor loop
        perform public.notify_user(r.id, 'lead', case when tg_op = 'UPDATE' then 'Sent back to you: ' else 'New lead: ' end || who,
          src || case when new.flow = 'office' then public.flow_note(new.flow_why) || 'Send it to a broker.' else 'Not assigned to anyone yet.' end, 'leads');
      end loop;
    elsif tg_op = 'INSERT' or new.assigned_to_id is distinct from old.assigned_to_id then
      if new.assigned_to_id is distinct from actor then
        -- An agent who gives a customer back says why, and a note typed for the next person goes along.
        back := tg_op = 'UPDATE' and new.assigned_to_id = new.broker_id and old.broker_id = new.broker_id and actor = old.assigned_to_id;
        perform public.notify_user(new.assigned_to_id, 'lead', case when tg_op = 'INSERT' then 'New lead for you: ' when back then public.person_name(actor) || ' gave back ' else 'Lead assigned to you: ' end || who,
          src || case when tg_op = 'UPDATE' and new.flow_why !~* '^(they handle the listing|from the page of|lead sharing|this customer is with them)' then public.flow_note(new.flow_why) else '' end || coalesce(act, ''), 'leads');
      end if;
      -- An inquiry that went straight to an agent: their broker knows.
      if tg_op = 'INSERT' and new.from_site and new.broker_id is distinct from new.assigned_to_id and new.broker_id is not null then
        perform public.notify_user(new.broker_id, 'lead', 'New lead for ' || public.person_name(new.assigned_to_id) || ': ' || who, src || coalesce('They call before ' || public.flow_time(new.due_at) || '.', ''), 'leads');
      end if;
    end if;
  exception when others then
    raise warning 'notify_on_lead: %', sqlerrm;  -- an alert must never stop a lead from saving
  end;
  return new;
end $function$;

-- The website saves an inquiry and then its lead, and the lead tells the right person. Anything else that writes an
-- inquiry (a signed-in visitor, an older app) tells the broker who handles the listing, or the office.
create or replace function public.notify_on_new_inquiry() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare l record; who uuid;
begin
  if new.source = 'website-api' then return new; end if;
  select id, title, owner_id into l from public.shared_listings where id = new.listing_id;
  for who in select h from (select public.listing_handler(l.id) as h) x where h is not null
    union all select id from public.profiles where role::text = 'super-admin' and registration_status = 'approved' and public.listing_handler(l.id) is null loop
    continue when who is not distinct from new.user_id;
    perform public.notify_user(who, 'inquiry', 'New inquiry: ' || coalesce(l.title, 'your listing'),
      coalesce(new.full_name, 'Someone') || ' (' || coalesce(new.contact_type, 'buyer') || ') is interested.', 'listings');
  end loop;
  return new;
end $function$;

-- 6. Send, accept, give, send back -----------------------------------------------------------------

create or replace function public.lead_move(p_lead text, p_to uuid, p_first uuid, p_kind text, p_note text, p_keep boolean default false, p_line text default null) returns public.crm_leads
language plpgsql security definer set search_path to 'public' as $function$
declare l public.crm_leads; was uuid;
begin
  select * into l from public.crm_leads where id = p_lead for update;
  if l.id is null then raise exception 'This customer is not in the list any more.'; end if;
  was := l.assigned_to_id;
  l := public.lead_place(l, p_to, p_first, p_note, p_keep);
  l.payload := public.flow_line(l.payload, coalesce(p_line, case when l.assigned_to_id is null then 'Sent back to the office' else 'Given to ' || l.assigned_to end)
    || coalesce(': ' || nullif(btrim(p_note), ''), '')) || jsonb_build_object('updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  perform set_config('flow.move', '1', true);
  update public.crm_leads set assigned_to_id = l.assigned_to_id, assigned_to = l.assigned_to, broker_id = l.broker_id, flow = l.flow, flow_why = l.flow_why, first_choice = l.first_choice,
         sent_at = l.sent_at, due_at = l.due_at, accepted_at = l.accepted_at, late_at = null, reminded_at = null, payload = l.payload
   where id = p_lead returning * into l;
  perform set_config('flow.move', '', true);
  insert into public.lead_handovers (lead_id, kind, by_id, from_id, to_id, broker_id, note) values (p_lead, p_kind, auth.uid(), was, l.assigned_to_id, l.broker_id, left(coalesce(btrim(p_note), ''), 300));
  return l;
end $function$;

-- What the app needs back after a move, in the shape it loads leads in.
create or replace function public.lead_answer(l public.crm_leads) returns jsonb
language sql stable set search_path to 'public' as $$
  select jsonb_build_object('id', l.id, 'payload', l.payload, 'assigned_to_id', l.assigned_to_id, 'created_by', l.created_by, 'updated_at', l.updated_at, 'broker_id', l.broker_id,
    'from_site', l.from_site, 'flow', l.flow, 'flow_why', l.flow_why, 'first_choice', l.first_choice, 'sent_at', l.sent_at, 'due_at', l.due_at, 'accepted_at', l.accepted_at, 'late_at', l.late_at) $$;

create or replace function public.lead_send_now(p_lead text, p_to uuid, p_note text) returns public.crm_leads
language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); l public.crm_leads; out public.crm_leads;
begin
  select * into l from public.crm_leads where id = p_lead;
  if public.is_super_admin() then
    if l.id is null then raise exception 'This customer is not in the list any more.'; end if;
    if p_to = me then return public.lead_move(p_lead, me, null, 'taken', p_note, true, 'Taken by the office'); end if;
    if not public.is_live_broker(p_to) then raise exception 'Choose a broker. The broker gives the customer to one of their own agents.'; end if;
    out := public.lead_move(p_lead, p_to, null, 'sent', p_note, false, 'Sent to ' || public.person_name(p_to) || ' by the office');
    if l.broker_id is not null and l.broker_id <> p_to and coalesce(current_setting('flow.quiet', true), '') <> '1' then
      perform public.notify_user(l.broker_id, 'lead', coalesce(nullif(btrim(l.name), ''), 'A customer') || ' was moved by our office', 'They are with another broker now.', 'leads');
    end if;
    return out;
  end if;
  if l.id is null or not public.lead_of_my_team(l.broker_id) then raise exception 'This customer is not with your team.' using errcode = '42501'; end if;
  if p_to = me then return public.lead_move(p_lead, me, null, 'taken', p_note, true, 'Taken back by the broker'); end if;
  if p_to is null or public.lead_home_broker(p_to) is distinct from me then raise exception 'You can give a customer to your own agents only. Send them back to the office if they belong elsewhere.' using errcode = '42501'; end if;
  return public.lead_move(p_lead, p_to, null, 'given', p_note);
end $function$;

create or replace function public.lead_send(p_lead text, p_to uuid, p_note text default '') returns jsonb
language sql security definer set search_path to 'public' as $$ select public.lead_answer(public.lead_send_now(p_lead, p_to, p_note)) $$;

-- Several at once, with one alert instead of one for each.
create or replace function public.lead_send_many(p_leads text[], p_to uuid, p_note text default '') returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare x text; res jsonb := '[]'::jsonb; n integer;
begin
  if coalesce(cardinality(p_leads), 0) not between 1 and 500 then raise exception 'Choose between 1 and 500 customers.'; end if;
  perform set_config('flow.quiet', '1', true);
  foreach x in array p_leads loop res := res || jsonb_build_array(public.lead_answer(public.lead_send_now(x, p_to, p_note))); end loop;
  perform set_config('flow.quiet', '', true);
  n := jsonb_array_length(res);
  if p_to is distinct from auth.uid() then
    perform public.notify_user(p_to, 'lead', case when n = 1 then 'A customer for you' else n || ' customers for you' end, 'Open Leads and start with the one who waited longest.', 'leads');
  end if;
  return res;
end $function$;

create or replace function public.lead_accept(p_lead text) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare l public.crm_leads; begun boolean;
begin
  select * into l from public.crm_leads where id = p_lead for update;
  if l.id is null or not public.lead_of_my_team(l.broker_id) then raise exception 'This customer is not with you any more. Our office may have moved them.' using errcode = '42501'; end if;
  if l.flow is distinct from 'sent' then return public.lead_answer(l); end if;
  begun := coalesce(nullif(l.payload ->> 'status', ''), 'new') <> 'new';
  update public.crm_leads set flow = case when begun then 'working' else 'accepted' end, accepted_at = now(), late_at = null, reminded_at = null,
         due_at = case when not begun then public.office_due(now(), (public.lead_flow_cfg() ->> 'call_hours')::numeric) end,
         payload = public.flow_line(l.payload, 'Accepted by ' || l.assigned_to)
   where id = p_lead returning * into l;
  insert into public.lead_handovers (lead_id, kind, by_id, to_id, broker_id) values (p_lead, 'accepted', auth.uid(), l.assigned_to_id, l.broker_id);
  return public.lead_answer(l);
end $function$;

-- A broker sends a customer back to the office, an agent back to their broker. p_reason: area, busy, listing, other,
-- or not_real, which closes the lead where it is instead of sending it round.
create or replace function public.lead_return(p_lead text, p_reason text, p_note text default '') returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid(); l public.crm_leads; hb uuid; words text; mine boolean;
begin
  select * into l from public.crm_leads where id = p_lead for update;
  mine := l.id is not null and (public.is_super_admin() or public.lead_of_my_team(l.broker_id) or (public.crm_current_user_can_manage_leads()
    and (l.assigned_to_id = me or (l.created_by = me and not l.from_site and public.lead_still_here(l.broker_id)))));
  if not mine then raise exception 'This customer is not with you any more.' using errcode = '42501'; end if;
  words := case p_reason when 'area' then 'Not my town or kind of property' when 'busy' then 'I cannot take them now' when 'listing' then 'The listing is not mine or is gone'
                         when 'other' then '' when 'not_real' then 'Not a real customer' end;
  if words is null then raise exception 'Say why you send it back.'; end if;
  if p_reason = 'other' and coalesce(btrim(p_note), '') = '' then raise exception 'Write the reason in a few words.'; end if;
  words := left(concat_ws('. ', nullif(words, ''), nullif(btrim(p_note), '')), 300);

  if p_reason = 'not_real' then
    update public.crm_leads set flow = case when flow is null then null else 'working' end, due_at = null, late_at = null, accepted_at = coalesce(accepted_at, now()),
           payload = public.flow_line(l.payload, 'Closed: ' || words) || jsonb_build_object('status', 'lost', 'lostReason', 'not-real', 'lostNote', coalesce(btrim(p_note), ''),
             'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
     where id = p_lead returning * into l;
    insert into public.lead_handovers (lead_id, kind, by_id, to_id, broker_id, note) values (p_lead, 'not_real', me, l.assigned_to_id, l.broker_id, words);
    return public.lead_answer(l);
  end if;

  if public.is_super_admin() then raise exception 'You are the office. Send the customer to a broker.'; end if;
  hb := public.lead_home_broker(me);
  if hb is not null and hb <> me then
    l := public.lead_move(p_lead, hb, null, 'returned', words, true, public.person_name(me) || ' gave them back');
  else
    l := public.lead_move(p_lead, null, null, 'returned', words, false, public.person_name(me) || ' sent them back to the office');
  end if;
  return public.lead_answer(l);
end $function$;

-- Who had them, when and why. The office reads all of it; a team reads its own part, never another team's.
create or replace function public.lead_history(p_lead text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); office boolean := public.is_super_admin(); home uuid := public.lead_home_broker(auth.uid()); l record;
begin
  select assigned_to_id, broker_id, created_by, from_site into l from public.crm_leads where id = p_lead;
  if not office and not coalesce(public.crm_current_user_can_manage_leads() and (l.assigned_to_id = me or l.broker_id = me or (l.created_by = me and not l.from_site and public.lead_still_here(l.broker_id))), false) then
    raise exception 'This customer is not with you.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', h.at, 'kind', h.kind, 'who', case when h.by_id is not null then public.person_name(h.by_id) end,
            'to', case when h.to_id is not null then public.person_name(h.to_id) end, 'note', h.note, 'other', case when office then h.other_lead end) order by h.at, h.id)
      from public.lead_handovers h where h.lead_id = p_lead and (office or (h.kind <> 'same_customer' and (h.broker_id = home or h.to_id = me or h.by_id = me)))), '[]'::jsonb);
end $function$;

-- 7. The clock -------------------------------------------------------------------------------------

create or replace function public.lead_flow_sweep(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  cfg jsonb := public.lead_flow_cfg();
  l public.crm_leads; who text; about text; boss uuid; r uuid;
  reminded integer := 0; late integer := 0; quiet integer := 0;
begin
  for l in select * from public.crm_leads where flow in ('office', 'sent', 'accepted', 'given') and late_at is null and sent_at is not null order by sent_at for update skip locked loop
    who := coalesce(nullif(btrim(l.name), ''), 'A customer');
    about := case when nullif(btrim(l.payload ->> 'listingTitle'), '') is not null then ' About ' || btrim(l.payload ->> 'listingTitle') || '.' else '' end;
    if l.flow = 'office' then
      if l.reminded_at is null and p_now >= public.office_due(l.sent_at, (cfg ->> 'accept_hours')::numeric) then
        update public.crm_leads set reminded_at = p_now where id = l.id; reminded := reminded + 1;
        for r in select id from public.profiles where role::text = 'super-admin' and registration_status = 'approved' loop
          perform public.notify_user(r, 'lead', who || ' still has no broker', 'Waiting since ' || public.flow_time(l.sent_at) || '.' || about || ' Send them to a broker.', 'leads');
        end loop;
      end if;
    elsif l.due_at is not null and p_now >= l.due_at then
      update public.crm_leads set late_at = p_now where id = l.id; late := late + 1;
      insert into public.lead_handovers (lead_id, kind, to_id, broker_id, note) values (l.id, case when l.flow = 'sent' then 'late' else 'not_called' end, l.assigned_to_id, l.broker_id, '');
      if l.flow = 'sent' then
        perform public.notify_user(l.assigned_to_id, 'lead', who || ' is still waiting', 'You did not accept in time, so our office was told.' || about || ' You can still accept.', 'leads');
        for r in select id from public.profiles where role::text = 'super-admin' and registration_status = 'approved' loop
          perform public.notify_user(r, 'lead', l.assigned_to || ' did not accept ' || who, 'Wait for them, or send the customer to another broker.' || about, 'leads');
        end loop;
      else
        boss := case when l.broker_id is distinct from l.assigned_to_id then l.broker_id end;
        perform public.notify_user(l.assigned_to_id, 'lead', who || ' is still waiting for your call', 'Call them now, then mark the step.' || about, 'leads');
        if boss is not null then
          perform public.notify_user(boss, 'lead', l.assigned_to || ' did not call ' || who || ' yet', 'Call them yourself, or give them to another agent.' || about, 'leads');
        end if;
      end if;
    elsif l.flow = 'sent' and l.reminded_at is null and p_now >= public.office_due(l.sent_at, (cfg ->> 'accept_hours')::numeric / 2) then
      update public.crm_leads set reminded_at = p_now where id = l.id; reminded := reminded + 1;
      perform public.notify_user(l.assigned_to_id, 'lead', 'Accept ' || who || ' before ' || public.flow_time(l.due_at), 'After that our office is told.' || about, 'leads');
    end if;
  end loop;

  -- An open customer without any step for a week.
  for l in select * from public.crm_leads where flow = 'working' and coalesce(payload ->> 'status', 'new') not in ('closed', 'lost')
      and greatest(updated_at, coalesce(quiet_at, updated_at)) < p_now - make_interval(days => (cfg ->> 'quiet_days')::integer) order by updated_at limit 200 for update skip locked loop
    update public.crm_leads set quiet_at = p_now where id = l.id; quiet := quiet + 1;
    perform public.notify_user(coalesce(l.broker_id, l.assigned_to_id), 'lead', 'Nothing happened with ' || coalesce(nullif(btrim(l.name), ''), 'a customer') || ' for ' || (cfg ->> 'quiet_days') || ' days',
      case when l.broker_id is distinct from l.assigned_to_id then 'They are with ' || l.assigned_to || '. Ask what the next step is.' else 'Call them, or mark them as lost.' end, 'leads');
  end loop;
  return jsonb_build_object('reminded', reminded, 'late', late, 'quiet', quiet);
end $function$;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('lead-flow', '*/5 * * * *', 'select public.lead_flow_sweep()');
exception when others then
  raise notice 'No timer here (%).', sqlerrm;
end $$;

-- 8. One broker on every listing -------------------------------------------------------------------

create or replace function public.shared_listings_broker() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_op = 'INSERT' then new.broker_id := coalesce(new.broker_id, public.lead_home_broker(new.owner_id)); return new; end if;
  -- Somebody else's listing now: their broker handles it. A listing that moves inside the office keeps its broker.
  if new.owner_id is distinct from old.owner_id and new.broker_id is not distinct from old.broker_id
     and not (exists (select 1 from public.profiles where id = new.owner_id and role::text = 'super-admin') and exists (select 1 from public.profiles where id = old.owner_id and role::text = 'super-admin')) then
    new.broker_id := public.lead_home_broker(new.owner_id);
  end if;
  if new.is_published then new.publish_asked_at := null; end if;
  return new;
end $function$;
drop trigger if exists shared_listings_broker on public.shared_listings;
create trigger shared_listings_broker before insert or update on public.shared_listings for each row execute function public.shared_listings_broker();

-- Who may change a listing: the broker who handles it, the agent who wrote it while they are on that team, the office.
create or replace function public.listing_may_edit(p_user uuid, p_owner uuid, p_broker uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles u where u.id = p_user and u.registration_status = 'approved' and (
    u.role::text = 'super-admin'
    or (u.role::text = 'broker' and coalesce(p_broker, p_owner) = u.id)
    or (u.role::text = 'agent' and p_owner = u.id and (p_broker is null or p_broker = u.broker)))) $$;

create or replace function public.listing_mine(p_listing text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.shared_listings l where l.id = p_listing and public.listing_may_edit(auth.uid(), l.owner_id, l.broker_id)) $$;

-- For the listing service, which saves with the server key and knows who asks. publish: they may put it on the
-- website. An agent's listing goes on it when the broker says so, unless the broker lets their agents do it.
create or replace function public.listing_rights(p_user uuid, p_listing text default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('role', u.role::text, 'broker', h.id, 'broker_name', case when h.id is not null then public.person_name(h.id) end,
    'edit', p_listing is null or coalesce(public.listing_may_edit(u.id, l.owner_id, l.broker_id), false),
    'publish', u.role::text <> 'agent' or coalesce((select d.agents_publish from public.broker_desks d where d.broker_id = h.id), false),
    'remove', case when u.role::text = 'agent' then coalesce(public.listing_may_edit(u.id, l.owner_id, l.broker_id) and not l.is_published, false)
                   else coalesce(public.listing_may_edit(u.id, l.owner_id, l.broker_id), false) end)
    from public.profiles u
    left join lateral (select public.lead_home_broker(u.id) as id) h on true
    left join public.shared_listings l on l.id = p_listing
   where u.id = p_user and u.registration_status = 'approved' $$;

drop policy if exists "shared_listings owner internal read" on public.shared_listings;
create policy "shared_listings owner internal read" on public.shared_listings for select using (public.listing_may_edit(auth.uid(), owner_id, broker_id));
drop policy if exists "shared_listings owner update" on public.shared_listings;
create policy "shared_listings owner update" on public.shared_listings for update
  using (public.listing_may_edit(auth.uid(), owner_id, broker_id)) with check (public.listing_may_edit(auth.uid(), owner_id, broker_id));
drop policy if exists "shared_listings owner delete" on public.shared_listings;
create policy "shared_listings owner delete" on public.shared_listings for delete using (public.listing_may_edit(auth.uid(), owner_id, broker_id));

drop policy if exists "listing images relevant read" on public.listing_images;
create policy "listing images relevant read" on public.listing_images for select using (
  public.listing_mine(listing_id) or exists (select 1 from public.shared_listings l where l.id = listing_images.listing_id and l.is_published));
drop policy if exists "listing images owner insert" on public.listing_images;
create policy "listing images owner insert" on public.listing_images for insert with check (public.listing_mine(listing_id));
drop policy if exists "listing images owner update" on public.listing_images;
create policy "listing images owner update" on public.listing_images for update using (public.listing_mine(listing_id)) with check (public.listing_mine(listing_id));
drop policy if exists "listing images owner delete" on public.listing_images;
create policy "listing images owner delete" on public.listing_images for delete using (public.listing_mine(listing_id));

-- The customer's own words. Whoever may open the customer reads them; without a lead, whoever handles the listing.
create or replace function public.inquiry_mine(p_listing text, p_lead text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.is_super_admin() or (public.crm_current_user_can_manage_leads() and case
    when exists (select 1 from public.crm_leads where id = p_lead) then exists (select 1 from public.crm_leads l where l.id = p_lead and (l.assigned_to_id = auth.uid() or public.lead_of_my_team(l.broker_id)))
    else public.listing_mine(p_listing) end) $$;
drop policy if exists "listing inquiries read relevant" on public.listing_inquiries;
create policy "listing inquiries read relevant" on public.listing_inquiries for select using (user_id = auth.uid() or public.inquiry_mine(listing_id, crm_lead_id));
drop policy if exists "listing inquiries owner update" on public.listing_inquiries;
create policy "listing inquiries owner update" on public.listing_inquiries for update using (public.inquiry_mine(listing_id, crm_lead_id)) with check (public.inquiry_mine(listing_id, crm_lead_id));
drop policy if exists "listing inquiries owner delete" on public.listing_inquiries;
create policy "listing inquiries owner delete" on public.listing_inquiries for delete using (public.is_super_admin());

-- The office chooses who handles one listing or several. Inquiries on it that still wait at the office go along.
create or replace function public.listing_set_broker(p_listings text[], p_broker uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  l record; x text; n integer := 0; went integer := 0; one text;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  if p_broker is not null and not public.is_live_broker(p_broker) then raise exception 'Choose an approved broker.'; end if;
  if coalesce(cardinality(p_listings), 0) not between 1 and 500 then raise exception 'Choose between 1 and 500 listings.'; end if;
  perform set_config('flow.quiet', '1', true);
  for l in select id, title, broker_id, owner_id from public.shared_listings where id = any (p_listings) for update loop
    continue when l.broker_id is not distinct from p_broker;
    update public.shared_listings set broker_id = p_broker where id = l.id;
    delete from public.listing_agents la where la.listing_id = l.id and not public.listing_team_ok(l.id, la.agent_id);
    insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
    values (auth.uid(), 'listing_broker', 'listing', l.id, jsonb_build_object('from', l.broker_id, 'to', p_broker));
    n := n + 1; one := coalesce(nullif(btrim(l.title), ''), 'A listing');
    if l.broker_id is not null then
      perform public.notify_user(l.broker_id, 'system', one || ' moved', 'Our office gave this listing to ' || coalesce('another broker', '') || '. New inquiries go there.', 'listings');
    end if;
    if p_broker is not null then
      for x in select id from public.crm_leads where flow = 'office' and payload ->> 'listingId' = l.id loop
        perform public.lead_move(x, p_broker, case when public.lead_home_broker(l.owner_id) = p_broker then l.owner_id end, 'sent', 'They handle the listing', false, 'Sent to ' || public.person_name(p_broker));
        went := went + 1;
      end loop;
    end if;
  end loop;
  perform set_config('flow.quiet', '', true);
  if p_broker is not null and n > 0 then
    perform public.notify_user(p_broker, 'system', case when n = 1 then one || ' is yours to handle' else n || ' listings are yours to handle' end,
      'Inquiries about ' || case when n = 1 then 'it' else 'them' end || ' come to you. Check the price and the photos.' || case when went > 0 then ' ' || went || ' customer' || case when went = 1 then ' is' else 's are' end || ' waiting already.' else '' end, 'listings');
  end if;
  return jsonb_build_object('listings', n, 'customers', went);
end $function$;

-- From 0032, now with the broker on the listing: the same broker's team, or a listing of the company.
create or replace function public.listing_team_ok(p_listing text, p_agent uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.shared_listings l
      join public.profiles o on o.id = l.owner_id
      join public.profiles a on a.id = p_agent
      left join lateral (select coalesce(l.broker_id, public.lead_home_broker(o.id), case when o.role::text = 'broker' then o.id else o.broker end) as id) b on true
     where l.id = p_listing and (o.role::text = 'super-admin' or b.id = a.id or b.id = a.broker or (o.id = a.id and b.id is null))) $$;

create or replace function public.agent_message_to(p_agent uuid, p_listing text default null) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select case when coalesce(p_listing, '') = '' then p_agent else coalesce(public.listing_handler(p_listing), public.lead_home_broker(p_agent), p_agent) end $$;

create or replace function public.listing_show_on(p_listing text, p_agent uuid, p_on boolean) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare
  l record;
  me uuid := auth.uid();
begin
  select s.id, s.title, s.owner_id, coalesce(s.broker_id, o.broker) as team into l from public.shared_listings s join public.profiles o on o.id = s.owner_id where s.id = p_listing;
  if l.id is null then raise exception 'That listing is not in the catalogue any more.'; end if;
  if not public.is_super_admin() and not (public.leads_person(p_agent) and coalesce(l.team, l.owner_id) = me) then
    raise exception 'You can show your own team''s listings on your own team''s pages.' using errcode = '42501';
  end if;
  if not coalesce(p_on, false) then
    delete from public.listing_agents where listing_id = p_listing and agent_id = p_agent;
    return;
  end if;
  if not public.is_staff_person(p_agent) then raise exception 'Choose an approved broker or agent.'; end if;
  if l.owner_id = p_agent then raise exception 'This listing is on their page already.'; end if;
  if not public.listing_team_ok(p_listing, p_agent) then raise exception 'This listing belongs to another broker''s team.'; end if;
  insert into public.listing_agents (listing_id, agent_id, added_by) values (p_listing, p_agent, me) on conflict do nothing;
  if found then
    perform public.notify_user(p_agent, 'system', 'A listing was added to your website', coalesce(nullif(btrim(l.title), ''), 'A listing') || ' now shows on your page. Questions about it go to the broker who handles it.', 'website');
  end if;
end $function$;

-- The public catalogue. "Listed by" names the person who wrote it while they are on the team that handles it, and
-- otherwise the broker who handles it. It never names the office's own account or somebody without access.
create or replace view public.public_listing_catalog with (security_barrier = true, security_invoker = true) as
 select listing.id, listing.ref, listing.title, listing.description, listing.property_type, listing.offer_type, listing.status, listing.price, listing.rent,
    listing.address, listing.barangay, listing.city, listing.province, listing.region, listing.postal_code, listing.latitude, listing.longitude,
    listing.bedrooms, listing.bathrooms, listing.floor_area_sqm, round(listing.floor_area_sqm * 10.7639, 2) as floor_area_sqft,
    listing.lot_size_sqm, round(listing.lot_size_sqm * 10.7639, 2) as lot_size_sqft, listing.year_built, listing.featured,
    listing.owner_id as agent_id,
    case when writer.ok then profile.full_name when handler.id is not null then handler.full_name end as agent_name,
    listing.views, listing.inquiries, listing.published_at, listing.updated_at,
    coalesce((select jsonb_agg(jsonb_build_object('id', image.id, 'url', image.url, 'altText', image.alt_text, 'displayOrder', image.display_order) order by image.display_order, image.created_at)
                from public.listing_images image where image.listing_id = listing.id), '[]'::jsonb) as images,
    case when listing.offer_type = 'rent' then listing.rent else listing.price end as display_price,
    coalesce((listing.payload -> 'officeChecked') = 'true'::jsonb, false) as office_checked,
    case when public.listing_previous_price(listing.id) > case when listing.offer_type = 'rent' then listing.rent else listing.price end
         then public.listing_previous_price(listing.id) else null::numeric end as previous_price,
    case when writer.ok then listing.owner_id else handler.id end as named_id,
    handler.id as broker_id,
    handler.full_name as broker_name
   from public.shared_listings listing
     left join public.profiles profile on profile.id = listing.owner_id
     left join public.profiles handler on handler.id = listing.broker_id and handler.role::text = 'broker' and handler.registration_status = 'approved'
     left join lateral (select profile.registration_status = 'approved' and profile.role::text in ('broker', 'agent')
                               and (listing.broker_id is null or listing.broker_id = profile.id or listing.broker_id = profile.broker) as ok) writer on true
  where listing.is_published and not (listing.status = 'pre-selling' and coalesce(listing.payload ->> 'licenseToSellUntil', '') ~ '^\d{4}-\d{2}-\d{2}$'
    and (listing.payload ->> 'licenseToSellUntil') < to_char((now() at time zone 'Asia/Manila')::date::timestamp with time zone, 'YYYY-MM-DD'));

-- A page shows its own listings while they are still with the person's team, and those the team or the office put there.
create or replace function public.agent_listing_ids(p_agent uuid) returns table (id text, shared boolean)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.agent_id <> p_agent
    from public.public_listing_catalog c join public.shared_listings l on l.id = c.id
   where c.status in ('available', 'pre-selling', 'rfo')
     and ((c.agent_id = p_agent and (l.broker_id is null or l.broker_id = p_agent or l.broker_id = (select broker from public.profiles where profiles.id = p_agent)))
       or (exists (select 1 from public.listing_agents la where la.listing_id = c.id and la.agent_id = p_agent)
           and public.listing_team_ok(c.id, p_agent))) $$;

-- Inquiries on a listing count for how fast somebody answers, from the moment the customer came to them.
create or replace function public.agent_reply_minutes(p_agent uuid) returns numeric
language sql stable security definer set search_path to 'public' as $$
  with l as (
    select case
      when first_contacted_at is not null and first_contacted_by = p_agent
        then greatest(extract(epoch from (first_contacted_at - coalesce(sent_at, created_at))) / 60, 0)
      when coalesce(nullif(payload ->> 'status', ''), 'new') = 'new' and coalesce(sent_at, created_at) < now() - interval '24 hours'
        then 1441 end as mins
    from public.crm_leads
    -- Leads the agent typed in for themselves do not count: only leads that came to them.
    where assigned_to_id = p_agent and (from_site or created_by is distinct from p_agent) and created_at > now() - interval '90 days'
  )
  select case when count(mins) >= 5 then percentile_cont(0.5) within group (order by mins)::numeric end from l where mins is not null $$;

-- 9. A broker's own team ---------------------------------------------------------------------------

-- An agent who changes broker: the website customers stay with the team they came to, their own go along, and so do
-- listings that had no broker yet.
create or replace function public.profiles_flow_moved() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare home uuid := public.lead_home_broker(new.id); x text; n integer := 0;
begin
  if new.broker is distinct from old.broker and old.broker is not null and old.role::text = 'agent' then
    if public.is_live_broker(old.broker) then
      perform set_config('flow.quiet', '1', true);
      for x in select id from public.crm_leads where assigned_to_id = new.id and broker_id = old.broker and from_site and coalesce(nullif(payload ->> 'status', ''), 'new') not in ('closed', 'lost') loop
        perform public.lead_move(x, old.broker, null, 'returned', public.person_name(new.id) || ' is not on the team any more', true, 'Back with the broker'); n := n + 1;
      end loop;
      perform set_config('flow.quiet', '', true);
      if n > 0 then
        perform public.notify_user(old.broker, 'lead', n || ' customer' || case when n = 1 then ' is' else 's are' end || ' back with you', public.person_name(new.id) || ' is not on your team any more. Call them, or give them to another agent.', 'leads');
      end if;
    end if;
    update public.crm_leads set broker_id = home
     where (assigned_to_id = new.id or (assigned_to_id is null and created_by = new.id)) and (not from_site or not public.is_live_broker(broker_id)) and broker_id is distinct from home;
  end if;
  if home is not null then
    update public.shared_listings set broker_id = home where broker_id is null
       and (owner_id = new.id or (home = new.id and owner_id in (select id from public.profiles where broker = new.id and role::text = 'agent')));
    update public.crm_leads set broker_id = home where broker_id is null
       and (assigned_to_id = new.id or (home = new.id and assigned_to_id in (select id from public.profiles where broker = new.id and role::text = 'agent')));
  end if;
  return new;
end $function$;
drop trigger if exists profiles_flow_moved on public.profiles;
create trigger profiles_flow_moved after update of broker, role, registration_status on public.profiles
  for each row execute function public.profiles_flow_moved();

create or replace function public.my_desk(p_broker uuid) returns public.broker_desks
language plpgsql security definer set search_path to 'public' as $function$
declare d public.broker_desks;
begin
  insert into public.broker_desks (broker_id, join_code) values (p_broker, lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))) on conflict (broker_id) do nothing;
  select * into d from public.broker_desks where broker_id = p_broker;
  return d;
end $function$;

-- The broker's own choices. The office may set somebody away.
create or replace function public.desk_save(p jsonb, p_broker uuid default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare who uuid := coalesce(p_broker, auth.uid()); d public.broker_desks; until date;
begin
  if not public.is_live_broker(who) or not (who = auth.uid() or public.is_super_admin()) then raise exception 'Only a broker can change this.' using errcode = '42501'; end if;
  d := public.my_desk(who);
  if p ? 'away_until' then
    if coalesce(p ->> 'away_until', '') <> '' then
      begin until := (p ->> 'away_until')::date; exception when others then raise exception 'Choose the last day you are away.'; end;
      if until < (now() at time zone 'Asia/Manila')::date or until > (now() at time zone 'Asia/Manila')::date + 366 then raise exception 'Choose a day from today to one year ahead.'; end if;
    end if;
    if until is distinct from d.away_until then
      perform public.tell_office(public.person_name(who) || case when until is null then ' is back' else ' is away until ' || to_char(until, 'FMMonth FMDD') end,
        case when until is null then 'Inquiries go to them again.' else 'Inquiries on their listings come to you until then.' end, 'brokers');
    end if;
  else until := d.away_until; end if;
  update public.broker_desks set away_until = until,
         give = case when p ->> 'give' in ('me', 'writer', 'turns') then p ->> 'give' else give end,
         agents_publish = case when p ->> 'agents_publish' in ('true', 'false') then (p ->> 'agents_publish')::boolean else agents_publish end,
         updated_at = now()
   where broker_id = who returning * into d;
  return to_jsonb(d) - 'next';
end $function$;

-- For the sign-up form: the brokers an agent can choose, or the one whose link they opened.
create or replace function public.brokers_to_join(p_code text default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', public.person_name(p.id)) order by public.person_name(p.id)), '[]'::jsonb)
    from public.profiles p left join public.broker_desks d on d.broker_id = p.id
   where p.role::text = 'broker' and p.registration_status = 'approved' and coalesce(btrim(p.full_name), '') <> ''
     and (coalesce(p_code, '') = '' or d.join_code = lower(p_code)) $$;

create or replace function public.team_ask_put(p_user uuid, p_broker uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.is_live_broker(p_broker) or p_user = p_broker then raise exception 'Choose a broker from the list.'; end if;
  insert into public.team_asks (user_id, broker_id) values (p_user, p_broker)
    on conflict (user_id) do update set broker_id = excluded.broker_id, asked_at = now(), answered_at = null, answer = null, note = '';
  perform public.notify_user(p_broker, 'approval', public.person_name(p_user) || ' asks to join your team', 'Open My team to let them in. Say yes only to somebody who really works under you.', 'team');
end $function$;

-- Somebody who waits, or an agent without a broker, asks one broker.
create or replace function public.team_ask(p_broker uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare p record;
begin
  select x.id, x.role::text as role, x.registration_status, x.broker, u.raw_user_meta_data ->> 'requested_role' as want into p from public.profiles x join auth.users u on u.id = x.id where x.id = auth.uid();
  if p.id is null or not ((p.registration_status = 'pending' and p.want = 'agent') or (p.registration_status = 'approved' and p.role = 'agent' and public.lead_home_broker(p.id) is null)) then
    raise exception 'Only an agent without a broker can ask this.' using errcode = '42501';
  end if;
  perform public.team_ask_put(p.id, p_broker);
end $function$;

-- Signing up makes a profile, as before. An agent who chose a broker asks that broker at the same time.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), lower(new.email));
  begin
    if new.raw_user_meta_data ->> 'requested_role' = 'agent' and coalesce(new.raw_user_meta_data ->> 'requested_broker_id', '') ~ '^[0-9a-f-]{36}$' then
      perform public.team_ask_put(new.id, (new.raw_user_meta_data ->> 'requested_broker_id')::uuid);
    end if;
  exception when others then raise warning 'handle_new_user: %', sqlerrm; end;  -- an account is never refused for this
  return new;
end $function$;

create or replace function public.broker_let_in(p_user uuid, p_yes boolean, p_note text default '') returns void
language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); p record; want_prc text;
begin
  if not public.is_live_broker(me) or not exists (select 1 from public.team_asks where user_id = p_user and broker_id = me and answered_at is null) then
    raise exception 'They did not ask to join your team, or you answered already.' using errcode = '42501';
  end if;
  select x.id, x.role::text as role, x.registration_status as st, x.broker, x.prc into p from public.profiles x where x.id = p_user for update;
  if p.st = 'rejected' or p.role not in ('buyer', 'agent') or (p.st = 'approved' and (p.role <> 'agent' or public.lead_home_broker(p.id) is not null)) then
    raise exception 'Our office has to decide about this account.' using errcode = '42501';
  end if;
  update public.team_asks set answered_at = now(), answer = coalesce(p_yes, false), note = left(coalesce(btrim(p_note), ''), 300) where user_id = p_user;
  if coalesce(p_yes, false) then
    select nullif(left(btrim(coalesce(raw_user_meta_data ->> 'requested_prc', '')), 40), '') into want_prc from auth.users where id = p_user;
    update public.profiles set role = 'agent', registration_status = 'approved', broker = me, prc = coalesce(prc, want_prc) where id = p_user;
    update public.agent_verifications set broker_accepted = true, accepted_broker = me, broker_accepted_at = now() where agent_id = p_user;
    insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail) values (me, 'broker_let_in', 'profile', p_user::text, jsonb_build_object('broker', me));
    if p.st = 'approved' then perform public.notify_user(p_user, 'approval', 'You are on the team of ' || public.person_name(me), 'They give you customers and put your listings on the website.', 'today'); end if;
    perform public.tell_office(public.person_name(me) || ' let in ' || public.person_name(p_user), 'They work as an agent under ' || public.person_name(me) || ' now. You do not have to do anything.', 'users');
  else
    insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail) values (me, 'broker_not_mine', 'profile', p_user::text, jsonb_build_object('broker', me));
    perform public.notify_user(p_user, 'approval', public.person_name(me) || ' did not let you in', 'Choose another broker, or call our office.', '');
    perform public.tell_office(public.person_name(me) || ' says ' || public.person_name(p_user) || ' is not on their team', public.flow_note(p_note) || 'They still wait in People.', 'users');
  end if;
end $function$;

create or replace function public.broker_let_go(p_agent uuid, p_note text default '') returns void
language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid();
begin
  if not public.is_live_broker(me) or not exists (select 1 from public.profiles where id = p_agent and broker = me and role::text = 'agent') then
    raise exception 'They are not on your team.' using errcode = '42501';
  end if;
  update public.profiles set broker = null where id = p_agent;
  delete from public.team_asks where user_id = p_agent;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail) values (me, 'broker_let_go', 'profile', p_agent::text, jsonb_build_object('broker', me, 'note', left(coalesce(p_note, ''), 300)));
  perform public.notify_user(p_agent, 'system', 'You are not on the team of ' || public.person_name(me) || ' any more', 'You get no new customers until another broker takes you in. Choose one on Today.', 'today');
  perform public.tell_office(public.person_name(me) || ' took ' || public.person_name(p_agent) || ' off the team', public.flow_note(p_note) || 'They have no broker now. Choose one for them in People, or end their access.', 'users');
end $function$;

-- Everything the screens need besides the customers themselves, in one call for whoever is signed in.
create or replace function public.lead_flow_state() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare me record; res jsonb; b uuid;
begin
  select id, role::text as role, registration_status as st into me from public.profiles where id = auth.uid();
  if me.st = 'pending' then
    return jsonb_build_object('role', 'pending', 'ask', (select jsonb_build_object('broker', a.broker_id, 'name', public.person_name(a.broker_id), 'answered', a.answered_at is not null, 'yes', a.answer) from public.team_asks a where a.user_id = me.id));
  end if;
  if me.st is distinct from 'approved' or me.role not in ('super-admin', 'broker', 'agent') then return '{}'::jsonb; end if;
  res := jsonb_build_object('role', me.role, 'cfg', public.lead_flow_cfg());
  if me.role = 'super-admin' then
    return res || jsonb_build_object(
      'brokers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', public.person_name(p.id), 'phone', coalesce(p.phone, ''), 'away_until', case when public.broker_is_away(p.id) then d.away_until end) order by public.person_name(p.id)), '[]'::jsonb)
                    from public.profiles p left join public.broker_desks d on d.broker_id = p.id where p.role::text = 'broker' and p.registration_status = 'approved'),
      'loose', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'city', l.city, 'published', l.is_published, 'gone', l.broker_id is not null) order by l.is_published desc, l.updated_at desc), '[]'::jsonb)
                  from public.shared_listings l where not coalesce(public.is_live_broker(l.broker_id), false) and l.status not in ('sold', 'rented', 'withdrawn')),
      'same', (select coalesce(jsonb_object_agg(x.lead_id, x.note), '{}'::jsonb) from (select distinct on (h.lead_id) h.lead_id, h.note from public.lead_handovers h join public.crm_leads l on l.id = h.lead_id
                 where h.kind = 'same_customer' and coalesce(l.payload ->> 'status', 'new') not in ('closed', 'lost') order by h.lead_id, h.id desc) x),
      'asks', (select coalesce(jsonb_object_agg(a.user_id, jsonb_build_object('broker', public.person_name(a.broker_id), 'answered', a.answered_at is not null, 'yes', a.answer, 'asked_at', a.asked_at)), '{}'::jsonb)
                 from public.team_asks a join public.profiles p on p.id = a.user_id where p.registration_status = 'pending'));
  end if;
  if me.role = 'broker' then
    return res || jsonb_build_object('desk', to_jsonb(public.my_desk(me.id)) - 'next',
      'team', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', public.person_name(p.id)) order by public.person_name(p.id)), '[]'::jsonb) from public.profiles p where p.broker = me.id and p.role::text = 'agent' and p.registration_status = 'approved'),
      'asks', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', public.person_name(p.id), 'email', u.email, 'phone', p.phone, 'prc', coalesce(p.prc, left(u.raw_user_meta_data ->> 'requested_prc', 40)), 'asked_at', a.asked_at) order by a.asked_at), '[]'::jsonb)
                 from public.team_asks a join public.profiles p on p.id = a.user_id join auth.users u on u.id = p.id where a.broker_id = me.id and a.answered_at is null and p.registration_status <> 'rejected'),
      'drafts', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'by', public.person_name(l.owner_id), 'asked_at', l.publish_asked_at) order by l.publish_asked_at), '[]'::jsonb)
                   from public.shared_listings l where l.broker_id = me.id and l.publish_asked_at is not null and not l.is_published));
  end if;
  b := public.lead_home_broker(me.id);
  return res || jsonb_build_object('broker', case when b is not null then jsonb_build_object('id', b, 'name', public.person_name(b), 'phone', (select phone from public.profiles where id = b)) end,
    'publish', coalesce((select agents_publish from public.broker_desks where broker_id = b), false),
    'ask', (select jsonb_build_object('broker', a.broker_id, 'name', public.person_name(a.broker_id), 'answered', a.answered_at is not null, 'yes', a.answer) from public.team_asks a where a.user_id = me.id));
end $function$;

-- 10. The brokers page, and a broker's team page ---------------------------------------------------

-- Minutes between two moments, counted in office hours only: a message at 9 PM that is answered at 8:10 AM took ten.
create or replace function public.office_minutes(p_from timestamptz, p_to timestamptz) returns numeric
language sql stable security definer set search_path to 'public' as $$
  with c as (select make_interval(secs => (v ->> 'open')::numeric * 3600) as o, make_interval(secs => (v ->> 'close')::numeric * 3600) as s from (select public.lead_flow_cfg() as v) x),
       t as (select p_from at time zone 'Asia/Manila' as a, least(p_to, p_from + interval '60 days') at time zone 'Asia/Manila' as z)
  select case when c.s <= c.o then extract(epoch from (t.z - t.a)) / 60 else
    (select coalesce(sum(greatest(extract(epoch from (least(t.z, d + c.s) - greatest(t.a, d + c.o))) / 60, 0)), 0) from generate_series(date_trunc('day', t.a), date_trunc('day', t.z), interval '1 day') d) end
    from c, t $$;

-- One row a broker for the office, one row an agent for a broker.
create or replace function public.broker_board(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); office boolean := public.is_super_admin(); since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
begin
  if not office and not public.is_live_broker(me) then raise exception 'Only brokers and the office see this.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', public.person_name(p.id), 'phone', p.phone, 'since', p.created_at,
        'away_until', case when office and public.broker_is_away(p.id) then (select away_until from public.broker_desks where broker_id = p.id) end,
        'licence_until', (select valid_until from public.agent_verifications where agent_id = p.id),
        'agents', case when office then (select count(*) from public.profiles a where a.broker = p.id and a.role::text = 'agent' and a.registration_status = 'approved') end,
        'waiting', q.waiting, 'late', q.late, 'open', q.open, 'got', h.got, 'returned', h.returned, 'missed', h.missed, 'first_call', c.mins, 'called', c.n,
        'listings', (select count(*) from public.shared_listings s where s.is_published and s.status not in ('sold', 'rented', 'withdrawn') and case when office then s.broker_id = p.id else s.owner_id = p.id end),
        'drafts', (select count(*) from public.shared_listings s where not s.is_published and s.publish_asked_at is not null and case when office then s.broker_id = p.id else s.owner_id = p.id end)
      ) order by q.late desc, q.waiting desc, public.person_name(p.id))
      from public.profiles p
      cross join lateral (
        select count(*) filter (where l.flow in ('sent', 'accepted', 'given')) as waiting, count(*) filter (where l.flow in ('sent', 'accepted', 'given') and l.late_at is not null) as late,
               count(*) filter (where coalesce(nullif(l.payload ->> 'status', ''), 'new') not in ('closed', 'lost')) as open
          from public.crm_leads l where case when office then l.broker_id = p.id else l.assigned_to_id = p.id and l.broker_id = me end) q
      cross join lateral (
        select count(distinct x.lead_id) filter (where x.kind in ('sent', 'given')) as got, count(distinct x.lead_id) filter (where x.kind = 'returned' and x.from_id = p.id) as returned,
               count(distinct x.lead_id) filter (where x.kind in ('late', 'not_called')) as missed
          from public.lead_handovers x where x.at >= since and ((x.kind = 'returned' and x.from_id = p.id) or case when office then x.broker_id = p.id else x.to_id = p.id and x.broker_id = me end)) h
      cross join lateral (
        select round(percentile_cont(0.5) within group (order by m.mins)::numeric) as mins, count(*) as n from (
          select public.office_minutes(min(x.at), l.first_contacted_at) as mins
            from public.lead_handovers x join public.crm_leads l on l.id = x.lead_id
           where x.kind in ('sent', 'given') and x.at >= since and l.first_contacted_at is not null and l.first_contacted_at >= x.at
             and case when office then x.broker_id = p.id else x.to_id = p.id and x.broker_id = me end
           group by l.id, l.first_contacted_at) m) c
     where p.registration_status = 'approved' and case when office then p.role::text = 'broker' else p.role::text = 'agent' and p.broker = me end), '[]'::jsonb);
end $function$;

-- 11. When somebody stops --------------------------------------------------------------------------

create or replace function public.admin_open_work(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'leads', (select count(*) from public.crm_leads where assigned_to_id = p_user and coalesce(nullif(payload ->> 'status', ''), 'new') not in ('closed', 'lost')),
    'listings', (select count(*) from public.shared_listings where (owner_id = p_user or broker_id = p_user) and is_published and status not in ('sold', 'rented', 'withdrawn')),
    'agents', (select count(*) from public.profiles where broker = p_user and registration_status = 'approved'));
end $function$;

-- What a broker's team has goes to the next broker in one step: the agents, what they handle, and their customers.
create or replace function public.team_hand_over(p_from uuid, p_to uuid) returns bigint
language plpgsql security definer set search_path to 'public' as $function$
declare home uuid := public.lead_home_broker(p_to); n bigint; a uuid;
begin
  update public.crm_leads set broker_id = home where broker_id = p_from and assigned_to_id is distinct from p_from;
  update public.shared_listings set broker_id = home where broker_id = p_from and owner_id <> p_from;
  update public.profiles set broker = case when home = p_to then p_to end where broker = p_from;
  get diagnostics n = row_count;
  for a in select id from public.profiles where broker = p_to and role::text = 'agent' and registration_status = 'approved' and home = p_to and updated_at = now() loop
    perform public.notify_user(a, 'system', 'You work under ' || public.person_name(p_to) || ' now', 'Your customers and listings stay with you.', 'today');
  end loop;
  return n;
end $function$;

create or replace function public.admin_stop_access(p_user uuid, p_to uuid default null, p_listings boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  work jsonb; n_leads bigint := 0; n_list bigint := 0; to_name text; to_role text; r text;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  work := public.admin_open_work(p_user);
  select role::text into r from public.profiles where id = p_user;
  if p_to is not null then
    select coalesce(nullif(btrim(full_name), ''), 'Staff'), role::text into to_name, to_role from public.profiles
     where id = p_to and id <> p_user and registration_status = 'approved' and role::text in ('super-admin', 'broker', 'agent');
    if to_name is null then raise exception 'Choose an approved Super Admin, broker or agent to take over.'; end if;
    if r = 'broker' and (work ->> 'agents')::integer > 0 and to_role = 'agent' then raise exception 'Choose a broker to take over the team. An agent cannot lead one.'; end if;
    if r = 'broker' then perform public.team_hand_over(p_user, p_to); end if;
    perform set_config('flow.quiet', '1', true);
    update public.crm_leads set assigned_to_id = p_to, assigned_to = to_name, updated_at = now(),
           payload = public.flow_line(payload || jsonb_build_object('assignedToId', p_to::text, 'assignedTo', to_name, 'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
             'Moved to ' || to_name || ': the person before no longer has access.')
     where assigned_to_id = p_user and coalesce(nullif(payload ->> 'status', ''), 'new') not in ('closed', 'lost');
    get diagnostics n_leads = row_count;
    perform set_config('flow.quiet', '', true);
    if n_leads > 0 and p_to <> auth.uid() then
      perform public.notify_user(p_to, 'lead', n_leads || ' customer' || case when n_leads = 1 then '' else 's' end || ' of ' || public.person_name(p_user) || ' for you', 'They have no access any more. Open Leads and start with the one who waited longest.', 'leads');
    end if;
    if p_listings then
      update public.shared_listings set owner_id = p_to where owner_id = p_user and is_published and status not in ('sold', 'rented', 'withdrawn');
      get diagnostics n_list = row_count;
    end if;
  end if;
  perform public.admin_set_profile_access(p_user, r::app_role, 'rejected');
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'access_stopped', 'profile', p_user::text, jsonb_build_object('to', p_to, 'leads', n_leads, 'listings', n_list, 'agents', work -> 'agents'));
  return jsonb_build_object('leads', n_leads, 'listings', n_list, 'agents', work -> 'agents');
end $function$;

create or replace function public.admin_set_profile_access(target_id uuid, next_role app_role, next_status text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare n bigint; was text;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required'; end if;
  if target_id = auth.uid() then raise exception 'You cannot change your own access'; end if;
  if next_status not in ('approved', 'rejected') then raise exception 'Invalid registration status'; end if;
  select role::text into was from public.profiles where id = target_id;
  if next_status = 'rejected' then
    n := (public.admin_open_work(target_id) ->> 'leads')::bigint;
    if n > 0 then raise exception 'They still have % open client%. Choose who takes over first.', n, case when n = 1 then '' else 's' end; end if;
  end if;
  if was = 'broker' and (next_status = 'rejected' or next_role::text <> 'broker') then
    n := (public.admin_open_work(target_id) ->> 'agents')::bigint;
    if n > 0 then raise exception 'They still have % agent%. Choose the broker who takes over the team first.', n, case when n = 1 then '' else 's' end; end if;
  end if;
  update public.profiles set role = next_role, registration_status = next_status where id = target_id;
  if not found then raise exception 'Profile not found'; end if;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'registration_' || next_status, 'profile', target_id::text, jsonb_build_object('role', next_role));
end $function$;

-- Moving all records of a leaver (0004): the team and what it handles go first, so nothing returns to the leaver.
do $$
declare f text := pg_get_functiondef('public.admin_handover_records(uuid,uuid)'::regprocedure);
begin
  if f !~ 'team_hand_over' then
    f := replace(f, '  update public.crm_leads set created_by = p_to where created_by = p_from;', '  perform public.team_hand_over(p_from, p_to);' || chr(10) || '  update public.crm_leads set created_by = p_to where created_by = p_from;');
    if f !~ 'team_hand_over' then raise exception 'admin_handover_records looks different from what this change expects'; end if;
    execute f;
  end if;
end $$;

-- 12. What is there already ------------------------------------------------------------------------

alter table public.shared_listings disable trigger shared_listings_set_updated_at;
update public.shared_listings l set broker_id = public.lead_home_broker(l.owner_id) where l.broker_id is null and public.lead_home_broker(l.owner_id) is not null;
alter table public.shared_listings enable trigger shared_listings_set_updated_at;

update public.crm_leads set from_site = true
 where not from_site and flow is null and (id like 'fb-%' or payload ->> 'origin' = 'storefront' or payload ? 'consentRecord' or ref ~ '^(WEB|CT|LOC|AG)-');
update public.crm_leads l set broker_id = public.lead_home_broker(coalesce(l.assigned_to_id, case when not l.from_site then l.created_by end))
 where l.broker_id is null and public.lead_home_broker(coalesce(l.assigned_to_id, case when not l.from_site then l.created_by end)) is not null;

-- 13. Rights ---------------------------------------------------------------------------------------

do $$
declare f text;
begin
  -- For the database and the services only.
  foreach f in array array['is_live_broker(uuid)', 'broker_is_away(uuid)', 'listing_handler(text)', 'lead_flow_cfg()', 'office_due(timestamptz,numeric)', 'flow_time(timestamptz)', 'flow_note(text)', 'flow_line(jsonb,text)',
    'desk_pick(uuid,uuid)', 'lead_place(public.crm_leads,uuid,uuid,text,boolean)', 'routing_brokers(jsonb,boolean)', 'lead_same_person(text,jsonb)', 'crm_leads_route()', 'crm_leads_a_keep()', 'crm_leads_follow()', 'crm_leads_touch()',
    'crm_leads_flow_log()', 'lead_move(text,uuid,uuid,text,text,boolean,text)', 'lead_answer(public.crm_leads)', 'lead_send_now(text,uuid,text)', 'lead_flow_sweep(timestamptz)', 'shared_listings_broker()',
    'listing_rights(uuid,text)', 'profiles_flow_moved()', 'my_desk(uuid)', 'team_ask_put(uuid,uuid)', 'office_minutes(timestamptz,timestamptz)', 'team_hand_over(uuid,uuid)',
    'listing_team_ok(text,uuid)', 'agent_message_to(uuid,text)', 'agent_listing_ids(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- Asked by the row rules of the tables, so everybody who reads a table needs them. They answer yes or no.
  foreach f in array array['lead_home_broker(uuid)', 'lead_of_my_team(uuid)', 'lead_still_here(uuid)', 'listing_may_edit(uuid,uuid,uuid)', 'listing_mine(text)', 'inquiry_mine(text,text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated, service_role', f);
  end loop;
  revoke all on function public.lead_home_broker(uuid) from anon, authenticated;
  -- For signed-in people; each function checks who is asking.
  foreach f in array array['lead_send(text,uuid,text)', 'lead_send_many(text[],uuid,text)', 'lead_accept(text)', 'lead_return(text,text,text)', 'lead_history(text)', 'listing_set_broker(text[],uuid)',
    'desk_save(jsonb,uuid)', 'team_ask(uuid)', 'broker_let_in(uuid,boolean,text)', 'broker_let_go(uuid,text)', 'lead_flow_state()', 'broker_board(integer)',
    'admin_open_work(uuid)', 'admin_stop_access(uuid,uuid,boolean)', 'admin_set_profile_access(uuid,app_role,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  revoke all on function public.brokers_to_join(text) from public;
  grant execute on function public.brokers_to_join(text) to anon, authenticated, service_role;
end $$;

-- The check the workflow prints: 3 tables, and how much waits for the office.
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('lead_handovers', 'broker_desks', 'team_asks'))::int as tables_of_3,
  (select count(*) from public.shared_listings where broker_id is not null)::int as listings_with_broker,
  (select count(*) from public.shared_listings where broker_id is null and status not in ('sold', 'rented', 'withdrawn'))::int as listings_without_broker,
  (select count(*) from public.crm_leads where from_site and coalesce(payload ->> 'status', 'new') = 'new' and broker_id is null)::int as old_inquiries_without_broker,
  exists (select 1 from pg_extension where extname = 'pg_cron') as timer;
