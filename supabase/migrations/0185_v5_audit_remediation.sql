-- 0185: GreenShop V5 Audit Remediation (P0/P1/P2)
-- 1. RBAC guard on detect_automation_conflicts() (V5 §3 & §20)
-- 2. Atomic stock release & legacy status sync when cancelling via transition_order_domain_state (V5 §9.5)
-- 3. Automatic quarantine record when reporting damaged item in picking (V5 §11.4)
-- 4. Idempotency key on scan_picking_item against network retries (V5 §11.4)
-- 5. Manual matching & dispute resolution RPC for COD statement lines (V5 §15.2)
-- 6. RPC to persist PIM value_json for range/dimension/structured attributes (V5 §6.2)

-- ============================================================================
-- 1. RBAC guard on detect_automation_conflicts()
-- ============================================================================
create or replace function public.detect_automation_conflicts()
returns table (
  trigger_event text,
  priority integer,
  conflicting_slugs text[]
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (
    public.is_admin()
    or public.has_permission('automations.manage')
    or public.has_permission('audit.view')
  ) then
    raise exception 'forbidden';
  end if;

  return query
  select
    w.trigger_event,
    w.priority,
    array_agg(w.slug order by w.slug) as conflicting_slugs
  from public.automation_workflows w
  where w.is_active = true
  group by w.trigger_event, w.priority
  having count(*) > 1;
end;
$$;

revoke all on function public.detect_automation_conflicts() from public, anon;
grant execute on function public.detect_automation_conflicts() to authenticated;

-- ============================================================================
-- 2. Atomic stock release on V5 order cancellation (transition_order_domain_state)
-- ============================================================================
create or replace function public.transition_order_domain_state(
  _order_id uuid,
  _domain text,
  _to_state text,
  _reason text default null,
  _source text default 'admin',
  _idempotency_key text default null,
  _allow_reopen boolean default false,
  _metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_existing public.order_state_events;
  v_order public.orders;
  v_from text;
  v_event public.order_state_events;
  v_is_terminal boolean;
begin
  if _domain not in ('order', 'shipment', 'collection') then
    raise exception 'invalid_domain';
  end if;

  -- Domain-specific RBAC check (strict least privilege)
  if _domain = 'order' then
    if not (public.is_admin() or public.has_permission('orders.manage')) then
      raise exception 'forbidden';
    end if;
  elsif _domain = 'shipment' then
    if not (public.is_admin() or public.has_permission('delivery.manage') or public.has_permission('orders.manage')) then
      raise exception 'forbidden';
    end if;
  elsif _domain = 'collection' then
    if not (public.is_admin() or public.has_permission('finances.manage') or public.has_permission('delivery.manage')) then
      raise exception 'forbidden';
    end if;
  end if;

  -- Idempotency check
  if _idempotency_key is not null and btrim(_idempotency_key) <> '' then
    select * into v_existing
    from public.order_state_events
    where idempotency_key = _idempotency_key;
    if found then
      return jsonb_build_object(
        'ok', true,
        'idempotent_replay', true,
        'event_id', v_existing.id,
        'order_id', v_existing.order_id,
        'domain', v_existing.domain,
        'from_state', v_existing.from_state,
        'to_state', v_existing.to_state,
        'created_at', v_existing.created_at
      );
    end if;
  end if;

  -- Lock order row atomically
  select * into v_order
  from public.orders
  where id = _order_id
  for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  v_from := case _domain
    when 'order' then v_order.order_state
    when 'shipment' then v_order.shipment_state
    when 'collection' then v_order.collection_state
  end;

  -- Terminal reopen requires admin + explicit non-empty reason
  v_is_terminal := (
    (_domain = 'order' and v_from in ('CANCELLED', 'COMPLETED'))
    or (_domain = 'shipment' and v_from in ('DELIVERED', 'RETURNED'))
    or (_domain = 'collection' and v_from in ('RECONCILED', 'REFUNDED'))
  );

  if v_is_terminal then
    if not _allow_reopen then
      raise exception 'terminal_state_immutable';
    end if;
    if not public.is_admin() then
      raise exception 'reopen_requires_admin';
    end if;
    if _reason is null or btrim(_reason) = '' then
      raise exception 'reopen_reason_required';
    end if;
  end if;

  -- Guard: cannot cancel order directly once parcel has been handed over to carrier (V5 §9.4)
  if _domain = 'order' and _to_state = 'CANCELLED'
     and v_order.shipment_state in ('HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED') then
    raise exception 'parcel_already_dispatched_use_return';
  end if;

  -- Guard: transition validity
  if not public._is_valid_domain_transition(_domain, v_from, _to_state, _allow_reopen) then
    raise exception 'invalid_transition:%->%', v_from, _to_state;
  end if;

  -- Apply decoupled state update + transactional side effects
  if _domain = 'order' then
    if _to_state = 'CANCELLED' and v_order.status::text <> 'cancelled' then
      -- Atomically release stock reservation & sync legacy order status via authoritative service
      if public._order_transition_allowed(v_order.status, 'cancelled'::public.order_status) then
        perform public._apply_order_status(
          _order_id,
          'cancelled'::public.order_status,
          coalesce(nullif(btrim(coalesce(_reason, '')), ''), 'Annulation via V5 State Machine'),
          v_actor
        );
      end if;
      -- Cancel expected COD due if still unpaid
      if v_order.collection_state = 'COD_DUE' then
        update public.orders
        set collection_state = 'NOT_DUE', updated_at = now()
        where id = _order_id;
        insert into public.order_state_events(order_id, domain, from_state, to_state, actor_id, source, reason, metadata)
        values (_order_id, 'collection', 'COD_DUE', 'NOT_DUE', v_actor, _source, 'COD due cancelled on order cancellation', jsonb_build_object('triggered_by_order', 'CANCELLED'));
      end if;
    end if;

    update public.orders
    set order_state = _to_state, updated_at = now()
    where id = _order_id;
  elsif _domain = 'shipment' then
    update public.orders
    set shipment_state = _to_state, updated_at = now()
    where id = _order_id;
    -- Side effect: when COD parcel is handed over or delivered and collection is still NOT_DUE, mark COD_DUE
    if _to_state in ('HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED')
       and v_order.payment_method = 'cod'
       and v_order.collection_state = 'NOT_DUE' then
      update public.orders
      set collection_state = 'COD_DUE', updated_at = now()
      where id = _order_id;
      insert into public.order_state_events(order_id, domain, from_state, to_state, actor_id, source, reason, metadata)
      values (_order_id, 'collection', 'NOT_DUE', 'COD_DUE', v_actor, _source, 'Auto-due on COD shipment handover', jsonb_build_object('triggered_by_shipment', _to_state));
    end if;
  elsif _domain = 'collection' then
    update public.orders
    set
      collection_state = _to_state,
      payment_status = case
        when _to_state = 'RECONCILED' then 'paid'::public.payment_status
        when _to_state = 'REFUNDED' then 'refunded'::public.payment_status
        else payment_status
      end,
      updated_at = now()
    where id = _order_id;
  end if;

  -- Write immutable event
  insert into public.order_state_events(
    order_id, domain, from_state, to_state, actor_id, source, reason, idempotency_key, metadata
  ) values (
    _order_id,
    _domain,
    v_from,
    _to_state,
    v_actor,
    coalesce(nullif(btrim(_source), ''), 'admin'),
    nullif(btrim(coalesce(_reason, '')), ''),
    nullif(btrim(coalesce(_idempotency_key, '')), ''),
    coalesce(_metadata, '{}'::jsonb)
  )
  returning * into v_event;

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'event_id', v_event.id,
    'order_id', v_event.order_id,
    'domain', v_event.domain,
    'from_state', v_event.from_state,
    'to_state', v_event.to_state,
    'created_at', v_event.created_at
  );
end;
$$;

revoke all on function public.transition_order_domain_state(uuid, text, text, text, text, text, boolean, jsonb) from public, anon;
grant execute on function public.transition_order_domain_state(uuid, text, text, text, text, text, boolean, jsonb) to authenticated;

-- ============================================================================
-- 3. Idempotency key on scan_picking_item (V5 §11.4 network retry protection)
-- ============================================================================
alter table public.warehouse_scan_logs
  add column if not exists idempotency_key text;

create unique index if not exists uq_warehouse_scan_logs_idempotency
  on public.warehouse_scan_logs (idempotency_key)
  where idempotency_key is not null;

drop function if exists public.scan_picking_item(uuid, text, integer);

create or replace function public.scan_picking_item(
  _task_id uuid,
  _code text,
  _qty integer default 1,
  _idempotency_key text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.fulfillment_tasks;
  v_clean text := btrim(coalesce(_code, ''));
  v_idem text := nullif(btrim(coalesce(_idempotency_key, '')), '');
  v_existing public.warehouse_scan_logs;
  v_variant_id uuid;
  v_item public.fulfillment_task_items;
  v_expected_skus text[];
  v_remaining integer;
  v_all_picked boolean;
begin
  if not (public.is_admin() or public.has_permission('orders.manage') or public.has_permission('delivery.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;

  if v_idem is not null then
    select * into v_existing
    from public.warehouse_scan_logs
    where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'ok', v_existing.outcome = 'accepted',
        'idempotent_replay', true,
        'outcome', v_existing.outcome,
        'sku', coalesce(v_existing.expected_sku, v_existing.scanned_code),
        'scanned_code', v_existing.scanned_code
      );
    end if;
  end if;

  if v_clean = '' or _qty is null or _qty <= 0 then
    raise exception 'invalid_scan_input';
  end if;

  select * into v_task from public.fulfillment_tasks where id = _task_id for update;
  if not found then
    raise exception 'task_not_found';
  end if;

  if v_task.status in ('packed', 'handed_over') then
    raise exception 'task_already_completed';
  end if;

  -- Resolve scanned code via variant_barcodes -> product_variants.barcode -> product_variants.sku
  select vb.variant_id into v_variant_id
  from public.variant_barcodes vb
  where lower(vb.code) = lower(v_clean)
  limit 1;

  if v_variant_id is null then
    select pv.id into v_variant_id
    from public.product_variants pv
    where lower(coalesce(pv.barcode, '')) = lower(v_clean)
       or lower(coalesce(pv.sku, '')) = lower(v_clean)
    limit 1;
  end if;

  -- Match against task items (by resolved variant_id OR directly by task item SKU)
  select * into v_item
  from public.fulfillment_task_items fti
  where fti.task_id = _task_id
    and (
      (v_variant_id is not null and fti.variant_id = v_variant_id)
      or lower(fti.sku) = lower(v_clean)
    )
  order by (fti.picked_qty < fti.expected_qty) desc
  limit 1
  for update;

  select array_agg(sku order by sku) into v_expected_skus
  from public.fulfillment_task_items
  where task_id = _task_id and picked_qty < expected_qty;

  if v_item.id is null then
    insert into public.warehouse_scan_logs (
      context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, note, idempotency_key
    ) values (
      'picking', v_task.order_id, _task_id, v_clean, v_variant_id,
      array_to_string(coalesce(v_expected_skus, array[]::text[]), ','),
      'wrong_sku', _qty, auth.uid(), 'Scanned SKU/barcode does not match order pick list', v_idem
    );
    return jsonb_build_object(
      'ok', false,
      'idempotent_replay', false,
      'outcome', 'wrong_sku',
      'scanned_code', v_clean,
      'expected_skus', coalesce(v_expected_skus, array[]::text[])
    );
  end if;

  -- Check over-quantity
  if v_item.picked_qty + _qty > v_item.expected_qty then
    insert into public.warehouse_scan_logs (
      context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, note, idempotency_key
    ) values (
      'picking', v_task.order_id, _task_id, v_clean, v_item.variant_id, v_item.sku,
      'over_quantity', _qty, auth.uid(),
      format('Attempted %s + %s > expected %s', v_item.picked_qty, _qty, v_item.expected_qty), v_idem
    );
    return jsonb_build_object(
      'ok', false,
      'idempotent_replay', false,
      'outcome', 'over_quantity',
      'sku', v_item.sku,
      'picked_qty', v_item.picked_qty,
      'expected_qty', v_item.expected_qty
    );
  end if;

  -- Accept scan
  update public.fulfillment_task_items
  set
    picked_qty = picked_qty + _qty,
    status = case when picked_qty + _qty >= expected_qty then 'picked' else 'partial' end,
    updated_at = now()
  where id = v_item.id
  returning * into v_item;

  insert into public.warehouse_scan_logs (
    context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, idempotency_key
  ) values (
    'picking', v_task.order_id, _task_id, v_clean, v_item.variant_id, v_item.sku,
    'accepted', _qty, auth.uid(), v_idem
  );

  select count(*) into v_remaining
  from public.fulfillment_task_items
  where task_id = _task_id and picked_qty < expected_qty;

  v_all_picked := (v_remaining = 0);

  if v_all_picked then
    update public.fulfillment_tasks
    set status = 'picked', updated_at = now()
    where id = _task_id;

    if exists (select 1 from public.orders where id = v_task.order_id and order_state = 'PROCESSING') then
      perform public.transition_order_domain_state(
        v_task.order_id, 'order', 'READY_TO_PACK', 'All items picked and verified', 'picking'
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'outcome', 'accepted',
    'sku', v_item.sku,
    'picked_qty', v_item.picked_qty,
    'expected_qty', v_item.expected_qty,
    'all_picked', v_all_picked
  );
end;
$$;

revoke all on function public.scan_picking_item(uuid, text, integer, text) from public, anon;
grant execute on function public.scan_picking_item(uuid, text, integer, text) to authenticated;

-- ============================================================================
-- 4. Automatic quarantine transfer on damaged picking exception (V5 §11.4)
-- ============================================================================
create or replace function public.report_picking_exception(
  _task_id uuid,
  _task_item_id uuid,
  _type text,
  _qty integer,
  _reason text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.fulfillment_tasks;
  v_item public.fulfillment_task_items;
  v_avail integer := 0;
  v_quarantine_id uuid;
  v_clean_reason text;
begin
  if not (public.is_admin() or public.has_permission('orders.manage') or public.has_permission('delivery.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;

  if _type not in ('missing', 'damaged') then
    raise exception 'invalid_exception_type';
  end if;

  if _qty is null or _qty <= 0 then
    raise exception 'invalid_exception_qty';
  end if;

  select * into v_task from public.fulfillment_tasks where id = _task_id for update;
  if not found then raise exception 'task_not_found'; end if;

  select * into v_item from public.fulfillment_task_items where id = _task_item_id and task_id = _task_id for update;
  if not found then raise exception 'task_item_not_found'; end if;

  v_clean_reason := coalesce(nullif(btrim(_reason), ''), _type);

  update public.fulfillment_task_items
  set
    missing_qty = case when _type = 'missing' then missing_qty + _qty else missing_qty end,
    damaged_qty = case when _type = 'damaged' then damaged_qty + _qty else damaged_qty end,
    status = 'exception',
    updated_at = now()
  where id = _task_item_id;

  update public.fulfillment_tasks
  set
    status = 'blocked',
    exception_reason = v_clean_reason,
    updated_at = now()
  where id = _task_id;

  insert into public.warehouse_scan_logs (
    context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, note
  ) values (
    'picking', v_task.order_id, _task_id, v_item.sku, v_item.variant_id, v_item.sku,
    _type, _qty, auth.uid(), v_clean_reason
  );

  -- V5 §11.4: Damaged item in picking -> transfer to quarantine
  if _type = 'damaged' and v_item.variant_id is not null then
    select coalesce(available, 0) into v_avail
    from public.inventory
    where variant_id = v_item.variant_id
    for update;

    if v_avail >= _qty then
      perform public._move_stock(
        v_item.variant_id, 'available', null, _qty, 'quarantine',
        'Picking endommagé: ' || left(v_clean_reason, 200), v_task.order_id, null, auth.uid()
      );
      perform public._consume_batches_fifo(v_item.variant_id, _qty);
    end if;

    insert into public.stock_quarantines (variant_id, sku, quantity, reason, created_by)
    values (
      v_item.variant_id,
      v_item.sku,
      _qty,
      left('Picking endommagé (' || v_clean_reason || ')', 500),
      auth.uid()
    )
    returning id into v_quarantine_id;

    perform public.log_audit_event(
      'inventory',
      'quarantine.opened',
      format('Quarantaine picking %s ×%s', v_item.sku, _qty),
      'stock_quarantine',
      v_quarantine_id::text
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'task_status', 'blocked',
    'exception_type', _type,
    'sku', v_item.sku,
    'quarantine_id', v_quarantine_id
  );
end;
$$;

revoke all on function public.report_picking_exception(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.report_picking_exception(uuid, uuid, text, integer, text) to authenticated;

-- ============================================================================
-- 5. Manual matching & dispute resolution RPC for COD statement lines (V5 §15.2)
-- ============================================================================
create or replace function public.resolve_cod_statement_line(
  _line_id uuid,
  _action text,
  _shipment_id uuid default null,
  _note text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.cod_statement_lines;
  v_ship public.delivery_shipments;
  v_expected_due numeric(12,3);
  v_expected_net numeric(12,3);
  v_new_reconciled numeric(12,3);
  v_variance numeric(12,3);
  v_new_status text;
  v_target_collection text;
begin
  if not (public.is_admin() or public.has_permission('finances.manage') or public.has_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;

  if _action not in ('match', 'resolve_dispute', 'ignore') then
    raise exception 'invalid_action';
  end if;

  select * into v_line from public.cod_statement_lines where id = _line_id for update;
  if not found then raise exception 'statement_line_not_found'; end if;

  if _action = 'ignore' then
    update public.cod_statement_lines
    set note = coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Ignorée manuellement')
    where id = _line_id;
    return jsonb_build_object('ok', true, 'line_id', _line_id, 'match_status', v_line.match_status);
  end if;

  if _action = 'resolve_dispute' then
    if v_line.match_status <> 'disputed' then
      raise exception 'line_not_disputed';
    end if;
    if _note is null or btrim(_note) = '' then
      raise exception 'resolution_note_required';
    end if;

    update public.cod_statement_lines
    set match_status = 'matched', note = left(btrim(_note), 500)
    where id = _line_id;

    if v_line.shipment_id is not null then
      update public.delivery_shipments
      set reconciliation_status = 'reconciled', cod_dispute_tnd = 0, updated_at = now()
      where id = v_line.shipment_id;
    end if;

    if v_line.order_id is not null then
      if exists (select 1 from public.orders where id = v_line.order_id and collection_state = 'DISPUTED') then
        perform public.transition_order_domain_state(
          v_line.order_id, 'collection', 'RECONCILED',
          left(btrim(_note), 300), 'cod_dispute_resolution'
        );
      end if;
    end if;

    update public.cod_statement_imports
    set
      disputed_rows = greatest(0, disputed_rows - 1),
      matched_rows = matched_rows + 1,
      status = case when greatest(0, disputed_rows - 1) = 0 and unmatched_rows = 0 then 'reconciled' else status end
    where id = v_line.import_id;

    perform public.log_audit_event('finances', 'cod.dispute_resolved', left(btrim(_note), 300), 'cod_statement_line', _line_id::text);
    return jsonb_build_object('ok', true, 'line_id', _line_id, 'match_status', 'matched');
  end if;

  -- _action = 'match' (link an unmatched line to a chosen shipment)
  if v_line.match_status <> 'unmatched' then
    raise exception 'line_not_unmatched';
  end if;
  if _shipment_id is null then
    raise exception 'shipment_required';
  end if;

  select * into v_ship from public.delivery_shipments where id = _shipment_id for update;
  if not found then raise exception 'shipment_not_found'; end if;
  if v_ship.reconciliation_status = 'reconciled' then
    raise exception 'shipment_already_reconciled';
  end if;

  v_expected_due := round(coalesce(v_ship.cod_amount_tnd, 0), 3);
  v_expected_net := round(greatest(0, v_expected_due - coalesce(v_ship.carrier_fee_tnd, 0) - coalesce(v_ship.carrier_commission_tnd, 0)), 3);
  v_new_reconciled := round(coalesce(v_ship.cod_reconciled_tnd, 0) + v_line.net_remitted_tnd, 3);
  v_variance := round(v_new_reconciled - v_expected_net, 3);

  if abs(v_variance) <= 0.010 then
    v_new_status := 'matched';
    v_target_collection := 'RECONCILED';
    update public.delivery_shipments
    set cod_reconciled_tnd = v_new_reconciled, cod_dispute_tnd = 0, reconciliation_status = 'reconciled', updated_at = now()
    where id = v_ship.id;
  elsif v_new_reconciled > 0 and v_new_reconciled < v_expected_net then
    v_new_status := 'partial';
    v_target_collection := 'PARTIALLY_REMITTED';
    update public.delivery_shipments
    set cod_reconciled_tnd = v_new_reconciled, reconciliation_status = 'partial', updated_at = now()
    where id = v_ship.id;
  else
    v_new_status := 'disputed';
    v_target_collection := 'DISPUTED';
    update public.delivery_shipments
    set cod_reconciled_tnd = v_new_reconciled, cod_dispute_tnd = abs(v_variance), reconciliation_status = 'disputed', updated_at = now()
    where id = v_ship.id;
  end if;

  update public.cod_statement_lines
  set
    shipment_id = v_ship.id,
    order_id = v_ship.order_id,
    expected_cod_due_tnd = v_expected_due,
    variance_tnd = v_variance,
    match_status = v_new_status,
    note = coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Rapproché manuellement')
  where id = _line_id;

  if v_ship.order_id is not null then
    if exists (select 1 from public.orders where id = v_ship.order_id and collection_state = 'NOT_DUE')
       and v_target_collection in ('PARTIALLY_REMITTED', 'DISPUTED') then
      perform public.transition_order_domain_state(v_ship.order_id, 'collection', 'COD_DUE', 'Manual COD match', 'cod_manual_match');
    end if;
    if exists (select 1 from public.orders where id = v_ship.order_id and collection_state not in ('RECONCILED', 'REFUNDED') and collection_state <> v_target_collection) then
      perform public.transition_order_domain_state(v_ship.order_id, 'collection', v_target_collection, coalesce(_note, 'Manual COD match'), 'cod_manual_match');
    end if;
  end if;

  update public.cod_statement_imports
  set
    unmatched_rows = greatest(0, unmatched_rows - 1),
    matched_rows = matched_rows + case when v_new_status = 'matched' then 1 else 0 end,
    partial_rows = partial_rows + case when v_new_status = 'partial' then 1 else 0 end,
    disputed_rows = disputed_rows + case when v_new_status = 'disputed' then 1 else 0 end,
    status = case when greatest(0, unmatched_rows - 1) = 0 and (disputed_rows + case when v_new_status = 'disputed' then 1 else 0 end) = 0 then 'reconciled' else 'disputed' end
  where id = v_line.import_id;

  return jsonb_build_object('ok', true, 'line_id', _line_id, 'match_status', v_new_status, 'variance_tnd', v_variance);
end;
$$;

revoke all on function public.resolve_cod_statement_line(uuid, text, uuid, text) from public, anon;
grant execute on function public.resolve_cod_statement_line(uuid, text, uuid, text) to authenticated;

-- ============================================================================
-- 6. RPC to persist PIM value_json for range/dimension/structured attributes
-- ============================================================================
create or replace function public.upsert_product_attribute_json_values(
  _product_id uuid,
  _items jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_attr_id uuid;
  v_val_json jsonb;
  v_val_text text;
begin
  if not (public.is_admin() or public.has_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  if _items is null or jsonb_typeof(_items) <> 'array' then
    return;
  end if;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_attr_id := (v_item->>'attribute_id')::uuid;
    v_val_json := v_item->'value_json';
    v_val_text := nullif(btrim(coalesce(v_item->>'value_text', '')), '');

    delete from public.product_attribute_values
    where product_id = _product_id and attribute_id = v_attr_id;

    if v_val_json is not null and v_val_json <> 'null'::jsonb then
      insert into public.product_attribute_values (product_id, attribute_id, value_text, value_json)
      values (_product_id, v_attr_id, v_val_text, v_val_json);
    end if;
  end loop;
end;
$$;

revoke all on function public.upsert_product_attribute_json_values(uuid, jsonb) from public, anon;
grant execute on function public.upsert_product_attribute_json_values(uuid, jsonb) to authenticated;
