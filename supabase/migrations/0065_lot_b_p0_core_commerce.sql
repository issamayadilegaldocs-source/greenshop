-- 0065: Lot B P0 core commerce completion.
-- Covers:
--   1. ERP private storage bucket `erp-documents` + `erp_attachments` table
--   2. Tunisian supplier fiscal identifiers (MF/RC/RIB/SWIFT), `supplier_invoices`,
--      and locked landed-cost protection on `COMPLETED` import shipments
--   3. Order `channel`, COD carrier remittance bordereaux (`cod_remittances` + RPC),
--      and client credit notes / avoirs (`credit_notes` + redeemable gift card RPC)
--   4. Multi-word + accent-insensitive + variant-SKU + typo-tolerant `search_products`,
--      `back_in_stock_alerts` + RPC, `reviews` title/photos + `submit_product_review` RPC,
--      and SEO 301 `url_redirects` table.
-- Strictly additive, idempotent, zero DROP/DELETE statements.

-- =====================================================================
-- 1. ERP private document storage bucket & attachments registry
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'erp-documents',
  'erp-documents',
  false,
  15728640,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/csv',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ]
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Staff read erp documents'
  ) then
    create policy "Staff read erp documents" on storage.objects
      for select to authenticated
      using (bucket_id = 'erp-documents' and public.is_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Staff upload erp documents'
  ) then
    create policy "Staff upload erp documents" on storage.objects
      for insert to authenticated
      with check (bucket_id = 'erp-documents' and public.is_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Staff update erp documents'
  ) then
    create policy "Staff update erp documents" on storage.objects
      for update to authenticated
      using (bucket_id = 'erp-documents' and public.is_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Staff delete erp documents'
  ) then
    create policy "Staff delete erp documents" on storage.objects
      for delete to authenticated
      using (bucket_id = 'erp-documents' and public.is_staff());
  end if;
end $$;

create table if not exists public.erp_attachments (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in (
    'supplier', 'purchase_order', 'import_shipment', 'supplier_invoice',
    'supplier_payment', 'cod_remittance', 'return', 'order'
  )),
  entity_id uuid not null,
  doc_type text not null default 'other' check (doc_type in (
    'invoice', 'proforma', 'bl_awb', 'customs_dua', 'packing_list',
    'payment_receipt', 'bank_transfer', 'cod_bordereau', 'contract', 'other'
  )),
  file_name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  notes text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_erp_attachments_entity
  on public.erp_attachments (entity_type, entity_id, created_at desc);

alter table public.erp_attachments enable row level security;
revoke all on table public.erp_attachments from anon;
grant select, insert, delete on table public.erp_attachments to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'erp_attachments' and policyname = 'erp_attachments_staff_all'
  ) then
    create policy "erp_attachments_staff_all" on public.erp_attachments
      for all to authenticated
      using (public.is_staff())
      with check (public.is_staff());
  end if;
end $$;

-- =====================================================================
-- 2. Tunisian suppliers fiscal fields, supplier_invoices & shipment lock
-- =====================================================================
alter table public.suppliers
  add column if not exists tax_id text,
  add column if not exists trade_register text,
  add column if not exists bank_rib text,
  add column if not exists swift_code text;

create table if not exists public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  shipment_id uuid references public.import_shipments(id) on delete set null,
  origin_type text not null default 'LOCAL' check (origin_type in ('IMPORT', 'LOCAL')),
  invoice_date date not null default current_date,
  due_date date,
  currency text not null default 'TND',
  exchange_rate numeric(12,6) not null default 1 check (exchange_rate > 0),
  amount_foreign numeric(14,3) not null default 0 check (amount_foreign >= 0),
  amount_tnd numeric(14,3) not null default 0 check (amount_tnd >= 0),
  vat_amount_tnd numeric(14,3) not null default 0 check (vat_amount_tnd >= 0),
  paid_tnd numeric(14,3) not null default 0 check (paid_tnd >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid', 'disputed', 'cancelled')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, invoice_number)
);

create index if not exists idx_supplier_invoices_supplier
  on public.supplier_invoices (supplier_id, invoice_date desc);
create index if not exists idx_supplier_invoices_status_due
  on public.supplier_invoices (status, due_date);
create index if not exists idx_supplier_invoices_po
  on public.supplier_invoices (purchase_order_id);
create index if not exists idx_supplier_invoices_shipment
  on public.supplier_invoices (shipment_id);

