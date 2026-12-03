-- 0083: stock corrections need an authorization (cahier des charges §5.5, §16 separation of duties).
-- * inventory.approve is required to apply a correction or validate a count; it is granted to
--   super_admin, admin and direction. Staff without RBAC roles still adjust stock directly;
--   validating a count keeps requiring an explicit permission, as before.
-- * Others submit a request that somebody else approves.

insert into public.rbac_permissions (code, module, label_fr, label_ar, display_order)
values ('inventory.approve', 'inventory', 'Approbation des corrections de stock', 'المصادقة على تصحيحات المخزون', 32)
on conflict (code) do nothing;
insert into public.rbac_role_permissions (role_code, permission_code)
select code, 'inventory.approve' from public.rbac_roles where code in ('super_admin', 'admin', 'direction')
on conflict do nothing;

create or replace function public._apply_inventory_adjustment(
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
revoke all on function public._apply_inventory_adjustment(uuid, text, int, text, text, numeric) from public, anon, authenticated;

create or replace function public.adjust_inventory(
  _variant_id uuid, _action text, _quantity int, _reason text, _origin_type text, _unit_cost numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('inventory.manage') then raise exception 'forbidden'; end if;
  if not public.has_staff_permission('inventory.approve') then raise exception 'approval_required'; end if;
  perform public._apply_inventory_adjustment(_variant_id, _action, _quantity, _reason, _origin_type, _unit_cost);
end;
$$;
revoke all on function public.adjust_inventory(uuid, text, int, text, text, numeric) from public, anon;
grant execute on function public.adjust_inventory(uuid, text, int, text, text, numeric) to authenticated;

create table if not exists public.stock_adjustment_requests (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  action text not null check (action in ('restock','initial','remove','damage','repair_damaged','writeoff_damaged','incoming','receive_incoming')),
  quantity int not null check (quantity between 1 and 100000),
  reason text not null,
  origin_type text,
  unit_cost numeric(12,3),
  available_then int,
  damaged_then int,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null,
  requested_email text,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz
);
alter table public.stock_adjustment_requests enable row level security;
revoke all on public.stock_adjustment_requests from anon;
drop policy if exists stock_adjustment_requests_read on public.stock_adjustment_requests;
create policy stock_adjustment_requests_read on public.stock_adjustment_requests for select to authenticated
  using (requested_by = auth.uid() or public.has_staff_permission('inventory.approve'));
grant select on public.stock_adjustment_requests to authenticated;

create or replace function public.submit_stock_adjustment(
  _variant_id uuid, _action text, _quantity int, _reason text, _origin_type text default null, _unit_cost numeric default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('inventory.manage') then raise exception 'forbidden'; end if;
  if public.has_staff_permission('inventory.approve') then
    perform public._apply_inventory_adjustment(_variant_id, _action, _quantity, _reason, _origin_type, _unit_cost);
    return 'applied';
  end if;
  if coalesce(length(trim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 then raise exception 'invalid_quantity'; end if;
  if coalesce(_action, '') not in ('restock','initial','remove','damage','repair_damaged','writeoff_damaged','incoming','receive_incoming') then
    raise exception 'invalid_action';
  end if;
  insert into public.stock_adjustment_requests (variant_id, action, quantity, reason, origin_type, unit_cost,
    available_then, damaged_then, requested_by, requested_email)
  select _variant_id, _action, _quantity, left(trim(_reason), 300), _origin_type, _unit_cost,
    i.available, i.damaged, auth.uid(), (select email from public.profiles where id = auth.uid())
  from public.inventory i where i.variant_id = _variant_id;
  if not found then raise exception 'inventory_not_found'; end if;
  return 'pending';
end;
$$;
revoke all on function public.submit_stock_adjustment(uuid, text, int, text, text, numeric) from public, anon;
grant execute on function public.submit_stock_adjustment(uuid, text, int, text, text, numeric) to authenticated;

create or replace function public.decide_stock_adjustment(_request_id uuid, _approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.stock_adjustment_requests;
begin
  if not public.has_staff_permission('inventory.approve') then raise exception 'forbidden'; end if;
  select * into v from public.stock_adjustment_requests where id = _request_id for update;
  if not found or v.status <> 'pending' then raise exception 'request_not_pending'; end if;
  if v.requested_by = auth.uid() then raise exception 'sod_self_approval'; end if;
  if _approve then
    perform public._apply_inventory_adjustment(v.variant_id, v.action, v.quantity, v.reason, v.origin_type, v.unit_cost);
  end if;
  update public.stock_adjustment_requests
  set status = case when _approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
  where id = _request_id;
  perform public.log_audit_event('inventory', case when _approve then 'adjustment.approved' else 'adjustment.rejected' end,
    format('Correction de stock %s (%s ×%s) demandée par %s', case when _approve then 'approuvée' else 'refusée' end, v.action, v.quantity, coalesce(v.requested_email, '?')),
    'stock_adjustment_request', _request_id::text);
end;
$$;
revoke all on function public.decide_stock_adjustment(uuid, boolean) from public, anon;
grant execute on function public.decide_stock_adjustment(uuid, boolean) to authenticated;

create or replace function public.validate_inventory_count(_count_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cnt public.inventory_counts;
  v_line record;
  v_applied integer := 0;
begin
  if not public.has_permission('inventory.approve') then
    raise exception 'forbidden';
  end if;

  select * into v_cnt from public.inventory_counts where id = _count_id for update;
  if not found then raise exception 'count_not_found'; end if;
  if v_cnt.status = 'validated' then raise exception 'already_validated'; end if;

  for v_line in
    select * from public.inventory_count_lines where count_id = _count_id and not applied
  loop
    if v_line.variance_qty <> 0 then
      if coalesce(length(btrim(v_line.reason)), 0) < 2 then
        raise exception 'reason_required_for_variance';
      end if;
      if v_line.variance_qty > 0 then
        perform public._apply_inventory_adjustment(v_line.variant_id, 'restock', v_line.variance_qty, 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason, null, null);
      else
        perform public._apply_inventory_adjustment(v_line.variant_id, 'remove', abs(v_line.variance_qty), 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason, null, null);
      end if;
      v_applied := v_applied + 1;
    end if;

    update public.inventory_count_lines set applied = true where id = v_line.id;
  end loop;

  update public.inventory_counts
  set status = 'validated', validated_by = auth.uid(), validated_at = now()
  where id = _count_id;

  perform public.log_audit_event('inventory', 'validate_count', format('Inventaire %s validé (%s écart(s))', v_cnt.reference, v_applied), 'inventory_count', _count_id::text);
  return v_applied;
end;
$$;
revoke all on function public.validate_inventory_count(uuid) from public, anon;
grant execute on function public.validate_inventory_count(uuid) to authenticated;
