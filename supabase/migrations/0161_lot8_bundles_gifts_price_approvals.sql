-- =====================================================================
-- 0161: Lot 8 — F-33 (Bundles storefront/margin), F-32 (Free gifts with
--       stock decrement & conflict/margin preview), F-31 (Price floor
--       approval queue)
-- =====================================================================

-- 1) F-33: Bundle storefront ordering (decrements every component's stock)
--    & admin bundle margin calculation
create or replace function public.get_bundle_margin(_bundle_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_b public.product_bundles%rowtype;
  v_cost numeric(12,3) := 0;
  v_public numeric(12,3) := 0;
  v_margin numeric(12,3);
  v_margin_pct numeric(6,2);
begin
  if not (public.is_admin() or public.has_staff_permission('finances.view') or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_b from public.product_bundles where id = _bundle_id;
  if not found then raise exception 'bundle_not_found'; end if;

  select
    coalesce(sum(coalesce(pp.purchase_price, 0)), 0),
    coalesce(sum(coalesce(p.promo_price, p.price)), 0)
    into v_cost, v_public
    from unnest(v_b.product_ids) as pid
    join public.products p on p.id = pid
    left join public.product_private pp on pp.product_id = p.id;

  v_margin := round(v_b.bundle_price_tnd - v_cost, 3);
  v_margin_pct := case when v_b.bundle_price_tnd > 0 then round((v_margin / v_b.bundle_price_tnd) * 100, 2) else 0 end;

  return jsonb_build_object(
    'bundle_id', v_b.id,
    'bundle_price_tnd', v_b.bundle_price_tnd,
    'public_sum_tnd', round(v_public, 3),
    'cost_sum_tnd', round(v_cost, 3),
    'margin_tnd', v_margin,
    'margin_pct', v_margin_pct
  );
end;
$$;
revoke all on function public.get_bundle_margin(uuid) from public;
grant execute on function public.get_bundle_margin(uuid) to authenticated;

create or replace function public.order_product_bundle(
  _bundle_id uuid,
  _customer_name text,
  _phone text,
  _city text,
  _address text,
  _instructions text default null,
  _email text default null,
  _payment_method text default 'cod'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.product_bundles%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_res jsonb;
  v_order_id uuid;
  v_o record;
  v_bundle_disc numeric(12,3);
begin
  select * into v_b from public.product_bundles where id = _bundle_id and is_active = true;
  if not found then raise exception 'bundle_not_found'; end if;
  if coalesce(array_length(v_b.product_ids, 1), 0) = 0 then
    raise exception 'bundle_empty';
  end if;

  -- Resolve the default active variant for each product in the bundle
  select jsonb_agg(jsonb_build_object('variant_id', v.id, 'quantity', 1))
    into v_items
    from unnest(v_b.product_ids) as pid
    join lateral (
      select pv.id
        from public.product_variants pv
        join public.inventory inv on inv.variant_id = pv.id
       where pv.product_id = pid and pv.is_active = true
       order by inv.available desc, pv.created_at asc
       limit 1
    ) v on true;

  if v_items is null or jsonb_array_length(v_items) < array_length(v_b.product_ids, 1) then
    raise exception 'bundle_variant_unavailable';
  end if;

  v_res := public.create_order(
    _customer_name => _customer_name,
    _phone => _phone,
    _city => _city,
    _address => _address,
    _instructions => coalesce(_instructions, 'Pack: ' || v_b.name_fr),
    _email => _email,
    _items => v_items,
    _payment_method => _payment_method
  );
  v_order_id := (v_res->>'order_id')::uuid;

  -- Apply bundle price discount if bundle_price_tnd < sum of component prices
  select subtotal, discount_total, total into v_o from public.orders where id = v_order_id;
  v_bundle_disc := greatest(0, round((v_o.subtotal - v_o.discount_total) - v_b.bundle_price_tnd, 3));
  if v_bundle_disc > 0 then
    update public.orders
       set discount_total = discount_total + v_bundle_disc,
           total = greatest(0, round(total - v_bundle_disc, 3))
     where id = v_order_id;
  end if;

  return public._order_result(v_order_id);
end;
$$;
revoke all on function public.order_product_bundle(uuid, text, text, text, text, text, text, text) from public;
grant execute on function public.order_product_bundle(uuid, text, text, text, text, text, text, text) to anon, authenticated;

-- 2) F-32: Free Gift Rules + stock-decrementing claim + conflict/margin preview
alter table public.order_items
  add column if not exists is_gift boolean not null default false;

create table if not exists public.gift_rules (
  id uuid primary key default gen_random_uuid(),
  name_fr text not null,
  name_ar text not null,
  min_order_tnd numeric(12,3) not null default 100 check (min_order_tnd >= 0),
  gift_variant_id uuid not null references public.product_variants(id) on delete cascade,
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redemptions_count integer not null default 0 check (redemptions_count >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.gift_rules enable row level security;
revoke all on table public.gift_rules from anon, authenticated;
grant select on table public.gift_rules to anon, authenticated;
grant insert, update, delete on table public.gift_rules to authenticated;
grant all on table public.gift_rules to service_role;

drop policy if exists "Public read active gift rules" on public.gift_rules;
create policy "Public read active gift rules" on public.gift_rules
  for select to anon, authenticated
  using (is_active = true or public.is_staff());

drop policy if exists "Staff manage gift rules" on public.gift_rules;
create policy "Staff manage gift rules" on public.gift_rules
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('promotions.manage'))
  with check (public.is_admin() or public.has_staff_permission('promotions.manage'));

create or replace function public.claim_order_gift(_order_id uuid, _gift_rule_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.orders%rowtype;
  v_g public.gift_rules%rowtype;
  v_inv public.inventory%rowtype;
  v_v record;
begin
  select * into v_o from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if not (public.is_admin() or public.has_staff_permission('orders.manage') or (auth.uid() is not null and v_o.user_id = auth.uid())) then
    raise exception 'forbidden';
  end if;

  if exists (select 1 from public.order_items where order_id = _order_id and is_gift = true) then
    raise exception 'gift_already_claimed';
  end if;

  select * into v_g from public.gift_rules where id = _gift_rule_id for update;
  if not found or not v_g.is_active then raise exception 'gift_rule_inactive'; end if;
  if v_g.starts_at is not null and now() < v_g.starts_at then raise exception 'gift_not_started'; end if;
  if v_g.ends_at is not null and now() > v_g.ends_at then raise exception 'gift_expired'; end if;
  if v_g.max_redemptions is not null and v_g.redemptions_count >= v_g.max_redemptions then
    raise exception 'gift_quota_exhausted';
  end if;
  if v_o.subtotal < v_g.min_order_tnd then
    raise exception 'gift_min_order_not_met';
  end if;

  -- Atomically reserve gift stock
  select * into v_inv from public.inventory where variant_id = v_g.gift_variant_id for update;
  if not found or v_inv.available < 1 then
    raise exception 'gift_out_of_stock';
  end if;

  update public.inventory
     set available = available - 1,
         reserved = reserved + 1
   where variant_id = v_g.gift_variant_id;

  select pv.id, pv.product_id, pv.sku, p.name_fr
    into v_v
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
   where pv.id = v_g.gift_variant_id;

  insert into public.order_items(
    order_id, product_id, variant_id, product_name, variant_label, sku,
    quantity, unit_price, line_total, is_gift
  ) values (
    _order_id, v_v.product_id, v_v.id, v_v.name_fr || ' (Cadeau)', 'Offert', v_v.sku,
    1, 0.000, 0.000, true
  );

  update public.gift_rules
     set redemptions_count = redemptions_count + 1
   where id = _gift_rule_id;

  return jsonb_build_object(
    'order_id', _order_id,
    'gift_rule_id', _gift_rule_id,
    'gift_variant_id', v_g.gift_variant_id,
    'remaining_stock', v_inv.available - 1
  );
end;
$$;
revoke all on function public.claim_order_gift(uuid, uuid) from public;
grant execute on function public.claim_order_gift(uuid, uuid) to authenticated;

create or replace function public.preview_gift_margin(_gift_rule_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_g public.gift_rules%rowtype;
  v_gift_cost numeric(12,3) := 0;
  v_conflicts int := 0;
begin
  if not (public.is_admin() or public.has_staff_permission('promotions.manage') or public.has_staff_permission('finances.view')) then
    raise exception 'forbidden';
  end if;

  select * into v_g from public.gift_rules where id = _gift_rule_id;
  if not found then raise exception 'gift_rule_not_found'; end if;

  select coalesce(vc.cost, pp.purchase_price, 0)
    into v_gift_cost
    from public.product_variants pv
    left join public.variant_costs vc on vc.variant_id = pv.id
    left join public.product_private pp on pp.product_id = pv.product_id
   where pv.id = v_g.gift_variant_id;

  select count(*)::int into v_conflicts
    from public.promotions pr
   where pr.is_active = true
     and (pr.ends_at is null or pr.ends_at >= coalesce(v_g.starts_at, now()))
     and (pr.starts_at is null or pr.starts_at <= coalesce(v_g.ends_at, now() + interval '365 days'));

  return jsonb_build_object(
    'gift_rule_id', v_g.id,
    'min_order_tnd', v_g.min_order_tnd,
    'gift_cost_tnd', round(coalesce(v_gift_cost, 0), 3),
    'cost_ratio_pct', case when v_g.min_order_tnd > 0 then round((coalesce(v_gift_cost, 0) / v_g.min_order_tnd) * 100, 2) else 100 end,
    'overlapping_active_promos', v_conflicts
  );
end;
$$;
revoke all on function public.preview_gift_margin(uuid) from public;
grant execute on function public.preview_gift_margin(uuid) to authenticated;

-- 3) F-31: Blocked Price Approval Queue
create table if not exists public.price_floor_approvals (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  requested_price numeric(12,3) not null check (requested_price >= 0),
  floor_price numeric(12,3) not null check (floor_price >= 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.price_floor_approvals enable row level security;
revoke all on table public.price_floor_approvals from anon, authenticated;
grant select, insert, update on table public.price_floor_approvals to authenticated;
grant all on table public.price_floor_approvals to service_role;

drop policy if exists "Staff read price_floor_approvals" on public.price_floor_approvals;
create policy "Staff read price_floor_approvals" on public.price_floor_approvals
  for select to authenticated
  using (public.is_staff());

drop policy if exists "Staff insert price_floor_approvals" on public.price_floor_approvals;
create policy "Staff insert price_floor_approvals" on public.price_floor_approvals
  for insert to authenticated
  with check (public.is_admin() or public.has_staff_permission('products.manage'));

drop policy if exists "Admin review price_floor_approvals" on public.price_floor_approvals;
create policy "Admin review price_floor_approvals" on public.price_floor_approvals
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.review_price_floor_approval(_approval_id uuid, _approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.price_floor_approvals%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_row from public.price_floor_approvals where id = _approval_id for update;
  if not found then raise exception 'approval_not_found'; end if;
  if v_row.status <> 'pending' then raise exception 'already_reviewed'; end if;

  update public.price_floor_approvals
     set status = case when _approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = _approval_id;

  if _approve then
    update public.products
       set promo_price = v_row.requested_price
     where id = v_row.product_id;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'status', case when _approve then 'approved' else 'rejected' end,
    'product_id', v_row.product_id,
    'applied_price', case when _approve then v_row.requested_price else null end
  );
end;
$$;
revoke all on function public.review_price_floor_approval(uuid, boolean) from public;
grant execute on function public.review_price_floor_approval(uuid, boolean) to authenticated;
