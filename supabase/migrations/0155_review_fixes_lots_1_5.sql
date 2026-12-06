-- 0155: corrections after the review of lots 1 to 5 (6 Dec 2026).
-- 1. F-53 express delivery is chosen at checkout and priced by the server (create_order._delivery_mode).
-- 2. F-55 quote conversion keeps the quoted prices, the quote's customer and works with phone verification on.
-- 3. F-50 rules applied in the database: loyalty earn/redeem, maximum quantity per line, minimum price policy (F-31).
-- 6. Quotes and repair requests: honour the feature switch, rate limits, order link checked.

-- Drop the 17-argument overload from 0149 so create_order keeps a single signature.
drop function if exists public.create_order(
  text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text, uuid, text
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
  v_mode text := CASE WHEN lower(btrim(coalesce(_delivery_mode, ''))) = 'express' THEN 'express' ELSE 'standard' END;
  v_express jsonb;
  v_loyalty jsonb;
  v_step int;
  v_step_value numeric(12,3);
  v_max_qty int;
BEGIN
  -- F-50: business rules come from the configuration centre (app_settings), with the historical defaults.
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

  IF v_pay_method NOT IN ('cod', 'konnect', 'flouci', 'paymee', 'clictopay') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;
  IF v_pay_method <> 'cod' THEN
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

  -- Idempotency: the same checkout attempt (same key) always returns the same order.
  IF _idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('order-key:' || _idempotency_key::text));
    SELECT id INTO v_existing FROM public.orders WHERE idempotency_key = _idempotency_key;
    IF FOUND THEN
      RETURN public._order_result(v_existing);
    END IF;
  END IF;

  -- Phone verification (optional, store setting): a verified, unused proof for this exact phone is required.
  -- A quote converted by staff or its customer was already identified when the quote was handled.
  IF coalesce(v_settings.require_phone_otp, false) AND NOT v_quote_conv THEN
    SELECT id INTO v_otp_id FROM public.phone_otps
     WHERE phone = v_phone AND proof_token IS NOT NULL AND proof_token = _otp_token
       AND verified_at IS NOT NULL AND consumed_at IS NULL
       AND verified_at > now() - interval '15 minutes'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'phone_not_verified'; END IF;
    UPDATE public.phone_otps SET consumed_at = now() WHERE id = v_otp_id;
  END IF;

  -- Duplicate guard: same phone + same lines within 10 minutes is refused.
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

    v_unit := coalesce(v_var.promo_price, v_var.price);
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

  -- Loyalty points: redeem_step_points = redeem_value_tnd (configuration centre, 100 = 10 DT by default),
  -- capped to what is left to pay on the goods.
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
    v_fee := 0;
  ELSE
    v_quote := public.quote_delivery(trim(_city), v_subtotal - v_discount, _delegation, _items);
    v_fee := (v_quote->>'fee')::numeric;
    v_zone := nullif(v_quote->>'zone_id', '')::uuid;
    -- F-53: express delivery is priced here, never trusted from the browser.
    IF v_mode = 'express' THEN
      SELECT value INTO v_express FROM public.app_settings WHERE key = 'features.express_delivery';
      IF coalesce((v_express->>'enabled')::boolean, false) THEN
        IF coalesce((v_express->>'free_threshold_tnd')::numeric, 0) > 0
           AND v_subtotal - v_discount >= (v_express->>'free_threshold_tnd')::numeric THEN
          v_fee := 0;
        ELSE
          v_fee := round(v_fee + greatest(0, coalesce((v_express->>'surcharge_tnd')::numeric, 0)), 3);
        END IF;
      ELSE
        v_mode := 'standard';
      END IF;
    END IF;
  END IF;
  IF _pickup_warehouse_id IS NOT NULL THEN v_mode := 'standard'; END IF;

  -- F-23: Timbre fiscal included in order total so invoice and COD amount collected match exactly.
  v_stamp := greatest(0, coalesce((SELECT stamp_duty_tnd FROM public.tax_settings ORDER BY id LIMIT 1), 0));

  -- Gift card: settles part (or all) of what remains to pay, never more.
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

  -- Coupon shares are already on the lines; loyalty points go over every line.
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
    total = v_subtotal - v_discount + v_fee + v_stamp - v_gift,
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

