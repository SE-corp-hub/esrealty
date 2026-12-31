-- Agent websites: the gaps between the pages and the back office (2026-12-31). Safe to run twice.
-- Apply with GitHub > Actions > Apply database migration (test, then apply), AFTER 0031, and BEFORE
-- deploying `listing-api`. The app works before and after it.
--
-- Trust and the licence rules
--   accepted_broker        the broker who said "yes, they work under me". A salesperson who moves to another
--                          broker loses that yes, so the page hides until the new broker confirms
--                          (RA 9646, section 31). The broker confirms it: agent_broker_confirm().
--   agent_site_slugs       every address a page ever had. An address is never given to someone else, and an old
--                          address leads to the page's new one after the office corrects a name.
--   agent_licence_asks     an agent asks the office for a licence check.
--   agent_licence_sweep()  notices 30 and 7 days before a licence ends, and on the day: the person, their broker,
--                          the office, and a broker's whole team.
--   agent_site_hold()      the office (or the broker, for their own team) takes a page down until it is let up again.
-- Listings and messages
--   listing_agents         a broker shows a listing on a team member's page; the office on anyone's. The office can
--                          also hand a listing over: listing_hand_over().
--   agent_message_to()     who gets a message from a page. A question about a listing goes to the broker who
--                          handles it (the owner's rule of 31 December); anything else to the person whose page it is.
--   Pre-selling and ready to move in listings show on a page, with their stage.
--   admin_stop_access()    taking away access: the open clients move to somebody first.
-- Office
--   agent_sites_list()     every page with its licence, visits and messages: the office sees all, a broker their team.
--   staff_alert_tick()     a timer in the database sends the alerts for waiting clients, viewings and licences. The
--                          owner switches them on in Settings (site setting staffAlerts); both start off.

-- 1. Columns and tables ----------------------------------------------------------------------------

alter table public.agent_verifications add column if not exists accepted_broker uuid;
alter table public.agent_verifications add column if not exists broker_accepted_at timestamptz;
alter table public.agent_sites add column if not exists held_at timestamptz;
alter table public.agent_sites add column if not exists held_by uuid;
alter table public.agent_sites add column if not exists held_note text;
-- The share picture carries the old name after a correction, until a new one is drawn.
alter table public.agent_sites add column if not exists card_stale boolean not null default false;

create table if not exists public.agent_site_slugs (
  slug text primary key,
  agent_id uuid references public.profiles(id) on delete set null,
  since timestamptz not null default now()
);
create index if not exists agent_site_slugs_agent on public.agent_site_slugs (agent_id);
alter table public.agent_site_slugs enable row level security;
revoke all on public.agent_site_slugs from anon, authenticated;

create table if not exists public.listing_agents (
  listing_id text not null references public.shared_listings(id) on delete cascade,
  agent_id uuid not null references public.profiles(id) on delete cascade,
  added_by uuid,
  added_at timestamptz not null default now(),
  primary key (listing_id, agent_id)
);
create index if not exists listing_agents_agent on public.listing_agents (agent_id);
alter table public.listing_agents enable row level security;
revoke all on public.listing_agents from anon, authenticated;

create table if not exists public.agent_licence_asks (
  agent_id uuid primary key references public.profiles(id) on delete cascade,
  licence_no text not null default '',
  prc_name text not null default '',
  valid_until date,
  asked_at timestamptz not null default now(),
  told_at timestamptz,
  done_at timestamptz
);
alter table public.agent_licence_asks enable row level security;
revoke all on public.agent_licence_asks from anon, authenticated;

create table if not exists public.staff_alert_timer (
  id integer primary key default 1 check (id = 1),
  last_run timestamptz,
  last_sent jsonb not null default '{}'::jsonb
);
alter table public.staff_alert_timer enable row level security;
revoke all on public.staff_alert_timer from anon, authenticated;
insert into public.staff_alert_timer (id) values (1) on conflict (id) do nothing;

-- 2. Small helpers ---------------------------------------------------------------------------------

create or replace function public.is_staff_person(p uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = p and registration_status = 'approved' and role::text in ('broker', 'agent')) $$;

-- True for a Super Admin, and for an approved broker about their own team.
create or replace function public.leads_person(p_agent uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.is_super_admin() or exists (
    select 1 from public.profiles b join public.profiles a on a.broker = b.id
     where b.id = auth.uid() and b.role::text = 'broker' and b.registration_status = 'approved' and a.id = p_agent) $$;

create or replace function public.tell_office(p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare who uuid;
begin
  for who in select id from public.profiles where role::text = 'super-admin' and registration_status = 'approved' and id is distinct from auth.uid() loop
    perform public.notify_user(who, 'system', p_title, p_body, p_link);
  end loop;
end $function$;

create or replace function public.person_name(p uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select prc_name from public.agent_verifications where agent_id = p),
                  (select nullif(btrim(full_name), '') from public.profiles where id = p), 'Someone') $$;

-- 3. Addresses: kept for good ----------------------------------------------------------------------

insert into public.agent_site_slugs (slug, agent_id)
  select slug, agent_id from public.agent_sites where slug is not null on conflict (slug) do nothing;

create or replace function public.agent_site_slugs_keep() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.slug is null then return new; end if;
  insert into public.agent_site_slugs (slug, agent_id) values (new.slug, new.agent_id) on conflict (slug) do nothing;
  if not exists (select 1 from public.agent_site_slugs where slug = new.slug and agent_id = new.agent_id) then
    raise exception 'That page address belongs to someone else.';
  end if;
  return new;
end $function$;
drop trigger if exists agent_site_slugs_keep on public.agent_sites;
create trigger agent_site_slugs_keep after insert or update of slug on public.agent_sites
  for each row execute function public.agent_site_slugs_keep();

create or replace function public.agent_slug_base(p_name text) returns text language sql immutable as $$
  select coalesce(nullif(trim(both '-' from left(regexp_replace(lower(translate(coalesce(p_name, ''), 'ÑñÁáÉéÍíÓóÚúÜü', 'NnAaEeIiOoUuUu')), '[^a-z0-9]+', '-', 'g'), 60)), ''), 'agent') $$;

-- maria-santos, then maria-santos-2. An address somebody else has ever had is taken, even after their page is gone.
create or replace function public.agent_site_slug(p_name text, p_agent uuid) returns text
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  base text := public.agent_slug_base(p_name);
  pick text := base;
  n integer := 1;
begin
  while exists (select 1 from public.agent_site_slugs where slug = pick and agent_id is distinct from p_agent)
     or exists (select 1 from public.agent_sites where slug = pick and agent_id <> p_agent) loop
    n := n + 1;
    pick := base || '-' || n;
  end loop;
  return pick;
end $function$;

-- 4. What a page keeps -----------------------------------------------------------------------------

-- 0017's list, plus `cover` (the wide photo that opens the page) and `sections_set`: My listings and About me are
-- on until the agent switches them off themselves. Before, an untouched draft published without both.
create or replace function public.agent_site_clean(j jsonb) returns jsonb language plpgsql immutable as $function$
declare
  c jsonb := coalesce(j -> 'contacts', '{}'::jsonb);
  picked text[];
  chosen boolean := coalesce(j ->> 'sections_set', '') = 'true';
  own_photo constant text := '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/listing-photos/[A-Za-z0-9/_.-]+$';
begin
  if jsonb_typeof(c) <> 'object' then c := '{}'::jsonb; end if;
  picked := coalesce((select array_agg(distinct t) from jsonb_array_elements_text(
               case when jsonb_typeof(j -> 'sections') = 'array' then j -> 'sections' else '[]' end) t
               where t = any(array['listings', 'about', 'video'])), '{}');
  if cardinality(picked) = 0 and not chosen then picked := array['about', 'listings']; end if;
  return jsonb_build_object(
    'pitch', left(btrim(coalesce(j ->> 'pitch', '')), 160),
    'bio', left(btrim(coalesce(j ->> 'bio', '')), 1500),
    'bio_lang', case when j ->> 'bio_lang' = 'fil' then 'fil' else 'en' end,
    'photo', case when coalesce(j ->> 'photo', '') ~ own_photo and length(j ->> 'photo') <= 500 then j ->> 'photo' else '' end,
    'cover', case when coalesce(j ->> 'cover', '') ~ own_photo and length(j ->> 'cover') <= 500 then j ->> 'cover' else '' end,
    'towns', to_jsonb(coalesce((select array_agg(distinct t) from jsonb_array_elements_text(
               case when jsonb_typeof(j -> 'towns') = 'array' then j -> 'towns' else '[]' end) t
               where t = any(public.agent_site_towns())), '{}')),
    'needs', to_jsonb(coalesce((select array_agg(distinct t) from jsonb_array_elements_text(
               case when jsonb_typeof(j -> 'needs') = 'array' then j -> 'needs' else '[]' end) t
               where t = any(public.agent_site_needs())), '{}')),
    'languages', to_jsonb(coalesce((select array_agg(distinct t) from jsonb_array_elements_text(
               case when jsonb_typeof(j -> 'languages') = 'array' then j -> 'languages' else '[]' end) t
               where t = any(public.agent_site_languages())), '{}')),
    'contacts', jsonb_strip_nulls(jsonb_build_object(
      'call', nullif(public.agent_site_phone(c ->> 'call'), ''),
      'viber', nullif(public.agent_site_phone(c ->> 'viber'), ''),
      'whatsapp', nullif(public.agent_site_phone(c ->> 'whatsapp'), ''),
      'messenger', case when coalesce(c ->> 'messenger', '') ~ '^[A-Za-z0-9.]{1,50}$' then c ->> 'messenger' end)),
    'sections', to_jsonb(picked),
    'sections_set', chosen,
    'accent', case when j ->> 'accent' in ('rust', 'sea', 'forest', 'ink') then j ->> 'accent' else 'rust' end,
    'og_image', case when coalesce(j ->> 'og_image', '') ~ own_photo and j ->> 'og_image' ~ '\.png$' and length(j ->> 'og_image') <= 500 then j ->> 'og_image' else '' end,
    'featured', to_jsonb(coalesce((select (array_agg(t))[1:6] from jsonb_array_elements_text(
               case when jsonb_typeof(j -> 'featured') = 'array' then j -> 'featured' else '[]' end) t
               where t ~ '^[A-Za-z0-9_-]{1,80}$'), '{}'))
  );
end $function$;

-- 5. A salesperson and their broker ----------------------------------------------------------------

-- 0016's stamp, with two changes: the broker's yes no longer moves the licence check date (it is not part of the PRC
-- record), and it always names the broker who gave it.
create or replace function public.agent_verifications_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  new.licence_no := btrim(new.licence_no);
  new.prc_name := btrim(new.prc_name);
  if tg_op = 'INSERT' or new.checked_at is null or (new.licence_type, new.licence_no, new.prc_name, new.valid_until)
       is distinct from (old.licence_type, old.licence_no, old.prc_name, old.valid_until) then
    new.checked_by := auth.uid();
    new.checked_at := now();
  else
    new.checked_by := old.checked_by;
    new.checked_at := old.checked_at;
  end if;
  -- A different licence number or PRC name is a different identity: the ID and phone checks start again.
  if tg_op = 'UPDATE' and (new.licence_no, new.prc_name) is distinct from (old.licence_no, old.prc_name) then
    new.id_seen := false; new.phone_confirmed := false;
  end if;
  if new.id_seen and (tg_op = 'INSERT' or not old.id_seen) then new.id_seen_at := now(); new.id_seen_by := auth.uid();
  elsif not new.id_seen then new.id_seen_at := null; new.id_seen_by := null;
  else new.id_seen_at := old.id_seen_at; new.id_seen_by := old.id_seen_by; end if;
  if new.phone_confirmed and (tg_op = 'INSERT' or not old.phone_confirmed) then new.phone_confirmed_at := now(); new.phone_confirmed_by := auth.uid();
  elsif not new.phone_confirmed then new.phone_confirmed_at := null; new.phone_confirmed_by := null;
  else new.phone_confirmed_at := old.phone_confirmed_at; new.phone_confirmed_by := old.phone_confirmed_by; end if;
  if new.broker_accepted then
    new.accepted_broker := coalesce(new.accepted_broker, (select broker from public.profiles where id = new.agent_id));
    new.broker_accepted_at := coalesce(new.broker_accepted_at, now());
  else
    new.accepted_broker := null; new.broker_accepted_at := null;
  end if;
  return new;
end $function$;

-- Yes answers from before this change belong to the broker on record, unless the office moved the person to another
-- broker after the check: then nobody has confirmed the new one, and the page hides until they do.
update public.agent_verifications v
   set accepted_broker = p.broker, broker_accepted_at = v.checked_at
  from public.profiles p
 where p.id = v.agent_id and v.broker_accepted and v.accepted_broker is null and p.broker is not null
   and not exists (select 1 from public.audit_events e where e.event_type = 'assign_broker' and e.entity_id = v.agent_id::text and e.created_at > v.checked_at);
update public.agent_verifications set broker_accepted = false where broker_accepted and accepted_broker is null;

create or replace function public.profiles_broker_moved() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.broker is not distinct from old.broker or new.role::text <> 'agent' then return new; end if;
  update public.agent_verifications set broker_accepted = false where agent_id = new.id and broker_accepted;
  -- Listings their old team showed on their page stay with the old team.
  delete from public.listing_agents la where la.agent_id = new.id and not public.listing_team_ok(la.listing_id, new.id);
  if new.broker is not null and exists (select 1 from public.agent_verifications where agent_id = new.id) then
    perform public.notify_user(new.broker, 'system', 'Does ' || public.person_name(new.id) || ' work under you?',
      'Open Team pages and confirm it. Their website stays hidden until you do.', 'website:team');
  end if;
  if old.broker is not null and exists (select 1 from public.agent_sites where agent_id = new.id and published_at is not null) then
    perform public.notify_user(new.id, 'system', 'Your website is hidden for now',
      case when new.broker is null then 'You have no supervising broker on record. Ask our office to choose one.'
           else 'Your new broker, ' || public.person_name(new.broker) || ', must confirm that you work under them. We asked them.' end, 'website');
  end if;
  return new;
end $function$;

-- Who may show whose listing: the same broker's team, or a listing of the company.
create or replace function public.listing_team_ok(p_listing text, p_agent uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.shared_listings l
      join public.profiles o on o.id = l.owner_id
      join public.profiles a on a.id = p_agent
     where l.id = p_listing
       and (o.role::text = 'super-admin' or o.id = a.id or o.id = a.broker or o.broker = a.id or (o.broker is not null and o.broker = a.broker))) $$;

drop trigger if exists profiles_broker_moved on public.profiles;
create trigger profiles_broker_moved after update of broker on public.profiles
  for each row execute function public.profiles_broker_moved();

create or replace function public.agent_broker_confirm(p_agent uuid, p_yes boolean) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.profiles b join public.profiles a on a.broker = b.id
                  where b.id = me and b.role::text = 'broker' and b.registration_status = 'approved'
                    and a.id = p_agent and a.role::text = 'agent') then
    raise exception 'Only the broker on record can answer this.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.agent_verifications where agent_id = p_agent) then
    raise exception 'Our office has to check their licence first.';
  end if;
  update public.agent_verifications
     set broker_accepted = coalesce(p_yes, false), accepted_broker = case when p_yes then me end, broker_accepted_at = case when p_yes then now() end
   where agent_id = p_agent;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (me, case when p_yes then 'broker_confirmed' else 'broker_refused' end, 'profile', p_agent::text, jsonb_build_object('broker', me));
  if p_yes then
    perform public.notify_user(p_agent, 'system', 'Your broker confirmed you', public.person_name(me) || ' confirmed that you work under them.', 'website');
  else
    perform public.notify_user(p_agent, 'system', 'Your broker did not confirm you', public.person_name(me) || ' says you do not work under them. Our office will call you.', 'website');
    perform public.tell_office(public.person_name(me) || ' says ' || public.person_name(p_agent) || ' is not on their team', 'Choose the right broker for them in People. Their website is hidden until a broker confirms.', 'users');
  end if;
end $function$;

-- 6. Who may have a public page --------------------------------------------------------------------

create or replace function public.agent_page_blockers(p_agent uuid) returns text[]
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  p record; v record; b record; bv record; s record;
  today date := (now() at time zone 'Asia/Manila')::date;
  out text[] := '{}';
begin
  select id, role::text as role, registration_status, broker into p from public.profiles where id = p_agent;
  if p.id is null or p.registration_status <> 'approved' or p.role not in ('broker', 'agent') then
    return array['Only approved brokers and agents can have a page.'];
  end if;
  select held_at, held_note into s from public.agent_sites where agent_id = p_agent;
  if s.held_at is not null then
    out := array_append(out, 'This page was taken down by our office' || case when coalesce(btrim(s.held_note), '') <> '' then ': ' || regexp_replace(btrim(s.held_note), '[.\s]+$', '') || '. ' else '. ' end || 'Call us to put it back.');
  end if;
  select * into v from public.agent_verifications where agent_id = p_agent;
  if v.agent_id is null then
    out := array_append(out, 'Our office has not recorded your licence check yet.');
  else
    if v.valid_until < today then out := array_append(out, 'Your licence has expired. Ask our office to record the renewal.'); end if;
    if (p.role = 'broker') <> (v.licence_type = 'broker') then out := array_append(out, 'The licence on record does not match your role. Ask our office to check it.'); end if;
  end if;
  if p.role = 'agent' then
    select id, registration_status, role::text as role into b from public.profiles where id = p.broker;
    select * into bv from public.agent_verifications where agent_id = p.broker;
    if b.id is null or b.registration_status <> 'approved' or b.role <> 'broker'
       or bv.agent_id is null or bv.licence_type <> 'broker' or bv.valid_until < today then
      out := array_append(out, 'Your supervising broker''s licence check is missing or expired.');
    elsif v.agent_id is not null and not (v.broker_accepted and v.accepted_broker is not distinct from p.broker) then
      out := array_append(out, 'Your broker, ' || public.person_name(p.broker) || ', has not confirmed yet that you work under them.');
    end if;
  end if;
  return out;
end $function$;

-- 7. Listings on a page, and who answers -----------------------------------------------------------

-- What a page can show: the person's own listings and those their broker or the office put there. Pre-selling and ready
-- to move in count too (0015 took only "available").
create or replace function public.agent_listing_ids(p_agent uuid) returns table (id text, shared boolean)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.agent_id <> p_agent
    from public.public_listing_catalog c
   where c.status in ('available', 'pre-selling', 'rfo')
     and (c.agent_id = p_agent
       or (exists (select 1 from public.listing_agents la where la.listing_id = c.id and la.agent_id = p_agent)
           and public.listing_team_ok(c.id, p_agent))) $$;

create or replace function public.listing_show_on(p_listing text, p_agent uuid, p_on boolean) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare
  l record;
  me uuid := auth.uid();
begin
  select s.id, s.title, s.owner_id, o.broker as owner_broker into l from public.shared_listings s join public.profiles o on o.id = s.owner_id where s.id = p_listing;
  if l.id is null then raise exception 'That listing is not in the catalogue any more.'; end if;
  if not public.is_super_admin() and not (public.leads_person(p_agent) and (l.owner_id = me or coalesce(l.owner_broker = me, false))) then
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

-- The office gives a listing to somebody else for good.
create or replace function public.listing_hand_over(p_listing text, p_to uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare l record;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  select id, title, owner_id into l from public.shared_listings where id = p_listing for update;
  if l.id is null then raise exception 'That listing is not in the catalogue any more.'; end if;
  if not exists (select 1 from public.profiles where id = p_to and registration_status = 'approved' and role::text in ('super-admin', 'broker', 'agent')) then
    raise exception 'Choose an approved broker or agent.';
  end if;
  if l.owner_id = p_to then return; end if;
  update public.shared_listings set owner_id = p_to where id = p_listing;
  delete from public.listing_agents where listing_id = p_listing and (agent_id = p_to or not public.listing_team_ok(p_listing, agent_id));
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'listing_handed_over', 'listing', p_listing, jsonb_build_object('from', l.owner_id, 'to', p_to));
  perform public.notify_user(p_to, 'system', 'A listing is yours now', coalesce(nullif(btrim(l.title), ''), 'A listing') || ' was handed to you by our office. Check the price and the photos.', 'listings');
  perform public.notify_user(l.owner_id, 'system', 'A listing moved to ' || public.person_name(p_to), coalesce(nullif(btrim(l.title), ''), 'A listing') || ' is now with them.', 'listings');
end $function$;

-- For the Listings screen: on whose pages a listing shows, for people who may change it.
create or replace function public.listing_shown_on(p_listing text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(la.agent_id), '[]'::jsonb) from public.listing_agents la
   where la.listing_id = p_listing and public.leads_person(la.agent_id) $$;

-- Who gets a message sent from a page. A question about a listing goes to the broker who handles it: the broker whose
-- listing it is, or the supervising broker of the agent whose listing it is. A company listing is handled by the
-- broker of the page. A message about anything else goes to the person whose page it is.
create or replace function public.agent_message_to(p_agent uuid, p_listing text default null) returns uuid
language plpgsql stable security definer set search_path to 'public' as $function$
declare o record; pick uuid;
begin
  if coalesce(p_listing, '') = '' then return p_agent; end if;
  select x.id, x.role::text as role, x.broker into o from public.shared_listings l join public.profiles x on x.id = l.owner_id where l.id = p_listing;
  if o.id is null then return p_agent; end if;
  if o.role not in ('broker', 'agent') then select id, role::text as role, broker into o from public.profiles where id = p_agent; end if;
  pick := case when o.role = 'broker' then o.id else o.broker end;
  if exists (select 1 from public.profiles where id = pick and role::text = 'broker' and registration_status = 'approved') then return pick; end if;
  return p_agent;
end $function$;

-- 8. The page --------------------------------------------------------------------------------------

create or replace function public.agent_page_build(p_agent uuid, p_draft boolean) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  s record; p record; v record; bp record; bv record;
  d jsonb; feat text[];
begin
  select * into s from public.agent_sites where agent_id = p_agent;
  if s.agent_id is null then return null; end if;
  d := public.agent_site_clean(case when p_draft then s.draft else coalesce(s.data, '{}'::jsonb) end);
  select id, role::text as role, full_name, broker into p from public.profiles where id = p_agent;
  select * into v from public.agent_verifications where agent_id = p_agent;
  select full_name into bp from public.profiles where id = p.broker;
  select * into bv from public.agent_verifications where agent_id = p.broker;
  feat := array(select jsonb_array_elements_text(d -> 'featured'));
  return (d - 'sections_set') || jsonb_build_object(
    'slug', s.slug,
    'published_at', s.published_at,
    'name', coalesce(v.prc_name, nullif(btrim(p.full_name), ''), 'Agent'),
    'role', case when p.role = 'broker' then 'broker' else 'salesperson' end,
    'role_label', case when p.role = 'broker' then 'Real estate broker' else 'PRC-accredited real estate salesperson' end,
    'licence', case when v.agent_id is null then null else jsonb_build_object(
      'no', v.licence_no, 'valid_until', v.valid_until, 'checked_on', (v.checked_at at time zone 'Asia/Manila')::date) end,
    'verified_on', public.agent_verified_on(p_agent),
    'broker', case when p.role = 'agent' then jsonb_build_object(
      'name', coalesce(bv.prc_name, nullif(btrim(bp.full_name), ''), ''), 'licence_no', coalesce(bv.licence_no, ''),
      'confirmed', coalesce(v.broker_accepted and v.accepted_broker is not distinct from p.broker, false)) end,
    'reply', public.agent_reply_bucket(p_agent),
    'record', public.agent_record(p_agent),
    'reviews', public.agent_reviews_public(p_agent),
    'listing_count', (select count(*) from public.agent_listing_ids(p_agent)),
    'listings', coalesce((select jsonb_agg(to_jsonb(x) - 'pos' order by x.pos, x.published_at desc) from (
        select c.id, c.title, c.property_type, c.offer_type, c.status, c.price, c.rent, c.display_price, c.barangay, c.city,
               c.province, c.latitude, c.longitude, c.lot_size_sqm, c.floor_area_sqm, c.bedrooms, c.bathrooms, c.published_at,
               c.images -> 0 ->> 'url' as image, i.shared,
               coalesce(array_position(feat, c.id), 99) as pos
          from public.agent_listing_ids(p_agent) i
          join public.public_listing_catalog c on c.id = i.id
         order by coalesce(array_position(feat, c.id), 99), c.published_at desc
         limit 24) x), '[]'::jsonb)
  );
end $function$;

-- The agent behind an address, old or new, while their page is public.
create or replace function public.agent_page_lookup(p_slug text) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select s.agent_id from public.agent_site_slugs k join public.public_agent_sites() s on s.agent_id = k.agent_id
   where k.slug = lower(btrim(p_slug)) $$;

-- The answer carries the current address in `slug`, so an old address can be sent on to it.
create or replace function public.public_agent(p_slug text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  a uuid := public.agent_page_lookup(p_slug);
begin
  if a is null then return null; end if;
  -- agent_id lets the listing function count visits and assign messages; it does not reach visitors.
  return (public.agent_page_build(a, false) - 'published_at' - 'featured') || jsonb_build_object('agent_id', a);
end $function$;

create or replace function public.public_agents(p_town text default null, p_need text default null, p_language text default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare
  out jsonb;
begin
  with a as (
    select s.agent_id, s.slug, s.data, s.published_at, s.updated_at, v.prc_name, v.checked_at, p.role::text as role,
           public.agent_reply_minutes(s.agent_id) as reply_min, public.agent_record(s.agent_id) as rec,
           (select count(*) from public.agent_listing_ids(s.agent_id)) as listing_n,
           (select count(*) from public.agent_reviews_live(s.agent_id)) as review_n
      from public.public_agent_sites() s
      join public.profiles p on p.id = s.agent_id
      left join public.agent_verifications v on v.agent_id = s.agent_id
     where (nullif(p_town, '') is null or s.data -> 'towns' ? p_town)
       and (nullif(p_need, '') is null or s.data -> 'needs' ? p_need)
       and (nullif(p_language, '') is null or s.data -> 'languages' ? p_language)
  )
  select jsonb_build_object('total', count(*), 'agents', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'slug', slug, 'name', prc_name,
      'role_label', case when role = 'broker' then 'Real estate broker' else 'PRC-accredited real estate salesperson' end,
      'photo', coalesce(nullif(data ->> 'photo', ''), nullif(data ->> 'cover', '')), 'pitch', nullif(data ->> 'pitch', ''),
      'towns', data -> 'towns', 'needs', data -> 'needs', 'languages', data -> 'languages',
      'viber', nullif(data -> 'contacts' ->> 'viber', ''),
      'licence_checked_on', (checked_at at time zone 'Asia/Manila')::date,
      'verified_on', public.agent_verified_on(agent_id),
      'reply', public.agent_reply_label(reply_min),
      -- Counts with no record are left out (never shown as a zero).
      'listing_count', nullif(listing_n, 0),
      'deals', nullif((rec ->> 'deals')::int, 0),
      'deals_since', case when (rec ->> 'deals')::int > 0 then rec ->> 'since' end,
      'deals_window', case when (rec ->> 'deals')::int > 0 then rec ->> 'window' end,
      'review_count', nullif(review_n, 0)))
    order by reply_min asc nulls last, updated_at desc), '[]'::jsonb))
    into out from a;
  return out;
