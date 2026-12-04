-- 0123: minimum selling price and price history (cahier des charges V2 §11.1). Floor = purchase
-- cost × (1 + margin); every price change is recorded, then documented and approved.
alter table public.store_settings
  add column if not exists price_floor_margin_pct numeric(6,2) not null default 0
  check (price_floor_margin_pct >= 0 and price_floor_margin_pct <= 500);

create table if not exists public.price_changes (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  sku text not null,
  old_price numeric(12,3) not null,
  new_price numeric(12,3) not null,
  old_promo_price numeric(12,3),
  new_promo_price numeric(12,3),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  reason text,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz
);
create index if not exists idx_price_changes_at on public.price_changes(changed_at desc);
alter table public.price_changes enable row level security;
revoke all on public.price_changes from anon, authenticated;
grant select on public.price_changes to authenticated;
grant all on public.price_changes to service_role;
drop policy if exists price_changes_read on public.price_changes;
create policy price_changes_read on public.price_changes for select to authenticated
  using (public.has_permission('products.manage') or public.is_admin());

create or replace function public.trg_record_price_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.price is distinct from old.price or new.promo_price is distinct from old.promo_price then
    insert into public.price_changes (variant_id, sku, old_price, new_price, old_promo_price, new_promo_price, changed_by)
    values (new.id, new.sku, old.price, new.price, old.promo_price, new.promo_price, auth.uid());
  end if;
  return new;
end $$;
revoke all on function public.trg_record_price_change() from public, anon, authenticated;
drop trigger if exists trg_record_price_change on public.product_variants;
create trigger trg_record_price_change after update on public.product_variants
  for each row execute function public.trg_record_price_change();

create or replace function public.document_price_change(_id uuid, _reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_permission('products.manage') or public.is_admin()) then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  update public.price_changes set reason = left(btrim(_reason), 500) where id = _id and approved_at is null;
  if not found then raise exception 'invalid_transition'; end if;
end $$;

create or replace function public.approve_price_change(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.price_changes set approved_by = auth.uid(), approved_at = now()
  where id = _id and approved_at is null and reason is not null;
  if not found then raise exception 'invalid_transition'; end if;
  perform public.log_audit_event('catalog', 'price.approved', 'Changement de prix approuvé', 'price_change', _id::text);
end $$;

-- Costs stay with administrators, so only they can list what is sold below the floor.
create or replace function public._variants_below_floor()
returns table (variant_id uuid, sku text, selling_price numeric, floor_price numeric)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, coalesce(v.promo_price, v.price),
         round(c.cost * (1 + s.price_floor_margin_pct / 100), 3)
  from public.product_variants v
  join public.products p on p.id = v.product_id and p.status = 'published'
  join public.variant_costs c on c.variant_id = v.id and c.cost > 0
  cross join (select price_floor_margin_pct from public.store_settings limit 1) s
  where v.is_active and coalesce(v.promo_price, v.price) < round(c.cost * (1 + s.price_floor_margin_pct / 100), 3)
$$;

create or replace function public.variants_below_floor()
returns table (variant_id uuid, sku text, selling_price numeric, floor_price numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query select * from public._variants_below_floor() order by 2 limit 200;
end $$;

revoke all on function public._variants_below_floor() from public, anon, authenticated;
revoke all on function public.document_price_change(uuid, text), public.approve_price_change(uuid), public.variants_below_floor() from public, anon;
grant execute on function public.document_price_change(uuid, text), public.approve_price_change(uuid), public.variants_below_floor() to authenticated;

create or replace function public._trg_audit_runs_price_floor()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_count integer; v_list jsonb;
begin
  if new.scope like 'domain:%' and btrim(substring(new.scope from 8)) <> 'Catalogue' then
    return new;
  end if;
  select count(*), coalesce(jsonb_agg(jsonb_build_object('type', 'variant', 'id', variant_id, 'label', sku)), '[]'::jsonb)
  into v_count, v_list from public._variants_below_floor();
  perform public._audit_add(new.id, 'Catalogue', 'catalog_below_price_floor',
    'Prix sous le seuil minimum', 'أسعار دون الحد الأدنى', v_count, 'A_SURVEILLER', 'moyen',
    '%s variante(s) publiée(s) vendue(s) sous le coût majoré de la marge minimale.',
    'Marge insuffisante ou négative.', 'Revoir le prix ou le coût dans Finances.',
    jsonb_build_object('entities', v_list));
  return new;
end $$;
revoke all on function public._trg_audit_runs_price_floor() from public, anon, authenticated;
drop trigger if exists trg_audit_runs_z_price_floor on public.audit_runs;
create trigger trg_audit_runs_z_price_floor after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_price_floor();