-- Loyalty earned at delivery uses the configured rate.
CREATE OR REPLACE FUNCTION public._sync_loyalty_for_order(_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_acc public.loyalty_accounts%rowtype;
  v_pts int;
  v_earned int;
  v_rev_pts int;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND OR v_order.user_id IS NULL THEN
    RETURN;
  END IF;

  v_acc := public._ensure_loyalty_account(v_order.user_id);

  IF v_order.status = 'delivered' THEN
    -- F-50: earn rate from the configuration centre (1 point per DT by default).
    v_pts := greatest(0, floor(v_order.total * greatest(0, coalesce(
      (SELECT (value->>'points_per_tnd')::numeric FROM public.app_settings WHERE key = 'loyalty.rules'), 1)))::int);
    IF v_pts > 0 THEN
      INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
      VALUES (v_order.user_id, v_pts, 'Points acquis — commande ' || v_order.reference, v_order.id)
      ON CONFLICT (order_id) WHERE (order_id IS NOT NULL AND points_delta > 0) DO NOTHING;

      IF FOUND THEN
        UPDATE public.loyalty_accounts
        SET points_balance = points_balance + v_pts,
            lifetime_points = lifetime_points + v_pts,
            updated_at = now()
        WHERE user_id = v_order.user_id;
      END IF;
    END IF;
  ELSIF v_order.status = 'returned' THEN
    SELECT points_delta INTO v_earned
    FROM public.loyalty_transactions
    WHERE order_id = v_order.id AND points_delta > 0
    LIMIT 1;

    IF FOUND AND v_earned > 0 THEN
      SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_order.user_id FOR UPDATE;
      v_rev_pts := least(v_acc.points_balance, v_earned);
      IF v_rev_pts > 0 THEN
        INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
        VALUES (v_order.user_id, -v_rev_pts, 'Annulation points — retour ' || v_order.reference, v_order.id)
        ON CONFLICT (order_id) WHERE (order_id IS NOT NULL AND points_delta < 0) DO NOTHING;

        IF FOUND THEN
          UPDATE public.loyalty_accounts
          SET points_balance = points_balance - v_rev_pts,
              updated_at = now()
          WHERE user_id = v_order.user_id;
        END IF;
      END IF;
    END IF;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public._sync_loyalty_for_order(uuid) FROM public, anon, authenticated;

create or replace function public.request_customer_quote(
  _customer_name text,
  _phone text,
  _email text,
  _company_name text,
  _city text,
  _address text,
  _notes text,
  _items jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_qnum text;
  v_id uuid;
  v_subtotal numeric(12,3) := 0;
  v_enriched jsonb := '[]'::jsonb;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_valid_days int := 15;
begin
  if coalesce(length(btrim(_customer_name)), 0) < 2 then raise exception 'invalid_name'; end if;
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'invalid_items';
  end if;
  if jsonb_array_length(_items) > 50 or length(coalesce(_notes, '')) > 2000 then raise exception 'invalid_items'; end if;
  if not coalesce((select (value->>'enabled')::boolean from public.app_settings where key = 'features.quotes'), false) then
    raise exception 'feature_disabled';
  end if;
  -- Anti-spam: 5 requests per phone and 200 in total per hour.
  if not public.rate_limit_hit('form:quote:' || v_phone, 5, 3600)
     or not public.rate_limit_hit('form:quote:all', 200, 3600) then
    raise exception 'too_many_requests';
  end if;

  select coalesce((value->>'validity_days')::int, 15) into v_valid_days
  from public.app_settings where key = 'features.quotes';

  for r in
    select (e->>'variant_id')::uuid as variant_id, greatest(1, least(coalesce((e->>'quantity')::int, 1), 500)) as qty
    from jsonb_array_elements(_items) e
  loop
    select v.id, v.sku, v.price, v.promo_price, p.name_fr, p.name_ar
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.id = r.variant_id and v.is_active = true;
    if not found then raise exception 'variant_unavailable'; end if;
    v_unit := coalesce(v_var.promo_price, v_var.price);
    v_subtotal := v_subtotal + (v_unit * r.qty);
    v_enriched := v_enriched || jsonb_build_object(
      'variant_id', v_var.id,
      'sku', v_var.sku,
      'name_fr', v_var.name_fr,
      'name_ar', v_var.name_ar,
      'quantity', r.qty,
      'unit_price', v_unit,
      'line_total', round(v_unit * r.qty, 3)
    );
  end loop;

  v_qnum := 'DEV-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.quote_ref_seq')::text, 5, '0');
  insert into public.customer_quotes (
    quote_number, user_id, customer_name, company_name, phone, email,
    city, address, notes, items, subtotal_tnd, total_tnd, valid_until
  ) values (
    v_qnum, v_uid, btrim(_customer_name), nullif(btrim(coalesce(_company_name, '')), ''),
    v_phone, nullif(btrim(coalesce(_email, '')), ''),
    coalesce(nullif(btrim(coalesce(_city, '')), ''), 'Tunis'),
    coalesce(nullif(btrim(coalesce(_address, '')), ''), 'À préciser'),
    nullif(btrim(coalesce(_notes, '')), ''),
    v_enriched, round(v_subtotal, 3), round(v_subtotal, 3),
    current_date + greatest(1, v_valid_days)
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'quote_number', v_qnum,
    'subtotal_tnd', round(v_subtotal, 3),
    'total_tnd', round(v_subtotal, 3),
    'valid_until', current_date + greatest(1, v_valid_days)
  );
