-- Share, market and chat (2026-12-31). Safe to run twice.
-- Apply with GitHub > Actions > Apply database migration (test, then apply), AFTER 0033, and BEFORE deploying
-- `listing-api`, `fb-leads` and `fb-page`. The app works before and after it.
--
--   shared_listings.code_no   the short code of a property, SE-101 and up: for a comment, a call or a signboard.
--   share_links               one short address for each post, agent and flyer. It remembers who shared it and where.
--   page_taps                 how often a page was opened and its chat, call and form buttons were used, by day and by
--                             where the visitor came from. A count, never a person.
--   ad_posts                  what staff posted. New: words an agent changed wait for their broker, and a post can go
--                             on the company's Facebook Page.
--   fb_chats, fb_messages,    messages and comments of the company's Facebook Page. Every chat is a customer
--   fb_comments               (crm_leads), so the rule of 0033 decides who gets it. Empty until the Page is connected.
--
-- Who may do what is decided here; js/office_market.js and the functions say it in words.

-- 1. The short code --------------------------------------------------------------------------------

create sequence if not exists public.listing_code_seq start 101;
alter table public.shared_listings add column if not exists code_no bigint;
do $$
declare r record;
begin
  if exists (select 1 from public.shared_listings where code_no is null) then
    alter table public.shared_listings disable trigger user;
    for r in select id from public.shared_listings where code_no is null order by created_at, id loop
      update public.shared_listings set code_no = nextval('public.listing_code_seq') where id = r.id;
    end loop;
    alter table public.shared_listings enable trigger user;
  end if;
end $$;
alter table public.shared_listings alter column code_no set default nextval('public.listing_code_seq');
alter table public.shared_listings alter column code_no set not null;
create unique index if not exists shared_listings_code_no on public.shared_listings (code_no);
revoke all on sequence public.listing_code_seq from public, anon, authenticated;
grant usage, select on sequence public.listing_code_seq to authenticated, service_role;

-- A code never changes and is never reused: signboards keep the one they were printed with.
create or replace function public.shared_listings_code() returns trigger
language plpgsql set search_path to 'public' as $$ begin new.code_no := old.code_no; return new; end $$;
drop trigger if exists shared_listings_code on public.shared_listings;
create trigger shared_listings_code before update of code_no on public.shared_listings for each row execute function public.shared_listings_code();

do $$
declare d text := pg_get_viewdef('public.public_listing_catalog'::regclass, true);
begin
  if d !~ 'code_no' then
    d := regexp_replace(d, '(\s)handler\.full_name AS broker_name', '\1handler.full_name AS broker_name,\1''SE-''::text || listing.code_no AS code');
    if d !~ 'code_no' then raise exception 'public_listing_catalog looks different from what this change expects'; end if;
    execute 'create or replace view public.public_listing_catalog with (security_barrier = true, security_invoker = true) as ' || d;
  end if;
end $$;

-- 2. Before something is shared --------------------------------------------------------------------

-- Pre-selling may be advertised only with five details on it (2014 housing board guidelines). What is still missing.
create or replace function public.listing_ad_gaps(l public.shared_listings) returns text[]
language sql stable set search_path to 'public' as $$
  select case when l.status <> 'pre-selling' and coalesce(l.payload ->> 'rfo', '') not in ('pre-selling', 'preselling', 'pre-sell') then '{}'::text[] else array_remove(array[
    case when btrim(coalesce(l.payload ->> 'developer', '')) = '' then 'the name of the developer' end,
    case when btrim(coalesce(l.city, '')) = '' or btrim(coalesce(l.address, '') || coalesce(l.barangay, '')) = '' then 'the exact place' end,
    case when btrim(coalesce(l.payload ->> 'licenseToSell', '')) = '' or coalesce(l.payload ->> 'licenseToSellUntil', '') < to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') then 'a License to Sell that is still good' end,
    case when btrim(coalesce(l.payload ->> 'adApprovalNo', '')) = '' then 'the approval number of the ad' end,
    case when btrim(coalesce(l.payload ->> 'turnoverDate', '')) = '' then 'the completion date' end], null) end $$;

create or replace function public.market_role() returns text
language sql stable security definer set search_path to 'public' as $$
  select role::text from public.profiles where id = auth.uid() and registration_status = 'approved' and role::text in ('super-admin', 'broker', 'agent') $$;

