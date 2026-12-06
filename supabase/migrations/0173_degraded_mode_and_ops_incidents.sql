-- =====================================================================
-- 0173: Point 3 (Degraded mode enforcement in create_order & public check)
--     & Point 6 (raise_ops_incident + all 5 automatic incident sources)
-- =====================================================================

-- 1) Configurable ops.incidents settings in app_settings (F-50)
insert into public.app_settings(key, domain, value, default_value, is_public, required_permission)
values (
  'ops.incidents',
  'technologie',
  '{
    "auto_resolve": true,
    "sources": {
      "carrier_failure": { "enabled": true, "severity": "high" },
      "ai_budget": { "enabled": true, "severity": "medium" },
      "stock_mismatch": { "enabled": true, "severity": "high" },
      "daily_ops_cron": { "enabled": true, "severity": "critical" },
      "expired_pickup": { "enabled": true, "severity": "medium" }
    }
  }'::jsonb,
  '{
    "auto_resolve": true,
    "sources": {
      "carrier_failure": { "enabled": true, "severity": "high" },
      "ai_budget": { "enabled": true, "severity": "medium" },
      "stock_mismatch": { "enabled": true, "severity": "high" },
      "daily_ops_cron": { "enabled": true, "severity": "critical" },
      "expired_pickup": { "enabled": true, "severity": "medium" }
    }
  }'::jsonb,
  false,
  'settings.manage'
)
on conflict (key) do nothing;

-- 2) Public helper returning currently degraded connector codes (for cart/AI fallbacks)
create or replace function public.get_degraded_connectors()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(connector_code order by connector_code), '{}'::text[])
    from public.connector_health_checks
   where degraded_mode = true;
$$;
revoke all on function public.get_degraded_connectors() from public;
grant execute on function public.get_degraded_connectors() to anon, authenticated, service_role;

-- 3) Point 6: raise_ops_incident (service/admin/internal trigger only) with source config & deduplication
create or replace function public.raise_ops_incident(
  _category text,
  _severity text,
  _title text,
  _details jsonb default '{}'::jsonb,
  _dedupe_key text default null,
  _source_key text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_src jsonb;
  v_sev text := coalesce(nullif(btrim(_severity), ''), 'medium');
  v_id uuid;
begin
  -- Service role (auth.uid() is null) or admin or internal trigger
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select value into v_cfg from public.app_settings where key = 'ops.incidents';
  if _source_key is not null and v_cfg is not null and (v_cfg->'sources'->_source_key) is not null then
    v_src := v_cfg->'sources'->_source_key;
    if coalesce((v_src->>'enabled')::boolean, true) = false then
      return null;
    end if;
    if nullif(btrim(coalesce(v_src->>'severity', '')), '') is not null then
      v_sev := v_src->>'severity';
    end if;
  end if;

  if v_sev not in ('low', 'medium', 'high', 'critical') then
    v_sev := 'medium';
  end if;

  if _dedupe_key is not null and length(btrim(_dedupe_key)) > 0 then
    insert into public.ops_incidents(severity, category, title, details, status, dedupe_key)
    values (v_sev, coalesce(nullif(btrim(_category), ''), 'operations'), _title, coalesce(_details, '{}'::jsonb), 'open', btrim(_dedupe_key))
    on conflict (dedupe_key) where status <> 'resolved' and dedupe_key is not null do update
      set severity = excluded.severity,
          title = excluded.title,
          details = excluded.details
    returning id into v_id;
  else
    insert into public.ops_incidents(severity, category, title, details, status)
    values (v_sev, coalesce(nullif(btrim(_category), ''), 'operations'), _title, coalesce(_details, '{}'::jsonb), 'open')
    returning id into v_id;
  end if;

  return v_id;
end;
$$;
revoke all on function public.raise_ops_incident(text, text, text, jsonb, text, text) from public;
grant execute on function public.raise_ops_incident(text, text, text, jsonb, text, text) to authenticated, service_role;

-- 4) Auto-resolve helper when cause disappears (respects ops.incidents.auto_resolve)
create or replace function public.resolve_ops_incident_by_key(_dedupe_key text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_count int := 0;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'forbidden';
  end if;
  select value into v_cfg from public.app_settings where key = 'ops.incidents';
  if coalesce((v_cfg->>'auto_resolve')::boolean, true) = false then
    return 0;
  end if;
  update public.ops_incidents
     set status = 'resolved',
         resolved_at = now()
   where dedupe_key = btrim(_dedupe_key)
     and status <> 'resolved';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.resolve_ops_incident_by_key(text) from public;
grant execute on function public.resolve_ops_incident_by_key(text) to authenticated, service_role;

-- 5) Source 1: Trigger on carrier_sync_failures -> automatic deduped ops incident
create or replace function public._trg_carrier_failure_ops_incident()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider text := coalesce(nullif(btrim(new.carrier_code), ''), 'carrier');
  v_key text := 'carrier:' || lower(v_provider) || ':' || to_char(now() at time zone 'UTC', 'YYYY-MM-DD');
