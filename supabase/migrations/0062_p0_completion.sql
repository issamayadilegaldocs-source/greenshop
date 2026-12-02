-- 0062: P0 completion — Batch allocation triggers, physical inventory counts,
-- order contact attempts, expanded AUDIT TOTAL checks, and AI monthly budget cap.
-- Additive and idempotent.

-- =====================================================================
-- 1. Automatic batch allocation (FIFO / CMP) & release on cancel/return
-- =====================================================================
alter table public.order_batch_allocations
  add column if not exists released_at timestamptz;

create or replace function public._allocate_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text;
  v_item record;
  v_batch record;
  v_needed integer;
  v_take integer;
  v_cmp_cost numeric(12,3);
  v_count integer := 0;
begin
  select coalesce(stock_valuation_method, 'FIFO')
  into v_method
  from public.store_settings
  limit 1;
  v_method := coalesce(v_method, 'FIFO');

  for v_item in
    select oi.id, oi.variant_id, oi.quantity, oi.unit_cost
    from public.order_items oi
    where oi.order_id = _order_id
      and not exists (
        select 1 from public.order_batch_allocations oba
        where oba.order_item_id = oi.id and oba.released_at is null
      )
  loop
    v_needed := v_item.quantity;

    if v_method = 'CMP' then
      select coalesce(
        sum(sb.quantity_remaining * sb.unit_landed_cost_tnd) / nullif(sum(sb.quantity_remaining), 0),
        coalesce(v_item.unit_cost, 0)
      )::numeric(12,3)
      into v_cmp_cost
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0;
    end if;

    for v_batch in
      select sb.id, sb.origin_type, sb.quantity_remaining, sb.unit_landed_cost_tnd
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0
      order by sb.received_at asc
      for update
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_batch.quantity_remaining);

      update public.stock_batches
      set quantity_remaining = quantity_remaining - v_take
      where id = v_batch.id;

      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id,
        v_item.id,
        v_batch.id,
        v_batch.origin_type,
        v_take,
        case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end,
        v_method
      );

      v_needed := v_needed - v_take;
      v_count := v_count + 1;
    end loop;

    if v_needed > 0 then
      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id, v_item.id, null, 'LOCAL', v_needed, coalesce(v_item.unit_cost, 0), v_method
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._allocate_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public.allocate_order_batches(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  return public._allocate_order_batches_internal(_order_id);
end;
$$;
revoke all on function public.allocate_order_batches(uuid) from public;
grant execute on function public.allocate_order_batches(uuid) to authenticated;

create or replace function public._release_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alloc record;
  v_count integer := 0;
begin
  for v_alloc in
    select id, batch_id, quantity
    from public.order_batch_allocations
    where order_id = _order_id and released_at is null
    for update
  loop
    if v_alloc.batch_id is not null then
      update public.stock_batches
      set quantity_remaining = quantity_remaining + v_alloc.quantity
      where id = v_alloc.batch_id;
    end if;

    update public.order_batch_allocations
    set released_at = now()
    where id = v_alloc.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._release_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public._trg_orders_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered')
     and old.status is distinct from new.status then
    perform public._allocate_order_batches_internal(new.id);
  elsif new.status in ('cancelled', 'returned')
     and old.status is distinct from new.status then
    perform public._release_order_batches_internal(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_batch_allocation on public.orders;
create trigger trg_orders_batch_allocation
  after update of status on public.orders
  for each row
  execute function public._trg_orders_batch_allocation();

-- Update get_origin_financial_summary to exclude released allocations
create or replace function public.get_origin_financial_summary(
  _from timestamptz default null,
  _to timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_method text;
  v_imp_po numeric(12,3) := 0;
  v_loc_po numeric(12,3) := 0;
  v_imp_paid numeric(12,3) := 0;
  v_loc_paid numeric(12,3) := 0;
  v_imp_stock numeric(12,3) := 0;
  v_loc_stock numeric(12,3) := 0;
  v_imp_cogs numeric(12,3) := 0;
  v_loc_cogs numeric(12,3) := 0;
  v_imp_rev numeric(12,3) := 0;
  v_loc_rev numeric(12,3) := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(stock_valuation_method, 'FIFO') into v_method from public.store_settings limit 1;

  select
    coalesce(sum(case when origin_type = 'IMPORT' then total_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then total_tnd else 0 end), 0)
  into v_imp_po, v_loc_po
  from public.purchase_orders
  where status != 'CANCELLED'
    and (_from is null or created_at >= _from)
    and (_to is null or created_at <= _to);

  select
    coalesce(sum(case when s.origin_type = 'IMPORT' then sp.amount_tnd else 0 end), 0),
    coalesce(sum(case when s.origin_type = 'LOCAL' then sp.amount_tnd else 0 end), 0)
  into v_imp_paid, v_loc_paid
  from public.supplier_payments sp
  join public.suppliers s on s.id = sp.supplier_id
  where (_from is null or sp.paid_at >= _from)
    and (_to is null or sp.paid_at <= _to);

  select
    coalesce(sum(case when origin_type = 'IMPORT' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0)
  into v_imp_stock, v_loc_stock
  from public.stock_batches
  where quantity_remaining > 0;

  select
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oi.unit_price else 0 end), 0)
  into v_imp_cogs, v_loc_cogs, v_imp_rev, v_loc_rev
  from public.order_batch_allocations oba
  join public.order_items oi on oi.id = oba.order_item_id
  join public.orders o on o.id = oba.order_id
  where oba.released_at is null
    and o.archived_at is null
    and o.status not in ('cancelled', 'returned')
    and (_from is null or o.created_at >= _from)
    and (_to is null or o.created_at <= _to);

  return jsonb_build_object(
    'valuation_method', coalesce(v_method, 'FIFO'),
    'import', jsonb_build_object(
      'purchases_tnd', v_imp_po,
      'paid_tnd', v_imp_paid,
      'payable_tnd', greatest(v_imp_po - v_imp_paid, 0),
      'stock_value_tnd', v_imp_stock,
      'cogs_tnd', v_imp_cogs,
      'revenue_tnd', v_imp_rev,
      'gross_margin_tnd', v_imp_rev - v_imp_cogs
    ),
    'local', jsonb_build_object(
      'purchases_tnd', v_loc_po,
      'paid_tnd', v_loc_paid,
      'payable_tnd', greatest(v_loc_po - v_loc_paid, 0),
      'stock_value_tnd', v_loc_stock,
      'cogs_tnd', v_loc_cogs,
      'revenue_tnd', v_loc_rev,
      'gross_margin_tnd', v_loc_rev - v_loc_cogs
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', v_imp_po + v_loc_po,
      'paid_tnd', v_imp_paid + v_loc_paid,
      'payable_tnd', greatest((v_imp_po + v_loc_po) - (v_imp_paid + v_loc_paid), 0),
      'stock_value_tnd', v_imp_stock + v_loc_stock,
      'cogs_tnd', v_imp_cogs + v_loc_cogs,
      'revenue_tnd', v_imp_rev + v_loc_rev,
      'gross_margin_tnd', (v_imp_rev + v_loc_rev) - (v_imp_cogs + v_loc_cogs)
    )
  );
end;
$$;

-- Backfill active confirmed+ orders that were created before trigger existed
do $$
declare
  v_oid uuid;
begin
  for v_oid in
    select id from public.orders
    where archived_at is null
      and status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered')
  loop
    perform public._allocate_order_batches_internal(v_oid);
  end loop;
end $$;

-- =====================================================================
-- 2. Physical inventory counts (Section 6)
-- =====================================================================
create table if not exists public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  count_type text not null default 'cycle' check (count_type in ('full', 'cycle')),
  status text not null default 'draft' check (status in ('draft', 'validated')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  validated_by uuid references auth.users(id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.inventory_counts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  expected_qty integer not null default 0,
  counted_qty integer not null default 0,
  variance_qty integer generated always as (counted_qty - expected_qty) stored,
  reason text,
  applied boolean not null default false
);

create index if not exists idx_inventory_count_lines_count on public.inventory_count_lines(count_id);

alter table public.inventory_counts enable row level security;
alter table public.inventory_count_lines enable row level security;
grant select, insert, update on table public.inventory_counts to authenticated;
grant select, insert, update on table public.inventory_count_lines to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='inventory_counts' and policyname='inventory_counts_staff') then
    create policy "inventory_counts_staff" on public.inventory_counts for all to authenticated
      using (public.has_permission('inventory.manage') or public.is_admin())
      with check (public.has_permission('inventory.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='inventory_count_lines' and policyname='inventory_count_lines_staff') then
    create policy "inventory_count_lines_staff" on public.inventory_count_lines for all to authenticated
      using (public.has_permission('inventory.manage') or public.is_admin())
      with check (public.has_permission('inventory.manage') or public.is_admin());
  end if;
end $$;

create or replace function public.validate_inventory_count(_count_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cnt public.inventory_counts;
  v_line record;
  v_applied integer := 0;
begin
  if not (public.has_permission('inventory.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  select * into v_cnt from public.inventory_counts where id = _count_id for update;
  if not found then raise exception 'count_not_found'; end if;
  if v_cnt.status = 'validated' then raise exception 'already_validated'; end if;

  for v_line in
    select * from public.inventory_count_lines where count_id = _count_id and not applied
  loop
    if v_line.variance_qty <> 0 then
      if coalesce(length(btrim(v_line.reason)), 0) < 2 then
        raise exception 'reason_required_for_variance';
      end if;
      if v_line.variance_qty > 0 then
        perform public.adjust_inventory(v_line.variant_id, 'restock', v_line.variance_qty, 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason);
      else
        perform public.adjust_inventory(v_line.variant_id, 'remove', abs(v_line.variance_qty), 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason);
      end if;
      v_applied := v_applied + 1;
    end if;

    update public.inventory_count_lines set applied = true where id = v_line.id;
  end loop;

  update public.inventory_counts
  set status = 'validated', validated_by = auth.uid(), validated_at = now()
  where id = _count_id;

  perform public.log_audit_event('inventory', 'validate_count', 'inventory_count', _count_id::text, format('Inventaire %s validé (%s écart(s))', v_cnt.reference, v_applied));
  return v_applied;
end;
$$;
revoke all on function public.validate_inventory_count(uuid) from public;
grant execute on function public.validate_inventory_count(uuid) to authenticated;

-- =====================================================================
-- 3. Order contact attempts (Section 4.2)
-- =====================================================================
create table if not exists public.order_contact_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  channel text not null default 'phone' check (channel in ('phone', 'whatsapp', 'sms')),
  outcome text not null check (outcome in ('answered', 'no_answer', 'unreachable', 'wrong_number', 'callback_requested')),
  reason_code text,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_contact_attempts_order on public.order_contact_attempts(order_id, created_at desc);

alter table public.order_contact_attempts enable row level security;
grant select, insert on table public.order_contact_attempts to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='order_contact_attempts' and policyname='order_contact_attempts_staff') then
    create policy "order_contact_attempts_staff" on public.order_contact_attempts for all to authenticated
      using (public.is_staff())
      with check (public.is_staff());
  end if;
end $$;

-- =====================================================================
-- 4. AI monthly budget cap & global kill switch (Section 14)
-- =====================================================================
alter table public.ai_provider_settings
  add column if not exists ai_enabled boolean not null default true,
  add column if not exists monthly_budget_usd numeric(10,2);

-- =====================================================================
-- 5. Expanded run_audit_total covering Delivery, CRM, Outbox & Batches
-- =====================================================================
create or replace function public.run_audit_total(
  _scope text default 'full',
  _app_version text default '1.0.0'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_started timestamptz := clock_timestamp();
  v_email text;
  v_cnt integer;
  v_alert_days integer := 7;
  v_crit integer := 0;
  v_maj integer := 0;
  v_min integer := 0;
  v_ok integer := 0;
  v_untested integer := 0;
  v_score integer := 100;
begin
  if auth.uid() is not null and not (public.has_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if auth.uid() is not null then
    select email into v_email from auth.users where id = auth.uid();
  else
    v_email := 'system-cron';
  end if;
  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  insert into public.audit_runs (run_by, actor_email, scope, app_version, started_at)
  values (auth.uid(), v_email, coalesce(nullif(btrim(_scope), ''), 'full'), coalesce(nullif(btrim(_app_version), ''), '1.0.0'), v_started)
  returning id into v_run_id;

  -- 1. Catalogue: produits publiés sans image
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and not exists (select 1 from public.product_images pi where pi.product_id = p.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_missing_images',
    'Produits publiés sans image', 'منتجات منشورة بدون صور',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) publié(s) sans visuel.', v_cnt),
    format('%s منتج منشور بدون صور.', v_cnt),
    'Perte de conversion et fiches incomplètes.',
    'Ajouter au moins une image produit dans Catalogue > Produits.',
    jsonb_build_object('count', v_cnt)
  );

  -- 2. Catalogue: promo_price >= price
  select count(*) into v_cnt
  from public.products p
  where p.promo_price is not null and p.promo_price >= p.price;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_invalid_promo',
    'Prix promotionnels incohérents', 'أسعار ترويجية غير متناسقة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) avec prix promo >= prix normal.', v_cnt),
    format('%s منتج بسعر ترويجي أعلى أو يساوي السعر الأصلي.', v_cnt),
    'Affichage trompeur de remise sur le front-office.',
    'Corriger promo_price < price ou supprimer la promotion.',
    jsonb_build_object('count', v_cnt)
  );

  -- 3. Stock: stock négatif
  select count(*) into v_cnt from public.inventory where available < 0 or reserved < 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_negative',
    'Niveaux de stock négatifs', 'كميات مخزون سالبة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s variante(s) avec stock disponible ou réservé négatif.', v_cnt),
    format('%s متغير بمخزون متاح أو محجوز سالب.', v_cnt),
    'Risque de survendre un article indisponible.',
    'Effectuer un inventaire et un ajustement de stock autorisé.',
    jsonb_build_object('count', v_cnt)
  );

  -- 4. Stock & Lots: lots sans coût unitaire
  select count(*) into v_cnt from public.stock_batches where quantity_remaining > 0 and unit_landed_cost_tnd <= 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_batches_missing_cost',
    'Lots en stock sans coût unitaire', 'دفعات مخزون بدون تكلفة وحدة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s lot(s) actif(s) avec coût rendu <= 0 TND.', v_cnt),
    format('%s دفعة نشطة بتكلفة تساوي أو تقل عن 0 د.ت.', v_cnt),
    'Marges brutes surestimées.',
    'Vérifier les coûts d''achat ou la répartition du coût rendu.',
    jsonb_build_object('count', v_cnt)
  );

  -- 5. Commandes: incohérence de total
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total)) > 0.05;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Commandes', 'orders_total_mismatch',
    'Cohérence des totaux commandes', 'تطابق مجاميع الطلبات',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s commande(s) avec écart entre total et sous-total + livraison - remise.', v_cnt),
    format('%s طلب بفرق في الحساب الإجمالي.', v_cnt),
    'Écart comptable et risque d''erreur d''encaissement COD.',
    'Vérifier les lignes et remises des commandes concernées.',
    jsonb_build_object('count', v_cnt)
  );

  -- 6. COD & Paiements: commandes livrées COD non rapprochées
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and o.status = 'delivered'
    and o.payment_method = 'cod'
    and o.payment_status != 'paid'
    and o.delivered_at < now() - make_interval(days => v_alert_days)
    and not exists (
      select 1 from public.cash_collections cc
      where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected
    );
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'COD & paiements', 'cod_overdue_reconcile',
    'Colis livrés COD non rapprochés', 'طرود مسلمة لم تتم تسويتها مالياً',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s commande(s) COD livrée(s) depuis > %s j sans rapprochement.', v_cnt, v_alert_days),
    format('%s طلب دفع عند الاستلام مسلم منذ أكثر من %s أيام بدون تسوية.', v_cnt, v_alert_days),
    'Retard de trésorerie et risque de perte COD transporteur.',
    'Rapprocher les bordereaux dans Livraison & COD.',
    jsonb_build_object('count', v_cnt, 'threshold_days', v_alert_days)
  );

  -- 7. Livraison: expéditions sans numéro de suivi
  select count(*) into v_cnt
  from public.delivery_shipments ds
  where ds.status in ('picked_up', 'in_transit', 'out_for_delivery')
    and coalesce(btrim(ds.tracking_number), '') = '';
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Livraison', 'delivery_missing_tracking',
    'Expéditions en cours sans numéro de suivi', 'شحنات جارية بدون رقم تتبع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s expédition(s) en transit sans numéro de suivi.', v_cnt),
    format('%s شحنة في الطريق بدون رقم تتبع.', v_cnt),
    'Impossibilité de tracer le colis côté client et SAV.',
    'Compléter le numéro de bordereau dans Livraison & COD.',
    jsonb_build_object('count', v_cnt)
  );

  -- 8. Importations: dépenses saisies sans allocation de coût rendu
  select count(*) into v_cnt
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Importations', 'import_unallocated_costs',
    'Frais d''import non répartis', 'مصاريف استيراد غير موزعة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s dossier(s) d''import avec frais saisis sans calcul de coût rendu.', v_cnt),
    format('%s ملف استيراد بمصاريف غير موزعة على المنتجات.', v_cnt),
    'Coûts unitaires et marges import incomplets.',
    'Ouvrir Imports & Landed Cost et appliquer la clé de répartition.',
    jsonb_build_object('count', v_cnt)
  );

  -- 9. Achats locaux: commandes en retard de paiement
  select count(*) into v_cnt
  from public.purchase_orders po
  where po.origin_type = 'LOCAL'
    and po.payment_status != 'paid'
    and po.due_date is not null
    and po.due_date < current_date;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Achats locaux', 'local_overdue_payables',
    'Échéances fournisseurs locaux dépassées', 'فواتير موردين محليين متأخرة الدفع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s bon(s) de commande locaux non réglé(s) à échéance dépassée.', v_cnt),
    format('%s أمر شراء محلي متأخر عن تاريخ الاستحقاق.', v_cnt),
    'Risque de blocage d''approvisionnement local.',
    'Planifier le règlement dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 10. Finance: détection potentielle de paiement fournisseur en double
  select count(*) into v_cnt
  from (
    select supplier_id, amount_tnd, date_trunc('day', paid_at)
    from public.supplier_payments
    group by supplier_id, amount_tnd, date_trunc('day', paid_at)
    having count(*) > 1
  ) dup;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Finance', 'finance_duplicate_supplier_payments',
    'Doublons potentiels paiements fournisseurs', 'احتمال تكرار دفعات الموردين',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s groupe(s) de paiements identiques (même fournisseur/montant/jour).', v_cnt),
    format('%s مجموعة دفعات متطابقة لنفس المورد واليوم.', v_cnt),
    'Risque de double décaissement.',
    'Vérifier les références bancaires dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 11. CRM: doublons de téléphone dans les contacts actifs
  select count(*) into v_cnt
  from (
    select btrim(phone)
    from public.crm_contacts
    where not is_archived and coalesce(btrim(phone), '') <> ''
    group by btrim(phone)
    having count(*) > 1
  ) dup_phone;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'CRM & service', 'crm_duplicate_phones',
    'Doublons de numéros clients CRM', 'أرقام هواتف مكررة في إدارة العملاء',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s numéro(s) de téléphone présent(s) sur plusieurs fiches CRM actives.', v_cnt),
    format('%s رقم هاتف مكرر في ملفات العملاء.', v_cnt),
    'Historique client fragmenté.',
    'Fusionner ou archiver les fiches en double dans Clients & CRM.',
    jsonb_build_object('count', v_cnt)
  );

  -- 12. Intégrations: notifications en échec définitif
  if to_regclass('public.notification_outbox') is not null then
    execute 'select count(*) from public.notification_outbox where status in (''failed'', ''dead'')' into v_cnt;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'Notifications en échec (Email/SMS/WhatsApp)', 'إشعارات فاشلة في صندوق الإرسال',
      case when v_cnt > 0 then 'ERREUR' else 'OK' end,
      case when v_cnt > 0 then 'majeur' else 'information' end,
      format('%s message(s) en erreur ou abandonné(s) dans notification_outbox.', v_cnt),
      format('%s رسالة فاشلة في صندوق الإشعارات.', v_cnt),
      'Clients non notifiés des confirmations ou expéditions.',
      'Vérifier les clés API Email/SMS/WhatsApp et relancer via Notifications.',
      jsonb_build_object('count', v_cnt)
    );
  else
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'File notifications (outbox)', 'صندوق الإشعارات',
      'NON_CONFIGURE', 'information',
      'La table notification_outbox (migration 0051) n''est pas encore activée.',
      'جدول notification_outbox غير مفعل بعد.',
      'Appliquer la migration 0051_notification_outbox.sql.'
    );
  end if;

  -- 13. Marketing & SEO: produits publiés sans description FR ou AR
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and (coalesce(btrim(p.description_fr), '') = '' or coalesce(btrim(p.description_ar), '') = '');
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Marketing & SEO', 'seo_missing_bilingual_desc',
    'Descriptions FR/AR incomplètes', 'أوصاف المنتجات بالفرنسية/العربية غير مكتملة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s produit(s) publié(s) sans description complète FR + AR.', v_cnt),
    format('%s منتج منشور بوصف ناقص بالفرنسية أو العربية.', v_cnt),
    'Impact SEO et compréhension client en RTL.',
    'Compléter via Rédaction IA ou fiche produit.',
    jsonb_build_object('count', v_cnt)
  );

  -- 14. Contrôles transparents NON_TESTE / NON_CONFIGURE (Section 16.5)
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
  values
    (v_run_id, 'Sécurité', 'sec_mfa_enforcement', 'Vérification MFA administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'A_SURVEILLER', 'information', 'MFA AAL2 requis pour les accès administrateurs ; vérifier que chaque compte admin a un facteur TOTP actif.', 'المصادقة الثنائية مطلوبة للمسؤولين.', 'Activer TOTP sur chaque compte admin/direction dans Paramètres > Sécurité & MFA.'),
    (v_run_id, 'Sauvegardes', 'backup_restore_drill', 'Test de restauration sauvegarde chiffrée', 'اختبار استعادة النسخة الاحتياطية', 'NON_TESTE', 'information', 'La restauration réelle d''un dump chiffré (db-backup.yml) requiert une validation humaine périodique sur environnement isolé.', 'يتطلب اختبار الاستعادة تحققاً يدوياً دورياً.', 'Exécuter un test de restauration et consigner la date.'),
    (v_run_id, 'Performance', 'perf_load_test_500', 'Test de montée en charge 300–500 cmd/j', 'اختبار التحمل 300-500 طلب/يوم', 'NON_TESTE', 'information', 'Les tests de charge ne s''exécutent pas automatiquement en production.', 'اختبارات التحمل لا تُنفذ تلقائياً في بيئة الإنتاج.', 'Lancer un test de charge sur staging avant pic commercial.');

  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = v_run_id;

  v_score := greatest(0, least(100, 100 - (v_crit * 20) - (v_maj * 8) - (v_min * 3)));

  update public.audit_runs
  set
    finished_at = clock_timestamp(),
    duration_ms = greatest(1, extract(milliseconds from (clock_timestamp() - v_started))::integer),
    score_100 = v_score,
    summary = jsonb_build_object(
      'critique', v_crit,
      'majeur', v_maj,
      'mineur', v_min,
      'ok', v_ok,
      'untested', v_untested
    )
  where id = v_run_id;

  perform public.log_audit_event('audit_total', 'run', 'audit_run', v_run_id::text, format('Audit Total exécuté — Score %s/100', v_score));
  return v_run_id;
end;
$$;
revoke all on function public.run_audit_total(text, text) from public;
grant execute on function public.run_audit_total(text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
