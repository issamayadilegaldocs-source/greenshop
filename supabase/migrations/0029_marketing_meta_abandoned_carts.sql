-- Lot 4: Marketing Center, Official Meta Business Integration (Pixel, CAPI, Catalog),
-- Marketing Campaigns, and Abandoned Cart Recovery.

-- =====================================================================
-- 1. Meta Business Configuration (Secrets locked server-side)
-- =====================================================================
create table if not exists public.meta_integration_settings (
  id boolean primary key default true check (id),
  pixel_id text,
  ad_account_id text,
  catalog_id text,
  capi_access_token text,
  test_event_code text,
  pixel_enabled boolean not null default false,
  capi_enabled boolean not null default false,
  connection_status text not null default 'not_configured' check (connection_status in ('not_configured', 'connected', 'error')),
  last_error text,
  last_sync_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.meta_integration_settings (id) values (true) on conflict (id) do nothing;

alter table public.meta_integration_settings enable row level security;
revoke all on table public.meta_integration_settings from anon, authenticated;

-- Public safe Pixel ID check (NO secrets returned)
create or replace function public.get_meta_pixel_public_config()
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'pixel_id', case when pixel_enabled then nullif(btrim(coalesce(pixel_id, '')), '') else null end,
        'pixel_enabled', pixel_enabled,
        'capi_enabled', capi_enabled
      )
      from public.meta_integration_settings
      where id = true
    ),
    jsonb_build_object('pixel_id', null, 'pixel_enabled', false, 'capi_enabled', false)
  );
$$;

revoke all on function public.get_meta_pixel_public_config() from public;
grant execute on function public.get_meta_pixel_public_config() to anon, authenticated;

