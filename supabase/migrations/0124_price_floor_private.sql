-- 0124: store_settings is readable by anonymous shoppers, so the minimum margin added there by 0123
-- moves to an administrator-only table. The old column is left unused (never set from the app).
create table if not exists public.price_floor_settings (
  id boolean primary key default true check (id),
  margin_pct numeric(6,2) not null default 0 check (margin_pct >= 0 and margin_pct <= 500),
  updated_at timestamptz not null default now()
);
insert into public.price_floor_settings (id) values (true) on conflict (id) do nothing;
alter table public.price_floor_settings enable row level security;
revoke all on public.price_floor_settings from anon, authenticated;
grant select, update on public.price_floor_settings to authenticated;
grant all on public.price_floor_settings to service_role;
drop policy if exists price_floor_settings_admin on public.price_floor_settings;
create policy price_floor_settings_admin on public.price_floor_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

comment on column public.store_settings.price_floor_margin_pct is 'Unused since 0124: see price_floor_settings.';

create or replace function public._variants_below_floor()
returns table (variant_id uuid, sku text, selling_price numeric, floor_price numeric)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, coalesce(v.promo_price, v.price),
         round(c.cost * (1 + s.margin_pct / 100), 3)
  from public.product_variants v
  join public.products p on p.id = v.product_id and p.status = 'published'
  join public.variant_costs c on c.variant_id = v.id and c.cost > 0
  cross join public.price_floor_settings s
  where v.is_active and coalesce(v.promo_price, v.price) < round(c.cost * (1 + s.margin_pct / 100), 3)
$$;
revoke all on function public._variants_below_floor() from public, anon, authenticated;
