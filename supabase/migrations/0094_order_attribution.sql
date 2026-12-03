-- 0094: which campaign brought an order (cahier des charges §10). Written once by the server after
-- the order exists, so checkout and create_order are unchanged.

create table if not exists public.order_attribution (
  order_id uuid primary key references public.orders(id) on delete cascade,
  source text not null check (length(source) between 1 and 100),
  medium text check (length(medium) <= 100),
  campaign text check (length(campaign) <= 100),
  created_at timestamptz not null default now()
);

alter table public.order_attribution enable row level security;
revoke all on public.order_attribution from anon, authenticated;
grant select on public.order_attribution to authenticated;
grant select, insert on public.order_attribution to service_role;
drop policy if exists order_attribution_read on public.order_attribution;
create policy order_attribution_read on public.order_attribution for select to authenticated
  using (public.is_admin() or public.has_permission('marketing.manage') or public.has_permission('finances.view'));