alter table public.supplier_invoices enable row level security;
revoke all on table public.supplier_invoices from anon;
grant select, insert, update, delete on table public.supplier_invoices to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'supplier_invoices' and policyname = 'supplier_invoices_staff_read'
  ) then
    create policy "supplier_invoices_staff_read" on public.supplier_invoices
      for select to authenticated
      using (
        public.has_staff_permission('purchases.manage')
        or public.has_staff_permission('imports.manage')
        or public.has_staff_permission('finances.view')
        or public.has_staff_permission('finances.manage')
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'supplier_invoices' and policyname = 'supplier_invoices_staff_write'
  ) then
    create policy "supplier_invoices_staff_write" on public.supplier_invoices
      for all to authenticated
      using (
        public.has_staff_permission('purchases.manage')
        or public.has_staff_permission('imports.manage')
        or public.has_staff_permission('finances.manage')
      )
      with check (
        public.has_staff_permission('purchases.manage')
        or public.has_staff_permission('imports.manage')
        or public.has_staff_permission('finances.manage')
      );
  end if;
end $$;

-- Lock landed cost recalculation once an import shipment is COMPLETED
create or replace function public.apply_shipment_landed_cost(
  _shipment_id uuid,
  _allocation_method text,
  _allocations jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship_status text;
  v_row jsonb;
  v_item_id uuid;
  v_prod_id uuid;
  v_var_id uuid;
  v_qty integer;
  v_base numeric(12,3);
  v_exp numeric(12,3);
  v_total numeric(12,3);
  v_unit numeric(12,3);
  v_count integer := 0;
  v_exp_sum numeric(12,3) := 0;
begin
  if not public.has_staff_permission('imports.manage') then
    raise exception 'forbidden';
  end if;

  select status into v_ship_status
  from public.import_shipments
  where id = _shipment_id
  for update;

  if not found then
    raise exception 'shipment_not_found';
  end if;

  if v_ship_status = 'COMPLETED' then
    raise exception 'shipment_completed_locked';
  end if;

  select coalesce(sum(amount_tnd), 0) into v_exp_sum
  from public.import_expenses
  where shipment_id = _shipment_id;

  update public.import_shipments
  set allocation_method = _allocation_method,
      total_expenses_tnd = v_exp_sum,
      updated_at = now()
  where id = _shipment_id;

  for v_row in select * from jsonb_array_elements(_allocations)
  loop
    v_item_id := (v_row->>'purchase_order_item_id')::uuid;
    v_prod_id := (v_row->>'product_id')::uuid;
    v_var_id := (v_row->>'variant_id')::uuid;
    v_qty := greatest(1, (v_row->>'quantity')::integer);
    v_base := round((v_row->>'base_purchase_tnd')::numeric, 3);
    v_exp := round((v_row->>'allocated_expenses_tnd')::numeric, 3);
    v_total := round((v_row->>'total_landed_tnd')::numeric, 3);
    v_unit := round((v_row->>'unit_landed_cost_tnd')::numeric, 3);

    insert into public.landed_cost_allocations (
      shipment_id, purchase_order_item_id, product_id, variant_id,
      allocation_method, quantity, base_purchase_tnd, allocated_expenses_tnd,
      total_landed_tnd, unit_landed_cost_tnd
    )
    values (
      _shipment_id, v_item_id, v_prod_id, v_var_id,
      _allocation_method, v_qty, v_base, v_exp, v_total, v_unit
    );

    update public.purchase_order_items
    set landed_unit_cost_tnd = v_unit
    where id = v_item_id;

    -- Keep unconsumed stock batches of this open shipment synchronized
    update public.stock_batches
    set unit_landed_cost_tnd = v_unit
    where shipment_id = _shipment_id
      and variant_id = v_var_id
      and quantity_remaining = quantity_initial;

    update public.products
    set landed_cost = v_unit, updated_at = now()
    where id = v_prod_id;

    insert into public.variant_costs (variant_id, cost)
    values (v_var_id, v_unit)
    on conflict (variant_id) do update
      set cost = excluded.cost, updated_at = now();

    v_count := v_count + 1;
  end loop;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'erp',
      'imports.landed_cost_applied',
      'Coût de revient (Landed Cost) calculé et appliqué sur ' || v_count || ' ligne(s) (' || _allocation_method || ')',
      'import_shipment',
      _shipment_id::text,
      jsonb_build_object('count', v_count, 'method', _allocation_method, 'total_expenses_tnd', v_exp_sum)
    );
  end if;

  return v_count;
end;
$$;
revoke all on function public.apply_shipment_landed_cost(uuid, text, jsonb) from public;
grant execute on function public.apply_shipment_landed_cost(uuid, text, jsonb) to authenticated;

-- =====================================================================
-- 3. Orders channel, COD carrier remittance bordereaux & credit notes
-- =====================================================================
alter table public.orders
  add column if not exists channel text not null default 'web'
    check (channel in ('web', 'pos', 'whatsapp', 'phone', 'instagram', 'facebook', 'exchange'));

create index if not exists idx_orders_channel on public.orders (channel, created_at desc);
create index if not exists idx_orders_city_created on public.orders (city, created_at desc);

