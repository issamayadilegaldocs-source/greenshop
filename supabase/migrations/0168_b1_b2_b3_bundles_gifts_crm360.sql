-- =====================================================================
-- 0168: Part B1 (Packs), B2 (Auto server-side free gifts), B3 (CRM 360)
-- =====================================================================

-- 1) B1: Public helper returning active bundles containing a product (with live stock check)
create or replace function public.get_product_bundles_for_product(_product_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with b_items as (
    select
      b.id as bundle_id,
      b.name_fr,
      b.name_ar,
      b.description_fr,
      b.bundle_price_tnd,
      b.compare_price_tnd,
      jsonb_agg(jsonb_build_object(
        'product_id', p.id,
        'slug', p.slug,
        'name_fr', p.name_fr,
        'name_ar', p.name_ar,
        'price', coalesce(p.promo_price, p.price),
        'variant_id', v.id,
        'available', coalesce(v.available, 0)
      )) as components,
      bool_and(coalesce(v.available, 0) > 0 and p.status = 'published') as in_stock
    from public.product_bundles b
    cross join lateral unnest(b.product_ids) as pid
    join public.products p on p.id = pid
    left join lateral (
      select pv.id, coalesce(inv.available, 0) as available
        from public.product_variants pv
        left join public.inventory inv on inv.variant_id = pv.id
       where pv.product_id = p.id and pv.is_active = true
       order by coalesce(inv.available, 0) desc, pv.created_at asc
       limit 1
    ) v on true
    where b.is_active = true
      and (_product_id is null or _product_id = any(b.product_ids))
    group by b.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', bundle_id,
    'name_fr', name_fr,
    'name_ar', name_ar,
    'description_fr', description_fr,
    'bundle_price_tnd', bundle_price_tnd,
    'compare_price_tnd', compare_price_tnd,
    'in_stock', coalesce(in_stock, false),
    'components', components
  )), '[]'::jsonb)
  from b_items;
$$;
revoke all on function public.get_product_bundles_for_product(uuid) from public;
grant execute on function public.get_product_bundles_for_product(uuid) to anon, authenticated;

-- Harden order_product_bundle: enforce component stock & forward OTP / idempotency / delivery_mode
drop function if exists public.order_product_bundle(uuid, text, text, text, text, text, text, text);
create or replace function public.order_product_bundle(
  _bundle_id uuid,
  _customer_name text,
  _phone text,
  _city text,
  _address text,
  _instructions text default null,
  _email text default null,
  _payment_method text default 'cod',
  _idempotency_key uuid default null,
  _otp_token uuid default null,
  _delivery_mode text default 'standard'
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

  select jsonb_agg(jsonb_build_object('variant_id', v.id, 'quantity', 1))
    into v_items
    from unnest(v_b.product_ids) as pid
    join lateral (
      select pv.id
        from public.product_variants pv
        join public.inventory inv on inv.variant_id = pv.id
       where pv.product_id = pid and pv.is_active = true and inv.available >= 1
       order by inv.available desc, pv.created_at asc
       limit 1
    ) v on true;

  if v_items is null or jsonb_array_length(v_items) < array_length(v_b.product_ids, 1) then
    raise exception 'bundle_out_of_stock';
  end if;

  v_res := public.create_order(
    _customer_name => _customer_name,
    _phone => _phone,
    _city => _city,
    _address => _address,
    _instructions => coalesce(_instructions, 'Pack: ' || v_b.name_fr),
    _email => _email,
    _items => v_items,
    _payment_method => _payment_method,
    _idempotency_key => _idempotency_key,
    _otp_token => _otp_token,
    _delivery_mode => _delivery_mode
  );
  v_order_id := (v_res->>'order_id')::uuid;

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
revoke all on function public.order_product_bundle(uuid, text, text, text, text, text, text, text, uuid, uuid, text) from public;
grant execute on function public.order_product_bundle(uuid, text, text, text, text, text, text, text, uuid, uuid, text) to anon, authenticated;

-- 2) B2: Automatic server-side free gift attachment on order creation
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
begin
  -- Run only once when create_order finalizes subtotal from 0 -> >0
  if coalesce(old.subtotal, 0) > 0 or coalesce(new.subtotal, 0) <= 0 or new.status = 'cancelled' then
    return new;
  end if;
  if exists (select 1 from public.order_items where order_id = new.id and is_gift = true) then
    return new;
  end if;

  -- Pick highest-threshold eligible active gift rule with available stock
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
    new.id, v_v.product_id, v_v.id, v_v.name_fr || ' (Cadeau)', 'Offert', v_v.sku,
    1, 0.000, 0.000, true
  );

  update public.gift_rules
     set redemptions_count = redemptions_count + 1
   where id = v_g.id;

  return new;
