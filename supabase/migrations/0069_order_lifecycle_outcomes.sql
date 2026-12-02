-- 0069: order lifecycle with the outcomes of Section 4.1 (uses the enum values of 0068).
--
--   pending ──> unreachable ──> confirmed ──> preparing ──> ready_to_ship ──> shipped
--      │             │                            │               │             │
--      └─> confirmed  └─> cancelled               └─> shipped     └─> cancelled  ├─> out_for_delivery ─> delivered ─> returned
--                                                                                └─> refused ─> return_in_progress ─> returned
--
-- * unreachable: stock stays reserved; the order goes back to confirmed or is cancelled.
-- * refused / return_in_progress: the parcel is with the carrier, stock stays out of the warehouse.
-- * returned after refused / return_in_progress: the parcel is back, stock returns to sale
--   (movement delivery_return) and lots are released; no revenue was booked.
-- * returned after delivered: unchanged (customer return, financial regularisation).
-- Additive and idempotent. Never edits earlier migrations.

-- ---------------------------------------------------------------------
-- Ranks used to derive the order status from its fulfilment group(s)
-- ---------------------------------------------------------------------
create or replace function public._order_status_rank(_status public.order_status)
returns int language sql immutable set search_path = public as $$
  select case _status
    when 'pending' then 0
    when 'unreachable' then 1
    when 'confirmed' then 2
    when 'preparing' then 3
    when 'ready_to_ship' then 4
    when 'shipped' then 5
    when 'out_for_delivery' then 6
    when 'refused' then 7
    when 'return_in_progress' then 8
    when 'delivered' then 9
    else 99
  end
$$;

create or replace function public._order_status_from_rank(_rank int)
returns public.order_status language sql immutable set search_path = public as $$
  select case _rank
    when 0 then 'pending'::public.order_status
    when 1 then 'unreachable'::public.order_status
    when 2 then 'confirmed'::public.order_status
    when 3 then 'preparing'::public.order_status
    when 4 then 'ready_to_ship'::public.order_status
    when 5 then 'shipped'::public.order_status
    when 6 then 'out_for_delivery'::public.order_status
    when 7 then 'refused'::public.order_status
    when 8 then 'return_in_progress'::public.order_status
    else 'delivered'::public.order_status
  end
$$;

-- Single source of truth for allowed transitions (also mirrored in src/lib/orders.ts).
create or replace function public._order_transition_allowed(_from public.order_status, _to public.order_status)
returns boolean language sql immutable set search_path = public as $$
  select case _from
    when 'pending' then _to in ('confirmed', 'unreachable', 'cancelled')
    when 'unreachable' then _to in ('confirmed', 'cancelled')
    when 'confirmed' then _to in ('preparing', 'cancelled')
    when 'preparing' then _to in ('ready_to_ship', 'shipped', 'cancelled')
    when 'ready_to_ship' then _to in ('shipped', 'cancelled')
    when 'shipped' then _to in ('out_for_delivery', 'delivered', 'refused', 'cancelled')
    when 'out_for_delivery' then _to in ('delivered', 'refused', 'cancelled')
    when 'refused' then _to in ('return_in_progress', 'returned')
    when 'return_in_progress' then _to in ('returned')
    when 'delivered' then _to in ('returned')
    else false
  end
$$;