end $function$;

-- The record of closed deals, as before, plus one dot a deal for the chart on the page: its month and which side the
-- agent acted for (b buyer, s seller, x both, r rental). No property, place or name: those show only when the client agrees.
create or replace function public.agent_record(p_agent uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with b as (
    select d.*, min(d.closed_on) over () < (current_date - interval '36 months')::date as windowed
      from public.agent_closed_deals(p_agent) d
  ), a as (
    select b.*, not b.windowed or b.closed_on >= (current_date - interval '36 months')::date as shown from b
  )
  select jsonb_build_object(
    'deals', count(*) filter (where shown),
    'buyer', count(*) filter (where shown and as_buyer and not rental),
    'seller', count(*) filter (where shown and as_seller and not rental),
    'rentals', count(*) filter (where shown and rental),
    'since', to_char(min(closed_on) filter (where shown), 'YYYY-MM'),
    'window', case when bool_or(windowed) then '3y' end,
    'months', coalesce(jsonb_agg(jsonb_build_array(to_char(closed_on, 'YYYY-MM'),
        case when rental then 'r' when as_buyer and as_seller then 'x' when as_buyer then 'b' else 's' end) order by closed_on) filter (where shown), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(r order by r ->> 'month' desc) from (
        select jsonb_strip_nulls(jsonb_build_object(
                 'month', to_char(d2.closed_on, 'YYYY-MM'),
                 'side', case when d2.rental then 'rental' when d2.as_buyer and d2.as_seller then 'both' when d2.as_buyer then 'buyer' else 'seller' end,
                 'type', l.property_type, 'town', nullif(l.city, ''),
                 'lot_sqm', l.lot_size_sqm, 'floor_sqm', l.floor_area_sqm,
                 'price', case when d2.show_price and coalesce(d2.payload ->> 'price', '') ~ '^[0-9]+(\.[0-9]+)?$' and (d2.payload ->> 'price')::numeric > 0 then (d2.payload ->> 'price')::numeric end)) as r
          from a d2
          left join public.shared_listings l on l.id = d2.payload ->> 'listingId' and public.deal_credit_ok(d2.broker_id, l.owner_id)
         where d2.shown and d2.show_deal
         order by d2.closed_on desc
         limit 10) rr), '[]'::jsonb))
  from a $$;