update public.orders
set channel = case
  when payment_method in ('pos_cash', 'pos_card') then 'pos'
  when reference like 'EX%' then 'exchange'
  when coalesce(instructions, '') ilike '%whatsapp%' then 'whatsapp'
  else channel
end
where channel = 'web'
  and (
    payment_method in ('pos_cash', 'pos_card')
    or reference like 'EX%'
    or coalesce(instructions, '') ilike '%whatsapp%'
  );

-- Keep future POS / exchange orders auto-tagged with the right channel
create or replace function public._trg_orders_infer_channel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.channel = 'web' then
    if new.payment_method in ('pos_cash', 'pos_card') then
      new.channel := 'pos';
    elsif new.reference like 'EX%' then
      new.channel := 'exchange';
    elsif coalesce(new.instructions, '') ilike '%whatsapp%' then
      new.channel := 'whatsapp';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public._trg_orders_infer_channel() from public, anon, authenticated;

create or replace trigger trg_orders_infer_channel
  before insert on public.orders
  for each row
  execute function public._trg_orders_infer_channel();

-- COD Carrier Remittances (Bordereaux de reversement transporteur)
create table if not exists public.cod_remittances (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  provider_id uuid not null references public.delivery_providers(id) on delete restrict,
  remittance_date date not null default current_date,
  shipment_count integer not null default 0 check (shipment_count >= 0),
  gross_cod_tnd numeric(14,3) not null default 0,
  carrier_fees_tnd numeric(14,3) not null default 0,
  expected_net_tnd numeric(14,3) not null default 0,
  received_tnd numeric(14,3) not null default 0 check (received_tnd >= 0),
  variance_tnd numeric(14,3) generated always as (received_tnd - expected_net_tnd) stored,
  bank_reference text,
  status text not null default 'reconciled' check (status in ('draft', 'reconciled', 'disputed')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  reconciled_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_cod_remittances_provider
  on public.cod_remittances (provider_id, remittance_date desc);

alter table public.delivery_shipments
  add column if not exists cod_remittance_id uuid references public.cod_remittances(id) on delete set null;

create index if not exists idx_delivery_shipments_remittance
  on public.delivery_shipments (cod_remittance_id);

alter table public.cod_remittances enable row level security;
revoke all on table public.cod_remittances from anon;
grant select on table public.cod_remittances to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cod_remittances' and policyname = 'cod_remittances_staff_select'
  ) then
    create policy "cod_remittances_staff_select" on public.cod_remittances
      for select to authenticated
      using (
        public.has_staff_permission('delivery.manage')
        or public.has_staff_permission('finances.view')
        or public.has_staff_permission('finances.manage')
      );
  end if;
end $$;

create or replace function public.reconcile_cod_remittance(
  _provider_id uuid,
  _shipment_ids uuid[],
  _received_tnd numeric,
  _bank_reference text default null,
  _remittance_date date default current_date,
  _notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider_name text;
  v_ship public.delivery_shipments%rowtype;
  v_order public.orders%rowtype;
  v_rem_id uuid;
  v_ref text;
  v_count integer := 0;
  v_gross numeric(14,3) := 0;
  v_fees numeric(14,3) := 0;
  v_expected_net numeric(14,3) := 0;
  v_net numeric(12,3);
  v_variance numeric(14,3);
  v_status text;
  v_sid uuid;
begin
  if not (public.has_staff_permission('delivery.manage') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  if _provider_id is null then
    raise exception 'provider_required';
  end if;
  if _shipment_ids is null or cardinality(_shipment_ids) = 0 then
    raise exception 'shipments_required';
  end if;
  if _received_tnd is null or _received_tnd < 0 then
    raise exception 'invalid_received_amount';
  end if;

  select name into v_provider_name from public.delivery_providers where id = _provider_id;
  if not found then
    raise exception 'provider_not_found';
  end if;

  -- Validate and lock all shipments in deterministic order
  for v_sid in
    select distinct unnest(_shipment_ids) as sid order by 1
  loop
    select * into v_ship from public.delivery_shipments where id = v_sid for update;
    if not found then
      raise exception 'shipment_not_found:%', v_sid;
    end if;
    if v_ship.provider_id is distinct from _provider_id then
      raise exception 'shipment_provider_mismatch:%', v_ship.order_reference;
    end if;
    if v_ship.status <> 'delivered' then
      raise exception 'shipment_not_delivered:%', v_ship.order_reference;
    end if;
    if v_ship.reconciliation_status <> 'unreconciled' then
      raise exception 'shipment_already_reconciled:%', v_ship.order_reference;
    end if;

    v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));
    v_gross := v_gross + v_ship.cod_amount_tnd;
    v_fees := v_fees + v_ship.carrier_fee_tnd + v_ship.carrier_commission_tnd;
    v_expected_net := v_expected_net + v_net;
    v_count := v_count + 1;
  end loop;

  v_variance := round(_received_tnd - v_expected_net, 3);
  v_status := case when abs(v_variance) > 0.05 then 'disputed' else 'reconciled' end;
  v_ref := 'REM-' || to_char(coalesce(_remittance_date, current_date), 'YYMMDD') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 6));

  insert into public.cod_remittances (
    reference, provider_id, remittance_date, shipment_count,
    gross_cod_tnd, carrier_fees_tnd, expected_net_tnd, received_tnd,
    bank_reference, status, notes, created_by, reconciled_at
  )
  values (
    v_ref, _provider_id, coalesce(_remittance_date, current_date), v_count,
    v_gross, v_fees, v_expected_net, round(_received_tnd, 3),
    nullif(btrim(coalesce(_bank_reference, '')), ''), v_status,
    nullif(btrim(coalesce(_notes, '')), ''), auth.uid(), now()
  )
  returning id into v_rem_id;

  for v_sid in
    select distinct unnest(_shipment_ids) as sid order by 1
  loop
    select * into v_ship from public.delivery_shipments where id = v_sid;
    v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));

    update public.delivery_shipments
    set cod_remittance_id = v_rem_id,
        reconciliation_status = 'reconciled',
        net_payable_tnd = v_net,
        reconciled_at = now(),
        updated_at = now()
    where id = v_sid;

    if v_ship.order_id is not null then
      select * into v_order from public.orders where id = v_ship.order_id for update;
      if found and v_order.status = 'delivered' and v_order.payment_status = 'unpaid' then
        insert into public.cash_collections(
          order_id, amount_expected, amount_collected, collected_at, collected_by_name, recorded_by, note
        )
        values (
          v_order.id,
          v_order.total,
          v_ship.cod_amount_tnd,
          now(),
          v_provider_name,
          auth.uid(),
          'Bordereau COD ' || v_ref || coalesce(' · Réf ' || nullif(btrim(coalesce(_bank_reference, '')), ''), '')
        )
        on conflict (order_id) do nothing;

        update public.orders set payment_status = 'paid' where id = v_order.id;

        insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by, note)
        values (
          'cash_collected',
          v_ship.cod_amount_tnd,
          v_order.id,
          'cash:' || v_order.id,
          auth.uid(),
          'Bordereau COD ' || v_ref || ' (' || v_provider_name || ')'
        )
        on conflict (dedupe_key) do nothing;

        insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
        values (
          v_order.id,
          v_order.status,
          v_order.status,
          'Reversement COD ' || v_ref || ' (' || v_provider_name || ') : ' || v_ship.cod_amount_tnd::text || ' TND',
          auth.uid()
        );
      end if;
    end if;
  end loop;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'delivery',
      'delivery.cod_remittance_reconciled',
      format('Bordereau COD %s (%s) : %s colis · attendu %s DT / reçu %s DT (écart %s DT)',
        v_ref, v_provider_name, v_count, v_expected_net::text, round(_received_tnd, 3)::text, v_variance::text),
      'cod_remittance',
      v_rem_id::text,
      jsonb_build_object(
        'reference', v_ref,
        'provider_id', _provider_id,
        'shipment_count', v_count,
        'expected_net_tnd', v_expected_net,
        'received_tnd', round(_received_tnd, 3),
        'variance_tnd', v_variance,
        'status', v_status
      )
    );
  end if;

  return jsonb_build_object(
    'id', v_rem_id,
    'reference', v_ref,
    'shipment_count', v_count,
    'gross_cod_tnd', v_gross,
    'carrier_fees_tnd', v_fees,
    'expected_net_tnd', v_expected_net,
    'received_tnd', round(_received_tnd, 3),
    'variance_tnd', v_variance,
    'status', v_status
  );
