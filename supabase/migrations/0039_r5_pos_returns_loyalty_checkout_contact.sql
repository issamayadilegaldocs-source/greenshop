-- ============================================================================
-- 0039_r5_pos_returns_loyalty_checkout_contact.sql
-- R5 Root-Cause Fixes:
--   A) Schema constraints & RBAC RLS alignment (payment_method, pickup_warehouse_id, returns.user_id nullable, finances.view)
--   B) POS create_pos_sale (stock_state='consumed', payment_method check, dedupe_key, _move_stock, status history)
--   C) Returns (admin_create_return, staff request_return, process_return net reversal, direct delivered->returned restock & backfill)
--   D) Loyalty (collision-free referral code, order delivery accrual & return reversal trigger + backfill)
--   E) Contact inquiry SECURITY DEFINER RPC (submit_contact_inquiry)
--   F) create_order extension (_pickup_warehouse_id 0 DT delivery, _payment_method, authoritative items/totals return)
-- ============================================================================

-- ============================================================================
-- A) Schema, Constraints & RBAC RLS Fixes
-- ============================================================================
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('cod', 'pos_cash', 'pos_card', 'konnect', 'flouci', 'paymee', 'clictopay'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_pickup_warehouse
  ON public.orders (pickup_warehouse_id)
  WHERE pickup_warehouse_id IS NOT NULL;

ALTER TABLE public.returns ALTER COLUMN user_id DROP NOT NULL;

DROP POLICY IF EXISTS "operating_expenses_finance_all" ON public.operating_expenses;
CREATE POLICY "operating_expenses_finance_all"
  ON public.operating_expenses FOR ALL TO authenticated
  USING (public.is_admin() OR public.has_permission('finances.view'))
  WITH CHECK (public.is_admin() OR public.has_permission('finances.manage'));

DROP POLICY IF EXISTS "tax_settings_finance_all" ON public.tax_settings;
CREATE POLICY "tax_settings_finance_all"
  ON public.tax_settings FOR ALL TO authenticated
  USING (public.is_admin() OR public.has_permission('finances.view'))
  WITH CHECK (public.is_admin() OR public.has_permission('finances.manage'));

DROP POLICY IF EXISTS "Admins read finance" ON public.finance_entries;
CREATE POLICY "Admins read finance"
  ON public.finance_entries FOR SELECT TO authenticated
  USING (public.is_admin() OR public.has_permission('finances.view'));

-- ============================================================================
-- B) Item #1: Atomic POS Sale RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_pos_sale(
  _customer_name text default 'Client Comptoir',
  _phone text default '00000000',
  _city text default 'Tunis',
  _payment_method text default 'pos_cash',
  _items jsonb default '[]'::jsonb,
  _note text default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid;
  v_ref text;
  v_pay_method text;
  r record;
  v_var record;
  v_unit_price numeric(12,3);
  v_unit_cost numeric(12,3);
  v_line_total numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_total_cogs numeric(12,3) := 0;
  v_lines int := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_pay_method := coalesce(nullif(btrim(_payment_method), ''), 'pos_cash');
  IF v_pay_method NOT IN ('pos_cash', 'pos_card') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  LOOP
    v_ref := 'POS-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 9000 + 1000))::int::text, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orders WHERE reference = v_ref);
  END LOOP;

  INSERT INTO public.orders (
    reference, customer_name, phone, city, address, instructions,
    status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total,
    stock_state, confirmed_at, shipped_at, delivered_at
  )
  VALUES (
    v_ref,
    coalesce(nullif(btrim(_customer_name), ''), 'Client Comptoir'),
    coalesce(nullif(btrim(_phone), ''), '00000000'),
    coalesce(nullif(btrim(_city), ''), 'Tunis'),
    'Vente Point de Vente (POS)',
    nullif(btrim(coalesce(_note, '')), ''),
    'delivered',
    'paid',
    v_pay_method,
    0, 0, 0, 0,
    'consumed',
    now(), now(), now()
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int)::int AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
    ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty <= 0 OR r.qty > 100 THEN
      RAISE EXCEPTION 'invalid_quantity';
    END IF;

    SELECT pv.id, pv.product_id, pv.sku, pv.price, pv.promo_price, pv.is_active, p.name_fr
    INTO v_var
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = r.variant_id;

    IF NOT FOUND OR NOT v_var.is_active THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    PERFORM public._move_stock(
      r.variant_id,
      'available',
      null,
      r.qty,
      'shipment',
      'Vente POS ' || v_ref,
      v_order_id,
      null,
      auth.uid()
    );

    SELECT coalesce(vc.cost, 0) INTO v_unit_cost
    FROM public.variant_costs vc
    WHERE vc.variant_id = r.variant_id;
    v_unit_cost := coalesce(v_unit_cost, 0);

    v_unit_price := coalesce(v_var.promo_price, v_var.price);
    v_line_total := round((v_unit_price * r.qty)::numeric, 3);

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, sku, quantity,
      unit_price, unit_cost, line_total
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.sku, r.qty,
      v_unit_price, v_unit_cost, v_line_total
    );

    v_subtotal := v_subtotal + v_line_total;
    v_total_cogs := v_total_cogs + round((v_unit_cost * r.qty)::numeric, 3);
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  UPDATE public.orders
  SET subtotal = v_subtotal, total = v_subtotal, updated_at = now()
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (v_order_id, null, 'delivered', 'Vente POS ' || v_ref || ' (' || v_pay_method || ')', auth.uid());

  INSERT INTO public.finance_entries (order_id, entry_type, amount, dedupe_key, note, created_by)
  VALUES
    (v_order_id, 'revenue', v_subtotal, 'revenue:' || v_order_id, 'Vente POS ' || v_ref, auth.uid()),
    (v_order_id, 'cash_collected', v_subtotal, 'cash:' || v_order_id, 'Encaissement POS ' || v_ref, auth.uid()),
    (v_order_id, 'cogs', v_total_cogs, 'cogs:' || v_order_id, 'COGS POS ' || v_ref, auth.uid())
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'reference', v_ref,
    'total', v_subtotal,
    'payment_method', v_pay_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_pos_sale(text, text, text, text, jsonb, text) FROM public;
