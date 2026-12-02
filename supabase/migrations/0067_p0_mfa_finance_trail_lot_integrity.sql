-- 0067: P0 fixes from the cahier des charges gap audit.
--   1. MFA enforced by the database (not only by the admin UI): a staff account that has a
--      verified TOTP factor gets no staff/admin rights on an AAL1 session; optional strict mode
--      (store_settings.enforce_staff_mfa) also blocks staff accounts that have no factor yet.
--   2. Financial records are never deleted silently: full audit trail (old/new rows) on every
--      finance/stock table, DELETE revoked from browser roles, deletions only through
--      admin_delete_finance_record (permission + mandatory reason + business guards).
--   3. Lot/origin integrity: manual stock entries create lots, removals consume lots FIFO,
--      unknown origin is recorded as UNASSIGNED (never guessed as LOCAL), origin can be
--      assigned afterwards, the Import/Local report shows the unassigned share, and
--      AUDIT TOTAL flags lot/stock drift and unassigned lots.
-- Additive and idempotent. Never edits earlier migrations.

-- =====================================================================
-- 1. MFA (Section 17)
-- =====================================================================
alter table public.store_settings
  add column if not exists enforce_staff_mfa boolean not null default false;

-- True when the current session may use staff rights.
-- * no user (service role / cron): true — role checks fail on their own for anon.
-- * AAL2 session: true.
-- * verified TOTP factor but AAL1 session (e.g. stolen password): false.
-- * no factor: true unless store_settings.enforce_staff_mfa.
create or replace function public.mfa_satisfied()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_aal text;
  v_enforce boolean;
begin
  if v_uid is null then
    return true;
  end if;
  begin
    v_aal := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal';
  exception when others then
    v_aal := null;
  end;
  if v_aal = 'aal2' then
    return true;
  end if;
  if exists (
    select 1 from auth.mfa_factors f
    where f.user_id = v_uid and f.status::text = 'verified'
  ) then
    return false;
  end if;
  select s.enforce_staff_mfa into v_enforce from public.store_settings s limit 1;
  return not coalesce(v_enforce, false);
end;
$$;
revoke all on function public.mfa_satisfied() from public, anon;
grant execute on function public.mfa_satisfied() to authenticated, service_role;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
     and public.mfa_satisfied()
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin','staff'))
     and public.mfa_satisfied()
$$;

