-- =====================================================================
-- 0159: F-60 SAV Repair History, Warranty Calculation & RBAC
--   - warranty_months on products and brands (fallback to app_settings)
--   - sav_repair_events history table + automatic status-change trigger
--   - create_sav_repair computes under_warranty from linked order date
--   - track_sav_repair returns full step-by-step history + is_overdue
--   - Update permission restricted to admin / returns.manage
-- =====================================================================

alter table public.products
  add column if not exists warranty_months integer check (warranty_months is null or warranty_months >= 0);

alter table public.brands
  add column if not exists warranty_months integer check (warranty_months is null or warranty_months >= 0);

create table if not exists public.sav_repair_events (
  id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.sav_repairs(id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  actor_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_sav_repair_events_repair
  on public.sav_repair_events(repair_id, created_at asc);

alter table public.sav_repair_events enable row level security;
revoke all on table public.sav_repair_events from anon, authenticated;
grant select on table public.sav_repair_events to authenticated;
grant insert on table public.sav_repair_events to authenticated;
grant all on table public.sav_repair_events to service_role;

drop policy if exists "Read sav_repair_events owner or staff" on public.sav_repair_events;
create policy "Read sav_repair_events owner or staff" on public.sav_repair_events
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1 from public.sav_repairs sr
      where sr.id = sav_repair_events.repair_id and sr.user_id = auth.uid()
    )
  );

drop policy if exists "Manage sav_repair_events returns_manage" on public.sav_repair_events;
create policy "Manage sav_repair_events returns_manage" on public.sav_repair_events
  for insert to authenticated
  with check (public.is_admin() or public.has_staff_permission('returns.manage'));

-- Tighten sav_repairs update policy to returns.manage
drop policy if exists "Staff manage sav_repairs" on public.sav_repairs;
create policy "Staff manage sav_repairs" on public.sav_repairs
  for update to authenticated
  using (public.is_admin() or public.has_staff_permission('returns.manage'))
  with check (public.is_admin() or public.has_staff_permission('returns.manage'));

-- Automatic history trigger on insert or status change
create or replace function public._trg_sav_repair_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.sav_repair_events(repair_id, from_status, to_status, note, actor_id)
    values (new.id, null, new.status, new.technician_notes, auth.uid());
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    insert into public.sav_repair_events(repair_id, from_status, to_status, note, actor_id)
    values (new.id, old.status, new.status, new.technician_notes, auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sav_repair_history on public.sav_repairs;
create trigger trg_sav_repair_history
  after insert or update of status
  on public.sav_repairs
  for each row
  execute function public._trg_sav_repair_history();

-- Re-define create_sav_repair preserving 0155's feature toggle & rate-limit,
-- adding real warranty computation from order delivery date + product/brand/default warranty_months.
create or replace function public.create_sav_repair(
  _customer_name text,
  _phone text,
  _email text,
  _product_name text,
  _issue_description text,
  _order_id uuid default null,
  _product_id uuid default null,
  _serial_number text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_phone text := public.normalize_phone(_phone);
  v_tnum text;
  v_id uuid;
  v_sla_days int := 7;
  v_default_warranty int := 12;
  v_warranty_months int;
  v_under_warranty boolean := false;
  v_order_date timestamptz;
begin
  select value into v_cfg from public.app_settings where key = 'features.sav';
  if v_cfg is not null and coalesce((v_cfg->>'enabled')::boolean, true) = false then
    raise exception 'sav_disabled';
  end if;
  if v_cfg is not null then
    v_sla_days := greatest(1, coalesce((v_cfg->>'sla_days')::int, 7));
    v_default_warranty := greatest(0, coalesce((v_cfg->>'default_warranty_months')::int, 12));
  end if;

  if v_phone is null then raise exception 'invalid_phone'; end if;
  if length(trim(coalesce(_customer_name, ''))) < 2 then raise exception 'invalid_customer_name'; end if;
  if length(trim(coalesce(_product_name, ''))) < 2 then raise exception 'invalid_product_name'; end if;
  if length(trim(coalesce(_issue_description, ''))) < 5 then raise exception 'invalid_issue_description'; end if;

  perform public.rate_limit_hit('form:sav:' || v_phone, 5, 3600);

  -- Determine warranty duration: product -> brand -> app_settings default
  if _product_id is not null then
    select coalesce(p.warranty_months, b.warranty_months, v_default_warranty)
      into v_warranty_months
      from public.products p
      left join public.brands b on b.id = p.brand_id
     where p.id = _product_id;
  end if;
  v_warranty_months := coalesce(v_warranty_months, v_default_warranty);

  -- Compute under_warranty from linked order delivery (or creation) date (and verify order exists / belongs to caller)
  if _order_id is not null then
    select coalesce(o.delivered_at, o.created_at)
      into v_order_date
      from public.orders o
     where o.id = _order_id
       and (o.phone = v_phone or o.user_id = auth.uid() or public.is_staff());
    if not found then
      raise exception 'order_not_found';
    end if;
    if v_warranty_months > 0 and v_order_date is not null then
      v_under_warranty := (v_order_date + make_interval(months => v_warranty_months)) >= now();
    end if;
  end if;

  v_tnum := 'SAV-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.sav_ref_seq')::text, 5, '0');
  insert into public.sav_repairs (
    ticket_number, user_id, order_id, product_id, customer_name, phone, email,
    product_name, serial_number, issue_description, under_warranty, target_date
  ) values (
    v_tnum, auth.uid(), _order_id, _product_id, trim(_customer_name), v_phone,
    nullif(trim(coalesce(_email, '')), ''), trim(_product_name),
    nullif(trim(coalesce(_serial_number, '')), ''), trim(_issue_description),
    v_under_warranty, current_date + v_sla_days
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'ticket_number', v_tnum,
    'status', 'received',
    'under_warranty', v_under_warranty,
    'warranty_months', v_warranty_months,
    'target_date', current_date + v_sla_days
  );
end;
$$;
revoke all on function public.create_sav_repair(text, text, text, text, text, uuid, uuid, text) from public;
grant execute on function public.create_sav_repair(text, text, text, text, text, uuid, uuid, text) to anon, authenticated;

-- Update track_sav_repair to return step-by-step history and overdue indicator
create or replace function public.track_sav_repair(_ticket_number text, _phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_phone text := public.normalize_phone(_phone);
  v_row public.sav_repairs%rowtype;
  v_events jsonb;
begin
  if v_phone is null then return null; end if;
  select * into v_row from public.sav_repairs
   where upper(ticket_number) = upper(btrim(_ticket_number))
     and phone = v_phone;
  if not found then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'from_status', e.from_status,
    'to_status', e.to_status,
    'note', e.note,
    'created_at', e.created_at
  ) order by e.created_at asc), '[]'::jsonb)
    into v_events
    from public.sav_repair_events e
   where e.repair_id = v_row.id;

  return jsonb_build_object(
    'ticket_number', v_row.ticket_number,
    'product_name', v_row.product_name,
    'status', v_row.status,
    'under_warranty', v_row.under_warranty,
    'target_date', v_row.target_date,
    'is_overdue', (v_row.target_date is not null and v_row.target_date < current_date and v_row.status not in ('returned', 'closed')),
    'technician_notes', v_row.technician_notes,
    'events', v_events,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;
revoke all on function public.track_sav_repair(text, text) from public;
grant execute on function public.track_sav_repair(text, text) to anon, authenticated;
