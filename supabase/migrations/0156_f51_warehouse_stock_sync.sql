-- 0156: F-51 — Real-time warehouse_stock synchronization from batches, transfers & pickup/POS orders,
-- plus 4-status store availability (in_stock, low_stock, order_48h, out_of_stock).

create or replace function public._adjust_warehouse_stock(
  _warehouse_id uuid,
  _variant_id uuid,
  _delta integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wh uuid := coalesce(_warehouse_id, (select id from public.warehouses where is_default = true order by created_at limit 1));
begin
  if v_wh is null or _variant_id is null or coalesce(_delta, 0) = 0 then
    return;
  end if;

  insert into public.warehouse_stock (warehouse_id, variant_id, quantity, updated_at)
  values (v_wh, _variant_id, greatest(0, _delta), now())
  on conflict (warehouse_id, variant_id) do update
    set quantity = greatest(0, public.warehouse_stock.quantity + _delta),
        updated_at = now();
end;
$$;
revoke all on function public._adjust_warehouse_stock(uuid, uuid, integer) from public, anon, authenticated;

-- Sync warehouse_stock from stock_batches (receptions, manual lots, FIFO decrements, returns)
create or replace function public._trg_stock_batches_sync_wh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delta integer;
begin
  if tg_op = 'INSERT' then
    v_delta := coalesce(new.quantity_remaining, 0);
    if v_delta <> 0 then
      perform public._adjust_warehouse_stock(new.warehouse_id, new.variant_id, v_delta);
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    v_delta := coalesce(new.quantity_remaining, 0) - coalesce(old.quantity_remaining, 0);
    if v_delta <> 0 then
      perform public._adjust_warehouse_stock(coalesce(new.warehouse_id, old.warehouse_id), new.variant_id, v_delta);
    end if;
    return new;
  end if;
  return new;
end;
$$;
revoke all on function public._trg_stock_batches_sync_wh() from public, anon, authenticated;

drop trigger if exists trg_stock_batches_sync_wh on public.stock_batches;
create trigger trg_stock_batches_sync_wh
  after insert or update of quantity_remaining on public.stock_batches
  for each row execute function public._trg_stock_batches_sync_wh();

-- Sync warehouse_stock from warehouse_transfers (completed inter-warehouse transfers)
create or replace function public._trg_warehouse_transfers_sync_wh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.variant_id is null or coalesce(new.quantity, 0) <= 0 then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.status = 'completed')
     or (tg_op = 'UPDATE' and new.status = 'completed' and old.status is distinct from 'completed') then
    if new.from_warehouse_id is not null then
      perform public._adjust_warehouse_stock(new.from_warehouse_id, new.variant_id, -new.quantity);
    end if;
    if new.to_warehouse_id is not null then
      perform public._adjust_warehouse_stock(new.to_warehouse_id, new.variant_id, new.quantity);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public._trg_warehouse_transfers_sync_wh() from public, anon, authenticated;

drop trigger if exists trg_warehouse_transfers_sync_wh on public.warehouse_transfers;
create trigger trg_warehouse_transfers_sync_wh
  after insert or update of status on public.warehouse_transfers
  for each row execute function public._trg_warehouse_transfers_sync_wh();

-- Backfill warehouse_stock from existing positive stock_batches
insert into public.warehouse_stock (warehouse_id, variant_id, quantity, updated_at)
select
  coalesce(sb.warehouse_id, (select id from public.warehouses where is_default = true order by created_at limit 1)) as warehouse_id,
  sb.variant_id,
  sum(sb.quantity_remaining)::int as quantity,
  now()
from public.stock_batches sb
where sb.quantity_remaining > 0
  and coalesce(sb.warehouse_id, (select id from public.warehouses where is_default = true order by created_at limit 1)) is not null
group by 1, 2
on conflict (warehouse_id, variant_id) do update
  set quantity = excluded.quantity,
      updated_at = now();

-- 4-status availability RPC: in_stock | low_stock | order_48h | out_of_stock
create or replace function public.get_product_store_availability(_product_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_low_thresh int := 3;
  v_total_stock int := 0;
  v_result jsonb;
begin
  select greatest(0, coalesce((value->>'low_stock_threshold')::int, 3))
    into v_low_thresh
    from public.app_settings
   where key = 'features.pos_availability';

  select greatest(
    coalesce((
      select sum(ws.quantity)::int
      from public.warehouse_stock ws
      join public.product_variants pv on pv.id = ws.variant_id and pv.product_id = _product_id and pv.is_active = true
      join public.warehouses w on w.id = ws.warehouse_id and w.is_active = true
    ), 0),
    coalesce((
      select sum(inv.available)::int
      from public.inventory inv
      join public.product_variants pv on pv.id = inv.variant_id and pv.product_id = _product_id and pv.is_active = true
    ), 0)
  ) into v_total_stock;

  with prod_stock as (
    select
      w.id as warehouse_id,
      w.name_fr,
      w.name_ar,
      w.city,
      w.address,
      w.phone,
      w.allow_click_collect,
      w.dispatch_delay_fr,
      w.dispatch_delay_ar,
      coalesce((
        select sum(ws.quantity)::int
        from public.warehouse_stock ws
        join public.product_variants pv on pv.id = ws.variant_id and pv.product_id = _product_id and pv.is_active = true
        where ws.warehouse_id = w.id
      ), 0) as qty
    from public.warehouses w
    where w.is_active = true and (w.is_public_store = true or w.allow_click_collect = true)
    order by w.is_default desc, w.name_fr asc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'warehouse_id', warehouse_id,
    'name_fr', name_fr,
    'name_ar', name_ar,
    'city', city,
    'address', address,
    'phone', phone,
    'allow_click_collect', allow_click_collect,
    'dispatch_delay_fr', dispatch_delay_fr,
    'dispatch_delay_ar', dispatch_delay_ar,
    'quantity', qty,
    'status', case
      when qty > v_low_thresh then 'in_stock'
      when qty > 0 then 'low_stock'
      when v_total_stock > 0 then 'order_48h'
      else 'out_of_stock'
    end
  )), '[]'::jsonb)
  into v_result
  from prod_stock;

  return v_result;
end;
$$;
revoke all on function public.get_product_store_availability(uuid) from public;
grant execute on function public.get_product_store_availability(uuid) to anon, authenticated;
