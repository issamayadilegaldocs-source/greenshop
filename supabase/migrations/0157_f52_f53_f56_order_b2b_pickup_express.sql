-- 0157: Lot 6 — F-52 (Click & Collect fees, warehouse stock, ready notification & expiry),
-- F-53 (per-zone express surcharge & server-computed promised_dispatch_date in Africa/Tunis),
-- F-56 (B2B price overrides, discount_pct, b2b_terms payment & credit limit enforcement in create_order).

-- 1. Schema additions
alter table public.delivery_zones
  add column if not exists express_surcharge_tnd numeric(12,3) check (express_surcharge_tnd is null or express_surcharge_tnd >= 0);

alter table public.orders
  add column if not exists promised_dispatch_date date,
  add column if not exists pickup_ready_at timestamptz,
  add column if not exists pickup_expires_at timestamptz,
  add column if not exists b2b_account_id uuid references public.b2b_accounts(id),
  add column if not exists b2b_due_date date;

-- Allow 'b2b_terms' in orders.payment_method
do $$
declare
  v_con text;
begin
  select conname into v_con
    from pg_constraint
   where conrelid = 'public.orders'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%payment_method%';
  if v_con is not null then
    execute format('alter table public.orders drop constraint %I', v_con);
  end if;
  alter table public.orders
    add constraint orders_payment_method_check
    check (payment_method in ('cod', 'pos_cash', 'pos_card', 'konnect', 'flouci', 'paymee', 'clictopay', 'cash', 'card', 'bank_transfer', 'b2b_terms'));
end;
$$;

-- Extend features.click_collect default with expired_action ('flag' | 'cancel')
update public.app_settings
   set value = value || '{"expired_action":"flag"}'::jsonb,
       default_value = default_value || '{"expired_action":"flag"}'::jsonb
 where key = 'features.click_collect'
   and not (value ? 'expired_action');

-- 2. Helper: compute promised dispatch date in Africa/Tunis (UTC+1, no DST)
create or replace function public._compute_promised_dispatch_date(_now timestamptz default now())
returns date
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_cutoff int := 15;
  v_days int[] := array[1, 2, 3, 4, 5, 6];
  v_tunis timestamp := (_now at time zone 'UTC') + interval '1 hour';
  v_date date := v_tunis::date;
  v_hour int := extract(hour from v_tunis)::int;
  v_dow int := extract(dow from v_tunis)::int;
  i int;
begin
  select value into v_cfg from public.app_settings where key = 'features.express_delivery';
  if v_cfg is not null then
    v_cutoff := coalesce((v_cfg->>'cutoff_hour_tunis')::int, 15);
    if jsonb_typeof(v_cfg->'working_days') = 'array' and jsonb_array_length(v_cfg->'working_days') > 0 then
      select array_agg(x::int) into v_days from jsonb_array_elements_text(v_cfg->'working_days') x;
    end if;
  end if;

  if v_dow = any(v_days) and v_hour < v_cutoff then
    return v_date;
  end if;

  for i in 1..7 loop
    v_date := v_date + 1;
    if extract(dow from v_date)::int = any(v_days) then
      return v_date;
    end if;
  end loop;
  return v_date;
end;
$$;
revoke all on function public._compute_promised_dispatch_date(timestamptz) from public, anon, authenticated;

-- 3. Update _order_result to include delivery_mode, promised_dispatch_date, pickup_ready_at, pickup_expires_at, b2b_due_date
create or replace function public._order_result(_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order_id', o.id,
    'reference', o.reference,
    'subtotal', o.subtotal,
    'discount_total', o.discount_total,
    'delivery_fee', o.delivery_fee,
    'stamp_duty', o.stamp_duty,
    'total', o.total,
    'locale', coalesce(o.locale, 'fr'),
    'delivery_mode', o.delivery_mode,
    'promised_dispatch_date', o.promised_dispatch_date,
    'gift_card_amount', o.gift_card_amount,
    'loyalty_points_used', o.loyalty_points_used,
    'has_seller_items', o.has_seller_items,
    'pickup_warehouse_id', o.pickup_warehouse_id,
    'pickup_ready_at', o.pickup_ready_at,
    'pickup_expires_at', o.pickup_expires_at,
    'b2b_due_date', o.b2b_due_date,
    'payment_method', o.payment_method,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', oi.product_name,
        'variant_label', oi.variant_label,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'line_total', oi.line_total
      ))
      from public.order_items oi where oi.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o where o.id = _order_id
$$;
revoke all on function public._order_result(uuid) from public, anon, authenticated;

-- 4. Update create_order (same 18-arg signature as 0155, single overload)
drop function if exists public.create_order(
  text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text, uuid, text, text
);

