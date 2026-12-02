-- 0066: Lot C — AUDIT TOTAL (18 domains, faulty entities, immutability, manual checklists,
-- single-domain rerun, critical alerts), real 8-event automation sweep (incl. back-in-stock
-- notifications), and store_settings change traceability.
-- Strictly additive, idempotent, zero DROP/DELETE statements.

-- =====================================================================
-- 1. Immutability guards on audit_runs & audit_findings (Section 16.7)
-- =====================================================================
create or replace function public._trg_audit_runs_immutable()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'audit_records_immutable';
  end if;
  if tg_op = 'UPDATE' and old.finished_at is not null then
    raise exception 'audit_run_immutable';
  end if;
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_immutable() from public, anon, authenticated;

create or replace trigger trg_audit_runs_immutable
  before update or delete on public.audit_runs
  for each row
  execute function public._trg_audit_runs_immutable();

create or replace function public._trg_audit_findings_immutable()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'audit_records_immutable';
  end if;
  if tg_op = 'UPDATE' and (
    new.run_id is distinct from old.run_id
    or new.domain is distinct from old.domain
    or new.check_key is distinct from old.check_key
    or new.status is distinct from old.status
    or new.severity is distinct from old.severity
    or new.description_fr is distinct from old.description_fr
    or new.evidence is distinct from old.evidence
  ) then
    raise exception 'audit_finding_core_immutable';
  end if;
  return new;
end;
$$;
revoke all on function public._trg_audit_findings_immutable() from public, anon, authenticated;

create or replace trigger trg_audit_findings_immutable
  before update or delete on public.audit_findings
  for each row
  execute function public._trg_audit_findings_immutable();

-- =====================================================================
-- 2. Manual compliance checklists (Backups, PCA/PRA, Load test, MFA, SLA)
-- =====================================================================
create table if not exists public.audit_manual_checks (
  id uuid primary key default gen_random_uuid(),
  check_key text not null unique,
  domain text not null,
  title_fr text not null,
  title_ar text not null,
  guidance_fr text not null,
  cadence_days integer not null default 30 check (cadence_days >= 1),
  status text not null default 'pending' check (status in ('pending', 'passed', 'failed')),
  evidence_note text,
  checked_by uuid references auth.users(id) on delete set null,
  checked_by_email text,
  checked_at timestamptz,
  next_due_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.audit_manual_checks enable row level security;
revoke all on table public.audit_manual_checks from anon;
grant select on table public.audit_manual_checks to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'audit_manual_checks' and policyname = 'audit_manual_checks_staff_select'
  ) then
    create policy "audit_manual_checks_staff_select" on public.audit_manual_checks
      for select to authenticated
      using (public.has_staff_permission('audit.view') or public.is_admin());
  end if;
end $$;