create or replace function public.has_permission(_perm text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.is_admin()
    or (
      exists (
        select 1
        from public.user_rbac_roles ur
        join public.rbac_role_permissions rp on rp.role_code = ur.role_code
        where ur.user_id = auth.uid()
          and (ur.role_code = 'super_admin' or rp.permission_code = _perm)
      )
      and public.mfa_satisfied()
    );
$$;

-- Lets the admin UI tell "not staff" apart from "staff, but MFA step-up/enrolment needed".
create or replace function public.my_admin_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_aal text;
begin
  if v_uid is null then
    return jsonb_build_object('staff', false, 'admin', false);
  end if;
  begin
    v_aal := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal';
  exception when others then
    v_aal := null;
  end;
  return jsonb_build_object(
    'staff', exists (select 1 from public.user_roles where user_id = v_uid and role in ('admin', 'staff')),
    'admin', exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin'),
    'enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status::text = 'verified'),
    'aal', coalesce(v_aal, 'aal1'),
    'enforce', coalesce((select s.enforce_staff_mfa from public.store_settings s limit 1), false),
    'mfa_ok', public.mfa_satisfied()
  );
end;
$$;
revoke all on function public.my_admin_access() from public, anon;
grant execute on function public.my_admin_access() to authenticated;

-- =====================================================================
-- 2. Financial audit trail and controlled deletion (Sections 2, 5, 7)
-- =====================================================================
-- Row audit now keeps the previous version on UPDATE and the deletion reason when given.
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(current_setting('app.audit_reason', true), '');
  v_extra jsonb := case when v_reason is null then '{}'::jsonb else jsonb_build_object('reason', v_reason) end;
begin
  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id'),
          case when tg_op = 'DELETE' then jsonb_build_object('old', to_jsonb(old)) || v_extra
               when tg_op = 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)) || v_extra
               else jsonb_build_object('new', to_jsonb(new)) end);
  return coalesce(new, old);
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'suppliers', 'supplier_invoices', 'supplier_payments', 'purchase_orders', 'purchase_order_items',
    'import_shipments', 'import_expenses', 'landed_cost_allocations', 'exchange_rates',
    'operating_expenses', 'finance_entries', 'cash_collections', 'cod_remittances',
    'delivery_shipments', 'credit_notes', 'gift_cards', 'erp_attachments',
    'stock_batches', 'order_batch_allocations'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_audit_fin_%1$s on public.%1$I', t);
      execute format(
        'create trigger trg_audit_fin_%1$s after insert or update or delete on public.%1$I '
        'for each row execute function public.audit_row()', t);
      execute format('revoke delete on table public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- The only way to delete a financial record: permission + reason + business guards,
-- full row kept in audit_logs (via trg_audit_fin_*), plus a readable audit event.
create or replace function public.admin_delete_finance_record(
  _table text,
  _id uuid,
  _reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_perm text;
  v_reason text := btrim(coalesce(_reason, ''));
  v_status text;
  v_found boolean;
begin
  v_perm := case _table
    when 'suppliers' then 'suppliers.manage'
    when 'supplier_payments' then 'finances.manage'
    when 'supplier_invoices' then 'finances.manage'
    when 'operating_expenses' then 'finances.manage'
    when 'purchase_orders' then 'purchases.manage'
    when 'import_shipments' then 'imports.manage'
    when 'import_expenses' then 'imports.manage'
    when 'erp_attachments' then 'purchases.manage'
    when 'delivery_shipments' then 'delivery.manage'
    when 'gift_cards' then 'marketing.manage'
    else null
  end;
  if v_perm is null then
    raise exception 'table_not_deletable';
  end if;
  if not public.has_staff_permission(v_perm) then
    raise exception 'forbidden';
  end if;
  if length(v_reason) < 5 then
    raise exception 'reason_required';
  end if;

  execute format('select exists (select 1 from public.%I where id = $1)', _table) into v_found using _id;
  if not v_found then
    raise exception 'record_not_found';
  end if;

  -- Business guards: records that already carry history must be corrected, not deleted.
  if _table = 'suppliers' and (
    exists (select 1 from public.purchase_orders where supplier_id = _id)
    or exists (select 1 from public.supplier_payments where supplier_id = _id)
    or exists (select 1 from public.supplier_invoices where supplier_id = _id)
    or exists (select 1 from public.stock_batches where supplier_id = _id)
  ) then
    raise exception 'supplier_has_financial_history';
  elsif _table = 'purchase_orders' and (
    exists (select 1 from public.supplier_payments where purchase_order_id = _id)
    or exists (select 1 from public.supplier_invoices where purchase_order_id = _id)
    or exists (select 1 from public.stock_batches where purchase_order_id = _id)
    or exists (select 1 from public.purchase_order_items where purchase_order_id = _id and quantity_received > 0)
  ) then
    raise exception 'purchase_order_has_history';
  elsif _table = 'supplier_invoices' then
    select status into v_status from public.supplier_invoices where id = _id;
    if v_status in ('paid', 'partial') then
      raise exception 'invoice_paid_cannot_delete';
    end if;
  elsif _table = 'import_shipments' then
    select status into v_status from public.import_shipments where id = _id;
    if v_status = 'COMPLETED' or exists (select 1 from public.stock_batches where shipment_id = _id) then
      raise exception 'import_shipment_locked';
    end if;
  elsif _table = 'import_expenses' then
    if exists (
      select 1 from public.import_expenses e
      join public.import_shipments s on s.id = e.shipment_id
      where e.id = _id and s.status = 'COMPLETED'
    ) then
      raise exception 'import_shipment_locked';
    end if;
  elsif _table = 'delivery_shipments' then
    if exists (
      select 1 from public.delivery_shipments
      where id = _id and (reconciliation_status = 'reconciled' or cod_remittance_id is not null)
    ) then
      raise exception 'shipment_reconciled_cannot_delete';
    end if;
  elsif _table = 'gift_cards' then
    if exists (select 1 from public.gift_cards where id = _id and remaining_balance_tnd < initial_balance_tnd) then
      raise exception 'gift_card_used_cannot_delete';
    end if;
  end if;

  perform set_config('app.audit_reason', left(v_reason, 500), true);
  execute format('delete from public.%I where id = $1', _table) using _id;
  perform set_config('app.audit_reason', '', true);

  perform public.log_audit_event(
    'finance',
    'finance.delete_' || _table,
    format('Suppression %s : %s', _table, left(v_reason, 200)),
    _table,
    _id::text,
    jsonb_build_object('reason', left(v_reason, 500))
  );
end;
$$;
revoke all on function public.admin_delete_finance_record(text, uuid, text) from public, anon;
grant execute on function public.admin_delete_finance_record(text, uuid, text) to authenticated;

-- =====================================================================
-- 3. Lot / origin integrity (Sections 5.5, 5.6, 6)
-- =====================================================================
alter table public.stock_batches drop constraint if exists stock_batches_origin_type_check;
alter table public.stock_batches
  add constraint stock_batches_origin_type_check check (origin_type in ('IMPORT', 'LOCAL', 'UNASSIGNED'));

alter table public.order_batch_allocations drop constraint if exists order_batch_allocations_origin_type_check;
alter table public.order_batch_allocations
  add constraint order_batch_allocations_origin_type_check check (origin_type in ('IMPORT', 'LOCAL', 'UNASSIGNED'));

-- Lot created by a manual stock entry (restock, initial stock, received incoming, count surplus).
create or replace function public._create_manual_batch(
  _variant_id uuid,
  _quantity integer,
  _origin_type text,
  _unit_cost numeric,
  _prefix text default 'MAN'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origin text := upper(coalesce(nullif(btrim(_origin_type), ''), 'UNASSIGNED'));
  v_cost numeric(12,3);
  v_product uuid;
  v_id uuid;
begin
  if v_origin not in ('IMPORT', 'LOCAL', 'UNASSIGNED') then
    raise exception 'invalid_origin_type';
  end if;
  if _unit_cost is not null and _unit_cost < 0 then
    raise exception 'invalid_unit_cost';
  end if;
  select product_id into v_product from public.product_variants where id = _variant_id;
  if v_product is null then
    raise exception 'variant_not_found';
  end if;
  v_cost := coalesce(_unit_cost, (select cost from public.variant_costs where variant_id = _variant_id), 0);

  insert into public.stock_batches (
    batch_code, variant_id, product_id, quantity_initial, quantity_remaining,
    unit_landed_cost_tnd, origin_type, received_at
  ) values (
    _prefix || '-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
    _variant_id, v_product, _quantity, _quantity, v_cost, v_origin, now()
  ) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public._create_manual_batch(uuid, integer, text, numeric, text) from public, anon, authenticated;

-- Units leaving sellable stock outside an order (removal, damage) leave their lots, oldest first.
create or replace function public._consume_batches_fifo(_variant_id uuid, _quantity integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch record;
  v_left integer := _quantity;
  v_take integer;
begin
  for v_batch in
    select id, quantity_remaining from public.stock_batches
    where variant_id = _variant_id and quantity_remaining > 0
    order by received_at asc
    for update
  loop
    exit when v_left <= 0;
    v_take := least(v_left, v_batch.quantity_remaining);
    update public.stock_batches set quantity_remaining = quantity_remaining - v_take where id = v_batch.id;
    v_left := v_left - v_take;
  end loop;
  -- Any remainder means stock existed without lots: AUDIT TOTAL reports the drift.
  return _quantity - v_left;
end;
$$;
revoke all on function public._consume_batches_fifo(uuid, integer) from public, anon, authenticated;

-- Repaired units go back to the newest lot of the variant (or an UNASSIGNED lot if none).
-- ponytail: damaged units are not tracked per lot, so the original lot is unknown; track
-- damaged quantity per lot if the exact origin of repaired units ever matters.
create or replace function public._recredit_batches(_variant_id uuid, _quantity integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.stock_batches
  where variant_id = _variant_id
  order by received_at desc
  limit 1
  for update;
  if v_id is null then
    perform public._create_manual_batch(_variant_id, _quantity, 'UNASSIGNED', null, 'REP');
  else
    update public.stock_batches set quantity_remaining = quantity_remaining + _quantity where id = v_id;
  end if;
end;
$$;
revoke all on function public._recredit_batches(uuid, integer) from public, anon, authenticated;

create or replace function public.adjust_inventory(
  _variant_id uuid,
  _action text,
  _quantity int,
  _reason text,
  _origin_type text,
  _unit_cost numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost numeric(12,3);
  v_mid uuid;
  v_batch uuid;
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

  -- Keep lots in step with sellable stock.
  if _action in ('restock', 'initial', 'receive_incoming') then
    v_batch := public._create_manual_batch(_variant_id, _quantity, _origin_type, _unit_cost);
  elsif _action in ('remove', 'damage') then
    perform public._consume_batches_fifo(_variant_id, _quantity);
  elsif _action = 'repair_damaged' then
    perform public._recredit_batches(_variant_id, _quantity);
  end if;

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
      jsonb_build_object(
        'action', _action, 'quantity', _quantity, 'reason', left(trim(_reason), 200),
        'batch_id', v_batch, 'origin_type', upper(coalesce(nullif(btrim(_origin_type), ''), 'UNASSIGNED'))
      )
    );
  end if;
end;
$$;
revoke all on function public.adjust_inventory(uuid, text, int, text, text, numeric) from public, anon;
grant execute on function public.adjust_inventory(uuid, text, int, text, text, numeric) to authenticated;

-- Legacy 4-argument form (inventory counts, older clients): origin unknown -> UNASSIGNED lot.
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
begin
  perform public.adjust_inventory(_variant_id, _action, _quantity, _reason, null::text, null::numeric);
end;
$$;
revoke all on function public.adjust_inventory(uuid, text, int, text) from public, anon;
grant execute on function public.adjust_inventory(uuid, text, int, text) to authenticated;

-- Allocation: a shortfall without lots is recorded as UNASSIGNED, never guessed as LOCAL.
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

-- Per-variant comparison of sellable stock still to be allocated vs units held in lots.
-- expected = available + reserved - units already allocated to orders still holding a reservation.
create or replace function public._variant_lot_gaps()
returns table (variant_id uuid, expected_qty integer, lot_qty integer)
language sql
stable
security definer
set search_path = public
as $$
  select
    i.variant_id,
    (i.available + i.reserved - coalesce(a.qty, 0))::integer as expected_qty,
    coalesce(b.qty, 0)::integer as lot_qty
  from public.inventory i
  left join (
    select sb.variant_id, sum(sb.quantity_remaining) as qty
    from public.stock_batches sb
    group by sb.variant_id
  ) b on b.variant_id = i.variant_id
  left join (
    select oi.variant_id, sum(oba.quantity) as qty
    from public.order_batch_allocations oba
    join public.order_items oi on oi.id = oba.order_item_id
    join public.orders o on o.id = oba.order_id
    where oba.released_at is null and o.stock_state = 'reserved'
    group by oi.variant_id
  ) a on a.variant_id = i.variant_id
$$;
revoke all on function public._variant_lot_gaps() from public, anon, authenticated;

-- Backfill 1: allocations that were guessed as LOCAL without any lot are really unknown.
update public.order_batch_allocations
set origin_type = 'UNASSIGNED'
where batch_id is null and origin_type = 'LOCAL';

-- Backfill 2: stock that exists without lots gets an explicit opening lot to be assigned.
insert into public.stock_batches (
  batch_code, variant_id, product_id, quantity_initial, quantity_remaining,
  unit_landed_cost_tnd, origin_type, received_at
)
select
  'OUV-' || upper(substr(replace(g.variant_id::text, '-', ''), 1, 10)),
  g.variant_id,
  v.product_id,
  g.expected_qty - g.lot_qty,
  g.expected_qty - g.lot_qty,
  coalesce(vc.cost, 0),
  'UNASSIGNED',
  now()
from public._variant_lot_gaps() g
join public.product_variants v on v.id = g.variant_id
left join public.variant_costs vc on vc.variant_id = g.variant_id
where g.expected_qty > g.lot_qty
  and not exists (
    select 1 from public.stock_batches sb
    where sb.batch_code = 'OUV-' || upper(substr(replace(g.variant_id::text, '-', ''), 1, 10))
  );

-- Assign the real origin of an UNASSIGNED lot. Past sale costs are not recalculated;
-- the origin of units already sold from this lot is relabelled (traced by trg_audit_fin_*).
create or replace function public.assign_batch_origin(
  _batch_id uuid,
  _origin_type text,
  _unit_cost numeric default null,
  _supplier_id uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origin text := upper(btrim(coalesce(_origin_type, '')));
  v_current text;
begin
  if not (public.has_staff_permission('purchases.manage') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  if v_origin not in ('IMPORT', 'LOCAL') then
    raise exception 'invalid_origin_type';
  end if;
  if _unit_cost is not null and _unit_cost < 0 then
    raise exception 'invalid_unit_cost';
  end if;
  select origin_type into v_current from public.stock_batches where id = _batch_id for update;
  if v_current is null then
    raise exception 'batch_not_found';
  end if;
  if v_current <> 'UNASSIGNED' then
    raise exception 'batch_origin_already_set';
  end if;

  update public.stock_batches
  set origin_type = v_origin,
      unit_landed_cost_tnd = coalesce(_unit_cost, unit_landed_cost_tnd),
      supplier_id = coalesce(_supplier_id, supplier_id)
  where id = _batch_id;

  update public.order_batch_allocations
  set origin_type = v_origin
  where batch_id = _batch_id and origin_type = 'UNASSIGNED';

  perform public.log_audit_event(
    'inventory',
    'inventory.assign_batch_origin',
    format('Origine %s affectée au lot', v_origin),
    'stock_batch',
    _batch_id::text,
    jsonb_build_object('origin_type', v_origin, 'unit_cost', _unit_cost, 'supplier_id', _supplier_id)
  );
end;
$$;
revoke all on function public.assign_batch_origin(uuid, text, numeric, uuid) from public, anon;
grant execute on function public.assign_batch_origin(uuid, text, numeric, uuid) to authenticated;

-- Import / Local / Consolidated report with the unassigned share made visible.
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
  v_una_stock numeric(12,3) := 0;
  v_imp_cogs numeric(12,3) := 0;
  v_loc_cogs numeric(12,3) := 0;
  v_una_cogs numeric(12,3) := 0;
  v_imp_rev numeric(12,3) := 0;
  v_loc_rev numeric(12,3) := 0;
  v_una_rev numeric(12,3) := 0;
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
    coalesce(sum(case when origin_type = 'LOCAL' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'UNASSIGNED' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0)
  into v_imp_stock, v_loc_stock, v_una_stock
  from public.stock_batches
  where quantity_remaining > 0;

  select
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'UNASSIGNED' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'UNASSIGNED' then oba.quantity * oi.unit_price else 0 end), 0)
  into v_imp_cogs, v_loc_cogs, v_una_cogs, v_imp_rev, v_loc_rev, v_una_rev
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
    'unassigned', jsonb_build_object(
      'purchases_tnd', 0,
      'paid_tnd', 0,
      'payable_tnd', 0,
      'stock_value_tnd', v_una_stock,
      'cogs_tnd', v_una_cogs,
      'revenue_tnd', v_una_rev,
      'gross_margin_tnd', v_una_rev - v_una_cogs
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', v_imp_po + v_loc_po,
      'paid_tnd', v_imp_paid + v_loc_paid,
      'payable_tnd', greatest((v_imp_po + v_loc_po) - (v_imp_paid + v_loc_paid), 0),
      'stock_value_tnd', v_imp_stock + v_loc_stock + v_una_stock,
      'cogs_tnd', v_imp_cogs + v_loc_cogs + v_una_cogs,
      'revenue_tnd', v_imp_rev + v_loc_rev + v_una_rev,
      'gross_margin_tnd', (v_imp_rev + v_loc_rev + v_una_rev) - (v_imp_cogs + v_loc_cogs + v_una_cogs)
    )
  );
end;
$$;
revoke all on function public.get_origin_financial_summary(timestamptz, timestamptz) from public;
grant execute on function public.get_origin_financial_summary(timestamptz, timestamptz) to authenticated;

-- AUDIT TOTAL: lot checks added to every run (full or 'domain:Stock') right after the run row
-- is created, so they count in the score computed by run_audit_total.
create or replace function public._trg_audit_runs_lot_checks()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_only text := case when new.scope like 'domain:%' then nullif(btrim(substring(new.scope from 8)), '') else null end;
  v_cnt integer;
  v_entities jsonb;
begin
  if v_only is not null and v_only <> 'Stock' then
    return new;
  end if;

  select count(*) into v_cnt from public._variant_lot_gaps() g where g.expected_qty <> g.lot_qty;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.variant_id, 'label', s.sku, 'stock', s.expected_qty, 'lots', s.lot_qty)), '[]'::jsonb)
  into v_entities
  from (
    select g.variant_id, pv.sku, g.expected_qty, g.lot_qty
    from public._variant_lot_gaps() g
    join public.product_variants pv on pv.id = g.variant_id
    where g.expected_qty <> g.lot_qty
    limit 10
  ) s;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    new.id, 'Stock', 'stock_lot_drift',
    'Écart entre stock et lots', 'فرق بين المخزون والدفعات',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s variante(s) dont la quantité en lots ne correspond pas au stock vendable.', v_cnt),
    format('%s متغير لا تتطابق كمية دفعاته مع المخزون.', v_cnt),
    'Origine et coût des ventes faussés pour ces articles (rapports Import / Local).',
    'Contrôler les mouvements de ces articles (retours partiels, corrections) puis corriger le stock ou les lots.',
    jsonb_build_object('count', v_cnt, 'entities', v_entities)
  );

  select count(*) into v_cnt from public.stock_batches where origin_type = 'UNASSIGNED' and quantity_remaining > 0;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'label', s.batch_code, 'remaining', s.quantity_remaining)), '[]'::jsonb)
  into v_entities
  from (
    select id, batch_code, quantity_remaining from public.stock_batches
    where origin_type = 'UNASSIGNED' and quantity_remaining > 0
    order by received_at
    limit 10
  ) s;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    new.id, 'Stock', 'stock_lots_unassigned_origin',
    'Lots sans origine Import / Local', 'دفعات بدون مصدر',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s lot(s) en stock dont l''origine reste à affecter.', v_cnt),
    format('%s دفعة بدون مصدر محدد.', v_cnt),
    'La part « origine à affecter » n''est comptée ni en Import ni en Local.',
    'Affecter l''origine et le coût réel dans Stock > Lots.',
    jsonb_build_object('count', v_cnt, 'entities', v_entities)
  );
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_lot_checks() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_lot_checks on public.audit_runs;
create trigger trg_audit_runs_lot_checks
  after insert on public.audit_runs
  for each row
  execute function public._trg_audit_runs_lot_checks();