end;
$$;
revoke all on function public.reconcile_cod_remittance(uuid, uuid[], numeric, text, date, text) from public;
grant execute on function public.reconcile_cod_remittance(uuid, uuid[], numeric, text, date, text) to authenticated;

-- Client Credit Notes / Avoirs (Section 8)
create table if not exists public.credit_notes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  order_id uuid not null references public.orders(id) on delete restrict,
  return_id uuid references public.returns(id) on delete set null,
  gift_card_id uuid references public.gift_cards(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_phone text,
  customer_email text,
  amount_tnd numeric(12,3) not null check (amount_tnd > 0),
  remaining_tnd numeric(12,3) not null check (remaining_tnd >= 0),
  status text not null default 'active' check (status in ('active', 'used', 'expired', 'cancelled')),
  expires_at date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_credit_notes_order on public.credit_notes (order_id);
create index if not exists idx_credit_notes_return on public.credit_notes (return_id);
create index if not exists idx_credit_notes_user on public.credit_notes (user_id, created_at desc);

alter table public.credit_notes enable row level security;
revoke all on table public.credit_notes from anon;
grant select on table public.credit_notes to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'credit_notes' and policyname = 'credit_notes_owner_or_staff_select'
  ) then
    create policy "credit_notes_owner_or_staff_select" on public.credit_notes
      for select to authenticated
      using (
        user_id = (select auth.uid())
        or public.has_staff_permission('returns.manage')
        or public.has_staff_permission('orders.manage')
        or public.has_staff_permission('finances.view')
        or public.has_staff_permission('finances.manage')
      );
  end if;