insert into public.audit_manual_checks (check_key, domain, title_fr, title_ar, guidance_fr, cadence_days)
values
  ('sec_mfa_enforcement', 'Sécurité', 'Vérification MFA/TOTP des comptes administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'Vérifier dans Paramètres > Sécurité que chaque compte Admin / Direction dispose d''un facteur TOTP actif.', 30),
  ('backup_restore_drill', 'Sauvegardes', 'Test de restauration d''une sauvegarde chiffrée', 'اختبار استعادة النسخة الاحتياطية المشفرة', 'Restaurer un dump récent (workflow db-backup.yml) sur une base isolée et vérifier l''intégrité des commandes et du stock.', 30),
  ('perf_load_test_500', 'Performance', 'Test de montée en charge 300–500 cmd/j', 'اختبار التحمل 300-500 طلب/يوم', 'Exécuter un test de charge sur staging (checkout + catalogue + recherche) avant chaque pic promotionnel.', 90),
  ('pca_pra_review', 'Sauvegardes', 'Revue du Plan de Continuité & Reprise (PCA/PRA)', 'مراجعة خطة استمرارية الأعمال والتعافي', 'Vérifier les accès d''urgence Supabase/Vercel/DNS, les contacts transporteurs et le RTO/RPO cible.', 90),
  ('carrier_sla_review', 'Livraison', 'Revue mensuelle SLA transporteurs & taux de retours', 'مراجعة أداء شركات التوصيل ونسبة الإرجاع', 'Analyser les délais de livraison et délais de reversement COD par transporteur dans Livraison & COD > Ancienneté.', 30)
on conflict (check_key) do nothing;

create or replace function public.record_manual_audit_check(
  _check_key text,
  _status text,
  _evidence_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_row public.audit_manual_checks%rowtype;
begin
  if not (public.has_staff_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  if _status not in ('passed', 'failed', 'pending') then
    raise exception 'invalid_status';
  end if;

  select email into v_email from auth.users where id = auth.uid();

  update public.audit_manual_checks
  set status = _status,
      evidence_note = nullif(btrim(coalesce(_evidence_note, '')), ''),
      checked_by = auth.uid(),
      checked_by_email = v_email,
      checked_at = now(),
      next_due_at = case when _status = 'passed' then now() + make_interval(days => cadence_days) else now() end,
      updated_at = now()
  where check_key = _check_key
  returning * into v_row;

  if not found then
    raise exception 'manual_check_not_found';
  end if;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'audit_total',
      'manual_check.recorded',
      format('Contrôle manuel %s validé (%s)', _check_key, _status),
      'audit_manual_check',
      v_row.id::text,
      jsonb_build_object('check_key', _check_key, 'status', _status, 'evidence_note', v_row.evidence_note)
    );
  end if;

  return to_jsonb(v_row);
end;
$$;
revoke all on function public.record_manual_audit_check(text, text, text) from public;
grant execute on function public.record_manual_audit_check(text, text, text) to authenticated;

-- =====================================================================
-- 3. Store settings change traceability trigger (Section 12)
-- =====================================================================
create or replace function public._trg_store_settings_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_diff jsonb := '{}'::jsonb;
  v_key text;
begin
  for v_key in select jsonb_object_keys(v_new)
  loop
    if v_key <> 'updated_at' and (v_old -> v_key) is distinct from (v_new -> v_key) then
      v_diff := v_diff || jsonb_build_object(
        v_key,
        jsonb_build_object('before', v_old -> v_key, 'after', v_new -> v_key)
      );
    end if;
  end loop;

  if v_diff <> '{}'::jsonb and auth.uid() is not null then
    perform public.log_audit_event(
      'settings',
      'store_settings.updated',
      'Paramètres boutique modifiés',
      'store_settings',
      'singleton',
      v_diff
    );
  end if;
  return new;
end;
$$;
revoke all on function public._trg_store_settings_audit() from public, anon, authenticated;

create or replace trigger trg_store_settings_audit
  after update on public.store_settings
  for each row
  execute function public._trg_store_settings_audit();

-- =====================================================================
-- 4. Expanded 18-domain AUDIT TOTAL with faulty entities, single-domain
--    rerun (_scope = 'domain:<Name>') and automatic critical admin alert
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
  v_scope text := coalesce(nullif(btrim(_scope), ''), 'full');
  v_only_domain text := case when v_scope like 'domain:%' then nullif(btrim(substring(v_scope from 8)), '') else null end;
  v_cnt integer;
  v_entities jsonb;
  v_alert_days integer := 7;
  v_crit integer := 0;
  v_maj integer := 0;
  v_min integer := 0;
  v_ok integer := 0;
  v_untested integer := 0;
  v_score integer := 100;
  v_ai_enabled boolean := true;
  v_ai_budget numeric := null;
  v_mc record;
  v_admin_id uuid;
begin
  if auth.uid() is not null and not (public.has_staff_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if auth.uid() is not null then
    select email into v_email from auth.users where id = auth.uid();
  else
    v_email := 'system-cron';
  end if;
  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  insert into public.audit_runs (run_by, actor_email, scope, app_version, started_at)
  values (auth.uid(), v_email, v_scope, coalesce(nullif(btrim(_app_version), ''), '1.0.0'), v_started)
  returning id into v_run_id;

  -- Domain 1: Catalogue
  if v_only_domain is null or v_only_domain = 'Catalogue' then
    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', name_fr, 'slug', slug)), '[]'::jsonb)
    into v_cnt, v_entities
    from (
      select p.id, p.name_fr, p.slug from public.products p
      where p.status = 'published'
        and not exists (select 1 from public.product_images pi where pi.product_id = p.id)
      order by p.created_at desc limit 10
    ) s;
    select count(*) into v_cnt from public.products p
    where p.status = 'published' and not exists (select 1 from public.product_images pi where pi.product_id = p.id);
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );

    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', name_fr, 'price', price, 'promo', promo_price)), '[]'::jsonb)
    into v_entities
    from (
      select p.id, p.name_fr, p.price, p.promo_price from public.products p
      where p.promo_price is not null and p.promo_price >= p.price limit 10
    ) s;
    select count(*) into v_cnt from public.products p where p.promo_price is not null and p.promo_price >= p.price;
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 2: Stock
  if v_only_domain is null or v_only_domain = 'Stock' then
    select coalesce(jsonb_agg(jsonb_build_object('id', i.variant_id, 'label', pv.sku, 'available', i.available, 'reserved', i.reserved)), '[]'::jsonb)
    into v_entities
    from (
      select variant_id, available, reserved from public.inventory where available < 0 or reserved < 0 limit 10
    ) i
    left join public.product_variants pv on pv.id = i.variant_id;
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );

    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', batch_code, 'qty', quantity_remaining)), '[]'::jsonb)
    into v_entities
    from (
      select id, batch_code, quantity_remaining from public.stock_batches
      where quantity_remaining > 0 and unit_landed_cost_tnd <= 0 limit 10
    ) s;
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 3: Commandes
  if v_only_domain is null or v_only_domain = 'Commandes' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', reference, 'total', total)), '[]'::jsonb)
    into v_entities
    from (
      select o.id, o.reference, o.total from public.orders o
      where o.archived_at is null
        and abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total - coalesce(o.gift_card_amount, 0))) > 0.05
      limit 10
    ) s;
    select count(*) into v_cnt from public.orders o
    where o.archived_at is null
      and abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total - coalesce(o.gift_card_amount, 0))) > 0.05;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Commandes', 'orders_total_mismatch',
      'Cohérence des totaux commandes', 'تطابق مجاميع الطلبات',
      case when v_cnt > 0 then 'ERREUR' else 'OK' end,
      case when v_cnt > 0 then 'critique' else 'information' end,
      format('%s commande(s) avec écart entre total et sous-total + livraison - remise - carte cadeau.', v_cnt),
      format('%s طلب بفرق في الحساب الإجمالي.', v_cnt),
      'Écart comptable et risque d''erreur d''encaissement COD.',
      'Vérifier les lignes et remises des commandes concernées.',
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );

    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', reference, 'city', city)), '[]'::jsonb)
    into v_entities
    from (
      select o.id, o.reference, o.city from public.orders o
      where o.archived_at is null and o.status = 'pending' and o.created_at < now() - interval '48 hours'
      order by o.created_at asc limit 10
    ) s;
    select count(*) into v_cnt from public.orders o
    where o.archived_at is null and o.status = 'pending' and o.created_at < now() - interval '48 hours';
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Commandes', 'orders_pending_overdue',
      'Commandes en attente > 48h', 'طلبات معلقة لأكثر من 48 ساعة',
      case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
      case when v_cnt > 0 then 'majeur' else 'information' end,
      format('%s commande(s) non confirmée(s) depuis plus de 48h.', v_cnt),
      format('%s طلب غير مؤكد منذ أكثر من 48 ساعة.', v_cnt),
      'Risque élevé d''annulation client et stock bloqué.',
      'Appeler ou confirmer les commandes en attente dans Commandes.',
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 4: COD & paiements
  if v_only_domain is null or v_only_domain = 'COD & paiements' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', reference, 'total', total)), '[]'::jsonb)
    into v_entities
    from (
      select o.id, o.reference, o.total from public.orders o
      where o.archived_at is null and o.status = 'delivered' and o.payment_method = 'cod'
        and o.payment_status != 'paid' and o.delivered_at < now() - make_interval(days => v_alert_days)
        and not exists (select 1 from public.cash_collections cc where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected)
      order by o.delivered_at asc limit 10
    ) s;
    select count(*) into v_cnt from public.orders o
    where o.archived_at is null and o.status = 'delivered' and o.payment_method = 'cod'
      and o.payment_status != 'paid' and o.delivered_at < now() - make_interval(days => v_alert_days)
      and not exists (select 1 from public.cash_collections cc where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected);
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
      jsonb_build_object('count', v_cnt, 'threshold_days', v_alert_days, 'entities', v_entities)
    );

    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', reference, 'variance', variance_tnd)), '[]'::jsonb)
    into v_cnt, v_entities
    from (select id, reference, variance_tnd from public.cod_remittances where status = 'disputed' limit 10) s;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'COD & paiements', 'cod_disputed_remittances',
      'Bordereaux COD en litige (écart)', 'كشوفات COD بها فارق مالي',
      case when v_cnt > 0 then 'ERREUR' else 'OK' end,
      case when v_cnt > 0 then 'majeur' else 'information' end,
      format('%s bordereau(x) de reversement transporteur avec écart de montant.', v_cnt),
      format('%s كشف تحويل به فارق في المبلغ المستلم.', v_cnt),
      'Perte directe de trésorerie COD.',
      'Contacter le transporteur avec le justificatif dans Livraison & COD > Réconciliation.',
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 5: Livraison
  if v_only_domain is null or v_only_domain = 'Livraison' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', order_reference)), '[]'::jsonb)
    into v_entities
    from (
      select id, order_reference from public.delivery_shipments
      where status in ('picked_up', 'in_transit', 'out_for_delivery')
        and coalesce(btrim(tracking_number), '') = '' limit 10
    ) s;
    select count(*) into v_cnt from public.delivery_shipments ds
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 6: Importations
  if v_only_domain is null or v_only_domain = 'Importations' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', reference, 'expenses', total_expenses_tnd)), '[]'::jsonb)
    into v_entities
    from (
      select s.id, s.reference, s.total_expenses_tnd from public.import_shipments s
      where s.total_expenses_tnd > 0
        and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id)
      limit 10
    ) q;
    select count(*) into v_cnt from public.import_shipments s
    where s.total_expenses_tnd > 0 and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 7: Achats locaux & fournisseurs
  if v_only_domain is null or v_only_domain = 'Achats locaux' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', ref, 'due', due_date)), '[]'::jsonb)
    into v_entities
    from (
      select po.id, po.po_number as ref, po.due_date from public.purchase_orders po
      where po.payment_status != 'paid' and po.due_date is not null and po.due_date < current_date
      union all
      select si.id, si.invoice_number as ref, si.due_date from public.supplier_invoices si
      where si.status not in ('paid', 'cancelled') and si.due_date is not null and si.due_date < current_date
      limit 10
    ) q;
    select (
      (select count(*) from public.purchase_orders po where po.payment_status != 'paid' and po.due_date is not null and po.due_date < current_date)
      +
      (select count(*) from public.supplier_invoices si where si.status not in ('paid', 'cancelled') and si.due_date is not null and si.due_date < current_date)
    ) into v_cnt;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Achats locaux', 'local_overdue_payables',
      'Échéances fournisseurs dépassées (PO & Factures)', 'فواتير وأوامر شراء موردين متأخرة الدفع',
      case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
      case when v_cnt > 0 then 'mineur' else 'information' end,
      format('%s échéance(s) fournisseur impayée(s) dépassée(s).', v_cnt),
      format('%s فاتورة أو أمر شراء متأخر عن تاريخ الاستحقاق.', v_cnt),
      'Risque de blocage d''approvisionnement.',
      'Planifier le règlement dans Fournisseurs & Paiements.',
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 8: Finance
  if v_only_domain is null or v_only_domain = 'Finance' then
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
  end if;

  -- Domain 9: Retours & SAV
  if v_only_domain is null or v_only_domain = 'Retours & SAV' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', reference)), '[]'::jsonb)
    into v_entities
    from (
      select id, reference from public.returns
      where status = 'requested' and created_at < now() - interval '5 days'
      limit 10
    ) s;
    select count(*) into v_cnt from public.returns where status = 'requested' and created_at < now() - interval '5 days';
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Retours & SAV', 'returns_pending_sla',
      'Demandes de retour sans réponse > 5 jours', 'طلبات إرجاع بدون رد لأكثر من 5 أيام',
      case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
      case when v_cnt > 0 then 'mineur' else 'information' end,
      format('%s demande(s) de retour en attente de validation depuis > 5 j.', v_cnt),
      format('%s طلب إرجاع بانتظار المراجعة منذ أكثر من 5 أيام.', v_cnt),
      'Insatisfaction client et litiges SAV.',
      'Traiter les demandes en attente dans Retours & SAV.',
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 10: CRM & service
  if v_only_domain is null or v_only_domain = 'CRM & service' then
    select count(*) into v_cnt
    from (
      select btrim(phone) from public.crm_contacts
      where not is_archived and coalesce(btrim(phone), '') <> ''
      group by btrim(phone) having count(*) > 1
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
  end if;

  -- Domain 11: Clients & Fidélité
  if v_only_domain is null or v_only_domain = 'Clients & Fidélité' then
    select count(*) into v_cnt from public.back_in_stock_alerts b
    join public.inventory i on i.variant_id = b.variant_id
    where b.status = 'pending' and i.available > 0;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Clients & Fidélité', 'stock_alerts_waiting_dispatch',
      'Alertes retour en stock à notifier', 'تنبيهات توفر المخزون بانتظار الإرسال',
      case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
      case when v_cnt > 0 then 'mineur' else 'information' end,
      format('%s alerte(s) client en attente alors que l''article est de nouveau en stock.', v_cnt),
      format('%s تنبيه بانتظار الإشعار رغم توفر المنتج.', v_cnt),
      'Ventes potentielles non converties.',
      'Lancer le balayage des automatisations dans Automatisations.',
      jsonb_build_object('count', v_cnt)
    );
  end if;

  -- Domain 12: Marketing & SEO
  if v_only_domain is null or v_only_domain = 'Marketing & SEO' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', name_fr, 'slug', slug)), '[]'::jsonb)
    into v_entities
    from (
      select p.id, p.name_fr, p.slug from public.products p
      where p.status = 'published'
        and (coalesce(btrim(p.description_fr), '') = '' or coalesce(btrim(p.description_ar), '') = '')
      limit 10
    ) s;
    select count(*) into v_cnt from public.products p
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
      jsonb_build_object('count', v_cnt, 'entities', v_entities)
    );
  end if;

  -- Domain 13: Intégrations
  if v_only_domain is null or v_only_domain = 'Intégrations' then
    select count(*) into v_cnt from public.notification_outbox where status in ('failed', 'dead');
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
  end if;

  -- Domain 14: Automatisations
  if v_only_domain is null or v_only_domain = 'Automatisations' then
    select count(*) into v_cnt from public.automation_executions
    where status = 'failed' and executed_at > now() - interval '7 days';
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Automatisations', 'automations_recent_failures',
      'Exécutions d''automatisations en échec (7j)', 'عمليات أتمتة فاشلة خلال 7 أيام',
      case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
      case when v_cnt > 0 then 'mineur' else 'information' end,
      format('%s exécution(s) d''automatisation en erreur sur les 7 derniers jours.', v_cnt),
      format('%s عملية أتمتة فاشلة خلال آخر 7 أيام.', v_cnt),
      'Alertes opérationnelles potentiellement manquées.',
      'Consulter le journal dans Automatisations.',
      jsonb_build_object('count', v_cnt)
    );
  end if;

  -- Domain 15: Gouvernance IA
  if v_only_domain is null or v_only_domain = 'Gouvernance IA' then
    select coalesce(ai_enabled, true), monthly_budget_usd
    into v_ai_enabled, v_ai_budget
    from public.ai_provider_settings
    limit 1;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Gouvernance IA', 'ai_budget_guard',
      'Plafond mensuel & gouvernance IA', 'السقف الشهري وحوكمة الذكاء الاصطناعي',
      case when v_ai_enabled and v_ai_budget is null then 'A_SURVEILLER' else 'OK' end,
      case when v_ai_enabled and v_ai_budget is null then 'mineur' else 'information' end,
      case
        when not v_ai_enabled then 'IA désactivée globalement (kill-switch actif).'
        when v_ai_budget is null then 'IA active sans plafond budgétaire mensuel défini.'
        else format('IA active avec plafond mensuel configuré à %s USD.', v_ai_budget::text)
      end,
      case
        when not v_ai_enabled then 'الذكاء الاصطناعي متوقف حالياً.'
        when v_ai_budget is null then 'الذكاء الاصطناعي مفعل بدون سقف شهري.'
        else format('الذكاء الاصطناعي مفعل بسقف شهري %s دولار.', v_ai_budget::text)
      end,
      'Risque de dérive des coûts API IA.',
      'Définir un budget mensuel USD dans Paramètres > Fournisseur IA.',
      jsonb_build_object('ai_enabled', v_ai_enabled, 'monthly_budget_usd', v_ai_budget)
    );
  end if;

  -- Domains 16, 17, 18: Manual compliance controls (Sécurité, Sauvegardes, Performance)
  for v_mc in
    select * from public.audit_manual_checks
    where v_only_domain is null or domain = v_only_domain
    order by domain, check_key
  loop
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action, evidence)
    values (
      v_run_id,
      v_mc.domain,
      v_mc.check_key,
      v_mc.title_fr,
      v_mc.title_ar,
      case
        when v_mc.status = 'passed' and v_mc.next_due_at is not null and v_mc.next_due_at > now() then 'OK'
        when v_mc.status = 'failed' then 'ERREUR'
        when v_mc.status = 'passed' then 'A_SURVEILLER'
        else 'NON_TESTE'
      end,
      case
        when v_mc.status = 'failed' then 'majeur'
        when v_mc.status = 'passed' and (v_mc.next_due_at is null or v_mc.next_due_at <= now()) then 'mineur'
        else 'information'
      end,
      case
        when v_mc.status = 'passed' and v_mc.next_due_at > now() then format('Validé le %s par %s. %s', to_char(v_mc.checked_at, 'DD/MM/YYYY'), coalesce(v_mc.checked_by_email, 'admin'), coalesce(v_mc.evidence_note, ''))
        when v_mc.status = 'failed' then format('Échec constaté le %s : %s', to_char(v_mc.checked_at, 'DD/MM/YYYY'), coalesce(v_mc.evidence_note, 'Action requise'))
        when v_mc.status = 'passed' then format('Validation expirée (dernière : %s). Nouveau contrôle requis.', to_char(v_mc.checked_at, 'DD/MM/YYYY'))
        else v_mc.guidance_fr
      end,
      v_mc.title_ar,
      v_mc.guidance_fr,
      jsonb_build_object('manual_status', v_mc.status, 'checked_at', v_mc.checked_at, 'next_due_at', v_mc.next_due_at)
    );
  end loop;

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

  -- Automatic alert to admins whenever critical findings appear
  if v_crit > 0 and to_regclass('public.notifications') is not null then
    for v_admin_id in
      select distinct user_id from public.user_roles where role = 'admin'
    loop
      insert into public.notifications (user_id, event_key, channel, title, title_ar, body, body_ar, link, status)
      values (
        v_admin_id,
        'audit_critical',
        'in_app',
        format('AUDIT TOTAL : %s alerte(s) critique(s) — Score %s/100', v_crit, v_score),
        format('التدقيق الشامل: %s تنبيه حرج — النتيجة %s/100', v_crit, v_score),
        'Des anomalies critiques ont été détectées lors du dernier Audit Total. Action immédiate recommandée.',
        'تم اكتشاف أخطاء حرجة في التدقيق الشامل الأخير.',
        '/admin/audit-total',
        'unread'
      );
    end loop;
  end if;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'audit_total',
      'run',
      format('Audit Total (%s) exécuté — Score %s/100', v_scope, v_score),
      'audit_run',
      v_run_id::text,
      jsonb_build_object('scope', v_scope, 'score_100', v_score, 'critique', v_crit, 'majeur', v_maj, 'mineur', v_min)
    );
  else
    insert into public.audit_logs (actor_email, module, action, entity, entity_id, summary, details)
    values (
      'system-cron',
      'audit_total',
      'run',
      'audit_run',
      v_run_id::text,
      format('Audit Total planifié (%s) exécuté — Score %s/100', v_scope, v_score),
      jsonb_build_object('scope', v_scope, 'score_100', v_score, 'critique', v_crit, 'majeur', v_maj, 'mineur', v_min)
    );
  end if;

  return v_run_id;
