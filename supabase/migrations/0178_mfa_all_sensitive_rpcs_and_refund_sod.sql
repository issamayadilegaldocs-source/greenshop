-- =====================================================================
-- 0178: MFA (aal2) on every sensitive operation + separation of duties on refunds
--   When security.mfa_required_admin_finance = true, admins and finance staff must be
--   in an aal2 session to run: exports, customer 360, refunds and credit notes, COD
--   collection/remittance, settlements, period lock, B2B payments, supplier returns,
--   bulk price changes and price-change approvals, role/permission changes, retention
--   purge, product deletion and import rollback. Each function below is its latest
--   definition, unchanged except for the added guard (service role / cron bypass: auth.uid() is null).
--   Separation of duties (security.enforce_sod = true): the staff member who created a
--   return cannot process its refund (counter refunds through pos_refund are exempt).
--   Both settings stay false by default: nothing changes until the owner enables them.
-- =====================================================================

alter table public.returns add column if not exists created_by uuid default auth.uid();

-- export_carrier_manifest: latest definition from 0172_protected_exports_and_import_rollback.sql + MFA aal2 guard
create or replace function public.export_carrier_manifest(_status text default 'ready_to_ship')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.is_admin() or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden_carrier_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'carrier_manifest_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'Reference', o.reference,
    'Destinataire', o.customer_name,
    'Telephone', o.phone,
    'Gouvernorat', o.city,
    'Adresse', o.address,
    'Montant COD (TND)', round(coalesce(ds.cod_amount_tnd, o.total), 3),
    'Transporteur', coalesce(dp.name, ''),
    'Tracking', coalesce(ds.tracking_number, ''),
    'reference', o.reference,
    'customer_name', o.customer_name,
    'phone', o.phone,
    'city', o.city,
    'address', o.address,
    'total', o.total,
    'payment_method', o.payment_method,
    'provider_name', coalesce(dp.name, ''),
    'tracking_number', coalesce(ds.tracking_number, '')
  ) order by o.created_at asc), '[]'::jsonb)
    into v_rows
    from public.orders o
    left join lateral (
      select s.cod_amount_tnd, s.tracking_number, s.provider_id
        from public.delivery_shipments s
       where s.order_id = o.id
       order by s.created_at desc
       limit 1
    ) ds on true
    left join public.delivery_providers dp on dp.id = ds.provider_id
   where (_status is null or _status = '' or _status = 'all' or o.status::text = _status);

  return v_rows;
end;
$$;

-- export_orders_csv: latest definition from 0172_protected_exports_and_import_rollback.sql + MFA aal2 guard
create or replace function public.export_orders_csv()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.is_admin() or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden_orders_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'orders_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'reference', o.reference,
    'created_at', o.created_at,
    'status', o.status,
    'payment_status', o.payment_status,
    'channel', o.channel,
    'customer_name', o.customer_name,
    'phone', o.phone,
    'email', coalesce(o.email, ''),
    'city', o.city,
    'address', o.address,
    'subtotal', o.subtotal,
    'discount_total', o.discount_total,
    'delivery_fee', o.delivery_fee,
    'stamp_duty', coalesce(o.stamp_duty, 0),
    'total', o.total
  ) order by o.created_at asc), '[]'::jsonb)
    into v_rows
    from public.orders o;

  return v_rows;
end;
$$;

-- export_customers_csv: latest definition from 0172_protected_exports_and_import_rollback.sql + MFA aal2 guard
create or replace function public.export_customers_csv()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.is_admin() or public.has_staff_permission('customers.manage')) then
    raise exception 'forbidden_customers_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'customers_export', 'export');

  with agg as (
    select
      coalesce(o.user_id::text, o.phone) as ckey,
      max(o.customer_name) as nom,
      max(coalesce(o.email, '')) as email,
      max(o.phone) as telephone,
      max(o.city) as ville,
      count(*)::int as commandes,
      round(coalesce(sum(o.total) filter (where o.status = 'delivered'), 0), 3) as total_livre_tnd,
      max(o.created_at) as derniere_commande
    from public.orders o
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'nom', a.nom,
    'email', a.email,
    'telephone', a.telephone,
    'ville', a.ville,
    'commandes', a.commandes,
    'total_livre_tnd', a.total_livre_tnd,
    'derniere_commande', a.derniere_commande
  ) order by a.derniere_commande desc nulls last), '[]'::jsonb)
    into v_rows
    from agg a;

  return v_rows;
end;
$$;

-- export_newsletter_csv: latest definition from 0175_finitions_4_gift_stock_and_newsletter_export.sql + MFA aal2 guard
create or replace function public.export_newsletter_csv()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  perform public._require_mfa_aal2_if_enabled();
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

-- get_customer_360: latest definition from 0168_b1_b2_b3_bundles_gifts_crm360.sql + MFA aal2 guard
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
  perform public._require_mfa_aal2_if_enabled();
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

