-- =====================================================================
-- 0166: Fix Bug 1 — Pickup warehouse stock single source of truth
--   1. Remove direct _adjust_warehouse_stock call in create_order;
--      instead verify warehouse_stock covers requested qty
--      (raises 'insufficient_stock_at_pickup' if insufficient).
--   2. In _allocate_order_batches_internal: when orders.pickup_warehouse_id
--      is set, allocate FIFO strictly from that warehouse's stock_batches
--      (Option 1: block confirmation with 'insufficient_stock_at_pickup'
--      if the pickup store lacks batches, rather than silently pulling
--      from another warehouse). Global FIFO is unchanged for deliveries.
--   3. Cancellation / expired pickup release returns stock to the exact
--      allocated batch -> trg_stock_batches_sync_wh restores the same
--      warehouse_stock once.
--   4. Idempotent recalculate_warehouse_stock() rebuilding warehouse_stock
--      from stock_batches, executed immediately to fix any prior drift.
-- =====================================================================

-- 1) Update _allocate_order_batches_internal to respect pickup_warehouse_id
create or replace function public._allocate_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text;
  v_pickup_wh uuid;
  v_item record;
  v_batch record;
  v_needed integer;
  v_take integer;
  v_cmp_cost numeric(12,3);
  v_count integer := 0;
  v_alloc_total_cost numeric(14,3);
  v_alloc_qty integer;
  v_has_real_batch boolean;
begin
  select coalesce(stock_valuation_method, 'FIFO')
  into v_method
  from public.store_settings
  limit 1;
  v_method := coalesce(v_method, 'FIFO');

  select pickup_warehouse_id
    into v_pickup_wh
    from public.orders
   where id = _order_id;

  for v_item in
    select oi.id, oi.variant_id, oi.quantity, oi.unit_cost
    from public.order_items oi
    where oi.order_id = _order_id
      and not exists (
        select 1 from public.order_batch_allocations oba
        where oba.order_item_id = oi.id and oba.released_at is null
      )
  loop
    v_needed := v_item.quantity;
    v_alloc_total_cost := 0;
    v_alloc_qty := 0;
    v_has_real_batch := false;

    if v_method = 'CMP' then
      select coalesce(
        sum(sb.quantity_remaining * sb.unit_landed_cost_tnd) / nullif(sum(sb.quantity_remaining), 0),
        coalesce(v_item.unit_cost, 0)
      )::numeric(12,3)
      into v_cmp_cost
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id
        and sb.quantity_remaining > 0
        and (v_pickup_wh is null or sb.warehouse_id = v_pickup_wh);
    end if;

    for v_batch in
      select sb.id, sb.origin_type, sb.quantity_remaining, sb.unit_landed_cost_tnd
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id
        and sb.quantity_remaining > 0
        and (v_pickup_wh is null or sb.warehouse_id = v_pickup_wh)
      order by sb.received_at asc, sb.id asc
      for update
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_batch.quantity_remaining);

      update public.stock_batches
      set quantity_remaining = quantity_remaining - v_take
      where id = v_batch.id;

      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id,
        v_item.id,
        v_batch.id,
        v_batch.origin_type,
        v_take,
        case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end,
        v_method
      );

      v_alloc_total_cost := v_alloc_total_cost + (v_take * case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end);
      v_alloc_qty := v_alloc_qty + v_take;
      v_has_real_batch := true;
      v_needed := v_needed - v_take;
      v_count := v_count + 1;
    end loop;

    if v_needed > 0 then
      -- Documented design choice (Option 1): for Click & Collect orders, block
      -- confirmation if the chosen pickup store does not have enough batch stock.
      if v_pickup_wh is not null then
        raise exception 'insufficient_stock_at_pickup';
      end if;

      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id, v_item.id, null, 'UNASSIGNED', v_needed, coalesce(v_item.unit_cost, 0), v_method
      );
      v_alloc_total_cost := v_alloc_total_cost + (v_needed * coalesce(v_item.unit_cost, 0));
      v_alloc_qty := v_alloc_qty + v_needed;
      v_count := v_count + 1;
    end if;

    if v_has_real_batch and v_alloc_qty > 0 then
      update public.order_items
      set unit_cost = round(v_alloc_total_cost / v_alloc_qty, 3)
      where id = v_item.id;
    end if;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._allocate_order_batches_internal(uuid) from public, anon, authenticated;