end;
$$;
revoke all on function public.run_audit_total(text, text) from public;
grant execute on function public.run_audit_total(text, text) to authenticated, service_role;

-- =====================================================================
-- 5. Real 8-event Automation Sweep RPC (Section 13)
-- =====================================================================
create or replace function public.run_automation_sweep()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alert_days integer := 7;
  v_low_stock integer := 0;
  v_back_in_stock integer := 0;
  v_pending_orders integer := 0;
  v_cod_overdue integer := 0;
  v_supplier_due integer := 0;
  v_import_unalloc integer := 0;
  v_abandoned integer := 0;
  v_audit_alerts integer := 0;
  v_bis record;
  v_ch text;
  v_rec text;
  v_wf record;
  v_events jsonb;
begin
  if auth.uid() is not null and not (
    public.has_staff_permission('automations.manage')
    or public.has_staff_permission('settings.manage')
    or public.is_admin()
  ) then
    raise exception 'forbidden';
  end if;

  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  -- 1. Low stock variants
  select count(*) into v_low_stock
  from public.inventory i
  join public.product_variants pv on pv.id = i.variant_id and pv.is_active
  where i.available <= i.low_stock_threshold;

  -- 2. Back-in-stock alerts -> enqueue notification_outbox & mark notified
  for v_bis in
    select b.id, b.product_id, b.variant_id, b.phone, b.email, b.locale, p.name_fr, p.slug
    from public.back_in_stock_alerts b
    join public.products p on p.id = b.product_id
    left join public.inventory i on i.variant_id = b.variant_id
    where b.status = 'pending'
      and (
        (b.variant_id is not null and coalesce(i.available, 0) > 0)
        or (b.variant_id is null and exists (
          select 1 from public.product_variants pv2
          join public.inventory i2 on i2.variant_id = pv2.id
          where pv2.product_id = b.product_id and pv2.is_active and i2.available > 0
        ))
      )
    for update of b skip locked
    limit 50
  loop
    v_ch := case when coalesce(v_bis.email, '') <> '' then 'email' else 'sms' end;
    v_rec := case when v_ch = 'email' then v_bis.email else v_bis.phone end;
    if v_rec is not null then
      insert into public.notification_outbox (channel, event, recipient, payload, dedupe_key)
      values (
        v_ch,
        'back_in_stock',
        v_rec,
        jsonb_build_object('product_name', v_bis.name_fr, 'slug', v_bis.slug, 'locale', v_bis.locale),
        'bis:' || v_bis.id::text
      )
      on conflict (dedupe_key) do nothing;
    end if;
    update public.back_in_stock_alerts
    set status = 'notified', notified_at = now()
    where id = v_bis.id;
    v_back_in_stock := v_back_in_stock + 1;
  end loop;

  -- 3. Pending orders > 24h
  select count(*) into v_pending_orders
  from public.orders
  where archived_at is null and status = 'pending' and created_at < now() - interval '24 hours';

  -- 4. COD delivered unreconciled > threshold
  select count(*) into v_cod_overdue
  from public.delivery_shipments
  where status = 'delivered'
    and reconciliation_status = 'unreconciled'
    and coalesce(delivered_at, updated_at) < now() - make_interval(days => v_alert_days);

  -- 5. Supplier overdue payables (PO + supplier_invoices)
  select (
    (select count(*) from public.purchase_orders where payment_status != 'paid' and due_date is not null and due_date < current_date)
    +
    (select count(*) from public.supplier_invoices where status not in ('paid', 'cancelled') and due_date is not null and due_date < current_date)
  ) into v_supplier_due;

  -- 6. Import shipments with expenses not allocated
  select count(*) into v_import_unalloc
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);

  -- 7. Abandoned carts > 2h
  select count(*) into v_abandoned
  from public.abandoned_carts
  where status = 'abandoned' and updated_at < now() - interval '2 hours';

  -- 8. Latest audit run score < 80 or critical > 0
  select count(*) into v_audit_alerts
  from (
    select score_100, coalesce((summary->>'critique')::int, 0) as crit
    from public.audit_runs
    order by started_at desc
    limit 1
  ) last_run
  where last_run.score_100 < 80 or last_run.crit > 0;

  v_events := jsonb_build_object(
    'low_stock', v_low_stock,
    'back_in_stock_notified', v_back_in_stock,
    'pending_orders_24h', v_pending_orders,
    'cod_overdue', v_cod_overdue,
    'supplier_due_overdue', v_supplier_due,
    'import_unallocated', v_import_unalloc,
    'abandoned_carts_2h', v_abandoned,
    'audit_critical_alert', v_audit_alerts
  );

  -- Record execution on matching active workflows
  for v_wf in
    select id, name_fr, trigger_event, actions
    from public.automation_workflows
    where is_active = true
  loop
    if (v_wf.trigger_event = 'low_stock' and v_low_stock > 0)
       or (v_wf.trigger_event = 'abandoned_cart' and v_abandoned > 0)
       or (v_wf.trigger_event = 'order_created' and v_pending_orders > 0)
       or (v_wf.trigger_event = 'cod_collected' and v_cod_overdue > 0)
    then
      insert into public.automation_executions (
        workflow_id, workflow_name, trigger_event, trigger_payload, status, steps_executed, executed_by
      )
      values (
        v_wf.id,
        v_wf.name_fr,
        v_wf.trigger_event,
        v_events,
        'completed',
        coalesce(v_wf.actions, '[]'::jsonb),
        auth.uid()
      );
      update public.automation_workflows
      set run_count = run_count + 1, last_run_at = now(), updated_at = now()
      where id = v_wf.id;
    end if;
  end loop;

  -- Also log one summary sweep execution
  insert into public.automation_executions (
    workflow_id, workflow_name, trigger_event, trigger_payload, status, steps_executed, executed_by
  )
  values (
    null,
    'Balayage automatique (8 événements)',
    'system_sweep',
    v_events,
    'completed',
    jsonb_build_array(
      jsonb_build_object('type', 'sweep', 'label', format('Stock bas: %s · Retour stock: %s · Cmd >24h: %s · COD: %s', v_low_stock, v_back_in_stock, v_pending_orders, v_cod_overdue))
    ),
    auth.uid()
  );

  return v_events;
end;
$$;
revoke all on function public.run_automation_sweep() from public;
grant execute on function public.run_automation_sweep() to authenticated, service_role;

notify pgrst, 'reload schema';
