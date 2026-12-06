-- =====================================================================
-- 0165: Lot 10 — NF-07 (DB-enforced export RBAC + T-007 audit) &
--       NF-11 (Configurable data retention & auto-purge)
-- =====================================================================

-- 1) NF-11: Configurable retention periods in app_settings
insert into public.app_settings(key, domain, value, default_value, is_public, required_permission)
values (
  'privacy.retention_days',
  'technologie',
  '{"error_events":30,"sensitive_access_logs":365,"site_visits":400}'::jsonb,
  '{"error_events":30,"sensitive_access_logs":365,"site_visits":400}'::jsonb,
  false,
  'settings.manage'
)
on conflict (key) do nothing;

create or replace function public.run_data_retention_purge()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_err_days int := 30;
  v_log_days int := 365;
  v_visit_days int := 400;
  v_err_del int := 0;
  v_log_del int := 0;
  v_visit_del int := 0;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select value into v_cfg from public.app_settings where key = 'privacy.retention_days';
  if v_cfg is not null then
    v_err_days := greatest(7, coalesce((v_cfg->>'error_events')::int, 30));
    v_log_days := greatest(30, coalesce((v_cfg->>'sensitive_access_logs')::int, 365));
    v_visit_days := greatest(30, coalesce((v_cfg->>'site_visits')::int, 400));
  end if;

  delete from public.error_events
   where created_at < now() - make_interval(days => v_err_days);
  get diagnostics v_err_del = row_count;

  delete from public.sensitive_access_logs
   where created_at < now() - make_interval(days => v_log_days);
  get diagnostics v_log_del = row_count;

  delete from public.site_visits
   where day < (current_date - v_visit_days);
  get diagnostics v_visit_del = row_count;

  return jsonb_build_object(
    'error_events_deleted', v_err_del,
    'sensitive_access_logs_deleted', v_log_del,
    'site_visits_deleted', v_visit_del
  );
end;
$$;
revoke all on function public.run_data_retention_purge() from public;
grant execute on function public.run_data_retention_purge() to authenticated;

-- 2) NF-07 (T-007): DB-enforced export RPCs with role checks + audit logging
create or replace function public.export_accounting_ledger(_from date, _to date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden_accounting_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'accounting_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', fl.id,
    'entry_type', fl.entry_type,
    'amount', fl.amount,
    'note', fl.note,
    'created_at', fl.created_at
  ) order by fl.created_at asc), '[]'::jsonb)
    into v_rows
    from public.finance_entries fl
   where fl.created_at::date between _from and _to;

  return v_rows;
end;
$$;
revoke all on function public.export_accounting_ledger(date, date) from public;
grant execute on function public.export_accounting_ledger(date, date) to authenticated;

create or replace function public.export_carrier_manifest(_status text default 'ready_to_ship')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden_carrier_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'carrier_manifest_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'reference', o.reference,
    'customer_name', o.customer_name,
    'phone', o.phone,
    'city', o.city,
    'address', o.address,
    'total', o.total,
    'payment_method', o.payment_method
  ) order by o.created_at asc), '[]'::jsonb)
    into v_rows
    from public.orders o
   where o.status::text = _status;

  return v_rows;
end;
$$;
revoke all on function public.export_carrier_manifest(text) from public;
grant execute on function public.export_carrier_manifest(text) to authenticated;
