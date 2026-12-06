-- 0153: Lot 4 (F-51 to F-61) — Reference e-commerce features (mytek.tn inspired),
-- all activable & configurable via F-50 app_settings (with H8: POS features off by default).

-- =====================================================================
-- 1. Seed F-51..F-61 feature flags & settings into app_settings (F-50)
-- =====================================================================
insert into public.app_settings (key, domain, value, default_value, is_public, required_permission)
values
  (
    'features.pos_availability',
    'commerce',
    '{"enabled":false,"low_stock_threshold":3,"online_dispatch_hours":24}'::jsonb,
    '{"enabled":false,"low_stock_threshold":3,"online_dispatch_hours":24}'::jsonb,
    true,
    'inventory.manage'
  ),
  (
    'features.click_collect',
    'commerce',
    '{"enabled":false,"fee_tnd":0,"ready_hours":4,"hold_days":5}'::jsonb,
    '{"enabled":false,"fee_tnd":0,"ready_hours":4,"hold_days":5}'::jsonb,
    true,
    'delivery.manage'
  ),
  (
    'features.express_delivery',
    'commerce',
    '{"enabled":true,"surcharge_tnd":5,"free_threshold_tnd":250,"cutoff_hour_tunis":15,"working_days":[1,2,3,4,5,6]}'::jsonb,
    '{"enabled":true,"surcharge_tnd":5,"free_threshold_tnd":250,"cutoff_hour_tunis":15,"working_days":[1,2,3,4,5,6]}'::jsonb,
    true,
    'delivery.manage'
  ),
  (
    'features.installments',
    'commerce',
    '{"enabled":true,"min_order_tnd":200}'::jsonb,
    '{"enabled":true,"min_order_tnd":200}'::jsonb,
    true,
    'finances.manage'
  ),
  (
    'features.quotes',
    'clients',
    '{"enabled":true,"validity_days":15,"response_sla_hours":24}'::jsonb,
    '{"enabled":true,"validity_days":15,"response_sla_hours":24}'::jsonb,
    true,
    'orders.manage'
  ),
  (
    'features.b2b_portal',
    'clients',
    '{"enabled":true,"default_payment_terms_days":30,"require_admin_validation":true}'::jsonb,
    '{"enabled":true,"default_payment_terms_days":30,"require_admin_validation":true}'::jsonb,
    true,
    'customers.manage'
  ),
  (
    'features.store_locator',
    'commerce',
    '{"enabled":false}'::jsonb,
    '{"enabled":false}'::jsonb,
    true,
    'settings.manage'
  ),
  (
    'features.stock_alerts_preorder',
    'commerce',
    '{"enabled":true,"supplier_lead_days":5,"channel":"email"}'::jsonb,
    '{"enabled":true,"supplier_lead_days":5,"channel":"email"}'::jsonb,
    true,
    'inventory.manage'
  ),
  (
    'features.sav_warranty',
    'clients',
    '{"enabled":true,"default_warranty_months":12,"target_repair_days":7}'::jsonb,
    '{"enabled":true,"default_warranty_months":12,"target_repair_days":7}'::jsonb,
    true,
    'returns.manage'
  ),
  (
    'features.commercial_ops',
    'croissance',
    '{"enabled":true,"badge_format":"percent","order_phone":""}'::jsonb,
    '{"enabled":true,"badge_format":"percent","order_phone":""}'::jsonb,
    true,
    'marketing.manage'
  )
on conflict (key) do nothing;

-- =====================================================================
-- 2. F-51 & F-59: Store locator metadata on warehouses + availability RPC
-- =====================================================================
alter table public.warehouses
  add column if not exists is_public_store boolean not null default false,
  add column if not exists opening_hours jsonb not null default '{}'::jsonb,
  add column if not exists phone text,
  add column if not exists sav_phone text,
  add column if not exists b2b_phone text,
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6),
  add column if not exists dispatch_delay_fr text not null default 'Expédié sous 24 h',
  add column if not exists dispatch_delay_ar text not null default 'يشحن خلال 24 ساعة';

drop policy if exists "Public read active public stores" on public.warehouses;
create policy "Public read active public stores" on public.warehouses
  for select to anon, authenticated
  using (is_active = true and (is_public_store = true or allow_click_collect = true));

create table if not exists public.warehouse_stock (
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (warehouse_id, variant_id)
);