-- 9. My page ---------------------------------------------------------------------------------------

-- Messages that came through somebody's page: the contact form, and Value Guide requests started from it, whoever
-- answers them now.
create or replace function public.agent_page_leads(p_agent uuid, p_since timestamptz) returns bigint
language sql stable security definer set search_path to 'public' as $$
  select count(*) from public.crm_leads l
   where l.created_at >= p_since
     and (l.payload ->> 'agentPageId' = p_agent::text
       or (coalesce(l.payload ->> 'agentPageId', '') = '' and l.payload ->> 'channel' = 'agent-page' and l.assigned_to_id = p_agent)
       or (l.payload ->> 'channel' is distinct from 'agent-page' and l.payload ->> 'agentSlug' in (select slug from public.agent_site_slugs where agent_id = p_agent))) $$;

create or replace function public.agent_site_open() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid();
  s record; p record; v record; q record;
  blocked text[];
  month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
begin
  select id, role::text as role, phone, broker into p from public.profiles where id = me;
  if me is null or p.id is null or p.role not in ('broker', 'agent') then
    raise exception 'Only brokers and agents have a page' using errcode = '42501';
  end if;
  insert into public.agent_sites (agent_id) values (me) on conflict (agent_id) do nothing;
  select * into s from public.agent_sites where agent_id = me;
  select * into v from public.agent_verifications where agent_id = me;
  select * into q from public.agent_licence_asks where agent_id = me;
  blocked := public.agent_page_blockers(me);
  return jsonb_build_object(
    'slug', s.slug,
    'published_at', s.published_at,
    'public', s.published_at is not null and s.data is not null and cardinality(blocked) = 0,
    'draft', public.agent_site_clean(s.draft),
    'unpublished_changes', public.agent_site_clean(coalesce(s.data, '{}'::jsonb)) is distinct from public.agent_site_clean(s.draft) and s.published_at is not null,
    'preview', public.agent_page_build(me, true),
    'blockers', to_jsonb(blocked),
    'licence_until', v.valid_until,
    'licence_ask', case when q.agent_id is null or q.done_at is not null then null else jsonb_build_object('asked_at', q.asked_at, 'licence_no', q.licence_no, 'prc_name', q.prc_name, 'valid_until', q.valid_until) end,
    -- Offered in the contact boxes. It reaches visitors only when the agent publishes it.
    'account_phone', public.agent_site_phone(p.phone),
    'card_stale', s.card_stale,
    -- What "my best listings" can pick from.
    'choices', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'status', c.status, 'offer_type', c.offer_type, 'price', c.display_price,
                                'city', c.city, 'image', c.images -> 0 ->> 'url', 'shared', i.shared) order by c.published_at desc)
                           from public.agent_listing_ids(me) i join public.public_listing_catalog c on c.id = i.id), '[]'::jsonb),
    'month', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, sum(count) as n from public.agent_page_counts
         where agent_id = me and day >= date_trunc('month', now() at time zone 'Asia/Manila')::date group by kind) k), '{}'::jsonb),
    'month_leads', public.agent_page_leads(me, month_start)
  );
