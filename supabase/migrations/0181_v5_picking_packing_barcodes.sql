-- 0181: GreenShop V5 §11 & §12 — Picking, Packing, Handover & Barcode Scanning (P0.2)
-- Adds variant_barcodes (manufacturer/supplier/internal), fulfillment_tasks,
-- fulfillment_task_items, immutable warehouse_scan_logs, and transactional RPCs.

-- 1. Multi-barcode registry with origin tracking (V5 §6.5 & §12.1)
create table if not exists public.variant_barcodes (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  code text not null,
  origin text not null default 'internal' check (origin in ('manufacturer', 'supplier', 'internal')),
  is_primary boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  constraint uq_variant_barcodes_code unique (code)
);

create index if not exists idx_variant_barcodes_variant on public.variant_barcodes (variant_id);

-- Backfill existing product_variants.barcode entries into variant_barcodes
insert into public.variant_barcodes (variant_id, code, origin, is_primary)
select id, btrim(barcode), 'manufacturer', true
from public.product_variants
where barcode is not null and btrim(barcode) <> ''
on conflict (code) do nothing;

alter table public.variant_barcodes enable row level security;

drop policy if exists "staff read variant_barcodes" on public.variant_barcodes;
create policy "staff read variant_barcodes"
  on public.variant_barcodes for select
  to authenticated
  using (
    public.is_admin()
    or public.has_permission('products.view')
    or public.has_permission('products.manage')
    or public.has_permission('inventory.view')
    or public.has_permission('inventory.manage')
    or public.has_permission('orders.manage')
    or public.has_permission('delivery.manage')
  );

revoke insert, update, delete on public.variant_barcodes from anon, authenticated;

-- 2. Fulfillment Tasks (Picking & Packing per order — V5 §11)
create table if not exists public.fulfillment_tasks (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  assigned_to uuid references auth.users(id),
  status text not null default 'picking' check (
    status in ('pending', 'picking', 'picked', 'packing', 'packed', 'handed_over', 'blocked')
  ),
  packing_checklist jsonb not null default '{"items_verified": false, "protective_wrap": false, "invoice_enclosed": false}'::jsonb,
  parcel_weight_kg numeric(8,3),
  parcel_dimensions text,
  package_type text,
  exception_reason text,
  exception_approved_by uuid references auth.users(id),
  carrier_handover_ref text,
  handed_over_at timestamptz,
  handed_over_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_fulfillment_tasks_order unique (order_id)
);

create index if not exists idx_fulfillment_tasks_status on public.fulfillment_tasks (status, created_at desc);

create table if not exists public.fulfillment_task_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.fulfillment_tasks(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  sku text not null,
  product_name text not null,
  variant_label text,
  expected_qty integer not null check (expected_qty > 0),
  picked_qty integer not null default 0 check (picked_qty >= 0),
  damaged_qty integer not null default 0 check (damaged_qty >= 0),
  missing_qty integer not null default 0 check (missing_qty >= 0),
  status text not null default 'pending' check (status in ('pending', 'partial', 'picked', 'exception')),
  updated_at timestamptz not null default now(),
  constraint uq_fulfillment_task_items_order_item unique (task_id, order_item_id)
);

create index if not exists idx_fulfillment_task_items_task on public.fulfillment_task_items (task_id);

