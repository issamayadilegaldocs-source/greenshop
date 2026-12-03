-- 0096: pre-orders (cahier des charges §3.5, §6), off by default per variant and limited to the
-- stock on its way. A pre-order is a request: it reserves and sells nothing. Staff turn it into an
-- ordinary order once the goods are in stock, so checkout and the stock engine are unchanged.

alter table public.product_variants
  add column if not exists preorder_enabled boolean not null default false,
  add column if not exists preorder_delay_fr text check (length(preorder_delay_fr) <= 120),
  add column if not exists preorder_delay_ar text check (length(preorder_delay_ar) <= 120);

create table if not exists public.preorders (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  customer_name text not null check (length(btrim(customer_name)) between 2 and 120),
  phone text not null,
  email text check (length(email) <= 200),
  city text not null check (length(btrim(city)) between 2 and 80),
  address text not null check (length(btrim(address)) between 5 and 500),
  quantity integer not null check (quantity between 1 and 10),
  status text not null default 'open' check (status in ('open', 'converted', 'cancelled')),
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_preorders_open on public.preorders(variant_id) where status = 'open';
create unique index if not exists uq_preorders_open_phone on public.preorders(variant_id, phone) where status = 'open';

alter table public.preorders enable row level security;
revoke all on public.preorders from anon, authenticated;
grant select on public.preorders to authenticated;
drop policy if exists preorders_staff_read on public.preorders;
create policy preorders_staff_read on public.preorders for select to authenticated
  using (public.is_admin() or public.has_permission('orders.view') or public.has_permission('orders.manage'));

-- Units on their way (declared incoming stock, or what open purchase orders still owe, whichever is
-- larger) minus what open pre-orders already claim.
create or replace function public._preorder_remaining(_variant_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(
    greatest(
      coalesce((select incoming from public.inventory where variant_id = _variant_id), 0),
      coalesce((select sum(greatest(i.quantity_ordered - i.quantity_received, 0))
                  from public.purchase_order_items i
                  join public.purchase_orders p on p.id = i.purchase_order_id
                 where i.variant_id = _variant_id
                   and p.status in ('SENT', 'CONFIRMED', 'PARTIALLY_RECEIVED')), 0)
    ) - coalesce((select sum(quantity) from public.preorders
                   where variant_id = _variant_id and status = 'open'), 0),
    0)::integer
$$;
revoke all on function public._preorder_remaining(uuid) from public, anon, authenticated;

-- What the product page may offer: only a published, sold-out variant with pre-order switched on.
create or replace function public.preorder_info(_variant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'remaining', public._preorder_remaining(v.id),
           'delay_fr', v.preorder_delay_fr,
           'delay_ar', v.preorder_delay_ar)
    from public.product_variants v
    join public.products p on p.id = v.product_id
    left join public.inventory i on i.variant_id = v.id
   where v.id = _variant_id and v.preorder_enabled and v.is_active
     and p.status = 'published' and coalesce(i.available, 0) <= 0
$$;
revoke all on function public.preorder_info(uuid) from public;
grant execute on function public.preorder_info(uuid) to anon, authenticated;

create or replace function public.create_preorder(
  _variant_id uuid, _quantity integer, _customer_name text, _phone text, _city text,
  _address text, _email text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_phone text := public.normalize_phone(_phone);
begin
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if _quantity is null or _quantity < 1 or _quantity > 10 then raise exception 'invalid_quantity'; end if;
  if not public.rate_limit_hit('form:preorder:' || v_phone, 5, 3600) then raise exception 'too_many_requests'; end if;
  -- Per variant too: invented phone numbers must not fill the incoming stock in a burst.
  if not public.rate_limit_hit('form:preorder:v:' || _variant_id::text, 30, 3600) then raise exception 'too_many_requests'; end if;
  -- The inventory row serialises competing requests for the last incoming units.
  perform 1 from public.inventory where variant_id = _variant_id for update;
  if public.preorder_info(_variant_id) is null then raise exception 'preorder_unavailable'; end if;
  if public._preorder_remaining(_variant_id) < _quantity then raise exception 'preorder_full'; end if;
  if exists (select 1 from public.preorders where variant_id = _variant_id and phone = v_phone and status = 'open') then
    raise exception 'preorder_exists';
  end if;
  insert into public.preorders(variant_id, user_id, customer_name, phone, email, city, address, quantity)
  values (_variant_id, auth.uid(), btrim(_customer_name), v_phone, nullif(btrim(coalesce(_email, '')), ''),
          btrim(_city), btrim(_address), _quantity);
end;
$$;
revoke all on function public.create_preorder(uuid, integer, text, text, text, text, text) from public;
grant execute on function public.create_preorder(uuid, integer, text, text, text, text, text) to anon, authenticated;

-- Turns a request into an ordinary cash-on-delivery order at today's price.
create or replace function public.convert_preorder(_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare r public.preorders; v jsonb;
begin
  if not public.has_staff_permission('orders.manage') then raise exception 'forbidden'; end if;
  select * into r from public.preorders where id = _id for update;
  if not found or r.status <> 'open' then raise exception 'invalid_action'; end if;
  v := public.create_order(
    _customer_name => r.customer_name, _phone => r.phone, _city => r.city, _address => r.address,
    _instructions => 'Précommande', _email => r.email,
    _items => jsonb_build_array(jsonb_build_object('variant_id', r.variant_id, 'quantity', r.quantity)));
  -- The order belongs to the customer, not to the colleague who confirmed it.
  update public.orders set user_id = r.user_id where id = (v ->> 'order_id')::uuid;
  update public.preorders set status = 'converted', order_id = (v ->> 'order_id')::uuid where id = _id;
  return v ->> 'reference';
end;
$$;
revoke all on function public.convert_preorder(uuid) from public, anon;
grant execute on function public.convert_preorder(uuid) to authenticated;

create or replace function public.cancel_preorder(_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('orders.manage') then raise exception 'forbidden'; end if;
  update public.preorders set status = 'cancelled' where id = _id and status = 'open';
  if not found then raise exception 'invalid_action'; end if;
end;
$$;
revoke all on function public.cancel_preorder(uuid) from public, anon;
grant execute on function public.cancel_preorder(uuid) to authenticated;

create or replace function public.set_variant_preorder(
  _variant_id uuid, _enabled boolean, _delay_fr text default null, _delay_ar text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('products.manage') then raise exception 'forbidden'; end if;
  if _enabled and nullif(btrim(coalesce(_delay_fr, '')), '') is null then
    raise exception 'preorder_delay_required';
  end if;
  update public.product_variants
     set preorder_enabled = coalesce(_enabled, false),
         preorder_delay_fr = nullif(btrim(coalesce(_delay_fr, '')), ''),
         preorder_delay_ar = nullif(btrim(coalesce(_delay_ar, '')), '')
   where id = _variant_id;
  if not found then raise exception 'invalid_action'; end if;
end;
$$;
revoke all on function public.set_variant_preorder(uuid, boolean, text, text) from public, anon;
grant execute on function public.set_variant_preorder(uuid, boolean, text, text) to authenticated;