end $function$;

create or replace function public.agent_site_publish() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid();
  blockers text[];
  s record;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  blockers := public.agent_page_blockers(me);
  select * into s from public.agent_sites where agent_id = me;
  if s.agent_id is null then raise exception 'Open My website first'; end if;
  if (public.agent_site_clean(s.draft) -> 'contacts') = '{}'::jsonb then
    blockers := array_append(blockers, 'Add at least one way to contact you.');
  end if;
  if cardinality(blockers) > 0 then raise exception '%', array_to_string(blockers, ' '); end if;
  update public.agent_sites
     set data = public.agent_site_clean(draft),
         draft = public.agent_site_clean(draft),
         slug = coalesce(slug, public.agent_site_slug((select prc_name from public.agent_verifications where agent_id = me), me)),
         published_at = coalesce(published_at, now()),
         card_stale = card_stale and coalesce(draft ->> 'og_image', '') = '',
         updated_at = now()
   where agent_id = me;
  return public.agent_site_open();
end $function$;

-- A new share picture for a page that is already public, without publishing anything else. For the person, or for the
-- office right after it corrects a name.
create or replace function public.agent_site_card(p_agent uuid, p_url text) returns boolean
language plpgsql security definer set search_path to 'public' as $function$
declare url text := public.agent_site_clean(jsonb_build_object('og_image', p_url)) ->> 'og_image';
begin
  if auth.uid() is distinct from p_agent and not public.is_super_admin() then raise exception 'This is somebody else''s page.' using errcode = '42501'; end if;
  if url = '' then raise exception 'That picture cannot be used.'; end if;
  update public.agent_sites set data = data || jsonb_build_object('og_image', url), draft = draft || jsonb_build_object('og_image', url), card_stale = false
   where agent_id = p_agent and data is not null;
  return found;