-- pos_refund: latest definition from 0103_cash_register.sql + MFA aal2 guard
create or replace function public.pos_refund(_reference text, _items jsonb, _reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_return jsonb; v_lines jsonb; v_result jsonb;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into v_order from public.orders
  where reference = upper(btrim(_reference)) and payment_method in ('pos_cash', 'pos_card');
  if not found then raise exception 'order_not_found'; end if;
  v_return := public.admin_create_return(v_order.id, _items, _reason, null, 'received');
  select jsonb_agg(jsonb_build_object('return_item_id', ri.id, 'condition', e->>'condition'))
  into v_lines
  from public.return_items ri
  join jsonb_array_elements(_items) e on (e->>'order_item_id')::uuid = ri.order_item_id
  where ri.return_id = (v_return->>'return_id')::uuid;
  perform set_config('greenshop.pos_refund', 'on', true);
  v_result := public.process_return((v_return->>'return_id')::uuid, v_lines, 'Remboursement comptoir');
  return jsonb_build_object('reference', v_return->>'reference', 'refund', v_result->'refund',
                            'payment_method', v_order.payment_method);
end $$;

-- process_return: latest definition from 0039_r5_pos_returns_loyalty_checkout_contact.sql + MFA aal2 guard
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
  perform public._require_mfa_aal2_if_enabled();
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_ret FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_not_found'; END IF;
  -- Separation of duties (security.enforce_sod): the staff member who created a return
  -- cannot process (refund) it. Counter refunds (pos_refund) are exempt by design.
  IF coalesce((SELECT (value #>> '{}')::boolean FROM public.app_settings WHERE key = 'security.enforce_sod'), false)
     AND coalesce(current_setting('greenshop.pos_refund', true), '') <> 'on'
     AND v_ret.created_by IS NOT NULL AND v_ret.created_by = auth.uid()
     AND v_ret.created_by IS DISTINCT FROM v_ret.user_id THEN
    RAISE EXCEPTION 'sod_same_actor_forbidden';
  END IF;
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

-- admin_issue_credit_note: latest definition from 0065_lot_b_p0_core_commerce.sql + MFA aal2 guard
create or replace function public.admin_issue_credit_note(
  _return_id uuid,
  _amount_tnd numeric,
  _notes text default null,
  _valid_days integer default 180
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ret public.returns%rowtype;
  v_order public.orders%rowtype;
  v_code text;
  v_expires date;
  v_gc_id uuid;
  v_cn_id uuid;
  v_amount numeric(12,3);
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (
    public.has_staff_permission('returns.manage')
    or public.has_staff_permission('orders.manage')
    or public.has_staff_permission('finances.manage')
  ) then
    raise exception 'forbidden';
  end if;

  v_amount := round(coalesce(_amount_tnd, 0), 3);
  if v_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  select * into v_ret from public.returns where id = _return_id for update;
  if not found then
    raise exception 'return_not_found';
  end if;

  if exists (
    select 1 from public.credit_notes
    where return_id = _return_id and status <> 'cancelled'
  ) then
    raise exception 'credit_note_already_issued';
  end if;

  select * into v_order from public.orders where id = v_ret.order_id;
  if not found then
    raise exception 'order_not_found';
  end if;

  if v_amount > v_order.total then
    raise exception 'amount_exceeds_order_total';
  end if;

  v_expires := current_date + greatest(7, least(coalesce(_valid_days, 180), 730));
  v_code := 'AV-' || to_char(now(), 'YYMM') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 6));

  insert into public.gift_cards (
    code, initial_balance_tnd, remaining_balance_tnd,
    recipient_name, recipient_email, expires_at, is_active, created_by
  )
  values (
    v_code, v_amount, v_amount,
    v_order.customer_name, v_order.email, v_expires, true, auth.uid()
  )
  returning id into v_gc_id;

  insert into public.credit_notes (
    code, order_id, return_id, gift_card_id, user_id,
    customer_name, customer_phone, customer_email,
    amount_tnd, remaining_tnd, status, expires_at, notes, created_by
  )
  values (
    v_code, v_order.id, v_ret.id, v_gc_id, coalesce(v_ret.user_id, v_order.user_id),
    v_order.customer_name, v_order.phone, v_order.email,
    v_amount, v_amount, 'active', v_expires,
    nullif(btrim(coalesce(_notes, '')), ''), auth.uid()
  )
  returning id into v_cn_id;

  update public.returns
  set admin_note = trim(both E'\n' from concat_ws(E'\n', nullif(admin_note, ''), 'Avoir émis : ' || v_code || ' (' || v_amount::text || ' TND, valable jusqu''au ' || to_char(v_expires, 'DD/MM/YYYY') || ')')),
      updated_at = now()
  where id = v_ret.id;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'returns',
      'credit_note.issued',
      format('Avoir client %s émis (%s TND) sur retour %s', v_code, v_amount::text, v_ret.reference),
      'credit_note',
      v_cn_id::text,
      jsonb_build_object('code', v_code, 'return_id', v_ret.id, 'order_id', v_order.id, 'amount_tnd', v_amount, 'expires_at', v_expires)
    );
  end if;

  return jsonb_build_object(
    'id', v_cn_id,
    'code', v_code,
    'gift_card_id', v_gc_id,
    'amount_tnd', v_amount,
    'expires_at', v_expires
  );
end;
$$;

-- collect_cod_payment: latest definition from 0063_lot_a_p0_integrity_security.sql + MFA aal2 guard
create or replace function public.collect_cod_payment(
  _order_id uuid,
  _amount numeric,
  _collected_by text,
  _collected_at timestamptz default now(),
  _note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.orders;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.has_staff_permission('finances.manage') or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;
  if _amount is null or _amount < 0 then raise exception 'invalid_amount'; end if;
  if coalesce(length(trim(_collected_by)), 0) < 2 then raise exception 'collector_required'; end if;
  select * into v from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v.status <> 'delivered' then raise exception 'order_not_delivered'; end if;
  if v.payment_status <> 'unpaid' then raise exception 'already_collected'; end if;

  insert into public.cash_collections(order_id, amount_expected, amount_collected, collected_at, collected_by_name, recorded_by, note)
  values (_order_id, v.total, _amount, coalesce(_collected_at, now()), trim(_collected_by), auth.uid(), nullif(trim(coalesce(_note, '')), ''));

  update public.orders set payment_status = 'paid' where id = _order_id;

  insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by, note)
  values ('cash_collected', _amount, _order_id, 'cash:' || _order_id, auth.uid(), 'Encaissé par ' || trim(_collected_by))
  on conflict (dedupe_key) do nothing;

  -- Keep linked delivery_shipments synchronized
  update public.delivery_shipments
  set reconciliation_status = 'reconciled',
      reconciled_at = coalesce(reconciled_at, coalesce(_collected_at, now())),
      updated_at = now()
  where order_id = _order_id
    and reconciliation_status = 'unreconciled';

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (_order_id, v.status, v.status, 'Paiement encaissé : ' || _amount::text || ' TND (' || trim(_collected_by) || ')', auth.uid());

  if auth.uid() is not null then
    perform public.log_audit_event(
      'finance',
      'cod.collected',
      format('Encaissement COD %s : %s TND (%s)', v.reference, _amount::text, trim(_collected_by)),
      'order',
      _order_id::text,
      jsonb_build_object('reference', v.reference, 'amount_expected', v.total, 'amount_collected', _amount)
    );
  end if;
end;
$$;

-- reconcile_cod_remittance: latest definition from 0065_lot_b_p0_core_commerce.sql + MFA aal2 guard
create or replace function public.reconcile_cod_remittance(
  _provider_id uuid,
  _shipment_ids uuid[],
  _received_tnd numeric,
  _bank_reference text default null,
  _remittance_date date default current_date,
  _notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider_name text;
  v_ship public.delivery_shipments%rowtype;
  v_order public.orders%rowtype;
  v_rem_id uuid;
  v_ref text;
  v_count integer := 0;
  v_gross numeric(14,3) := 0;
  v_fees numeric(14,3) := 0;
  v_expected_net numeric(14,3) := 0;
  v_net numeric(12,3);
  v_variance numeric(14,3);
  v_status text;
  v_sid uuid;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.has_staff_permission('delivery.manage') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  if _provider_id is null then
    raise exception 'provider_required';
  end if;
  if _shipment_ids is null or cardinality(_shipment_ids) = 0 then
    raise exception 'shipments_required';
  end if;
  if _received_tnd is null or _received_tnd < 0 then
    raise exception 'invalid_received_amount';
  end if;

  select name into v_provider_name from public.delivery_providers where id = _provider_id;
  if not found then
    raise exception 'provider_not_found';
  end if;

  -- Validate and lock all shipments in deterministic order
  for v_sid in
    select distinct unnest(_shipment_ids) as sid order by 1
  loop
    select * into v_ship from public.delivery_shipments where id = v_sid for update;
    if not found then
      raise exception 'shipment_not_found:%', v_sid;
    end if;
    if v_ship.provider_id is distinct from _provider_id then
      raise exception 'shipment_provider_mismatch:%', v_ship.order_reference;
    end if;
    if v_ship.status <> 'delivered' then
      raise exception 'shipment_not_delivered:%', v_ship.order_reference;
    end if;
    if v_ship.reconciliation_status <> 'unreconciled' then
      raise exception 'shipment_already_reconciled:%', v_ship.order_reference;
    end if;

    v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));
    v_gross := v_gross + v_ship.cod_amount_tnd;
    v_fees := v_fees + v_ship.carrier_fee_tnd + v_ship.carrier_commission_tnd;
    v_expected_net := v_expected_net + v_net;
    v_count := v_count + 1;
  end loop;

  v_variance := round(_received_tnd - v_expected_net, 3);
  v_status := case when abs(v_variance) > 0.05 then 'disputed' else 'reconciled' end;
  v_ref := 'REM-' || to_char(coalesce(_remittance_date, current_date), 'YYMMDD') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 6));

  insert into public.cod_remittances (
    reference, provider_id, remittance_date, shipment_count,
    gross_cod_tnd, carrier_fees_tnd, expected_net_tnd, received_tnd,
    bank_reference, status, notes, created_by, reconciled_at
  )
  values (
    v_ref, _provider_id, coalesce(_remittance_date, current_date), v_count,
    v_gross, v_fees, v_expected_net, round(_received_tnd, 3),
    nullif(btrim(coalesce(_bank_reference, '')), ''), v_status,
    nullif(btrim(coalesce(_notes, '')), ''), auth.uid(), now()
  )
  returning id into v_rem_id;

  for v_sid in
    select distinct unnest(_shipment_ids) as sid order by 1
  loop
    select * into v_ship from public.delivery_shipments where id = v_sid;
    v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));

    update public.delivery_shipments
    set cod_remittance_id = v_rem_id,
        reconciliation_status = 'reconciled',
        net_payable_tnd = v_net,
        reconciled_at = now(),
        updated_at = now()
    where id = v_sid;

    if v_ship.order_id is not null then
      select * into v_order from public.orders where id = v_ship.order_id for update;
      if found and v_order.status = 'delivered' and v_order.payment_status = 'unpaid' then
        insert into public.cash_collections(
          order_id, amount_expected, amount_collected, collected_at, collected_by_name, recorded_by, note
        )
        values (
          v_order.id,
          v_order.total,
          v_ship.cod_amount_tnd,
          now(),
          v_provider_name,
          auth.uid(),
          'Bordereau COD ' || v_ref || coalesce(' · Réf ' || nullif(btrim(coalesce(_bank_reference, '')), ''), '')
        )
        on conflict (order_id) do nothing;

        update public.orders set payment_status = 'paid' where id = v_order.id;

        insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by, note)
        values (
          'cash_collected',
          v_ship.cod_amount_tnd,
          v_order.id,
          'cash:' || v_order.id,
          auth.uid(),
          'Bordereau COD ' || v_ref || ' (' || v_provider_name || ')'
        )
        on conflict (dedupe_key) do nothing;

        insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
        values (
          v_order.id,
          v_order.status,
          v_order.status,
          'Reversement COD ' || v_ref || ' (' || v_provider_name || ') : ' || v_ship.cod_amount_tnd::text || ' TND',
          auth.uid()
        );
      end if;
    end if;
  end loop;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'delivery',
      'delivery.cod_remittance_reconciled',
      format('Bordereau COD %s (%s) : %s colis · attendu %s DT / reçu %s DT (écart %s DT)',
        v_ref, v_provider_name, v_count, v_expected_net::text, round(_received_tnd, 3)::text, v_variance::text),
      'cod_remittance',
      v_rem_id::text,
      jsonb_build_object(
        'reference', v_ref,
        'provider_id', _provider_id,
        'shipment_count', v_count,
        'expected_net_tnd', v_expected_net,
        'received_tnd', round(_received_tnd, 3),
        'variance_tnd', v_variance,
        'status', v_status
      )
    );
  end if;

  return jsonb_build_object(
    'id', v_rem_id,
    'reference', v_ref,
    'shipment_count', v_count,
    'gross_cod_tnd', v_gross,
    'carrier_fees_tnd', v_fees,
    'expected_net_tnd', v_expected_net,
    'received_tnd', round(_received_tnd, 3),
    'variance_tnd', v_variance,
    'status', v_status
  );
