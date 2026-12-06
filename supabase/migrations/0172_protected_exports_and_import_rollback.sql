-- =====================================================================
-- 0172: Point 4 (Protected DB exports: accounting, carrier, orders, customers)
--     & Point 2 (Real product import rollback with before-snapshots & conflicts)
-- =====================================================================

-- ---------------------------------------------------------------------
-- PART 1: Point 4 — Enriched DB exports with RBAC & sensitive_access_logs
-- ---------------------------------------------------------------------

-- 1a) Accounting ledger including both finance_entries AND approved operating_expenses
create or replace function public.export_accounting_ledger(_from date, _to date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden_accounting_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'accounting_export', 'export');

  with combined as (
    select
      fl.created_at::date as entry_date,
      fl.created_at as sort_ts,
      fl.id::text as id,
      fl.entry_type::text as entry_type,
      fl.amount::numeric(12,3) as amount,
      coalesce(o.stamp_duty, 0)::numeric(12,3) as stamp_duty,
      coalesce(o.reference, '') as order_reference,
      coalesce(o.total, 0)::numeric(12,3) as order_total,
      coalesce(fl.note, '') as note
    from public.finance_entries fl
    left join public.orders o on o.id = fl.order_id
    where fl.created_at::date between _from and _to

    union all

    select
      oe.expense_date as entry_date,
      oe.expense_date::timestamptz as sort_ts,
      oe.id::text as id,
      'expense_' || oe.category as entry_type,
      (-oe.amount_tnd)::numeric(12,3) as amount,
      0::numeric(12,3) as stamp_duty,
      'OPEX' as order_reference,
      0::numeric(12,3) as order_total,
      coalesce(oe.label, '') as note
    from public.operating_expenses oe
    where oe.expense_date between _from and _to
      and coalesce(oe.approval_status, 'approved') = 'approved'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'date', c.entry_date,
    'id', c.id,
    'entry_type', c.entry_type,
    'amount', c.amount,
    'stamp_duty', c.stamp_duty,
    'order_reference', c.order_reference,
    'order_total', c.order_total,
    'note', c.note,
    'created_at', c.sort_ts
  ) order by c.sort_ts asc), '[]'::jsonb)
    into v_rows
    from combined c;

  return v_rows;
end;
$$;
revoke all on function public.export_accounting_ledger(date, date) from public;
grant execute on function public.export_accounting_ledger(date, date) to authenticated;

-- 1b) Carrier manifest matching exact carrier portal columns (First Delivery, Aramex, Navex)
create or replace function public.export_carrier_manifest(_status text default 'ready_to_ship')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden_carrier_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'carrier_manifest_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'Reference', o.reference,
    'Destinataire', o.customer_name,
    'Telephone', o.phone,
    'Gouvernorat', o.city,
    'Adresse', o.address,
    'Montant COD (TND)', round(coalesce(ds.cod_amount_tnd, o.total), 3),
    'Transporteur', coalesce(dp.name, ''),
    'Tracking', coalesce(ds.tracking_number, ''),
    'reference', o.reference,
    'customer_name', o.customer_name,
    'phone', o.phone,
    'city', o.city,
    'address', o.address,
    'total', o.total,
    'payment_method', o.payment_method,
    'provider_name', coalesce(dp.name, ''),
    'tracking_number', coalesce(ds.tracking_number, '')
  ) order by o.created_at asc), '[]'::jsonb)
    into v_rows
    from public.orders o
    left join lateral (
      select s.cod_amount_tnd, s.tracking_number, s.provider_id
        from public.delivery_shipments s
       where s.order_id = o.id
       order by s.created_at desc
       limit 1
    ) ds on true
    left join public.delivery_providers dp on dp.id = ds.provider_id
   where (_status is null or _status = '' or _status = 'all' or o.status::text = _status);

  return v_rows;
end;
$$;
revoke all on function public.export_carrier_manifest(text) from public;
grant execute on function public.export_carrier_manifest(text) to authenticated;

-- 1c) Protected full orders export RPC
create or replace function public.export_orders_csv()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden_orders_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'orders_export', 'export');

  select coalesce(jsonb_agg(jsonb_build_object(
    'reference', o.reference,
    'created_at', o.created_at,
    'status', o.status,
    'payment_status', o.payment_status,
    'channel', o.channel,
    'customer_name', o.customer_name,
    'phone', o.phone,
    'email', coalesce(o.email, ''),
    'city', o.city,
    'address', o.address,
    'subtotal', o.subtotal,
    'discount_total', o.discount_total,
    'delivery_fee', o.delivery_fee,
    'stamp_duty', coalesce(o.stamp_duty, 0),
    'total', o.total
  ) order by o.created_at asc), '[]'::jsonb)
    into v_rows
    from public.orders o;

  return v_rows;
