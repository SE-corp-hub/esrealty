-- Rentals: tell the tenant and the owner what the office did.
--
-- Before this, a tenant who sent a payment or asked for a repair heard nothing
-- back unless they opened My rent again, and an owner was never told that rent
-- came in. Now:
--   * the tenant gets a notice when the payment they sent is confirmed or not
--     accepted, and when their repair request moves (being fixed, fixed, closed);
--   * the owner gets a notice when rent or a charge of their property is paid.
-- The two notices the office gets from tenants also name the new menu
-- (Properties, Rentals) instead of the old Property Management tabs.
--
-- A notice never stops a save: every send is wrapped so a failure is ignored.
-- Safe to run twice.

create or replace function public.pms_peso(p_amount text) returns text
language plpgsql immutable set search_path = '' as $$
declare v numeric := round(p_amount::numeric, 2);
begin
  return '₱' || to_char(v, case when v = trunc(v) then 'FM999,999,999,990' else 'FM999,999,999,990.00' end);
exception when others then
  return 'your payment';
end $$;
revoke all on function public.pms_peso(text) from public, anon, authenticated;

create or replace function public.pms_payment_notices() returns trigger
language plpgsql security definer set search_path = 'public' as $$
declare
  was text := case when tg_op = 'UPDATE' then coalesce(old.data ->> 'status', '') else '' end;
  now_is text := coalesce(new.data ->> 'status', '');
  v_tenant uuid; v_owner uuid; v_tenant_name text; v_place text; v_what text;
begin
  if now_is = was or new.archived then return new; end if;
  begin
    -- The tenant who sent it hears the answer.
    if was = 'submitted' and now_is in ('paid', 'rejected') then
      select auth_user_id into v_tenant from public.pms_tenants where id = new.tenant_id and book_id = new.book_id;
      if now_is = 'paid' then
        perform public.notify_user(v_tenant, 'info', 'Your payment was confirmed',
          public.pms_peso(new.data ->> 'amount') || ' is now counted as paid' ||
          coalesce('. Receipt ' || nullif(new.data ->> 'receipt_no', ''), '') || '. Open My rent to see it.', 'pms');
      else
        perform public.notify_user(v_tenant, 'info', 'Your payment was not accepted',
          public.pms_peso(new.data ->> 'amount') || ' was not counted' ||
          coalesce(': ' || nullif(btrim(new.data ->> 'reject_reason'), ''), '') || '. Open My rent, or call the office.', 'pms');
      end if;
    end if;
    -- The owner of the property hears that money came in.
    if now_is = 'paid' then
      select o.auth_user_id, coalesce(nullif(p.data ->> 'title', ''), 'your property')
        into v_owner, v_place
        from public.pms_properties p join public.pms_owners o on o.id = p.owner_id and o.book_id = p.book_id
        where p.id = new.property_id and p.book_id = new.book_id and not o.archived;
      if v_owner is not null then
        select nullif(data ->> 'name', '') into v_tenant_name from public.pms_tenants where id = new.tenant_id and book_id = new.book_id;
        v_what := case when coalesce(new.data ->> 'charge_id', '') <> '' then 'A charge was paid' else 'Rent came in' end;
        perform public.notify_user(v_owner, 'info', v_what || ' for ' || v_place,
          public.pms_peso(new.data ->> 'amount') || coalesce(' from ' || v_tenant_name, '') || '. Open My rentals to see it.', 'pms');
      end if;
    end if;
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.pms_payment_notices() from public, anon, authenticated;
drop trigger if exists pms_payments_notices on public.pms_payments;
create trigger pms_payments_notices after insert or update on public.pms_payments
  for each row execute function public.pms_payment_notices();

create or replace function public.pms_repair_notices() returns trigger
language plpgsql security definer set search_path = 'public' as $$
declare
  was text := coalesce(old.data ->> 'status', '');
  now_is text := coalesce(new.data ->> 'status', '');
  v_tenant uuid; v_title text;
begin
  if now_is = was or new.archived or coalesce(new.data ->> 'source', '') <> 'tenant' then return new; end if;
  if now_is not in ('in progress', 'completed', 'closed') then return new; end if;
  begin
    select auth_user_id into v_tenant from public.pms_tenants where id = new.data ->> 'tenant_id' and book_id = new.book_id;
    v_title := coalesce(nullif(new.data ->> 'title', ''), 'Your repair request');
    perform public.notify_user(v_tenant, 'info',
      case now_is when 'in progress' then 'Your repair is being fixed' when 'completed' then 'Your repair is fixed' else 'Your repair request was closed' end,
      v_title || '. Open My rent to see it.', 'pms');
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.pms_repair_notices() from public, anon, authenticated;
drop trigger if exists pms_maintenance_notices on public.pms_maintenance;
create trigger pms_maintenance_notices after update on public.pms_maintenance
  for each row execute function public.pms_repair_notices();

-- The office's own notices: say where the thing is in the menu of today.
do $$
declare f regprocedure; def text;
begin
  foreach f in array array[
    'public.pms_tenant_send_payment(text, numeric, date, text, text, text, text)'::regprocedure,
    'public.pms_tenant_request_repair(text, text, text, text)'::regprocedure]
  loop
    def := pg_get_functiondef(f);
    def := replace(def, 'Confirm it in Property Management > Payments.', 'Check it in Properties, Rentals, Rent.');
    def := replace(def, 'See Property Management > Maintenance.', 'See Properties, Rentals, Repairs.');
    execute def;
  end loop;
end $$;