end;
$$;

-- admin_record_settlement_payment: latest definition from 0010_marketplace_orders.sql + MFA aal2 guard
create or replace function public.admin_record_settlement_payment(
  _settlement_id uuid,
  _amount numeric,
  _note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.seller_settlements;
  v_payment_id uuid;
  v_paid numeric(12,3);
  v_remaining numeric(12,3);
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _amount is null or _amount <= 0 then raise exception 'invalid_amount'; end if;
  select * into v from public.seller_settlements where id = _settlement_id for update;
  if not found then raise exception 'settlement_not_found'; end if;
  if v.status = 'cancelled' then raise exception 'settlement_cancelled'; end if;

  v_remaining := v.net_amount - v.paid_amount;
  if v_remaining <= 0 then raise exception 'already_paid'; end if;
  if _amount > v_remaining then raise exception 'amount_exceeds_balance'; end if;
  if _note is not null and length(_note) > 500 then raise exception 'invalid_note'; end if;

  insert into public.seller_settlement_payments(settlement_id, amount, recorded_by, note)
  values (_settlement_id, _amount, auth.uid(), nullif(left(trim(_note), 500), ''))
  returning id into v_payment_id;

  v_paid := v.paid_amount + _amount;

  update public.seller_settlements set
    paid_amount = v_paid,
    status = case when v_paid >= v.net_amount then 'paid'::public.settlement_status else 'partial'::public.settlement_status end,
    settled_at = case when v_paid >= v.net_amount then now() else settled_at end,
    settled_by = case when v_paid >= v.net_amount then auth.uid() else settled_by end
  where id = _settlement_id;

  insert into public.finance_entries(entry_type, amount, seller_id, dedupe_key, created_by, note)
  values ('seller_settlement', _amount, v.seller_id, 'settlement_pay:' || v_payment_id, auth.uid(),
          'Règlement ' || v.reference)
  on conflict (dedupe_key) do nothing;

  return jsonb_build_object('settlement_id', _settlement_id, 'paid_amount', v_paid, 'net_amount', v.net_amount,
                            'status', case when v_paid >= v.net_amount then 'paid' else 'partial' end);
end $$;

-- admin_create_settlement: latest definition from 0010_marketplace_orders.sql + MFA aal2 guard
create or replace function public.admin_create_settlement(
  _seller_id uuid,
  _period_start date default null,
  _period_end date default null,
  _note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_seller public.seller_profiles;
  v_window int;
  v_ref text;
  v_id uuid;
  v_count int;
  v_gross numeric(12,3);
  v_discounts numeric(12,3);
  v_refunds numeric(12,3);
  v_commission numeric(12,3);
  v_fees numeric(12,3);
  v_net numeric(12,3);
  v_start date;
  v_end date;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v_seller from public.seller_profiles where id = _seller_id;
  if not found then raise exception 'seller_not_found'; end if;
  if v_seller.status <> 'approved' then raise exception 'seller_not_approved'; end if;
  if _period_start is not null and _period_end is not null and _period_start > _period_end then
    raise exception 'invalid_period';
  end if;

  select return_window_days into v_window from public.store_settings where id;

  select count(*),
         coalesce(sum(g.subtotal), 0),
         coalesce(sum(g.discount_total), 0),
         coalesce(sum(g.refund_total), 0),
         coalesce(sum(g.commission_total - g.commission_reversed), 0),
         coalesce(sum(g.commission_fixed), 0),
         coalesce(sum(g.net_amount), 0),
         min(g.delivered_at::date),
         max(g.delivered_at::date)
    into v_count, v_gross, v_discounts, v_refunds, v_commission, v_fees, v_net, v_start, v_end
  from public.seller_order_groups g
  join public.orders o on o.id = g.order_id
  where g.seller_id = _seller_id
    and g.status = 'delivered'
    and o.payment_status = 'paid'
    and g.delivered_at <= now() - make_interval(days => coalesce(v_window, 0))
    and (_period_start is null or g.delivered_at::date >= _period_start)
    and (_period_end is null or g.delivered_at::date <= _period_end)
    and not exists (select 1 from public.seller_settlement_items si where si.seller_group_id = g.id)
    and not exists (
      select 1
      from public.returns rt
      join public.return_items ri on ri.return_id = rt.id
      join public.order_items oi on oi.id = ri.order_item_id
      where oi.seller_group_id = g.id
        and rt.status in ('requested','approved','received')
    );

  if v_count = 0 then raise exception 'no_eligible_groups'; end if;

  v_ref := 'ST' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.settlement_ref_seq')::text, 5, '0');

  insert into public.seller_settlements(
    reference, seller_id, period_start, period_end,
    gross_sales, discounts, refunds, commission, fees, net_amount,
    status, note, created_at
  ) values (
    v_ref, _seller_id, coalesce(_period_start, v_start), coalesce(_period_end, v_end),
    v_gross, v_discounts, v_refunds, v_commission, v_fees, v_net,
    'pending', nullif(left(trim(coalesce(_note, '')), 2000), ''), now()
  ) returning id into v_id;

  insert into public.seller_settlement_items(settlement_id, seller_group_id, gross_amount, commission_amount, net_amount)
  select v_id, g.id, g.subtotal - g.discount_total - g.refund_total,
         g.commission_total - g.commission_reversed + g.commission_fixed,
         g.net_amount
  from public.seller_order_groups g
  join public.orders o on o.id = g.order_id
  where g.seller_id = _seller_id
    and g.status = 'delivered'
    and o.payment_status = 'paid'
    and g.delivered_at <= now() - make_interval(days => coalesce(v_window, 0))
    and (_period_start is null or g.delivered_at::date >= _period_start)
    and (_period_end is null or g.delivered_at::date <= _period_end)
    and not exists (select 1 from public.seller_settlement_items si where si.seller_group_id = g.id)
    and not exists (
      select 1
      from public.returns rt
      join public.return_items ri on ri.return_id = rt.id
      join public.order_items oi on oi.id = ri.order_item_id
      where oi.seller_group_id = g.id
        and rt.status in ('requested','approved','received')
    );

  return jsonb_build_object(
    'settlement_id', v_id, 'reference', v_ref, 'group_count', v_count,
    'net_amount', v_net, 'commission', v_commission, 'fees', v_fees
  );
end $$;

-- admin_cancel_settlement: latest definition from 0010_marketplace_orders.sql + MFA aal2 guard
create or replace function public.admin_cancel_settlement(_settlement_id uuid, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.seller_settlements;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v from public.seller_settlements where id = _settlement_id for update;
  if not found then raise exception 'settlement_not_found'; end if;
  if v.status <> 'pending' or v.paid_amount > 0 then raise exception 'cannot_cancel'; end if;

  delete from public.seller_settlement_items where settlement_id = _settlement_id;
  update public.seller_settlements set
    status = 'cancelled',
    note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), note)
  where id = _settlement_id;
end $$;

-- set_finance_period_lock: latest definition from 0122_finance_period_lock.sql + MFA aal2 guard
create or replace function public.set_finance_period_lock(_until date, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_current date;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.has_permission('finances.manage') then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_note)), 0) < 2 then raise exception 'reason_required'; end if;
  if _until >= (now() at time zone 'Africa/Tunis')::date then raise exception 'period_not_finished'; end if;
  select locked_until into v_current from public.finance_period_lock for update;
  -- Closing is the Finance role's job; reopening is not.
  if v_current is not null and (_until is null or _until < v_current) and not public.is_admin() then
    raise exception 'reopen_admin_only';
  end if;
  insert into public.finance_period_lock (id, locked_until, note, updated_by, updated_at)
  values (true, _until, left(btrim(_note), 500), auth.uid(), now())
  on conflict (id) do update set locked_until = excluded.locked_until, note = excluded.note,
    updated_by = excluded.updated_by, updated_at = now();
  perform public.log_audit_event('finance', 'finance.period_lock',
    format('Clôture : %s → %s. %s', coalesce(v_current::text, 'aucune'), coalesce(_until::text, 'aucune'), left(btrim(_note), 200)),
    'finance_period_lock', null);