end;
$$;

create or replace function public.create_sav_repair(
  _customer_name text,
  _phone text,
  _email text,
  _product_name text,
  _issue_description text,
  _order_id uuid default null,
  _product_id uuid default null,
  _serial_number text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.normalize_phone(_phone);
  v_num text;
  v_id uuid;
  v_target_days int := 7;
begin
  if coalesce(length(btrim(_customer_name)), 0) < 2 then raise exception 'invalid_name'; end if;
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if coalesce(length(btrim(_issue_description)), 0) < 5 then raise exception 'invalid_issue'; end if;
  if length(_issue_description) > 2000 or coalesce(length(btrim(_product_name)), 0) < 2 then raise exception 'invalid_issue'; end if;
  if not coalesce((select (value->>'enabled')::boolean from public.app_settings where key = 'features.sav_warranty'), false) then
    raise exception 'feature_disabled';
  end if;
  if not public.rate_limit_hit('form:sav:' || v_phone, 5, 3600)
     or not public.rate_limit_hit('form:sav:all', 200, 3600) then
    raise exception 'too_many_requests';
  end if;
  -- An order can only be linked by someone who knows its phone number.
  if _order_id is not null and not exists (
    select 1 from public.orders where id = _order_id and public.normalize_phone(phone) = v_phone
  ) then
    raise exception 'order_not_found';
  end if;

  select coalesce((value->>'target_repair_days')::int, 7) into v_target_days
  from public.app_settings where key = 'features.sav_warranty';

  v_num := 'SAV-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.sav_ref_seq')::text, 5, '0');
  insert into public.sav_repairs (
    ticket_number, user_id, order_id, product_id, product_name, serial_number,
    customer_name, phone, email, issue_description, target_date
  ) values (
    v_num, auth.uid(), _order_id, _product_id, btrim(_product_name),
    nullif(btrim(coalesce(_serial_number, '')), ''),
    btrim(_customer_name), v_phone, nullif(btrim(coalesce(_email, '')), ''),
    btrim(_issue_description), current_date + greatest(1, v_target_days)
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'ticket_number', v_num,
    'status', 'received',
    'target_date', current_date + greatest(1, v_target_days)
  );
end;
$$;

