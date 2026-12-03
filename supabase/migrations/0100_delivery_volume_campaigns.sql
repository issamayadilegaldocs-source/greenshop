-- 0100: delivery pricing by volume and by campaign (cahier des charges §8). Both change only
-- quote_delivery, which the cart preview and create_order already share.
-- * Volume: a bulky parcel is billed at its volumetric weight, through the per-kg price of 0095.
-- * Campaign: a dated delivery offer replaces the fee and/or the free-delivery threshold.

create table if not exists public.delivery_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  fee numeric(12,3) check (fee >= 0),
  free_threshold numeric(12,3) check (free_threshold >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (fee is not null or free_threshold is not null)
);
alter table public.delivery_campaigns enable row level security;
revoke all on public.delivery_campaigns from anon, authenticated;
grant select, insert, update on public.delivery_campaigns to authenticated;
grant select, insert, update, delete on public.delivery_campaigns to service_role;
drop policy if exists delivery_campaigns_admin on public.delivery_campaigns;
create policy delivery_campaigns_admin on public.delivery_campaigns for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- "40 x 30 x 20" (cm; x, × or *, decimals with a dot or a comma) to volumetric grams; null otherwise.
-- ponytail: carrier divisor fixed at 5000 cm3 per kg; make it a setting if a carrier uses another.
create or replace function public._volumetric_grams(_dimensions text)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case when m is null then null
              else replace(m[1], ',', '.')::numeric * replace(m[2], ',', '.')::numeric
                   * replace(m[3], ',', '.')::numeric / 5 end
    from regexp_match(
      coalesce(_dimensions, ''),
      '^\s*(\d{1,4}(?:[.,]\d+)?)\s*[x×X*]\s*(\d{1,4}(?:[.,]\d+)?)\s*[x×X*]\s*(\d{1,4}(?:[.,]\d+)?)\s*(?:cm)?\s*$'
    ) as m
$$;

create or replace function public.quote_delivery(
  _city text,
  _subtotal numeric,
  _delegation text default null,
  _items jsonb default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  z public.delivery_zones;
  s public.store_settings;
  c public.delivery_campaigns;
  v_fee numeric(12,3);
  v_threshold numeric(12,3);
  v_free boolean;
  v_grams numeric := 0;
  v_extra numeric(12,3) := 0;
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

  if s.weight_fee_per_kg > 0 and jsonb_typeof(_items) = 'array' and jsonb_array_length(_items) <= 100 then
    -- Per article, the larger of real and volumetric weight; missing data counts as zero.
    select coalesce(sum(greatest(coalesce(p.weight_grams, 0), coalesce(public._volumetric_grams(p.dimensions_cm), 0))
                        * least(greatest((e ->> 'quantity')::int, 0), 100)), 0)
      into v_grams
      from jsonb_array_elements(_items) e
      join public.product_variants pv on pv.id = (e ->> 'variant_id')::uuid
      join public.products p on p.id = pv.product_id;
    v_extra := ceil(greatest(v_grams - s.weight_included_grams, 0) / 1000.0) * s.weight_fee_per_kg;
  end if;

  -- The most recently started campaign running now.
  select * into c from public.delivery_campaigns
   where is_active and now() >= starts_at and now() < ends_at
   order by starts_at desc, created_at desc
   limit 1;
  if found then
    v_fee := coalesce(c.fee, v_fee);
    v_threshold := coalesce(c.free_threshold, v_threshold);
    -- A campaign at zero means delivery is free, surcharge included.
    if c.fee = 0 then v_extra := 0; end if;
  end if;

  -- Free delivery waives the surcharge too.
  v_free := v_threshold is not null and coalesce(_subtotal, 0) >= v_threshold;

  return jsonb_build_object(
    'zone_id', z.id,
    'fee', case when v_free then 0 else v_fee + v_extra end,
    'base_fee', v_fee,
    'weight_fee', case when v_free then 0 else v_extra end,
    'free_threshold', v_threshold,
    'is_free', v_free,
    'campaign', c.name,
    'eta_min_days', z.eta_min_days,
    'eta_max_days', z.eta_max_days
  );
end;
$$;