end $$;

-- record_b2b_payment: latest definition from 0157_f52_f53_f56_order_b2b_pickup_express.sql + MFA aal2 guard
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
  perform public._require_mfa_aal2_if_enabled();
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

-- return_to_supplier: latest definition from 0092_supplier_returns_scheduled_prices_errors.sql + MFA aal2 guard
create or replace function public.return_to_supplier(
  _variant_id uuid, _quantity integer, _supplier_id uuid, _amount_tnd numeric, _reason text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_ref text;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.has_staff_permission('inventory.manage') then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 or coalesce(_amount_tnd, -1) < 0 then
    raise exception 'invalid_quantity';
  end if;
  insert into public.supplier_credit_notes(supplier_id, variant_id, quantity, amount_tnd, reason, created_by)
  values (_supplier_id, _variant_id, _quantity, round(_amount_tnd, 3), left(btrim(_reason), 300), auth.uid())
  returning reference into v_ref;
  perform public._move_stock(_variant_id, 'damaged', null, _quantity, 'damage_writeoff',
    'Retour fournisseur ' || v_ref || ' : ' || btrim(_reason), null, null, auth.uid());
  return v_ref;
end;
$$;

-- admin_bulk_adjust_product_prices: latest definition from 0023_rbac_audit_and_storefront_plus.sql + MFA aal2 guard
create or replace function public.admin_bulk_adjust_product_prices(
  _product_ids uuid[],
  _mode text,
  _delta numeric
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.has_permission('products.manage') then
    raise exception 'forbidden';
  end if;
  if _mode not in ('percent', 'fixed') then
    raise exception 'Mode invalide (percent ou fixed)';
  end if;
  if _product_ids is null or array_length(_product_ids, 1) is null then
    return 0;
  end if;

  if _mode = 'percent' then
    update public.products
    set price = greatest(1, round(price * (1 + _delta / 100.0), 3)),
        updated_at = now()
    where id = any(_product_ids);
    get diagnostics v_count = row_count;

    update public.product_variants
    set price = greatest(1, round(price * (1 + _delta / 100.0), 3)),
        updated_at = now()
    where product_id = any(_product_ids);
  else
    update public.products
    set price = greatest(1, round(price + _delta, 3)),
        updated_at = now()
    where id = any(_product_ids);
    get diagnostics v_count = row_count;

    update public.product_variants
    set price = greatest(1, round(price + _delta, 3)),
        updated_at = now()
    where product_id = any(_product_ids);
  end if;

  perform public.log_audit_event(
    'products',
    'products.bulk_price_update',
    'Mise à jour prix en masse sur ' || v_count || ' produit(s) (' || _mode || ': ' || _delta || ')',
    'products',
    null,
    jsonb_build_object('count', v_count, 'mode', _mode, 'delta', _delta)
  );

  return v_count;
end;
$$;

-- approve_price_change: latest definition from 0123_price_floor_and_history.sql + MFA aal2 guard
create or replace function public.approve_price_change(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.price_changes set approved_by = auth.uid(), approved_at = now()
  where id = _id and approved_at is null and reason is not null;
  if not found then raise exception 'invalid_transition'; end if;
  perform public.log_audit_event('catalog', 'price.approved', 'Changement de prix approuvé', 'price_change', _id::text);
end $$;

-- admin_assign_rbac_role: latest definition from 0023_rbac_audit_and_storefront_plus.sql + MFA aal2 guard
create or replace function public.admin_assign_rbac_role(
  _user_id uuid,
  _role_code text,
  _grant boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_any_role boolean;
  v_is_admin_role boolean;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.has_permission('rbac.manage') then
    raise exception 'forbidden';
  end if;

  if _user_id = auth.uid() and _role_code in ('super_admin', 'admin') and not _grant then
    raise exception 'Vous ne pouvez pas retirer votre propre rôle administrateur.';
  end if;

  if _grant then
    insert into public.user_rbac_roles (user_id, role_code, assigned_by)
    values (_user_id, _role_code, auth.uid())
    on conflict (user_id, role_code) do nothing;
  else
    delete from public.user_rbac_roles
    where user_id = _user_id and role_code = _role_code;
  end if;

  select exists(select 1 from public.user_rbac_roles where user_id = _user_id and role_code in ('super_admin', 'admin'))
  into v_is_admin_role;
  select exists(select 1 from public.user_rbac_roles where user_id = _user_id)
  into v_has_any_role;

  if v_is_admin_role then
    insert into public.user_roles (user_id, role) values (_user_id, 'admin') on conflict do nothing;
  else
    delete from public.user_roles where user_id = _user_id and role = 'admin';
  end if;

  if v_has_any_role and not v_is_admin_role then
    insert into public.user_roles (user_id, role) values (_user_id, 'staff') on conflict do nothing;
  elsif not v_has_any_role then
    delete from public.user_roles where user_id = _user_id and role = 'staff';
  end if;

  perform public.log_audit_event(
    'security',
    case when _grant then 'rbac.role_granted' else 'rbac.role_revoked' end,
    case when _grant then 'Rôle ' || _role_code || ' attribué' else 'Rôle ' || _role_code || ' retiré' end,
    'user',
    _user_id::text,
    jsonb_build_object('role_code', _role_code, 'grant', _grant)
  );
end;
$$;

-- admin_set_role_permission: latest definition from 0023_rbac_audit_and_storefront_plus.sql + MFA aal2 guard
create or replace function public.admin_set_role_permission(
  _role_code text,
  _permission_code text,
  _grant boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.has_permission('rbac.manage') then
    raise exception 'forbidden';
  end if;

  if _role_code = 'super_admin' and not _grant then
    raise exception 'Les permissions du Super Administrateur ne peuvent pas être révoquées.';
  end if;

  if _grant then
    insert into public.rbac_role_permissions (role_code, permission_code)
    values (_role_code, _permission_code)
    on conflict do nothing;
  else
    delete from public.rbac_role_permissions
    where role_code = _role_code and permission_code = _permission_code;
  end if;

  perform public.log_audit_event(
    'security',
    case when _grant then 'rbac.permission_granted' else 'rbac.permission_revoked' end,
    'Permission ' || _permission_code || ' ' || case when _grant then 'activée' else 'désactivée' end || ' pour ' || _role_code,
    'role',
    _role_code,
    jsonb_build_object('permission_code', _permission_code, 'grant', _grant)
  );
end;
$$;

-- set_user_role: latest definition from 0002_transactional_functions.sql + MFA aal2 guard
create or replace function public.set_user_role(_user_id uuid, _role public.app_role, _grant boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _grant then
    insert into public.user_roles(user_id, role) values (_user_id, _role) on conflict do nothing;
  else
    if _user_id = auth.uid() and _role = 'admin' then raise exception 'cannot_remove_self'; end if;
    delete from public.user_roles where user_id = _user_id and role = _role;
  end if;
end $$;

-- run_data_retention_purge: latest definition from 0165_lot10_export_rbac_and_retention.sql + MFA aal2 guard
create or replace function public.run_data_retention_purge()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_err_days int := 30;
  v_log_days int := 365;
  v_visit_days int := 400;
  v_err_del int := 0;
  v_log_del int := 0;
  v_visit_del int := 0;
begin
  perform public._require_mfa_aal2_if_enabled();
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select value into v_cfg from public.app_settings where key = 'privacy.retention_days';
  if v_cfg is not null then
    v_err_days := greatest(7, coalesce((v_cfg->>'error_events')::int, 30));
    v_log_days := greatest(30, coalesce((v_cfg->>'sensitive_access_logs')::int, 365));
    v_visit_days := greatest(30, coalesce((v_cfg->>'site_visits')::int, 400));
  end if;

  delete from public.error_events
   where created_at < now() - make_interval(days => v_err_days);
  get diagnostics v_err_del = row_count;

  delete from public.sensitive_access_logs
   where created_at < now() - make_interval(days => v_log_days);
  get diagnostics v_log_del = row_count;

  delete from public.site_visits
   where day < (current_date - v_visit_days);
  get diagnostics v_visit_del = row_count;

  return jsonb_build_object(
    'error_events_deleted', v_err_del,
    'sensitive_access_logs_deleted', v_log_del,
    'site_visits_deleted', v_visit_del
  );
end;
$$;

-- delete_product: latest definition from 0009_seller_functions.sql + MFA aal2 guard
create or replace function public.delete_product(_product_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid;
  v_owner uuid;
begin
  perform public._require_mfa_aal2_if_enabled();
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if _product_id is null then raise exception 'invalid_payload: product id'; end if;

  select p.seller_id into v_owner from public.products p where p.id = _product_id;
  if not found then raise exception 'product_not_found'; end if;

  if not public.is_admin() then
    v_seller_id := public.current_seller_id();
    if v_seller_id is null or v_owner is distinct from v_seller_id then raise exception 'forbidden'; end if;
  end if;

  -- order history forces us to keep the catalog row
  if exists (
    select 1
    from public.order_items oi
    where oi.product_id = _product_id
      or oi.variant_id in (select pv.id from public.product_variants pv where pv.product_id = _product_id)
  ) then
    update public.products
    set status = 'archived'
    where id = _product_id and status <> 'archived';
    return 'archived';
  end if;

  delete from public.inventory_movements im
  where im.variant_id in (select pv.id from public.product_variants pv where pv.product_id = _product_id);

  delete from public.products p where p.id = _product_id;
  return 'deleted';
end $$;

-- rollback_product_import_batch: latest definition from 0172_protected_exports_and_import_rollback.sql + MFA aal2 guard
create or replace function public.rollback_product_import_batch(_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int := 0;
  v_archived int := 0;
  v_restored int := 0;
  v_conflicts jsonb := '[]'::jsonb;
  v_max_days int := 7;
  v_val jsonb;
  v_batch public.product_import_batches%rowtype;
  r record;
  ch record;
  v_cur_ts timestamptz;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  select value into v_val from public.app_settings where key = 'catalog.import_rollback_days';
  if v_val is not null then
    v_max_days := greatest(1, (v_val #>> '{}')::int);
  end if;

  select * into v_batch from public.product_import_batches where id = _batch_id for update;
  if found then
    if v_batch.rolled_back_at is not null then
      raise exception 'import_already_rolled_back';
    end if;
    if v_batch.created_at < now() - make_interval(days => v_max_days) then
      raise exception 'import_rollback_expired';
    end if;
  end if;

  -- 1) Created products: delete if never ordered, archive otherwise
  for r in
    select p.id,
           exists (select 1 from public.order_items oi where oi.product_id = p.id) as has_orders
      from public.products p
     where p.import_batch_id = _batch_id
     for update
  loop
    if r.has_orders then
      update public.products set status = 'archived' where id = r.id;
      v_archived := v_archived + 1;
    else
      delete from public.products where id = r.id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;

  -- 2) Modified products & variants: restore before-values unless manually edited since import
  for ch in
    select *
      from public.product_import_batch_changes
     where batch_id = _batch_id
     order by created_at desc
  loop
    if ch.entity = 'product' then
      select updated_at into v_cur_ts from public.products where id = ch.entity_id for update;
      if not found then continue; end if;
      if v_cur_ts > ch.after_updated_at + interval '1 millisecond' then
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'entity', 'product',
          'entity_id', ch.entity_id,
          'reason', 'modified_after_import'
        ));
      else
        update public.products
           set name_fr = coalesce(ch.before->>'name_fr', name_fr),
               name_ar = coalesce(ch.before->>'name_ar', name_ar),
               price = coalesce((ch.before->>'price')::numeric(12,3), price),
               promo_price = case when ch.before ? 'promo_price' and ch.before->>'promo_price' is not null
                                  then (ch.before->>'promo_price')::numeric(12,3) else null end,
               status = coalesce((ch.before->>'status')::public.product_status, status),
               updated_at = now()
         where id = ch.entity_id;
        v_restored := v_restored + 1;
      end if;
    elsif ch.entity = 'variant' then
      select updated_at into v_cur_ts from public.product_variants where id = ch.entity_id for update;
      if not found then continue; end if;
      if v_cur_ts > ch.after_updated_at + interval '1 millisecond' then
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'entity', 'variant',
          'entity_id', ch.entity_id,
          'reason', 'modified_after_import'
        ));
      else
        update public.product_variants
           set price = coalesce((ch.before->>'price')::numeric(12,3), price),
               promo_price = case when ch.before ? 'promo_price' and ch.before->>'promo_price' is not null
                                  then (ch.before->>'promo_price')::numeric(12,3) else null end,
               is_active = coalesce((ch.before->>'is_active')::boolean, is_active),
               updated_at = now()
         where id = ch.entity_id;
        v_restored := v_restored + 1;
      end if;
    end if;
  end loop;

  update public.product_import_batches
     set rolled_back_at = now()
   where id = _batch_id;

  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'rollback_product_import_batch',
    'product_import_batches',
    _batch_id::text,
    jsonb_build_object(
      'deleted', v_deleted,
      'archived', v_archived,
      'restored', v_restored,
      'conflicts', v_conflicts
    )
  );

  return jsonb_build_object(
    'batch_id', _batch_id,
    'deleted', v_deleted,
    'archived', v_archived,
    'restored', v_restored,
    'conflicts', v_conflicts
  );
end;
$$;
