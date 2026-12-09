-- 0180: GreenShop V5 §9 — Three Independent State Machines (Order, Shipment, Collection/Payment)
-- Adds explicit, decoupled state columns on orders, an immutable event log (order_state_events),
-- a central transactional SECURITY DEFINER transition service with idempotency keys,
-- and backward-compatible sync triggers with existing order/shipment/COD flows.

-- 1. Decoupled state columns on orders
alter table public.orders
  add column if not exists order_state text not null default 'PENDING_CONFIRMATION',
  add column if not exists shipment_state text not null default 'NOT_CREATED',
  add column if not exists collection_state text not null default 'NOT_DUE';

alter table public.orders
  drop constraint if exists orders_order_state_check,
  add constraint orders_order_state_check check (
    order_state in (
      'DRAFT',
      'PENDING_CONFIRMATION',
      'CONFIRMED',
      'PROCESSING',
      'READY_TO_PACK',
      'PACKED',
      'CANCELLED',
      'COMPLETED',
      'REVIEW_REQUIRED'
    )
  );

alter table public.orders
  drop constraint if exists orders_shipment_state_check,
  add constraint orders_shipment_state_check check (
    shipment_state in (
      'NOT_CREATED',
      'LABEL_CREATED',
      'READY_FOR_PICKUP',
      'HANDED_OVER',
      'IN_TRANSIT',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'DELIVERY_FAILED',
      'RETURN_TO_SENDER',
      'RETURNED'
    )
  );

alter table public.orders
  drop constraint if exists orders_collection_state_check,
  add constraint orders_collection_state_check check (
    collection_state in (
      'NOT_DUE',
      'COD_DUE',
      'CARRIER_REPORTED_COLLECTED',
      'PARTIALLY_REMITTED',
      'REMITTED',
      'RECONCILED',
      'DISPUTED',
      'REFUND_PENDING',
      'REFUNDED'
    )
  );

create index if not exists idx_orders_order_state on public.orders (order_state) where archived_at is null;
create index if not exists idx_orders_shipment_state on public.orders (shipment_state) where archived_at is null;
create index if not exists idx_orders_collection_state on public.orders (collection_state) where archived_at is null;

-- 2. Backfill existing orders deterministically from legacy status + payment_status + delivery_shipments
update public.orders o
set
  order_state = case o.status::text
    when 'pending' then 'PENDING_CONFIRMATION'
    when 'unreachable' then 'REVIEW_REQUIRED'
    when 'confirmed' then 'CONFIRMED'
    when 'preparing' then 'PROCESSING'
    when 'ready_to_ship' then 'PACKED'
    when 'shipped' then 'PACKED'
    when 'out_for_delivery' then 'PACKED'
    when 'delivered' then 'COMPLETED'
    when 'cancelled' then 'CANCELLED'
    when 'refused' then 'REVIEW_REQUIRED'
    when 'return_in_progress' then 'REVIEW_REQUIRED'
    when 'returned' then 'CANCELLED'
    else 'PENDING_CONFIRMATION'
  end,
  shipment_state = case o.status::text
    when 'ready_to_ship' then 'READY_FOR_PICKUP'
    when 'shipped' then 'IN_TRANSIT'
    when 'out_for_delivery' then 'OUT_FOR_DELIVERY'
    when 'delivered' then 'DELIVERED'
    when 'refused' then 'DELIVERY_FAILED'
    when 'return_in_progress' then 'RETURN_TO_SENDER'
    when 'returned' then 'RETURNED'
    else 'NOT_CREATED'
  end,
  collection_state = case
    when o.payment_status::text = 'refunded' then 'REFUNDED'
    when o.payment_status::text = 'paid' then 'RECONCILED'
    when o.status::text in ('shipped', 'out_for_delivery', 'delivered') and o.payment_method = 'cod' then 'COD_DUE'
    else 'NOT_DUE'
  end;

