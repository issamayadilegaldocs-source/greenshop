-- Pack B: Anti-Fake COD Phone Blacklist & Tunisian Carrier Webhook Logs

create table if not exists public.cod_phone_blacklist (
  id uuid primary key default gen_random_uuid(),
  phone_normalized text not null unique,
  phone_display text not null,
  risk_level text not null default 'blocked' check (risk_level in ('blocked', 'caution')),
  reason text not null default 'Refus répétés COD',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.carrier_webhook_logs (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null,
  tracking_number text,
  order_reference text,
  reported_status text not null,
  payload jsonb not null default '{}'::jsonb,
  accepted boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_carrier_webhook_logs_at on public.carrier_webhook_logs(created_at desc);

alter table public.delivery_providers add column if not exists webhook_secret text;

alter table public.cod_phone_blacklist enable row level security;
alter table public.carrier_webhook_logs enable row level security;

grant select, insert, update, delete on table public.cod_phone_blacklist to authenticated;
grant select, insert, update, delete on table public.carrier_webhook_logs to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='cod_phone_blacklist' and policyname='cod_blacklist_staff_all') then
    create policy "cod_blacklist_staff_all" on public.cod_phone_blacklist for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_webhook_logs' and policyname='carrier_webhook_logs_staff_all') then
    create policy "carrier_webhook_logs_staff_all" on public.carrier_webhook_logs for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
end $$;