-- Admin masked status
create or replace function public.admin_get_meta_settings_status()
returns table (
  pixel_id text,
  ad_account_id text,
  catalog_id text,
  has_access_token boolean,
  access_token_hint text,
  test_event_code text,
  pixel_enabled boolean,
  capi_enabled boolean,
  connection_status text,
  last_error text,
  last_sync_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  return query
  select
    s.pixel_id,
    s.ad_account_id,
    s.catalog_id,
    nullif(btrim(coalesce(s.capi_access_token, '')), '') is not null,
    public.mask_secret_hint(s.capi_access_token),
    s.test_event_code,
    s.pixel_enabled,
    s.capi_enabled,
    s.connection_status,
    s.last_error,
    s.last_sync_at
  from public.meta_integration_settings s
  where s.id = true;
end;
$$;

revoke all on function public.admin_get_meta_settings_status() from public;
grant execute on function public.admin_get_meta_settings_status() to authenticated;

create or replace function public.admin_save_meta_settings(
  _pixel_id text default null,
  _ad_account_id text default null,
  _catalog_id text default null,
  _capi_access_token text default null,
  _clear_token boolean default false,
  _test_event_code text default null,
  _pixel_enabled boolean default null,
  _capi_enabled boolean default null,
  _connection_status text default null,
  _last_error text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  insert into public.meta_integration_settings (id) values (true) on conflict (id) do nothing;

  update public.meta_integration_settings
  set
    pixel_id = case when _pixel_id is not null then nullif(btrim(_pixel_id), '') else pixel_id end,
    ad_account_id = case when _ad_account_id is not null then nullif(btrim(_ad_account_id), '') else ad_account_id end,
    catalog_id = case when _catalog_id is not null then nullif(btrim(_catalog_id), '') else catalog_id end,
    capi_access_token = case
      when coalesce(_clear_token, false) then null
      when nullif(btrim(coalesce(_capi_access_token, '')), '') is not null then btrim(_capi_access_token)
      else capi_access_token
    end,
    test_event_code = case when _test_event_code is not null then nullif(btrim(_test_event_code), '') else test_event_code end,
    pixel_enabled = coalesce(_pixel_enabled, pixel_enabled),
    capi_enabled = coalesce(_capi_enabled, capi_enabled),
    connection_status = coalesce(_connection_status, connection_status),
    last_error = case when _connection_status = 'connected' then null else coalesce(_last_error, last_error) end,
    last_sync_at = case when _connection_status = 'connected' then now() else last_sync_at end,
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;

  perform public.log_audit_event(
    'marketing',
    'meta.settings_updated',
    'Paramètres Meta Business (Pixel/CAPI/Catalogue) mis à jour',
    'meta_integration',
    'singleton',
    jsonb_build_object('pixel_enabled', _pixel_enabled, 'capi_enabled', _capi_enabled)
  );
end;
$$;

revoke all on function public.admin_save_meta_settings(text, text, text, text, boolean, text, boolean, boolean, text, text) from public;
grant execute on function public.admin_save_meta_settings(text, text, text, text, boolean, text, boolean, boolean, text, text) to authenticated;

create or replace function public.staff_get_meta_runtime_secrets()
returns table (
  pixel_id text,
  ad_account_id text,
  catalog_id text,
  capi_access_token text,
  test_event_code text,
  capi_enabled boolean
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_staff()) then
    raise exception 'forbidden';
  end if;
  return query
  select s.pixel_id, s.ad_account_id, s.catalog_id, s.capi_access_token, s.test_event_code, s.capi_enabled
  from public.meta_integration_settings s
  where s.id = true;
end;
$$;

revoke all on function public.staff_get_meta_runtime_secrets() from public;
grant execute on function public.staff_get_meta_runtime_secrets() to authenticated;

-- =====================================================================
-- 2. Meta Events Log (Pixel / CAPI Deduplication & Diagnostics)
-- =====================================================================
create table if not exists public.meta_events_log (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  event_name text not null check (event_name in ('PageView', 'ViewContent', 'Search', 'AddToCart', 'InitiateCheckout', 'Purchase')),
  source text not null default 'server_capi' check (source in ('browser', 'server_capi')),
  value_tnd numeric(12,3),
  currency text not null default 'TND',
  status text not null default 'skipped_unconfigured' check (status in ('sent', 'skipped_unconfigured', 'failed')),
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_meta_events_created on public.meta_events_log(created_at desc);

-- =====================================================================
-- 3. Marketing Campaigns
-- =====================================================================
create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  campaign_type text not null default 'promo' check (campaign_type in ('launch', 'promo', 'seasonal', 'flash_sale', 'retargeting', 'reactivation', 'cross_sell')),
  channel text not null default 'meta_ads' check (channel in ('meta_ads', 'facebook', 'instagram', 'whatsapp', 'email', 'sms')),
  target_segment text default 'all',
  budget_tnd numeric(12,3) not null default 0,
  spend_tnd numeric(12,3) not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  conversions integer not null default 0,
  revenue_tnd numeric(12,3) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'active', 'paused', 'completed')),
  starts_at date,
  ends_at date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_marketing_campaigns_status on public.marketing_campaigns(status, created_at desc);

-- =====================================================================
-- 4. Abandoned Carts & Public Safe Capture RPC
-- =====================================================================
create table if not exists public.abandoned_carts (
  id uuid primary key default gen_random_uuid(),
  session_key text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text,
  customer_phone text,
  customer_email text,
  items jsonb not null default '[]'::jsonb,
  subtotal_tnd numeric(12,3) not null default 0,
  status text not null default 'abandoned' check (status in ('abandoned', 'reminded', 'recovered', 'expired')),
  reminder_count integer not null default 0,
  last_reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_abandoned_carts_status on public.abandoned_carts(status, updated_at desc);

create or replace function public.upsert_abandoned_cart(
  _session_key text,
  _customer_name text,
  _customer_phone text,
  _customer_email text,
  _items jsonb,
  _subtotal_tnd numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if nullif(btrim(coalesce(_session_key, '')), '') is null then
    return;
  end if;
  insert into public.abandoned_carts (
    session_key, user_id, customer_name, customer_phone, customer_email, items, subtotal_tnd, status, updated_at
  )
  values (
    btrim(_session_key), auth.uid(), nullif(btrim(coalesce(_customer_name, '')), ''),
    nullif(btrim(coalesce(_customer_phone, '')), ''), nullif(btrim(coalesce(_customer_email, '')), ''),
    coalesce(_items, '[]'::jsonb), greatest(0, round(coalesce(_subtotal_tnd, 0), 3)), 'abandoned', now()
  )
  on conflict (session_key) do update
    set customer_name = coalesce(excluded.customer_name, public.abandoned_carts.customer_name),
        customer_phone = coalesce(excluded.customer_phone, public.abandoned_carts.customer_phone),
        customer_email = coalesce(excluded.customer_email, public.abandoned_carts.customer_email),
        items = excluded.items,
        subtotal_tnd = excluded.subtotal_tnd,
        updated_at = now();
end;
$$;

revoke all on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric) from public;
grant execute on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric) to anon, authenticated;

-- =====================================================================
-- 5. RLS + Explicit Table GRANTs
-- =====================================================================
alter table public.meta_events_log enable row level security;
alter table public.marketing_campaigns enable row level security;
alter table public.abandoned_carts enable row level security;

grant select, insert, update, delete on table public.meta_events_log to authenticated;
grant select, insert, update, delete on table public.marketing_campaigns to authenticated;
grant select, insert, update, delete on table public.abandoned_carts to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='meta_events_log' and policyname='meta_events_staff_all') then
    create policy "meta_events_staff_all" on public.meta_events_log for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='marketing_campaigns' and policyname='marketing_campaigns_staff_all') then
    create policy "marketing_campaigns_staff_all" on public.marketing_campaigns for all to authenticated using (public.is_staff()) with check (public.has_permission('marketing.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='abandoned_carts' and policyname='abandoned_carts_staff_all') then
    create policy "abandoned_carts_staff_all" on public.abandoned_carts for all to authenticated using (public.is_staff()) with check (public.has_permission('marketing.manage') or public.is_staff());
  end if;
end $$;