-- 3. Immutable Warehouse Scan Audit Log (V5 §12.1 & §12.2)
create table if not exists public.warehouse_scan_logs (
  id uuid primary key default gen_random_uuid(),
  context text not null check (context in ('receiving', 'picking', 'packing', 'inventory', 'return')),
  order_id uuid references public.orders(id) on delete set null,
  task_id uuid references public.fulfillment_tasks(id) on delete set null,
  scanned_code text not null,
  resolved_variant_id uuid references public.product_variants(id) on delete set null,
  expected_sku text,
  outcome text not null check (outcome in ('accepted', 'wrong_sku', 'over_quantity', 'not_found', 'damaged', 'missing')),
  qty integer not null default 1,
  actor_id uuid references auth.users(id),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_warehouse_scan_logs_task on public.warehouse_scan_logs (task_id, created_at desc);
create index if not exists idx_warehouse_scan_logs_order on public.warehouse_scan_logs (order_id, created_at desc);

alter table public.fulfillment_tasks enable row level security;
alter table public.fulfillment_task_items enable row level security;
alter table public.warehouse_scan_logs enable row level security;

drop policy if exists "staff read fulfillment_tasks" on public.fulfillment_tasks;
create policy "staff read fulfillment_tasks"
  on public.fulfillment_tasks for select to authenticated
  using (
    public.is_admin()
    or public.has_permission('orders.view')
    or public.has_permission('orders.manage')
    or public.has_permission('delivery.manage')
    or public.has_permission('inventory.manage')
  );

drop policy if exists "staff read fulfillment_task_items" on public.fulfillment_task_items;
create policy "staff read fulfillment_task_items"
  on public.fulfillment_task_items for select to authenticated
  using (
    public.is_admin()
    or public.has_permission('orders.view')
    or public.has_permission('orders.manage')
    or public.has_permission('delivery.manage')
    or public.has_permission('inventory.manage')
  );

drop policy if exists "staff read warehouse_scan_logs" on public.warehouse_scan_logs;
create policy "staff read warehouse_scan_logs"
  on public.warehouse_scan_logs for select to authenticated
  using (
    public.is_admin()
    or public.has_permission('orders.view')
    or public.has_permission('orders.manage')
    or public.has_permission('delivery.manage')
    or public.has_permission('inventory.manage')
    or public.has_permission('audit.view')
  );

revoke insert, update, delete on public.fulfillment_tasks from anon, authenticated;
revoke insert, update, delete on public.fulfillment_task_items from anon, authenticated;
revoke insert, update, delete on public.warehouse_scan_logs from anon, authenticated;

-- 4. RPC: Register or generate internal barcode for a variant (V5 §6.5 & §12.1)
create or replace function public.register_variant_barcode(
  _variant_id uuid,
  _code text default null,
  _origin text default 'internal',
  _is_primary boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_variant public.product_variants;
  v_code text;
  v_row public.variant_barcodes;
begin
  if not (public.is_admin() or public.has_permission('products.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_variant from public.product_variants where id = _variant_id for update;
  if not found then
    raise exception 'variant_not_found';
  end if;

  v_code := nullif(btrim(coalesce(_code, '')), '');
  if v_code is null then
    v_code := 'GS-' || upper(regexp_replace(coalesce(v_variant.sku, left(v_variant.id::text, 8)), '[^A-Za-z0-9\-]', '', 'g'));
  end if;

  if _is_primary then
    update public.variant_barcodes set is_primary = false where variant_id = _variant_id;
  end if;

  insert into public.variant_barcodes (variant_id, code, origin, is_primary, created_by)
  values (_variant_id, v_code, _origin, _is_primary, auth.uid())
  returning * into v_row;

  if _is_primary or v_variant.barcode is null then
    update public.product_variants set barcode = v_code where id = _variant_id;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'variant_id', v_row.variant_id,
    'code', v_row.code,
    'origin', v_row.origin,
    'is_primary', v_row.is_primary
  );
end;
$$;

revoke all on function public.register_variant_barcode(uuid, text, text, boolean) from public, anon;
grant execute on function public.register_variant_barcode(uuid, text, text, boolean) to authenticated;

-- 5. RPC: Start or claim a picking/packing task for an order (V5 §11.2)
create or replace function public.start_fulfillment_task(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_task public.fulfillment_tasks;
begin
  if not (public.is_admin() or public.has_permission('orders.manage') or public.has_permission('delivery.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;

  if v_order.order_state in ('CANCELLED', 'COMPLETED') then
    raise exception 'order_not_eligible_for_picking';
  end if;

  insert into public.fulfillment_tasks (order_id, assigned_to, status)
  values (_order_id, auth.uid(), 'picking')
  on conflict (order_id) do update
    set assigned_to = coalesce(public.fulfillment_tasks.assigned_to, excluded.assigned_to),
        updated_at = now()
  returning * into v_task;

  insert into public.fulfillment_task_items (
    task_id, order_item_id, variant_id, sku, product_name, variant_label, expected_qty
  )
  select
    v_task.id,
    oi.id,
    oi.variant_id,
    coalesce(nullif(btrim(oi.sku), ''), 'SKU-' || left(oi.id::text, 8)),
    oi.product_name,
    oi.variant_label,
    oi.quantity
  from public.order_items oi
  where oi.order_id = _order_id
  on conflict (task_id, order_item_id) do nothing;

  if v_order.order_state = 'CONFIRMED' then
    perform public.transition_order_domain_state(
      _order_id, 'order', 'PROCESSING', 'Picking task started', 'picking'
    );
  end if;

  return jsonb_build_object(
    'task_id', v_task.id,
    'order_id', v_task.order_id,
    'status', v_task.status,
    'assigned_to', v_task.assigned_to
  );
end;
$$;

revoke all on function public.start_fulfillment_task(uuid) from public, anon;
grant execute on function public.start_fulfillment_task(uuid) to authenticated;

-- 6. RPC: Scan a barcode or SKU during Picking (V5 §11.4 & §12.2)
create or replace function public.scan_picking_item(
  _task_id uuid,
  _code text,
  _qty integer default 1
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.fulfillment_tasks;
  v_clean text := btrim(coalesce(_code, ''));
  v_variant_id uuid;
  v_item public.fulfillment_task_items;
  v_expected_skus text[];
  v_remaining integer;
  v_all_picked boolean;
begin
  if not (public.is_admin() or public.has_permission('orders.manage') or public.has_permission('delivery.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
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
      context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, note
    ) values (
      'picking', v_task.order_id, _task_id, v_clean, v_variant_id,
      array_to_string(coalesce(v_expected_skus, array[]::text[]), ','),
      'wrong_sku', _qty, auth.uid(), 'Scanned SKU/barcode does not match order pick list'
    );
    return jsonb_build_object(
      'ok', false,
      'outcome', 'wrong_sku',
      'scanned_code', v_clean,
      'expected_skus', coalesce(v_expected_skus, array[]::text[])
    );
  end if;

  -- Check over-quantity
  if v_item.picked_qty + _qty > v_item.expected_qty then
    insert into public.warehouse_scan_logs (
      context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, note
    ) values (
      'picking', v_task.order_id, _task_id, v_clean, v_item.variant_id, v_item.sku,
      'over_quantity', _qty, auth.uid(),
      format('Attempted %s + %s > expected %s', v_item.picked_qty, _qty, v_item.expected_qty)
    );
    return jsonb_build_object(
      'ok', false,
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
    context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id
  ) values (
    'picking', v_task.order_id, _task_id, v_clean, v_item.variant_id, v_item.sku,
    'accepted', _qty, auth.uid()
  );

  select count(*) into v_remaining
  from public.fulfillment_task_items
  where task_id = _task_id and picked_qty < expected_qty;

  v_all_picked := (v_remaining = 0);

  if v_all_picked then
    update public.fulfillment_tasks
    set status = 'picked', updated_at = now()
    where id = _task_id;

    -- Move V5 Order State to READY_TO_PACK if currently PROCESSING
    if exists (select 1 from public.orders where id = v_task.order_id and order_state = 'PROCESSING') then
      perform public.transition_order_domain_state(
        v_task.order_id, 'order', 'READY_TO_PACK', 'All items picked and verified', 'picking'
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'outcome', 'accepted',
    'sku', v_item.sku,
    'picked_qty', v_item.picked_qty,
    'expected_qty', v_item.expected_qty,
    'all_picked', v_all_picked
  );
end;
$$;

revoke all on function public.scan_picking_item(uuid, text, integer) from public, anon;
grant execute on function public.scan_picking_item(uuid, text, integer) to authenticated;

-- 7. RPC: Report Missing or Damaged Item Exception during Picking/Packing (V5 §11.4)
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
    exception_reason = coalesce(nullif(btrim(_reason), ''), _type),
    updated_at = now()
  where id = _task_id;

  insert into public.warehouse_scan_logs (
    context, order_id, task_id, scanned_code, resolved_variant_id, expected_sku, outcome, qty, actor_id, note
  ) values (
    'picking', v_task.order_id, _task_id, v_item.sku, v_item.variant_id, v_item.sku,
    _type, _qty, auth.uid(), _reason
  );

  return jsonb_build_object(
    'ok', true,
    'task_status', 'blocked',
    'exception_type', _type,
    'sku', v_item.sku
  );
end;
$$;

revoke all on function public.report_picking_exception(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.report_picking_exception(uuid, uuid, text, integer, text) to authenticated;

-- 8. RPC: Complete Packing & Optional Carrier Handover (V5 §11.1 & §11.2)
create or replace function public.complete_packing_and_handover(
  _task_id uuid,
  _checklist jsonb default null,
  _weight_kg numeric default null,
  _dimensions text default null,
  _package_type text default null,
  _carrier_ref text default null,
  _handover boolean default false,
  _approve_exception boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.fulfillment_tasks;
  v_order public.orders;
  v_incomplete integer;
  v_next_task_status text;
begin
  if not (public.is_admin() or public.has_permission('orders.manage') or public.has_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_task from public.fulfillment_tasks where id = _task_id for update;
  if not found then raise exception 'task_not_found'; end if;

  select * into v_order from public.orders where id = v_task.order_id for update;

  select count(*) into v_incomplete
  from public.fulfillment_task_items
  where task_id = _task_id and picked_qty < expected_qty;

  if v_incomplete > 0 then
    if not (_approve_exception and public.is_admin()) then
      raise exception 'picking_incomplete_packing_blocked';
    end if;
  end if;

  v_next_task_status := case when _handover then 'handed_over' else 'packed' end;

  update public.fulfillment_tasks
  set
    status = v_next_task_status,
    packing_checklist = coalesce(_checklist, packing_checklist),
    parcel_weight_kg = coalesce(_weight_kg, parcel_weight_kg),
    parcel_dimensions = coalesce(nullif(btrim(_dimensions), ''), parcel_dimensions),
    package_type = coalesce(nullif(btrim(_package_type), ''), package_type),
    carrier_handover_ref = coalesce(nullif(btrim(_carrier_ref), ''), carrier_handover_ref),
    exception_approved_by = case when v_incomplete > 0 and _approve_exception then auth.uid() else exception_approved_by end,
    handed_over_at = case when _handover then now() else handed_over_at end,
    handed_over_by = case when _handover then auth.uid() else handed_over_by end,
    updated_at = now()
  where id = _task_id
  returning * into v_task;

  -- Advance Order State to PACKED if eligible
  if v_order.order_state in ('PROCESSING', 'READY_TO_PACK') then
    perform public.transition_order_domain_state(
      v_task.order_id, 'order', 'PACKED', 'Packing validated', 'packing'
    );
  end if;

  -- Advance Shipment State
  if _handover then
    if v_order.shipment_state = 'NOT_CREATED' then
      perform public.transition_order_domain_state(v_task.order_id, 'shipment', 'READY_FOR_PICKUP', 'Label ready', 'packing');
    end if;
    if exists (select 1 from public.orders where id = v_task.order_id and shipment_state in ('LABEL_CREATED', 'READY_FOR_PICKUP')) then
      perform public.transition_order_domain_state(
        v_task.order_id, 'shipment', 'HANDED_OVER',
        coalesce('Handover ref: ' || nullif(btrim(_carrier_ref), ''), 'Handed over to carrier'),
        'packing'
      );
    end if;
  else
    if v_order.shipment_state = 'NOT_CREATED' then
      perform public.transition_order_domain_state(
        v_task.order_id, 'shipment', 'READY_FOR_PICKUP', 'Parcel packed and ready for pickup', 'packing'
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'task_id', v_task.id,
    'status', v_task.status,
    'handed_over_at', v_task.handed_over_at
  );
end;
$$;

revoke all on function public.complete_packing_and_handover(uuid, jsonb, numeric, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.complete_packing_and_handover(uuid, jsonb, numeric, text, text, text, boolean, boolean) to authenticated;
