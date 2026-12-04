-- 0142: daily product views, counted without any visitor id (cahier des charges V2 §6.2 : vues, tendances).
create table if not exists public.product_views (
  day date not null default (now() at time zone 'Africa/Tunis')::date,
  product_id uuid not null references public.products(id) on delete cascade,
  views integer not null default 0 check (views >= 0),
  primary key (day, product_id)
);
alter table public.product_views enable row level security;
revoke all on public.product_views from anon, authenticated;
grant select on public.product_views to authenticated;
grant all on public.product_views to service_role;
create policy "Staff read product views" on public.product_views for select to authenticated using (public.is_staff());

create or replace function public.record_product_view(_product_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.products where id = _product_id and status = 'published') then return; end if;
  if not public.rate_limit_hit('form:product-view:all', 20000, 3600) then return; end if;
  insert into public.product_views(product_id, views) values (_product_id, 1)
  on conflict (day, product_id) do update set views = public.product_views.views + 1;
end $$;
revoke all on function public.record_product_view(uuid) from public;
grant execute on function public.record_product_view(uuid) to anon, authenticated;

-- Views of the last _days days against the _days before, most viewed first.
create or replace function public.top_viewed_products(_days integer default 7)
returns table (product_id uuid, name text, sku text, views bigint, prior_views bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.has_permission('marketing.manage') or public.has_permission('products.manage')) then
    raise exception 'forbidden';
  end if;
  return query
  with today as (select (now() at time zone 'Africa/Tunis')::date d)
  select p.id, p.name_fr, p.sku,
         coalesce(sum(v.views) filter (where v.day > t.d - _days), 0)::bigint,
         coalesce(sum(v.views) filter (where v.day <= t.d - _days and v.day > t.d - 2 * _days), 0)::bigint
    from public.products p cross join today t
    left join public.product_views v on v.product_id = p.id
   where p.status = 'published'
   group by p.id, p.name_fr, p.sku
  having coalesce(sum(v.views) filter (where v.day > t.d - 2 * _days), 0) > 0
   order by 4 desc, 1
   limit 20;
end $$;
revoke all on function public.top_viewed_products(integer) from public, anon;
grant execute on function public.top_viewed_products(integer) to authenticated;