begin
  perform public.raise_ops_incident(
    'carrier',
    'high',
    'Échec d''envoi transporteur : ' || v_provider,
    jsonb_build_object(
      'failure_id', new.id,
      'order_id', new.order_id,
      'carrier_code', v_provider,
      'operation', new.operation,
      'error', new.error_message
    ),
    v_key,
    'carrier_failure'
  );
  return new;
end;
$$;
revoke all on function public._trg_carrier_failure_ops_incident() from public, anon, authenticated;

drop trigger if exists trg_carrier_failure_ops_incident on public.carrier_sync_failures;
create trigger trg_carrier_failure_ops_incident
  after insert on public.carrier_sync_failures
  for each row execute function public._trg_carrier_failure_ops_incident();

-- 6) Sources 3 & 5: Daily ops check for stock mismatch / negative stock and unhandled expired pickups
create or replace function public.check_ops_stock_and_pickup_incidents()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_neg_inv int := 0;
  v_wh_drift int := 0;
  v_exp_pickups int := 0;
  v_stock_inc uuid := null;
  v_pickup_inc uuid := null;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select count(*)::int into v_neg_inv
    from public.inventory
   where available < 0;

  with batch_sums as (
    select warehouse_id, variant_id, coalesce(sum(quantity_remaining), 0)::int as batch_qty
      from public.stock_batches
     where warehouse_id is not null
     group by warehouse_id, variant_id
  )
  select count(*)::int into v_wh_drift
    from public.warehouse_stock ws
    full outer join batch_sums bs
      on bs.warehouse_id = ws.warehouse_id and bs.variant_id = ws.variant_id
   where coalesce(ws.quantity, 0) <> coalesce(bs.batch_qty, 0);

  if v_neg_inv > 0 or v_wh_drift > 0 then
    v_stock_inc := public.raise_ops_incident(
      'inventory',
      'high',
      'Anomalie de stock détectée (négatif ou écart lots/entrepôt)',
      jsonb_build_object('negative_inventory_count', v_neg_inv, 'warehouse_batch_drift_count', v_wh_drift),
      'stock:mismatch',
      'stock_mismatch'
    );
  else
    perform public.resolve_ops_incident_by_key('stock:mismatch');
  end if;

  select count(*)::int into v_exp_pickups
    from public.orders
   where pickup_warehouse_id is not null
     and pickup_expires_at is not null
     and pickup_expires_at < now()
     and status not in ('delivered', 'cancelled', 'returned');

  if v_exp_pickups > 0 then
    v_pickup_inc := public.raise_ops_incident(
      'pickup',
      'medium',
      format('%s commande(s) retrait en magasin expirée(s) non traitée(s)', v_exp_pickups),
      jsonb_build_object('expired_pickup_count', v_exp_pickups),
      'pickup:expired',
      'expired_pickup'
    );
  else
    perform public.resolve_ops_incident_by_key('pickup:expired');
  end if;

  return jsonb_build_object(
    'negative_inventory', v_neg_inv,
    'warehouse_drift', v_wh_drift,
    'expired_pickups', v_exp_pickups,
    'stock_incident_id', v_stock_inc,
    'pickup_incident_id', v_pickup_inc
  );
end;
$$;
revoke all on function public.check_ops_stock_and_pickup_incidents() from public;
grant execute on function public.check_ops_stock_and_pickup_incidents() to authenticated, service_role;

