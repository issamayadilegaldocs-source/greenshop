-- Pack A: Online Payment Gateways (Tunisia: Konnect, Flouci, Paymee, ClicToPay),
-- Gift Cards, Flash Sales, Product Bundles, Loyalty & Referral Program.

-- 1) Locked payment gateway settings (server-only via SECURITY DEFINER RPCs)
create table if not exists public.payment_gateway_settings (
  provider_code text primary key check (provider_code in ('konnect', 'flouci', 'paymee', 'clictopay')),
  display_name text not null,
  is_enabled boolean not null default false,
  mode text not null default 'sandbox' check (mode in ('sandbox', 'live')),
  api_key text,
  merchant_or_wallet_id text,
  webhook_secret text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.payment_gateway_settings enable row level security;

insert into public.payment_gateway_settings (provider_code, display_name, is_enabled, mode)
values
  ('konnect', 'Konnect (Carte CIB / e-Dinar / Visa)', false, 'sandbox'),
  ('flouci', 'Flouci (Paiement mobile Tunisie)', false, 'sandbox'),
  ('paymee', 'Paymee (Carte bancaire Tunisie)', false, 'sandbox'),
  ('clictopay', 'ClicToPay (SMT Tunisie)', false, 'sandbox')
on conflict (provider_code) do nothing;

create or replace function public.get_public_payment_methods()
returns table(provider_code text, display_name text, mode text)
language sql
security definer
set search_path = public
as $$
  select provider_code, display_name, mode
  from public.payment_gateway_settings
  where is_enabled = true
  order by provider_code;
$$;

revoke all on function public.get_public_payment_methods() from public;
grant execute on function public.get_public_payment_methods() to anon, authenticated;

create or replace function public.admin_get_payment_gateways_status()
returns table(
  provider_code text,
  display_name text,
  is_enabled boolean,
  mode text,
  merchant_or_wallet_id text,
  has_api_key boolean,
  api_key_hint text,
  has_webhook_secret boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  return query
  select
    p.provider_code,
    p.display_name,
    p.is_enabled,
    p.mode,
    coalesce(p.merchant_or_wallet_id, ''),
    (p.api_key is not null and length(btrim(p.api_key)) > 0),
    case
      when p.api_key is not null and length(btrim(p.api_key)) >= 6
        then left(btrim(p.api_key), 3) || '…' || right(btrim(p.api_key), 3)
      else ''
    end,
    (p.webhook_secret is not null and length(btrim(p.webhook_secret)) > 0),
    p.updated_at
  from public.payment_gateway_settings p
  order by p.provider_code;
end;
$$;

revoke all on function public.admin_get_payment_gateways_status() from public;
grant execute on function public.admin_get_payment_gateways_status() to authenticated;

create or replace function public.admin_save_payment_gateway(
  _provider_code text,
  _is_enabled boolean,
  _mode text,
  _merchant_or_wallet_id text default null,
  _api_key text default null,
  _clear_api_key boolean default false,
  _webhook_secret text default null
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
  update public.payment_gateway_settings
  set is_enabled = _is_enabled,
      mode = case when _mode in ('sandbox', 'live') then _mode else mode end,
      merchant_or_wallet_id = coalesce(nullif(btrim(coalesce(_merchant_or_wallet_id, '')), ''), merchant_or_wallet_id),
      api_key = case
        when _clear_api_key then null
        when _api_key is not null and length(btrim(_api_key)) > 0 then btrim(_api_key)
        else api_key
      end,
      webhook_secret = case
        when _webhook_secret is not null and length(btrim(_webhook_secret)) > 0 then btrim(_webhook_secret)
        else webhook_secret
      end,
      updated_by = auth.uid(),
      updated_at = now()
  where provider_code = _provider_code;

  perform public.log_audit_event(
    'settings',
    'payments.gateway_updated',
    'Passerelle paiement ' || _provider_code || ' mise à jour',
    'payment_gateway',
    _provider_code,
    jsonb_build_object('is_enabled', _is_enabled, 'mode', _mode)
  );
end;
$$;

revoke all on function public.admin_save_payment_gateway(text, boolean, text, text, text, boolean, text) from public;
grant execute on function public.admin_save_payment_gateway(text, boolean, text, text, text, boolean, text) to authenticated;

-- 2) Gift Cards
create table if not exists public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  initial_balance_tnd numeric(12,3) not null check (initial_balance_tnd > 0),
  remaining_balance_tnd numeric(12,3) not null check (remaining_balance_tnd >= 0),
  recipient_name text,
  recipient_email text,
  expires_at date,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 3) Flash Sales
create table if not exists public.flash_sales (
  id uuid primary key default gen_random_uuid(),
  title_fr text not null,
  title_ar text not null,
  subtitle_fr text,
  subtitle_ar text,
  discount_pct integer not null default 15 check (discount_pct >= 1 and discount_pct <= 90),
  promo_code text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '72 hours'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.flash_sales (title_fr, title_ar, subtitle_fr, subtitle_ar, discount_pct, promo_code, starts_at, ends_at, is_active)
select
  'Vente Flash Tunisie — Jusqu''à -20 %',
  'تخفيضات سريعة تونس — حتى 20%-',
  'Livraison 24–48h partout en Tunisie · Paiement à la livraison',
  'توصيل سريع في كامل تونس · الدفع عند الاستلام',
  20,
  'BIENVENUE10',
  now(),
  now() + interval '5 days',
  true
where not exists (select 1 from public.flash_sales);

-- 4) Product Bundles / Packs
create table if not exists public.product_bundles (
  id uuid primary key default gen_random_uuid(),
  name_fr text not null,
  name_ar text not null,
  description_fr text,
  product_ids uuid[] not null default '{}',
  bundle_price_tnd numeric(12,3) not null check (bundle_price_tnd > 0),
  compare_price_tnd numeric(12,3) not null check (compare_price_tnd >= bundle_price_tnd),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5) Loyalty & Referral Program
create table if not exists public.loyalty_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  referral_code text not null unique,
  referred_by_user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points_delta integer not null,
  reason text not null,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_loyalty_tx_user on public.loyalty_transactions(user_id, created_at desc);

create or replace function public.get_my_loyalty_summary()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_delivered_pts integer;
  v_ref text;
  v_tx jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_acc from public.loyalty_accounts where user_id = v_uid;
  if not found then
    select coalesce(floor(sum(total))::integer, 0)
    into v_delivered_pts
    from public.orders
    where user_id = v_uid and status = 'delivered';

    v_ref := 'NOURA-' || upper(substr(replace(v_uid::text, '-', ''), 1, 6));
    insert into public.loyalty_accounts (user_id, points_balance, lifetime_points, referral_code)
    values (v_uid, v_delivered_pts + 50, v_delivered_pts + 50, v_ref)
    returning * into v_acc;

    insert into public.loyalty_transactions (user_id, points_delta, reason)
    values (v_uid, 50, 'Bonus de bienvenue fidélité Maison Noura');

    if v_delivered_pts > 0 then
      insert into public.loyalty_transactions (user_id, points_delta, reason)
      values (v_uid, v_delivered_pts, 'Points acquis sur commandes livrées');
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
  into v_tx
  from (
    select id, points_delta, reason, created_at
    from public.loyalty_transactions
    where user_id = v_uid
    order by created_at desc
    limit 20
  ) t;

  return jsonb_build_object(
    'points_balance', v_acc.points_balance,
    'lifetime_points', v_acc.lifetime_points,
    'referral_code', v_acc.referral_code,
    'transactions', v_tx
  );
end;
$$;

revoke all on function public.get_my_loyalty_summary() from public;
grant execute on function public.get_my_loyalty_summary() to authenticated;

create or replace function public.redeem_loyalty_points(_points integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_blocks integer;
  v_deduct integer;
  v_value_tnd numeric(12,3);
  v_code text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  v_blocks := floor(coalesce(_points, 0) / 100);
  if v_blocks < 1 then
    raise exception 'Minimum 100 points requis pour générer un bon de 10,000 DT.';
  end if;
  v_deduct := v_blocks * 100;
  v_value_tnd := v_blocks * 10.000;

  select * into v_acc from public.loyalty_accounts where user_id = v_uid for update;
  if not found or v_acc.points_balance < v_deduct then
    raise exception 'Solde de points insuffisant.';
  end if;

  v_code := 'FID' || upper(substr(md5(v_uid::text || clock_timestamp()::text), 1, 6));

  insert into public.promotions (code, description, type, value, min_order_amount, max_uses, is_active, ends_at)
  values (
    v_code,
    'Bon fidélité (' || v_deduct || ' pts)',
    'fixed',
    v_value_tnd,
    v_value_tnd,
    1,
    true,
    now() + interval '60 days'
  );

  update public.loyalty_accounts
  set points_balance = points_balance - v_deduct,
      updated_at = now()
  where user_id = v_uid;

  insert into public.loyalty_transactions (user_id, points_delta, reason)
  values (v_uid, -v_deduct, 'Conversion en bon d''achat ' || v_code || ' (' || v_value_tnd || ' DT)');

  return jsonb_build_object('code', v_code, 'value_tnd', v_value_tnd, 'points_used', v_deduct);
end;
$$;

revoke all on function public.redeem_loyalty_points(integer) from public;
grant execute on function public.redeem_loyalty_points(integer) to authenticated;

-- RLS & explicit grants for all Pack A tables + promotions
alter table public.gift_cards enable row level security;
alter table public.flash_sales enable row level security;
alter table public.product_bundles enable row level security;
alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;

grant select, insert, update, delete on table public.promotions to authenticated;
grant select, insert, update, delete on table public.gift_cards to authenticated;
grant select, insert, update, delete on table public.flash_sales to authenticated;
grant select on table public.flash_sales to anon;
grant select, insert, update, delete on table public.product_bundles to authenticated;
grant select on table public.product_bundles to anon;
grant select, insert, update, delete on table public.loyalty_accounts to authenticated;
grant select, insert, update, delete on table public.loyalty_transactions to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='promotions' and policyname='promotions_staff_all') then
    create policy "promotions_staff_all" on public.promotions for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='gift_cards' and policyname='gift_cards_staff_all') then
    create policy "gift_cards_staff_all" on public.gift_cards for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='flash_sales' and policyname='flash_sales_public_read') then
    create policy "flash_sales_public_read" on public.flash_sales for select to anon, authenticated using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='flash_sales' and policyname='flash_sales_staff_all') then
    create policy "flash_sales_staff_all" on public.flash_sales for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='product_bundles' and policyname='product_bundles_public_read') then
    create policy "product_bundles_public_read" on public.product_bundles for select to anon, authenticated using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='product_bundles' and policyname='product_bundles_staff_all') then
    create policy "product_bundles_staff_all" on public.product_bundles for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='loyalty_accounts' and policyname='loyalty_accounts_own_or_staff') then
    create policy "loyalty_accounts_own_or_staff" on public.loyalty_accounts for select to authenticated using (user_id = auth.uid() or public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='loyalty_transactions' and policyname='loyalty_transactions_own_or_staff') then
    create policy "loyalty_transactions_own_or_staff" on public.loyalty_transactions for select to authenticated using (user_id = auth.uid() or public.is_staff());
  end if;
end $$;