alter table public.warehouse_stock enable row level security;
revoke all on table public.warehouse_stock from anon, authenticated;
grant select on table public.warehouse_stock to anon, authenticated;
grant insert, update, delete on table public.warehouse_stock to authenticated;
grant all on table public.warehouse_stock to service_role;

drop policy if exists "Public read warehouse_stock" on public.warehouse_stock;
create policy "Public read warehouse_stock" on public.warehouse_stock
  for select to anon, authenticated using (true);

drop policy if exists "Staff manage warehouse_stock" on public.warehouse_stock;
create policy "Staff manage warehouse_stock" on public.warehouse_stock
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('inventory.manage'))
  with check (public.is_admin() or public.has_staff_permission('inventory.manage'));

create or replace function public.get_product_store_availability(_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with prod_stock as (
    select
      w.id as warehouse_id,
      w.name_fr,
      w.name_ar,
      w.city,
      w.address,
      w.phone,
      w.allow_click_collect,
      w.dispatch_delay_fr,
      w.dispatch_delay_ar,
      coalesce(
        sum(
          case
            when ws.quantity is not null then ws.quantity
            when w.is_default then coalesce(inv.available, 0)
            else 0
          end
        ),
        0
      )::int as qty
    from public.warehouses w
    left join public.product_variants pv on pv.product_id = _product_id and pv.is_active = true
    left join public.warehouse_stock ws on ws.warehouse_id = w.id and ws.variant_id = pv.id
    left join public.inventory inv on inv.variant_id = pv.id
    where w.is_active = true and (w.is_public_store = true or w.allow_click_collect = true)
    group by w.id
    order by w.name_fr
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'warehouse_id', warehouse_id,
    'name_fr', name_fr,
    'name_ar', name_ar,
    'city', city,
    'address', address,
    'phone', phone,
    'allow_click_collect', allow_click_collect,
    'dispatch_delay_fr', dispatch_delay_fr,
    'dispatch_delay_ar', dispatch_delay_ar,
    'quantity', qty,
    'status', case when qty > 0 then 'in_stock' else 'order_48h' end
  )), '[]'::jsonb)
  from prod_stock;
$$;
revoke all on function public.get_product_store_availability(uuid) from public;
grant execute on function public.get_product_store_availability(uuid) to anon, authenticated;

-- =====================================================================
-- 3. F-53: Express delivery columns on orders
-- =====================================================================
alter table public.orders
  add column if not exists delivery_mode text not null default 'standard'
    check (delivery_mode in ('standard', 'express')),
  add column if not exists estimated_dispatch_at timestamptz;

-- =====================================================================
-- 4. F-54: Installment payment partners (only shown when convention signed)
-- =====================================================================
create table if not exists public.installment_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  durations_months integer[] not null default array[3, 6, 9, 12],
  annual_rate_pct numeric(5,2) not null default 0 check (annual_rate_pct >= 0),
  min_amount_tnd numeric(12,3) not null default 200 check (min_amount_tnd >= 0),
  conditions_fr text,
  conditions_ar text,
  category_ids uuid[] default null,
  has_signed_convention boolean not null default false,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.installment_partners enable row level security;
revoke all on table public.installment_partners from anon, authenticated;
grant select on table public.installment_partners to anon, authenticated;
grant insert, update, delete on table public.installment_partners to authenticated;
grant all on table public.installment_partners to service_role;

drop policy if exists "Public read signed active installment partners" on public.installment_partners;
create policy "Public read signed active installment partners" on public.installment_partners
  for select to anon, authenticated
  using ((is_active = true and has_signed_convention = true) or public.is_staff());

drop policy if exists "Staff manage installment partners" on public.installment_partners;
create policy "Staff manage installment partners" on public.installment_partners
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('finances.manage'))
  with check (public.is_admin() or public.has_staff_permission('finances.manage'));

-- =====================================================================
-- 5. F-55: Customer quotes (devis) + 1-click conversion to order
-- =====================================================================
create sequence if not exists public.quote_ref_seq start 1001;