-- 3. Immutable State Machine Event Log (append-only)
create table if not exists public.order_state_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  domain text not null check (domain in ('order', 'shipment', 'collection')),
  from_state text not null,
  to_state text not null,
  actor_id uuid references auth.users(id),
  source text not null default 'admin',
  reason text,
  idempotency_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_state_events_order_created
  on public.order_state_events (order_id, created_at desc);

create index if not exists idx_order_state_events_domain
  on public.order_state_events (domain, created_at desc);

create unique index if not exists uq_order_state_events_idempotency
  on public.order_state_events (idempotency_key)
  where idempotency_key is not null;

alter table public.order_state_events enable row level security;

drop policy if exists "staff read order_state_events" on public.order_state_events;
create policy "staff read order_state_events"
  on public.order_state_events for select
  to authenticated
  using (
    public.is_admin()
    or public.has_permission('orders.view')
    or public.has_permission('orders.manage')
    or public.has_permission('delivery.manage')
    or public.has_permission('finances.view')
    or public.has_permission('finances.manage')
    or public.has_permission('audit.view')
  );

-- No direct client inserts/updates/deletes; transitions MUST go through central RPC.
revoke insert, update, delete on public.order_state_events from anon, authenticated;

-- 4. Validation helper for allowed transitions per domain
create or replace function public._is_valid_domain_transition(
  _domain text,
  _from text,
  _to text,
  _allow_reopen boolean default false
) returns boolean
language plpgsql
immutable
as $$
begin
  if _from = _to then
    return false;
  end if;

  if _domain = 'order' then
    if _from in ('CANCELLED', 'COMPLETED') and _allow_reopen then
      return _to = 'REVIEW_REQUIRED';
    end if;
    return case _from
      when 'DRAFT' then _to in ('PENDING_CONFIRMATION', 'CANCELLED')
      when 'PENDING_CONFIRMATION' then _to in ('CONFIRMED', 'REVIEW_REQUIRED', 'CANCELLED')
      when 'REVIEW_REQUIRED' then _to in ('CONFIRMED', 'PROCESSING', 'CANCELLED', 'COMPLETED')
      when 'CONFIRMED' then _to in ('PROCESSING', 'REVIEW_REQUIRED', 'CANCELLED')
      when 'PROCESSING' then _to in ('READY_TO_PACK', 'PACKED', 'REVIEW_REQUIRED', 'CANCELLED')
      when 'READY_TO_PACK' then _to in ('PACKED', 'REVIEW_REQUIRED', 'CANCELLED')
      when 'PACKED' then _to in ('COMPLETED', 'REVIEW_REQUIRED', 'CANCELLED')
      else false
    end;
  elsif _domain = 'shipment' then
    if _from in ('DELIVERED', 'RETURNED') and _allow_reopen then
      return _to in ('RETURN_TO_SENDER', 'DELIVERY_FAILED');
    end if;
    return case _from
      when 'NOT_CREATED' then _to in ('LABEL_CREATED', 'READY_FOR_PICKUP')
      when 'LABEL_CREATED' then _to in ('READY_FOR_PICKUP', 'HANDED_OVER', 'NOT_CREATED')
      when 'READY_FOR_PICKUP' then _to in ('HANDED_OVER', 'IN_TRANSIT')
      when 'HANDED_OVER' then _to in ('IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_TO_SENDER')
      when 'IN_TRANSIT' then _to in ('OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_TO_SENDER')
      when 'OUT_FOR_DELIVERY' then _to in ('DELIVERED', 'DELIVERY_FAILED', 'RETURN_TO_SENDER')
      when 'DELIVERY_FAILED' then _to in ('OUT_FOR_DELIVERY', 'RETURN_TO_SENDER', 'DELIVERED')
      when 'RETURN_TO_SENDER' then _to in ('RETURNED')
      else false
    end;
  elsif _domain = 'collection' then
    if _from in ('RECONCILED', 'REFUNDED') and _allow_reopen then
      return _to in ('DISPUTED', 'REFUND_PENDING');
    end if;
    return case _from
      when 'NOT_DUE' then _to in ('COD_DUE', 'REMITTED', 'RECONCILED', 'REFUND_PENDING')
      when 'COD_DUE' then _to in ('CARRIER_REPORTED_COLLECTED', 'PARTIALLY_REMITTED', 'REMITTED', 'RECONCILED', 'DISPUTED', 'NOT_DUE')
      when 'CARRIER_REPORTED_COLLECTED' then _to in ('PARTIALLY_REMITTED', 'REMITTED', 'RECONCILED', 'DISPUTED')
      when 'PARTIALLY_REMITTED' then _to in ('PARTIALLY_REMITTED', 'REMITTED', 'RECONCILED', 'DISPUTED')
      when 'REMITTED' then _to in ('RECONCILED', 'DISPUTED')
      when 'DISPUTED' then _to in ('CARRIER_REPORTED_COLLECTED', 'PARTIALLY_REMITTED', 'REMITTED', 'RECONCILED', 'REFUND_PENDING')
      when 'REFUND_PENDING' then _to in ('REFUNDED', 'DISPUTED')
      else false
    end;
  end if;

  return false;