end $function$;

-- What the office needs to draw that picture: the published page, whether or not it is public right now.
create or replace function public.agent_site_page(p_agent uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.leads_person(p_agent) and auth.uid() is distinct from p_agent then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  return public.agent_page_build(p_agent, false);
end $function$;

-- 10. Asking for a licence check, and saving one ---------------------------------------------------

create or replace function public.agent_licence_ask(p_fields jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid();
  f jsonb := coalesce(p_fields, '{}'::jsonb);
  no text := left(btrim(coalesce(f ->> 'licence_no', '')), 40);
  nm text := left(btrim(coalesce(f ->> 'prc_name', '')), 120);
  until date := public.deal_date(f ->> 'valid_until');
  told timestamptz;
begin
  if me is null or not public.is_staff_person(me) then raise exception 'Only approved brokers and agents can ask for this.' using errcode = '42501'; end if;
  if length(no) < 3 then raise exception 'Type the number on your PRC licence or accreditation.'; end if;
  if length(nm) < 3 then raise exception 'Type your name as the PRC has it.'; end if;
  select told_at into told from public.agent_licence_asks where agent_id = me and done_at is null;
  insert into public.agent_licence_asks (agent_id, licence_no, prc_name, valid_until, asked_at, told_at, done_at)
  values (me, no, nm, until, now(), now(), null)
  on conflict (agent_id) do update set licence_no = excluded.licence_no, prc_name = excluded.prc_name, valid_until = excluded.valid_until,
    asked_at = now(), told_at = now(), done_at = null;
  -- The office hears it once a day, however often the button is pressed.
  if told is null or told < now() - interval '24 hours' then
    perform public.tell_office(nm || ' asks for a licence check', 'Open People, compare the number they typed with the PRC record, and write down the check.', 'users');
  end if;
  return public.agent_site_open();
end $function$;

-- 0018's save in one call, plus: the broker's yes names the broker, a corrected name moves the page to a new address
-- (the old one leads to it) and its share picture is drawn again, the person is told, and their request is closed.
create or replace function public.licence_check_save(p_agent uuid, p_fields jsonb, p_recheck boolean default false)
returns public.agent_verifications
language plpgsql security definer set search_path to 'public' as $function$
declare
  f jsonb := coalesce(p_fields, '{}'::jsonb);
  old_row public.agent_verifications;
  out public.agent_verifications;
  p record; s record;
  yes boolean := coalesce((f ->> 'broker_accepted')::boolean, false);
  fresh boolean;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  select id, role::text as role, broker into p from public.profiles where id = p_agent;
  select * into old_row from public.agent_verifications where agent_id = p_agent for update;
  insert into public.agent_verifications (agent_id, licence_type, licence_no, prc_name, valid_until, broker_accepted, accepted_broker, id_seen, phone_confirmed)
  values (p_agent, f ->> 'licence_type', f ->> 'licence_no', f ->> 'prc_name', (f ->> 'valid_until')::date,
          yes, case when yes then p.broker end,
          coalesce((f ->> 'id_seen')::boolean, old_row.id_seen, false),
          coalesce((f ->> 'phone_confirmed')::boolean, old_row.phone_confirmed, false))
  on conflict (agent_id) do update set
    licence_type = excluded.licence_type, licence_no = excluded.licence_no, prc_name = excluded.prc_name,
    valid_until = excluded.valid_until, broker_accepted = excluded.broker_accepted, accepted_broker = excluded.accepted_broker,
    id_seen = excluded.id_seen, phone_confirmed = excluded.phone_confirmed
  returning * into out;
  -- The ticks were cleared by the change of identity: record them again, as checks made today.
  if old_row.agent_id is not null and (out.id_seen, out.phone_confirmed) is distinct from
     (coalesce((f ->> 'id_seen')::boolean, old_row.id_seen), coalesce((f ->> 'phone_confirmed')::boolean, old_row.phone_confirmed)) then
    update public.agent_verifications
       set id_seen = coalesce((f ->> 'id_seen')::boolean, false), phone_confirmed = coalesce((f ->> 'phone_confirmed')::boolean, false)
     where agent_id = p_agent returning * into out;
  end if;
  if p_recheck and old_row.agent_id is not null then
    update public.agent_verifications set checked_at = null where agent_id = p_agent returning * into out;
  end if;

  select * into s from public.agent_sites where agent_id = p_agent;
  if s.slug is not null and old_row.agent_id is not null and public.agent_slug_base(out.prc_name) <> public.agent_slug_base(old_row.prc_name) then
    update public.agent_sites
       set slug = public.agent_site_slug(out.prc_name, p_agent), card_stale = coalesce(data ->> 'og_image', '') <> '',
           data = data || '{"og_image": ""}'::jsonb, draft = draft || '{"og_image": ""}'::jsonb, updated_at = now()
     where agent_id = p_agent;
    perform public.notify_user(p_agent, 'system', 'Your name on your website was corrected', 'Your page now says ' || out.prc_name || ' and has a new address. The old address and printed QR codes still lead to it.', 'website');
  end if;

  update public.agent_licence_asks set done_at = now() where agent_id = p_agent and done_at is null;
  fresh := old_row.agent_id is null or p_recheck or (out.licence_no, out.valid_until) is distinct from (old_row.licence_no, old_row.valid_until);
  if fresh then
    perform public.notify_user(p_agent, 'system', 'Your licence check is on record',
      'Good until ' || to_char(out.valid_until, 'FMMonth FMDD, YYYY') || '. ' ||
      case when s.published_at is not null then 'Your website shows the new date.' when p.role = 'agent' and not yes then 'Next, your broker confirms that you work under them.' else 'You can publish your website now.' end, 'website');
  end if;
  if p.role = 'agent' and p.broker is not null and not out.broker_accepted and fresh then
    perform public.notify_user(p.broker, 'system', 'Does ' || out.prc_name || ' work under you?', 'Open Team pages and confirm it. Their website stays hidden until you do.', 'website:team');
  end if;
  return out;
end $function$;

-- 11. Reviews: the right person is told ------------------------------------------------------------

create or replace function public.agent_reviews_tell() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.status = old.status then return new; end if;
  if new.status = 'submitted' then
    perform public.tell_office('A client sent a review of ' || public.person_name(new.agent_id), 'Read it in People, under Reviews, then publish it or say no.', 'users:reviews');
  elsif new.status = 'approved' then
    perform public.notify_user(new.agent_id, 'system', 'A client''s review is on your website', coalesce(new.client_label, 'A client') || ' wrote about you. You can reply once, on My page.', 'website');
  end if;
  return new;
end $function$;
drop trigger if exists agent_reviews_tell on public.agent_reviews;
create trigger agent_reviews_tell after update of status on public.agent_reviews
  for each row execute function public.agent_reviews_tell();

-- 12. Every page in one list ------------------------------------------------------------------------

-- The office sees everyone; a broker sees themselves and their own team. Visits, taps and messages: last 30 days.
create or replace function public.agent_sites_list() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid();
  office boolean := public.is_super_admin();
  today date := (now() at time zone 'Asia/Manila')::date;
begin
  if not office and not exists (select 1 from public.profiles where id = me and role::text = 'broker' and registration_status = 'approved') then
    raise exception 'Only the office and brokers can see this.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(x.j order by x.name) from (
    select public.person_name(p.id) as name, jsonb_build_object(
      'agent_id', p.id, 'name', public.person_name(p.id), 'role', p.role::text, 'broker_id', p.broker,
      'broker', case when p.role::text = 'agent' and p.broker is not null then public.person_name(p.broker) end,
      'slug', s.slug, 'published_at', s.published_at, 'photo', coalesce(nullif(s.data ->> 'photo', ''), nullif(s.data ->> 'cover', ''), ''),
      'state', case when s.held_at is not null then 'held' when s.published_at is null or s.data is null then 'off' when cardinality(b.why) = 0 then 'live' else 'hidden' end,
      'why', to_jsonb(b.why), 'held_note', s.held_note,
      -- A broker lets a page up again only when the office did not take it down.
      'can_release', s.held_at is not null and (office or not exists (select 1 from public.profiles h where h.id = s.held_by and h.role::text = 'super-admin')),
      'licence_until', v.valid_until, 'licence_days', v.valid_until - today, 'licence_no', v.licence_no,
      'asked_at', case when q.done_at is null then q.asked_at end,
      'ask', case when q.done_at is null and office then jsonb_build_object('licence_no', q.licence_no, 'prc_name', q.prc_name, 'valid_until', q.valid_until) end,
      'broker_ok', p.role::text <> 'agent' or coalesce(v.broker_accepted and v.accepted_broker is not distinct from p.broker, false),
      'has_draft', s.agent_id is not null and coalesce(s.draft ->> 'pitch', '') || coalesce(s.draft ->> 'bio', '') || coalesce(s.draft ->> 'photo', '') <> '',
      'views', coalesce(k.views, 0), 'taps', coalesce(k.taps, 0),
      'messages', public.agent_page_leads(p.id, now() - interval '30 days'),
      'listings', (select count(*) from public.agent_listing_ids(p.id))) as j
      from public.profiles p
      left join public.agent_sites s on s.agent_id = p.id
      left join public.agent_verifications v on v.agent_id = p.id
      left join public.agent_licence_asks q on q.agent_id = p.id
      cross join lateral (select public.agent_page_blockers(p.id) as why) b
      left join lateral (select sum(count) filter (where kind = 'view') as views, sum(count) filter (where kind not in ('view', 'message')) as taps
                           from public.agent_page_counts c where c.agent_id = p.id and c.day > today - 30) k on true
     where p.registration_status = 'approved' and p.role::text in ('broker', 'agent')
       and (office or p.id = me or p.broker = me)) x), '[]'::jsonb);
