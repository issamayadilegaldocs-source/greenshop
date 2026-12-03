-- 0074: stock states (cahier des charges: disponible, réservé, en préparation, en transit,
-- endommagé, retourné distingués) and split orders (commandes partiellement expédiées).
-- * stock_state_breakdown(): derived from orders and returns, no new counter and no new
--   stock write path.
-- * split_order(): moves not-yet-shipped lines into a "reliquat" order. The reservation stays
--   reserved; only the order lines, totals and lot allocations move.

alter table public.orders
  add column if not exists split_from_order_id uuid references public.orders(id) on delete set null;
create index if not exists idx_orders_split_from on public.orders(split_from_order_id)
  where split_from_order_id is not null;

-- "preparing" is a part of inventory.reserved. in_transit / returning have left the warehouse.
-- to_inspect: customer returns received and not yet processed.
create or replace function public.stock_state_breakdown()
returns table (variant_id uuid, preparing integer, in_transit integer, returning_qty integer, to_inspect integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('inventory.view') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  return query
  with lines as (
    select oi.variant_id as vid, oi.quantity as q,
           coalesce(g.status, o.status) as st,
           coalesce(g.stock_state, o.stock_state) as ss
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    left join public.seller_order_groups g on g.id = oi.seller_group_id
    where coalesce(g.status, o.status) in
      ('preparing', 'ready_to_ship', 'shipped', 'out_for_delivery', 'refused', 'return_in_progress')
    union all
    select ri.variant_id, ri.quantity, null, null
    from public.return_items ri
    join public.returns r on r.id = ri.return_id
    where r.status = 'received' and ri.processed_at is null
  )
  select l.vid,
    coalesce(sum(l.q) filter (where l.st in ('preparing', 'ready_to_ship') and l.ss = 'reserved'), 0)::int,
    coalesce(sum(l.q) filter (where l.st in ('shipped', 'out_for_delivery') and l.ss = 'consumed'), 0)::int,
    coalesce(sum(l.q) filter (where l.st in ('refused', 'return_in_progress') and l.ss = 'consumed'), 0)::int,
    coalesce(sum(l.q) filter (where l.st is null), 0)::int
  from lines l
  group by l.vid;
end;
$$;
revoke all on function public.stock_state_breakdown() from public, anon;
grant execute on function public.stock_state_breakdown() to authenticated;

-- A split order is not a new purchase: no "order created" message to the customer.
create or replace function public._trg_order_created_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only online orders (stock reserved at creation); POS sales are consumed immediately and not notified.
  -- Totals are written just after the insert, so the worker re-reads the order when it sends.
  if new.stock_state = 'reserved' and new.split_from_order_id is null then
    perform public._enqueue_order_notification(new.id, 'order_created');
  end if;
  return new;
end;
$$;

-- _items: [{"order_item_id": uuid, "quantity": int}] = what moves to the new order.
create or replace function public.split_order(_order_id uuid, _items jsonb, _note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.orders;
  v_item public.order_items;
  r record;
  v_new_id uuid;
  v_new_ref text;
  v_new_status public.order_status;
  v_group_id uuid;
  v_new_group uuid;
  v_disc numeric(12,3);
  v_moved_sub numeric(12,3) := 0;
  v_moved_item_disc numeric(12,3) := 0;
  v_all_item_disc numeric(12,3);
  v_moved_disc numeric(12,3);
  v_total_qty int;
  v_moved_qty int := 0;
begin
  if not public.has_permission('orders.manage') then raise exception 'forbidden'; end if;

  select * into v_o from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_o.status not in ('pending', 'unreachable', 'confirmed', 'preparing', 'ready_to_ship')
     or v_o.stock_state <> 'reserved' then
    raise exception 'split_not_allowed_status';
  end if;
  -- ponytail: paid, gift card, loyalty and marketplace orders need money allocation rules; refused
  -- until the business defines them.
  if v_o.payment_status <> 'unpaid' or coalesce(v_o.gift_card_amount, 0) > 0
     or coalesce(v_o.loyalty_discount, 0) > 0 then
    raise exception 'split_not_allowed_payment';
  end if;
  if exists (select 1 from public.seller_order_groups where order_id = _order_id and seller_id is not null) then
    raise exception 'split_not_allowed_marketplace';
  end if;
  if exists (select 1 from public.delivery_shipments
             where order_id = _order_id and status not in ('failed_delivery', 'returned_to_origin')) then
    raise exception 'split_not_allowed_shipment';
  end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'invalid_items';
  end if;

  select sum(quantity), coalesce(sum(discount_amount), 0) into v_total_qty, v_all_item_disc
  from public.order_items where order_id = _order_id;

  -- Lot allocations are rebuilt for both orders after the lines move.
  perform public._release_order_batches_internal(_order_id);

  v_new_status := case when v_o.status in ('pending', 'unreachable') then 'pending' else 'confirmed' end;
  v_new_ref := v_o.reference || '-R' ||
    (1 + (select count(*) from public.orders where split_from_order_id = _order_id));

  insert into public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions, status,
    payment_status, payment_method, subtotal, discount_total, delivery_fee, total, channel,
    delivery_zone_id, pickup_warehouse_id, stock_state, confirmed_at, split_from_order_id
  ) values (
    v_new_ref, v_o.user_id, v_o.customer_name, v_o.phone, v_o.email, v_o.city, v_o.address,
    v_o.instructions, v_new_status, 'unpaid', v_o.payment_method, 0, 0, 0, 0, v_o.channel,
    v_o.delivery_zone_id, v_o.pickup_warehouse_id, 'reserved',
    case when v_new_status = 'confirmed' then now() end, _order_id
  ) returning id into v_new_id;

  select id into v_group_id from public.seller_order_groups where order_id = _order_id and seller_id is null;
  if v_group_id is not null then
    insert into public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total, commission_rate, commission_fixed,
      commission_total, net_amount, stock_state
    ) values (v_new_id, null, v_new_status, 0, 0, 0, 0, 0, 0, 'reserved')
    returning id into v_new_group;
  end if;

  for r in
    select (e->>'order_item_id')::uuid as item_id, sum((e->>'quantity')::int)::int as q
    from jsonb_array_elements(_items) e
    group by 1
  loop
    select * into v_item from public.order_items where id = r.item_id and order_id = _order_id;
    if not found or r.q is null or r.q < 1 or r.q > v_item.quantity then raise exception 'invalid_items'; end if;
    v_disc := round(v_item.discount_amount * r.q / v_item.quantity, 3);
    v_moved_qty := v_moved_qty + r.q;
    v_moved_sub := v_moved_sub + v_item.unit_price * r.q;
    v_moved_item_disc := v_moved_item_disc + v_disc;

    if r.q = v_item.quantity then
      update public.order_items set order_id = v_new_id, seller_group_id = v_new_group where id = v_item.id;
    else
      update public.order_items
      set quantity = quantity - r.q,
          line_total = unit_price * (quantity - r.q),
          discount_amount = discount_amount - v_disc
      where id = v_item.id;
      insert into public.order_items (
        order_id, product_id, variant_id, product_name, variant_label, sku, image_url, unit_price,
        unit_cost, quantity, line_total, discount_amount, seller_group_id
      ) values (
        v_new_id, v_item.product_id, v_item.variant_id, v_item.product_name, v_item.variant_label,
        v_item.sku, v_item.image_url, v_item.unit_price, v_item.unit_cost, r.q,
        v_item.unit_price * r.q, v_disc, v_new_group
      );
    end if;
  end loop;

  if v_moved_qty >= v_total_qty then raise exception 'split_would_empty_order'; end if;

  -- Order discount follows the lines when it is allocated to them, else it is shared pro rata.
  v_moved_disc := case
    when v_all_item_disc = v_o.discount_total then v_moved_item_disc
    else round(v_o.discount_total * v_moved_sub / nullif(v_o.subtotal, 0), 3)
  end;
  v_moved_disc := coalesce(v_moved_disc, 0);

  -- The delivery fee stays on the original order: the reliquat ships free.
  update public.orders
  set subtotal = v_moved_sub, discount_total = v_moved_disc, total = v_moved_sub - v_moved_disc
  where id = v_new_id;
  update public.orders
  set subtotal = subtotal - v_moved_sub,
      discount_total = discount_total - v_moved_disc,
      total = total - (v_moved_sub - v_moved_disc)
  where id = _order_id;

  if v_group_id is not null then
    update public.seller_order_groups g
    set subtotal = o.subtotal, discount_total = o.discount_total, net_amount = o.subtotal - o.discount_total
    from public.orders o
    where g.order_id = o.id and g.seller_id is null and o.id in (_order_id, v_new_id);
    insert into public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    values (v_new_group, null, v_new_status, 'Reliquat de ' || v_o.reference, auth.uid());
  end if;

  if v_o.status in ('confirmed', 'preparing', 'ready_to_ship') then
    perform public._allocate_order_batches_internal(_order_id);
    perform public._allocate_order_batches_internal(v_new_id);
  end if;

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values
    (v_new_id, null, v_new_status, 'Reliquat de ' || v_o.reference, auth.uid()),
    (_order_id, v_o.status, v_o.status,
     left('Commande fractionnée : ' || v_new_ref || coalesce(' — ' || nullif(btrim(_note), ''), ''), 500), auth.uid());

  return v_new_id;
end;
$$;
revoke all on function public.split_order(uuid, jsonb, text) from public, anon;
grant execute on function public.split_order(uuid, jsonb, text) to authenticated;