-- 7) Point 3: Redefine create_order (from 0171) to reject online payment when connector is in degraded_mode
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
  v_wh_avail integer := 0;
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
  v_bid uuid;
  v_bundle public.product_bundles%rowtype;
  v_pack_count integer;
  v_mismatch boolean;
  v_bundle_target numeric(12,3);
  v_bundle_cost numeric(12,3);
  v_bundle_floor numeric(12,3);
  v_floor_policy jsonb;
  v_stack_bundles boolean := false;
BEGIN
  SELECT value INTO v_loyalty FROM public.app_settings WHERE key = 'loyalty.rules';
  v_step := greatest(1, coalesce((v_loyalty->>'redeem_step_points')::int, 100));
  v_step_value := greatest(0, coalesce((v_loyalty->>'redeem_value_tnd')::numeric, 10));
  SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN (value #>> '{}')::int END
    INTO v_max_qty FROM public.app_settings WHERE key = 'cart.max_line_qty';
  v_max_qty := CASE WHEN v_quote_conv THEN 500 ELSE least(500, greatest(1, coalesce(v_max_qty, 20))) END;
  SELECT coalesce((value #>> '{}')::boolean, false)
    INTO v_stack_bundles FROM public.app_settings WHERE key = 'promotions.stack_with_bundles';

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
    -- Point 3: Refuse online payment server-side when connector is in degraded_mode
    IF EXISTS (
      SELECT 1 FROM public.connector_health_checks
      WHERE connector_code IN ('online_payment', v_pay_method)
        AND degraded_mode = true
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

  SELECT md5(string_agg(variant_id || ':' || bundle_id || ':' || qty, ',' ORDER BY variant_id, bundle_id))
    INTO v_sig
  FROM (
    SELECT (e->>'variant_id') AS variant_id,
           coalesce(nullif(btrim(e->>'bundle_id'), ''), '-') AS bundle_id,
           sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1, 2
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
    status, payment_method, pickup_warehouse_id, pickup_wh_reserved,
    stock_state, idempotency_key, items_signature, locale
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, (_pickup_warehouse_id IS NOT NULL),
    'reserved', _idempotency_key, v_sig, v_locale
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id,
           nullif(btrim(e->>'bundle_id'), '')::uuid AS bundle_id,
           sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1, 2
    ORDER BY 1, 2 NULLS FIRST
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

    IF _pickup_warehouse_id IS NOT NULL THEN
      SELECT greatest(0, quantity - reserved)
        INTO v_wh_avail
        FROM public.warehouse_stock
       WHERE warehouse_id = _pickup_warehouse_id AND variant_id = r.variant_id
         FOR UPDATE;
      IF NOT FOUND OR coalesce(v_wh_avail, 0) < r.qty THEN
        RAISE EXCEPTION 'insufficient_stock_at_pickup';
      END IF;
      UPDATE public.warehouse_stock
         SET reserved = reserved + r.qty,
             updated_at = now()
       WHERE warehouse_id = _pickup_warehouse_id AND variant_id = r.variant_id;
    END IF;

    PERFORM public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);

    IF v_has_b2b AND NOT v_quote_conv AND r.bundle_id IS NULL THEN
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
      unit_price, unit_cost, quantity, line_total, seller_id, bundle_id
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image,
      v_unit, v_var.cost, r.qty, v_unit * r.qty, v_var.seller_id, r.bundle_id
    );

    IF v_var.seller_id IS NOT NULL THEN v_has_seller := true; END IF;
    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN RAISE EXCEPTION 'invalid_items'; END IF;

  SELECT value INTO v_floor_policy FROM public.app_settings WHERE key = 'pricing.floor_policy';

  FOR v_bid IN
    SELECT DISTINCT oi.bundle_id
      FROM public.order_items oi
     WHERE oi.order_id = v_order_id AND oi.bundle_id IS NOT NULL
     ORDER BY oi.bundle_id
  LOOP
    SELECT * INTO v_bundle
      FROM public.product_bundles
     WHERE id = v_bid
       AND is_active = true
       AND (starts_at IS NULL OR starts_at <= now())
       AND (ends_at IS NULL OR ends_at >= now());
    IF NOT FOUND OR coalesce(array_length(v_bundle.product_ids, 1), 0) = 0 THEN
      RAISE EXCEPTION 'invalid_bundle';
    END IF;

    WITH expected AS (
      SELECT pid AS product_id, count(*)::int AS req_qty
        FROM unnest(v_bundle.product_ids) AS pid
       GROUP BY pid
    ),
    actual AS (
      SELECT oi.product_id, sum(oi.quantity)::int AS act_qty
        FROM public.order_items oi
       WHERE oi.order_id = v_order_id AND oi.bundle_id = v_bid
       GROUP BY oi.product_id
    ),
    joined AS (
      SELECT coalesce(e.product_id, a.product_id) AS product_id,
             e.req_qty,
             a.act_qty
        FROM expected e
        FULL OUTER JOIN actual a ON a.product_id = e.product_id
    )
    SELECT
      bool_or(req_qty IS NULL OR act_qty IS NULL OR act_qty < req_qty OR (act_qty % req_qty) <> 0)
        OR count(DISTINCT (act_qty / nullif(req_qty, 0))) <> 1,
      min(act_qty / nullif(req_qty, 0))
      INTO v_mismatch, v_pack_count
      FROM joined;

    IF coalesce(v_mismatch, true) OR coalesce(v_pack_count, 0) < 1 THEN
      RAISE EXCEPTION 'invalid_bundle';
    END IF;

    v_bundle_target := round(v_bundle.bundle_price_tnd * v_pack_count, 3);

    SELECT coalesce(sum(oi.unit_cost * oi.quantity), 0)
      INTO v_bundle_cost
      FROM public.order_items oi
     WHERE oi.order_id = v_order_id AND oi.bundle_id = v_bid;

    IF v_bundle_cost > 0 THEN
      v_bundle_floor := round(
        v_bundle_cost * (1 + greatest(0, coalesce((v_floor_policy->>'min_margin_pct')::numeric, 0)) / 100.0),
        3
      );
      IF v_bundle_target < v_bundle_floor THEN
        IF coalesce(v_floor_policy->>'mode', 'alert') = 'block' THEN
          RAISE EXCEPTION 'price_below_floor' using
            detail = format('Pack %s : %s DT sous le minimum %s DT.', v_bundle.name_fr, v_bundle_target, v_bundle_floor);
        ELSE
          INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, details)
          VALUES (
            v_uid,
            'bundle_price_below_floor',
            'product_bundles',
            v_bid::text,
            jsonb_build_object(
              'order_id', v_order_id,
              'bundle_price', v_bundle_target,
              'floor_price', v_bundle_floor
            )
          );
        END IF;
      END IF;
    END IF;

    WITH base AS (
      SELECT oi.id, oi.quantity, oi.line_total AS normal_total
        FROM public.order_items oi
       WHERE oi.order_id = v_order_id AND oi.bundle_id = v_bid
    ),
    shares AS (
      SELECT id,
             quantity,
             round(v_bundle_target * normal_total / nullif(sum(normal_total) over (), 0), 3) AS share,
             row_number() over (order by id) AS rn,
             count(*) over () AS cnt
        FROM base
    ),
    calc AS (
      SELECT id,
             quantity,
             greatest(
               0,
               CASE WHEN rn = cnt
                    THEN v_bundle_target - coalesce(sum(share) over (order by rn rows between unbounded preceding and 1 preceding), 0)
                    ELSE share END
             ) AS new_line_total
        FROM shares
    )
    UPDATE public.order_items oi
       SET line_total = calc.new_line_total,
           unit_price = round(calc.new_line_total / nullif(calc.quantity, 0), 3)
      FROM calc
     WHERE oi.id = calc.id;
  END LOOP;

  SELECT coalesce(sum(oi.line_total), 0)
    INTO v_subtotal
    FROM public.order_items oi
   WHERE oi.order_id = v_order_id;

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
     WHERE oi.order_id = v_order_id
       AND public._promo_covers(v_promo, oi.product_id)
       AND (v_stack_bundles OR oi.bundle_id IS NULL);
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
