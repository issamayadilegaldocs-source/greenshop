-- 0133: steps before the order (cahier des charges V2 §13): did a consenting visitor see a product and
-- add one to the cart that day. Nothing is kept unless visit measurement is switched on.
alter table public.site_visits
  add column if not exists viewed_product boolean not null default false,
  add column if not exists added_to_cart boolean not null default false;

create or replace function public.record_visit_step(_visitor uuid, _step text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _step is null or _step not in ('view', 'cart') then return; end if;
  -- Creates the day row when allowed; the page may report a step before its visit.
  perform public.record_site_visit(_visitor);
  update public.site_visits
     set viewed_product = viewed_product or _step = 'view',
         added_to_cart = added_to_cart or _step = 'cart'
   where visitor = _visitor and day = (now() at time zone 'Africa/Tunis')::date
     and (select measure_visits from public.store_settings where id);
end $$;
revoke all on function public.record_visit_step(uuid, text) from public;
grant execute on function public.record_visit_step(uuid, text) to anon, authenticated;

create or replace function public.visit_funnel(_days integer default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not (public.is_admin() or public.has_permission('marketing.manage') or public.has_permission('finances.view')) then
    raise exception 'forbidden';
  end if;
  select jsonb_build_object(
           'visitors', count(distinct v.visitor),
           'viewed', count(distinct v.visitor) filter (where v.viewed_product),
           'added', count(distinct v.visitor) filter (where v.added_to_cart))
    into r from public.site_visits v
   where _days is null or v.day > (now() at time zone 'Africa/Tunis')::date - _days;
  return r;
end $$;
revoke all on function public.visit_funnel(integer) from public, anon;
grant execute on function public.visit_funnel(integer) to authenticated;
