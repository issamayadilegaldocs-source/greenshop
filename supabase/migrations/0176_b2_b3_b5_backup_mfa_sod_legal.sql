-- =====================================================================
-- 0176: B2 (48h backup stale incident), B3 (Server-side MFA aal2 + SoD),
--       B5 (Configurable tax ID requirement for invoices)
--   Note: Both security.mfa_required_admin_finance and security.enforce_sod
--   default to FALSE so production is never locked out until owner enables them.
-- =====================================================================

-- 1) Seed configurable toggles in app_settings (F-50)
insert into public.app_settings(key, domain, value, default_value, is_public, required_permission)
values
  ('security.mfa_required_admin_finance', 'technologie', 'false'::jsonb, 'false'::jsonb, false, 'settings.manage'),
  ('security.enforce_sod', 'technologie', 'false'::jsonb, 'false'::jsonb, false, 'settings.manage'),
  ('fiscal.require_tax_id_for_invoice', 'management', 'false'::jsonb, 'false'::jsonb, false, 'finances.manage')
on conflict (key) do nothing;

-- 2) Guard: cannot enable security.mfa_required_admin_finance unless >=1 admin has verified MFA
create or replace function public._trg_guard_mfa_required_setting()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.key = 'security.mfa_required_admin_finance'
     and coalesce((new.value #>> '{}')::boolean, false) = true then
    if not exists (
      select 1
        from auth.mfa_factors mf
        join public.user_roles ur on ur.user_id = mf.user_id
       where ur.role = 'admin'
         and mf.status = 'verified'
    ) then
      raise exception 'mfa_admin_enrollment_required';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public._trg_guard_mfa_required_setting() from public, anon, authenticated;

drop trigger if exists trg_guard_mfa_required_setting on public.app_settings;
create trigger trg_guard_mfa_required_setting
  before insert or update of value on public.app_settings
  for each row execute function public._trg_guard_mfa_required_setting();

-- 3) Server-side aal2 check helper for sensitive RPCs
create or replace function public._require_mfa_aal2_if_enabled()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_req boolean := false;
  v_aal text;
  v_claims text;
begin
  -- Service role / cron bypass
  if auth.uid() is null then
    return;
  end if;

  select coalesce((value #>> '{}')::boolean, false)
    into v_req
    from public.app_settings
   where key = 'security.mfa_required_admin_finance';

  if not coalesce(v_req, false) then
    return;
  end if;

  if exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
     or public.has_staff_permission('finances.manage') then
    v_claims := nullif(current_setting('request.jwt.claims', true), '');
    if v_claims is not null then
      v_aal := (v_claims::jsonb)->>'aal';
    end if;
    if v_aal is null then
      v_aal := nullif(current_setting('request.jwt.claim.aal', true), '');
    end if;
    if coalesce(v_aal, 'aal1') <> 'aal2' then
      raise exception 'mfa_aal2_required';
    end if;
  end if;
end;
$$;
revoke all on function public._require_mfa_aal2_if_enabled() from public, anon, authenticated;

-- 4) Apply _require_mfa_aal2_if_enabled to sensitive export RPCs
create or replace function public.export_accounting_ledger(_from date, _to date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not (public.is_admin() or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden_accounting_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'accounting_export', 'export');

  with combined as (
    select
      fl.created_at::date as entry_date,
      fl.created_at as sort_ts,
      fl.id::text as id,
      fl.entry_type::text as entry_type,
      fl.amount::numeric(12,3) as amount,
      coalesce(o.stamp_duty, 0)::numeric(12,3) as stamp_duty,
      coalesce(o.reference, '') as order_reference,
      coalesce(o.total, 0)::numeric(12,3) as order_total,
      coalesce(fl.note, '') as note
    from public.finance_entries fl
    left join public.orders o on o.id = fl.order_id
    where fl.created_at::date between _from and _to

    union all

    select
      oe.expense_date as entry_date,
      oe.expense_date::timestamptz as sort_ts,
      oe.id::text as id,
      'expense_' || oe.category as entry_type,
      (-oe.amount_tnd)::numeric(12,3) as amount,
      0::numeric(12,3) as stamp_duty,
      'OPEX' as order_reference,
      0::numeric(12,3) as order_total,
      coalesce(oe.label, '') as note
    from public.operating_expenses oe
    where oe.expense_date between _from and _to
      and coalesce(oe.approval_status, 'approved') = 'approved'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'date', c.entry_date,
    'id', c.id,
    'entry_type', c.entry_type,
    'amount', c.amount,
    'stamp_duty', c.stamp_duty,
    'order_reference', c.order_reference,
    'order_total', c.order_total,
    'note', c.note,
    'created_at', c.sort_ts
  ) order by c.sort_ts asc), '[]'::jsonb)
    into v_rows
    from combined c;

  return v_rows;
end;
$$;
revoke all on function public.export_accounting_ledger(date, date) from public;
grant execute on function public.export_accounting_ledger(date, date) to authenticated;

-- 5) Apply MFA aal2 + Separation of Duties (SoD) on review_price_floor_approval
create or replace function public.review_price_floor_approval(
  _approval_id uuid,
  _approve boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.price_floor_approvals%rowtype;
  v_sod boolean := false;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_req from public.price_floor_approvals where id = _approval_id for update;
  if not found then
    raise exception 'approval_not_found';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'already_reviewed';
  end if;

  select coalesce((value #>> '{}')::boolean, false)
    into v_sod
    from public.app_settings
   where key = 'security.enforce_sod';

  if v_sod and v_req.requested_by is not null and v_req.requested_by = auth.uid() then
    raise exception 'sod_same_actor_forbidden';
  end if;

  update public.price_floor_approvals
     set status = case when _approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = _approval_id;

  if _approve then
    if v_req.variant_id is not null then
      if v_req.field = 'promo_price' then
        update public.product_variants set promo_price = v_req.requested_price, updated_at = now() where id = v_req.variant_id;
      else
        update public.product_variants set price = v_req.requested_price, updated_at = now() where id = v_req.variant_id;
      end if;
    else
      update public.product_variants set price = v_req.requested_price, updated_at = now() where product_id = v_req.product_id;
    end if;
  end if;

  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    case when _approve then 'approve_price_floor' else 'reject_price_floor' end,
    'price_floor_approvals',
    _approval_id::text,
    jsonb_build_object(
      'product_id', v_req.product_id,
      'variant_id', v_req.variant_id,
      'field', v_req.field,
      'requested_price', v_req.requested_price,
      'floor_price', v_req.floor_price,
      'approved', _approve
    )
  );

  return jsonb_build_object(
    'id', _approval_id,
    'status', case when _approve then 'approved' else 'rejected' end,
    'variant_id', v_req.variant_id,
    'field', v_req.field
  );
end;
$$;
revoke all on function public.review_price_floor_approval(uuid, boolean) from public;
grant execute on function public.review_price_floor_approval(uuid, boolean) to authenticated;

-- 6) Apply MFA aal2 + SoD on approve_operating_expense
create or replace function public.approve_operating_expense(
  _expense_id uuid,
  _approve boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exp public.operating_expenses%rowtype;
begin
  if not (public.is_admin() or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  perform public._require_mfa_aal2_if_enabled();

  select * into v_exp from public.operating_expenses where id = _expense_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if v_exp.created_by is not null and v_exp.created_by = auth.uid() then
    raise exception 'dual_validation_same_actor_forbidden';
  end if;

  update public.operating_expenses
     set approval_status = case when _approve then 'approved' else 'rejected' end,
         approved_by = auth.uid(),
         approved_at = now()
   where id = _expense_id;

  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    case when _approve then 'approve_operating_expense' else 'reject_operating_expense' end,
    'operating_expenses',
    _expense_id::text,
    jsonb_build_object('amount_tnd', v_exp.amount_tnd, 'approved', _approve)
  );

  return jsonb_build_object(
    'id', _expense_id,
    'approval_status', case when _approve then 'approved' else 'rejected' end
  );
end;
$$;
revoke all on function public.approve_operating_expense(uuid, boolean) from public;
grant execute on function public.approve_operating_expense(uuid, boolean) to authenticated;

-- 7) B2: Extend check_ops_stock_and_pickup_incidents with 48h backup staleness check
create or replace function public.check_ops_stock_and_pickup_incidents()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_neg_inv int := 0;
  v_wh_drift int := 0;
  v_exp_pickups int := 0;
  v_backup_stale boolean := false;
  v_stock_inc uuid := null;
  v_pickup_inc uuid := null;
  v_backup_inc uuid := null;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select count(*)::int into v_neg_inv from public.inventory where available < 0;

  with batch_sums as (
    select warehouse_id, variant_id, coalesce(sum(quantity_remaining), 0)::int as batch_qty
      from public.stock_batches
     where warehouse_id is not null
     group by warehouse_id, variant_id
  )
  select count(*)::int into v_wh_drift
    from public.warehouse_stock ws
    full outer join batch_sums bs
      on bs.warehouse_id = ws.warehouse_id and bs.variant_id = ws.variant_id
   where coalesce(ws.quantity, 0) <> coalesce(bs.batch_qty, 0);

  if v_neg_inv > 0 or v_wh_drift > 0 then
    v_stock_inc := public.raise_ops_incident(
      'inventory',
      'high',
      'Anomalie de stock détectée (négatif ou écart lots/entrepôt)',
      jsonb_build_object('negative_inventory_count', v_neg_inv, 'warehouse_batch_drift_count', v_wh_drift),
      'stock:mismatch',
      'stock_mismatch'
    );
  else
    perform public.resolve_ops_incident_by_key('stock:mismatch');
  end if;

  select count(*)::int into v_exp_pickups
    from public.orders
   where pickup_warehouse_id is not null
     and pickup_expires_at is not null
     and pickup_expires_at < now()
     and status not in ('delivered', 'cancelled', 'returned');

  if v_exp_pickups > 0 then
    v_pickup_inc := public.raise_ops_incident(
      'pickup',
      'medium',
      format('%s commande(s) retrait en magasin expirée(s) non traitée(s)', v_exp_pickups),
      jsonb_build_object('expired_pickup_count', v_exp_pickups),
      'pickup:expired',
      'expired_pickup'
    );
  else
    perform public.resolve_ops_incident_by_key('pickup:expired');
  end if;

  -- Check backup staleness (>48h without successful backup)
  v_backup_stale := not exists (
    select 1 from public.backup_runs
     where status = 'success'
       and created_at > now() - interval '48 hours'
  );
  if v_backup_stale and exists (select 1 from public.backup_runs) then
    v_backup_inc := public.raise_ops_incident(
      'backup',
      'critical',
      'Aucune sauvegarde réussie depuis plus de 48 h',
      '{}'::jsonb,
      'backup:stale',
      'backup_stale'
    );
  elsif not v_backup_stale then
    perform public.resolve_ops_incident_by_key('backup:stale');
  end if;

  return jsonb_build_object(
    'negative_inventory', v_neg_inv,
    'warehouse_drift', v_wh_drift,
    'expired_pickups', v_exp_pickups,
    'backup_stale', v_backup_stale,
    'stock_incident_id', v_stock_inc,
    'pickup_incident_id', v_pickup_inc,
    'backup_incident_id', v_backup_inc
  );
end;
$$;
revoke all on function public.check_ops_stock_and_pickup_incidents() from public;
grant execute on function public.check_ops_stock_and_pickup_incidents() to authenticated, service_role;