end;
$$;
revoke all on function public.export_orders_csv() from public;
grant execute on function public.export_orders_csv() to authenticated;

-- 1d) Protected full customers export RPC
create or replace function public.export_customers_csv()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('customers.manage')) then
    raise exception 'forbidden_customers_export';
  end if;

  insert into public.sensitive_access_logs(actor_id, resource_type, action)
  values (auth.uid(), 'customers_export', 'export');

  with agg as (
    select
      coalesce(o.user_id::text, o.phone) as ckey,
      max(o.customer_name) as nom,
      max(coalesce(o.email, '')) as email,
      max(o.phone) as telephone,
      max(o.city) as ville,
      count(*)::int as commandes,
      round(coalesce(sum(o.total) filter (where o.status = 'delivered'), 0), 3) as total_livre_tnd,
      max(o.created_at) as derniere_commande
    from public.orders o
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'nom', a.nom,
    'email', a.email,
    'telephone', a.telephone,
    'ville', a.ville,
    'commandes', a.commandes,
    'total_livre_tnd', a.total_livre_tnd,
    'derniere_commande', a.derniere_commande
  ) order by a.derniere_commande desc nulls last), '[]'::jsonb)
    into v_rows
    from agg a;

  return v_rows;
end;
$$;
revoke all on function public.export_customers_csv() from public;
grant execute on function public.export_customers_csv() to authenticated;

-- ---------------------------------------------------------------------
-- PART 2: Point 2 — Real product import rollback with change snapshots
-- ---------------------------------------------------------------------

