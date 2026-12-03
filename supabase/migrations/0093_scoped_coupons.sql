-- 0093: coupons limited to a category or to products, and a per-customer limit (cahier des
-- charges §10). One code per order stays the combination rule. create_order is the 0050 version
-- with only the coupon and discount-spreading blocks changed.

-- Two dead overloads with no execute grant made calls with few arguments ambiguous (admin draft
-- orders failed with "function is not unique").
drop function if exists public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text);
drop function if exists public._create_order_legacy_unused(text, text, text, text, text, text, jsonb, text, boolean);

alter table public.promotions
  add column if not exists category_id uuid references public.categories(id) on delete restrict,
  add column if not exists product_ids uuid[] check (product_ids is null or cardinality(product_ids) between 1 and 500),
  add column if not exists max_uses_per_customer integer check (max_uses_per_customer > 0);

-- A coupon without scope covers everything; a category covers its sub-categories.
create or replace function public._promo_covers(_promo public.promotions, _product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive tree as (
    select id from public.categories where id = _promo.category_id
    union
    select c.id from public.categories c join tree t on c.parent_id = t.id
  )
  select (_promo.product_ids is null or _product_id = any(_promo.product_ids))
     and (_promo.category_id is null
          or exists (select 1 from public.products p join tree t on t.id = p.category_id where p.id = _product_id))
$$;
revoke all on function public._promo_covers(public.promotions, uuid) from public, anon, authenticated;

-- Adds _amount to the line discounts, in proportion to what each line still costs, limited to the
-- lines a coupon covers when _promo_id is given. Refunds and commissions read these amounts.
create or replace function public._spread_discount(_order_id uuid, _amount numeric, _promo_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  with promo as (select p from public.promotions p where p.id = _promo_id),
  base as (
    select oi.id, oi.line_total - oi.discount_amount as rest
    from public.order_items oi
    where oi.order_id = _order_id and oi.line_total > oi.discount_amount
      and (_promo_id is null or public._promo_covers((select p from promo), oi.product_id))
  ),
  shares as (
    select id,
           round(_amount * rest / sum(rest) over (), 3) as d,
           row_number() over (order by id) as rn,
           count(*) over () as cnt
    from base
  ),
  calc as (
    select id,
           case when rn = cnt
                then _amount - coalesce(sum(d) over (order by rn rows between unbounded preceding and 1 preceding), 0)
                else d end as d
    from shares
  )
  update public.order_items oi
     set discount_amount = oi.discount_amount + greatest(calc.d, 0)
    from calc
   where oi.id = calc.id and _amount > 0
$$;
revoke all on function public._spread_discount(uuid, numeric, uuid) from public, anon, authenticated;

-- Cart preview computed from current server prices.
create or replace function public.check_promo_items(_code text, _items jsonb)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare v public.promotions; v_subtotal numeric(12,3); v_eligible numeric(12,3);
begin
  if jsonb_typeof(_items) is distinct from 'array' or jsonb_array_length(_items) > 100 then
    raise exception 'invalid_items';
  end if;
  select * into v from public.promotions
   where code = upper(trim(_code)) and is_active
     and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
     and (max_uses is null or used_count < max_uses);
  if not found then return jsonb_build_object('valid', false, 'error', 'invalid_promo'); end if;
  select coalesce(sum(coalesce(pv.promo_price, pv.price) * least(greatest((e ->> 'quantity')::int, 0), 100)), 0),
         coalesce(sum(coalesce(pv.promo_price, pv.price) * least(greatest((e ->> 'quantity')::int, 0), 100))
                    filter (where public._promo_covers(v, pv.product_id)), 0)
    into v_subtotal, v_eligible
    from jsonb_array_elements(_items) e
    join public.product_variants pv on pv.id = (e ->> 'variant_id')::uuid;
  if v_subtotal < v.min_order_amount then
    return jsonb_build_object('valid', false, 'error', 'promo_min_not_met', 'min', v.min_order_amount);
  end if;
  if v_eligible <= 0 then return jsonb_build_object('valid', false, 'error', 'promo_not_applicable'); end if;
  return jsonb_build_object('valid', true, 'code', v.code, 'discount',
    case when v.type = 'percent' then round(v_eligible * v.value / 100, 3) else least(v.value, v_eligible) end);
end;
$$;
revoke all on function public.check_promo_items(text, jsonb) from public;
grant execute on function public.check_promo_items(text, jsonb) to anon, authenticated;

-- The old subtotal-only preview cannot judge a limited coupon: it says so.
create or replace function public.check_promo(_code text, _subtotal numeric)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.promotions; v_discount numeric(12,3);
begin
  select * into v from public.promotions
   where code = upper(trim(_code)) and is_active
     and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
     and (max_uses is null or used_count < max_uses);
  if not found then return jsonb_build_object('valid', false, 'error', 'invalid_promo'); end if;
  if v.category_id is not null or v.product_ids is not null then
    return jsonb_build_object('valid', false, 'error', 'promo_not_applicable');
  end if;
  if _subtotal < v.min_order_amount then return jsonb_build_object('valid', false, 'error', 'promo_min_not_met', 'min', v.min_order_amount); end if;
  v_discount := case when v.type = 'percent' then round(_subtotal * v.value / 100, 3) else least(v.value, _subtotal) end;
  return jsonb_build_object('valid', true, 'code', v.code, 'discount', v_discount);
end $$;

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
  _otp_token uuid default null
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
  v_wh public.warehouses;
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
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
BEGIN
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
  IF coalesce(v_settings.require_phone_otp, false) THEN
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
    status, payment_method, pickup_warehouse_id, stock_state, idempotency_key, items_signature
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, 'reserved', _idempotency_key, v_sig
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1 ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty < 1 OR r.qty > 100 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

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

  -- Loyalty points: 100 points = 10 DT, capped to what is left to pay on the goods.
  IF coalesce(_loyalty_points, 0) > 0 THEN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'loyalty_login_required'; END IF;
    v_blocks := floor(_loyalty_points / 100.0);
    IF v_blocks < 1 THEN RAISE EXCEPTION 'loyalty_min_points'; END IF;
    SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_uid FOR UPDATE;
    IF NOT FOUND OR v_acc.points_balance < v_blocks * 100 THEN RAISE EXCEPTION 'loyalty_insufficient'; END IF;
    v_loy := least(v_blocks * 10.000, v_subtotal - v_discount);
    v_pts := ceil(v_loy * 10)::int;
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
    v_quote := public.quote_delivery(trim(_city), v_subtotal - v_discount, _delegation);
    v_fee := (v_quote->>'fee')::numeric;
    v_zone := nullif(v_quote->>'zone_id', '')::uuid;
  END IF;

  -- Gift card: settles part (or all) of what remains to pay, never more.
  v_pre_gift := v_subtotal - v_discount + v_fee;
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
    total = v_subtotal - v_discount + v_fee - v_gift,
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
