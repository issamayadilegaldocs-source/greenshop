-- =====================================================================
-- 0177: Fix regressions introduced by 0176
--   1. approve_operating_expense: restore the 'expense_not_pending' guard and the
--      original 'dual_validation_requires_second_approver' error (0164), keep the
--      0176 additions (MFA aal2 check + audit log).
--   2. review_price_floor_approval: restore the 0167 behaviour (audit actions
--      price_floor_approved / price_floor_rejected with module 'pricing', old price,
--      applied_price in the result, refusal when variant_id is null instead of
--      updating every variant of the product), keep the 0176 additions (MFA aal2 +
--      separation of duties).
-- =====================================================================

create or replace function public.approve_operating_expense(
  _expense_id uuid,
  _approve boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.operating_expenses%rowtype;
begin
  if not (public.is_admin() or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  perform public._require_mfa_aal2_if_enabled();

  select * into v_row from public.operating_expenses where id = _expense_id for update;
  if not found then raise exception 'expense_not_found'; end if;
  if v_row.approval_status <> 'pending_approval' then
    raise exception 'expense_not_pending';
  end if;
  -- True dual validation: approver must be a different user than creator
  if v_row.created_by is not null and v_row.created_by = auth.uid() then
    raise exception 'dual_validation_requires_second_approver';
  end if;

  update public.operating_expenses
     set approval_status = case when _approve then 'approved' else 'rejected' end,
         approved_by = auth.uid(),
         approved_at = now()
   where id = _expense_id
   returning * into v_row;

  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    case when _approve then 'approve_operating_expense' else 'reject_operating_expense' end,
    'operating_expenses',
    _expense_id::text,
    jsonb_build_object('amount_tnd', v_row.amount_tnd, 'approved', _approve)
  );

  return jsonb_build_object(
    'id', v_row.id,
    'approval_status', v_row.approval_status,
    'approved_by', v_row.approved_by
  );
end;
$$;
revoke all on function public.approve_operating_expense(uuid, boolean) from public;
grant execute on function public.approve_operating_expense(uuid, boolean) to authenticated;

create or replace function public.review_price_floor_approval(_approval_id uuid, _approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.price_floor_approvals%rowtype;
  v_old_price numeric(12,3);
  v_sod boolean := false;
begin
  perform public._require_mfa_aal2_if_enabled();
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_row from public.price_floor_approvals where id = _approval_id for update;
  if not found then raise exception 'approval_not_found'; end if;
  if v_row.status <> 'pending' then raise exception 'already_reviewed'; end if;
  -- Never fall back to updating every variant of the product
  if v_row.variant_id is null then raise exception 'approval_variant_missing'; end if;

  select coalesce((value #>> '{}')::boolean, false)
    into v_sod
    from public.app_settings
   where key = 'security.enforce_sod';
  if coalesce(v_sod, false) and v_row.requested_by is not null and v_row.requested_by = auth.uid() then
    raise exception 'sod_same_actor_forbidden';
  end if;

  select case when v_row.field = 'promo_price' then promo_price else price end
    into v_old_price
    from public.product_variants
   where id = v_row.variant_id;

  update public.price_floor_approvals
     set status = case when _approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = _approval_id;

  if _approve then
    if v_row.field = 'promo_price' then
      update public.product_variants
         set promo_price = v_row.requested_price
       where id = v_row.variant_id;
    else
      update public.product_variants
         set price = v_row.requested_price
       where id = v_row.variant_id;
    end if;
  end if;

  insert into public.audit_logs(actor_id, module, entity, entity_id, action, details)
  values (
    auth.uid(),
    'pricing',
    'product_variants',
    v_row.variant_id::text,
    case when _approve then 'price_floor_approved' else 'price_floor_rejected' end,
    jsonb_build_object(
      'approval_id', v_row.id,
      'product_id', v_row.product_id,
      'variant_id', v_row.variant_id,
      'field', v_row.field,
      'old_price', v_old_price,
      'requested_price', v_row.requested_price,
      'floor_price', v_row.floor_price,
      'reason', v_row.reason
    )
  );

  return jsonb_build_object(
    'id', v_row.id,
    'status', case when _approve then 'approved' else 'rejected' end,
    'product_id', v_row.product_id,
    'variant_id', v_row.variant_id,
    'field', v_row.field,
    'applied_price', case when _approve then v_row.requested_price else null end
  );
end;
$$;
revoke all on function public.review_price_floor_approval(uuid, boolean) from public;
grant execute on function public.review_price_floor_approval(uuid, boolean) to authenticated;
