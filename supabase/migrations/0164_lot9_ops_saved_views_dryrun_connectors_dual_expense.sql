-- =====================================================================
-- 0164: Lot 9 — F-42 (Incident queue), F-43 (DB saved views per user),
--       F-45 (7-day dry-run automation simulation), F-48 (Connector
--       health & degraded mode), F-40 (Dual validation for expenses)
-- =====================================================================

-- 1) F-42: Full Operations Incident Queue
create table if not exists public.ops_incidents (
  id uuid primary key default gen_random_uuid(),
  severity text not null default 'medium' check (severity in ('critical', 'high', 'medium', 'low')),
  category text not null,
  title text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  assigned_to uuid references auth.users(id),
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_ops_incidents_status on public.ops_incidents(status, severity, created_at desc);

alter table public.ops_incidents enable row level security;
revoke all on table public.ops_incidents from anon, authenticated;
grant select, insert, update on table public.ops_incidents to authenticated;
grant all on table public.ops_incidents to service_role;

drop policy if exists "Staff read ops_incidents" on public.ops_incidents;
create policy "Staff read ops_incidents" on public.ops_incidents
  for select to authenticated using (public.is_staff());

drop policy if exists "Admin manage ops_incidents" on public.ops_incidents;
create policy "Admin manage ops_incidents" on public.ops_incidents
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('orders.manage'))
  with check (public.is_admin() or public.has_staff_permission('orders.manage'));

-- 2) F-43: DB-backed Saved Views per user
create table if not exists public.admin_saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  screen_key text not null,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_saved_views_user on public.admin_saved_views(user_id, screen_key);

alter table public.admin_saved_views enable row level security;
revoke all on table public.admin_saved_views from anon, authenticated;
grant select, insert, update, delete on table public.admin_saved_views to authenticated;
grant all on table public.admin_saved_views to service_role;

drop policy if exists "Users manage own admin_saved_views" on public.admin_saved_views;
create policy "Users manage own admin_saved_views" on public.admin_saved_views
  for all to authenticated
  using (user_id = auth.uid() and public.is_staff())
  with check (user_id = auth.uid() and public.is_staff());

-- 3) F-45: 7-day dry-run automation simulation (read-only, zero mutations)
create or replace function public.simulate_automation_dry_run(
  _trigger_type text,
  _days int default 7
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days int := greatest(1, least(coalesce(_days, 7), 90));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_matched int := 0;
begin
  if not (public.is_admin() or public.has_staff_permission('settings.manage')) then
    raise exception 'forbidden';
  end if;

  if _trigger_type = 'low_stock' then
    select count(*)::int into v_matched from public.inventory where available <= 5;
  elsif _trigger_type = 'pending_order' then
    select count(*)::int into v_matched
      from public.orders where status = 'pending' and created_at >= v_since;
  elsif _trigger_type = 'abandoned_cart' then
    select count(*)::int into v_matched
      from public.orders where status = 'cancelled' and created_at >= v_since;
  else
    select count(*)::int into v_matched
      from public.orders where created_at >= v_since;
  end if;

  return jsonb_build_object(
    'trigger_type', _trigger_type,
    'simulated_days', v_days,
    'matched_count', v_matched,
    'dry_run', true
  );
end;
$$;
revoke all on function public.simulate_automation_dry_run(text, int) from public;
grant execute on function public.simulate_automation_dry_run(text, int) to authenticated;

-- 4) F-48: Connector health checks & degraded mode
create table if not exists public.connector_health_checks (
  connector_code text primary key,
  last_status text not null default 'unknown' check (last_status in ('ok', 'degraded', 'error', 'unknown')),
  last_success_at timestamptz,
  last_error text,
  degraded_mode boolean not null default false,
  checked_at timestamptz not null default now()
);

alter table public.connector_health_checks enable row level security;
revoke all on table public.connector_health_checks from anon, authenticated;
grant select on table public.connector_health_checks to authenticated;
grant all on table public.connector_health_checks to service_role;

drop policy if exists "Staff read connector_health_checks" on public.connector_health_checks;
create policy "Staff read connector_health_checks" on public.connector_health_checks
  for select to authenticated using (public.is_staff());

create or replace function public.record_connector_health(
  _connector_code text,
  _ok boolean,
  _error text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.connector_health_checks%rowtype;
begin
  if not (public.is_admin() or public.has_staff_permission('settings.manage')) then
    raise exception 'forbidden';
  end if;

  insert into public.connector_health_checks(
    connector_code, last_status, last_success_at, last_error, degraded_mode, checked_at
  ) values (
    left(trim(_connector_code), 60),
    case when _ok then 'ok' else 'degraded' end,
    case when _ok then now() else null end,
    case when _ok then null else _error end,
    not _ok,
    now()
  )
  on conflict (connector_code) do update
    set last_status = case when _ok then 'ok' else 'degraded' end,
        last_success_at = case when _ok then now() else connector_health_checks.last_success_at end,
        last_error = case when _ok then null else _error end,
        degraded_mode = not _ok,
        checked_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;
revoke all on function public.record_connector_health(text, boolean, text) from public;
grant execute on function public.record_connector_health(text, boolean, text) to authenticated;

-- 5) F-40: Dual validation for operating expenses above configurable threshold
insert into public.app_settings(key, domain, value, default_value, is_public, required_permission)
values (
  'finance.expense_dual_validation_tnd',
  'management',
  '500'::jsonb,
  '500'::jsonb,
  false,
  'finances.manage'
)
on conflict (key) do nothing;

alter table public.operating_expenses
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending_approval', 'approved', 'rejected')),
  add column if not exists approved_by uuid references auth.users(id),
  add column if not exists approved_at timestamptz;

create or replace function public._trg_expense_dual_validation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_thresh numeric(12,3) := 500;
  v_val jsonb;
begin
  select value into v_val from public.app_settings where key = 'finance.expense_dual_validation_tnd';
  if v_val is not null then
    v_thresh := greatest(0, (v_val #>> '{}')::numeric);
  end if;

  if new.amount_tnd >= v_thresh and new.approved_by is null then
    new.approval_status := 'pending_approval';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_expense_dual_validation on public.operating_expenses;
create trigger trg_expense_dual_validation
  before insert
  on public.operating_expenses
  for each row
  execute function public._trg_expense_dual_validation();

create or replace function public.approve_operating_expense(_expense_id uuid, _approve boolean default true)
returns jsonb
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

  return jsonb_build_object(
    'id', v_row.id,
    'approval_status', v_row.approval_status,
    'approved_by', v_row.approved_by
  );
end;
$$;
revoke all on function public.approve_operating_expense(uuid, boolean) from public;
grant execute on function public.approve_operating_expense(uuid, boolean) to authenticated;