CREATE OR REPLACE FUNCTION public.create_order(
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

  -- F-56: Load approved B2B account for the authenticated customer (locked if paying on terms)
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
    GROUP BY 1 ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty < 1 OR r.qty > v_max_qty THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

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

    PERFORM public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    -- F-52: When picking up from a specific store, decrement that store's warehouse_stock immediately
    IF _pickup_warehouse_id IS NOT NULL THEN
      PERFORM public._adjust_warehouse_stock(_pickup_warehouse_id, r.variant_id, -r.qty::int);
    END IF;

    v_unit := coalesce(v_var.promo_price, v_var.price);

    -- F-56: Apply B2B custom price override or account discount_pct (unless converting a quoted price)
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
    -- F-52: pickup fee comes from features.click_collect.fee_tnd (default 0)
    SELECT value INTO v_cc FROM public.app_settings WHERE key = 'features.click_collect';
    v_fee := round(greatest(0, coalesce((v_cc->>'fee_tnd')::numeric, 0)), 3);
    v_mode := 'standard';
  ELSE
    v_quote := public.quote_delivery(trim(_city), v_subtotal - v_discount, _delegation, _items);
    v_fee := (v_quote->>'fee')::numeric;
    v_zone := nullif(v_quote->>'zone_id', '')::uuid;
    -- F-53: express delivery priced per zone (fallback global surcharge) + promised_dispatch_date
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

  -- F-56: Enforce B2B credit limit on b2b_terms payment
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

-- 5. F-52: Mark pickup order ready (idempotent notification + hold_days expiry) & process expired pickups
create or replace function public.mark_order_ready_for_pickup(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.orders%rowtype;
  v_cc jsonb;
  v_hold_days int := 5;
  v_expires timestamptz;
begin
  if not (public.is_admin() or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;
  select * into v_o from public.orders where id = _order_id for update;
  if not found or v_o.pickup_warehouse_id is null then
    raise exception 'not_a_pickup_order';
  end if;
  if v_o.pickup_ready_at is not null then
    return jsonb_build_object(
      'order_id', v_o.id,
      'pickup_ready_at', v_o.pickup_ready_at,
      'pickup_expires_at', v_o.pickup_expires_at,
      'already_ready', true
    );
  end if;

  select value into v_cc from public.app_settings where key = 'features.click_collect';
  v_hold_days := greatest(1, coalesce((v_cc->>'hold_days')::int, 5));
  v_expires := now() + make_interval(days => v_hold_days);

  update public.orders
     set pickup_ready_at = now(),
         pickup_expires_at = v_expires
   where id = _order_id;

  -- Enqueue exactly once via dedupe_key in _enqueue_order_notification
  perform public._enqueue_order_notification(_order_id, 'pickup_ready');

  return jsonb_build_object(
    'order_id', _order_id,
    'pickup_ready_at', now(),
    'pickup_expires_at', v_expires,
    'already_ready', false
  );
end;
$$;
revoke all on function public.mark_order_ready_for_pickup(uuid) from public;
grant execute on function public.mark_order_ready_for_pickup(uuid) to authenticated;

create or replace function public.process_expired_pickups()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cc jsonb;
  v_action text := 'flag';
  v_flagged int := 0;
  v_cancelled int := 0;
  r record;
begin
  if auth.uid() is not null and not (public.is_admin() or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;

  select value into v_cc from public.app_settings where key = 'features.click_collect';
  v_action := coalesce(nullif(v_cc->>'expired_action', ''), 'flag');

  for r in
    select id, reference, pickup_warehouse_id
      from public.orders
     where pickup_warehouse_id is not null
       and pickup_ready_at is not null
       and pickup_expires_at < now()
       and status not in ('delivered', 'cancelled', 'returned')
     for update
  loop
    if v_action = 'cancel' then
      perform public.update_order_status(r.id, 'cancelled'::order_status, 'Délai de garde retrait dépassé');
      v_cancelled := v_cancelled + 1;
    else
      v_flagged := v_flagged + 1;
    end if;
  end loop;

  return jsonb_build_object('action', v_action, 'flagged', v_flagged, 'cancelled', v_cancelled);
end;
$$;
revoke all on function public.process_expired_pickups() from public;
grant execute on function public.process_expired_pickups() to authenticated, service_role;

-- 6. F-56: Record B2B payment (frees credit_used_tnd and marks order paid)
create or replace function public.record_b2b_payment(_order_id uuid, _amount_tnd numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.orders%rowtype;
  v_amt numeric(12,3) := round(greatest(0, coalesce(_amount_tnd, 0)), 3);
begin
  if not (public.is_admin() or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  select * into v_o from public.orders where id = _order_id for update;
  if not found or v_o.b2b_account_id is null then
    raise exception 'not_a_b2b_order';
  end if;
  if v_amt <= 0 then
    raise exception 'invalid_amount';
  end if;

  update public.b2b_accounts
     set credit_used_tnd = greatest(0, round(credit_used_tnd - v_amt, 3)),
         updated_at = now()
   where id = v_o.b2b_account_id;

  if v_amt >= v_o.total then
    update public.orders set payment_status = 'paid' where id = _order_id;
  end if;

  return jsonb_build_object('order_id', _order_id, 'credited_tnd', v_amt);
end;
$$;
revoke all on function public.record_b2b_payment(uuid, numeric) from public;
grant execute on function public.record_b2b_payment(uuid, numeric) to authenticated;
