-- 0070: two-level validation and segregation of duties (cahier des charges §2, §17, §27).
--
-- * Purchase orders at or above store_settings.purchase_approval_threshold_tnd must be approved
--   by a second person holding purchases.approve before they leave DRAFT, are received or paid.
--   The approver can never be the creator, admins included (otherwise it is not two-level).
-- * store_settings.enforce_segregation_of_duties (non-admin staff only, "pas librement
--   cumulables pour tous"): the PO creator cannot receive or pay it, the person who opened an
--   inventory count cannot validate it.
-- Both are off by default (null threshold / false): the owner sets the ceilings (§27).
-- Enforced by triggers because the back-office writes these tables directly.
-- Calls without a user (SQL editor, service role, migrations) are not checked.

alter table public.store_settings
  add column if not exists purchase_approval_threshold_tnd numeric(12,3)
    check (purchase_approval_threshold_tnd is null or purchase_approval_threshold_tnd >= 0),
  add column if not exists enforce_segregation_of_duties boolean not null default false;

alter table public.purchase_orders
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists approval_note text;

insert into public.rbac_permissions (code, module, label_fr, label_ar, display_order)
values ('purchases.approve', 'erp', 'Valider les bons de commande (2e niveau)', 'المصادقة على أوامر الشراء (المستوى الثاني)', 22)
on conflict (code) do nothing;

create or replace function public._sod_enforced()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and not public.is_admin()
     and coalesce((select s.enforce_segregation_of_duties from public.store_settings s limit 1), false)
$$;

create or replace function public._po_approval_missing(_total_tnd numeric, _approved_by uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _approved_by is null
     and coalesce(_total_tnd, 0) >= coalesce((select s.purchase_approval_threshold_tnd from public.store_settings s limit 1), 'infinity'::numeric)
$$;

-- ---------------------------------------------------------------------
-- Purchase orders: creator stamp, locked approval fields, approval gate
-- ---------------------------------------------------------------------
create or replace function public._trg_purchase_orders_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rpc boolean := coalesce(current_setting('app.po_approval', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
      new.approved_by := null;
      new.approved_at := null;
      new.approval_note := null;
    end if;
    if auth.uid() is not null and new.status not in ('DRAFT', 'CANCELLED')
       and public._po_approval_missing(new.total_tnd, new.approved_by) then
      raise exception 'po_approval_required';
    end if;
    return new;
  end if;

  new.created_by := old.created_by;
  if auth.uid() is null then
    return new;
  end if;

  if not v_rpc and (new.approved_by, new.approved_at, new.approval_note)
       is distinct from (old.approved_by, old.approved_at, old.approval_note) then
    raise exception 'approval_fields_locked';
  end if;

  -- A larger amount than the one approved needs a new approval.
  if not v_rpc and old.approved_by is not null and coalesce(new.total_tnd, 0) > coalesce(old.total_tnd, 0) then
    new.approved_by := null;
    new.approved_at := null;
    new.approval_note := null;
  end if;

  if old.status = 'DRAFT' and new.status not in ('DRAFT', 'CANCELLED')
     and public._po_approval_missing(new.total_tnd, new.approved_by) then
    raise exception 'po_approval_required';
  end if;
  return new;
end;
$$;
revoke all on function public._trg_purchase_orders_approval() from public, anon, authenticated;

drop trigger if exists trg_purchase_orders_approval on public.purchase_orders;
create trigger trg_purchase_orders_approval
  before insert or update on public.purchase_orders
  for each row execute function public._trg_purchase_orders_approval();

create or replace function public.approve_purchase_order(_po_id uuid, _note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_po public.purchase_orders;
begin
  if auth.uid() is null or not public.has_permission('purchases.approve') then
    raise exception 'forbidden';
  end if;
  select * into v_po from public.purchase_orders where id = _po_id for update;
  if not found then raise exception 'po_not_found'; end if;
  if v_po.status in ('CANCELLED', 'CLOSED') then raise exception 'invalid_transition'; end if;
  if v_po.approved_by is not null then raise exception 'already_approved'; end if;
  if v_po.created_by = auth.uid() then raise exception 'sod_self_approval'; end if;

  perform set_config('app.po_approval', 'on', true);
  update public.purchase_orders
  set approved_by = auth.uid(),
      approved_at = now(),
      approval_note = nullif(left(btrim(coalesce(_note, '')), 500), ''),
      updated_at = now()
  where id = _po_id;
  perform set_config('app.po_approval', '', true);

  perform public.log_audit_event(
    'erp',
    'purchases.po_approved',
    format('Bon de commande %s validé (%s DT)', v_po.po_number, v_po.total_tnd),
    'purchase_order',
    _po_id::text,
    jsonb_build_object('total_tnd', v_po.total_tnd, 'created_by', v_po.created_by, 'note', _note)
  );
end;
$$;
revoke all on function public.approve_purchase_order(uuid, text) from public, anon;
grant execute on function public.approve_purchase_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Receipt and payment: approval gate + creator cannot receive / pay
-- ---------------------------------------------------------------------
create or replace function public._check_po_followup(_po_id uuid, _what text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_po public.purchase_orders;
begin
  if auth.uid() is null or _po_id is null then return; end if;
  select * into v_po from public.purchase_orders where id = _po_id;
  if not found then return; end if;
  -- ponytail: only DRAFT orders are gated, so orders sent before a threshold was set keep working.
  if v_po.status = 'DRAFT' and public._po_approval_missing(v_po.total_tnd, v_po.approved_by) then
    raise exception 'po_approval_required';
  end if;
  if public._sod_enforced() and v_po.created_by = auth.uid() then
    raise exception '%', 'sod_creator_cannot_' || _what;
  end if;
end;
$$;
revoke all on function public._check_po_followup(uuid, text) from public, anon, authenticated;

create or replace function public._trg_po_items_receipt_sod()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.quantity_received > old.quantity_received then
    perform public._check_po_followup(new.purchase_order_id, 'receive');
  end if;
  return new;
end;
$$;
revoke all on function public._trg_po_items_receipt_sod() from public, anon, authenticated;

drop trigger if exists trg_po_items_receipt_sod on public.purchase_order_items;
create trigger trg_po_items_receipt_sod
  before update of quantity_received on public.purchase_order_items
  for each row execute function public._trg_po_items_receipt_sod();

create or replace function public._trg_supplier_payments_sod()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  perform public._check_po_followup(new.purchase_order_id, 'pay');
  return new;
end;
$$;
revoke all on function public._trg_supplier_payments_sod() from public, anon, authenticated;

drop trigger if exists trg_supplier_payments_sod on public.supplier_payments;
create trigger trg_supplier_payments_sod
  before insert on public.supplier_payments
  for each row execute function public._trg_supplier_payments_sod();

-- ---------------------------------------------------------------------
-- Inventory counts: whoever opened the count cannot validate it
-- ---------------------------------------------------------------------
create or replace function public._trg_inventory_counts_sod()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    return new;
  end if;
  new.created_by := old.created_by;
  if new.status = 'validated' and old.status <> 'validated'
     and public._sod_enforced() and old.created_by = auth.uid() then
    raise exception 'sod_counter_cannot_validate';
  end if;
  return new;
end;
$$;
revoke all on function public._trg_inventory_counts_sod() from public, anon, authenticated;

drop trigger if exists trg_inventory_counts_sod on public.inventory_counts;
create trigger trg_inventory_counts_sod
  before insert or update on public.inventory_counts
  for each row execute function public._trg_inventory_counts_sod();
