-- 0063: Lot A P0 integrity, COD/ERP/batch synchronization & security hardening.
-- Additive and idempotent. Never modifies already-applied migrations.

-- =====================================================================
-- 1. Granular RBAC helper for operational RPCs (Section 17)
--    - Admins / super_admin always allowed.
--    - Staff with assigned RBAC roles MUST hold the exact permission
--      (blocks analyst / marketing_manager from mutating orders/stock/finance).
--    - Legacy staff without RBAC rows falls back to is_staff().
-- =====================================================================
create or replace function public.has_staff_permission(_perm text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.is_admin()
    or (
      case
        when exists (select 1 from public.user_rbac_roles ur where ur.user_id = (select auth.uid()))
          then public.has_permission(_perm)
        else public.is_staff()
      end
    );
$$;

revoke all on function public.has_staff_permission(text) from public;
grant execute on function public.has_staff_permission(text) to authenticated;

-- Tighten core operational RPCs with granular permission checks
create or replace function public.update_order_status(
  _order_id uuid,
  _status public.order_status,
  _note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('orders.manage') or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;
  perform public._apply_order_status(_order_id, _status, _note, auth.uid());
end;
$$;
revoke all on function public.update_order_status(uuid, public.order_status, text) from public;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;

create or replace function public.adjust_inventory(
  _variant_id uuid,
  _action text,
  _quantity int,
  _reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost numeric(12,3);
  v_mid uuid;
begin
  if not public.has_staff_permission('inventory.manage') then
    raise exception 'forbidden';
  end if;
  if coalesce(length(trim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 then raise exception 'invalid_quantity'; end if;

  case _action
    when 'restock'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'restock', _reason, null, null, auth.uid());
    when 'initial'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'initial', _reason, null, null, auth.uid());
    when 'remove'           then perform public._move_stock(_variant_id, 'available', null, _quantity, 'removal', _reason, null, null, auth.uid());
    when 'damage'           then perform public._move_stock(_variant_id, 'available', 'damaged', _quantity, 'damage', _reason, null, null, auth.uid());
    when 'repair_damaged'   then perform public._move_stock(_variant_id, 'damaged', 'available', _quantity, 'damage_repaired', _reason, null, null, auth.uid());
    when 'writeoff_damaged' then perform public._move_stock(_variant_id, 'damaged', null, _quantity, 'damage_writeoff', _reason, null, null, auth.uid());
    when 'incoming'         then perform public._move_stock(_variant_id, null, 'incoming', _quantity, 'incoming', _reason, null, null, auth.uid());
    when 'receive_incoming' then perform public._move_stock(_variant_id, 'incoming', 'available', _quantity, 'incoming_received', _reason, null, null, auth.uid());
    else raise exception 'invalid_action';
  end case;

  if _action = 'damage' then
    select cost into v_cost from public.variant_costs where variant_id = _variant_id;
    select id into v_mid from public.inventory_movements where variant_id = _variant_id order by created_at desc limit 1;
    insert into public.finance_entries(entry_type, amount, variant_id, dedupe_key, created_by, note)
    values ('damage_loss', coalesce(v_cost, 0) * _quantity, _variant_id, 'damage:' || v_mid, auth.uid(), left(_reason, 300))
    on conflict (dedupe_key) do nothing;
  end if;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'inventory',
      'inventory.adjust_' || _action,
      format('Ajustement stock (%s ×%s) : %s', _action, _quantity, left(trim(_reason), 200)),
      'product_variant',
      _variant_id::text,
      jsonb_build_object('action', _action, 'quantity', _quantity, 'reason', left(trim(_reason), 200))
    );
  end if;
end;
$$;
revoke all on function public.adjust_inventory(uuid, text, int, text) from public;
grant execute on function public.adjust_inventory(uuid, text, int, text) to authenticated;

create or replace function public.set_low_stock_threshold(_variant_id uuid, _threshold int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('inventory.manage') then
    raise exception 'forbidden';
  end if;
  if _threshold is null or _threshold < 0 or _threshold > 100000 then raise exception 'invalid_threshold'; end if;
  update public.inventory set low_stock_threshold = _threshold, updated_at = now() where variant_id = _variant_id;
end;
$$;
revoke all on function public.set_low_stock_threshold(uuid, int) from public;
grant execute on function public.set_low_stock_threshold(uuid, int) to authenticated;

create or replace function public.allocate_order_batches(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('orders.manage') or public.has_staff_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  return public._allocate_order_batches_internal(_order_id);
end;
$$;
revoke all on function public.allocate_order_batches(uuid) from public;
grant execute on function public.allocate_order_batches(uuid) to authenticated;

-- =====================================================================
-- 2. Stock Batches: supplier_id + accurate IMPORT/LOCAL origin on receive
-- =====================================================================
alter table public.stock_batches
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create index if not exists idx_stock_batches_supplier on public.stock_batches(supplier_id);

update public.stock_batches sb
set
  supplier_id = coalesce(sb.supplier_id, po.supplier_id),
  origin_type = case
    when sb.shipment_id is not null or po.origin_type = 'IMPORT' then 'IMPORT'
    else 'LOCAL'
  end
from public.purchase_orders po
where sb.purchase_order_id = po.id;

create or replace function public.receive_purchase_order_item(
  _po_item_id uuid,
  _qty integer,
  _shipment_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.purchase_order_items%rowtype;
  v_po public.purchase_orders%rowtype;
  v_remaining integer;
  v_unit_tnd numeric(12,3);
  v_batch_code text;
  v_all_received boolean;
  v_new_status text;
  v_wh_id uuid;
  v_resolved_shipment_id uuid;
  v_origin text;
begin
  if not (public.has_staff_permission('purchases.manage') or public.has_staff_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  if _qty is null or _qty <= 0 then
    raise exception 'La quantité reçue doit être supérieure à 0.';
  end if;

  select * into v_item from public.purchase_order_items where id = _po_item_id for update;
  if not found then
    raise exception 'Ligne de commande fournisseur introuvable.';
  end if;

  select * into v_po from public.purchase_orders where id = v_item.purchase_order_id for update;
  if v_po.status in ('CANCELLED', 'CLOSED') then
    raise exception 'Impossible de réceptionner un bon de commande annulé ou clôturé.';
  end if;

  v_remaining := v_item.quantity_ordered - v_item.quantity_received;
  if _qty > v_remaining then
    raise exception 'Quantité reçue (%) supérieure au reliquat (%).', _qty, v_remaining;
  end if;

  -- Resolve linked import shipment if omitted by caller
  v_resolved_shipment_id := _shipment_id;
  if v_resolved_shipment_id is null then
    select id into v_resolved_shipment_id
    from public.import_shipments
    where purchase_order_id = v_po.id
    order by created_at desc
    limit 1;
  end if;

  v_origin := case
    when v_resolved_shipment_id is not null or v_po.origin_type = 'IMPORT' then 'IMPORT'
    else 'LOCAL'
  end;

  v_unit_tnd := coalesce(v_item.landed_unit_cost_tnd, round(v_item.unit_cost_foreign * v_po.exchange_rate, 3));
  v_batch_code := v_po.po_number || '-' || to_char(now(), 'YYMMDD-HH24MI');

  select coalesce(v_po.warehouse_id, (select id from public.warehouses where is_default = true limit 1))
  into v_wh_id;

  update public.purchase_order_items
  set quantity_received = quantity_received + _qty
  where id = _po_item_id;

  insert into public.stock_batches (
    batch_code, variant_id, product_id, warehouse_id, supplier_id,
    purchase_order_id, shipment_id, origin_type,
    quantity_initial, quantity_remaining, unit_landed_cost_tnd
  )
  values (
    v_batch_code, v_item.variant_id, v_item.product_id, v_wh_id, v_po.supplier_id,
    v_po.id, v_resolved_shipment_id, v_origin,
    _qty, _qty, v_unit_tnd
  );

  insert into public.inventory (variant_id, available, reserved, low_stock_threshold)
  values (v_item.variant_id, _qty, 0, 5)
  on conflict (variant_id) do update
    set available = public.inventory.available + _qty,
        updated_at = now();

  insert into public.inventory_movements (
    variant_id, sku, movement_type, quantity, to_bucket, reason, created_by
  )
  values (
    v_item.variant_id, v_item.sku, 'incoming_received', _qty, 'available',
    'Réception ' || v_origin || ' ' || v_po.po_number || ' (lot ' || v_batch_code || ' · ' || v_unit_tnd || ' DT)',
    auth.uid()
  );

  update public.products set landed_cost = v_unit_tnd, updated_at = now() where id = v_item.product_id;
  insert into public.variant_costs (variant_id, cost)
  values (v_item.variant_id, v_unit_tnd)
  on conflict (variant_id) do update
    set cost = excluded.cost, updated_at = now();

  select not exists (
    select 1 from public.purchase_order_items
    where purchase_order_id = v_po.id and quantity_received < quantity_ordered
  ) into v_all_received;

  v_new_status := case when v_all_received then 'RECEIVED' else 'PARTIALLY_RECEIVED' end;
  update public.purchase_orders set status = v_new_status, updated_at = now() where id = v_po.id;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'erp',
      'purchases.item_received',
      'Réception stock ' || v_origin || ' +' || _qty || ' × ' || v_item.sku || ' (' || v_po.po_number || ')',
      'purchase_order',
      v_po.id::text,
      jsonb_build_object(
        'po_item_id', _po_item_id,
        'qty', _qty,
        'origin_type', v_origin,
        'batch_code', v_batch_code,
        'unit_landed_cost_tnd', v_unit_tnd
      )
    );
  end if;

  return jsonb_build_object(
    'status', v_new_status,
    'origin_type', v_origin,
    'batch_code', v_batch_code,
    'unit_landed_cost_tnd', v_unit_tnd
  );
end;
$$;
revoke all on function public.receive_purchase_order_item(uuid, integer, uuid) from public;
grant execute on function public.receive_purchase_order_item(uuid, integer, uuid) to authenticated;

-- =====================================================================
-- 3. Automatic purchase_orders.payment_status sync on supplier_payments
-- =====================================================================
create or replace function public._sync_purchase_order_payment_status(_po_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total numeric(12,3);
  v_paid numeric(12,3);
  v_status text;
begin
  if _po_id is null then
    return;
  end if;

  select total_tnd into v_total from public.purchase_orders where id = _po_id;
  if not found then
    return;
  end if;

  select coalesce(sum(amount_tnd), 0) into v_paid
  from public.supplier_payments
  where purchase_order_id = _po_id;

  if v_paid <= 0 then
    v_status := 'unpaid';
  elsif v_total > 0 and v_paid >= (v_total - 0.005) then
    v_status := 'paid';
  else
    v_status := 'partial';
  end if;

  update public.purchase_orders
  set payment_status = v_status, updated_at = now()
  where id = _po_id and payment_status is distinct from v_status;
end;
$$;
revoke all on function public._sync_purchase_order_payment_status(uuid) from public, anon, authenticated;

create or replace function public._trg_supplier_payments_sync_po()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public._sync_purchase_order_payment_status(old.purchase_order_id);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.purchase_order_id is distinct from new.purchase_order_id then
    perform public._sync_purchase_order_payment_status(old.purchase_order_id);
  end if;

  perform public._sync_purchase_order_payment_status(new.purchase_order_id);
  return new;
end;
$$;

drop trigger if exists trg_supplier_payments_sync_po on public.supplier_payments;
create trigger trg_supplier_payments_sync_po
  after insert or update or delete on public.supplier_payments
  for each row
  execute function public._trg_supplier_payments_sync_po();

-- Backfill existing PO payment statuses
do $$
declare
  v_po_id uuid;
begin
  for v_po_id in select distinct purchase_order_id from public.supplier_payments where purchase_order_id is not null loop
    perform public._sync_purchase_order_payment_status(v_po_id);
  end loop;
end $$;

-- =====================================================================
-- 4. FIFO / CMP batch allocation: POS/exchange INSERT + real COGS sync
--    + safe release on damaged returns
-- =====================================================================
create or replace function public._allocate_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text;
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
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0;
    end if;

    for v_batch in
      select sb.id, sb.origin_type, sb.quantity_remaining, sb.unit_landed_cost_tnd
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0
      order by sb.received_at asc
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
      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id, v_item.id, null, 'LOCAL', v_needed, coalesce(v_item.unit_cost, 0), v_method
      );
      v_alloc_total_cost := v_alloc_total_cost + (v_needed * coalesce(v_item.unit_cost, 0));
      v_alloc_qty := v_alloc_qty + v_needed;
      v_count := v_count + 1;
    end if;

    -- Keep order_items.unit_cost aligned with real FIFO/CMP batch cost when real stock batches were allocated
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

create or replace function public._release_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alloc record;
  v_damaged_qty integer;
  v_restore_qty integer;
  v_count integer := 0;
begin
  for v_alloc in
    select id, order_item_id, batch_id, quantity
    from public.order_batch_allocations
    where order_id = _order_id and released_at is null
    for update
  loop
    -- Never return damaged/unsellable returned units back into sellable stock_batches
    select coalesce(sum(ri.quantity), 0)
    into v_damaged_qty
    from public.return_items ri
    join public.returns rt on rt.id = ri.return_id
    where rt.order_id = _order_id
      and ri.order_item_id = v_alloc.order_item_id
      and ri.processed_at is not null
      and ri.condition in ('damaged', 'unsellable');

    v_restore_qty := greatest(0, v_alloc.quantity - coalesce(v_damaged_qty, 0));

    if v_alloc.batch_id is not null and v_restore_qty > 0 then
      update public.stock_batches
      set quantity_remaining = quantity_remaining + v_restore_qty
      where id = v_alloc.batch_id;
    end if;

    update public.order_batch_allocations
    set released_at = now()
    where id = v_alloc.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._release_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public._trg_orders_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered') then
      perform public._allocate_order_batches_internal(new.id);
    end if;
    return new;
  end if;

  if new.status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered')
     and old.status is distinct from new.status then
    perform public._allocate_order_batches_internal(new.id);
  elsif new.status in ('cancelled', 'returned')
     and old.status is distinct from new.status then
    perform public._release_order_batches_internal(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_batch_allocation on public.orders;
create trigger trg_orders_batch_allocation
  after insert or update of status on public.orders
  for each row
  execute function public._trg_orders_batch_allocation();

-- Also allocate when order_items are inserted onto an already confirmed/delivered order (e.g. POS & exchanges)
create or replace function public._trg_order_items_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.order_status;
begin
  select status into v_status from public.orders where id = new.order_id;
  if v_status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered') then
    perform public._allocate_order_batches_internal(new.order_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_items_batch_allocation on public.order_items;
create trigger trg_order_items_batch_allocation
  after insert on public.order_items
  for each row
  execute function public._trg_order_items_batch_allocation();

-- Tighten get_origin_financial_summary permission
create or replace function public.get_origin_financial_summary(
  _from timestamptz default null,
  _to timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_method text;
  v_imp_po numeric(12,3) := 0;
  v_loc_po numeric(12,3) := 0;
  v_imp_paid numeric(12,3) := 0;
  v_loc_paid numeric(12,3) := 0;
  v_imp_stock numeric(12,3) := 0;
  v_loc_stock numeric(12,3) := 0;
  v_imp_cogs numeric(12,3) := 0;
  v_loc_cogs numeric(12,3) := 0;
  v_imp_rev numeric(12,3) := 0;
  v_loc_rev numeric(12,3) := 0;
begin
  if not (
    public.has_staff_permission('finances.view')
    or public.has_staff_permission('finances.manage')
    or public.has_staff_permission('analytics.view')
  ) then
    raise exception 'forbidden';
  end if;

  select coalesce(stock_valuation_method, 'FIFO') into v_method from public.store_settings limit 1;

  select
    coalesce(sum(case when origin_type = 'IMPORT' then total_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then total_tnd else 0 end), 0)
  into v_imp_po, v_loc_po
  from public.purchase_orders
  where status != 'CANCELLED'
    and (_from is null or created_at >= _from)
    and (_to is null or created_at <= _to);

  select
    coalesce(sum(case when s.origin_type = 'IMPORT' then sp.amount_tnd else 0 end), 0),
    coalesce(sum(case when s.origin_type = 'LOCAL' then sp.amount_tnd else 0 end), 0)
  into v_imp_paid, v_loc_paid
  from public.supplier_payments sp
  join public.suppliers s on s.id = sp.supplier_id
  where (_from is null or sp.paid_at >= _from)
    and (_to is null or sp.paid_at <= _to);

  select
    coalesce(sum(case when origin_type = 'IMPORT' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0)
  into v_imp_stock, v_loc_stock
  from public.stock_batches
  where quantity_remaining > 0;

  select
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oi.unit_price else 0 end), 0)
  into v_imp_cogs, v_loc_cogs, v_imp_rev, v_loc_rev
  from public.order_batch_allocations oba
  join public.order_items oi on oi.id = oba.order_item_id
  join public.orders o on o.id = oba.order_id
  where oba.released_at is null
    and o.archived_at is null
    and o.status not in ('cancelled', 'returned')
    and (_from is null or o.created_at >= _from)
    and (_to is null or o.created_at <= _to);

  return jsonb_build_object(
    'valuation_method', coalesce(v_method, 'FIFO'),
    'import', jsonb_build_object(
      'purchases_tnd', v_imp_po,
      'paid_tnd', v_imp_paid,
      'payable_tnd', greatest(v_imp_po - v_imp_paid, 0),
      'stock_value_tnd', v_imp_stock,
      'cogs_tnd', v_imp_cogs,
      'revenue_tnd', v_imp_rev,
      'gross_margin_tnd', v_imp_rev - v_imp_cogs
    ),
    'local', jsonb_build_object(
      'purchases_tnd', v_loc_po,
      'paid_tnd', v_loc_paid,
      'payable_tnd', greatest(v_loc_po - v_loc_paid, 0),
      'stock_value_tnd', v_loc_stock,
      'cogs_tnd', v_loc_cogs,
      'revenue_tnd', v_loc_rev,
      'gross_margin_tnd', v_loc_rev - v_loc_cogs
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', v_imp_po + v_loc_po,
      'paid_tnd', v_imp_paid + v_loc_paid,
      'payable_tnd', greatest((v_imp_po + v_loc_po) - (v_imp_paid + v_loc_paid), 0),
      'stock_value_tnd', v_imp_stock + v_loc_stock,
      'cogs_tnd', v_imp_cogs + v_loc_cogs,
      'revenue_tnd', v_imp_rev + v_loc_rev,
      'gross_margin_tnd', (v_imp_rev + v_loc_rev) - (v_imp_cogs + v_loc_cogs)
    )
  );
end;
$$;
revoke all on function public.get_origin_financial_summary(timestamptz, timestamptz) from public;
grant execute on function public.get_origin_financial_summary(timestamptz, timestamptz) to authenticated;

-- =====================================================================
-- 5. COD Synchronization + delivery_shipments.delivered_at (Section 4.3)
-- =====================================================================
alter table public.delivery_shipments
  add column if not exists delivered_at timestamptz;

update public.delivery_shipments ds
set delivered_at = coalesce(o.delivered_at, ds.updated_at, ds.created_at)
from public.orders o
where ds.order_id = o.id
  and ds.status = 'delivered'
  and ds.delivered_at is null;

update public.delivery_shipments
set delivered_at = coalesce(updated_at, created_at)
where status = 'delivered'
  and delivered_at is null;

create or replace function public._trg_delivery_shipments_delivered_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_delivery_shipments_delivered_at on public.delivery_shipments;
create trigger trg_delivery_shipments_delivered_at
  before insert or update of status on public.delivery_shipments
  for each row
  execute function public._trg_delivery_shipments_delivered_at();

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
revoke all on function public.collect_cod_payment(uuid, numeric, text, timestamptz, text) from public;
grant execute on function public.collect_cod_payment(uuid, numeric, text, timestamptz, text) to authenticated;

create or replace function public.reconcile_cod_shipment(_shipment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.delivery_shipments%rowtype;
  v_order public.orders%rowtype;
  v_provider_name text;
  v_net numeric(12,3);
begin
  if not (public.has_staff_permission('delivery.manage') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_ship from public.delivery_shipments where id = _shipment_id for update;
  if not found then
    raise exception 'Expédition introuvable.';
  end if;
  if v_ship.status <> 'delivered' then
    raise exception 'Seul un colis livré (delivered) peut être rapproché en COD.';
  end if;

  select name into v_provider_name from public.delivery_providers where id = v_ship.provider_id;
  v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));

  update public.delivery_shipments
  set reconciliation_status = 'reconciled',
      net_payable_tnd = v_net,
      reconciled_at = coalesce(reconciled_at, now()),
      updated_at = now()
  where id = _shipment_id;

  -- Synchronize linked order + cash_collections + finance_entries atomically (idempotent)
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
        coalesce(v_provider_name, 'Transporteur'),
        auth.uid(),
        'Rapprochement COD expédition ' || coalesce(v_ship.tracking_number, v_ship.id::text)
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
        'Rapprochement COD ' || coalesce(v_provider_name, 'Transporteur')
      )
      on conflict (dedupe_key) do nothing;

      insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
      values (
        v_order.id,
        v_order.status,
        v_order.status,
        'COD rapproché transporteur (' || coalesce(v_provider_name, 'Transporteur') || ') : ' || v_ship.cod_amount_tnd::text || ' TND (net ' || v_net::text || ' TND)',
        auth.uid()
      );
    end if;
  end if;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'delivery',
      'delivery.cod_reconciled',
      'COD réconcilié pour ' || coalesce(v_ship.order_reference, _shipment_id::text) || ' (net à recevoir : ' || v_net || ' DT)',
      'delivery_shipment',
      _shipment_id::text,
      jsonb_build_object(
        'order_id', v_ship.order_id,
        'order_reference', v_ship.order_reference,
        'cod_amount_tnd', v_ship.cod_amount_tnd,
        'net_payable_tnd', v_net
      )
    );
  end if;

  return jsonb_build_object('reconciled', true, 'net_payable_tnd', v_net);
end;
$$;
revoke all on function public.reconcile_cod_shipment(uuid) from public;
grant execute on function public.reconcile_cod_shipment(uuid) to authenticated;

-- =====================================================================
-- 6. Protect delivered order amounts from retroactive edits (Section 4.3)
-- =====================================================================
create or replace function public._trg_orders_protect_delivered_amounts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'delivered' and old.total > 0 and (
    new.subtotal is distinct from old.subtotal
    or new.discount_total is distinct from old.discount_total
    or new.delivery_fee is distinct from old.delivery_fee
    or new.total is distinct from old.total
  ) then
    raise exception 'cannot_modify_delivered_order_amounts';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_protect_delivered_amounts on public.orders;
create trigger trg_orders_protect_delivered_amounts
  before update on public.orders
  for each row
  execute function public._trg_orders_protect_delivered_amounts();

-- =====================================================================
-- 7. Security: rate_limit_hit 'track' scope + carrier secret protection
-- =====================================================================
create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|form|order|otp|track):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limits as r (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update
    set hits = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then 1
          else r.hits + 1
        end,
        window_start = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then now()
          else r.window_start
        end
  returning hits into v_hits;

  return v_hits <= _max;
end;
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated;

-- Protect delivery_providers secrets (config & webhook_secret) from browser queries.
-- In Postgres, column-level protection requires revoking table-level SELECT first, then granting safe columns only.
revoke select on table public.delivery_providers from anon, authenticated;
grant select (
  id, code, name, adapter_type, is_active,
  default_fee_tnd, cod_commission_pct, return_fee_tnd,
  api_base_url, created_at, updated_at
) on table public.delivery_providers to authenticated;

create or replace function public.staff_get_delivery_providers_runtime(_provider_id uuid default null)
returns table (
  id uuid,
  code text,
  name text,
  adapter_type text,
  is_active boolean,
  default_fee_tnd numeric,
  cod_commission_pct numeric,
  return_fee_tnd numeric,
  api_base_url text,
  webhook_secret text,
  config jsonb
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('delivery.manage') or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;

  return query
  select
    dp.id, dp.code, dp.name, dp.adapter_type, dp.is_active,
    dp.default_fee_tnd, dp.cod_commission_pct, dp.return_fee_tnd,
    dp.api_base_url, dp.webhook_secret, dp.config
  from public.delivery_providers dp
  where _provider_id is null or dp.id = _provider_id
  order by dp.name;
end;
$$;
revoke all on function public.staff_get_delivery_providers_runtime(uuid) from public;
grant execute on function public.staff_get_delivery_providers_runtime(uuid) to authenticated;

create or replace function public.staff_save_delivery_provider_api(
  _id uuid,
  _adapter_type text,
  _api_base_url text,
  _webhook_secret text,
  _config jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('delivery.manage') then
    raise exception 'forbidden';
  end if;

  update public.delivery_providers
  set
    adapter_type = coalesce(nullif(btrim(_adapter_type), ''), adapter_type),
    api_base_url = nullif(btrim(coalesce(_api_base_url, '')), ''),
    webhook_secret = nullif(btrim(coalesce(_webhook_secret, '')), ''),
    config = coalesce(_config, '{}'::jsonb),
    updated_at = now()
  where id = _id;
end;
$$;
revoke all on function public.staff_save_delivery_provider_api(uuid, text, text, text, jsonb) from public;
grant execute on function public.staff_save_delivery_provider_api(uuid, text, text, text, jsonb) to authenticated;

-- =====================================================================
-- 8. Fix run_audit_total log_audit_event argument order + service_role cron
-- =====================================================================
create or replace function public.run_audit_total(
  _scope text default 'full',
  _app_version text default '1.0.0'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_started timestamptz := clock_timestamp();
  v_email text;
  v_cnt integer;
  v_alert_days integer := 7;
  v_crit integer := 0;
  v_maj integer := 0;
  v_min integer := 0;
  v_ok integer := 0;
  v_untested integer := 0;
  v_score integer := 100;
begin
  if auth.uid() is not null and not (public.has_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if auth.uid() is not null then
    select email into v_email from auth.users where id = auth.uid();
  else
    v_email := 'system-cron';
  end if;
  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  insert into public.audit_runs (run_by, actor_email, scope, app_version, started_at)
  values (auth.uid(), v_email, coalesce(nullif(btrim(_scope), ''), 'full'), coalesce(nullif(btrim(_app_version), ''), '1.0.0'), v_started)
  returning id into v_run_id;

  -- 1. Catalogue: produits publiés sans image
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and not exists (select 1 from public.product_images pi where pi.product_id = p.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_missing_images',
    'Produits publiés sans image', 'منتجات منشورة بدون صور',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) publié(s) sans visuel.', v_cnt),
    format('%s منتج منشور بدون صور.', v_cnt),
    'Perte de conversion et fiches incomplètes.',
    'Ajouter au moins une image produit dans Catalogue > Produits.',
    jsonb_build_object('count', v_cnt)
  );

  -- 2. Catalogue: promo_price >= price
  select count(*) into v_cnt
  from public.products p
  where p.promo_price is not null and p.promo_price >= p.price;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_invalid_promo',
    'Prix promotionnels incohérents', 'أسعار ترويجية غير متناسقة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) avec prix promo >= prix normal.', v_cnt),
    format('%s منتج بسعر ترويجي أعلى أو يساوي السعر الأصلي.', v_cnt),
    'Affichage trompeur de remise sur le front-office.',
    'Corriger promo_price < price ou supprimer la promotion.',
    jsonb_build_object('count', v_cnt)
  );

  -- 3. Stock: stock négatif
  select count(*) into v_cnt from public.inventory where available < 0 or reserved < 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_negative',
    'Niveaux de stock négatifs', 'كميات مخزون سالبة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s variante(s) avec stock disponible ou réservé négatif.', v_cnt),
    format('%s متغير بمخزون متاح أو محجوز سالب.', v_cnt),
    'Risque de survendre un article indisponible.',
    'Effectuer un inventaire et un ajustement de stock autorisé.',
    jsonb_build_object('count', v_cnt)
  );

  -- 4. Stock & Lots: lots sans coût unitaire
  select count(*) into v_cnt from public.stock_batches where quantity_remaining > 0 and unit_landed_cost_tnd <= 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_batches_missing_cost',
    'Lots en stock sans coût unitaire', 'دفعات مخزون بدون تكلفة وحدة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s lot(s) actif(s) avec coût rendu <= 0 TND.', v_cnt),
    format('%s دفعة نشطة بتكلفة تساوي أو تقل عن 0 د.ت.', v_cnt),
    'Marges brutes surestimées.',
    'Vérifier les coûts d''achat ou la répartition du coût rendu.',
    jsonb_build_object('count', v_cnt)
  );

  -- 5. Commandes: incohérence de total
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total)) > 0.05;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Commandes', 'orders_total_mismatch',
    'Cohérence des totaux commandes', 'تطابق مجاميع الطلبات',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s commande(s) avec écart entre total et sous-total + livraison - remise.', v_cnt),
    format('%s طلب بفرق في الحساب الإجمالي.', v_cnt),
    'Écart comptable et risque d''erreur d''encaissement COD.',
    'Vérifier les lignes et remises des commandes concernées.',
    jsonb_build_object('count', v_cnt)
  );

  -- 6. COD & Paiements: commandes livrées COD non rapprochées
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and o.status = 'delivered'
    and o.payment_method = 'cod'
    and o.payment_status != 'paid'
    and o.delivered_at < now() - make_interval(days => v_alert_days)
    and not exists (
      select 1 from public.cash_collections cc
      where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected
    );
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'COD & paiements', 'cod_overdue_reconcile',
    'Colis livrés COD non rapprochés', 'طرود مسلمة لم تتم تسويتها مالياً',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s commande(s) COD livrée(s) depuis > %s j sans rapprochement.', v_cnt, v_alert_days),
    format('%s طلب دفع عند الاستلام مسلم منذ أكثر من %s أيام بدون تسوية.', v_cnt, v_alert_days),
    'Retard de trésorerie et risque de perte COD transporteur.',
    'Rapprocher les bordereaux dans Livraison & COD.',
    jsonb_build_object('count', v_cnt, 'threshold_days', v_alert_days)
  );

  -- 7. Livraison: expéditions sans numéro de suivi
  select count(*) into v_cnt
  from public.delivery_shipments ds
  where ds.status in ('picked_up', 'in_transit', 'out_for_delivery')
    and coalesce(btrim(ds.tracking_number), '') = '';
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Livraison', 'delivery_missing_tracking',
    'Expéditions en cours sans numéro de suivi', 'شحنات جارية بدون رقم تتبع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s expédition(s) en transit sans numéro de suivi.', v_cnt),
    format('%s شحنة في الطريق بدون رقم تتبع.', v_cnt),
    'Impossibilité de tracer le colis côté client et SAV.',
    'Compléter le numéro de bordereau dans Livraison & COD.',
    jsonb_build_object('count', v_cnt)
  );

  -- 8. Importations: dépenses saisies sans allocation de coût rendu
  select count(*) into v_cnt
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Importations', 'import_unallocated_costs',
    'Frais d''import non répartis', 'مصاريف استيراد غير موزعة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s dossier(s) d''import avec frais saisis sans calcul de coût rendu.', v_cnt),
    format('%s ملف استيراد بمصاريف غير موزعة على المنتجات.', v_cnt),
    'Coûts unitaires et marges import incomplets.',
    'Ouvrir Imports & Landed Cost et appliquer la clé de répartition.',
    jsonb_build_object('count', v_cnt)
  );

  -- 9. Achats locaux: commandes en retard de paiement
  select count(*) into v_cnt
  from public.purchase_orders po
  where po.origin_type = 'LOCAL'
    and po.payment_status != 'paid'
    and po.due_date is not null
    and po.due_date < current_date;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Achats locaux', 'local_overdue_payables',
    'Échéances fournisseurs locaux dépassées', 'فواتير موردين محليين متأخرة الدفع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s bon(s) de commande locaux non réglé(s) à échéance dépassée.', v_cnt),
    format('%s أمر شراء محلي متأخر عن تاريخ الاستحقاق.', v_cnt),
    'Risque de blocage d''approvisionnement local.',
    'Planifier le règlement dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 10. Finance: détection potentielle de paiement fournisseur en double
  select count(*) into v_cnt
  from (
    select supplier_id, amount_tnd, date_trunc('day', paid_at)
    from public.supplier_payments
    group by supplier_id, amount_tnd, date_trunc('day', paid_at)
    having count(*) > 1
  ) dup;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Finance', 'finance_duplicate_supplier_payments',
    'Doublons potentiels paiements fournisseurs', 'احتمال تكرار دفعات الموردين',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s groupe(s) de paiements identiques (même fournisseur/montant/jour).', v_cnt),
    format('%s مجموعة دفعات متطابقة لنفس المورد واليوم.', v_cnt),
    'Risque de double décaissement.',
    'Vérifier les références bancaires dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 11. CRM: doublons de téléphone dans les contacts actifs
  select count(*) into v_cnt
  from (
    select btrim(phone)
    from public.crm_contacts
    where not is_archived and coalesce(btrim(phone), '') <> ''
    group by btrim(phone)
    having count(*) > 1
  ) dup_phone;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'CRM & service', 'crm_duplicate_phones',
    'Doublons de numéros clients CRM', 'أرقام هواتف مكررة في إدارة العملاء',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s numéro(s) de téléphone présent(s) sur plusieurs fiches CRM actives.', v_cnt),
    format('%s رقم هاتف مكرر في ملفات العملاء.', v_cnt),
    'Historique client fragmenté.',
    'Fusionner ou archiver les fiches en double dans Clients & CRM.',
    jsonb_build_object('count', v_cnt)
  );

  -- 12. Intégrations: notifications en échec définitif
  if to_regclass('public.notification_outbox') is not null then
    execute 'select count(*) from public.notification_outbox where status in (''failed'', ''dead'')' into v_cnt;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'Notifications en échec (Email/SMS/WhatsApp)', 'إشعارات فاشلة في صندوق الإرسال',
      case when v_cnt > 0 then 'ERREUR' else 'OK' end,
      case when v_cnt > 0 then 'majeur' else 'information' end,
      format('%s message(s) en erreur ou abandonné(s) dans notification_outbox.', v_cnt),
      format('%s رسالة فاشلة في صندوق الإشعارات.', v_cnt),
      'Clients non notifiés des confirmations ou expéditions.',
      'Vérifier les clés API Email/SMS/WhatsApp et relancer via Notifications.',
      jsonb_build_object('count', v_cnt)
    );
  else
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'File notifications (outbox)', 'صندوق الإشعارات',
      'NON_CONFIGURE', 'information',
      'La table notification_outbox (migration 0051) n''est pas encore activée.',
      'جدول notification_outbox غير مفعل بعد.',
      'Appliquer la migration 0051_notification_outbox.sql.'
    );
  end if;

  -- 13. Marketing & SEO: produits publiés sans description FR ou AR
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and (coalesce(btrim(p.description_fr), '') = '' or coalesce(btrim(p.description_ar), '') = '');
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Marketing & SEO', 'seo_missing_bilingual_desc',
    'Descriptions FR/AR incomplètes', 'أوصاف المنتجات بالفرنسية/العربية غير مكتملة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s produit(s) publié(s) sans description complète FR + AR.', v_cnt),
    format('%s منتج منشور بوصف ناقص بالفرنسية أو العربية.', v_cnt),
    'Impact SEO et compréhension client en RTL.',
    'Compléter via Rédaction IA ou fiche produit.',
    jsonb_build_object('count', v_cnt)
  );

  -- 14. Contrôles transparents NON_TESTE / NON_CONFIGURE (Section 16.5)
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
  values
    (v_run_id, 'Sécurité', 'sec_mfa_enforcement', 'Vérification MFA administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'A_SURVEILLER', 'information', 'MFA AAL2 requis pour les accès administrateurs ; vérifier que chaque compte admin a un facteur TOTP actif.', 'المصادقة الثنائية مطلوبة للمسؤولين.', 'Activer TOTP sur chaque compte admin/direction dans Paramètres > Sécurité & MFA.'),
    (v_run_id, 'Sauvegardes', 'backup_restore_drill', 'Test de restauration sauvegarde chiffrée', 'اختبار استعادة النسخة الاحتياطية', 'NON_TESTE', 'information', 'La restauration réelle d''un dump chiffré (db-backup.yml) requiert une validation humaine périodique sur environnement isolé.', 'يتطلب اختبار الاستعادة تحققاً يدوياً دورياً.', 'Exécuter un test de restauration et consigner la date.'),
    (v_run_id, 'Performance', 'perf_load_test_500', 'Test de montée en charge 300–500 cmd/j', 'اختبار التحمل 300-500 طلب/يوم', 'NON_TESTE', 'information', 'Les tests de charge ne s''exécutent pas automatiquement en production.', 'اختبارات التحمل لا تُنفذ تلقائياً في بيئة الإنتاج.', 'Lancer un test de charge sur staging avant pic commercial.');

  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = v_run_id;

  v_score := greatest(0, least(100, 100 - (v_crit * 20) - (v_maj * 8) - (v_min * 3)));

  update public.audit_runs
  set
    finished_at = clock_timestamp(),
    duration_ms = greatest(1, extract(milliseconds from (clock_timestamp() - v_started))::integer),
    score_100 = v_score,
    summary = jsonb_build_object(
      'critique', v_crit,
      'majeur', v_maj,
      'mineur', v_min,
      'ok', v_ok,
      'untested', v_untested
    )
  where id = v_run_id;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'audit_total',
      'run',
      format('Audit Total exécuté — Score %s/100', v_score),
      'audit_run',
      v_run_id::text,
      jsonb_build_object('score_100', v_score, 'critique', v_crit, 'majeur', v_maj, 'mineur', v_min)
    );
  else
    insert into public.audit_logs (actor_email, module, action, entity, entity_id, summary, details)
    values (
      'system-cron',
      'audit_total',
      'run',
      'audit_run',
      v_run_id::text,
      format('Audit Total planifié exécuté — Score %s/100', v_score),
      jsonb_build_object('score_100', v_score, 'critique', v_crit, 'majeur', v_maj, 'mineur', v_min)
    );
  end if;

  return v_run_id;
end;
$$;
revoke all on function public.run_audit_total(text, text) from public;
grant execute on function public.run_audit_total(text, text) to authenticated, service_role;

-- Revoke direct RPC execute from trigger functions (triggers still fire automatically; closes Supabase security advisor 0028/0029)
revoke all on function public._trg_supplier_payments_sync_po() from public, anon, authenticated;
revoke all on function public._trg_orders_batch_allocation() from public, anon, authenticated;
revoke all on function public._trg_order_items_batch_allocation() from public, anon, authenticated;
revoke all on function public._trg_delivery_shipments_delivered_at() from public, anon, authenticated;
revoke all on function public._trg_orders_protect_delivered_amounts() from public, anon, authenticated;

notify pgrst, 'reload schema';