create table if not exists public.customer_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null unique,
  user_id uuid references auth.users(id),
  customer_name text not null,
  company_name text,
  phone text not null,
  email text,
  city text not null default 'Tunis',
  address text not null default 'À préciser',
  notes text,
  items jsonb not null,
  subtotal_tnd numeric(12,3) not null default 0,
  discount_tnd numeric(12,3) not null default 0,
  total_tnd numeric(12,3) not null default 0,
  status text not null default 'requested'
    check (status in ('requested', 'sent', 'accepted', 'converted', 'expired', 'rejected')),
  valid_until date not null default (current_date + 15),
  converted_order_id uuid references public.orders(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_quotes_user on public.customer_quotes(user_id);
create index if not exists idx_customer_quotes_status on public.customer_quotes(status, created_at desc);

alter table public.customer_quotes enable row level security;
revoke all on table public.customer_quotes from anon, authenticated;
grant select on table public.customer_quotes to authenticated;
grant update on table public.customer_quotes to authenticated;
grant all on table public.customer_quotes to service_role;

drop policy if exists "Users read own quotes or staff" on public.customer_quotes;
create policy "Users read own quotes or staff" on public.customer_quotes
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists "Staff update quotes" on public.customer_quotes;
create policy "Staff update quotes" on public.customer_quotes
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

create or replace function public.request_customer_quote(
  _customer_name text,
  _phone text,
  _email text,
  _company_name text,
  _city text,
  _address text,
  _notes text,
  _items jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_qnum text;
  v_id uuid;
  v_subtotal numeric(12,3) := 0;
  v_enriched jsonb := '[]'::jsonb;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_valid_days int := 15;
begin
  if coalesce(length(btrim(_customer_name)), 0) < 2 then raise exception 'invalid_name'; end if;
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'invalid_items';
  end if;

  select coalesce((value->>'validity_days')::int, 15) into v_valid_days
  from public.app_settings where key = 'features.quotes';

  for r in
    select (e->>'variant_id')::uuid as variant_id, greatest(1, least(coalesce((e->>'quantity')::int, 1), 500)) as qty
    from jsonb_array_elements(_items) e
  loop
    select v.id, v.sku, v.price, v.promo_price, p.name_fr, p.name_ar
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.id = r.variant_id and v.is_active = true;
    if not found then raise exception 'variant_unavailable'; end if;
    v_unit := coalesce(v_var.promo_price, v_var.price);
    v_subtotal := v_subtotal + (v_unit * r.qty);
    v_enriched := v_enriched || jsonb_build_object(
      'variant_id', v_var.id,
      'sku', v_var.sku,
      'name_fr', v_var.name_fr,
      'name_ar', v_var.name_ar,
      'quantity', r.qty,
      'unit_price', v_unit,
      'line_total', round(v_unit * r.qty, 3)
    );
  end loop;

  v_qnum := 'DEV-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.quote_ref_seq')::text, 5, '0');
  insert into public.customer_quotes (
    quote_number, user_id, customer_name, company_name, phone, email,
    city, address, notes, items, subtotal_tnd, total_tnd, valid_until
  ) values (
    v_qnum, v_uid, btrim(_customer_name), nullif(btrim(coalesce(_company_name, '')), ''),
    v_phone, nullif(btrim(coalesce(_email, '')), ''),
    coalesce(nullif(btrim(coalesce(_city, '')), ''), 'Tunis'),
    coalesce(nullif(btrim(coalesce(_address, '')), ''), 'À préciser'),
    nullif(btrim(coalesce(_notes, '')), ''),
    v_enriched, round(v_subtotal, 3), round(v_subtotal, 3),
    current_date + greatest(1, v_valid_days)
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'quote_number', v_qnum,
    'subtotal_tnd', round(v_subtotal, 3),
    'total_tnd', round(v_subtotal, 3),
    'valid_until', current_date + greatest(1, v_valid_days)
  );