-- 2) Redefine create_order (single 18-arg overload from 0157):
--    verify pickup warehouse stock instead of mutating warehouse_stock directly.
drop function if exists public.create_order(
  text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text, uuid, text, text
);

create or replace function public.create_order(
  _customer_name text,
  _phone text,
  _city text,
  _address text,
  _instructions text,
  _email text,
  _items jsonb,
  _promo_code text default null,
  _save_address boolean default false,
  _pickup_warehouse_id uuid default null,
  _payment_method text default 'cod',
  _delegation text default null,
  _idempotency_key uuid default null,
  _loyalty_points integer default 0,
  _gift_card_code text default null,
  _otp_token uuid default null,
  _locale text default 'fr',
  _delivery_mode text default 'standard'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_pay_method text := coalesce(nullif(lower(btrim(_payment_method)), ''), 'cod');
  v_locale text := CASE WHEN lower(btrim(coalesce(_locale, ''))) = 'ar' THEN 'ar' ELSE 'fr' END;
  v_wh public.warehouses;
  v_wh_qty integer := 0;
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
  v_stamp numeric(12,3) := 0;
  v_total numeric(12,3) := 0;
  v_settings public.store_settings;
  v_promo public.promotions;
  v_lines int := 0;
  v_group_id uuid;
  v_rate numeric(5,2);
  v_fixed numeric(12,3);
  v_group_commission numeric(12,3);
  v_group_subtotal numeric(12,3);
  v_group_discount numeric(12,3);
  v_has_seller boolean := false;
  v_sig text;
  v_existing uuid;
  v_quote jsonb;
  v_zone uuid;
  v_zone_express numeric(12,3);
  v_acc public.loyalty_accounts%rowtype;
  v_blocks integer;
  v_pts integer := 0;
  v_loy numeric(12,3) := 0;
  v_eligible numeric(12,3) := 0;
  v_gift_card public.gift_cards;
  v_gift numeric(12,3) := 0;
  v_pre_gift numeric(12,3);
  v_otp_id uuid;
  v_quote_conv boolean := coalesce(current_setting('greenshop.quote_conversion', true), '') = 'on';
  v_b2b_override boolean := coalesce(current_setting('greenshop.b2b_credit_override', true), '') = 'on';
  v_mode text := CASE WHEN lower(btrim(coalesce(_delivery_mode, ''))) = 'express' THEN 'express' ELSE 'standard' END;
  v_express jsonb;
  v_cc jsonb;
  v_loyalty jsonb;
  v_step int;
  v_step_value numeric(12,3);
  v_max_qty int;
  v_b2b public.b2b_accounts%rowtype;
  v_has_b2b boolean := false;
  v_custom_price numeric(12,3);
  v_b2b_due date := null;
  v_promised date := null;
BEGIN
  SELECT value INTO v_loyalty FROM public.app_settings WHERE key = 'loyalty.rules';
  v_step := greatest(1, coalesce((v_loyalty->>'redeem_step_points')::int, 100));
  v_step_value := greatest(0, coalesce((v_loyalty->>'redeem_value_tnd')::numeric, 10));
  SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN (value #>> '{}')::int END
    INTO v_max_qty FROM public.app_settings WHERE key = 'cart.max_line_qty';
  v_max_qty := CASE WHEN v_quote_conv THEN 500 ELSE least(500, greatest(1, coalesce(v_max_qty, 20))) END;

  IF coalesce(length(trim(_customer_name)), 0) < 2 OR length(_customer_name) > 120 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF v_phone IS NULL THEN RAISE EXCEPTION 'invalid_phone'; END IF;
  IF coalesce(length(trim(_city)), 0) < 2 OR length(_city) > 80 THEN RAISE EXCEPTION 'invalid_city'; END IF;
  IF coalesce(length(trim(_address)), 0) < 5 OR length(_address) > 500 THEN RAISE EXCEPTION 'invalid_address'; END IF;
  IF length(coalesce(_instructions, '')) > 500 THEN RAISE EXCEPTION 'invalid_instructions'; END IF;
  IF _email IS NOT NULL AND length(trim(_email)) > 0 AND _email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  IF v_pay_method NOT IN ('cod', 'konnect', 'flouci', 'paymee', 'clictopay', 'b2b_terms') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;

  IF v_uid IS NOT NULL THEN
    IF v_pay_method = 'b2b_terms' THEN
      SELECT * INTO v_b2b FROM public.b2b_accounts WHERE user_id = v_uid AND status = 'approved' FOR UPDATE;
    ELSE
      SELECT * INTO v_b2b FROM public.b2b_accounts WHERE user_id = v_uid AND status = 'approved';
    END IF;
    v_has_b2b := FOUND;
  END IF;

  IF v_pay_method = 'b2b_terms' AND NOT v_has_b2b THEN
    RAISE EXCEPTION 'b2b_account_required';
  END IF;

  IF v_pay_method NOT IN ('cod', 'b2b_terms') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.payment_gateway_settings
      WHERE provider_code = v_pay_method AND is_enabled = true
    ) THEN
      RAISE EXCEPTION 'payment_method_disabled';
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    SELECT * INTO v_wh
    FROM public.warehouses
    WHERE id = _pickup_warehouse_id AND is_active = true AND allow_click_collect = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_pickup_warehouse';
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.store_settings WHERE id;

  IF _idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('order-key:' || _idempotency_key::text));
    SELECT id INTO v_existing FROM public.orders WHERE idempotency_key = _idempotency_key;
    IF FOUND THEN
      RETURN public._order_result(v_existing);
    END IF;
  END IF;

  IF coalesce(v_settings.require_phone_otp, false) AND NOT v_quote_conv THEN
    SELECT id INTO v_otp_id FROM public.phone_otps
     WHERE phone = v_phone AND proof_token IS NOT NULL AND proof_token = _otp_token
       AND verified_at IS NOT NULL AND consumed_at IS NULL
       AND verified_at > now() - interval '15 minutes'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'phone_not_verified'; END IF;
    UPDATE public.phone_otps SET consumed_at = now() WHERE id = v_otp_id;
  END IF;

  SELECT md5(string_agg(variant_id || ':' || qty, ',' ORDER BY variant_id))
    INTO v_sig
  FROM (
    SELECT (e->>'variant_id') AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  ) s;
  PERFORM pg_advisory_xact_lock(hashtext('order-dup:' || v_phone || ':' || coalesce(v_sig, '')));
  IF EXISTS (
    SELECT 1 FROM public.orders
     WHERE phone = v_phone AND items_signature = v_sig
       AND created_at > now() - interval '10 minutes'
       AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'duplicate_order';
  END IF;

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  INSERT INTO public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, pickup_warehouse_id, stock_state, idempotency_key, items_signature, locale
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, 'reserved', _idempotency_key, v_sig, v_locale
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
    ORDER BY 1
  LOOP
    IF r.qty IS NULL OR r.qty < 1 OR r.qty > v_max_qty THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

    SELECT v.id, v.sku, v.price, v.promo_price, v.is_active, p.id AS product_id, p.name_fr, p.status,
           p.seller_id,
           coalesce(c.cost, 0) AS cost,
           (SELECT string_agg(coalesce(o.label_fr, o.value), ' / ' ORDER BY a.display_order, a.name_fr)
              FROM public.variant_attribute_values vav
              JOIN public.category_attribute_options o ON o.id = vav.option_id
              JOIN public.category_attributes a ON a.id = vav.attribute_id
             WHERE vav.variant_id = v.id) AS label,
           (SELECT pi.url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image
      INTO v_var
      FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id
      LEFT JOIN public.variant_costs c ON c.variant_id = v.id
     WHERE v.id = r.variant_id;

    IF NOT FOUND OR NOT v_var.is_active OR v_var.status <> 'published' THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    IF v_var.seller_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.seller_profiles sp WHERE sp.id = v_var.seller_id AND sp.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id AND available >= r.qty FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'insufficient_stock:%', v_var.sku; END IF;

    -- Bug 1 fix: verify pickup store stock without mutating warehouse_stock here.
    -- warehouse_stock is decremented once via stock_batches FIFO trigger on confirmation.
    IF _pickup_warehouse_id IS NOT NULL THEN
      SELECT coalesce(quantity, 0)
        INTO v_wh_qty
        FROM public.warehouse_stock
       WHERE warehouse_id = _pickup_warehouse_id AND variant_id = r.variant_id;
      IF coalesce(v_wh_qty, 0) < r.qty THEN
        RAISE EXCEPTION 'insufficient_stock_at_pickup';
      END IF;
    END IF;

    PERFORM public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);

    IF v_has_b2b AND NOT v_quote_conv THEN
      SELECT custom_price_tnd INTO v_custom_price
        FROM public.b2b_price_overrides
       WHERE b2b_account_id = v_b2b.id AND variant_id = r.variant_id;
      IF FOUND AND v_custom_price IS NOT NULL THEN
        v_unit := round(v_custom_price, 3);
      ELSIF v_b2b.discount_pct > 0 THEN
        v_unit := round(v_unit * (1 - least(80, v_b2b.discount_pct) / 100.0), 3);
      END IF;
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, variant_label, sku, image_url,
      unit_price, unit_cost, quantity, line_total, seller_id
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image,
      v_unit, v_var.cost, r.qty, v_unit * r.qty, v_var.seller_id
    );

    IF v_var.seller_id IS NOT NULL THEN v_has_seller := true; END IF;
    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN RAISE EXCEPTION 'invalid_items'; END IF;

  IF _promo_code IS NOT NULL AND length(trim(_promo_code)) > 0 THEN
    SELECT * INTO v_promo FROM public.promotions
     WHERE code = upper(trim(_promo_code)) AND is_active
       AND (starts_at IS NULL OR starts_at <= now())
       AND (ends_at IS NULL OR ends_at >= now())
       AND (max_uses IS NULL OR used_count < max_uses)
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_promo'; END IF;
    IF v_subtotal < v_promo.min_order_amount THEN RAISE EXCEPTION 'promo_min_not_met'; END IF;
    IF v_promo.max_uses_per_customer IS NOT NULL AND (
         SELECT count(*) FROM public.orders o
          WHERE o.promotion_id = v_promo.id AND o.phone = v_phone AND o.status <> 'cancelled' AND o.id <> v_order_id
       ) >= v_promo.max_uses_per_customer THEN
      RAISE EXCEPTION 'promo_customer_limit';
    END IF;
    SELECT coalesce(sum(oi.line_total), 0) INTO v_eligible
      FROM public.order_items oi
     WHERE oi.order_id = v_order_id AND public._promo_covers(v_promo, oi.product_id);
    IF v_eligible <= 0 THEN RAISE EXCEPTION 'promo_not_applicable'; END IF;
    v_discount := CASE WHEN v_promo.type = 'percent' THEN round(v_eligible * v_promo.value / 100, 3)
                       ELSE least(v_promo.value, v_eligible) END;
    PERFORM public._spread_discount(v_order_id, v_discount, v_promo.id);
    UPDATE public.promotions SET used_count = used_count + 1 WHERE id = v_promo.id;
  END IF;

  IF coalesce(_loyalty_points, 0) > 0 THEN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'loyalty_login_required'; END IF;
    v_blocks := floor(_loyalty_points::numeric / v_step);
    IF v_blocks < 1 OR v_step_value <= 0 THEN RAISE EXCEPTION 'loyalty_min_points'; END IF;
    SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_uid FOR UPDATE;
    IF NOT FOUND OR v_acc.points_balance < v_blocks * v_step THEN RAISE EXCEPTION 'loyalty_insufficient'; END IF;
    v_loy := least(v_blocks * v_step_value, v_subtotal - v_discount);
    v_pts := ceil(v_loy * v_step / v_step_value)::int;
    IF v_loy > 0 THEN
      UPDATE public.loyalty_accounts
         SET points_balance = points_balance - v_pts, updated_at = now()
       WHERE user_id = v_uid;
      INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
      VALUES (v_uid, -v_pts, 'Points utilisés sur la commande ' || v_ref, v_order_id);
      v_discount := v_discount + v_loy;
    ELSE
      v_pts := 0;
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    SELECT value INTO v_cc FROM public.app_settings WHERE key = 'features.click_collect';
    v_fee := round(greatest(0, coalesce((v_cc->>'fee_tnd')::numeric, 0)), 3);
    v_mode := 'standard';
  ELSE
    v_quote := public.quote_delivery(trim(_city), v_subtotal - v_discount, _delegation, _items);
    v_fee := (v_quote->>'fee')::numeric;
    v_zone := nullif(v_quote->>'zone_id', '')::uuid;
    IF v_mode = 'express' THEN
      SELECT value INTO v_express FROM public.app_settings WHERE key = 'features.express_delivery';
      IF coalesce((v_express->>'enabled')::boolean, false) THEN
        IF v_zone IS NOT NULL THEN
          SELECT express_surcharge_tnd INTO v_zone_express FROM public.delivery_zones WHERE id = v_zone;
        END IF;
        IF coalesce((v_express->>'free_threshold_tnd')::numeric, 0) > 0
           AND v_subtotal - v_discount >= (v_express->>'free_threshold_tnd')::numeric THEN
          v_fee := 0;
        ELSE
          v_fee := round(
            v_fee + greatest(0, coalesce(v_zone_express, (v_express->>'surcharge_tnd')::numeric, 0)),
            3
          );
        END IF;
      ELSE
        v_mode := 'standard';
      END IF;
    END IF;
    v_promised := public._compute_promised_dispatch_date(now());
  END IF;

  v_stamp := greatest(0, coalesce((SELECT stamp_duty_tnd FROM public.tax_settings ORDER BY id LIMIT 1), 0));

  v_pre_gift := v_subtotal - v_discount + v_fee + v_stamp;
  IF _gift_card_code IS NOT NULL AND length(trim(_gift_card_code)) > 0 THEN
    SELECT * INTO v_gift_card FROM public.gift_cards
     WHERE upper(code) = upper(trim(_gift_card_code)) AND is_active
       AND (expires_at IS NULL OR expires_at >= current_date)
     FOR UPDATE;
    IF NOT FOUND OR v_gift_card.remaining_balance_tnd <= 0 THEN RAISE EXCEPTION 'invalid_gift_card'; END IF;
    v_gift := least(v_gift_card.remaining_balance_tnd, v_pre_gift);
    UPDATE public.gift_cards SET remaining_balance_tnd = remaining_balance_tnd - v_gift WHERE id = v_gift_card.id;
  END IF;

  v_total := v_subtotal - v_discount + v_fee + v_stamp - v_gift;

  IF v_pay_method = 'b2b_terms' THEN
    IF NOT v_b2b_override AND (v_b2b.credit_used_tnd + v_total > v_b2b.credit_limit_tnd) THEN
      RAISE EXCEPTION 'b2b_credit_exceeded';
    END IF;
    UPDATE public.b2b_accounts
       SET credit_used_tnd = round(credit_used_tnd + v_total, 3),
           updated_at = now()
     WHERE id = v_b2b.id;
    v_b2b_due := current_date + greatest(0, v_b2b.payment_terms_days);
  END IF;

  IF v_loy > 0 THEN
    PERFORM public._spread_discount(v_order_id, v_loy, NULL);
  END IF;

  FOR r IN
    SELECT oi.seller_id,
           sum(oi.line_total) AS subtotal,
           sum(oi.discount_amount) AS discount
    FROM public.order_items oi
    WHERE oi.order_id = v_order_id AND oi.seller_id IS NOT NULL
    GROUP BY oi.seller_id
    ORDER BY oi.seller_id
  LOOP
    SELECT coalesce((SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.default_commission_pct, 0)
      INTO v_rate;
    SELECT coalesce((SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.commission_fixed_fee, 0)
      INTO v_fixed;

    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, r.seller_id, 'pending', r.subtotal, r.discount,
      v_rate, v_fixed, 0, 0, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET
      seller_group_id = v_group_id,
      commission_rate = v_rate,
      commission_amount = round((line_total - discount_amount) * v_rate / 100, 3)
    WHERE order_id = v_order_id AND seller_id = r.seller_id;

    SELECT coalesce(sum(commission_amount), 0) INTO v_group_commission
    FROM public.order_items WHERE seller_group_id = v_group_id;

    UPDATE public.seller_order_groups SET
      commission_total = v_group_commission,
      net_amount = r.subtotal - r.discount - v_group_commission - v_fixed
    WHERE id = v_group_id;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END LOOP;

  SELECT sum(oi.line_total), sum(oi.discount_amount)
    INTO v_group_subtotal, v_group_discount
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id AND oi.seller_id IS NULL;

  IF v_group_subtotal IS NOT NULL THEN
    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, null, 'pending', v_group_subtotal, v_group_discount,
      0, 0, 0, v_group_subtotal - v_group_discount, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET seller_group_id = v_group_id
    WHERE order_id = v_order_id AND seller_id IS NULL;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END IF;

  UPDATE public.orders SET
    subtotal = v_subtotal, discount_total = v_discount, delivery_fee = v_fee,
    stamp_duty = v_stamp,
    delivery_mode = v_mode,
    promised_dispatch_date = v_promised,
    b2b_account_id = CASE WHEN v_has_b2b THEN v_b2b.id ELSE null END,
    b2b_due_date = v_b2b_due,
    total = v_total,
    promotion_id = v_promo.id, promo_code = v_promo.code,
    has_seller_items = v_has_seller,
    delivery_zone_id = v_zone, loyalty_points_used = v_pts, loyalty_discount = v_loy,
    gift_card_id = v_gift_card.id, gift_card_amount = v_gift
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (v_order_id, null, 'pending', 'Commande passée', v_uid);

  IF v_uid IS NOT NULL AND _save_address THEN
    IF NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid AND address_line = trim(_address) AND city = trim(_city)) THEN
      INSERT INTO public.addresses (user_id, full_name, phone, city, address_line, instructions, is_default)
      VALUES (
        v_uid, trim(_customer_name), v_phone, trim(_city), trim(_address),
        nullif(trim(coalesce(_instructions, '')), ''),
        NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid)
      );
    END IF;
  END IF;

  RETURN public._order_result(v_order_id);
END;
$$;

revoke all on function public.create_order(
  text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text, uuid, text, text
) from public;
grant execute on function public.create_order(
  text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text, uuid, text, text
) to anon, authenticated;

-- 3) Idempotent warehouse_stock rebuild from stock_batches
create or replace function public.recalculate_warehouse_stock()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows int := 0;
begin
  if auth.uid() is not null and not (public.is_admin() or public.has_staff_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;

  update public.warehouse_stock
     set quantity = 0, updated_at = now();

  with sums as (
    select
      sb.warehouse_id,
      sb.variant_id,
      greatest(0, sum(sb.quantity_remaining))::int as qty
    from public.stock_batches sb
    where sb.warehouse_id is not null
    group by sb.warehouse_id, sb.variant_id
  )
  insert into public.warehouse_stock(warehouse_id, variant_id, quantity, updated_at)
  select warehouse_id, variant_id, qty, now()
    from sums
  on conflict (warehouse_id, variant_id) do update
    set quantity = excluded.quantity,
        updated_at = now();

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function public.recalculate_warehouse_stock() from public;
grant execute on function public.recalculate_warehouse_stock() to authenticated, service_role;

-- Run recalculation immediately to heal any prior double-deduction drift
select public.recalculate_warehouse_stock();
