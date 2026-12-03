-- 0092: supplier returns and credit notes (cahier des charges §5.4, §6), estimate per import
-- expense (§5.3), scheduled promotional prices (§10), server error journal (§18) and the choice of
-- how sold-out products are shown (§3.3).

-- ---------- supplier returns ----------
create table if not exists public.supplier_credit_notes (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default ('RF-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity integer not null check (quantity > 0),
  amount_tnd numeric(12,3) not null check (amount_tnd >= 0),
  reason text not null check (length(btrim(reason)) between 2 and 300),
  status text not null default 'expected' check (status in ('expected', 'received', 'settled', 'refused')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_supplier_credit_notes_supplier on public.supplier_credit_notes(supplier_id, created_at desc);

alter table public.supplier_credit_notes enable row level security;
revoke all on public.supplier_credit_notes from anon, authenticated;
grant select on public.supplier_credit_notes to authenticated;
drop policy if exists supplier_credit_notes_read on public.supplier_credit_notes;
create policy supplier_credit_notes_read on public.supplier_credit_notes for select to authenticated
  using (public.is_admin() or public.has_permission('suppliers.manage') or public.has_permission('inventory.manage')
         or public.has_permission('finances.view') or public.has_permission('finances.manage'));
drop trigger if exists trg_supplier_credit_notes_updated on public.supplier_credit_notes;
create trigger trg_supplier_credit_notes_updated before update on public.supplier_credit_notes
  for each row execute function public.set_updated_at();
drop trigger if exists trg_audit_fin_supplier_credit_notes on public.supplier_credit_notes;
create trigger trg_audit_fin_supplier_credit_notes after insert or update or delete on public.supplier_credit_notes
  for each row execute function public.audit_row();

-- Damaged units leave stock and a credit is expected from the supplier, in one step.
-- "Scrap" already exists as the writeoff_damaged stock adjustment.
create or replace function public.return_to_supplier(
  _variant_id uuid, _quantity integer, _supplier_id uuid, _amount_tnd numeric, _reason text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_ref text;
begin
  if not public.has_staff_permission('inventory.manage') then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 or coalesce(_amount_tnd, -1) < 0 then
    raise exception 'invalid_quantity';
  end if;
  insert into public.supplier_credit_notes(supplier_id, variant_id, quantity, amount_tnd, reason, created_by)
  values (_supplier_id, _variant_id, _quantity, round(_amount_tnd, 3), left(btrim(_reason), 300), auth.uid())
  returning reference into v_ref;
  perform public._move_stock(_variant_id, 'damaged', null, _quantity, 'damage_writeoff',
    'Retour fournisseur ' || v_ref || ' : ' || btrim(_reason), null, null, auth.uid());
  return v_ref;
end;
$$;
revoke all on function public.return_to_supplier(uuid, integer, uuid, numeric, text) from public, anon;
grant execute on function public.return_to_supplier(uuid, integer, uuid, numeric, text) to authenticated;

create or replace function public.set_supplier_credit_status(_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('finances.manage') then raise exception 'forbidden'; end if;
  -- A settled or refused credit is closed.
  update public.supplier_credit_notes set status = _status
   where id = _id and status in ('expected', 'received');
  if not found then raise exception 'invalid_action'; end if;
end;
$$;
revoke all on function public.set_supplier_credit_status(uuid, text) from public, anon;
grant execute on function public.set_supplier_credit_status(uuid, text) to authenticated;

create or replace function public.open_supplier_credits()
returns numeric
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if not (public.has_staff_permission('finances.view') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;
  return (select coalesce(sum(amount_tnd), 0) from public.supplier_credit_notes where status in ('expected', 'received'));
end;
$$;
revoke all on function public.open_supplier_credits() from public, anon;
grant execute on function public.open_supplier_credits() to authenticated;

-- ---------- estimate per import expense ----------
alter table public.import_expenses
  add column if not exists estimated_tnd numeric(12,3) check (estimated_tnd >= 0),
  add column if not exists variance_note text check (length(variance_note) <= 300);

-- ---------- scheduled promotional prices ----------
create table if not exists public.scheduled_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  promo_price numeric(12,3) not null check (promo_price > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  applied_at timestamptz,
  closed_at timestamptz,
  cancelled boolean not null default false,
  previous jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_scheduled_prices_open on public.scheduled_prices(product_id) where closed_at is null;

alter table public.scheduled_prices enable row level security;
revoke all on public.scheduled_prices from anon, authenticated;
grant select on public.scheduled_prices to authenticated;
drop policy if exists scheduled_prices_read on public.scheduled_prices;
create policy scheduled_prices_read on public.scheduled_prices for select to authenticated
  using (public.is_staff());

-- Writes the ordinary promo_price columns, so the shop, checkout and price journal need no change.
-- A price changed by hand during the window is left alone at the end.
create or replace function public.apply_scheduled_prices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare r record; v_count integer := 0;
begin
  for r in
    select * from public.scheduled_prices
     where closed_at is null and applied_at is not null and (cancelled or ends_at <= now())
     order by starts_at for update
  loop
    update public.products
       set promo_price = (r.previous ->> 'product')::numeric, updated_at = now()
     where id = r.product_id and promo_price = r.promo_price;
    update public.product_variants v
       set promo_price = (r.previous -> 'variants' ->> v.id::text)::numeric, updated_at = now()
     where v.product_id = r.product_id and v.promo_price = r.promo_price;
    update public.scheduled_prices set closed_at = now() where id = r.id;
    v_count := v_count + 1;
  end loop;

  update public.scheduled_prices set closed_at = now()
   where closed_at is null and applied_at is null and (cancelled or ends_at <= now());

  for r in
    select * from public.scheduled_prices
     where closed_at is null and applied_at is null and starts_at <= now()
     order by starts_at for update
  loop
    update public.scheduled_prices
       set applied_at = now(),
           previous = jsonb_build_object(
             'product', (select promo_price from public.products where id = r.product_id),
             'variants', (select coalesce(jsonb_object_agg(id, promo_price), '{}'::jsonb)
                            from public.product_variants where product_id = r.product_id))
     where id = r.id;
    update public.products set promo_price = r.promo_price, updated_at = now()
     where id = r.product_id and r.promo_price < price;
    update public.product_variants set promo_price = r.promo_price, updated_at = now()
     where product_id = r.product_id and r.promo_price < price;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.apply_scheduled_prices() from public, anon, authenticated;
grant execute on function public.apply_scheduled_prices() to service_role;

create or replace function public.schedule_price(
  _product_id uuid, _promo_price numeric, _starts_at timestamptz, _ends_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_price numeric; v_id uuid;
begin
  if not public.has_staff_permission('products.manage') then raise exception 'forbidden'; end if;
  select price into v_price from public.products where id = _product_id for update;
  if not found or _promo_price is null or _promo_price <= 0 or _promo_price >= v_price then
    raise exception 'invalid_promo_price';
  end if;
  if _starts_at is null or _ends_at is null or _ends_at <= greatest(_starts_at, now()) then
    raise exception 'invalid_period';
  end if;
  if exists (select 1 from public.scheduled_prices
              where product_id = _product_id and closed_at is null and not cancelled
                and starts_at < _ends_at and ends_at > _starts_at) then
    raise exception 'schedule_overlap';
  end if;
  insert into public.scheduled_prices(product_id, promo_price, starts_at, ends_at, created_by)
  values (_product_id, round(_promo_price, 3), _starts_at, _ends_at, auth.uid())
  returning id into v_id;
  perform public.apply_scheduled_prices();
  return v_id;
end;
$$;
revoke all on function public.schedule_price(uuid, numeric, timestamptz, timestamptz) from public, anon;
grant execute on function public.schedule_price(uuid, numeric, timestamptz, timestamptz) to authenticated;

create or replace function public.cancel_scheduled_price(_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('products.manage') then raise exception 'forbidden'; end if;
  update public.scheduled_prices set cancelled = true where id = _id and closed_at is null;
  if not found then raise exception 'invalid_action'; end if;
  perform public.apply_scheduled_prices();
end;
$$;
revoke all on function public.cancel_scheduled_price(uuid) from public, anon;
grant execute on function public.cancel_scheduled_price(uuid) to authenticated;

-- ---------- server error journal ----------
create table if not exists public.error_events (
  id uuid primary key default gen_random_uuid(),
  path text not null check (length(path) <= 300),
  message text not null check (length(message) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists idx_error_events_recent on public.error_events(created_at desc);
alter table public.error_events enable row level security;
revoke all on public.error_events from anon, authenticated;
grant select on public.error_events to authenticated;
grant select, insert, delete on public.error_events to service_role;
drop policy if exists error_events_admin on public.error_events;
create policy error_events_admin on public.error_events for select to authenticated using (public.is_admin());

-- ---------- sold-out display ----------
alter table public.store_settings
  add column if not exists out_of_stock_mode text not null default 'alert'
    check (out_of_stock_mode in ('alert', 'sold_out', 'hide'));