-- Made by the person who asks, by somebody of their team, or the office is asking.
create or replace function public.market_mine(p_who uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.is_super_admin() or (public.market_role() is not null and (p_who = auth.uid() or (public.is_live_broker(auth.uid()) and public.lead_home_broker(p_who) = auth.uid()))) $$;

-- 3. Links that remember who shared them -----------------------------------------------------------

create table if not exists public.share_links (
  code text primary key check (code ~ '^[2-9a-hjkmnp-z]{6}$'),
  kind text not null check (kind in ('listing', 'service', 'tool', 'town', 'agent', 'home')),
  key text not null default '' check (length(key) <= 100),
  channel text not null default '' check (channel ~ '^[a-z-]{0,30}$'),
  piece text not null default '' check (piece ~ '^[a-z-]{0,30}$'),
  post_id text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  by_name text not null default '',
  created_at timestamptz not null default now(),
  visits integer not null default 0,
  last_visit_at timestamptz
);
create unique index if not exists share_links_same on public.share_links (created_by, kind, key, channel, piece, post_id);
create index if not exists share_links_key on public.share_links (kind, key);
alter table public.share_links enable row level security;
revoke all on public.share_links from anon, authenticated;

-- The short address for one piece. Asking again for the same piece gives the same address.
create or replace function public.share_link_make(p_kind text, p_key text, p_channel text default '', p_piece text default '', p_post text default '') returns text
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid(); l public.shared_listings; gaps text[]; c text; abc text := '23456789abcdefghjkmnpqrstuvwxyz'; ch text := coalesce(p_channel, ''); pc text := coalesce(p_piece, ''); po text := left(coalesce(p_post, ''), 80);
begin
  if public.market_role() is null then raise exception 'Only the people of SEA ESTATES make these links.' using errcode = '42501'; end if;
  if p_kind = 'listing' then
    select * into l from public.shared_listings where id = p_key;
    if l.id is null or not l.is_published then raise exception 'Put this listing on the website first. Then it has a page to open.'; end if;
    gaps := public.listing_ad_gaps(l);
    if cardinality(gaps) > 0 then raise exception 'This is pre-selling. Before any ad it needs %.', array_to_string(gaps, ', '); end if;
  end if;
  select code into c from public.share_links where created_by = me and kind = p_kind and key = coalesce(p_key, '') and channel = ch and piece = pc and post_id = po;
  if c is not null then return c; end if;
  if (select count(*) from public.share_links where created_by = me and created_at > now() - interval '1 day') >= 400 then raise exception 'That is many links for one day. Please go on tomorrow.'; end if;
  for i in 1..20 loop
    select string_agg(substr(abc, 1 + (get_byte(b, n) % 31), 1), '') into c from (select uuid_send(gen_random_uuid()) as b) x, unnest(array[0, 1, 2, 3, 4, 5]) n;
    begin
      insert into public.share_links (code, kind, key, channel, piece, post_id, created_by, by_name) values (c, p_kind, coalesce(p_key, ''), ch, pc, po, me, public.person_name(me));
      return c;
    exception when unique_violation then
      select code into c from public.share_links where created_by = me and kind = p_kind and key = coalesce(p_key, '') and channel = ch and piece = pc and post_id = po;
      if c is not null then return c; end if;
    end;
  end loop;
  raise exception 'The link could not be made. Please try again.';
end $function$;

-- For the website: where a short address goes, and whose it is.
create or replace function public.share_link_open(p_code text, p_count boolean default true) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare s public.share_links;
begin
  if p_count then update public.share_links set visits = visits + 1, last_visit_at = now() where code = lower(p_code) returning * into s;
  else select * into s from public.share_links where code = lower(p_code); end if;
  if s.code is null then return null; end if;
  return jsonb_build_object('code', s.code, 'kind', s.kind, 'key', s.key, 'channel', s.channel, 'piece', s.piece, 'post', s.post_id, 'by', s.created_by, 'by_name', s.by_name);
end $function$;

-- 4. Counts ----------------------------------------------------------------------------------------

create table if not exists public.page_taps (
  day date not null,
  place text not null,
  kind text not null check (kind in ('open', 'messenger', 'viber', 'whatsapp', 'call', 'viewing', 'form', 'share', 'save')),
  came text not null default 'other',
  link text not null default '',
  n integer not null default 0,
  primary key (day, place, kind, came, link)
);
create index if not exists page_taps_place on public.page_taps (place, day);
create index if not exists page_taps_link on public.page_taps (link, day) where link <> '';
alter table public.page_taps enable row level security;
revoke all on public.page_taps from anon, authenticated;

create or replace function public.page_tap(p_place text, p_kind text, p_came text, p_link text default '') returns void
language sql security definer set search_path to 'public' as $$
  insert into public.page_taps (day, place, kind, came, link, n)
  values ((now() at time zone 'Asia/Manila')::date, left(p_place, 120), p_kind, left(coalesce(nullif(p_came, ''), 'other'), 20), left(coalesce(p_link, ''), 12), 1)
  on conflict (day, place, kind, came, link) do update set n = public.page_taps.n + 1 $$;

-- 5. Whom a visitor of a property reaches ----------------------------------------------------------

-- The broker who handles it, or its own agent when that agent shared the link. A number shows only when the person put it
-- on their own page, or when the office chose to show the numbers of brokers (site setting marketing, brokerPhone).
create or replace function public.listing_contact(p_listing text, p_code text default '') returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with l as (select id, owner_id, public.listing_handler(id) as handler from public.shared_listings where id = p_listing),
  s as (select created_by from public.share_links where code = lower(coalesce(p_code, '')) and kind = 'listing' and key = p_listing),
  who as (select case when s.created_by = l.owner_id and s.created_by <> l.handler and public.lead_home_broker(l.owner_id) = l.handler then l.owner_id else l.handler end as id from l left join s on true)
  select jsonb_strip_nulls(jsonb_build_object('name', public.person_name(p.id), 'role', p.role::text, 'slug', pg.slug,
      'call', nullif(btrim(case when pg.call <> '' then pg.call when coalesce((select value ->> 'brokerPhone' from public.site_settings where key = 'marketing'), '') = 'true' then p.phone else '' end), '')))
    from who join public.profiles p on p.id = who.id
    left join lateral (select st.slug, coalesce(st.data -> 'contacts' ->> 'call', '') as call from public.agent_sites st where st.agent_id = p.id and public.agent_public_slug(p.id) is not null) pg on true $$;

-- An old post of a property that is sold or taken down: what happened, and what is like it. A property that was never on
-- the website is not found, like one that does not exist.
create or replace function public.listing_gone(p_listing text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare l public.shared_listings; out jsonb; v_price numeric;
begin
  select * into l from public.shared_listings where id = p_listing or 'SE-' || code_no = upper(p_listing);
  if l.id is null or not (l.is_published or l.views > 0 or l.inquiries > 0 or l.status in ('sold', 'rented')) then return null; end if;
  v_price := case when l.offer_type = 'rent' then l.rent else l.price end;
  select coalesce(jsonb_agg(x.id order by x.n), '[]'::jsonb) into out from (
    select c.id, row_number() over (order by (lower(c.city) = lower(l.city)) desc, (c.property_type = l.property_type) desc,
        case when v_price > 0 and c.display_price > 0 then abs(ln(c.display_price::numeric / v_price)) else 9 end, c.published_at desc) as n
      from public.public_listing_catalog c
     where c.id <> l.id and c.offer_type = l.offer_type and c.status not in ('sold', 'rented', 'reserved', 'pending', 'withdrawn')
     order by n limit 4) x;
  return jsonb_strip_nulls(jsonb_build_object('id', l.id, 'state', case when l.status in ('sold', 'rented', 'reserved') then l.status when l.is_published then 'open' else 'off' end,
    'title', case when l.is_published or l.status in ('sold', 'rented') then l.title end, 'code', 'SE-' || l.code_no,
    'city', l.city, 'offer_type', l.offer_type, 'property_type', l.property_type)) || jsonb_build_object('similar', out);
end $function$;

-- 6. Posts: a broker's yes, and the company's Page -------------------------------------------------

alter table public.ad_posts add column if not exists approval text not null default '';
alter table public.ad_posts add column if not exists approval_by uuid;
alter table public.ad_posts add column if not exists approval_at timestamptz;
alter table public.ad_posts add column if not exists approval_note text not null default '';
alter table public.ad_posts add column if not exists link_code text not null default '';
alter table public.ad_posts add column if not exists page_state text not null default '';
alter table public.ad_posts add column if not exists page_at timestamptz;
alter table public.ad_posts add column if not exists page_by uuid;
alter table public.ad_posts add column if not exists page_post_id text not null default '';
alter table public.ad_posts add column if not exists page_error text not null default '';
alter table public.ad_posts drop constraint if exists ad_posts_approval_check;
alter table public.ad_posts add constraint ad_posts_approval_check check (approval in ('', 'asked', 'yes', 'no'));
alter table public.ad_posts drop constraint if exists ad_posts_page_check;
alter table public.ad_posts add constraint ad_posts_page_check check (page_state in ('', 'asked', 'sending', 'scheduled', 'posted', 'failed'));
create index if not exists ad_posts_page_post on public.ad_posts (page_post_id) where page_post_id <> '';

-- Saving a post never says yes to it. Words an agent changed wait for their broker; a ready kit does not.
create or replace function public.ad_posts_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  role text := public.market_role();
  changed boolean := coalesce(new.payload ->> 'changed', '') = 'true';
begin
  new.link_code := case when coalesce(new.payload ->> 'linkCode', '') ~ '^[2-9a-hjkmnp-z]{6}$' then new.payload ->> 'linkCode' else '' end;
  if coalesce(current_setting('market.ok', true), '') = '1' or auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if exists (select 1 from public.ad_posts where id = new.id) then return new; end if; -- a save of one that is there: the update below decides
    new.approval := ''; new.approval_by := null; new.approval_at := null; new.approval_note := '';
    new.page_state := ''; new.page_at := null; new.page_by := null; new.page_post_id := ''; new.page_error := '';
    if role = 'agent' and changed then new.approval := 'asked'; end if;
  else
    new.approval := old.approval; new.approval_by := old.approval_by; new.approval_at := old.approval_at; new.approval_note := old.approval_note;
    new.page_state := old.page_state; new.page_at := old.page_at; new.page_by := old.page_by; new.page_post_id := old.page_post_id; new.page_error := old.page_error;
    if role = 'agent' and new.caption is distinct from old.caption then
      new.approval := case when changed then 'asked' else '' end; new.approval_by := null; new.approval_at := null; new.approval_note := '';
    end if;
  end if;
  if role = 'agent' and new.approval in ('asked', 'no') and new.status = 'posted' then
    if tg_op = 'UPDATE' then new.status := old.status; else new.status := 'draft'; end if;
    new.payload := new.payload || jsonb_build_object('status', new.status);
  end if;
  return new;
end $function$;
drop trigger if exists ad_posts_guard on public.ad_posts;
create trigger ad_posts_guard before insert or update on public.ad_posts for each row execute function public.ad_posts_guard();

create or replace function public.market_tell_boss(p_who uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare b uuid := public.lead_home_broker(p_who); r record;
begin
  if b is not null and b <> p_who then perform public.notify_user(b, 'system', p_title, p_body, 'ads'); return; end if;
  for r in select id from public.profiles where role::text = 'super-admin' and registration_status = 'approved' and id <> p_who loop
    perform public.notify_user(r.id, 'system', p_title, p_body, 'ads');
  end loop;
end $function$;

create or replace function public.ad_posts_told() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.approval = 'asked' and (tg_op = 'INSERT' or old.approval is distinct from 'asked') then
    perform public.market_tell_boss(new.created_by, public.person_name(new.created_by) || ' changed the words of a post', 'Read them and say yes, or tell them what to change.');
  end if;
  return new;
end $function$;
drop trigger if exists ad_posts_told on public.ad_posts;
create trigger ad_posts_told after insert or update on public.ad_posts for each row execute function public.ad_posts_told();

create or replace function public.post_answer(p_id text, p_yes boolean, p_note text default '') returns void
language plpgsql security definer set search_path to 'public' as $function$
declare a public.ad_posts;
begin
  select * into a from public.ad_posts where id = p_id for update;
  if a.id is null or not (public.is_super_admin() or (public.is_live_broker(auth.uid()) and a.created_by <> auth.uid() and public.lead_home_broker(a.created_by) = auth.uid())) then
    raise exception 'Only their broker or the office answers this.' using errcode = '42501';
  end if;
  perform set_config('market.ok', '1', true);
  if not p_yes and a.approval <> 'asked' and a.page_state = 'asked' then -- the words are fine, only not for our Page now
    update public.ad_posts set page_state = '' where id = p_id;
    perform set_config('market.ok', '', true);
    perform public.notify_user(a.created_by, 'system', 'Not on our Page for now', coalesce(nullif(a.payload ->> 'listingTitle', ''), 'Your post') || case when btrim(coalesce(p_note, '')) <> '' then '. ' || left(btrim(p_note), 300) else '. You can still post it yourself.' end, 'ads');
    return;
  end if;
  update public.ad_posts set approval = case when p_yes then 'yes' else 'no' end, approval_by = auth.uid(), approval_at = now(), approval_note = left(btrim(coalesce(p_note, '')), 300),
         page_state = case when not p_yes and page_state = 'asked' then '' else page_state end where id = p_id;
  perform set_config('market.ok', '', true);
  perform public.notify_user(a.created_by, 'system', case when p_yes then 'You can post it now' else 'Please change the words of a post' end,
    coalesce(nullif(a.payload ->> 'listingTitle', ''), 'Your post') || case when btrim(coalesce(p_note, '')) <> '' then '. ' || left(btrim(p_note), 300) else '.' end, 'ads');
end $function$;

-- "Put it on our Page": asked by anyone who may post, done by the office, or by a broker when the office allows brokers.
create or replace function public.post_page_ask(p_id text, p_at timestamptz default null) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare a public.ad_posts; r record;
begin
  select * into a from public.ad_posts where id = p_id for update;
  if a.id is null or not public.market_mine(a.created_by) then raise exception 'You can ask this only for your own posts.' using errcode = '42501'; end if;
  if a.page_state in ('sending', 'scheduled', 'posted') then raise exception 'It is on the Page already, or on its way.'; end if;
  perform set_config('market.ok', '1', true);
  update public.ad_posts set page_state = 'asked', page_at = p_at, page_by = auth.uid(), page_error = '' where id = p_id;
  perform set_config('market.ok', '', true);
  for r in select id from public.profiles where role::text = 'super-admin' and registration_status = 'approved' and id <> auth.uid() loop
    perform public.notify_user(r.id, 'system', public.person_name(auth.uid()) || ' has a post for our Page', coalesce(nullif(a.payload ->> 'listingTitle', ''), 'Look at it') || '. Read it, then put it on Facebook.', 'ads');
  end loop;
end $function$;

create or replace function public.fb_settings() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('on', false, 'answers', true, 'comments', true, 'brokersPost', false, 'answerMinutes', 30)
    || coalesce((select value from public.site_settings where key = 'facebookPage' and jsonb_typeof(value) = 'object'), '{}'::jsonb) $$;

-- For the function fb-page: may this person put this post on the Page? Takes it, so two taps never post twice.
create or replace function public.post_page_take(p_user uuid, p_id text, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare a public.ad_posts; l public.shared_listings; who text; gaps text[];
begin
  select role::text into who from public.profiles where id = p_user and registration_status = 'approved';
  select * into a from public.ad_posts where id = p_id for update;
  if a.id is null then return jsonb_build_object('error', 'This post is not in the list any more.'); end if;
  if not (coalesce(who, '') = 'super-admin' or (coalesce(who, '') = 'broker' and coalesce(public.fb_settings() ->> 'brokersPost', '') = 'true' and public.lead_home_broker(a.created_by) = p_user)) then
    return jsonb_build_object('error', 'Our office puts posts on the Page. Ask them with "Ask our office".');
  end if;
  if a.approval in ('asked', 'no') then return jsonb_build_object('error', 'Say yes to the words first.'); end if;
  if a.page_state in ('sending', 'scheduled', 'posted') and not (a.page_state = 'sending' and a.updated_at < now() - interval '10 minutes') then return jsonb_build_object('error', 'It is on the Page already, or on its way.'); end if;
  if coalesce(a.listing_id, '') <> '' then
    select * into l from public.shared_listings where id = a.listing_id;
    if l.id is null or not l.is_published then return jsonb_build_object('error', 'This listing is not on the website any more.'); end if;
    gaps := public.listing_ad_gaps(l);
    if cardinality(gaps) > 0 then return jsonb_build_object('error', 'This is pre-selling. Before any ad it needs ' || array_to_string(gaps, ', ') || '.'); end if;
  end if;
  perform set_config('market.ok', '1', true);
  update public.ad_posts set page_state = 'sending', page_by = p_user, page_at = p_at, page_error = '' where id = p_id;
  perform set_config('market.ok', '', true);
  return jsonb_build_object('id', a.id, 'words', a.caption, 'comment', coalesce(a.payload ->> 'comment', ''), 'listing', a.listing_id);
end $function$;

create or replace function public.post_page_done(p_id text, p_state text, p_page_post text default '', p_error text default '') returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  perform set_config('market.ok', '1', true);
  update public.ad_posts set page_state = p_state, page_post_id = left(coalesce(p_page_post, ''), 120), page_error = left(coalesce(p_error, ''), 300),
         status = case when p_state in ('posted', 'scheduled') then 'posted' else status end,
         payload = case when p_state in ('posted', 'scheduled') then payload || jsonb_build_object('status', 'posted', 'channel', 'page', 'postedAt', to_char(coalesce(page_at, now()) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) else payload end
   where id = p_id;
  perform set_config('market.ok', '', true);
end $function$;

-- A post that was to go out by itself is there now: Facebook tells us, and its first comment (the link) can follow. Once.
create or replace function public.post_page_live(p_post text, p_photo text default '') returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare a public.ad_posts;
begin
  select * into a from public.ad_posts where page_state = 'scheduled' and page_post_id <> '' and (page_post_id in (p_post, nullif(p_photo, '')) or p_post like '%\_' || page_post_id) limit 1 for update;
  if a.id is null then return null; end if;
  perform set_config('market.ok', '1', true);
  update public.ad_posts set page_state = 'posted', page_post_id = left(p_post, 120) where id = a.id;
  perform set_config('market.ok', '', true);
  return jsonb_build_object('id', a.id, 'comment', coalesce(a.payload ->> 'comment', ''));
end $function$;

-- 7. Customers from a chat -------------------------------------------------------------------------

-- The rule of 0033 learns two things: a chat waits for a shorter time, and a customer an agent added from a chat about a
-- listing of another team goes to that listing's broker, like any other question about it.
do $$
declare f text := pg_get_functiondef('public.crm_leads_route()'::regprocedure);
begin
  if f !~ 'market.from_chat' then
    f := replace(f, '  if me.id is not null then' || chr(10) || '    new.from_site := false;', '  if me.id is not null and coalesce(current_setting(''market.from_chat'', true), '''') <> ''1'' then' || chr(10) || '    new.from_site := false;');
    f := replace(f, '    if new.created_at < now() then new.sent_at := new.created_at; end if;',
      '    if coalesce(new.payload ->> ''channel'', '''') = ''messenger'' and new.due_at is not null then new.due_at := public.office_due(now(), public.fb_answer_hours()); end if;' || chr(10) || '    if new.created_at < now() then new.sent_at := new.created_at; end if;');
    if f !~ 'market.from_chat' or f !~ 'fb_answer_hours' then raise exception 'crm_leads_route looks different from what this change expects'; end if;
    execute f;
  end if;
end $$;
create or replace function public.fb_answer_hours() returns numeric
language sql stable security definer set search_path to 'public' as $$
  select least(greatest(case when v ~ '^\d{1,4}$' then v::numeric else 30 end, 5), 1440) / 60 from (select public.fb_settings() ->> 'answerMinutes' as v) x $$;

-- "Add from chat": the listing is picked, the name and number come from the pasted words.
create or replace function public.lead_from_chat(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid(); role text := public.market_role(); l record; handler uuid; mine uuid; away boolean; id text := 'lead-' || gen_random_uuid();
  nm text := left(btrim(coalesce(p ->> 'name', '')), 160); ph text := left(btrim(coalesce(p ->> 'phone', '')), 50); wh text := left(btrim(coalesce(p ->> 'where', '')), 30);
  words text := left(btrim(coalesce(p ->> 'words', '')), 4000); at text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); out public.crm_leads; place text;
begin
  if role is null then raise exception 'Sign in as staff to add a customer.' using errcode = '42501'; end if;
  if nm = '' and ph = '' then raise exception 'Write a name or a mobile number.'; end if;
  if ph <> '' and length(regexp_replace(ph, '\D', '', 'g')) < 7 then raise exception 'That number looks too short.'; end if;
  place := case wh when 'marketplace' then 'Facebook Marketplace' when 'facebook-group' then 'a Facebook group' when 'messenger' then 'Messenger' when 'viber' then 'Viber' when 'whatsapp' then 'WhatsApp' when 'tiktok' then 'TikTok' else 'a chat' end;
  select s.id, s.title, s.offer_type into l from public.shared_listings s where s.id = nullif(p ->> 'listingId', '') and (s.is_published or public.listing_may_edit(me, s.owner_id, s.broker_id));
  handler := public.listing_handler(l.id); mine := case when role = 'super-admin' then null else public.lead_home_broker(me) end;
  away := handler is not null and handler is distinct from mine;
  perform set_config('market.from_chat', case when away then '1' else '' end, true);
  insert into public.crm_leads (id, ref, name, assigned_to_id, assigned_to, created_by, payload)
  values (id, 'CH-' || upper(right(id, 8)), coalesce(nullif(nm, ''), ph), case when away or role = 'super-admin' then null else me end, case when away or role = 'super-admin' then '' else public.person_name(me) end, me,
    jsonb_strip_nulls(jsonb_build_object('id', id, 'ref', 'CH-' || upper(right(id, 8)), 'name', coalesce(nullif(nm, ''), ph), 'phone', ph, 'email', '', 'status', 'new',
      'type', case when l.offer_type = 'rent' then 'renter' else 'buyer' end, 'source', case when wh in ('viber', 'whatsapp', 'tiktok') then 'other' else 'facebook' end, 'channel', 'chat-added', 'addedFrom', wh,
      'listingId', l.id, 'listingTitle', l.title, 'propertyInterest', l.title, 'notes', words, 'createdBy', me, 'createdAt', at, 'updatedAt', at,
      'cameFrom', jsonb_strip_nulls(jsonb_build_object('from', wh, 'by', me, 'byName', public.person_name(me), 'chat', true)),
      'activity', jsonb_build_array(jsonb_build_object('date', at, 'text', 'Added by ' || public.person_name(me) || ' from ' || place || '.')))))
  returning * into out;
  perform set_config('market.from_chat', '', true);
  -- They answered this person already, so no clock runs when the customer stays with them.
  return jsonb_build_object('id', out.id, 'with', out.assigned_to, 'away', away, 'mine', out.assigned_to_id = me);
end $function$;

-- 8. The company's Facebook Page -------------------------------------------------------------------

create table if not exists public.fb_chats (
  id bigint generated always as identity primary key,
  page_id text not null,
  psid text not null,
  name text not null default '',
  lead_id text references public.crm_leads(id) on delete cascade,
  listing_id text not null default '',
  auto boolean not null default true,
  first_in_at timestamptz,
  last_in_at timestamptz,
  last_auto_at timestamptz,
  last_person_at timestamptz,
  person_at timestamptz,
  told_at timestamptz,
  created_at timestamptz not null default now(),
  unique (page_id, psid)
);
create index if not exists fb_chats_lead on public.fb_chats (lead_id);
create table if not exists public.fb_messages (
  id text primary key,
  chat_id bigint not null references public.fb_chats(id) on delete cascade,
  at timestamptz not null default now(),
  way text not null check (way in ('in', 'auto', 'person')),
  kind text not null default 'text' check (kind in ('text', 'comment', 'file', 'button')),
  by_id uuid,
  body text not null default ''
);
create index if not exists fb_messages_chat on public.fb_messages (chat_id, at);
create table if not exists public.fb_comments (
  id text primary key,
  post_id text not null default '',
  psid text not null default '',
  name text not null default '',
  body text not null default '',
  at timestamptz not null default now(),
  listing_id text not null default '',
  chat_id bigint references public.fb_chats(id) on delete cascade,
  answered_at timestamptz,
  error text not null default ''
);
create index if not exists fb_comments_post on public.fb_comments (post_id, psid);
create index if not exists fb_comments_chat on public.fb_comments (chat_id);
alter table public.fb_chats enable row level security;
alter table public.fb_messages enable row level security;
alter table public.fb_comments enable row level security;
revoke all on public.fb_chats, public.fb_messages, public.fb_comments from anon, authenticated;

-- One message somebody sent us. Meta may deliver it twice; it is saved once. The first one makes the customer.
create or replace function public.fb_in(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  c public.fb_chats; ld public.crm_leads; l record; office uuid; n integer; made boolean := false; lid text; asked text; handler uuid; was boolean; sl jsonb;
  t timestamptz := least(coalesce(to_timestamp((p ->> 'at')::numeric / 1000), now()), now()); iso text; ph text := left(btrim(coalesce(p ->> 'phone', '')), 50); body text := left(coalesce(p ->> 'body', ''), 4000);
begin
  iso := to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  insert into public.fb_chats (page_id, psid, name, first_in_at) values (p ->> 'page', p ->> 'psid', left(coalesce(p ->> 'name', ''), 120), t) on conflict (page_id, psid) do nothing;
  select * into c from public.fb_chats where page_id = p ->> 'page' and psid = p ->> 'psid' for update;
  insert into public.fb_messages (id, chat_id, at, way, kind, body) values (p ->> 'mid', c.id, t, 'in', coalesce(nullif(p ->> 'kind', ''), 'text'), body) on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('again', true, 'chat', c.id); end if;
  -- The property: what this message names, else what the chat was about.
  select s.id, s.title, s.offer_type, s.status into l from public.shared_listings s where s.id = coalesce(nullif(p ->> 'listing', ''), nullif(c.listing_id, ''));
  asked := coalesce(l.id, ''); was := c.auto;
  update public.fb_chats set last_in_at = greatest(coalesce(last_in_at, t), t), first_in_at = coalesce(first_in_at, t), listing_id = asked, name = coalesce(nullif(name, ''), left(coalesce(p ->> 'name', ''), 120)),
         auto = case when coalesce(p ->> 'person', '') = 'true' then false else auto end where id = c.id returning * into c;
  if c.lead_id is not null then select * into ld from public.crm_leads where id = c.lead_id for update; end if;
  if ld.id is null then
    select id into office from public.profiles where role::text = 'super-admin' order by created_at limit 1;
    lid := 'lead-' || gen_random_uuid(); made := true;
    -- The link or the post that brought them, so its results count this customer.
    if coalesce(p ->> 'link', '') <> '' then sl := public.share_link_open(p ->> 'link', false); end if;
    insert into public.crm_leads (id, ref, name, created_by, payload)
    values (lid, 'FBM-' || upper(right(lid, 8)), coalesce(nullif(c.name, ''), 'Facebook chat'), office, jsonb_strip_nulls(jsonb_build_object(
      'id', lid, 'ref', 'FBM-' || upper(right(lid, 8)), 'name', coalesce(nullif(c.name, ''), 'Facebook chat'), 'phone', ph, 'email', '', 'type', case when l.offer_type = 'rent' then 'renter' else 'buyer' end,
      'source', 'facebook', 'status', 'new', 'channel', 'messenger', 'listingId', l.id, 'listingTitle', l.title, 'propertyInterest', l.title, 'notes', body,
      'adId', coalesce(nullif(sl ->> 'post', ''), nullif(p ->> 'ad', '')),
      'cameFrom', jsonb_strip_nulls(jsonb_build_object('from', coalesce(nullif(sl ->> 'channel', ''), case when p ->> 'kind' = 'comment' or coalesce(p ->> 'ad', '') <> '' then 'page' else 'messenger' end),
        'link', sl ->> 'code', 'piece', nullif(sl ->> 'piece', ''), 'by', sl ->> 'by', 'byName', nullif(sl ->> 'by_name', ''), 'comment', case when p ->> 'kind' = 'comment' then true end)), 'createdBy', office, 'createdAt', iso, 'updatedAt', iso,
      'activity', jsonb_build_array(jsonb_build_object('date', iso, 'text', case when p ->> 'kind' = 'comment' then 'Commented on a post of our Facebook Page.' else 'Wrote to our Facebook Page.' end)))))
    returning * into ld;
    update public.fb_chats set lead_id = lid, told_at = now() where id = c.id returning * into c;
  else
    if l.id is not null and coalesce(ld.payload ->> 'listingId', '') = '' then
      update public.crm_leads set payload = public.flow_line(payload || jsonb_build_object('listingId', l.id, 'listingTitle', l.title, 'propertyInterest', l.title), 'Asked in the chat about ' || l.title) where id = ld.id returning * into ld;
      handler := public.listing_handler(l.id);
      if handler is not null and ld.flow = 'office' then perform public.lead_move(ld.id, handler, null, 'sent', 'They handle the listing', false, 'Sent to ' || public.person_name(handler)); end if;
    end if;
    if ph <> '' and coalesce(ld.payload ->> 'phone', '') = '' then
      update public.crm_leads set payload = public.flow_line(payload || jsonb_build_object('phone', ph), 'Gave a mobile number in the chat') where id = ld.id;
    end if;
    -- A new message rings the phone of whoever has them, but not for every line: once until somebody answers.
    if ld.assigned_to_id is not null and c.told_at is null then
      perform public.notify_user(ld.assigned_to_id, 'lead', coalesce(nullif(ld.name, ''), 'Somebody') || ' wrote again', left(body, 200), 'leads');
      update public.fb_chats set told_at = now() where id = c.id;
    end if;
  end if;
  return jsonb_build_object('chat', c.id, 'lead', c.lead_id, 'made', made, 'auto', c.auto, 'was', was, 'listing', asked, 'phone', coalesce(nullif(ph, ''), ld.payload ->> 'phone', ''),
    'lastAuto', extract(epoch from now() - c.last_auto_at)::int, 'assigned', (select assigned_to_id from public.crm_leads where id = c.lead_id));
end $function$;

-- One message we sent: by the machine, or by a person here or in Facebook's own inbox. A person's answer stops the
-- automatic ones, and is the first step that ends the clock.
create or replace function public.fb_out(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare c public.fb_chats; n integer; who uuid := nullif(p ->> 'by', '')::uuid; person boolean := p ->> 'way' = 'person'; t timestamptz := least(coalesce(to_timestamp((p ->> 'at')::numeric / 1000), now()), now());
begin
  select * into c from public.fb_chats where page_id = p ->> 'page' and psid = p ->> 'psid' for update;
  if c.id is null then return jsonb_build_object('chat', null); end if;
  -- Facebook's own instant reply comes back as a copy seconds after the question. That is a machine, not a person.
  if person and p ->> 'copy' = 'true' and c.last_in_at is not null and t between c.last_in_at and c.last_in_at + interval '8 seconds' then person := false; end if;
  insert into public.fb_messages (id, chat_id, at, way, by_id, body) values (p ->> 'mid', c.id, t, case when person then 'person' else 'auto' end, who, left(coalesce(p ->> 'body', ''), 4000)) on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('chat', c.id, 'again', true); end if;
  update public.fb_chats set last_auto_at = case when person then last_auto_at else t end, last_person_at = case when person then t else last_person_at end,
         person_at = case when person then coalesce(person_at, t) else person_at end, auto = case when person then false else auto end, told_at = case when person then null else told_at end where id = c.id;
  if person then
    update public.crm_leads set payload = public.flow_line(payload || jsonb_build_object('status', 'contacted'), coalesce('Answered in Messenger by ' || public.person_name(who), 'Answered in Facebook''s inbox'))
     where id = c.lead_id and coalesce(nullif(payload ->> 'status', ''), 'new') = 'new';
  end if;
  return jsonb_build_object('chat', c.id);
end $function$;

-- They came back to the chat through the link of a property without writing: the next question is about that one.
create or replace function public.fb_about(p_page text, p_psid text, p_listing text) returns void
language sql security definer set search_path to 'public' as $$
  update public.fb_chats set listing_id = p_listing where page_id = p_page and psid = p_psid and exists (select 1 from public.shared_listings where id = p_listing) $$;

-- A comment under a post of the Page. The first question of a person under one post gets the one private message
-- Facebook allows; the rest are only written down.
create or replace function public.fb_comment(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare n integer; lst text; first_one boolean; ad text;
begin
  select coalesce(nullif(a.listing_id, ''), ''), a.id into lst, ad from public.ad_posts a where a.page_post_id <> '' and (a.page_post_id = p ->> 'post' or p ->> 'post' like '%\_' || a.page_post_id) limit 1;
  lst := coalesce(nullif(p ->> 'listing', ''), lst, '');
  first_one := not exists (select 1 from public.fb_comments where post_id = p ->> 'post' and psid = p ->> 'psid' and answered_at is not null);
  insert into public.fb_comments (id, post_id, psid, name, body, at, listing_id)
  values (p ->> 'id', left(coalesce(p ->> 'post', ''), 120), left(coalesce(p ->> 'psid', ''), 60), left(coalesce(p ->> 'name', ''), 120), left(coalesce(p ->> 'body', ''), 2000), least(coalesce(to_timestamp((p ->> 'at')::numeric), now()), now()), lst)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('new', n = 1, 'answer', n = 1 and first_one, 'listing', lst, 'ad', ad);
end $function$;
create or replace function public.fb_comment_done(p_id text, p_chat bigint, p_error text default '') returns void
language sql security definer set search_path to 'public' as $$
  update public.fb_comments set chat_id = p_chat, error = left(coalesce(p_error, ''), 300), answered_at = case when coalesce(p_error, '') = '' then now() end where id = p_id $$;

-- For the staff function: may this person write to this customer, and does Facebook still allow it?
create or replace function public.chat_rights(p_user uuid, p_lead text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('page', c.page_id, 'psid', c.psid, 'chat', c.id, 'hours', extract(epoch from now() - c.last_in_at) / 3600)
    from public.fb_chats c join public.crm_leads l on l.id = c.lead_id join public.profiles u on u.id = p_user and u.registration_status = 'approved'
   where c.lead_id = p_lead and (u.role::text = 'super-admin' or l.assigned_to_id = u.id or (u.role::text = 'broker' and l.broker_id = u.id)) limit 1 $$;

-- The chat of one customer, for whoever may open that customer.
create or replace function public.chat_of_lead(p_lead text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare c public.fb_chats;
begin
  if public.chat_rights(auth.uid(), p_lead) is null then return null; end if;
  select * into c from public.fb_chats where lead_id = p_lead limit 1;
  return jsonb_build_object('name', c.name, 'listing', c.listing_id, 'auto', c.auto, 'last_in_at', c.last_in_at, 'last_person_at', c.last_person_at,
    'waits', c.last_in_at > coalesce(c.last_person_at, '-infinity'), 'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'way', m.way, 'kind', m.kind, 'body', m.body, 'by', case when m.by_id is not null then public.person_name(m.by_id) end) order by m.at)
      from (select * from public.fb_messages where chat_id = c.id order by at desc limit 200) m), '[]'::jsonb));
end $function$;

-- Chats that wait for an answer of a person, for Today.
create or replace function public.chats_waiting() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('lead', l.id, 'name', coalesce(nullif(l.name, ''), c.name), 'about', coalesce(l.payload ->> 'listingTitle', ''), 'since', c.last_in_at,
      'due', public.office_due(c.last_in_at, public.fb_answer_hours()), 'late', public.office_due(c.last_in_at, public.fb_answer_hours()) < now(), 'closes', c.last_in_at + interval '7 days') order by c.last_in_at), '[]'::jsonb)
    from public.fb_chats c join public.crm_leads l on l.id = c.lead_id
   where c.last_in_at > coalesce(c.last_person_at, '-infinity') and c.last_in_at > now() - interval '7 days'
     and coalesce(l.payload ->> 'status', 'new') not in ('lost', 'closed')
     and public.market_role() is not null and (l.assigned_to_id = auth.uid() or public.lead_of_my_team(l.broker_id) or (public.is_super_admin() and l.assigned_to_id is null)) $$;

-- 9. What it brought -------------------------------------------------------------------------------

create index if not exists crm_leads_came_link on public.crm_leads ((payload -> 'cameFrom' ->> 'link')) where payload -> 'cameFrom' ->> 'link' is not null;

create or replace function public.lead_viewings(p jsonb) returns integer
language sql immutable set search_path to 'public' as $$
  select count(*)::int from jsonb_array_elements(case when jsonb_typeof(p -> 'calendarEvents') = 'array' then p -> 'calendarEvents' else '[]'::jsonb end) e where coalesce(e ->> 'type', 'showing') = 'showing' and coalesce(e ->> 'status', '') <> 'cancelled' $$;

-- Everything the Market page counts, for the person who asks: the office sees all, a broker their team and the listings
-- they handle, an agent their own.
create or replace function public.market_board(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid(); office boolean := public.is_super_admin(); d integer := least(greatest(coalesce(p_days, 30), 7), 365);
  today date := (now() at time zone 'Asia/Manila')::date; places jsonb; links jsonb; week jsonb; w date := today - 6;
begin
  if public.market_role() is null then raise exception 'Only the people of SEA ESTATES see this.' using errcode = '42501'; end if;
  with seen as (
    select t.* from public.page_taps t where t.day > today - d and (office or (t.place like 'listing:%' and public.listing_mine(substr(t.place, 9)))
      or (t.place like 'agent:%' and exists (select 1 from public.agent_sites s where s.slug = substr(t.place, 7) and public.market_mine(s.agent_id))))
  ), by_place as (
    select place, jsonb_object_agg(kind, n) as k, sum(fb) as fb from (select place, kind, sum(n) as n, sum(n) filter (where came = 'facebook' and kind = 'open') as fb from seen group by 1, 2) x group by 1
  ) select coalesce(jsonb_agg(k || jsonb_build_object('place', place, 'fb', coalesce(fb, 0))), '[]'::jsonb) into places from by_place;
  select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'kind', s.kind, 'key', s.key, 'channel', s.channel, 'piece', s.piece, 'post', s.post_id, 'by', s.by_name, 'mine', s.created_by = me, 'at', s.created_at, 'visits', s.visits,
      'contacts', coalesce((select sum(t.n) from public.page_taps t where t.link = s.code and t.kind in ('messenger', 'viber', 'whatsapp', 'call', 'viewing', 'form')), 0),
      'leads', x.leads, 'viewings', x.viewings, 'sold', x.sold) order by s.created_at desc), '[]'::jsonb) into links
    from (select * from public.share_links s where public.market_mine(s.created_by) and (s.visits > 0 or s.created_at > now() - make_interval(days => d)) order by s.created_at desc limit 500) s
    left join lateral (select count(*) as leads, count(*) filter (where public.lead_viewings(c.payload) > 0) as viewings, count(*) filter (where c.payload ->> 'status' = 'closed') as sold
      from public.crm_leads c where c.payload -> 'cameFrom' ->> 'link' = s.code) x on true;
  -- The six numbers of the week.
  select jsonb_build_object(
    'fbOpens', coalesce((select sum(n) from public.page_taps t where t.day >= w and t.kind = 'open' and t.came = 'facebook' and t.place like 'listing:%' and (office or public.listing_mine(substr(t.place, 9)))), 0),
    'fbContacts', coalesce((select sum(n) from public.page_taps t where t.day >= w and t.kind in ('messenger', 'viber', 'whatsapp', 'call') and t.came = 'facebook' and t.place like 'listing:%' and (office or public.listing_mine(substr(t.place, 9)))), 0),
    'chats', (select count(*) from public.fb_chats c join public.crm_leads l on l.id = c.lead_id where c.created_at >= w and (office or l.broker_id = me or l.assigned_to_id = me)),
    'chatsNamed', (select count(*) from public.fb_chats c join public.crm_leads l on l.id = c.lead_id where c.created_at >= w and c.listing_id <> '' and (office or l.broker_id = me or l.assigned_to_id = me)),
    'answerMinutes', (select round(percentile_cont(0.5) within group (order by public.office_minutes(c.first_in_at, c.person_at))::numeric) from public.fb_chats c join public.crm_leads l on l.id = c.lead_id where c.person_at >= w and (office or l.broker_id = me or l.assigned_to_id = me)),
    'numbers', (select count(*) from public.crm_leads l where l.created_at >= w and coalesce(l.payload ->> 'phone', '') <> '' and (l.from_site or l.payload ->> 'channel' = 'chat-added') and (office or l.broker_id = me or l.assigned_to_id = me)),
    'viewings', (select count(*) from public.crm_leads l, jsonb_array_elements(case when jsonb_typeof(l.payload -> 'calendarEvents') = 'array' then l.payload -> 'calendarEvents' else '[]'::jsonb end) e
       where coalesce(e ->> 'type', 'showing') = 'showing' and left(coalesce(e ->> 'createdAt', ''), 10) >= to_char(w, 'YYYY-MM-DD') and (office or l.broker_id = me or l.assigned_to_id = me)),
    'added', (select count(*) from public.crm_leads l where l.created_at >= w and l.payload ->> 'channel' = 'chat-added' and (office or l.broker_id = me or l.assigned_to_id = me or l.payload -> 'cameFrom' ->> 'by' = me::text))) into week;
  return jsonb_build_object('days', d, 'places', places, 'links', links, 'week', week,
    -- Prices that went down in the last 14 days, for the idea "post the lower price".
    'drops', coalesce((select jsonb_object_agg(x.listing_id, jsonb_build_object('from', x.old_price, 'to', x.new_price, 'on', x.changed_at)) from (
      select distinct on (c.listing_id) c.listing_id, c.old_price, c.new_price, c.changed_at from public.listing_price_changes c where c.changed_at > now() - interval '14 days' and (office or public.listing_mine(c.listing_id)) order by c.listing_id, c.changed_at desc) x where x.new_price < x.old_price), '{}'::jsonb),
    'page', public.fb_settings());
end $function$;

-- What we did for one property and what came of it: for the report to its owner. No name of a customer is in it.
create or replace function public.listing_report(p_listing text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare l public.shared_listings; since date := (now() at time zone 'Asia/Manila')::date - 89;
begin
  select * into l from public.shared_listings where id = p_listing;
  if l.id is null or public.market_role() is null or not public.listing_mine(p_listing) then raise exception 'Only the people who look after this listing see its report.' using errcode = '42501'; end if;
  return jsonb_build_object('views', l.views, 'code', 'SE-' || l.code_no, 'gaps', to_jsonb(public.listing_ad_gaps(l)),
    'days', coalesce((select jsonb_agg(jsonb_build_array(day, n) order by day) from (select day, sum(n) as n from public.page_taps where place = 'listing:' || p_listing and kind = 'open' and day >= since group by day) x), '[]'::jsonb),
    'came', coalesce((select jsonb_object_agg(came, n) from (select came, sum(n) as n from public.page_taps where place = 'listing:' || p_listing and kind = 'open' and day >= since group by came) x), '{}'::jsonb),
    'taps', coalesce((select jsonb_object_agg(kind, n) from (select kind, sum(n) as n from public.page_taps where place = 'listing:' || p_listing and kind <> 'open' and day >= since group by kind) x), '{}'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('channel', a.channel, 'at', coalesce(a.payload ->> 'postedAt', to_jsonb(a.created_at) #>> '{}'), 'by', public.person_name(a.created_by)) order by coalesce(a.payload ->> 'postedAt', to_jsonb(a.created_at) #>> '{}') desc)
      from (select * from public.ad_posts where listing_id = p_listing and status = 'posted' limit 60) a), '[]'::jsonb),
    'links', (select count(*) from public.share_links where kind = 'listing' and key = p_listing), 'visits', coalesce((select sum(visits) from public.share_links where kind = 'listing' and key = p_listing), 0),
    'prices', coalesce((select jsonb_agg(jsonb_build_object('from', c.old_price, 'to', c.new_price, 'on', (c.changed_at at time zone 'Asia/Manila')::date) order by c.changed_at) from public.listing_price_changes c where c.listing_id = p_listing), '[]'::jsonb),
    'questions', (select count(*) from public.crm_leads c where c.payload ->> 'listingId' = p_listing),
    'viewings', coalesce((select sum(public.lead_viewings(c.payload)) from public.crm_leads c where c.payload ->> 'listingId' = p_listing), 0));
end $function$;

-- 10. Rights ---------------------------------------------------------------------------------------

do $$
declare f text;
begin
  -- For the services only.
  foreach f in array array['share_link_open(text,boolean)', 'page_tap(text,text,text,text)', 'listing_contact(text,text)', 'listing_gone(text)', 'post_page_take(uuid,text,timestamptz)', 'post_page_done(text,text,text,text)',
    'fb_in(jsonb)', 'fb_out(jsonb)', 'fb_comment(jsonb)', 'fb_comment_done(text,bigint,text)', 'fb_about(text,text,text)', 'post_page_live(text,text)', 'chat_rights(uuid,text)', 'fb_settings()', 'fb_answer_hours()', 'ad_posts_guard()', 'ad_posts_told()', 'market_tell_boss(uuid,text,text)',
    'shared_listings_code()', 'listing_ad_gaps(public.shared_listings)', 'lead_viewings(jsonb)', 'market_mine(uuid)', 'market_role()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- For signed-in people; each function checks who is asking.
  foreach f in array array['share_link_make(text,text,text,text,text)', 'post_answer(text,boolean,text)', 'post_page_ask(text,timestamptz)', 'lead_from_chat(jsonb)', 'chat_of_lead(text)', 'chats_waiting()', 'market_board(integer)', 'listing_report(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
grant all on public.share_links, public.page_taps, public.fb_chats, public.fb_messages, public.fb_comments to service_role;

-- The check the workflow prints: 5 tables, and that every listing has its code.
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('share_links', 'page_taps', 'fb_chats', 'fb_messages', 'fb_comments'))::int as tables_of_5,
  (select count(*) from public.shared_listings where code_no is null)::int as listings_without_code,
  (select max(code_no) from public.shared_listings) as last_code;
