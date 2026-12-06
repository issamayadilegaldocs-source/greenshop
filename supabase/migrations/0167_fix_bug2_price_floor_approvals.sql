-- =====================================================================
-- 0167: Fix Bug 2 — Price floor approval workflow (F-31)
--   1. Add variant_id + field ('price' | 'promo_price') on price_floor_approvals
--      + partial unique index (variant_id, field) where status = 'pending'.
--   2. Restrict SELECT RLS to is_admin() or has_staff_permission('products.manage').
--   3. Add request_price_floor_approval(_variant_id, _field, _requested_price, _reason)
--      computing floor_price with the exact trigger formula, upserting pending
--      request, and notifying admins via public.notifications.
--   4. Fix review_price_floor_approval(_approval_id, _approve) to update
--      product_variants.<field> (not products.promo_price) and log to audit_logs.
-- =====================================================================

alter table public.price_floor_approvals
  add column if not exists variant_id uuid references public.product_variants(id) on delete cascade,
  add column if not exists field text not null default 'price'
    check (field in ('price', 'promo_price'));

-- Backfill variant_id for any legacy rows
update public.price_floor_approvals pfa
   set variant_id = (
     select pv.id from public.product_variants pv
      where pv.product_id = pfa.product_id
      order by pv.created_at asc limit 1
   )
 where pfa.variant_id is null;

-- Keep one pending request per (variant_id, field)
create unique index if not exists uq_price_floor_approvals_pending
  on public.price_floor_approvals(variant_id, field)
  where status = 'pending';

-- Tighten SELECT policy: never expose cost/floor data to generic staff
drop policy if exists "Staff read price_floor_approvals" on public.price_floor_approvals;
create policy "Products staff read price_floor_approvals" on public.price_floor_approvals
  for select to authenticated
  using (public.is_admin() or public.has_staff_permission('products.manage'));

-- Request approval for a variant price below floor
create or replace function public.request_price_floor_approval(
  _variant_id uuid,
  _field text,
  _requested_price numeric,
  _reason text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_var record;
  v_policy jsonb;
  v_cost numeric(12,3) := 0;
  v_floor numeric(12,3) := 0;
  v_min_margin numeric := 0;
  v_id uuid;
  v_adm record;
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;
  if _field not in ('price', 'promo_price') then
    raise exception 'invalid_field';
  end if;
  if _requested_price is null or _requested_price <= 0 then
    raise exception 'invalid_price';
  end if;
  if length(trim(coalesce(_reason, ''))) < 5 then
    raise exception 'reason_required';
  end if;

  select pv.id, pv.product_id, pv.sku, p.name_fr
    into v_var
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
   where pv.id = _variant_id;
  if not found then
    raise exception 'variant_not_found';
  end if;

  select value into v_policy from public.app_settings where key = 'pricing.floor_policy';
  v_min_margin := greatest(0, coalesce((v_policy->>'min_margin_pct')::numeric, 0));

  select coalesce(vc.cost, pp.purchase_price, 0)
    into v_cost
    from public.product_variants pv
    left join public.variant_costs vc on vc.variant_id = pv.id
    left join public.product_private pp on pp.product_id = pv.product_id
   where pv.id = _variant_id;

  v_floor := round(coalesce(v_cost, 0) * (1 + v_min_margin / 100.0), 3);

  -- Upsert existing pending request for (variant_id, field)
  select id into v_id
    from public.price_floor_approvals
   where variant_id = _variant_id and field = _field and status = 'pending'
   for update;

  if found then
    update public.price_floor_approvals
       set requested_price = round(_requested_price, 3),
           floor_price = v_floor,
           reason = trim(_reason),
           requested_by = auth.uid(),
           created_at = now()
     where id = v_id;
  else
    insert into public.price_floor_approvals(
      product_id, variant_id, field, requested_price, floor_price, reason, requested_by, status
    ) values (
      v_var.product_id, _variant_id, _field, round(_requested_price, 3), v_floor, trim(_reason), auth.uid(), 'pending'
    ) returning id into v_id;
  end if;

  -- Notify admins via in-app notifications table
  for v_adm in
    select distinct user_id from public.user_roles where role = 'admin'
  loop
    insert into public.notifications(user_id, channel, title, body, link, event_key, status)
    values (
      v_adm.user_id,
      'in_app',
      'Validation prix sous le minimum',
      format('%s (%s) : %s DT demandé (minimum %s DT) — %s', v_var.name_fr, v_var.sku, round(_requested_price, 3), v_floor, left(trim(_reason), 140)),
      '/admin/reference-hub?tab=ops',
      'price_floor_approval:' || v_id::text,
      'sent'
    );
  end loop;

  return jsonb_build_object(
    'id', v_id,
    'product_id', v_var.product_id,
    'variant_id', _variant_id,
    'field', _field,
    'requested_price', round(_requested_price, 3),
    'floor_price', v_floor,
    'status', 'pending'
  );
end;
$$;
revoke all on function public.request_price_floor_approval(uuid, text, numeric, text) from public;
grant execute on function public.request_price_floor_approval(uuid, text, numeric, text) to authenticated;

-- Review (approve / reject) price floor approval — updates product_variants.<field> + logs to audit_logs
create or replace function public.review_price_floor_approval(_approval_id uuid, _approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.price_floor_approvals%rowtype;
  v_old_price numeric(12,3);
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_row from public.price_floor_approvals where id = _approval_id for update;
  if not found then raise exception 'approval_not_found'; end if;
  if v_row.status <> 'pending' then raise exception 'already_reviewed'; end if;
  if v_row.variant_id is null then raise exception 'variant_not_found'; end if;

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