end $$;

create or replace function public.admin_issue_credit_note(
  _return_id uuid,
  _amount_tnd numeric,
  _notes text default null,
  _valid_days integer default 180
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ret public.returns%rowtype;
  v_order public.orders%rowtype;
  v_code text;
  v_expires date;
  v_gc_id uuid;
  v_cn_id uuid;
  v_amount numeric(12,3);
begin
  if not (
    public.has_staff_permission('returns.manage')
    or public.has_staff_permission('orders.manage')
    or public.has_staff_permission('finances.manage')
  ) then
    raise exception 'forbidden';
  end if;

  v_amount := round(coalesce(_amount_tnd, 0), 3);
  if v_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  select * into v_ret from public.returns where id = _return_id for update;
  if not found then
    raise exception 'return_not_found';
  end if;

  if exists (
    select 1 from public.credit_notes
    where return_id = _return_id and status <> 'cancelled'
  ) then
    raise exception 'credit_note_already_issued';
  end if;

  select * into v_order from public.orders where id = v_ret.order_id;
  if not found then
    raise exception 'order_not_found';
  end if;

  if v_amount > v_order.total then
    raise exception 'amount_exceeds_order_total';
  end if;

  v_expires := current_date + greatest(7, least(coalesce(_valid_days, 180), 730));
  v_code := 'AV-' || to_char(now(), 'YYMM') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 6));

  insert into public.gift_cards (
    code, initial_balance_tnd, remaining_balance_tnd,
    recipient_name, recipient_email, expires_at, is_active, created_by
  )
  values (
    v_code, v_amount, v_amount,
    v_order.customer_name, v_order.email, v_expires, true, auth.uid()
  )
  returning id into v_gc_id;

  insert into public.credit_notes (
    code, order_id, return_id, gift_card_id, user_id,
    customer_name, customer_phone, customer_email,
    amount_tnd, remaining_tnd, status, expires_at, notes, created_by
  )
  values (
    v_code, v_order.id, v_ret.id, v_gc_id, coalesce(v_ret.user_id, v_order.user_id),
    v_order.customer_name, v_order.phone, v_order.email,
    v_amount, v_amount, 'active', v_expires,
    nullif(btrim(coalesce(_notes, '')), ''), auth.uid()
  )
  returning id into v_cn_id;

  update public.returns
  set admin_note = trim(both E'\n' from concat_ws(E'\n', nullif(admin_note, ''), 'Avoir émis : ' || v_code || ' (' || v_amount::text || ' TND, valable jusqu''au ' || to_char(v_expires, 'DD/MM/YYYY') || ')')),
      updated_at = now()
  where id = v_ret.id;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'returns',
      'credit_note.issued',
      format('Avoir client %s émis (%s TND) sur retour %s', v_code, v_amount::text, v_ret.reference),
      'credit_note',
      v_cn_id::text,
      jsonb_build_object('code', v_code, 'return_id', v_ret.id, 'order_id', v_order.id, 'amount_tnd', v_amount, 'expires_at', v_expires)
    );
  end if;

  return jsonb_build_object(
    'id', v_cn_id,
    'code', v_code,
    'gift_card_id', v_gc_id,
    'amount_tnd', v_amount,
    'expires_at', v_expires
  );
end;
$$;
revoke all on function public.admin_issue_credit_note(uuid, numeric, text, integer) from public;
grant execute on function public.admin_issue_credit_note(uuid, numeric, text, integer) to authenticated;

-- Keep credit_notes synced when its underlying gift card is redeemed in create_order
create or replace function public._trg_gift_cards_sync_credit_note()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.credit_notes
  set
    remaining_tnd = greatest(0, new.remaining_balance_tnd),
    status = case
      when not new.is_active then 'cancelled'
      when new.remaining_balance_tnd <= 0 then 'used'
      else status
    end
  where gift_card_id = new.id;
  return new;
end;
$$;
revoke all on function public._trg_gift_cards_sync_credit_note() from public, anon, authenticated;

create or replace trigger trg_gift_cards_sync_credit_note
  after update of remaining_balance_tnd, is_active on public.gift_cards
  for each row
  execute function public._trg_gift_cards_sync_credit_note();

