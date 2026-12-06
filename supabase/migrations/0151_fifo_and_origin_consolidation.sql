-- 0151: Lot 1 (F-28 & F-30)
-- F-30: Ensure deterministic FIFO lot consumption (received_at asc, id asc) and default FIFO valuation.
-- F-28: Ensure consolidated payable_tnd equals import.payable_tnd + local.payable_tnd to the millime
--       even when one circuit has an overpayment/credit, with zero double counting.

update public.store_settings
   set stock_valuation_method = 'FIFO'
 where stock_valuation_method is null;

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
      order by sb.received_at asc, sb.id asc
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
  v_imp_payable numeric(12,3) := 0;
  v_loc_payable numeric(12,3) := 0;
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

  v_imp_payable := greatest(v_imp_po - v_imp_paid, 0);
  v_loc_payable := greatest(v_loc_po - v_loc_paid, 0);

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
      'purchases_tnd', round(v_imp_po, 3),
      'paid_tnd', round(v_imp_paid, 3),
      'payable_tnd', round(v_imp_payable, 3),
      'stock_value_tnd', round(v_imp_stock, 3),
      'cogs_tnd', round(v_imp_cogs, 3),
      'revenue_tnd', round(v_imp_rev, 3),
      'gross_margin_tnd', round(v_imp_rev - v_imp_cogs, 3)
    ),
    'local', jsonb_build_object(
      'purchases_tnd', round(v_loc_po, 3),
      'paid_tnd', round(v_loc_paid, 3),
      'payable_tnd', round(v_loc_payable, 3),
      'stock_value_tnd', round(v_loc_stock, 3),
      'cogs_tnd', round(v_loc_cogs, 3),
      'revenue_tnd', round(v_loc_rev, 3),
      'gross_margin_tnd', round(v_loc_rev - v_loc_cogs, 3)
    ),
    'unassigned', jsonb_build_object(
      'purchases_tnd', 0,
      'paid_tnd', 0,
      'payable_tnd', 0,
      'stock_value_tnd', round(v_una_stock, 3),
      'cogs_tnd', round(v_una_cogs, 3),
      'revenue_tnd', round(v_una_rev, 3),
      'gross_margin_tnd', round(v_una_rev - v_una_cogs, 3)
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', round(v_imp_po + v_loc_po, 3),
      'paid_tnd', round(v_imp_paid + v_loc_paid, 3),
      'payable_tnd', round(v_imp_payable + v_loc_payable, 3),
      'stock_value_tnd', round(v_imp_stock + v_loc_stock + v_una_stock, 3),
      'cogs_tnd', round(v_imp_cogs + v_loc_cogs + v_una_cogs, 3),
      'revenue_tnd', round(v_imp_rev + v_loc_rev + v_una_rev, 3),
      'gross_margin_tnd', round((v_imp_rev + v_loc_rev + v_una_rev) - (v_imp_cogs + v_loc_cogs + v_una_cogs), 3)
    )
  );
end;
$$;
revoke all on function public.get_origin_financial_summary(timestamptz, timestamptz) from public;
grant execute on function public.get_origin_financial_summary(timestamptz, timestamptz) to authenticated;