create table if not exists public.product_import_batch_changes (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.product_import_batches(id) on delete cascade,
  entity text not null check (entity in ('product', 'variant')),
  entity_id uuid not null,
  before jsonb not null,
  after_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_import_batch_changes_batch
  on public.product_import_batch_changes(batch_id);
alter table public.product_import_batch_changes enable row level security;

drop policy if exists "Products staff read product_import_batch_changes" on public.product_import_batch_changes;
create policy "Products staff read product_import_batch_changes" on public.product_import_batch_changes
  for select to authenticated
  using (public.is_admin() or public.has_staff_permission('products.manage'));

drop policy if exists "Products staff insert product_import_batch_changes" on public.product_import_batch_changes;
create policy "Products staff insert product_import_batch_changes" on public.product_import_batch_changes
  for insert to authenticated
  with check (public.is_admin() or public.has_staff_permission('products.manage'));

create or replace function public.create_product_import_batch(
  _filename text,
  _row_count integer
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;
  insert into public.product_import_batches(filename, row_count, created_by)
  values (coalesce(nullif(btrim(_filename), ''), 'import.csv'), greatest(0, coalesce(_row_count, 0)), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_product_import_batch(text, integer) from public;
grant execute on function public.create_product_import_batch(text, integer) to authenticated;

create or replace function public.record_import_product_created(
  _batch_id uuid,
  _product_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;
  update public.products
     set import_batch_id = _batch_id
   where id = _product_id;
end;
$$;
revoke all on function public.record_import_product_created(uuid, uuid) from public;
grant execute on function public.record_import_product_created(uuid, uuid) to authenticated;

create or replace function public.apply_import_product_update(
  _batch_id uuid,
  _product_id uuid,
  _name_fr text,
  _name_ar text,
  _price numeric,
  _cost numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod public.products%rowtype;
  v_var public.product_variants%rowtype;
  v_after_prod_ts timestamptz;
  v_after_var_ts timestamptz;
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_prod from public.products where id = _product_id for update;
  if not found then raise exception 'product_not_found'; end if;

  update public.products
     set name_fr = coalesce(nullif(btrim(_name_fr), ''), name_fr),
         name_ar = coalesce(nullif(btrim(_name_ar), ''), name_ar),
         price = coalesce(round(_price, 3), price),
         updated_at = now()
   where id = _product_id
   returning updated_at into v_after_prod_ts;

  insert into public.product_import_batch_changes(batch_id, entity, entity_id, before, after_updated_at)
  values (
    _batch_id,
    'product',
    v_prod.id,
    jsonb_build_object(
      'name_fr', v_prod.name_fr,
      'name_ar', v_prod.name_ar,
      'price', v_prod.price,
      'promo_price', v_prod.promo_price,
      'status', v_prod.status
    ),
    v_after_prod_ts
  );

  select * into v_var
    from public.product_variants
   where product_id = _product_id
   order by created_at asc
   limit 1
   for update;

  if found then
    update public.product_variants
       set price = coalesce(round(_price, 3), price),
           updated_at = now()
     where id = v_var.id
     returning updated_at into v_after_var_ts;

    insert into public.product_import_batch_changes(batch_id, entity, entity_id, before, after_updated_at)
    values (
      _batch_id,
      'variant',
      v_var.id,
      jsonb_build_object(
        'price', v_var.price,
        'promo_price', v_var.promo_price,
        'is_active', v_var.is_active
      ),
      v_after_var_ts
    );
  end if;

  return jsonb_build_object('product_id', _product_id, 'updated', true);
end;
$$;
revoke all on function public.apply_import_product_update(uuid, uuid, text, text, numeric, numeric) from public;
grant execute on function public.apply_import_product_update(uuid, uuid, text, text, numeric, numeric) to authenticated;

-- Upgrade rollback_product_import_batch to restore modified products/variants with conflict detection + audit
create or replace function public.rollback_product_import_batch(_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int := 0;
  v_archived int := 0;
  v_restored int := 0;
  v_conflicts jsonb := '[]'::jsonb;
  v_max_days int := 7;
  v_val jsonb;
  v_batch public.product_import_batches%rowtype;
  r record;
  ch record;
  v_cur_ts timestamptz;
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  select value into v_val from public.app_settings where key = 'catalog.import_rollback_days';
  if v_val is not null then
    v_max_days := greatest(1, (v_val #>> '{}')::int);
  end if;

  select * into v_batch from public.product_import_batches where id = _batch_id for update;
  if found then
    if v_batch.rolled_back_at is not null then
      raise exception 'import_already_rolled_back';
    end if;
    if v_batch.created_at < now() - make_interval(days => v_max_days) then
      raise exception 'import_rollback_expired';
    end if;
  end if;

  -- 1) Created products: delete if never ordered, archive otherwise
  for r in
    select p.id,
           exists (select 1 from public.order_items oi where oi.product_id = p.id) as has_orders
      from public.products p
     where p.import_batch_id = _batch_id
     for update
  loop
    if r.has_orders then
      update public.products set status = 'archived' where id = r.id;
      v_archived := v_archived + 1;
    else
      delete from public.products where id = r.id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;

  -- 2) Modified products & variants: restore before-values unless manually edited since import
  for ch in
    select *
      from public.product_import_batch_changes
     where batch_id = _batch_id
     order by created_at desc
  loop
    if ch.entity = 'product' then
      select updated_at into v_cur_ts from public.products where id = ch.entity_id for update;
      if not found then continue; end if;
      if v_cur_ts > ch.after_updated_at + interval '1 millisecond' then
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'entity', 'product',
          'entity_id', ch.entity_id,
          'reason', 'modified_after_import'
        ));
      else
        update public.products
           set name_fr = coalesce(ch.before->>'name_fr', name_fr),
               name_ar = coalesce(ch.before->>'name_ar', name_ar),
               price = coalesce((ch.before->>'price')::numeric(12,3), price),
               promo_price = case when ch.before ? 'promo_price' and ch.before->>'promo_price' is not null
                                  then (ch.before->>'promo_price')::numeric(12,3) else null end,
               status = coalesce((ch.before->>'status')::public.product_status, status),
               updated_at = now()
         where id = ch.entity_id;
        v_restored := v_restored + 1;
      end if;
    elsif ch.entity = 'variant' then
      select updated_at into v_cur_ts from public.product_variants where id = ch.entity_id for update;
      if not found then continue; end if;
      if v_cur_ts > ch.after_updated_at + interval '1 millisecond' then
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'entity', 'variant',
          'entity_id', ch.entity_id,
          'reason', 'modified_after_import'
        ));
      else
        update public.product_variants
           set price = coalesce((ch.before->>'price')::numeric(12,3), price),
               promo_price = case when ch.before ? 'promo_price' and ch.before->>'promo_price' is not null
                                  then (ch.before->>'promo_price')::numeric(12,3) else null end,
               is_active = coalesce((ch.before->>'is_active')::boolean, is_active),
               updated_at = now()
         where id = ch.entity_id;
        v_restored := v_restored + 1;
      end if;
    end if;
  end loop;

  update public.product_import_batches
     set rolled_back_at = now()
   where id = _batch_id;

  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'rollback_product_import_batch',
    'product_import_batches',
    _batch_id::text,
    jsonb_build_object(
      'deleted', v_deleted,
      'archived', v_archived,
      'restored', v_restored,
      'conflicts', v_conflicts
    )
  );

  return jsonb_build_object(
    'batch_id', _batch_id,
    'deleted', v_deleted,
    'archived', v_archived,
    'restored', v_restored,
    'conflicts', v_conflicts
  );
end;
$$;
revoke all on function public.rollback_product_import_batch(uuid) from public;
grant execute on function public.rollback_product_import_batch(uuid) to authenticated;
