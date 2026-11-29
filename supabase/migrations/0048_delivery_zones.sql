-- Plan 2 / Lot 1.1 — Delivery fees per governorate (and optional delegation).
-- Fee, ETA and free-shipping threshold are computed on the server only (quote_delivery);
-- the client never supplies a price. store_settings stays the fallback for unknown cities.

create table if not exists public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  governorate text not null check (length(btrim(governorate)) between 2 and 80),
  delegation text check (delegation is null or length(btrim(delegation)) between 2 and 80),
  fee numeric(12,3) not null check (fee >= 0),
  eta_min_days int check (eta_min_days is null or eta_min_days between 0 and 60),
  eta_max_days int check (eta_max_days is null or eta_max_days between 0 and 60),
  free_threshold numeric(12,3) check (free_threshold is null or free_threshold >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (eta_min_days is null or eta_max_days is null or eta_min_days <= eta_max_days)
);
create unique index if not exists uq_delivery_zones_place
  on public.delivery_zones (lower(btrim(governorate)), lower(btrim(coalesce(delegation, ''))));

alter table public.delivery_zones enable row level security;
grant select on public.delivery_zones to anon, authenticated;
grant insert, update, delete on public.delivery_zones to authenticated;
grant all on public.delivery_zones to service_role;
create policy "Public reads active delivery zones" on public.delivery_zones
  for select to anon, authenticated using (is_active or public.is_staff());
create policy "Admins insert delivery zones" on public.delivery_zones
  for insert to authenticated with check (public.is_admin());
create policy "Admins update delivery zones" on public.delivery_zones
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete delivery zones" on public.delivery_zones
  for delete to authenticated using (public.is_admin());
create trigger trg_delivery_zones_updated before update on public.delivery_zones
  for each row execute function public.set_updated_at();
create trigger trg_audit_delivery_zones after insert or update or delete on public.delivery_zones
  for each row execute function public.audit_row();

-- Seed one row per governorate of store_settings.delivery_cities, priced like today's flat fee
-- (no invented tariff: the admin adjusts them in /admin/delivery).
insert into public.delivery_zones (governorate, fee, free_threshold)
select btrim(c), s.delivery_fee, s.free_delivery_threshold
from public.store_settings s, unnest(s.delivery_cities) c
where btrim(c) <> ''
on conflict do nothing;

-- Authoritative quote used by the cart (display) and by create_order (charge).
create or replace function public.quote_delivery(
  _city text,
  _subtotal numeric,
  _delegation text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  z public.delivery_zones;
  s public.store_settings;
  v_fee numeric(12,3);
  v_threshold numeric(12,3);
  v_free boolean;
begin
  select * into s from public.store_settings where id;

  select * into z from public.delivery_zones
   where is_active
     and lower(btrim(governorate)) = lower(btrim(coalesce(_city, '')))
     and (
       (_delegation is not null and lower(btrim(coalesce(delegation, ''))) = lower(btrim(_delegation)))
       or delegation is null
     )
   order by (delegation is not null) desc
   limit 1;

  if found then
    v_fee := z.fee;
    v_threshold := z.free_threshold;
  else
    v_fee := coalesce(s.delivery_fee, 0);
    v_threshold := s.free_delivery_threshold;
  end if;

  v_free := v_threshold is not null and coalesce(_subtotal, 0) >= v_threshold;

  return jsonb_build_object(
    'zone_id', z.id,
    'fee', case when v_free then 0 else v_fee end,
    'base_fee', v_fee,
    'free_threshold', v_threshold,
    'is_free', v_free,
    'eta_min_days', z.eta_min_days,
    'eta_max_days', z.eta_max_days
  );
end;
$$;
revoke all on function public.quote_delivery(text, numeric, text) from public;
grant execute on function public.quote_delivery(text, numeric, text) to anon, authenticated;

-- Allow the order limiter scope in the shared rate limiter (ai|form|order).
create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|form|order|otp):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limits as r (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update
    set hits = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then 1
          else r.hits + 1
        end,
        window_start = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then now()
          else r.window_start
        end
  returning hits into v_hits;

  return v_hits <= _max;
end;
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated;
