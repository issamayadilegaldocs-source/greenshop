-- Google Analytics 4 (GA4), Google Tag Manager (GTM), Google Search Console settings
-- + First-class Exchange support on returns (resolution_type, exchange_note, exchange_order_id)
-- and SECURITY DEFINER RPCs for client exchange requests and 1-click admin exchange orders.

create table if not exists public.google_integration_settings (
  id boolean primary key default true check (id),
  ga4_measurement_id text,
  gtm_container_id text,
  google_site_verification text,
  google_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.google_integration_settings enable row level security;

insert into public.google_integration_settings (id)
values (true)
on conflict (id) do nothing;

create policy google_integration_settings_manage_all on public.google_integration_settings
  for all to authenticated
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

create or replace function public.get_google_tracking_public_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'ga4_measurement_id', case when google_enabled then nullif(btrim(coalesce(ga4_measurement_id, '')), '') else null end,
        'gtm_container_id', case when google_enabled then nullif(btrim(coalesce(gtm_container_id, '')), '') else null end,
        'google_site_verification', nullif(btrim(coalesce(google_site_verification, '')), ''),
        'google_enabled', google_enabled
      )
      from public.google_integration_settings
      where id = true
    ),
    jsonb_build_object(
      'ga4_measurement_id', null,
      'gtm_container_id', null,
      'google_site_verification', null,
      'google_enabled', false
    )
  );
$$;

grant execute on function public.get_google_tracking_public_config() to anon, authenticated;

create or replace function public.admin_get_google_settings()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  insert into public.google_integration_settings (id) values (true) on conflict (id) do nothing;

  return (
    select jsonb_build_object(
      'ga4_measurement_id', coalesce(ga4_measurement_id, ''),
      'gtm_container_id', coalesce(gtm_container_id, ''),
      'google_site_verification', coalesce(google_site_verification, ''),
      'google_enabled', google_enabled,
      'updated_at', updated_at
    )
    from public.google_integration_settings
    where id = true
  );
end;
$$;

revoke all on function public.admin_get_google_settings() from public, anon;
grant execute on function public.admin_get_google_settings() to authenticated;

