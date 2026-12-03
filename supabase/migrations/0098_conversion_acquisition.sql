-- 0098: conversion rate and acquisition cost (cahier des charges §10, §15.1). Visits are counted only
-- when the owner switches measurement on, and only for visitors who accepted it. Acquisition cost
-- compares the spend typed on a campaign with the first orders its UTM link brought.

alter table public.store_settings
  add column if not exists measure_visits boolean not null default false;
alter table public.marketing_campaigns
  add column if not exists utm_campaign text check (length(utm_campaign) <= 100);

create table if not exists public.site_visits (
  day date not null default (now() at time zone 'Africa/Tunis')::date,
  visitor uuid not null,
  order_id uuid references public.orders(id) on delete set null,
  primary key (day, visitor)
);
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;
grant select, insert, update, delete on public.site_visits to service_role;

-- One row per visitor and per day. A global ceiling bounds invented visitor ids.
create or replace function public.record_site_visit(_visitor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _visitor is null or not (select measure_visits from public.store_settings where id) then return; end if;
  if exists (select 1 from public.site_visits
              where visitor = _visitor and day = (now() at time zone 'Africa/Tunis')::date) then
    return;
  end if;
  if not public.rate_limit_hit('form:visit:all', 5000, 3600) then return; end if;
  insert into public.site_visits(visitor) values (_visitor) on conflict do nothing;
end;
$$;
revoke all on function public.record_site_visit(uuid) from public;
grant execute on function public.record_site_visit(uuid) to anon, authenticated;

-- Visitors and buyers of the last _days days (all kept visits when null).
create or replace function public.conversion_stats(_days integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare r jsonb;
begin
  if not (public.is_admin() or public.has_permission('marketing.manage') or public.has_permission('finances.view')) then
    raise exception 'forbidden';
  end if;
  select jsonb_build_object(
           'visitors', count(distinct v.visitor),
           'buyers', count(distinct v.visitor) filter (
             where o.id is not null and o.status not in ('cancelled', 'refused', 'returned', 'return_in_progress')))
    into r
    from public.site_visits v
    left join public.orders o on o.id = v.order_id
   where _days is null or v.day > (now() at time zone 'Africa/Tunis')::date - _days;
  return r;
end;
$$;
revoke all on function public.conversion_stats(integer) from public, anon;
grant execute on function public.conversion_stats(integer) to authenticated;

-- Per UTM campaign, since the beginning (the typed spend is a running total). A new customer is
-- counted on the first sale ever made to that phone number.
create or replace function public.campaign_acquisition()
returns table (utm_campaign text, spend numeric, orders bigint, new_customers bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_admin() or public.has_permission('marketing.manage') or public.has_permission('finances.view')) then
    raise exception 'forbidden';
  end if;
  return query
  with spent as (
    select lower(btrim(c.utm_campaign)) as utm, sum(c.spend_tnd) as total
      from public.marketing_campaigns c
     where nullif(btrim(c.utm_campaign), '') is not null
     group by 1
  ), sales as (
    select o.id, o.phone,
           row_number() over (partition by o.phone order by o.created_at, o.id) as nth
      from public.orders o
     where o.status not in ('cancelled', 'refused', 'returned', 'return_in_progress')
  )
  select s.utm, s.total, count(x.id), count(x.id) filter (where x.nth = 1)
    from spent s
    left join public.order_attribution a on lower(btrim(a.campaign)) = s.utm
    left join sales x on x.id = a.order_id
   group by s.utm, s.total
   order by s.total desc;
end;
$$;
revoke all on function public.campaign_acquisition() from public, anon;
grant execute on function public.campaign_acquisition() to authenticated;
