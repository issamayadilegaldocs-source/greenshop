-- =====================================================================
-- 0169: Part B4..B14 SQL refinements, settings & security hardening
-- =====================================================================

-- 1) Configurable settings for B4, B6, B7
insert into public.app_settings(key, domain, value, default_value, is_public, required_permission)
values
  ('cms.preview_ttl_hours', 'croissance', '24'::jsonb, '24'::jsonb, false, 'content.manage'),
  ('storefront.trending_block', 'croissance', '{"enabled":true,"days":7,"limit":8}'::jsonb, '{"enabled":true,"days":7,"limit":8}'::jsonb, true, 'content.manage'),
  ('catalog.import_rollback_days', 'commerce', '7'::jsonb, '7'::jsonb, false, 'products.manage')
on conflict (key) do nothing;

-- 2) B4: Create shareable CMS preview token with configurable TTL
create or replace function public.create_cms_preview_token(
  _target_path text,
  _draft_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ttl_hours int := 24;
  v_val jsonb;
  v_row public.cms_preview_tokens%rowtype;
begin
  if not (public.is_admin() or public.has_staff_permission('content.manage')) then
    raise exception 'forbidden';
  end if;
  select value into v_val from public.app_settings where key = 'cms.preview_ttl_hours';
  if v_val is not null then
    v_ttl_hours := greatest(1, least(168, (v_val #>> '{}')::int));
  end if;

  insert into public.cms_preview_tokens(target_path, draft_payload, expires_at, created_by)
  values (coalesce(nullif(trim(_target_path), ''), '/'), coalesce(_draft_payload, '{}'::jsonb), now() + make_interval(hours => v_ttl_hours), auth.uid())
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'token', v_row.token,
    'target_path', v_row.target_path,
    'expires_at', v_row.expires_at
  );
end;
$$;
revoke all on function public.create_cms_preview_token(text, jsonb) from public;
grant execute on function public.create_cms_preview_token(text, jsonb) to authenticated;

-- 3) B6: Trending products (published + in-stock only) & rate-limited recommendation events
create or replace function public.get_trending_products(_days int default 7, _limit int default 8)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select
      p.id,
      p.slug,
      p.name_fr,
      p.name_ar,
      p.price,
      p.promo_price,
      (select pi.url from public.product_images pi where pi.product_id = p.id order by pi.position asc limit 1) as image,
      coalesce(sum(oi.quantity), 0)::int as recent_units
    from public.products p
    left join public.order_items oi on oi.product_id = p.id
    left join public.orders o on o.id = oi.order_id
      and o.status <> 'cancelled'
      and o.created_at >= now() - make_interval(days => greatest(1, least(coalesce(_days, 7), 90)))
    where p.status = 'published'
      and exists (
        select 1
          from public.product_variants pv
          join public.inventory inv on inv.variant_id = pv.id
         where pv.product_id = p.id and pv.is_active = true and inv.available > 0
      )
    group by p.id
    order by recent_units desc, p.updated_at desc
    limit greatest(1, least(coalesce(_limit, 8), 24))
  )
  select coalesce(jsonb_agg(to_jsonb(ranked)), '[]'::jsonb) from ranked;
$$;
revoke all on function public.get_trending_products(int, int) from public;
grant execute on function public.get_trending_products(int, int) to anon, authenticated;

create or replace function public.record_recommendation_event(
  _block_key text,
  _event_type text,
  _consented boolean,
  _product_id uuid default null,
  _revenue_tnd numeric default 0
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(_consented, false) then
    return false;
  end if;
  perform public.rate_limit_hit('rec:' || left(coalesce(_block_key, 'default'), 30), 60, 60);
  insert into public.recommendation_block_events(block_key, event_type, product_id, revenue_tnd)
  values (left(trim(_block_key), 60), _event_type, _product_id, greatest(0, coalesce(_revenue_tnd, 0)));
  return true;
end;
$$;
revoke all on function public.record_recommendation_event(text, text, boolean, uuid, numeric) from public;
grant execute on function public.record_recommendation_event(text, text, boolean, uuid, numeric) to anon, authenticated;

-- 4) B7: Product import batches tracking + configurable rollback age guard
create table if not exists public.product_import_batches (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  row_count integer not null default 0,
  created_by uuid references auth.users(id),
  rolled_back_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.product_import_batches enable row level security;
revoke all on table public.product_import_batches from anon, authenticated;
grant select, insert, update on table public.product_import_batches to authenticated;
grant all on table public.product_import_batches to service_role;

drop policy if exists "Products staff manage import batches" on public.product_import_batches;
create policy "Products staff manage import batches" on public.product_import_batches
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('products.manage'))
  with check (public.is_admin() or public.has_staff_permission('products.manage'));

create or replace function public.rollback_product_import_batch(_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int := 0;
  v_archived int := 0;
  v_max_days int := 7;
  v_val jsonb;
  v_batch public.product_import_batches%rowtype;
  r record;
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  select value into v_val from public.app_settings where key = 'catalog.import_rollback_days';
  if v_val is not null then
    v_max_days := greatest(1, (v_val #>> '{}')::int);
  end if;

  select * into v_batch from public.product_import_batches where id = _batch_id for update;
  if found then
    if v_batch.rolled_back_at is not null then
      raise exception 'import_already_rolled_back';
    end if;
    if v_batch.created_at < now() - make_interval(days => v_max_days) then
      raise exception 'import_rollback_expired';
    end if;
  end if;

  for r in
    select p.id,
           exists (select 1 from public.order_items oi where oi.product_id = p.id) as has_orders
      from public.products p
     where p.import_batch_id = _batch_id
     for update
  loop
    if r.has_orders then
      update public.products set status = 'archived' where id = r.id;
      v_archived := v_archived + 1;
    else
      delete from public.products where id = r.id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;

  update public.product_import_batches
     set rolled_back_at = now()
   where id = _batch_id;

  return jsonb_build_object('batch_id', _batch_id, 'deleted', v_deleted, 'archived', v_archived);
end;
$$;
revoke all on function public.rollback_product_import_batch(uuid) from public;
grant execute on function public.rollback_product_import_batch(uuid) to authenticated;

-- 5) B11: Ops incidents deduplication & comments
alter table public.ops_incidents
  add column if not exists dedupe_key text,
  add column if not exists comments jsonb not null default '[]'::jsonb;

create unique index if not exists uq_ops_incidents_open_dedupe
  on public.ops_incidents(dedupe_key)
  where status <> 'resolved' and dedupe_key is not null;

-- 6) B9: Connector health — 2 consecutive failures -> degraded_mode + deduped ops_incident
alter table public.connector_health_checks
  add column if not exists consecutive_failures integer not null default 0;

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
  v_code text := left(trim(_connector_code), 60);
  v_row public.connector_health_checks%rowtype;
begin
  if auth.uid() is not null and not (public.is_admin() or public.has_staff_permission('settings.manage')) then
    raise exception 'forbidden';
  end if;

  insert into public.connector_health_checks(
    connector_code, last_status, last_success_at, last_error, consecutive_failures, degraded_mode, checked_at
  ) values (
    v_code,
    case when _ok then 'ok' else 'error' end,
    case when _ok then now() else null end,
    case when _ok then null else _error end,
    case when _ok then 0 else 1 end,
    false,
    now()
  )
  on conflict (connector_code) do update
    set consecutive_failures = case when _ok then 0 else connector_health_checks.consecutive_failures + 1 end,
        degraded_mode = case when _ok then false else (connector_health_checks.consecutive_failures + 1) >= 2 end,
        last_status = case
          when _ok then 'ok'
          when (connector_health_checks.consecutive_failures + 1) >= 2 then 'degraded'
          else 'error'
        end,
        last_success_at = case when _ok then now() else connector_health_checks.last_success_at end,
        last_error = case when _ok then null else _error end,
        checked_at = now()
  returning * into v_row;

  -- B11: Auto-create a deduplicated open incident when a connector fails
  if not _ok then
    insert into public.ops_incidents(severity, category, title, details, dedupe_key)
    values (
      case when v_row.degraded_mode then 'high' else 'medium' end,
      'connector',
      'Connecteur en échec : ' || v_code,
      jsonb_build_object('connector', v_code, 'error', _error, 'consecutive_failures', v_row.consecutive_failures),
      'connector:' || v_code
    )
    on conflict (dedupe_key) where status <> 'resolved' and dedupe_key is not null do update
      set severity = excluded.severity,
          details = excluded.details;
  end if;

  return to_jsonb(v_row);
end;
$$;
revoke all on function public.record_connector_health(text, boolean, text) from public;
grant execute on function public.record_connector_health(text, boolean, text) to authenticated, service_role;

-- 7) B12: Shared saved views support (RLS: own views + shared views)
alter table public.admin_saved_views
  add column if not exists is_shared boolean not null default false;

drop policy if exists "Users manage own admin_saved_views" on public.admin_saved_views;
create policy "Staff read own or shared admin_saved_views" on public.admin_saved_views
  for select to authenticated
  using (public.is_staff() and (user_id = auth.uid() or is_shared = true));

create policy "Users write own admin_saved_views" on public.admin_saved_views
  for insert to authenticated
  with check (public.is_staff() and user_id = auth.uid() and (not is_shared or public.is_admin()));

create policy "Users update own admin_saved_views" on public.admin_saved_views
  for update to authenticated
  using (public.is_staff() and (user_id = auth.uid() or (is_shared and public.is_admin())))
  with check (public.is_staff() and (user_id = auth.uid() or (is_shared and public.is_admin())));

create policy "Users delete own admin_saved_views" on public.admin_saved_views
  for delete to authenticated
  using (public.is_staff() and (user_id = auth.uid() or (is_shared and public.is_admin())));

-- 8) B13: Enrich export_accounting_ledger with stamp_duty from linked orders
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
    'stamp_duty', coalesce(o.stamp_duty, 0),
    'order_reference', o.reference,
    'order_total', o.total,
    'note', fl.note,
    'created_at', fl.created_at
  ) order by fl.created_at asc), '[]'::jsonb)
    into v_rows
    from public.finance_entries fl
    left join public.orders o on o.id = fl.order_id
   where fl.created_at::date between _from and _to;

  return v_rows;
end;
$$;
revoke all on function public.export_accounting_ledger(date, date) from public;
grant execute on function public.export_accounting_ledger(date, date) to authenticated;