end;
$$;
revoke all on function public._trg_auto_apply_order_gifts() from public, anon, authenticated;

drop trigger if exists trg_auto_apply_order_gifts on public.orders;
create trigger trg_auto_apply_order_gifts
  after update of subtotal
  on public.orders
  for each row
  execute function public._trg_auto_apply_order_gifts();

-- 3) B3: Harden & enrich get_customer_360 (requires admin or customers.manage + full 360 data)
create or replace function public.get_customer_360(_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile jsonb;
  v_orders jsonb;
  v_returns jsonb;
  v_sav jsonb;
  v_tickets jsonb;
  v_quotes jsonb;
  v_loyalty jsonb;
  v_b2b jsonb;
  v_notes jsonb;
  v_total_spent numeric(12,3) := 0;
  v_order_count int := 0;
begin
  if not (public.is_admin() or public.has_staff_permission('customers.manage')) then
    raise exception 'forbidden';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, resource_id, action)
  values (auth.uid(), 'customer_360', _customer_id, 'read');

  select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone)
    into v_profile
    from public.profiles p
   where p.id = _customer_id;

  select
    coalesce(sum(case when o.status <> 'cancelled' then o.total else 0 end), 0),
    count(*) filter (where o.status <> 'cancelled')::int,
    coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'reference', o.reference, 'status', o.status,
      'total', o.total, 'created_at', o.created_at
    ) order by o.created_at desc), '[]'::jsonb)
    into v_total_spent, v_order_count, v_orders
    from public.orders o
   where o.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'order_id', r.order_id, 'status', r.status,
    'reason', r.reason, 'created_at', r.created_at
  ) order by r.created_at desc), '[]'::jsonb)
    into v_returns
    from public.returns r
    join public.orders o on o.id = r.order_id
   where o.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'ticket_number', s.ticket_number, 'product_name', s.product_name,
    'status', s.status, 'under_warranty', s.under_warranty, 'created_at', s.created_at
  ) order by s.created_at desc), '[]'::jsonb)
    into v_sav
    from public.sav_repairs s
   where s.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'subject', t.subject, 'status', t.status,
    'priority', t.priority, 'created_at', t.created_at
  ) order by t.created_at desc), '[]'::jsonb)
    into v_tickets
    from public.support_tickets t
   where t.created_by = _customer_id
      or t.order_id in (select o.id from public.orders o where o.user_id = _customer_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id, 'quote_number', q.quote_number, 'status', q.status,
    'total_tnd', q.total_tnd, 'created_at', q.created_at
  ) order by q.created_at desc), '[]'::jsonb)
    into v_quotes
    from public.customer_quotes q
   where q.user_id = _customer_id;

  select jsonb_build_object('points_balance', la.points_balance, 'lifetime_points', la.lifetime_points)
    into v_loyalty
    from public.loyalty_accounts la
   where la.user_id = _customer_id;

  select jsonb_build_object(
    'id', b.id, 'company_name', b.company_name, 'status', b.status,
    'discount_pct', b.discount_pct, 'credit_limit_tnd', b.credit_limit_tnd,
    'credit_used_tnd', b.credit_used_tnd, 'payment_terms_days', b.payment_terms_days
  )
    into v_b2b
    from public.b2b_accounts b
   where b.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', cn.id, 'note', cn.note, 'created_at', cn.created_at
  ) order by cn.created_at desc), '[]'::jsonb)
    into v_notes
    from public.customer_notes cn
   where cn.customer_key = _customer_id::text;

  return jsonb_build_object(
    'profile', coalesce(v_profile, '{}'::jsonb),
    'stats', jsonb_build_object(
      'total_spent_tnd', round(v_total_spent, 3),
      'order_count', v_order_count,
      'avg_basket_tnd', case when v_order_count > 0 then round(v_total_spent / v_order_count, 3) else 0 end
    ),
    'orders', v_orders,
    'returns', v_returns,
    'sav_repairs', v_sav,
    'support_tickets', v_tickets,
    'quotes', v_quotes,
    'loyalty', v_loyalty,
    'b2b_account', v_b2b,
    'notes', v_notes
  );
end;
$$;
revoke all on function public.get_customer_360(uuid) from public;
grant execute on function public.get_customer_360(uuid) to authenticated;