-- =====================================================================
-- 4. Storefront Search (multi-word, accent-insensitive, variant SKU, typo-tolerant)
-- =====================================================================
create or replace function public._norm_search(_s text)
returns text
language sql
immutable
set search_path = public
as $$
  select btrim(
    regexp_replace(
      translate(
        lower(coalesce(_s, '')),
        'àáâãäåçèéêëìíîïñòóôõöùúûüýÿœæ',
        'aaaaaaceeeeiiiinooooouuuuyyoa'
      ),
      '[^a-z0-9\u0600-\u06ff]+',
      ' ',
      'g'
    )
  );
$$;
revoke all on function public._norm_search(text) from public, anon, authenticated;

create or replace function public._fuzzy_token_match(_haystack text, _tok text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select
    case
      when _tok is null or _tok = '' then true
      when position(_tok in _haystack) > 0 then true
      when length(_tok) < 4 then false
      else exists (
        select 1
        from unnest(string_to_array(_haystack, ' ')) as w
        where length(w) >= 3
          and abs(length(w) - length(_tok)) <= 2
          and (
            left(w, length(_tok) - 1) = left(_tok, length(_tok) - 1)
            or (
              select count(*)
              from generate_series(1, length(_tok) - 1) g
              where position(substr(_tok, g, 2) in w) > 0
            )::numeric / greatest(length(_tok) - 1, 1) >= 0.65
          )
      )
    end;
$$;
revoke all on function public._fuzzy_token_match(text, text) from public, anon, authenticated;

create or replace function public.search_products(
  _q text default null,
  _category_id uuid default null,
  _filters jsonb default '{}'::jsonb,
  _sort text default 'relevance',
  _limit int default 24,
  _offset int default 0,
  _min_price numeric default null,
  _max_price numeric default null,
  _brands text[] default null,
  _on_sale boolean default false,
  _in_stock boolean default false
) returns table (product_id uuid, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  with recursive category_tree as (
    select c.id
    from public.categories c
    where c.id = _category_id
    union all
    select c.id
    from public.categories c
    join category_tree t on c.parent_id = t.id
  ),
  q_tokens as (
    select array_remove(string_to_array(public._norm_search(_q), ' '), '') as toks,
           public._norm_search(_q) as q_norm
  ),
  base as (
    select
      p.id,
      p.category_id,
      p.name_fr,
      p.name_ar,
      p.sku,
      p.brand,
      p.price,
      p.promo_price,
      p.is_featured,
      p.rating_avg,
      p.rating_count,
      p.created_at,
      coalesce(p.published_at, p.created_at) as listed_at,
      coalesce(vp.min_variant_price, coalesce(p.promo_price, p.price)) as effective_price,
      coalesce(sold.total, 0)::bigint as sold,
      qt.q_norm as q_key,
      qt.toks as q_toks,
      public._norm_search(
        concat_ws(
          ' ',
          p.name_fr,
          p.name_ar,
          p.brand,
          p.sku,
          left(coalesce(p.description_fr, ''), 300),
          coalesce(vp.variant_skus, '')
        )
      ) as search_blob,
      public._norm_search(p.name_fr) as norm_name_fr,
      public._norm_search(p.name_ar) as norm_name_ar,
      public._norm_search(p.sku) as norm_sku,
      public._norm_search(p.brand) as norm_brand,
      coalesce(vp.norm_variant_skus, '') as norm_variant_skus,
      case
        when coalesce(nullif(btrim(_sort), ''), 'relevance') in
             ('relevance', 'new', 'price_asc', 'price_desc', 'popular', 'rating')
          then coalesce(nullif(btrim(_sort), ''), 'relevance')
        else 'relevance'
      end as sort_key
    from public.products p
    cross join q_tokens qt
    left join lateral (
      select
        min(coalesce(v.promo_price, v.price)) as min_variant_price,
        string_agg(v.sku, ' ') as variant_skus,
        public._norm_search(string_agg(v.sku, ' ')) as norm_variant_skus
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ) vp on true
    left join lateral (
      select sum(oi.quantity) as total
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p.id
        and o.status not in ('cancelled', 'returned')
    ) sold on true
    where p.status = 'published'
      and (p.seller_id is null or exists (
        select 1 from public.seller_profiles sp
        where sp.id = p.seller_id and sp.status = 'approved'
      ))
  ),
  matched as (
    select b.*
    from base b
    where (_category_id is null or b.category_id in (select id from category_tree))
      and (
        b.q_key = ''
        or position(b.q_key in b.search_blob) > 0
        or (
          coalesce(array_length(b.q_toks, 1), 0) > 0
          and not exists (
            select 1
            from unnest(b.q_toks) as t(tok)
            where not public._fuzzy_token_match(b.search_blob, t.tok)
          )
        )
      )
      and (_min_price is null or b.effective_price >= _min_price)
      and (_max_price is null or b.effective_price <= _max_price)
      and (_brands is null or cardinality(_brands) = 0 or b.brand = any(_brands))
      and (not coalesce(_on_sale, false) or (b.promo_price is not null and b.promo_price < b.price))
      and (not coalesce(_in_stock, false) or exists (
        select 1
        from public.product_variants pv
        join public.inventory inv on inv.variant_id = pv.id
        where pv.product_id = b.id
          and pv.is_active
          and inv.available > 0
      ))
      and not exists (
        select 1
        from jsonb_each(
          case
            when jsonb_typeof(coalesce(_filters, '{}'::jsonb)) = 'object'
              then coalesce(_filters, '{}'::jsonb)
            else '{}'::jsonb
          end
        ) f
        where jsonb_typeof(f.value) = 'array'
          and jsonb_array_length(f.value) > 0
          and not exists (
            select 1
            from public.product_attribute_values pav
            where pav.product_id = b.id
              and pav.attribute_id::text = f.key
              and pav.option_id::text in (select jsonb_array_elements_text(f.value))
            union all
            select 1
            from public.variant_attribute_values vav
            join public.product_variants pv on pv.id = vav.variant_id
            where pv.product_id = b.id
              and pv.is_active
              and vav.attribute_id::text = f.key
              and vav.option_id::text in (select jsonb_array_elements_text(f.value))
          )
      )
  ),
  ranked as (
    select
      m.*,
      count(*) over () as total,
      case
        when m.q_key = '' then 0
        when m.norm_name_fr = m.q_key
          or m.norm_name_ar = m.q_key
          or m.norm_sku = m.q_key
          or position(m.q_key in m.norm_variant_skus) > 0 then 0
        when starts_with(m.norm_name_fr, m.q_key)
          or starts_with(m.norm_name_ar, m.q_key) then 1
        when starts_with(m.norm_brand, m.q_key) then 2
        when position(m.q_key in m.search_blob) > 0 then 3
        else 4
      end as match_rank
    from matched m
  )
  select r.id as product_id, r.total
  from ranked r
  order by
    case when r.sort_key = 'relevance' then r.match_rank end asc nulls last,
    case when r.sort_key = 'new' then r.listed_at end desc nulls last,
    case when r.sort_key = 'price_asc' then r.effective_price end asc nulls last,
    case when r.sort_key = 'price_desc' then r.effective_price end desc nulls last,
    case when r.sort_key = 'popular' then r.sold end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_avg end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_count end desc nulls last,
    r.is_featured desc,
    r.listed_at desc nulls last,
    r.created_at desc,
    r.id asc
  limit least(greatest(coalesce(_limit, 24), 0), 500)
  offset greatest(coalesce(_offset, 0), 0)
$$;
revoke all on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean, boolean) from public;
grant execute on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean, boolean) to anon, authenticated;