end;
$$;
revoke all on function public.request_customer_quote(text, text, text, text, text, text, text, jsonb) from public;
grant execute on function public.request_customer_quote(text, text, text, text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.convert_quote_to_order(_quote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q public.customer_quotes%rowtype;
  v_items jsonb;
  v_res jsonb;
begin
  select * into v_q from public.customer_quotes where id = _quote_id for update;
  if not found then raise exception 'quote_not_found'; end if;
  if not (public.is_staff() or (auth.uid() is not null and v_q.user_id = auth.uid())) then
    raise exception 'forbidden';
  end if;
  if v_q.status = 'converted' and v_q.converted_order_id is not null then
    return public._order_result(v_q.converted_order_id);
  end if;
  if v_q.status in ('rejected', 'expired') or v_q.valid_until < current_date then
    raise exception 'quote_expired';
  end if;

  select jsonb_agg(jsonb_build_object('variant_id', e->>'variant_id', 'quantity', (e->>'quantity')::int))
    into v_items
    from jsonb_array_elements(v_q.items) e;

  v_res := public.create_order(
    _customer_name => v_q.customer_name,
    _phone => v_q.phone,
    _city => v_q.city,
    _address => case when length(v_q.address) < 5 then v_q.address || ' - Tunis' else v_q.address end,
    _instructions => 'Converti depuis devis ' || v_q.quote_number,
    _email => v_q.email,
    _items => v_items
  );

  update public.customer_quotes
     set status = 'converted',
         converted_order_id = (v_res->>'order_id')::uuid,
         updated_at = now()
   where id = _quote_id;

  return v_res;
end;
$$;
revoke all on function public.convert_quote_to_order(uuid) from public;
grant execute on function public.convert_quote_to_order(uuid) to authenticated;

-- =====================================================================
-- 6. F-60: SAV & Warranty Repair Tracking
-- =====================================================================
create sequence if not exists public.sav_ref_seq start 1001;

create table if not exists public.sav_repairs (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid references auth.users(id),
  order_id uuid references public.orders(id),
  product_id uuid references public.products(id),
  product_name text not null,
  serial_number text,
  customer_name text not null,
  phone text not null,
  email text,
  issue_description text not null,
  warranty_months integer not null default 12,
  under_warranty boolean not null default true,
  status text not null default 'received'
    check (status in ('received', 'diagnosing', 'waiting_parts', 'repairing', 'ready', 'returned_to_customer', 'cancelled')),
  target_date date not null default (current_date + 7),
  technician_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sav_repairs_status on public.sav_repairs(status, created_at desc);

alter table public.sav_repairs enable row level security;
revoke all on table public.sav_repairs from anon, authenticated;
grant select, update on table public.sav_repairs to authenticated;
grant all on table public.sav_repairs to service_role;

drop policy if exists "Users read own sav_repairs or staff" on public.sav_repairs;
create policy "Users read own sav_repairs or staff" on public.sav_repairs
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists "Staff manage sav_repairs" on public.sav_repairs;
create policy "Staff manage sav_repairs" on public.sav_repairs
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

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
  v_phone text := public.normalize_phone(_phone);
  v_num text;
  v_id uuid;
  v_target_days int := 7;
begin
  if coalesce(length(btrim(_customer_name)), 0) < 2 then raise exception 'invalid_name'; end if;
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if coalesce(length(btrim(_issue_description)), 0) < 5 then raise exception 'invalid_issue'; end if;

  select coalesce((value->>'target_repair_days')::int, 7) into v_target_days
  from public.app_settings where key = 'features.sav_warranty';

  v_num := 'SAV-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.sav_ref_seq')::text, 5, '0');
  insert into public.sav_repairs (
    ticket_number, user_id, order_id, product_id, product_name, serial_number,
    customer_name, phone, email, issue_description, target_date
  ) values (
    v_num, auth.uid(), _order_id, _product_id, btrim(_product_name),
    nullif(btrim(coalesce(_serial_number, '')), ''),
    btrim(_customer_name), v_phone, nullif(btrim(coalesce(_email, '')), ''),
    btrim(_issue_description), current_date + greatest(1, v_target_days)
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'ticket_number', v_num,
    'status', 'received',
    'target_date', current_date + greatest(1, v_target_days)
  );
end;
$$;
revoke all on function public.create_sav_repair(text, text, text, text, text, uuid, uuid, text) from public;
grant execute on function public.create_sav_repair(text, text, text, text, text, uuid, uuid, text) to anon, authenticated;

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
begin
  if v_phone is null then return null; end if;
  select * into v_row from public.sav_repairs
   where upper(ticket_number) = upper(btrim(_ticket_number))
     and phone = v_phone;
  if not found then return null; end if;
  return jsonb_build_object(
    'ticket_number', v_row.ticket_number,
    'product_name', v_row.product_name,
    'status', v_row.status,
    'under_warranty', v_row.under_warranty,
    'target_date', v_row.target_date,
    'technician_notes', v_row.technician_notes,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;
revoke all on function public.track_sav_repair(text, text) from public;
grant execute on function public.track_sav_repair(text, text) to anon, authenticated;

-- =====================================================================
-- 7. F-56: B2B Enterprise Portal (accounts, price grids, credit limit)
-- =====================================================================
create table if not exists public.b2b_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id),
  company_name text not null,
  tax_id text not null,
  contact_name text not null,
  phone text not null,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  discount_pct numeric(5,2) not null default 0 check (discount_pct >= 0 and discount_pct <= 80),
  credit_limit_tnd numeric(12,3) not null default 0 check (credit_limit_tnd >= 0),
  credit_used_tnd numeric(12,3) not null default 0 check (credit_used_tnd >= 0),
  payment_terms_days integer not null default 30 check (payment_terms_days >= 0),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.b2b_price_overrides (
  id uuid primary key default gen_random_uuid(),
  b2b_account_id uuid not null references public.b2b_accounts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  custom_price_tnd numeric(12,3) not null check (custom_price_tnd >= 0),
  unique (b2b_account_id, variant_id)
);

alter table public.b2b_accounts enable row level security;
alter table public.b2b_price_overrides enable row level security;

revoke all on table public.b2b_accounts from anon, authenticated;
grant select, insert, update on table public.b2b_accounts to authenticated;
grant all on table public.b2b_accounts to service_role;

drop policy if exists "Users read own b2b account or staff" on public.b2b_accounts;
create policy "Users read own b2b account or staff" on public.b2b_accounts
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists "Users request own b2b account" on public.b2b_accounts;
create policy "Users request own b2b account" on public.b2b_accounts
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and credit_limit_tnd = 0 and discount_pct = 0);