-- ---------------------------------------------------------------------
-- Fulfilment group status (all storefront orders have one platform group)
-- ---------------------------------------------------------------------
create or replace function public._apply_group_status(
  _group_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group public.seller_order_groups;
  v_order public.orders;
  r record;
  v_rev numeric(12,3);
  v_cogs numeric(12,3);
  v_disc numeric(12,3);
begin
  select * into v_group from public.seller_order_groups where id = _group_id for update;
  if not found then raise exception 'seller_group_not_found'; end if;
  if v_group.status = _status then raise exception 'same_status'; end if;
  if v_group.status in ('cancelled', 'returned') then raise exception 'invalid_transition'; end if;
  if v_group.status = 'delivered' and _status <> 'returned' then raise exception 'invalid_transition'; end if;
  if _status = 'returned' and v_group.status not in ('delivered', 'refused', 'return_in_progress') then
    raise exception 'invalid_transition';
  end if;
  if v_group.status in ('refused', 'return_in_progress') and _status not in ('return_in_progress', 'returned') then
    raise exception 'invalid_transition';
  end if;

  select * into v_order from public.orders where id = v_group.order_id;

  -- Stock leaves the warehouse exactly once.
  if _status in ('shipped', 'out_for_delivery', 'delivered', 'refused', 'return_in_progress')
     and v_group.stock_state = 'reserved' then
    for r in
      select variant_id, sum(quantity)::int q
      from public.order_items
      where seller_group_id = _group_id
      group by variant_id
      order by variant_id
    loop
      perform public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, v_order.id, null, _actor);
    end loop;
    update public.seller_order_groups set stock_state = 'consumed' where id = _group_id;
    v_group.stock_state := 'consumed';
  end if;

  if _status = 'cancelled' then
    if v_group.stock_state = 'reserved' then
      for r in
        select variant_id, sum(quantity)::int q
        from public.order_items
        where seller_group_id = _group_id
        group by variant_id
        order by variant_id
      loop
        perform public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, v_order.id, null, _actor);
      end loop;
    elsif v_group.stock_state = 'consumed' then
      for r in
        select variant_id, sum(quantity)::int q
        from public.order_items
        where seller_group_id = _group_id
        group by variant_id
        order by variant_id
      loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, v_order.id, null, _actor);
      end loop;
    end if;
    update public.seller_order_groups set stock_state = 'released' where id = _group_id;
    v_group.stock_state := 'released';
  end if;

  if _status = 'returned' then
    if v_group.status = 'delivered' then
      -- Customer return after delivery: financial regularisation and restock.
      perform public._finalize_direct_order_return(v_order.id, _group_id, _note, _actor);
    elsif v_group.stock_state = 'consumed' then
      -- Refused parcel back at the warehouse: back to sale, nothing was booked.
      for r in
        select variant_id, sum(quantity)::int q
        from public.order_items
        where seller_group_id = _group_id
        group by variant_id
        order by variant_id
      loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Colis refusé retourné ' || v_order.reference, v_order.id, null, _actor);
      end loop;
    end if;
    update public.seller_order_groups set stock_state = 'released' where id = _group_id;
    v_group.stock_state := 'released';
  end if;

  update public.seller_order_groups
  set status = _status,
      delivered_at = case when _status = 'delivered' then now() else delivered_at end
  where id = _group_id;

  insert into public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
  values (_group_id, v_group.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  if _status = 'delivered' then
    if v_group.seller_id is null then
      select coalesce(sum(line_total - discount_amount), 0),
             coalesce(sum(unit_cost * quantity), 0),
             coalesce(sum(discount_amount), 0)
      into v_rev, v_cogs, v_disc
      from public.order_items
      where seller_group_id = _group_id;

      insert into public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
      values
        ('revenue', v_rev, v_order.id, 'revenue:' || v_order.id, _actor),
        ('cogs', v_cogs, v_order.id, 'cogs:' || v_order.id, _actor),
        ('discount', v_disc, v_order.id, 'discount:' || v_order.id, _actor)
      on conflict (dedupe_key) do nothing;
    else
      insert into public.finance_entries (entry_type, amount, order_id, seller_id, seller_group_id, dedupe_key, created_by, note)
      values (
        'commission', v_group.commission_total + v_group.commission_fixed, v_order.id, v_group.seller_id, _group_id,
        'commission:' || _group_id, _actor, 'Commission ' || v_group.commission_rate::text || '%'
      )
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
end;
$$;
revoke execute on function public._apply_group_status(uuid, public.order_status, text, uuid) from public, anon, authenticated;

create or replace function public._refresh_order_status_from_groups(_order_id uuid, _actor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_total int;
  v_cancelled int;
  v_delivered int;
  v_returned int;
  v_min int;
  v_target public.order_status;
begin
  select * into v_order from public.orders where id = _order_id for update;
  if not found then return; end if;

  select count(*),
         count(*) filter (where status = 'cancelled'),
         count(*) filter (where status = 'delivered'),
         count(*) filter (where status = 'returned')
  into v_total, v_cancelled, v_delivered, v_returned
  from public.seller_order_groups
  where order_id = _order_id;

  if v_total = 0 then return; end if;

  if v_cancelled = v_total then
    v_target := 'cancelled';
  elsif v_returned = v_total then
    v_target := 'returned';
  elsif v_delivered + v_returned + v_cancelled = v_total and v_delivered > 0 then
    v_target := 'delivered';
  else
    select min(public._order_status_rank(status))
    into v_min
    from public.seller_order_groups
    where order_id = _order_id and status not in ('cancelled', 'returned');

    if v_min is null then
      v_target := case when v_returned > 0 then 'returned'::public.order_status else 'cancelled'::public.order_status end;
    else
      v_target := public._order_status_from_rank(v_min);
    end if;
  end if;

  if v_order.status = v_target then return; end if;

  update public.orders
  set status = v_target,
      stock_state = case
        when v_target in ('cancelled', 'returned') then 'released'::public.stock_state
        when v_target in ('shipped', 'out_for_delivery', 'delivered', 'refused', 'return_in_progress') then 'consumed'::public.stock_state
        else stock_state
      end,
      confirmed_at = case when v_target = 'confirmed' then coalesce(confirmed_at, now()) else confirmed_at end,
      shipped_at   = case when v_target = 'shipped' then coalesce(shipped_at, now()) else shipped_at end,
      delivered_at = case when v_target = 'delivered' then coalesce(delivered_at, now()) else delivered_at end,
      cancelled_at = case when v_target = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end
  where id = _order_id;

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (_order_id, v_order.status, v_target, 'Mise à jour du statut', _actor);

  if v_target = 'delivered' then
    insert into public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
    values ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    on conflict (dedupe_key) do nothing;
  end if;

  if v_order.user_id is not null then
    insert into public.notifications (user_id, title, body, link)
    values (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || v_target::text, '/my-orders');
  end if;
end;
$$;
revoke execute on function public._refresh_order_status_from_groups(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Order status (staff, carriers)
-- ---------------------------------------------------------------------
create or replace function public._apply_order_status(
  _order_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_group public.seller_order_groups;
  r record;
  v_cogs numeric(12,3);
  v_has_groups boolean;
begin
  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_order.status = _status then raise exception 'same_status'; end if;
  if not public._order_transition_allowed(v_order.status, _status) then
    raise exception 'invalid_transition';
  end if;

  select exists (select 1 from public.seller_order_groups where order_id = _order_id) into v_has_groups;

  if v_has_groups then
    if _status = 'returned' then
      for v_group in select * from public.seller_order_groups where order_id = _order_id loop
        -- Order refused / returning: only refused parcels come back. A sibling group a seller
        -- already delivered stays a sale (the order then settles on delivered).
        if v_group.status = 'delivered' and v_order.status <> 'delivered' then
          continue;
        end if;
        if v_group.status in ('delivered', 'refused', 'return_in_progress') then
          perform public._apply_group_status(v_group.id, 'returned', _note, _actor);
        elsif v_group.status not in ('returned', 'cancelled') then
          raise exception 'invalid_transition';
        end if;
      end loop;
    elsif _status = 'cancelled' then
      for v_group in
        select * from public.seller_order_groups
        where order_id = _order_id and status not in ('cancelled', 'returned')
      loop
        if v_group.status = 'delivered' then raise exception 'invalid_transition'; end if;
        perform public._apply_group_status(v_group.id, 'cancelled', _note, _actor);
      end loop;
    else
      for v_group in select * from public.seller_order_groups where order_id = _order_id loop
        if v_group.status in ('cancelled', 'returned') then continue; end if;
        if public._order_status_rank(v_group.status) >= public._order_status_rank(_status) then continue; end if;
        perform public._apply_group_status(v_group.id, _status, _note, _actor);
      end loop;
    end if;

    perform public._refresh_order_status_from_groups(_order_id, _actor);

    if _status = 'returned' and v_order.payment_status = 'paid' then
      update public.orders
      set payment_status = 'refunded'
      where id = _order_id and status = 'returned' and payment_status = 'paid';
    end if;

    return;
  end if;

  -- Orders without fulfilment groups (POS, legacy)
  if _status in ('shipped', 'delivered', 'refused', 'return_in_progress') and v_order.stock_state = 'reserved' then
    for r in
      select variant_id, sum(quantity)::int q
      from public.order_items
      where order_id = _order_id
      group by variant_id
      order by variant_id
    loop
      perform public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, _order_id, null, _actor);
    end loop;
    update public.orders set stock_state = 'consumed' where id = _order_id;
    v_order.stock_state := 'consumed';
  end if;

  if _status = 'cancelled' then
    if v_order.stock_state = 'reserved' then
      for r in
        select variant_id, sum(quantity)::int q
        from public.order_items
        where order_id = _order_id
        group by variant_id
        order by variant_id
      loop
        perform public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, _order_id, null, _actor);
      end loop;
    elsif v_order.stock_state = 'consumed' then
      for r in
        select variant_id, sum(quantity)::int q
        from public.order_items
        where order_id = _order_id
        group by variant_id
        order by variant_id
      loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, _order_id, null, _actor);
      end loop;
    end if;
    update public.orders set stock_state = 'released' where id = _order_id;
  end if;

  if _status = 'returned' then
    if v_order.status = 'delivered' then
      perform public._finalize_direct_order_return(_order_id, null, _note, _actor);
    elsif v_order.stock_state = 'consumed' then
      for r in
        select variant_id, sum(quantity)::int q
        from public.order_items
        where order_id = _order_id
        group by variant_id
        order by variant_id
      loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Colis refusé retourné ' || v_order.reference, _order_id, null, _actor);
      end loop;
    end if;
    update public.orders
    set stock_state = 'released',
        payment_status = case when payment_status = 'paid' then 'refunded'::public.payment_status else payment_status end
    where id = _order_id;
  end if;

  if _status = 'delivered' then
    select coalesce(sum(unit_cost * quantity), 0) into v_cogs from public.order_items where order_id = _order_id;
    insert into public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
    values
      ('revenue', v_order.subtotal - v_order.discount_total, _order_id, 'revenue:' || _order_id, _actor),
      ('cogs', v_cogs, _order_id, 'cogs:' || _order_id, _actor),
      ('discount', v_order.discount_total, _order_id, 'discount:' || _order_id, _actor),
      ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    on conflict (dedupe_key) do nothing;
  end if;

  update public.orders
  set status = _status,
      confirmed_at = case when _status = 'confirmed' then now() else confirmed_at end,
      shipped_at   = case when _status = 'shipped' then now() else shipped_at end,
      delivered_at = case when _status = 'delivered' then now() else delivered_at end,
      cancelled_at = case when _status = 'cancelled' then now() else cancelled_at end
  where id = _order_id;

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (_order_id, v_order.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  if v_order.user_id is not null then
    insert into public.notifications (user_id, title, body, link)
    values (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || _status::text, '/my-orders');
  end if;
end;
$$;
revoke execute on function public._apply_order_status(uuid, public.order_status, text, uuid) from public, anon, authenticated;

-- Carriers: pickup also from ready_to_ship; a parcel sent back to the shipper becomes
-- "retour en cours" (staff marks it returned once received and checked).
create or replace function public.carrier_apply_order_status(_order_id uuid, _status public.order_status)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.order_status;
begin
  if _status not in ('shipped', 'out_for_delivery', 'delivered', 'return_in_progress') then
    return false;
  end if;

  select status into v_status from public.orders where id = _order_id;
  if not found then
    return false;
  end if;

  if _status = 'return_in_progress' then
    if v_status in ('shipped', 'out_for_delivery') then
      perform public._apply_order_status(_order_id, 'refused', 'Transporteur : livraison refusée / échouée', null);
      v_status := 'refused';
    end if;
    if v_status = 'refused' then
      perform public._apply_order_status(_order_id, 'return_in_progress', 'Transporteur : retour à l''expéditeur', null);
      return true;
    end if;
    return v_status = 'return_in_progress';
  end if;

  -- A carrier cannot pick up an order the shop has not prepared yet.
  if v_status not in ('preparing', 'ready_to_ship', 'shipped', 'out_for_delivery') then
    return false;
  end if;

  if v_status in ('preparing', 'ready_to_ship') then
    perform public._apply_order_status(_order_id, 'shipped', 'Prise en charge transporteur', null);
    v_status := 'shipped';
  end if;
  if v_status = _status then
    return true;
  end if;
  if _status = 'out_for_delivery' and v_status = 'shipped' then
    perform public._apply_order_status(_order_id, 'out_for_delivery', 'Transporteur : en livraison', null);
    return true;
  end if;
  if _status = 'delivered' then
    perform public._apply_order_status(_order_id, 'delivered', 'Transporteur : livré', null);
    return true;
  end if;
  return false;
end;
$$;
revoke all on function public.carrier_apply_order_status(uuid, public.order_status) from public, anon, authenticated;
grant execute on function public.carrier_apply_order_status(uuid, public.order_status) to service_role;

-- Customers may cancel while the shop still cannot reach them (stock is only reserved).
create or replace function public.cancel_my_order(_order_id uuid, _reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v from public.orders where id = _order_id;
  if not found or v.user_id is distinct from auth.uid() then raise exception 'order_not_found'; end if;
  if v.status not in ('pending', 'unreachable') then raise exception 'cannot_cancel'; end if;
  perform public._apply_order_status(_order_id, 'cancelled', coalesce('Annulée par le client. ' || _reason, 'Annulée par le client'), auth.uid());
end $$;
revoke execute on function public.cancel_my_order(uuid, text) from public, anon;
grant execute on function public.cancel_my_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Lot allocation triggers: allocate from confirmation on, whatever the next step
-- ---------------------------------------------------------------------
create or replace function public._trg_orders_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status in ('confirmed', 'preparing', 'ready_to_ship', 'shipped', 'out_for_delivery', 'delivered', 'refused', 'return_in_progress') then
      perform public._allocate_order_batches_internal(new.id);
    end if;
    return new;
  end if;

  if new.status in ('confirmed', 'preparing', 'ready_to_ship', 'shipped', 'out_for_delivery', 'delivered', 'refused', 'return_in_progress')
     and old.status is distinct from new.status then
    perform public._allocate_order_batches_internal(new.id);
  elsif new.status in ('cancelled', 'returned')
     and old.status is distinct from new.status then
    perform public._release_order_batches_internal(new.id);
  end if;
  return new;
end;
$$;
revoke all on function public._trg_orders_batch_allocation() from public, anon, authenticated;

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
  if v_status in ('confirmed', 'preparing', 'ready_to_ship', 'shipped', 'out_for_delivery', 'delivered', 'refused', 'return_in_progress') then
    perform public._allocate_order_batches_internal(new.order_id);
  end if;
  return new;
end;
$$;
revoke all on function public._trg_order_items_batch_allocation() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- AUDIT TOTAL: orders stuck in an outcome status (Section 4.2 "en attente trop longtemps")
-- ---------------------------------------------------------------------
create or replace function public._trg_audit_runs_order_outcomes()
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
  if v_only is not null and v_only <> 'Commandes' then
    return new;
  end if;

  -- ponytail: fixed thresholds (72 h injoignable, 10 j refus/retour); make them store_settings if tuned.
  select count(*), coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'label', s.reference, 'status', s.status)) filter (where s.rn <= 10), '[]'::jsonb)
  into v_cnt, v_entities
  from (
    select o.id, o.reference, o.status, row_number() over (order by o.updated_at) as rn
    from public.orders o
    where o.archived_at is null
      and (
        (o.status = 'unreachable' and o.updated_at < now() - interval '72 hours')
        or (o.status in ('refused', 'return_in_progress') and o.updated_at < now() - interval '10 days')
      )
  ) s;

  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    new.id, 'Commandes', 'orders_outcome_stuck',
    'Commandes bloquées (injoignable, refus, retour)', 'طلبات عالقة (غير متاح، رفض، إرجاع)',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s commande(s) injoignable(s) depuis plus de 72 h ou refusée(s) / en retour depuis plus de 10 jours.', v_cnt),
    format('%s طلب عالق.', v_cnt),
    'Stock immobilisé chez le transporteur ou réservé sans perspective de vente.',
    'Relancer le client ou le transporteur, puis confirmer, annuler ou marquer la commande retournée.',
    jsonb_build_object('count', v_cnt, 'entities', v_entities)
  );
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_order_outcomes() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_order_outcomes on public.audit_runs;
create trigger trg_audit_runs_order_outcomes
  after insert on public.audit_runs
  for each row
  execute function public._trg_audit_runs_order_outcomes();