create or replace function public.track_sav_repair(_ticket_number text, _phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.normalize_phone(_phone);
  v_row public.sav_repairs%rowtype;
begin
  if v_phone is null then return null; end if;
  if not public.rate_limit_hit('track:sav:' || v_phone, 20, 3600) then raise exception 'too_many_requests'; end if;
  select * into v_row from public.sav_repairs
   where upper(ticket_number) = upper(btrim(_ticket_number))
     and phone = v_phone;
  if not found then return null; end if;
  return jsonb_build_object(
    'ticket_number', v_row.ticket_number,
    'product_name', v_row.product_name,
    'status', v_row.status,
    'under_warranty', v_row.under_warranty,
    'target_date', v_row.target_date,
    'technician_notes', v_row.technician_notes,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;

-- =====================================================================
-- Bug 2 (F-55): a quote becomes an order at the quoted price, for the quote's customer.
-- =====================================================================
create or replace function public.convert_quote_to_order(_quote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q public.customer_quotes%rowtype;
  v_staff boolean := public.is_admin() or public.has_staff_permission('orders.manage');
  v_items jsonb;
  v_res jsonb;
  v_order_id uuid;
  v_o record;
  v_extra numeric(12,3);
begin
  select * into v_q from public.customer_quotes where id = _quote_id for update;
  if not found then raise exception 'quote_not_found'; end if;
  -- Staff convert any quote; a customer only converts a quote the shop has sent back to them.
  if not (v_staff or (auth.uid() is not null and v_q.user_id = auth.uid() and v_q.status in ('sent', 'accepted'))) then
    raise exception 'forbidden';
  end if;
  if v_q.status = 'converted' and v_q.converted_order_id is not null then
    return public._order_result(v_q.converted_order_id);
  end if;
  if v_q.status in ('rejected', 'expired') or v_q.valid_until < current_date then
    raise exception 'quote_expired';
  end if;

  select jsonb_agg(jsonb_build_object('variant_id', e->>'variant_id', 'quantity', (e->>'quantity')::int))
    into v_items
    from jsonb_array_elements(v_q.items) e;

  -- Stock, delivery fee and stamp duty stay checked by create_order; the phone was checked with the quote.
  perform set_config('greenshop.quote_conversion', 'on', true);
  v_res := public.create_order(
    _customer_name => v_q.customer_name,
    _phone => v_q.phone,
    _city => v_q.city,
    _address => case when length(v_q.address) < 5 then v_q.address || ' - Tunis' else v_q.address end,
    _instructions => 'Converti depuis devis ' || v_q.quote_number,
    _email => v_q.email
  , _items => v_items
  );
  perform set_config('greenshop.quote_conversion', 'off', true);
  v_order_id := (v_res->>'order_id')::uuid;

  -- The quoted prices win when they are lower than today's prices, plus any discount granted on the quote.
  select subtotal, discount_total, total into v_o from public.orders where id = v_order_id;
  v_extra := least(
    greatest(0, v_o.subtotal - v_o.discount_total),
    greatest(0, v_o.subtotal - v_q.subtotal_tnd) + greatest(0, v_q.discount_tnd)
  );
  update public.orders
     set user_id = v_q.user_id,
         discount_total = discount_total + v_extra,
         total = greatest(0, total - v_extra)
   where id = v_order_id;
  if v_extra > 0 then
    update public.seller_order_groups
       set discount_total = discount_total + v_extra,
           net_amount = net_amount - v_extra
     where order_id = v_order_id and seller_id is null;
  end if;

  update public.customer_quotes
     set status = 'converted',
         converted_order_id = v_order_id,
         updated_at = now()
   where id = _quote_id;

  return public._order_result(v_order_id);
end;
$$;
revoke all on function public.convert_quote_to_order(uuid) from public;
grant execute on function public.convert_quote_to_order(uuid) to authenticated;

-- Quotes and repairs are handled by the order and customer service roles, not by every staff role.
drop policy if exists "Staff update quotes" on public.customer_quotes;
create policy "Staff update quotes" on public.customer_quotes
  for update to authenticated
  using (public.is_admin() or public.has_staff_permission('orders.manage'))
  with check (public.is_admin() or public.has_staff_permission('orders.manage'));

-- =====================================================================
-- Bug 3 (F-31 / F-50): minimum price policy from the configuration centre.
-- Default (PRD): from 500 DT, a price under cost + 15 % is blocked until an administrator sets it;
-- below 500 DT it is only reported (Audit Total and Finances).
-- =====================================================================
update public.app_settings
   set default_value = jsonb_set(default_value, '{mode}', '"block"')
 where key = 'pricing.floor_policy';
update public.app_settings
   set value = jsonb_set(value, '{mode}', '"block"')
 where key = 'pricing.floor_policy' and value->>'mode' = 'alert';

-- Keep the Finances margin and the configuration centre on one value.
update public.app_settings a
   set value = jsonb_set(a.value, '{min_margin_pct}', to_jsonb(s.margin_pct))
  from public.price_floor_settings s
 where a.key = 'pricing.floor_policy' and s.margin_pct > 0;
update public.price_floor_settings s
   set margin_pct = coalesce((select (value->>'min_margin_pct')::numeric from public.app_settings where key = 'pricing.floor_policy'), s.margin_pct),
       updated_at = now();

create or replace function public._trg_sync_price_floor_from_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if new.key = 'pricing.floor_policy' and new.value->>'min_margin_pct' is not null then
    update public.price_floor_settings
       set margin_pct = least(500, greatest(0, (new.value->>'min_margin_pct')::numeric)), updated_at = now();
  end if;
  return new;
end $$;
revoke all on function public._trg_sync_price_floor_from_settings() from public, anon, authenticated;
drop trigger if exists trg_sync_price_floor_from_settings on public.app_settings;
create trigger trg_sync_price_floor_from_settings after update of value on public.app_settings
  for each row execute function public._trg_sync_price_floor_from_settings();

create or replace function public._trg_sync_settings_from_price_floor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  update public.app_settings
     set value = jsonb_set(value, '{min_margin_pct}', to_jsonb(new.margin_pct)), updated_at = now()
   where key = 'pricing.floor_policy';
  insert into public.app_settings_audit (setting_key, domain, old_value, new_value, changed_by, reason)
  select 'pricing.floor_policy', 'commerce', jsonb_build_object('min_margin_pct', old.margin_pct),
         jsonb_build_object('min_margin_pct', new.margin_pct), auth.uid(), 'Modifié depuis Finances'
  where old.margin_pct is distinct from new.margin_pct;
  return new;
end $$;
revoke all on function public._trg_sync_settings_from_price_floor() from public, anon, authenticated;
drop trigger if exists trg_sync_settings_from_price_floor on public.price_floor_settings;
create trigger trg_sync_settings_from_price_floor after update of margin_pct on public.price_floor_settings
  for each row execute function public._trg_sync_settings_from_price_floor();

create or replace function public._trg_enforce_price_floor()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_policy jsonb;
  v_cost numeric(12,3);
  v_price numeric(12,3) := coalesce(new.promo_price, new.price);
  v_floor numeric(12,3);
begin
  if tg_op = 'UPDATE' and new.price is not distinct from old.price
     and new.promo_price is not distinct from old.promo_price then
    return new;
  end if;
  -- The administrator is the validation step of the policy.
  if public.is_admin() or auth.uid() is null then return new; end if;
  select value into v_policy from public.app_settings where key = 'pricing.floor_policy';
  if coalesce(v_policy->>'mode', 'alert') <> 'block' then return new; end if;
  if v_price < coalesce((v_policy->>'trigger_amount_tnd')::numeric, 500) then return new; end if;
  select cost into v_cost from public.variant_costs where variant_id = new.id;
  if coalesce(v_cost, 0) <= 0 then return new; end if;
  v_floor := round(v_cost * (1 + greatest(0, coalesce((v_policy->>'min_margin_pct')::numeric, 0)) / 100), 3);
  if v_price < v_floor then
    raise exception 'price_below_floor' using
      detail = format('Prix %s DT sous le minimum %s DT : validation administrateur requise.', v_price, v_floor);
  end if;
  return new;
end $$;
revoke all on function public._trg_enforce_price_floor() from public, anon, authenticated;
drop trigger if exists trg_enforce_price_floor on public.product_variants;
create trigger trg_enforce_price_floor before insert or update of price, promo_price on public.product_variants
  for each row execute function public._trg_enforce_price_floor();
