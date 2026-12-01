-- 0061: P0 Module AUDIT TOTAL + Import/Local separation + FIFO/CMP batch allocation + COD aging.
-- Additive and idempotent.

-- =====================================================================
-- 1. Import vs Local origin separation & valuation settings
-- =====================================================================
alter table public.suppliers
  add column if not exists origin_type text not null default 'LOCAL'
  check (origin_type in ('IMPORT', 'LOCAL'));

update public.suppliers
set origin_type = 'IMPORT'
where lower(coalesce(country, '')) not in ('tunisie', 'tunisia', 'tn');

alter table public.purchase_orders
  add column if not exists origin_type text not null default 'LOCAL'
  check (origin_type in ('IMPORT', 'LOCAL'));

alter table public.purchase_orders
  add column if not exists due_date date;

update public.purchase_orders po
set origin_type = s.origin_type
from public.suppliers s
where po.supplier_id = s.id;

alter table public.import_shipments
  add column if not exists estimated_expenses_tnd numeric(12,3) not null default 0;

alter table public.stock_batches
  add column if not exists origin_type text not null default 'LOCAL'
  check (origin_type in ('IMPORT', 'LOCAL'));

update public.stock_batches sb
set origin_type = 'IMPORT'
where sb.shipment_id is not null
   or exists (
     select 1 from public.purchase_orders po
     where po.id = sb.purchase_order_id and po.origin_type = 'IMPORT'
   );

alter table public.store_settings
  add column if not exists stock_valuation_method text not null default 'FIFO'
  check (stock_valuation_method in ('FIFO', 'CMP'));

alter table public.store_settings
  add column if not exists cod_reconcile_alert_days integer not null default 7
  check (cod_reconcile_alert_days >= 1);

-- Track which batch (IMPORT vs LOCAL) fulfilled each order line
create table if not exists public.order_batch_allocations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  batch_id uuid references public.stock_batches(id) on delete set null,
  origin_type text not null default 'LOCAL' check (origin_type in ('IMPORT', 'LOCAL')),
  quantity integer not null check (quantity > 0),
  unit_cost_tnd numeric(12,3) not null default 0 check (unit_cost_tnd >= 0),
  valuation_method text not null default 'FIFO' check (valuation_method in ('FIFO', 'CMP')),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_batch_alloc_order on public.order_batch_allocations(order_id);
create index if not exists idx_order_batch_alloc_batch on public.order_batch_allocations(batch_id);
create index if not exists idx_order_batch_alloc_origin on public.order_batch_allocations(origin_type);

alter table public.order_batch_allocations enable row level security;
grant select, insert on table public.order_batch_allocations to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'order_batch_allocations' and policyname = 'order_batch_alloc_staff_read'
  ) then
    create policy "order_batch_alloc_staff_read"
      on public.order_batch_allocations for select to authenticated
      using (public.is_staff());
  end if;
end $$;

create or replace function public.allocate_order_batches(_order_id uuid)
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
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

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
        select 1 from public.order_batch_allocations oba where oba.order_item_id = oi.id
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
revoke all on function public.allocate_order_batches(uuid) from public;
grant execute on function public.allocate_order_batches(uuid) to authenticated;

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
  where o.status not in ('cancelled', 'returned')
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
revoke all on function public.get_origin_financial_summary(timestamptz, timestamptz) from public;
grant execute on function public.get_origin_financial_summary(timestamptz, timestamptz) to authenticated;

-- =====================================================================
-- 2. Module AUDIT TOTAL (Section 16 P0)
-- =====================================================================
create table if not exists public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  run_by uuid references auth.users(id) on delete set null,
  actor_email text,
  scope text not null default 'full',
  app_version text not null default '1.0.0',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer not null default 0,
  score_100 integer not null default 0 check (score_100 >= 0 and score_100 <= 100),
  methodology text not null default 'Score pondéré sur les contrôles automatisés exécutés (Critique=-20, Majeur=-8, Mineur=-3). Les contrôles NON_TESTE et NON_CONFIGURE sont exclus du dénominateur OK.',
  summary jsonb not null default '{}'::jsonb
);

create index if not exists idx_audit_runs_started on public.audit_runs(started_at desc);

create table if not exists public.audit_findings (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id) on delete cascade,
  domain text not null,
  check_key text not null,
  title_fr text not null,
  title_ar text not null,
  status text not null check (status in ('OK', 'A_SURVEILLER', 'ERREUR', 'NON_TESTE', 'NON_CONFIGURE')),
  severity text not null check (severity in ('critique', 'majeur', 'mineur', 'information')),
  description_fr text not null,
  description_ar text not null,
  impact_fr text,
  probable_cause text,
  recommended_action text,
  entity_type text,
  entity_id text,
  evidence jsonb not null default '{}'::jsonb,
  assigned_to text,
  due_date date,
  resolution_status text not null default 'open' check (resolution_status in ('open', 'in_progress', 'resolved', 'accepted')),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_findings_run on public.audit_findings(run_id);
create index if not exists idx_audit_findings_domain on public.audit_findings(domain);

alter table public.audit_runs enable row level security;
alter table public.audit_findings enable row level security;
grant select, insert, update on table public.audit_runs to authenticated;
grant select, insert, update on table public.audit_findings to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='audit_runs' and policyname='audit_runs_staff_read') then
    create policy "audit_runs_staff_read" on public.audit_runs for select to authenticated
      using (public.has_permission('audit.view') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='audit_findings' and policyname='audit_findings_staff_all') then
    create policy "audit_findings_staff_all" on public.audit_findings for all to authenticated
      using (public.has_permission('audit.view') or public.is_admin())
      with check (public.has_permission('audit.view') or public.is_admin());
  end if;
end $$;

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
  if not (public.has_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  select email into v_email from auth.users where id = auth.uid();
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

  -- 4. Commandes: incohérence de total
  select count(*) into v_cnt
  from public.orders o
  where abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total)) > 0.05;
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

  -- 5. COD & Paiements: commandes livrées COD non rapprochées
  select count(*) into v_cnt
  from public.orders o
  where o.status = 'delivered'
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

  -- 6. Importations: dépenses saisies sans allocation de coût rendu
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

  -- 7. Achats locaux: commandes en retard de paiement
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

  -- 8. Finance: détection potentielle de paiement fournisseur en double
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

  -- 9. Marketing & SEO: produits publiés sans description FR ou AR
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

  -- 10. Contrôles transparents NON_TESTE / NON_CONFIGURE (Section 16.5 : ne jamais simuler "Tout est OK")
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
  values
    (v_run_id, 'Sécurité', 'sec_mfa_enforcement', 'Vérification MFA administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'A_SURVEILLER', 'information', 'Vérifier que chaque compte administrateur dispose d''un facteur TOTP actif dans Paramètres > Sécurité.', 'تأكد من تفعيل المصادقة الثنائية لكل مسؤول.', 'Activer TOTP sur chaque compte admin/direction.'),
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
grant execute on function public.run_audit_total(text, text) to authenticated;

notify pgrst, 'reload schema';
