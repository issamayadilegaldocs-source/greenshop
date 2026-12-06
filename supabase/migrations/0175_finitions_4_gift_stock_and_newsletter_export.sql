-- =====================================================================
-- 0175: Finitions 4 — Point 2 (Gift stock via _move_stock + unit_cost +
--       seller_group_id) & Point 3 (DB-protected export_newsletter_csv)
-- =====================================================================

-- 1) Point 2: Auto-applied order gifts move stock via _move_stock,
--    record unit_cost from variant_costs, and attach to the shop seller_order_group.
create or replace function public._trg_auto_apply_order_gifts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_g public.gift_rules%rowtype;
  v_inv public.inventory%rowtype;
  v_v record;
  v_group_id uuid;
begin
  -- Run only once when create_order finalizes subtotal from 0 -> >0
  if coalesce(old.subtotal, 0) > 0 or coalesce(new.subtotal, 0) <= 0 or new.status = 'cancelled' then
    return new;
  end if;
  if exists (select 1 from public.order_items where order_id = new.id and is_gift = true) then
    return new;
  end if;

  select g.*
    into v_g
    from public.gift_rules g
    join public.inventory inv on inv.variant_id = g.gift_variant_id
   where g.is_active = true
     and g.min_order_tnd <= new.subtotal
     and (g.starts_at is null or g.starts_at <= now())
     and (g.ends_at is null or g.ends_at >= now())
     and (g.max_redemptions is null or g.redemptions_count < g.max_redemptions)
     and inv.available >= 1
   order by g.min_order_tnd desc, g.created_at asc
   limit 1
   for update of g skip locked;

  if not found then
    return new;
  end if;

  select * into v_inv from public.inventory where variant_id = v_g.gift_variant_id for update;
  if not found or v_inv.available < 1 then
    return new;
  end if;

  -- Move stock through _move_stock so stock_movements stays accurate
  perform public._move_stock(
    v_g.gift_variant_id,
    'available',
    'reserved',
    1,
    'reservation',
    'Cadeau commande ' || new.reference,
    new.id,
    null,
    null
  );

  select pv.id, pv.product_id, pv.sku, p.name_fr, coalesce(vc.cost, 0)::numeric(12,3) as cost
    into v_v
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    left join public.variant_costs vc on vc.variant_id = pv.id
   where pv.id = v_g.gift_variant_id;

  -- Attach to the shop's seller_order_group (seller_id is null), creating it if needed
  select id into v_group_id
    from public.seller_order_groups
   where order_id = new.id and seller_id is null
   limit 1;

  if not found then
    insert into public.seller_order_groups(
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) values (
      new.id, null, 'pending', 0, 0, 0, 0, 0, 0, 'reserved'
    ) returning id into v_group_id;
  end if;

  insert into public.order_items(
    order_id, product_id, variant_id, product_name, variant_label, sku,
    quantity, unit_price, unit_cost, line_total, seller_group_id, is_gift
  ) values (
    new.id, v_v.product_id, v_v.id, v_v.name_fr || ' (Cadeau)', 'Offert', v_v.sku,
    1, 0.000, v_v.cost, 0.000, v_group_id, true
  );

  update public.gift_rules
     set redemptions_count = redemptions_count + 1
   where id = v_g.id;

  return new;
end;
$$;
revoke all on function public._trg_auto_apply_order_gifts() from public, anon, authenticated;

-- 2) Point 3: DB-protected newsletter CSV export (active subscribers only + RBAC + audit log)
create or replace function public.export_newsletter_csv()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('marketing.manage')) then
    raise exception 'forbidden_newsletter_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'newsletter_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'Email', ns.email,
    'Locale', ns.locale,
    'Date', ns.subscribed_at
  ) order by ns.subscribed_at desc), '[]'::jsonb)
    into v_rows
    from public.newsletter_subscribers ns
   where ns.is_subscribed = true;

  return v_rows;
end;
$$;
revoke all on function public.export_newsletter_csv() from public;
grant execute on function public.export_newsletter_csv() to authenticated;