GRANT EXECUTE ON FUNCTION public.create_pos_sale(text, text, text, text, jsonb, text) TO authenticated;

-- ============================================================================
-- C) Item #2: Returns SQL, Reversals & Direct Order Return Reconciliation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_create_return(
  _order_id uuid,
  _items jsonb,
  _reason text,
  _description text default null,
  _initial_status public.return_status default 'approved'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_return_id uuid;
  v_ref text;
  r record;
  v_oi public.order_items;
  v_already int;
  v_count int := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _initial_status NOT IN ('approved', 'received') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;
  IF coalesce(length(trim(_reason)), 0) < 2 OR length(_reason) > 200 THEN
    RAISE EXCEPTION 'invalid_reason';
  END IF;
  IF length(coalesce(_description, '')) > 2000 THEN
    RAISE EXCEPTION 'invalid_description';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'order_not_delivered';
  END IF;

  v_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
  INSERT INTO public.returns (reference, order_id, user_id, status, reason, description)
  VALUES (
    v_ref,
    _order_id,
    v_order.user_id,
    _initial_status,
    trim(_reason),
    nullif(trim(coalesce(_description, '')), '')
  )
  RETURNING id INTO v_return_id;

  FOR r IN
    SELECT (e->>'order_item_id')::uuid AS oid, sum((e->>'quantity')::int)::int AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  LOOP
    IF r.qty IS NULL OR r.qty <= 0 THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_oi FROM public.order_items WHERE id = r.oid AND order_id = _order_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_item';
    END IF;
    SELECT coalesce(sum(ri.quantity), 0) INTO v_already
    FROM public.return_items ri
    JOIN public.returns rt ON rt.id = ri.return_id
    WHERE ri.order_item_id = r.oid AND rt.status <> 'rejected';

    IF v_already + r.qty > v_oi.quantity THEN
      RAISE EXCEPTION 'quantity_exceeds_order';
    END IF;

    INSERT INTO public.return_items (return_id, order_item_id, variant_id, quantity)
    VALUES (v_return_id, r.oid, v_oi.variant_id, r.qty);
    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (v_return_id, null, _initial_status, 'Retour créé par l''équipe', auth.uid());

  IF v_order.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_order.user_id, 'Retour ' || v_ref, 'Statut : ' || _initial_status::text, '/my-returns');
  END IF;

  RETURN jsonb_build_object('return_id', v_return_id, 'reference', v_ref, 'status', _initial_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_return(uuid, jsonb, text, text, public.return_status) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_create_return(uuid, jsonb, text, text, public.return_status) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_return(
  _order_id uuid,
  _items jsonb,
  _reason text,
  _description text default null,
  _photos text[] default array[]::text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_window int;
  v_return_id uuid;
  v_ref text;
  r record;
  v_oi public.order_items;
  v_already int;
  v_count int := 0;
  v_is_staff boolean := public.is_staff();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF coalesce(length(trim(_reason)), 0) < 2 OR length(_reason) > 200 THEN
    RAISE EXCEPTION 'invalid_reason';
  END IF;
  IF length(coalesce(_description, '')) > 2000 THEN
    RAISE EXCEPTION 'invalid_description';
  END IF;
  IF coalesce(array_length(_photos, 1), 0) > 6 THEN
    RAISE EXCEPTION 'too_many_photos';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR (NOT v_is_staff AND v_order.user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'order_not_delivered';
  END IF;

  IF NOT v_is_staff THEN
    SELECT return_window_days INTO v_window FROM public.store_settings WHERE id;
    IF v_order.delivered_at < now() - make_interval(days => v_window) THEN
      RAISE EXCEPTION 'return_window_expired';
    END IF;
  END IF;

  v_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
  INSERT INTO public.returns (reference, order_id, user_id, reason, description, photos)
  VALUES (
    v_ref,
    _order_id,
    v_order.user_id,
    trim(_reason),
    nullif(trim(coalesce(_description, '')), ''),
    coalesce(_photos, array[]::text[])
  )
  RETURNING id INTO v_return_id;

  FOR r IN
    SELECT (e->>'order_item_id')::uuid AS oid, sum((e->>'quantity')::int)::int AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  LOOP
    IF r.qty IS NULL OR r.qty <= 0 THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_oi FROM public.order_items WHERE id = r.oid AND order_id = _order_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_item';
    END IF;
    SELECT coalesce(sum(ri.quantity), 0) INTO v_already
    FROM public.return_items ri
    JOIN public.returns rt ON rt.id = ri.return_id
    WHERE ri.order_item_id = r.oid AND rt.status <> 'rejected';
    IF v_already + r.qty > v_oi.quantity THEN
      RAISE EXCEPTION 'quantity_exceeds_order';
    END IF;
    INSERT INTO public.return_items (return_id, order_item_id, variant_id, quantity)
    VALUES (v_return_id, r.oid, v_oi.variant_id, r.qty);
    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (v_return_id, null, 'requested', 'Demande de retour', auth.uid());

  RETURN jsonb_build_object('return_id', v_return_id, 'reference', v_ref);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_return(uuid, jsonb, text, text, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.request_return(uuid, jsonb, text, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_return_status(
  _return_id uuid,
  _status public.return_status,
  _note text default null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v public.returns;
  v_ok boolean;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  SELECT * INTO v FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;
  v_ok := CASE v.status
    WHEN 'requested' THEN _status IN ('approved', 'rejected')
    WHEN 'approved' THEN _status IN ('received', 'rejected')
    ELSE false
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'invalid_transition';
  END IF;

  UPDATE public.returns
  SET status = _status,
      admin_note = coalesce(nullif(trim(coalesce(_note, '')), ''), admin_note)
  WHERE id = _return_id;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (_return_id, v.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  IF v.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v.user_id, 'Retour ' || v.reference, 'Statut : ' || _status::text, '/my-returns');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_return_status(uuid, public.return_status, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_return_status(uuid, public.return_status, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.seller_update_return_status(
  _return_id uuid,
  _status public.return_status,
  _note text default null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := public.current_seller_id();
  v_ret public.returns;
  v_ok boolean;
  v_bad int;
BEGIN
  IF v_seller_id IS NULL THEN
    RAISE EXCEPTION 'not_a_seller';
  END IF;
  SELECT * INTO v_ret FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  SELECT count(*) INTO v_bad
  FROM public.return_items ri
  JOIN public.order_items oi ON oi.id = ri.order_item_id
  WHERE ri.return_id = _return_id AND oi.seller_id IS DISTINCT FROM v_seller_id;
  IF v_bad > 0 OR NOT EXISTS (SELECT 1 FROM public.return_items ri WHERE ri.return_id = _return_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_ok := CASE v_ret.status
    WHEN 'requested' THEN _status IN ('approved', 'rejected')
    WHEN 'approved' THEN _status IN ('received', 'rejected')
    ELSE false
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'invalid_transition';
  END IF;

  UPDATE public.returns
  SET status = _status,
      admin_note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), admin_note)
  WHERE id = _return_id;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (_return_id, v_ret.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  IF v_ret.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_ret.user_id, 'Retour ' || v_ret.reference, 'Statut : ' || _status::text, '/my-returns');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seller_update_return_status(uuid, public.return_status, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.seller_update_return_status(uuid, public.return_status, text) TO authenticated;

CREATE OR REPLACE FUNCTION public._finalize_direct_order_return(
  _order_id uuid,
  _group_id uuid default null,
  _note text default null,
  _actor uuid default null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_group public.seller_order_groups;
  v_stock_state public.stock_state;
  v_ret_id uuid;
  v_ret_ref text;
  v_ri_id uuid;
  v_rem_qty int;
  v_rem_rev numeric(12,3);
  v_rem_cogs numeric(12,3);
  v_comm_rev numeric(12,3);
  v_total_refund numeric(12,3) := 0;
  r record;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF _group_id IS NOT NULL THEN
    SELECT * INTO v_group FROM public.seller_order_groups WHERE id = _group_id FOR UPDATE;
    v_stock_state := v_group.stock_state;
  ELSE
    v_stock_state := v_order.stock_state;
  END IF;

  FOR r IN
    SELECT oi.*,
           oi.quantity - coalesce((
             SELECT sum(ri.quantity)
             FROM public.return_items ri
             JOIN public.returns rt ON rt.id = ri.return_id
             WHERE ri.order_item_id = oi.id AND rt.status = 'processed'
           ), 0) AS rem_qty
    FROM public.order_items oi
    WHERE oi.order_id = _order_id
      AND (_group_id IS NULL OR oi.seller_group_id = _group_id)
    ORDER BY oi.variant_id, oi.id
  LOOP
    v_rem_qty := coalesce(r.rem_qty, 0);
    IF v_rem_qty <= 0 THEN
      CONTINUE;
    END IF;

    IF v_ret_id IS NULL THEN
      v_ret_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
      INSERT INTO public.returns (
        reference, order_id, user_id, status, reason, admin_note,
        refund_amount, processed_at, processed_by
      )
      VALUES (
        v_ret_ref,
        _order_id,
        v_order.user_id,
        'processed',
        coalesce(nullif(left(trim(coalesce(_note, '')), 200), ''), 'Retour commande'),
        nullif(left(trim(coalesce(_note, '')), 2000), ''),
        0,
        now(),
        _actor
      )
      RETURNING id INTO v_ret_id;
    END IF;

    v_rem_rev := round(((r.line_total - r.discount_amount) * v_rem_qty / r.quantity)::numeric, 3);
    v_rem_cogs := round((r.unit_cost * v_rem_qty)::numeric, 3);

    INSERT INTO public.return_items (
      return_id, order_item_id, variant_id, quantity, condition, processed_at, loss_amount
    )
    VALUES (
      v_ret_id, r.id, r.variant_id, v_rem_qty, 'resalable', now(), 0
    )
    RETURNING id INTO v_ri_id;

    IF v_stock_state = 'consumed' THEN
      PERFORM public._move_stock(
        r.variant_id,
        null,
        'available',
        v_rem_qty,
        'return_restock',
        'Retour ' || v_ret_ref,
        _order_id,
        v_ret_id,
        _actor
      );
    END IF;

    IF r.seller_id IS NULL THEN
      INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
      VALUES
        ('return_revenue_reversal', v_rem_rev, _order_id, v_ret_id, r.variant_id, 'return_rev:' || v_ri_id, _actor),
        ('return_cogs_reversal', v_rem_cogs, _order_id, v_ret_id, r.variant_id, 'return_cogs:' || v_ri_id, _actor)
      ON CONFLICT (dedupe_key) DO NOTHING;
    ELSE
      v_comm_rev := round((r.commission_amount * v_rem_qty / r.quantity)::numeric, 3);
      IF v_comm_rev > 0 THEN
        INSERT INTO public.finance_entries (
          entry_type, amount, order_id, return_id, seller_id, seller_group_id, dedupe_key, created_by
        )
        VALUES (
          'commission_reversal', v_comm_rev, _order_id, v_ret_id, r.seller_id, r.seller_group_id,
          'commission_rev:' || v_ri_id, _actor
        )
        ON CONFLICT (dedupe_key) DO NOTHING;

        UPDATE public.seller_order_groups
        SET commission_reversed = commission_reversed + v_comm_rev
        WHERE id = r.seller_group_id;
      END IF;
    END IF;

    IF r.seller_group_id IS NOT NULL THEN
      UPDATE public.seller_order_groups
      SET refund_total = refund_total + v_rem_rev,
          net_amount = subtotal - discount_total - (refund_total + v_rem_rev)
                      - (commission_total - commission_reversed)
                      - CASE WHEN seller_id IS NULL THEN 0 ELSE commission_fixed END
      WHERE id = r.seller_group_id;
    END IF;

    v_total_refund := v_total_refund + v_rem_rev;
  END LOOP;

  IF v_ret_id IS NOT NULL THEN
    UPDATE public.returns
    SET refund_amount = v_total_refund
    WHERE id = v_ret_id;

    INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
    VALUES (
      v_ret_id,
      null,
      'processed',
      coalesce(nullif(left(trim(coalesce(_note, '')), 500), ''), 'Retour complet commande ' || v_order.reference),
      _actor
    );

    IF v_order.payment_status = 'paid' AND v_total_refund > 0 THEN
      INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, dedupe_key, created_by)
      VALUES ('refund', v_total_refund, _order_id, v_ret_id, 'refund:' || v_ret_id, _actor)
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._finalize_direct_order_return(uuid, uuid, text, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._apply_group_status(
  _group_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group public.seller_order_groups;
  v_order public.orders;
  r record;
  v_rev numeric(12,3);
  v_cogs numeric(12,3);
  v_disc numeric(12,3);
BEGIN
  SELECT * INTO v_group FROM public.seller_order_groups WHERE id = _group_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'seller_group_not_found'; END IF;
  IF v_group.status = _status THEN RAISE EXCEPTION 'same_status'; END IF;
  IF v_group.status IN ('cancelled', 'returned') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF v_group.status = 'delivered' AND _status <> 'returned' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF _status = 'returned' AND v_group.status <> 'delivered' THEN RAISE EXCEPTION 'invalid_transition'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_group.order_id;

  IF _status IN ('shipped', 'out_for_delivery', 'delivered') AND v_group.stock_state = 'reserved' THEN
    FOR r IN
      SELECT variant_id, sum(quantity)::int q
      FROM public.order_items
      WHERE seller_group_id = _group_id
      GROUP BY variant_id
      ORDER BY variant_id
    LOOP
      PERFORM public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, v_order.id, null, _actor);
    END LOOP;
    UPDATE public.seller_order_groups SET stock_state = 'consumed' WHERE id = _group_id;
    v_group.stock_state := 'consumed';
  END IF;

  IF _status = 'cancelled' THEN
    IF v_group.stock_state = 'reserved' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE seller_group_id = _group_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, v_order.id, null, _actor);
      END LOOP;
    ELSIF v_group.stock_state = 'consumed' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE seller_group_id = _group_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, v_order.id, null, _actor);
      END LOOP;
    END IF;
    UPDATE public.seller_order_groups SET stock_state = 'released' WHERE id = _group_id;
    v_group.stock_state := 'released';
  END IF;

  IF _status = 'returned' THEN
    PERFORM public._finalize_direct_order_return(v_order.id, _group_id, _note, _actor);
    UPDATE public.seller_order_groups SET stock_state = 'released' WHERE id = _group_id;
    v_group.stock_state := 'released';
  END IF;

  UPDATE public.seller_order_groups
  SET status = _status,
      delivered_at = CASE WHEN _status = 'delivered' THEN now() ELSE delivered_at END
  WHERE id = _group_id;

  INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
  VALUES (_group_id, v_group.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  IF _status = 'delivered' THEN
    IF v_group.seller_id IS NULL THEN
      SELECT coalesce(sum(line_total - discount_amount), 0),
             coalesce(sum(unit_cost * quantity), 0),
             coalesce(sum(discount_amount), 0)
      INTO v_rev, v_cogs, v_disc
      FROM public.order_items
      WHERE seller_group_id = _group_id;

      INSERT INTO public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
      VALUES
        ('revenue', v_rev, v_order.id, 'revenue:' || v_order.id, _actor),
        ('cogs', v_cogs, v_order.id, 'cogs:' || v_order.id, _actor),
        ('discount', v_disc, v_order.id, 'discount:' || v_order.id, _actor)
      ON CONFLICT (dedupe_key) DO NOTHING;
    ELSE
      INSERT INTO public.finance_entries (entry_type, amount, order_id, seller_id, seller_group_id, dedupe_key, created_by, note)
      VALUES (
        'commission', v_group.commission_total + v_group.commission_fixed, v_order.id, v_group.seller_id, _group_id,
        'commission:' || _group_id, _actor, 'Commission ' || v_group.commission_rate::text || '%'
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._apply_group_status(uuid, public.order_status, text, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._refresh_order_status_from_groups(_order_id uuid, _actor uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_total int;
  v_cancelled int;
  v_delivered int;
  v_returned int;
  v_min int;
  v_target public.order_status;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT count(*),
         count(*) FILTER (WHERE status = 'cancelled'),
         count(*) FILTER (WHERE status = 'delivered'),
         count(*) FILTER (WHERE status = 'returned')
  INTO v_total, v_cancelled, v_delivered, v_returned
  FROM public.seller_order_groups
  WHERE order_id = _order_id;

  IF v_total = 0 THEN RETURN; END IF;

  IF v_cancelled = v_total THEN
    v_target := 'cancelled';
  ELSIF v_returned = v_total THEN
    v_target := 'returned';
  ELSIF v_delivered + v_returned + v_cancelled = v_total AND v_delivered > 0 THEN
    v_target := 'delivered';
  ELSE
    SELECT min(public._order_status_rank(status))
    INTO v_min
    FROM public.seller_order_groups
    WHERE order_id = _order_id AND status NOT IN ('cancelled', 'returned');

    IF v_min IS NULL THEN
      v_target := CASE WHEN v_returned > 0 THEN 'returned'::public.order_status ELSE 'cancelled'::public.order_status END;
    ELSE
      v_target := public._order_status_from_rank(v_min);
    END IF;
  END IF;

  IF v_order.status = v_target THEN RETURN; END IF;

  UPDATE public.orders
  SET status = v_target,
      stock_state = CASE
        WHEN v_target IN ('cancelled', 'returned') THEN 'released'::public.stock_state
        WHEN v_target IN ('shipped', 'out_for_delivery', 'delivered') THEN 'consumed'::public.stock_state
        ELSE stock_state
      END,
      confirmed_at = CASE WHEN v_target = 'confirmed' THEN coalesce(confirmed_at, now()) ELSE confirmed_at END,
      shipped_at   = CASE WHEN v_target = 'shipped' THEN coalesce(shipped_at, now()) ELSE shipped_at END,
      delivered_at = CASE WHEN v_target = 'delivered' THEN coalesce(delivered_at, now()) ELSE delivered_at END,
      cancelled_at = CASE WHEN v_target = 'cancelled' THEN coalesce(cancelled_at, now()) ELSE cancelled_at END
  WHERE id = _order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (_order_id, v_order.status, v_target, 'Mise à jour du statut', _actor);

  IF v_target = 'delivered' THEN
    INSERT INTO public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
    VALUES ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  IF v_order.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || v_target::text, '/my-orders');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._refresh_order_status_from_groups(uuid, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._apply_order_status(
  _order_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_allowed boolean;
  v_group public.seller_order_groups;
  r record;
  v_cogs numeric(12,3);
  v_has_groups boolean;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF v_order.status = _status THEN RAISE EXCEPTION 'same_status'; END IF;

  v_allowed := CASE v_order.status
    WHEN 'pending' THEN _status IN ('confirmed', 'cancelled')
    WHEN 'confirmed' THEN _status IN ('preparing', 'cancelled')
    WHEN 'preparing' THEN _status IN ('shipped', 'cancelled')
    WHEN 'shipped' THEN _status IN ('out_for_delivery', 'delivered', 'cancelled')
    WHEN 'out_for_delivery' THEN _status IN ('delivered', 'cancelled')
    WHEN 'delivered' THEN _status IN ('returned')
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'invalid_transition'; END IF;

  SELECT EXISTS (SELECT 1 FROM public.seller_order_groups WHERE order_id = _order_id) INTO v_has_groups;

  IF v_has_groups THEN
    IF _status = 'returned' THEN
      FOR v_group IN SELECT * FROM public.seller_order_groups WHERE order_id = _order_id LOOP
        IF v_group.status = 'delivered' THEN
          PERFORM public._apply_group_status(v_group.id, 'returned', _note, _actor);
        ELSIF v_group.status NOT IN ('returned', 'cancelled') THEN
          RAISE EXCEPTION 'invalid_transition';
        END IF;
      END LOOP;
    ELSIF _status = 'cancelled' THEN
      FOR v_group IN
        SELECT * FROM public.seller_order_groups
        WHERE order_id = _order_id AND status NOT IN ('cancelled', 'returned')
      LOOP
        IF v_group.status = 'delivered' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
        PERFORM public._apply_group_status(v_group.id, 'cancelled', _note, _actor);
      END LOOP;
    ELSE
      FOR v_group IN SELECT * FROM public.seller_order_groups WHERE order_id = _order_id LOOP
        IF v_group.status IN ('cancelled', 'returned') THEN CONTINUE; END IF;
        IF public._order_status_rank(v_group.status) >= public._order_status_rank(_status) THEN CONTINUE; END IF;
        PERFORM public._apply_group_status(v_group.id, _status, _note, _actor);
      END LOOP;
    END IF;

    PERFORM public._refresh_order_status_from_groups(_order_id, _actor);

    IF _status = 'returned' AND v_order.payment_status = 'paid' THEN
      UPDATE public.orders
      SET payment_status = 'refunded'
      WHERE id = _order_id AND status = 'returned' AND payment_status = 'paid';
    END IF;

    RETURN;
  END IF;

  -- Legacy / POS orders without seller_order_groups
  IF _status IN ('shipped', 'delivered') AND v_order.stock_state = 'reserved' THEN
    FOR r IN
      SELECT variant_id, sum(quantity)::int q
      FROM public.order_items
      WHERE order_id = _order_id
      GROUP BY variant_id
      ORDER BY variant_id
    LOOP
      PERFORM public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, _order_id, null, _actor);
    END LOOP;
    UPDATE public.orders SET stock_state = 'consumed' WHERE id = _order_id;
    v_order.stock_state := 'consumed';
  END IF;

  IF _status = 'cancelled' THEN
    IF v_order.stock_state = 'reserved' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE order_id = _order_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, _order_id, null, _actor);
      END LOOP;
    ELSIF v_order.stock_state = 'consumed' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE order_id = _order_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, _order_id, null, _actor);
      END LOOP;
    END IF;
    UPDATE public.orders SET stock_state = 'released' WHERE id = _order_id;
  END IF;

  IF _status = 'returned' THEN
    PERFORM public._finalize_direct_order_return(_order_id, null, _note, _actor);
    UPDATE public.orders
    SET stock_state = 'released',
        payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded'::public.payment_status ELSE payment_status END
    WHERE id = _order_id;
  END IF;

  IF _status = 'delivered' THEN
    SELECT coalesce(sum(unit_cost * quantity), 0) INTO v_cogs FROM public.order_items WHERE order_id = _order_id;
    INSERT INTO public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
    VALUES
      ('revenue', v_order.subtotal - v_order.discount_total, _order_id, 'revenue:' || _order_id, _actor),
      ('cogs', v_cogs, _order_id, 'cogs:' || _order_id, _actor),
      ('discount', v_order.discount_total, _order_id, 'discount:' || _order_id, _actor),
      ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  UPDATE public.orders
  SET status = _status,
      confirmed_at = CASE WHEN _status = 'confirmed' THEN now() ELSE confirmed_at END,
      shipped_at   = CASE WHEN _status = 'shipped' THEN now() ELSE shipped_at END,
      delivered_at = CASE WHEN _status = 'delivered' THEN now() ELSE delivered_at END,
      cancelled_at = CASE WHEN _status = 'cancelled' THEN now() ELSE cancelled_at END
  WHERE id = _order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (_order_id, v_order.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  IF v_order.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || _status::text, '/my-orders');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._apply_order_status(uuid, public.order_status, text, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.process_return(_return_id uuid, _items jsonb, _note text default null)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ret public.returns;
  v_order public.orders;
  r record;
  v_ri public.return_items;
  v_oi public.order_items;
  v_cond public.return_condition;
  v_refund numeric(12,3) := 0;
  v_loss numeric(12,3) := 0;
  v_ordered int;
  v_returned int;
  v_line_refund numeric(12,3);
  v_comm_rev numeric(12,3);
  v_group_ids uuid[] := '{}';
  v_gid uuid;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_ret FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_not_found'; END IF;
  IF v_ret.status NOT IN ('approved', 'received') THEN RAISE EXCEPTION 'return_not_ready'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = v_ret.order_id FOR UPDATE;

  FOR r IN SELECT (e->>'return_item_id')::uuid AS rid, (e->>'condition') AS cond FROM jsonb_array_elements(_items) e LOOP
    SELECT * INTO v_ri FROM public.return_items WHERE id = r.rid AND return_id = _return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_item'; END IF;
    IF v_ri.processed_at IS NOT NULL THEN RAISE EXCEPTION 'already_processed'; END IF;
    v_cond := r.cond::public.return_condition;
    SELECT * INTO v_oi FROM public.order_items WHERE id = v_ri.order_item_id;

    IF v_cond = 'resalable' THEN
      PERFORM public._move_stock(v_ri.variant_id, null, 'available', v_ri.quantity, 'return_restock', 'Retour ' || v_ret.reference, v_ret.order_id, _return_id, auth.uid());
      UPDATE public.return_items SET condition = v_cond, processed_at = now(), loss_amount = 0 WHERE id = v_ri.id;
    ELSE
      PERFORM public._move_stock(v_ri.variant_id, null, 'damaged', v_ri.quantity, 'return_damaged', 'Retour ' || v_ret.reference || ' (' || v_cond::text || ')', v_ret.order_id, _return_id, auth.uid());
      UPDATE public.return_items SET condition = v_cond, processed_at = now(), loss_amount = v_oi.unit_cost * v_ri.quantity WHERE id = v_ri.id;
      IF v_oi.seller_id IS NULL THEN
        INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
        VALUES ('return_loss', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_loss:' || v_ri.id, auth.uid())
        ON CONFLICT (dedupe_key) DO NOTHING;
        v_loss := v_loss + v_oi.unit_cost * v_ri.quantity;
      END IF;
    END IF;

    v_line_refund := round(((v_oi.line_total - v_oi.discount_amount) * v_ri.quantity / v_oi.quantity)::numeric, 3);

    IF v_oi.seller_id IS NULL THEN
      INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
      VALUES
        ('return_revenue_reversal', v_line_refund, v_ret.order_id, _return_id, v_ri.variant_id, 'return_rev:' || v_ri.id, auth.uid()),
        ('return_cogs_reversal', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_cogs:' || v_ri.id, auth.uid())
      ON CONFLICT (dedupe_key) DO NOTHING;
    ELSE
      v_comm_rev := round((v_oi.commission_amount * v_ri.quantity / v_oi.quantity)::numeric, 3);
      IF v_comm_rev > 0 THEN
        INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, seller_id, seller_group_id, dedupe_key, created_by)
        VALUES ('commission_reversal', v_comm_rev, v_ret.order_id, _return_id, v_oi.seller_id, v_oi.seller_group_id, 'commission_rev:' || v_ri.id, auth.uid())
        ON CONFLICT (dedupe_key) DO NOTHING;

        UPDATE public.seller_order_groups
        SET commission_reversed = commission_reversed + v_comm_rev,
            net_amount = subtotal - discount_total - refund_total - (commission_total - (commission_reversed + v_comm_rev)) - commission_fixed
        WHERE id = v_oi.seller_group_id;
      END IF;
    END IF;

    IF v_oi.seller_group_id IS NOT NULL THEN
      UPDATE public.seller_order_groups
      SET refund_total = refund_total + v_line_refund,
          net_amount = subtotal - discount_total - (refund_total + v_line_refund)
                      - (commission_total - commission_reversed)
                      - CASE WHEN seller_id IS NULL THEN 0 ELSE commission_fixed END
      WHERE id = v_oi.seller_group_id;
      IF v_oi.seller_group_id <> ALL (v_group_ids) THEN
        v_group_ids := array_append(v_group_ids, v_oi.seller_group_id);
      END IF;
    END IF;

    v_refund := v_refund + v_line_refund;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.return_items WHERE return_id = _return_id AND processed_at IS NULL) THEN
    RAISE EXCEPTION 'all_items_required';
  END IF;

  UPDATE public.returns
  SET status = 'processed',
      refund_amount = v_refund,
      processed_at = now(),
      processed_by = auth.uid(),
      admin_note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), admin_note)
  WHERE id = _return_id;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (_return_id, v_ret.status, 'processed', nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  IF v_order.payment_status = 'paid' AND v_refund > 0 THEN
    INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, dedupe_key, created_by)
    VALUES ('refund', v_refund, v_order.id, _return_id, 'refund:' || _return_id, auth.uid())
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  FOREACH v_gid IN ARRAY v_group_ids LOOP
    IF public._seller_group_fully_returned(v_gid) THEN
      IF EXISTS (SELECT 1 FROM public.seller_order_groups WHERE id = v_gid AND status = 'delivered') THEN
        PERFORM public._apply_group_status(v_gid, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
      END IF;
    END IF;
  END LOOP;

  SELECT coalesce(sum(quantity), 0) INTO v_ordered FROM public.order_items WHERE order_id = v_order.id;
  SELECT coalesce(sum(ri.quantity), 0) INTO v_returned
  FROM public.return_items ri
  JOIN public.returns rt ON rt.id = ri.return_id
  WHERE rt.order_id = v_order.id AND rt.status = 'processed';

  IF v_returned >= v_ordered AND v_order.status = 'delivered' THEN
    PERFORM public._apply_order_status(v_order.id, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
    IF v_order.payment_status = 'paid' THEN
      UPDATE public.orders SET payment_status = 'refunded' WHERE id = v_order.id;
    END IF;
  ELSE
    PERFORM public._refresh_order_status_from_groups(v_order.id, auth.uid());
  END IF;

  IF v_ret.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_ret.user_id, 'Retour ' || v_ret.reference, 'Votre retour a été traité', '/my-returns');
  END IF;

  RETURN jsonb_build_object('refund', v_refund, 'loss', v_loss);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_return(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.process_return(uuid, jsonb, text) TO authenticated;

-- Idempotent backfill for existing returned orders whose stock remained consumed (e.g., WS2611-001022)
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT id FROM public.orders
    WHERE status = 'returned' AND stock_state = 'consumed'
  LOOP
    PERFORM public._finalize_direct_order_return(r.id, null, 'Régularisation retour historique', null);
    UPDATE public.seller_order_groups
    SET stock_state = 'released'
    WHERE order_id = r.id AND status = 'returned' AND stock_state = 'consumed';
    UPDATE public.orders
    SET stock_state = 'released'
    WHERE id = r.id;
  END LOOP;
END $$;

-- ============================================================================
-- D) Item #3: Loyalty Collision-Free Referral Codes & Delivery Accrual Trigger
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_loyalty_tx_order_earn
  ON public.loyalty_transactions (order_id)
  WHERE order_id IS NOT NULL AND points_delta > 0;

CREATE UNIQUE INDEX IF NOT EXISTS uq_loyalty_tx_order_rev
  ON public.loyalty_transactions (order_id)
  WHERE order_id IS NOT NULL AND points_delta < 0;

CREATE OR REPLACE FUNCTION public._ensure_loyalty_account(_user_id uuid)
RETURNS public.loyalty_accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acc public.loyalty_accounts%rowtype;
  v_ref text;
  v_try int := 0;
BEGIN
  SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = _user_id;
  IF FOUND THEN
    RETURN v_acc;
  END IF;

  v_ref := 'NOURA-' || upper(substr(md5(_user_id::text), 1, 6));
  WHILE EXISTS (SELECT 1 FROM public.loyalty_accounts WHERE referral_code = v_ref) AND v_try < 20 LOOP
    v_try := v_try + 1;
    v_ref := 'NOURA-' || upper(substr(md5(_user_id::text || ':' || clock_timestamp()::text || ':' || v_try::text), 1, 6));
  END LOOP;

  INSERT INTO public.loyalty_accounts (user_id, points_balance, lifetime_points, referral_code)
  VALUES (_user_id, 50, 50, v_ref)
  ON CONFLICT (user_id) DO NOTHING;

  IF FOUND THEN
    INSERT INTO public.loyalty_transactions (user_id, points_delta, reason)
    VALUES (_user_id, 50, 'Bonus de bienvenue fidélité Maison Noura');
  END IF;

  SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = _user_id;
  RETURN v_acc;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._ensure_loyalty_account(uuid) FROM public, anon, authenticated;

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
    v_pts := greatest(0, floor(v_order.total)::int);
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

CREATE OR REPLACE FUNCTION public.trg_orders_sync_loyalty()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.status IN ('delivered', 'returned') THEN
    PERFORM public._sync_loyalty_for_order(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.trg_orders_sync_loyalty() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_loyalty ON public.orders;
CREATE TRIGGER trg_orders_loyalty
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  WHEN (NEW.user_id IS NOT NULL AND NEW.status IN ('delivered', 'returned'))
  EXECUTE FUNCTION public.trg_orders_sync_loyalty();

CREATE OR REPLACE FUNCTION public.get_my_loyalty_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_oid uuid;
  v_tx jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  v_acc := public._ensure_loyalty_account(v_uid);

  FOR v_oid IN
    SELECT o.id
    FROM public.orders o
    WHERE o.user_id = v_uid
      AND o.status = 'delivered'
      AND NOT EXISTS (
        SELECT 1 FROM public.loyalty_transactions lt
        WHERE lt.order_id = o.id AND lt.points_delta > 0
      )
  LOOP
    PERFORM public._sync_loyalty_for_order(v_oid);
  END LOOP;

  SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_uid;

  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_tx
  FROM (
    SELECT id, points_delta, reason, created_at
    FROM public.loyalty_transactions
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 20
  ) t;

  RETURN jsonb_build_object(
    'points_balance', v_acc.points_balance,
    'lifetime_points', v_acc.lifetime_points,
    'referral_code', v_acc.referral_code,
    'transactions', v_tx
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_loyalty_summary() FROM public;
GRANT EXECUTE ON FUNCTION public.get_my_loyalty_summary() TO authenticated;

-- Idempotent backfill of loyalty points for existing delivered orders
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT o.id
    FROM public.orders o
    WHERE o.user_id IS NOT NULL
      AND o.status = 'delivered'
      AND NOT EXISTS (
        SELECT 1 FROM public.loyalty_transactions lt
        WHERE lt.order_id = o.id AND lt.points_delta > 0
      )
  LOOP
    PERFORM public._sync_loyalty_for_order(r.id);
  END LOOP;
END $$;

-- ============================================================================
-- E) Item #5: Contact Inquiry SECURITY DEFINER RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.submit_contact_inquiry(
  _full_name text,
  _phone text,
  _email text default null,
  _subject text default 'Demande client',
  _order_ref text default null,
  _message text default ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := nullif(btrim(coalesce(_full_name, '')), '');
  v_phone text := nullif(btrim(coalesce(_phone, '')), '');
  v_email text := nullif(btrim(coalesce(_email, '')), '');
  v_subject text := coalesce(nullif(btrim(coalesce(_subject, '')), ''), 'Demande client');
  v_order_ref text := nullif(btrim(coalesce(_order_ref, '')), '');
  v_message text := btrim(coalesce(_message, ''));
  v_ref text;
  v_note text;
BEGIN
  IF v_name IS NULL OR length(v_name) < 2 OR length(v_name) > 120 THEN
    RAISE EXCEPTION 'invalid_name';
  END IF;
  IF v_phone IS NULL OR length(v_phone) < 8 OR length(v_phone) > 30 THEN
    RAISE EXCEPTION 'invalid_phone';
  END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'invalid_email';
  END IF;
  IF length(v_message) < 5 OR length(v_message) > 2000 THEN
    RAISE EXCEPTION 'invalid_message';
  END IF;

  v_ref := 'MSG-' || upper(substr(md5(clock_timestamp()::text || random()::text || v_phone), 1, 6));
  v_note := '[' || v_ref || '] ' || v_subject
    || CASE WHEN v_order_ref IS NOT NULL THEN ' (Cmd: ' || v_order_ref || ')' ELSE '' END
    || ' — ' || v_message;

  INSERT INTO public.crm_contacts (customer_key, full_name, phone, email, notes, is_archived)
  VALUES ('contact:' || v_ref, v_name, v_phone, v_email, v_note, false);

  RETURN jsonb_build_object('ok', true, 'reference', v_ref, 'persisted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_contact_inquiry(text, text, text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.submit_contact_inquiry(text, text, text, text, text, text) TO anon, authenticated;

-- ============================================================================
-- F) Item #6 & #12: create_order Extension (Click & Collect + Payment + Items)
-- ============================================================================
DROP FUNCTION IF EXISTS public.create_order(text, text, text, text, text, text, jsonb, text, boolean);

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
  _payment_method text default 'cod'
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

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  INSERT INTO public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, pickup_warehouse_id, stock_state
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, 'reserved'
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
    v_discount := CASE WHEN v_promo.type = 'percent' THEN round(v_subtotal * v_promo.value / 100, 3)
                       ELSE least(v_promo.value, v_subtotal) END;
    UPDATE public.promotions SET used_count = used_count + 1 WHERE id = v_promo.id;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    v_fee := 0;
  ELSE
    v_fee := CASE WHEN v_settings.free_delivery_threshold IS NOT NULL AND (v_subtotal - v_discount) >= v_settings.free_delivery_threshold
                  THEN 0 ELSE coalesce(v_settings.delivery_fee, 0) END;
  END IF;

  IF v_discount > 0 THEN
    WITH base AS (
      SELECT oi.id,
             round(v_discount * oi.line_total / nullif(v_subtotal, 0), 3) AS d,
             row_number() OVER (ORDER BY oi.id) AS rn,
             count(*) OVER () AS cnt
      FROM public.order_items oi
      WHERE oi.order_id = v_order_id
    ), calc AS (
      SELECT b.id,
             CASE WHEN b.rn = b.cnt
                  THEN v_discount - coalesce(sum(b.d) OVER (ORDER BY b.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)
                  ELSE b.d END AS d
      FROM base b
    )
    UPDATE public.order_items oi
    SET discount_amount = greatest(calc.d, 0)
    FROM calc
    WHERE oi.id = calc.id;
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
    total = v_subtotal - v_discount + v_fee,
    promotion_id = v_promo.id, promo_code = v_promo.code,
    has_seller_items = v_has_seller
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

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'reference', v_ref,
    'subtotal', v_subtotal,
    'discount_total', v_discount,
    'delivery_fee', v_fee,
    'total', v_subtotal - v_discount + v_fee,
    'has_seller_items', v_has_seller,
    'pickup_warehouse_id', _pickup_warehouse_id,
    'payment_method', v_pay_method,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', oi.product_name,
        'variant_label', oi.variant_label,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'line_total', oi.line_total
      ))
      FROM public.order_items oi
      WHERE oi.order_id = v_order_id
    ), '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text) TO anon, authenticated;