-- =====================================================================
-- 5. Back-in-stock alerts (Section 3.4)
-- =====================================================================
create table if not exists public.back_in_stock_alerts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  phone text,
  email text,
  locale text not null default 'fr' check (locale in ('fr', 'ar')),
  status text not null default 'pending' check (status in ('pending', 'notified', 'cancelled')),
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  check (coalesce(btrim(phone), '') <> '' or coalesce(btrim(email), '') <> '')
);

create index if not exists idx_back_in_stock_product
  on public.back_in_stock_alerts (product_id, variant_id, status);
create unique index if not exists uq_back_in_stock_phone
  on public.back_in_stock_alerts (product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid), phone)
  where status = 'pending' and phone is not null;
create unique index if not exists uq_back_in_stock_email
  on public.back_in_stock_alerts (product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(email))
  where status = 'pending' and email is not null;

alter table public.back_in_stock_alerts enable row level security;
revoke all on table public.back_in_stock_alerts from anon;
grant select, update on table public.back_in_stock_alerts to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'back_in_stock_alerts' and policyname = 'back_in_stock_owner_or_staff'
  ) then
    create policy "back_in_stock_owner_or_staff" on public.back_in_stock_alerts
      for select to authenticated
      using (user_id = (select auth.uid()) or public.is_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'back_in_stock_alerts' and policyname = 'back_in_stock_staff_update'
  ) then
    create policy "back_in_stock_staff_update" on public.back_in_stock_alerts
      for update to authenticated
      using (public.is_staff())
      with check (public.is_staff());
  end if;
end $$;