end $function$;

create or replace function public.agent_site_hold(p_agent uuid, p_note text default '') returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() = p_agent or not public.leads_person(p_agent) then raise exception 'Only the office, or their broker, can take this page down.' using errcode = '42501'; end if;
  update public.agent_sites set held_at = now(), held_by = auth.uid(), held_note = left(btrim(coalesce(p_note, '')), 200)
   where agent_id = p_agent and published_at is not null;
  if not found then raise exception 'They have no page to take down.'; end if;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'agent_page_held', 'profile', p_agent::text, jsonb_build_object('note', left(btrim(coalesce(p_note, '')), 200)));
  perform public.notify_user(p_agent, 'system', 'Your website was taken down', case when btrim(coalesce(p_note, '')) <> '' then left(btrim(p_note), 200) || ' ' else '' end || 'Your work is kept. Call our office to put it back.', 'website');
end $function$;

create or replace function public.agent_site_release(p_agent uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() = p_agent or not public.leads_person(p_agent) then raise exception 'Only the office, or their broker, can put this page back.' using errcode = '42501'; end if;
  if not public.is_super_admin() and exists (select 1 from public.agent_sites s join public.profiles h on h.id = s.held_by where s.agent_id = p_agent and h.role::text = 'super-admin') then
    raise exception 'Our office took this page down. Ask them to put it back.' using errcode = '42501';
  end if;
  update public.agent_sites set held_at = null, held_by = null, held_note = null where agent_id = p_agent and held_at is not null;
  if not found then return; end if;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail) values (auth.uid(), 'agent_page_released', 'profile', p_agent::text, '{}'::jsonb);
  perform public.notify_user(p_agent, 'system', 'Your website can show again', 'Open My page to see it.', 'website');
