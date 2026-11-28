-- Pack C: WhatsApp Business Cloud API & Tunisia SMS Settings, Multi-Warehouses / Click & Collect, and Atomic POS Sale RPC.

-- 1) Locked Messaging Provider Settings (WhatsApp Cloud API + WinSMS / Tunisie SMS)
create table if not exists public.messaging_provider_settings (
  id integer primary key default 1 check (id = 1),
  whatsapp_enabled boolean not null default false,
  whatsapp_phone_number_id text,
  whatsapp_business_account_id text,
  whatsapp_access_token text,
  sms_enabled boolean not null default false,
  sms_provider text not null default 'winsms' check (sms_provider in ('winsms', 'tunisie_sms')),
  sms_sender_id text,
  sms_api_key text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.messaging_provider_settings enable row level security;

insert into public.messaging_provider_settings (id) values (1) on conflict (id) do nothing;

create or replace function public.admin_get_messaging_settings()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.messaging_provider_settings%rowtype;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  select * into v_row from public.messaging_provider_settings where id = 1;
  return jsonb_build_object(
    'whatsapp_enabled', coalesce(v_row.whatsapp_enabled, false),
    'whatsapp_phone_number_id', coalesce(v_row.whatsapp_phone_number_id, ''),
    'whatsapp_business_account_id', coalesce(v_row.whatsapp_business_account_id, ''),
    'has_whatsapp_token', (v_row.whatsapp_access_token is not null and length(btrim(v_row.whatsapp_access_token)) > 0),
    'sms_enabled', coalesce(v_row.sms_enabled, false),
    'sms_provider', coalesce(v_row.sms_provider, 'winsms'),
    'sms_sender_id', coalesce(v_row.sms_sender_id, ''),
    'has_sms_api_key', (v_row.sms_api_key is not null and length(btrim(v_row.sms_api_key)) > 0)
  );
end;
$$;

revoke all on function public.admin_get_messaging_settings() from public;
grant execute on function public.admin_get_messaging_settings() to authenticated;

create or replace function public.admin_save_messaging_settings(
  _whatsapp_enabled boolean,
  _whatsapp_phone_number_id text default null,
  _whatsapp_business_account_id text default null,
  _whatsapp_access_token text default null,
  _sms_enabled boolean default false,
  _sms_provider text default 'winsms',
  _sms_sender_id text default null,
  _sms_api_key text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  update public.messaging_provider_settings
  set whatsapp_enabled = _whatsapp_enabled,
      whatsapp_phone_number_id = nullif(btrim(coalesce(_whatsapp_phone_number_id, '')), ''),
      whatsapp_business_account_id = nullif(btrim(coalesce(_whatsapp_business_account_id, '')), ''),
      whatsapp_access_token = case
        when _whatsapp_access_token is not null and length(btrim(_whatsapp_access_token)) > 0
          then btrim(_whatsapp_access_token)
        else whatsapp_access_token
      end,
      sms_enabled = _sms_enabled,
      sms_provider = case when _sms_provider in ('winsms', 'tunisie_sms') then _sms_provider else sms_provider end,
      sms_sender_id = nullif(btrim(coalesce(_sms_sender_id, '')), ''),
      sms_api_key = case
        when _sms_api_key is not null and length(btrim(_sms_api_key)) > 0
          then btrim(_sms_api_key)
        else sms_api_key
      end,
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1;
end;
$$;

revoke all on function public.admin_save_messaging_settings(boolean, text, text, text, boolean, text, text, text) from public;
grant execute on function public.admin_save_messaging_settings(boolean, text, text, text, boolean, text, text, text) to authenticated;

-- 2) Multi-Warehouses & Click & Collect Pickup Points (extend existing bilingual warehouses table)
alter table public.warehouses
  add column if not exists phone text,
  add column if not exists allow_click_collect boolean not null default true;

insert into public.warehouses (code, name_fr, name_ar, city, address, phone, allow_click_collect, is_default)
values
  ('WH-TUNIS', 'Entrepôt Principal Tunis (Charguia)', 'المستودع الرئيسي تونس', 'Tunis', 'Zone Industrielle Charguia II, Tunis', '+216 71 000 001', true, true),
  ('SH-SOUSSE', 'Showroom & Retrait Sousse', 'نقطة سحب سوسة', 'Sousse', 'Avenue Habib Bourguiba, Sousse', '+216 73 000 002', true, false)
on conflict (code) do nothing;

create table if not exists public.warehouse_transfers (
  id uuid primary key default gen_random_uuid(),
  from_warehouse_id uuid references public.warehouses(id) on delete set null,
  to_warehouse_id uuid references public.warehouses(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  sku text not null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  status text not null default 'completed' check (status in ('pending', 'completed')),
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wh_transfers_at on public.warehouse_transfers(created_at desc);

alter table public.warehouses enable row level security;
alter table public.warehouse_transfers enable row level security;

grant select, insert, update, delete on table public.warehouses to authenticated;
grant select on table public.warehouses to anon;
grant select, insert, update, delete on table public.warehouse_transfers to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouses' and policyname='warehouses_public_pickup') then
    create policy "warehouses_public_pickup" on public.warehouses for select to anon, authenticated using (is_active = true and allow_click_collect = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouses' and policyname='warehouses_staff_all') then
    create policy "warehouses_staff_all" on public.warehouses for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouse_transfers' and policyname='wh_transfers_staff_all') then
    create policy "wh_transfers_staff_all" on public.warehouse_transfers for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
end $$;

-- 3) Atomic POS Sale RPC — creates instant delivered+paid order, deducts stock, and posts finance ledger entries
create or replace function public.create_pos_sale(
  _customer_name text default 'Client Comptoir',
  _phone text default '00000000',
  _city text default 'Tunis',
  _payment_method text default 'pos_cash',
  _items jsonb default '[]'::jsonb,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_ref text;
  v_item jsonb;
  v_vid uuid;
  v_qty integer;
  v_var record;
  v_avail integer;
  v_unit_cost numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_total_cogs numeric(12,3) := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'invalid_items';
  end if;

  v_ref := 'POS-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random()*9000 + 1000))::int::text, 4, '0');

  insert into public.orders (
    reference, customer_name, phone, city, address, instructions,
    status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total,
    stock_state, confirmed_at, shipped_at, delivered_at
  )
  values (
    v_ref,
    coalesce(nullif(btrim(_customer_name), ''), 'Client Comptoir'),
    coalesce(nullif(btrim(_phone), ''), '00000000'),
    coalesce(nullif(btrim(_city), ''), 'Tunis'),
    'Vente Point de Vente (POS)',
    nullif(btrim(coalesce(_note, '')), ''),
    'delivered',
    'paid',
    coalesce(nullif(btrim(_payment_method), ''), 'pos_cash'),
    0, 0, 0, 0,
    'shipped',
    now(), now(), now()
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_vid := (v_item->>'variant_id')::uuid;
    v_qty := greatest(1, (v_item->>'quantity')::integer);

    select pv.id, pv.product_id, pv.sku, pv.price, pv.promo_price, p.name_fr
    into v_var
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = v_vid;

    if not found then
      raise exception 'variant_unavailable';
    end if;

    select available into v_avail from public.inventory where variant_id = v_vid for update;
    if coalesce(v_avail, 0) < v_qty then
      raise exception 'insufficient_stock';
    end if;

    select coalesce(vc.cost, 0) into v_unit_cost
    from public.variant_costs vc where vc.variant_id = v_vid;
    v_unit_cost := coalesce(v_unit_cost, 0);

    update public.inventory
    set available = available - v_qty, updated_at = now()
    where variant_id = v_vid;

    insert into public.inventory_movements (variant_id, sku, movement_type, quantity, from_bucket, reason, created_by)
    values (v_vid, v_var.sku, 'shipment', v_qty, 'available', 'Vente POS ' || v_ref, auth.uid());

    insert into public.order_items (
      order_id, product_id, variant_id, product_name, sku, quantity,
      unit_price, unit_cost, line_total
    )
    values (
      v_order_id, v_var.product_id, v_vid, v_var.name_fr, v_var.sku, v_qty,
      coalesce(v_var.promo_price, v_var.price),
      v_unit_cost,
      round((coalesce(v_var.promo_price, v_var.price) * v_qty)::numeric, 3)
    );

    v_subtotal := v_subtotal + round((coalesce(v_var.promo_price, v_var.price) * v_qty)::numeric, 3);
    v_total_cogs := v_total_cogs + round((v_unit_cost * v_qty)::numeric, 3);
  end loop;

  update public.orders
  set subtotal = v_subtotal, total = v_subtotal, updated_at = now()
  where id = v_order_id;

  insert into public.finance_entries (order_id, entry_type, amount, note)
  values
    (v_order_id, 'revenue', v_subtotal, 'Vente POS ' || v_ref),
    (v_order_id, 'cash_collected', v_subtotal, 'Encaissement POS ' || v_ref);

  if v_total_cogs > 0 then
    insert into public.finance_entries (order_id, entry_type, amount, note)
    values (v_order_id, 'cogs', v_total_cogs, 'COGS POS ' || v_ref);
  end if;

  return jsonb_build_object('order_id', v_order_id, 'reference', v_ref, 'total', v_subtotal);
end;
$$;

revoke all on function public.create_pos_sale(text, text, text, text, jsonb, text) from public;
grant execute on function public.create_pos_sale(text, text, text, text, jsonb, text) to authenticated;