create or replace function public.subscribe_back_in_stock(
  _product_id uuid,
  _variant_id uuid default null,
  _phone text default null,
  _email text default null,
  _locale text default 'fr'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := nullif(public.normalize_phone(_phone), '');
  v_email text := nullif(lower(btrim(coalesce(_email, ''))), '');
  v_locale text := case when _locale = 'ar' then 'ar' else 'fr' end;
  v_existing uuid;
  v_id uuid;
begin
  if not exists (select 1 from public.products where id = _product_id and status = 'published') then
    raise exception 'product_not_found';
  end if;
  if _variant_id is not null and not exists (
    select 1 from public.product_variants where id = _variant_id and product_id = _product_id
  ) then
    raise exception 'variant_not_found';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email';
  end if;
  if v_phone is null and v_email is null then
    raise exception 'contact_required';
  end if;

  select id into v_existing
  from public.back_in_stock_alerts
  where product_id = _product_id
    and coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(_variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and status = 'pending'
    and (
      (v_phone is not null and phone = v_phone)
      or (v_email is not null and lower(email) = v_email)
    )
  limit 1;

  if found then
    return jsonb_build_object('id', v_existing, 'already_subscribed', true);
  end if;

  insert into public.back_in_stock_alerts (
    product_id, variant_id, user_id, phone, email, locale, status
  )
  values (
    _product_id, _variant_id, auth.uid(), v_phone, v_email, v_locale, 'pending'
  )
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'already_subscribed', false);
end;
$$;
revoke all on function public.subscribe_back_in_stock(uuid, uuid, text, text, text) from public;
grant execute on function public.subscribe_back_in_stock(uuid, uuid, text, text, text) to anon, authenticated;

-- =====================================================================
-- 6. Customer Reviews: title, photos & verified submit_product_review RPC
-- =====================================================================
alter table public.reviews
  add column if not exists title text check (title is null or length(title) <= 120),
  add column if not exists photo_urls text[] not null default '{}';

create or replace function public.submit_product_review(
  _product_id uuid,
  _rating integer,
  _title text default null,
  _comment text default null,
  _author_name text default null,
  _photo_urls text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_author text;
  v_title text := nullif(left(btrim(coalesce(_title, '')), 120), '');
  v_comment text := nullif(left(btrim(coalesce(_comment, '')), 2000), '');
  v_photos text[];
  v_row public.reviews%rowtype;
begin
  if v_uid is null then
    raise exception 'auth_required';
  end if;
  if _rating is null or _rating < 1 or _rating > 5 then
    raise exception 'invalid_rating';
  end if;
  if not exists (select 1 from public.products where id = _product_id and status = 'published') then
    raise exception 'product_not_found';
  end if;

  v_author := nullif(left(btrim(coalesce(_author_name, '')), 80), '');
  if v_author is null then
    select nullif(left(btrim(coalesce(full_name, '')), 80), '') into v_author
    from public.profiles where id = v_uid;
  end if;

  select coalesce(array_agg(u), '{}')
  into v_photos
  from (
    select btrim(x) as u
    from unnest(coalesce(_photo_urls, '{}')) as x
    where btrim(x) ~ '^(https://|/)'
    limit 4
  ) s;

  insert into public.reviews (product_id, user_id, author_name, rating, title, comment, photo_urls)
  values (_product_id, v_uid, v_author, _rating, v_title, v_comment, v_photos)
  on conflict (product_id, user_id) do update
    set rating = excluded.rating,
        title = excluded.title,
        comment = excluded.comment,
        author_name = coalesce(excluded.author_name, public.reviews.author_name),
        photo_urls = excluded.photo_urls,
        updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'rating', v_row.rating,
    'title', v_row.title,
    'comment', v_row.comment,
    'author_name', v_row.author_name,
    'is_verified', v_row.is_verified,
    'status', v_row.status,
    'created_at', v_row.created_at
  );
end;
$$;
revoke all on function public.submit_product_review(uuid, integer, text, text, text, text[]) from public;
grant execute on function public.submit_product_review(uuid, integer, text, text, text, text[]) to authenticated;

-- =====================================================================
-- 7. SEO 301 Redirects registry (Section 19)
-- =====================================================================
create table if not exists public.url_redirects (
  id uuid primary key default gen_random_uuid(),
  source_path text not null unique check (left(source_path, 1) = '/'),
  target_path text not null check (left(target_path, 1) = '/' or target_path ~ '^https://'),
  status_code integer not null default 301 check (status_code in (301, 302, 307, 308)),
  is_active boolean not null default true,
  hits integer not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_url_redirects_active
  on public.url_redirects (source_path) where is_active = true;

alter table public.url_redirects enable row level security;
grant select on table public.url_redirects to anon, authenticated;
grant insert, update, delete on table public.url_redirects to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'url_redirects' and policyname = 'url_redirects_public_select'
  ) then
    create policy "url_redirects_public_select" on public.url_redirects
      for select to anon, authenticated
      using (is_active = true or public.is_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'url_redirects' and policyname = 'url_redirects_staff_write'
  ) then
    create policy "url_redirects_staff_write" on public.url_redirects
      for all to authenticated
      using (
        public.has_staff_permission('marketing.manage')
        or public.has_staff_permission('settings.manage')
        or public.is_admin()
      )
      with check (
        public.has_staff_permission('marketing.manage')
        or public.has_staff_permission('settings.manage')
        or public.is_admin()
      );
  end if;
end $$;

notify pgrst, 'reload schema';