end $function$;

-- 13. Taking away access ---------------------------------------------------------------------------

create or replace function public.admin_open_work(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'leads', (select count(*) from public.crm_leads where assigned_to_id = p_user and coalesce(nullif(payload ->> 'status', ''), 'new') not in ('closed', 'lost')),
    'listings', (select count(*) from public.shared_listings where owner_id = p_user and is_published and status not in ('sold', 'rented', 'withdrawn')),
    'agents', (select count(*) from public.profiles where broker = p_user and registration_status = 'approved'));
end $function$;

-- Open clients (and, when asked, the listings on the website) go to somebody first; then the access ends. One step.
create or replace function public.admin_stop_access(p_user uuid, p_to uuid default null, p_listings boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  work jsonb; n_leads bigint := 0; n_list bigint := 0; to_name text; r text;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  work := public.admin_open_work(p_user);
  if p_to is not null then
    select coalesce(nullif(btrim(full_name), ''), 'Staff') into to_name from public.profiles
     where id = p_to and id <> p_user and registration_status = 'approved' and role::text in ('super-admin', 'broker', 'agent');
    if to_name is null then raise exception 'Choose an approved Super Admin, broker or agent to take over.'; end if;
    update public.crm_leads set assigned_to_id = p_to, assigned_to = to_name, updated_at = now(),
           payload = payload || jsonb_build_object('assignedToId', p_to::text, 'assignedTo', to_name, 'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
             || jsonb_build_object('activity', coalesce(payload -> 'activity', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                  'date', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'text', 'Moved to ' || to_name || ': the person before no longer has access.')))
     where assigned_to_id = p_user and coalesce(nullif(payload ->> 'status', ''), 'new') not in ('closed', 'lost');
    get diagnostics n_leads = row_count;
    if p_listings then
      update public.shared_listings set owner_id = p_to where owner_id = p_user and is_published and status not in ('sold', 'rented', 'withdrawn');
      get diagnostics n_list = row_count;
    end if;
  end if;
  select role::text into r from public.profiles where id = p_user;
  perform public.admin_set_profile_access(p_user, r::app_role, 'rejected');
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'access_stopped', 'profile', p_user::text, jsonb_build_object('to', p_to, 'leads', n_leads, 'listings', n_list));
  return jsonb_build_object('leads', n_leads, 'listings', n_list, 'agents', work -> 'agents');
end $function$;

