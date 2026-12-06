-- =====================================================================
-- 0162: Lot 8 — F-34 (CRM 360 complaints history + DB access audit),
--       F-36 (Supplier & carrier performance reports),
--       F-24 (Carrier failure queue + idempotent replay)
-- =====================================================================

-- 1) F-34: Sensitive read audit log enforced in Postgres
create table if not exists public.sensitive_access_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  resource_type text not null,
  resource_id uuid,
  action text not null default 'read',
  created_at timestamptz not null default now()
);

create index if not exists idx_sensitive_access_logs_created
  on public.sensitive_access_logs(created_at desc);

alter table public.sensitive_access_logs enable row level security;
revoke all on table public.sensitive_access_logs from anon, authenticated;
grant select on table public.sensitive_access_logs to authenticated;
grant all on table public.sensitive_access_logs to service_role;

drop policy if exists "Admin read sensitive_access_logs" on public.sensitive_access_logs;
create policy "Admin read sensitive_access_logs" on public.sensitive_access_logs
  for select to authenticated
  using (public.is_admin());

create or replace function public.get_customer_360(_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile jsonb;
  v_orders jsonb;
  v_returns jsonb;
  v_sav jsonb;
  v_tickets jsonb;
  v_quotes jsonb;
begin
  if not (
    public.is_admin()
    or public.has_staff_permission('customers.view')
    or public.has_staff_permission('orders.manage')
  ) then
    raise exception 'forbidden';
  end if;

  -- Log every 360 customer consultation directly in Postgres
  insert into public.sensitive_access_logs(actor_id, resource_type, resource_id, action)
  values (auth.uid(), 'customer_360', _customer_id, 'read');

  select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone)
    into v_profile
    from public.profiles p
   where p.id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'reference', o.reference, 'status', o.status,
    'total', o.total, 'created_at', o.created_at
  ) order by o.created_at desc), '[]'::jsonb)
    into v_orders
    from public.orders o
   where o.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'order_id', r.order_id, 'status', r.status,
    'reason', r.reason, 'created_at', r.created_at
  ) order by r.created_at desc), '[]'::jsonb)
    into v_returns
    from public.returns r
    join public.orders o on o.id = r.order_id
   where o.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'ticket_number', s.ticket_number, 'product_name', s.product_name,
    'status', s.status, 'under_warranty', s.under_warranty, 'created_at', s.created_at
  ) order by s.created_at desc), '[]'::jsonb)
    into v_sav
    from public.sav_repairs s
   where s.user_id = _customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'subject', t.subject, 'status', t.status,
    'priority', t.priority, 'created_at', t.created_at
  ) order by t.created_at desc), '[]'::jsonb)
    into v_tickets
    from public.support_tickets t
   where t.created_by = _customer_id
      or t.order_id in (select o.id from public.orders o where o.user_id = _customer_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id, 'quote_number', q.quote_number, 'status', q.status,
    'total_tnd', q.total_tnd, 'created_at', q.created_at
  ) order by q.created_at desc), '[]'::jsonb)
    into v_quotes
    from public.customer_quotes q
   where q.user_id = _customer_id;

  return jsonb_build_object(
    'profile', coalesce(v_profile, '{}'::jsonb),
    'orders', v_orders,
    'returns', v_returns,
    'sav_repairs', v_sav,
    'support_tickets', v_tickets,
    'quotes', v_quotes
  );
end;
$$;
revoke all on function public.get_customer_360(uuid) from public;
grant execute on function public.get_customer_360(uuid) to authenticated;

-- 2) F-36: Supplier & Carrier performance report
create or replace function public.get_partner_performance_report(_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 365)));
  v_carriers jsonb;
  v_suppliers jsonb;
begin
  if not (
    public.is_admin()
    or public.has_staff_permission('delivery.manage')
    or public.has_staff_permission('finances.view')
    or public.has_staff_permission('inventory.manage')
  ) then
    raise exception 'forbidden';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'carrier_code', c.code,
    'carrier_name', c.name,
    'total_shipments', coalesce(st.total, 0),
    'delivered', coalesce(st.delivered, 0),
    'returned', coalesce(st.returned, 0),
    'delivery_rate_pct', case when coalesce(st.total, 0) > 0 then round((st.delivered::numeric / st.total) * 100, 1) else 0 end
  ) order by c.name), '[]'::jsonb)
    into v_carriers
    from public.delivery_providers c
    left join (
      select
        provider_id,
        count(*)::int as total,
        count(*) filter (where status = 'delivered')::int as delivered,
        count(*) filter (where status in ('returned', 'failed'))::int as returned
      from public.delivery_shipments
      where created_at >= v_since
      group by provider_id
    ) st on st.provider_id = c.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'supplier_id', s.id,
    'supplier_name', s.name,
    'purchase_orders', coalesce(po.po_count, 0),
    'total_purchased_tnd', round(coalesce(po.total_tnd, 0), 3)
  ) order by s.name), '[]'::jsonb)
    into v_suppliers
    from public.suppliers s
    left join (
      select
        supplier_id,
        count(*)::int as po_count,
        sum(coalesce(total_tnd, 0)) as total_tnd
      from public.purchase_orders
      where created_at >= v_since
      group by supplier_id
    ) po on po.supplier_id = s.id;

  return jsonb_build_object(
    'period_days', greatest(1, least(coalesce(_days, 30), 365)),
    'carriers', v_carriers,
    'suppliers', v_suppliers
  );
end;
$$;
revoke all on function public.get_partner_performance_report(int) from public;
grant execute on function public.get_partner_performance_report(int) to authenticated;

-- 3) F-24: Carrier API failure queue + idempotent replay tracking
create table if not exists public.carrier_sync_failures (
  id uuid primary key default gen_random_uuid(),
  carrier_code text not null,
  order_id uuid references public.orders(id) on delete set null,
  operation text not null,
  payload jsonb not null default '{}'::jsonb,
  error_message text not null,
  attempts integer not null default 1 check (attempts >= 1),
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dead')),
  last_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_carrier_sync_failures_status
  on public.carrier_sync_failures(status, created_at desc);

alter table public.carrier_sync_failures enable row level security;
revoke all on table public.carrier_sync_failures from anon, authenticated;
grant select, insert, update on table public.carrier_sync_failures to authenticated;
grant all on table public.carrier_sync_failures to service_role;

drop policy if exists "Delivery staff manage carrier_sync_failures" on public.carrier_sync_failures;
create policy "Delivery staff manage carrier_sync_failures" on public.carrier_sync_failures
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('delivery.manage'))
  with check (public.is_admin() or public.has_staff_permission('delivery.manage'));

create or replace function public.record_carrier_failure_replay(
  _failure_id uuid,
  _success boolean,
  _error text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.carrier_sync_failures%rowtype;
begin
  if not (public.is_admin() or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_row from public.carrier_sync_failures where id = _failure_id for update;
  if not found then raise exception 'failure_not_found'; end if;
  if v_row.status = 'resolved' then
    return jsonb_build_object('id', v_row.id, 'status', 'resolved', 'already_resolved', true);
  end if;

  update public.carrier_sync_failures
     set attempts = attempts + 1,
         last_attempt_at = now(),
         status = case when _success then 'resolved' when attempts + 1 >= 5 then 'dead' else 'pending' end,
         error_message = coalesce(_error, error_message)
   where id = _failure_id
   returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'attempts', v_row.attempts);
end;
$$;
revoke all on function public.record_carrier_failure_replay(uuid, boolean, text) from public;
grant execute on function public.record_carrier_failure_replay(uuid, boolean, text) to authenticated;
