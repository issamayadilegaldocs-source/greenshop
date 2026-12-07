-- 0179: Product trade profile — IMPORT / LOCAL / EXPORT article regime for cost calculation.
--
-- Each product can carry its trade regime (imported, bought locally, or sold for export), its customs
-- nomenclature code (code SH / NGP), country of origin / destination, customs duty and consumption
-- tax rates, an optional product VAT rate (null = store rate from tax_settings) and the assumptions
-- of the landed-cost simulator (supplier price, currency, freight, fees, target margin…).
--
-- Like product_private / variant_costs, these rows are admin-only (never on public catalog rows):
-- read by staff who manage products or imports, written only through save_product_trade_profile.
-- The rates feed the customs estimate of an import shipment (Admin → Imports) and the product form's
-- cost simulator; they never change an order's price or tax on their own.

create table if not exists public.product_trade_profiles (
  product_id uuid primary key references public.products(id) on delete cascade,
  trade_type text not null default 'LOCAL' check (trade_type in ('IMPORT', 'LOCAL', 'EXPORT')),
  hs_code text check (hs_code is null or hs_code ~ '^[0-9]{4,12}$'),
  origin_country text check (origin_country is null or char_length(origin_country) <= 80),
  destination_country text check (destination_country is null or char_length(destination_country) <= 80),
  customs_duty_pct numeric(6,2) not null default 0 check (customs_duty_pct >= 0 and customs_duty_pct <= 300),
  consumption_tax_pct numeric(6,2) not null default 0 check (consumption_tax_pct >= 0 and consumption_tax_pct <= 300),
  vat_rate_pct numeric(5,2) check (vat_rate_pct is null or (vat_rate_pct >= 0 and vat_rate_pct <= 50)),
  cost_assumptions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(cost_assumptions) = 'object' and pg_column_size(cost_assumptions) <= 4096),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_trade_profiles_type on public.product_trade_profiles(trade_type);

alter table public.product_trade_profiles enable row level security;
revoke all on table public.product_trade_profiles from anon;
grant select on table public.product_trade_profiles to authenticated;
grant all on table public.product_trade_profiles to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_trade_profiles'
      and policyname = 'product_trade_profiles_staff_read'
  ) then
    create policy product_trade_profiles_staff_read on public.product_trade_profiles
      for select to authenticated
      using (
        public.is_admin()
        or public.has_permission('products.manage')
        or public.has_permission('imports.manage')
      );
  end if;
end $$;

-- Writes go through this function only (validated, audited).
create or replace function public.save_product_trade_profile(_product_id uuid, _profile jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_hs text;
  v_vat numeric;
  v_duty numeric;
  v_dc numeric;
  v_assumptions jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not (public.is_admin() or public.has_permission('products.manage')) then
    raise exception 'forbidden';
  end if;
  if _product_id is null or not exists (select 1 from public.products where id = _product_id) then
    raise exception 'product_not_found';
  end if;
  if _profile is null or jsonb_typeof(_profile) <> 'object' then
    raise exception 'invalid_payload: profile';
  end if;

  v_type := upper(coalesce(nullif(trim(_profile->>'trade_type'), ''), 'LOCAL'));
  if v_type not in ('IMPORT', 'LOCAL', 'EXPORT') then
    raise exception 'invalid_trade_type';
  end if;

  -- Customs code: keep digits only (users type "8516.71.00" or "8516 71 00").
  v_hs := nullif(regexp_replace(coalesce(_profile->>'hs_code', ''), '[^0-9]', '', 'g'), '');
  if v_hs is not null and v_hs !~ '^[0-9]{4,12}$' then
    raise exception 'invalid_hs_code';
  end if;

  v_duty := coalesce(nullif(_profile->>'customs_duty_pct', '')::numeric, 0);
  v_dc := coalesce(nullif(_profile->>'consumption_tax_pct', '')::numeric, 0);
  v_vat := nullif(_profile->>'vat_rate_pct', '')::numeric;
  if v_duty < 0 or v_duty > 300 or v_dc < 0 or v_dc > 300 then
    raise exception 'invalid_rate';
  end if;
  if v_vat is not null and (v_vat < 0 or v_vat > 50) then
    raise exception 'invalid_vat_rate';
  end if;

  v_assumptions := coalesce(_profile->'cost_assumptions', '{}'::jsonb);
  if jsonb_typeof(v_assumptions) <> 'object' or pg_column_size(v_assumptions) > 4096 then
    raise exception 'invalid_payload: cost_assumptions';
  end if;

  insert into public.product_trade_profiles as t (
    product_id, trade_type, hs_code, origin_country, destination_country,
    customs_duty_pct, consumption_tax_pct, vat_rate_pct, cost_assumptions, updated_by, updated_at
  ) values (
    _product_id, v_type, v_hs,
    nullif(left(trim(coalesce(_profile->>'origin_country', '')), 80), ''),
    nullif(left(trim(coalesce(_profile->>'destination_country', '')), 80), ''),
    round(v_duty, 2), round(v_dc, 2), case when v_vat is null then null else round(v_vat, 2) end,
    v_assumptions, auth.uid(), now()
  )
  on conflict (product_id) do update set
    trade_type = excluded.trade_type,
    hs_code = excluded.hs_code,
    origin_country = excluded.origin_country,
    destination_country = excluded.destination_country,
    customs_duty_pct = excluded.customs_duty_pct,
    consumption_tax_pct = excluded.consumption_tax_pct,
    vat_rate_pct = excluded.vat_rate_pct,
    cost_assumptions = excluded.cost_assumptions,
    updated_by = excluded.updated_by,
    updated_at = now();

  perform public.log_audit_event(
    'products',
    'products.trade_profile_saved',
    'Régime ' || v_type || ' / douane enregistrés pour le produit',
    'product',
    _product_id::text,
    jsonb_build_object(
      'trade_type', v_type, 'hs_code', v_hs,
      'customs_duty_pct', v_duty, 'consumption_tax_pct', v_dc, 'vat_rate_pct', v_vat
    )
  );
end;
$$;

revoke all on function public.save_product_trade_profile(uuid, jsonb) from public, anon;
grant execute on function public.save_product_trade_profile(uuid, jsonb) to authenticated;