create or replace function public.admin_save_google_settings(
  _ga4_measurement_id text default null,
  _gtm_container_id text default null,
  _google_site_verification text default null,
  _google_enabled boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ga4 text := nullif(btrim(coalesce(_ga4_measurement_id, '')), '');
  v_gtm text := nullif(btrim(coalesce(_gtm_container_id, '')), '');
  v_gsc text := nullif(btrim(coalesce(_google_site_verification, '')), '');
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if v_ga4 is not null and v_ga4 !~ '^G-[A-Za-z0-9]{4,20}$' then
    raise exception 'invalid_ga4_measurement_id';
  end if;
  if v_gtm is not null and v_gtm !~ '^GTM-[A-Za-z0-9]{4,20}$' then
    raise exception 'invalid_gtm_container_id';
  end if;
  if v_gsc is not null and (length(v_gsc) > 128 or v_gsc !~ '^[A-Za-z0-9_.-]+$') then
    raise exception 'invalid_google_site_verification';
  end if;

  insert into public.google_integration_settings (id) values (true) on conflict (id) do nothing;

  update public.google_integration_settings
  set
    ga4_measurement_id = case when _ga4_measurement_id is not null then upper(v_ga4) else ga4_measurement_id end,
    gtm_container_id = case when _gtm_container_id is not null then upper(v_gtm) else gtm_container_id end,
    google_site_verification = case when _google_site_verification is not null then v_gsc else google_site_verification end,
    google_enabled = coalesce(_google_enabled, google_enabled),
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;
end;
$$;

revoke all on function public.admin_save_google_settings(text, text, text, boolean) from public, anon;
grant execute on function public.admin_save_google_settings(text, text, text, boolean) to authenticated;

-- 2. First-class Exchange support on returns
alter table public.returns
  add column if not exists resolution_type text not null default 'refund'
    check (resolution_type in ('refund', 'exchange'));

alter table public.returns
  add column if not exists exchange_note text;

alter table public.returns
  add column if not exists exchange_order_id uuid references public.orders(id) on delete set null;

create index if not exists idx_returns_exchange_order
  on public.returns (exchange_order_id)
  where exchange_order_id is not null;

-- Client/Staff return or exchange request RPC (preserves backward compatibility of request_return)
create or replace function public.request_return_with_resolution(
  _order_id uuid,
  _items jsonb,
  _reason text,
  _description text default null,
  _resolution_type text default 'refund',
  _exchange_note text default null,
  _photos text[] default array[]::text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
  v_return_id uuid;
  v_type text := case when lower(btrim(coalesce(_resolution_type, 'refund'))) = 'exchange' then 'exchange' else 'refund' end;
  v_note text := nullif(btrim(coalesce(_exchange_note, '')), '');
begin
  if length(coalesce(v_note, '')) > 500 then
    raise exception 'invalid_exchange_note';
  end if;

  v_res := public.request_return(_order_id, _items, _reason, _description, _photos);
  v_return_id := (v_res ->> 'return_id')::uuid;

  update public.returns
  set
    resolution_type = v_type,
    exchange_note = v_note,
    updated_at = now()
  where id = v_return_id;

  return v_res || jsonb_build_object('resolution_type', v_type);
end;
$$;

revoke all on function public.request_return_with_resolution(uuid, jsonb, text, text, text, text, text[]) from public, anon;
grant execute on function public.request_return_with_resolution(uuid, jsonb, text, text, text, text, text[]) to authenticated;

-- Staff/Admin 1-click exchange replacement order creation (reserves replacement stock atomically)
create or replace function public.admin_create_exchange_order(
  _return_id uuid,
  _replacement_variant_id uuid,
  _quantity integer default 1,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ret public.returns;
  v_orig public.orders;
  v_var record;
  v_inv public.inventory;
  v_qty integer := coalesce(_quantity, 1);
  v_new_order_id uuid;
  v_new_ref text;
  v_note text;
  v_img text;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if v_qty <= 0 or v_qty > 20 then
    raise exception 'invalid_quantity';
  end if;

  select * into v_ret from public.returns where id = _return_id for update;
  if not found then
    raise exception 'return_not_found';
  end if;
  if v_ret.status = 'rejected' then
    raise exception 'return_rejected';
  end if;
  if v_ret.exchange_order_id is not null then
    raise exception 'exchange_order_already_exists';
  end if;

  select * into v_orig from public.orders where id = v_ret.order_id;
  if not found then
    raise exception 'order_not_found';
  end if;

  select
    pv.id as variant_id,
    pv.product_id,
    pv.sku,
    coalesce(pv.price, p.price) as unit_price,
    p.name_fr as product_name,
    coalesce(
      (select string_agg(av.value_fr, ' / ' order by a.display_order)
       from public.variant_attribute_values vav
       join public.attribute_values av on av.id = vav.attribute_value_id
       join public.attributes a on a.id = av.attribute_id
       where vav.variant_id = pv.id),
      null
    ) as variant_label
  into v_var
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  where pv.id = _replacement_variant_id
    and pv.is_active = true;

  if not found then
    raise exception 'variant_not_found';
  end if;

  select * into v_inv
  from public.inventory
  where variant_id = _replacement_variant_id
  for update;

  if not found or v_inv.available < v_qty then
    raise exception 'insufficient_stock';
  end if;

  select url into v_img
  from public.product_images
  where product_id = v_var.product_id
  order by position asc
  limit 1;

  v_new_ref := 'EX' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');
  v_note := left(
    'Échange ' || v_ret.reference || ' (cmd ' || v_orig.reference || ')' ||
    case when nullif(btrim(coalesce(_note, '')), '') is not null then ' — ' || btrim(_note) else '' end,
    500
  );

  insert into public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, payment_status, subtotal, discount_total, delivery_fee, total,
    stock_state
  ) values (
    v_new_ref,
    v_orig.user_id,
    v_orig.customer_name,
    v_orig.phone,
    v_orig.email,
    v_orig.city,
    v_orig.address,
    v_note,
    'confirmed',
    'cod',
    'paid',
    0,
    0,
    0,
    0,
    'reserved'
  ) returning id into v_new_order_id;

  insert into public.order_items (
    order_id, product_id, variant_id, sku, product_name, variant_label,
    quantity, unit_price, unit_cost, line_total, image_url
  ) values (
    v_new_order_id,
    v_var.product_id,
    v_var.variant_id,
    v_var.sku,
    v_var.product_name,
    v_var.variant_label,
    v_qty,
    0,
    coalesce((select cost from public.variant_costs where variant_id = v_var.variant_id), 0),
    0,
    v_img
  );

  update public.inventory
  set available = available - v_qty,
      reserved = reserved + v_qty,
      updated_at = now()
  where variant_id = v_var.variant_id;

  insert into public.inventory_movements (
    variant_id, sku, movement_type, quantity, from_bucket, to_bucket,
    order_id, return_id, reason, created_by
  ) values (
    v_var.variant_id,
    v_var.sku,
    'reservation',
    v_qty,
    'available',
    'reserved',
    v_new_order_id,
    v_ret.id,
    'Échange ' || v_ret.reference || ' → ' || v_new_ref,
    auth.uid()
  );

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (v_new_order_id, null, 'confirmed', v_note, auth.uid());

  update public.returns
  set
    resolution_type = 'exchange',
    exchange_order_id = v_new_order_id,
    updated_at = now()
  where id = v_ret.id;

  insert into public.return_status_history (return_id, from_status, to_status, note, changed_by)
  values (v_ret.id, v_ret.status, v_ret.status, 'Commande d''échange créée : ' || v_new_ref, auth.uid());

  if v_orig.user_id is not null then
    insert into public.notifications (user_id, title, body, link)
    values (
      v_orig.user_id,
      'Échange confirmé · ' || v_new_ref,
      'Votre commande d''échange ' || v_new_ref || ' pour le retour ' || v_ret.reference || ' est confirmée.',
      '/my-orders'
    );
  end if;

  return jsonb_build_object(
    'order_id', v_new_order_id,
    'reference', v_new_ref,
    'return_id', v_ret.id
  );
end;
$$;

revoke all on function public.admin_create_exchange_order(uuid, uuid, integer, text) from public, anon;
grant execute on function public.admin_create_exchange_order(uuid, uuid, integer, text) to authenticated;
