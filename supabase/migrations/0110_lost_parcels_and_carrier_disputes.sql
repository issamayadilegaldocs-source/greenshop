-- 0110: lost and damaged parcels, and carrier disputes with their follow-up history
-- (cahier des charges §4.3). Marking a parcel does not move stock or money: the team decides that.
alter table public.delivery_shipments drop constraint if exists delivery_shipments_status_check;
alter table public.delivery_shipments add constraint delivery_shipments_status_check check (
  status in ('created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'failed_delivery',
             'returned_to_origin', 'lost', 'damaged')
);

create table if not exists public.delivery_disputes (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.delivery_shipments(id) on delete restrict,
  subject text not null,
  claimed_amount_tnd numeric(12,3) not null default 0 check (claimed_amount_tnd >= 0),
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.delivery_dispute_events (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.delivery_disputes(id) on delete restrict,
  note text not null,
  status text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_delivery_dispute_events on public.delivery_dispute_events(dispute_id, created_at);

alter table public.delivery_disputes enable row level security;
alter table public.delivery_dispute_events enable row level security;
revoke all on public.delivery_disputes, public.delivery_dispute_events from anon, authenticated;
grant select on public.delivery_disputes, public.delivery_dispute_events to authenticated;
grant all on public.delivery_disputes, public.delivery_dispute_events to service_role;
drop policy if exists delivery_disputes_staff_read on public.delivery_disputes;
create policy delivery_disputes_staff_read on public.delivery_disputes for select to authenticated using (public.is_staff());
drop policy if exists delivery_dispute_events_staff_read on public.delivery_dispute_events;
create policy delivery_dispute_events_staff_read on public.delivery_dispute_events for select to authenticated using (public.is_staff());

create or replace function public.open_delivery_dispute(_tracking text, _subject text, _amount numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ship uuid; v_id uuid;
begin
  if not (public.is_admin() or public.has_permission('delivery.manage') or public.has_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;
  if coalesce(length(btrim(_subject)), 0) < 2 then raise exception 'cash_reason_required'; end if;
  select id into v_ship from public.delivery_shipments
  where upper(tracking_number) = upper(btrim(_tracking)) or upper(order_reference) = upper(btrim(_tracking))
  order by created_at desc limit 1;
  if v_ship is null then raise exception 'shipment_not_found'; end if;
  insert into public.delivery_disputes (shipment_id, subject, claimed_amount_tnd)
  values (v_ship, left(btrim(_subject), 300), coalesce(_amount, 0)) returning id into v_id;
  insert into public.delivery_dispute_events (dispute_id, note, status, created_by)
  values (v_id, left(btrim(_subject), 300), 'open', auth.uid());
  return v_id;
end $$;

create or replace function public.follow_up_delivery_dispute(_dispute_id uuid, _note text, _status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.has_permission('delivery.manage') or public.has_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;
  if coalesce(length(btrim(_note)), 0) < 2 then raise exception 'cash_reason_required'; end if;
  update public.delivery_disputes set status = _status, updated_at = now() where id = _dispute_id;
  if not found then raise exception 'dispute_not_found'; end if;
  insert into public.delivery_dispute_events (dispute_id, note, status, created_by)
  values (_dispute_id, left(btrim(_note), 500), _status, auth.uid());
end $$;

revoke all on function public.open_delivery_dispute(text, text, numeric),
  public.follow_up_delivery_dispute(uuid, text, text) from public, anon;
grant execute on function public.open_delivery_dispute(text, text, numeric),
  public.follow_up_delivery_dispute(uuid, text, text) to authenticated;