end;
$$;

-- 5. Central Transactional Transition Service (V5 §9.6)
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

  -- Apply decoupled state update
  if _domain = 'order' then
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

-- 6. Backward-compatible sync trigger when legacy orders.status or payment_status changes
create or replace function public._sync_v5_states_from_legacy_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.order_state := case new.status::text
      when 'pending' then 'PENDING_CONFIRMATION'
      when 'unreachable' then 'REVIEW_REQUIRED'
      when 'confirmed' then 'CONFIRMED'
      when 'preparing' then 'PROCESSING'
      when 'ready_to_ship' then 'PACKED'
      when 'shipped' then 'PACKED'
      when 'out_for_delivery' then 'PACKED'
      when 'delivered' then 'COMPLETED'
      when 'cancelled' then 'CANCELLED'
      else new.order_state
    end;
    if new.payment_status::text = 'paid' then
      new.collection_state := 'RECONCILED';
    elsif new.payment_status::text = 'refunded' then
      new.collection_state := 'REFUNDED';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.order_state is not distinct from old.order_state then
      new.order_state := case new.status::text
        when 'pending' then 'PENDING_CONFIRMATION'
        when 'unreachable' then 'REVIEW_REQUIRED'
        when 'confirmed' then 'CONFIRMED'
        when 'preparing' then 'PROCESSING'
        when 'ready_to_ship' then 'PACKED'
        when 'shipped' then 'PACKED'
        when 'out_for_delivery' then 'PACKED'
        when 'delivered' then 'COMPLETED'
        when 'cancelled' then 'CANCELLED'
        when 'refused' then 'REVIEW_REQUIRED'
        when 'return_in_progress' then 'REVIEW_REQUIRED'
        when 'returned' then 'CANCELLED'
        else new.order_state
      end;
    end if;
    if new.shipment_state is not distinct from old.shipment_state then
      new.shipment_state := case new.status::text
        when 'ready_to_ship' then 'READY_FOR_PICKUP'
        when 'shipped' then 'IN_TRANSIT'
        when 'out_for_delivery' then 'OUT_FOR_DELIVERY'
        when 'delivered' then 'DELIVERED'
        when 'refused' then 'DELIVERY_FAILED'
        when 'return_in_progress' then 'RETURN_TO_SENDER'
        when 'returned' then 'RETURNED'
        else new.shipment_state
      end;
    end if;
    if new.collection_state = 'NOT_DUE'
       and new.payment_method = 'cod'
       and new.status::text in ('shipped', 'out_for_delivery', 'delivered') then
      new.collection_state := 'COD_DUE';
    end if;
  end if;

  if new.payment_status is distinct from old.payment_status
     and new.collection_state is not distinct from old.collection_state then
    if new.payment_status::text = 'paid' then
      new.collection_state := 'RECONCILED';
    elsif new.payment_status::text = 'refunded' then
      new.collection_state := 'REFUNDED';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_v5_states_from_legacy_order on public.orders;
create trigger trg_sync_v5_states_from_legacy_order
  before insert or update on public.orders
  for each row
  execute function public._sync_v5_states_from_legacy_order();