-- The baseline's function, plus one rule: nobody is switched off while clients still wait for them.
create or replace function public.admin_set_profile_access(target_id uuid, next_role app_role, next_status text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare n bigint;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required'; end if;
  if target_id = auth.uid() then raise exception 'You cannot change your own access'; end if;
  if next_status not in ('approved', 'rejected') then raise exception 'Invalid registration status'; end if;
  if next_status = 'rejected' then
    n := (public.admin_open_work(target_id) ->> 'leads')::bigint;
    if n > 0 then raise exception 'They still have % open client%. Choose who takes over first.', n, case when n = 1 then '' else 's' end; end if;
  end if;
  update public.profiles set role = next_role, registration_status = next_status where id = target_id;
  if not found then raise exception 'Profile not found'; end if;
  insert into public.audit_events (owner_id, event_type, entity_type, entity_id, detail)
  values (auth.uid(), 'registration_' || next_status, 'profile', target_id::text, jsonb_build_object('role', next_role));
end $function$;

-- 14. Licences that end ----------------------------------------------------------------------------

create or replace function public.agent_licence_sweep(p_dry_run boolean default true)
returns table (agent uuid, days_left integer, notified uuid, stage text, alerted boolean)
language plpgsql security definer set search_path to 'public' as $function$
declare
  r record; t record;
  today date := (now() at time zone 'Asia/Manila')::date;
  st text; soon text; ends text;
begin
  for r in
    select v.agent_id as aid, v.prc_name, v.valid_until, p.role::text as role, p.broker,
           exists (select 1 from public.agent_sites s where s.agent_id = v.agent_id and s.published_at is not null) as has_page
      from public.agent_verifications v join public.profiles p on p.id = v.agent_id
     where p.registration_status = 'approved' and p.role::text in ('broker', 'agent')
       and v.valid_until between today - 30 and today + 30
  loop
    st := case when r.valid_until < today then 'ended' when r.valid_until = today then 'today' when r.valid_until <= today + 7 then '7' else '30' end;
    soon := case st when 'ended' then 'has ended' when 'today' then 'ends today' when '7' then 'ends within 7 days' else 'ends within 30 days' end;
    ends := to_char(r.valid_until, 'FMMonth FMDD, YYYY');
    for t in
      select r.aid as who, 'Your licence ' || soon as title,
             case when st = 'ended' then 'It ended on ' || ends || '.' || case when r.has_page then ' Your website is hidden.' else '' end || ' Renew it with the PRC, then ask our office to write down the new date.'
                  else 'It is good until ' || ends || '.' || case when r.has_page then ' Your website hides after that day.' else '' end || ' Renew it with the PRC, then ask our office to write down the new date.' end as body, 'website' as link
      union all
      select r.broker, r.prc_name || ': licence ' || soon, 'They work under you. Good until ' || ends || '. Remind them to renew it.', 'website:team'
       where r.role = 'agent' and r.broker is not null
      union all
      select a.id, r.prc_name || ': licence ' || soon, case when r.role = 'broker' then 'Good until ' || ends || '. When it ends, their whole team''s websites hide too.' else 'Good until ' || ends || '. When they renew, write down the new check in People.' end, 'users'
        from public.profiles a where a.role::text = 'super-admin' and a.registration_status = 'approved'
      union all
      select a.id, 'Your broker''s licence ' || soon, r.prc_name || ' is good until ' || ends || '. ' || case when st = 'ended' then 'Your website is hidden until it is renewed.' else 'Your website hides too if it is not renewed.' end, 'website'
        from public.profiles a where r.role = 'broker' and a.broker = r.aid and a.role::text = 'agent' and a.registration_status = 'approved'
    loop
      continue when exists (select 1 from public.notifications n where n.user_id = t.who and n.title = left(t.title, 200) and n.created_at > now() - interval '60 days');
      agent := r.aid; days_left := r.valid_until - today; notified := t.who; stage := st; alerted := false;
      if not p_dry_run then
        perform public.notify_user(t.who, 'system', t.title, t.body, t.link);
        alerted := true;
      end if;
      return next;
    end loop;
  end loop;
end $function$;

-- 15. The alert timer ------------------------------------------------------------------------------

-- Every 15 minutes. Licence notices always go out. Alerts about waiting clients and viewings go out when the owner
-- switched them on in Settings: site setting staffAlerts, {"leads": true, "reminders": true}. Running next to the
-- GitHub jobs of the same name is safe: every notice is sent once.
create or replace function public.staff_alert_tick() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  cfg jsonb := coalesce((select value from public.site_settings where key = 'staffAlerts'), '{}'::jsonb);
  sent jsonb := '{}'::jsonb; n bigint;
begin
  begin select count(*) into n from public.agent_licence_sweep(false); sent := sent || jsonb_build_object('licences', n);
  exception when others then raise warning 'staff_alert_tick licences: %', sqlerrm; end;
  if cfg ->> 'leads' = 'true' then
    begin select count(*) into n from public.lead_response_sweep(24, false); sent := sent || jsonb_build_object('leads', n);
    exception when others then raise warning 'staff_alert_tick leads: %', sqlerrm; end;
  end if;
  if cfg ->> 'reminders' = 'true' then
    begin select count(*) into n from public.viewing_reminder_sweep(false); sent := sent || jsonb_build_object('viewings', n);
          select count(*) into n from public.compliance_expiry_sweep(false); sent := sent || jsonb_build_object('papers', n);
    exception when others then raise warning 'staff_alert_tick reminders: %', sqlerrm; end;
  end if;
  update public.staff_alert_timer set last_run = now(), last_sent = sent where id = 1;
  return sent;
end $function$;

-- What Settings shows: is the timer there, what is on, and how many clients wait right now.
create or replace function public.staff_alerts_state() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare cfg jsonb := coalesce((select value from public.site_settings where key = 'staffAlerts'), '{}'::jsonb); timer boolean := false;
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  begin execute $q$ select exists (select 1 from cron.job where jobname = 'staff-alerts' and active) $q$ into timer; exception when others then timer := false; end;
  return jsonb_build_object('timer', timer, 'leads', coalesce(cfg ->> 'leads' = 'true', false), 'reminders', coalesce(cfg ->> 'reminders' = 'true', false),
    'waiting', (select count(*) from public.crm_leads where coalesce(nullif(payload ->> 'status', ''), 'new') = 'new' and created_at < now() - interval '24 hours'),
    'first_send', (select count(distinct lead_id) from public.lead_response_sweep(24, true)),
    'last_run', (select last_run from public.staff_alert_timer where id = 1));
end $function$;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('staff-alerts', '*/15 * * * *', 'select public.staff_alert_tick()');
exception when others then
  raise notice 'No timer here (%): the GitHub jobs send the alerts.', sqlerrm;
end $$;

-- 16. Rights ---------------------------------------------------------------------------------------

do $$
declare f text;
begin
  -- For the database and the listing function only.
  foreach f in array array['is_staff_person(uuid)', 'tell_office(text,text,text)', 'person_name(uuid)', 'agent_site_slugs_keep()', 'agent_slug_base(text)', 'agent_site_slug(text,uuid)',
    'agent_site_clean(jsonb)', 'agent_verifications_stamp()', 'profiles_broker_moved()', 'listing_team_ok(text,uuid)', 'agent_page_blockers(uuid)', 'agent_listing_ids(uuid)', 'agent_message_to(uuid,text)',
    'agent_page_build(uuid,boolean)', 'agent_page_lookup(text)', 'public_agent(text)', 'public_agents(text,text,text)', 'agent_page_leads(uuid,timestamptz)', 'agent_reviews_tell()',
    'agent_licence_sweep(boolean)', 'staff_alert_tick()', 'leads_person(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- For signed-in people; each function checks who is asking.
  foreach f in array array['agent_broker_confirm(uuid,boolean)', 'listing_show_on(text,uuid,boolean)', 'listing_hand_over(text,uuid)', 'listing_shown_on(text)', 'agent_site_open()', 'agent_site_publish()',
    'agent_site_card(uuid,text)', 'agent_site_page(uuid)', 'agent_licence_ask(jsonb)', 'licence_check_save(uuid,jsonb,boolean)', 'agent_sites_list()', 'agent_site_hold(uuid,text)', 'agent_site_release(uuid)',
    'admin_open_work(uuid)', 'admin_stop_access(uuid,uuid,boolean)', 'admin_set_profile_access(uuid,app_role,text)', 'staff_alerts_state()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- The check the workflow prints: 4 tables, no address without its owner, no yes without its broker.
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('agent_site_slugs', 'listing_agents', 'agent_licence_asks', 'staff_alert_timer'))::int as tables_of_4,
  (select count(*) from public.agent_sites s where s.slug is not null and not exists (select 1 from public.agent_site_slugs k where k.slug = s.slug and k.agent_id = s.agent_id))::int as addresses_without_owner,
  (select count(*) from public.agent_verifications where broker_accepted and accepted_broker is null)::int as yes_without_broker,
  exists (select 1 from pg_extension where extname = 'pg_cron') as timer;