drop policy if exists "Staff manage b2b accounts" on public.b2b_accounts;
create policy "Staff manage b2b accounts" on public.b2b_accounts
  for update to authenticated
  using (public.is_admin() or public.has_staff_permission('customers.manage'))
  with check (public.is_admin() or public.has_staff_permission('customers.manage'));

revoke all on table public.b2b_price_overrides from anon, authenticated;
grant select, insert, update, delete on table public.b2b_price_overrides to authenticated;
grant all on table public.b2b_price_overrides to service_role;

drop policy if exists "B2B read own price overrides or staff" on public.b2b_price_overrides;
create policy "B2B read own price overrides or staff" on public.b2b_price_overrides
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1 from public.b2b_accounts ba
      where ba.id = b2b_price_overrides.b2b_account_id and ba.user_id = auth.uid() and ba.status = 'approved'
    )
  );

drop policy if exists "Staff manage b2b price overrides" on public.b2b_price_overrides;
create policy "Staff manage b2b price overrides" on public.b2b_price_overrides
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('customers.manage'))
  with check (public.is_admin() or public.has_staff_permission('customers.manage'));

-- Enforces B2B credit limit before placing a payment-on-terms order (F-56)
create or replace function public.check_b2b_credit_order(_user_id uuid, _order_total_tnd numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_acc public.b2b_accounts%rowtype;
  v_remaining numeric(12,3);
begin
  if auth.uid() is distinct from _user_id and not public.is_staff() then
    raise exception 'forbidden';
  end if;
  select * into v_acc from public.b2b_accounts where user_id = _user_id;
  if not found or v_acc.status <> 'approved' then
    return jsonb_build_object('allowed', false, 'reason', 'account_not_approved', 'remaining_credit_tnd', 0);
  end if;
  v_remaining := greatest(0, v_acc.credit_limit_tnd - v_acc.credit_used_tnd);
  if _order_total_tnd > v_remaining then
    return jsonb_build_object(
      'allowed', false,
      'needs_approval', true,
      'reason', 'credit_limit_exceeded',
      'credit_limit_tnd', v_acc.credit_limit_tnd,
      'credit_used_tnd', v_acc.credit_used_tnd,
      'remaining_credit_tnd', v_remaining
    );
  end if;
  return jsonb_build_object(
    'allowed', true,
    'needs_approval', false,
    'discount_pct', v_acc.discount_pct,
    'payment_terms_days', v_acc.payment_terms_days,
    'credit_limit_tnd', v_acc.credit_limit_tnd,
    'remaining_credit_tnd', round(v_remaining - _order_total_tnd, 3)
  );
end;
$$;
revoke all on function public.check_b2b_credit_order(uuid, numeric) from public;
grant execute on function public.check_b2b_credit_order(uuid, numeric) to authenticated;

-- =====================================================================
-- 8. F-61: Commercial operations badge format & phone order number
-- =====================================================================
alter table public.promotions
  add column if not exists badge_format text not null default 'percent'
    check (badge_format in ('percent', 'amount')),
  add column if not exists order_phone text;
