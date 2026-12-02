-- 0071: AUDIT TOTAL (§16) — untested checks lower the score, backups are traced,
-- and missing automatic checks are added (catalogue, orders, security, delivery, backups).
-- Checks run from an AFTER INSERT trigger on audit_runs (same pattern as 0067/0069), so
-- run_audit_total is not rewritten; the score is recomputed when run_audit_total saves it.

-- ---------------------------------------------------------------------
-- Backups journal (fed by .github/workflows/db-backup.yml)
-- ---------------------------------------------------------------------
create table if not exists public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('success', 'failed')),
  size_bytes bigint,
  storage text not null default 'github-actions-artifact',
  retention_days integer,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists idx_backup_runs_created on public.backup_runs(created_at desc);

alter table public.backup_runs enable row level security;
drop policy if exists backup_runs_admin_read on public.backup_runs;
create policy backup_runs_admin_read on public.backup_runs for select to authenticated
  using (public.is_admin() or public.has_permission('audit.view'));
grant select on public.backup_runs to authenticated;
-- Inserts come from the backup job (database owner); no client write path.

-- ---------------------------------------------------------------------
-- Score: untested / unconfigured checks are never counted as OK (§16.5)
-- ---------------------------------------------------------------------
create or replace function public._trg_audit_runs_score()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_crit int; v_maj int; v_min int; v_ok int; v_untested int;
begin
  if new.finished_at is null then
    return new;
  end if;
  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = new.id;

  new.score_100 := greatest(0, least(100,
    100 - v_crit * 20 - v_maj * 8 - v_min * 3 - least(20, v_untested * 2)));
  new.summary := coalesce(new.summary, '{}'::jsonb) || jsonb_build_object(
    'critique', v_crit, 'majeur', v_maj, 'mineur', v_min, 'ok', v_ok, 'untested', v_untested);
  new.methodology :=
    'Score = 100 − 20 par anomalie critique − 8 par majeure − 3 par mineure − 2 par contrôle NON TESTÉ / NON CONFIGURÉ (plafonné à −20). '
    || 'Limites : seuls les contrôles automatiques listés sont vérifiés ; sécurité, conformité juridique/fiscale, paiement réel, '
    || 'restauration de sauvegarde et tests de charge exigent une validation humaine (contrôles manuels). '
    || 'Un score élevé ne signifie jamais « tout est sécurisé » ou « tout est conforme ».';
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_score() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_score on public.audit_runs;
create trigger trg_audit_runs_score
  before update on public.audit_runs
  for each row execute function public._trg_audit_runs_score();

-- ---------------------------------------------------------------------
-- Additional automatic checks
-- ---------------------------------------------------------------------
create or replace function public._audit_add(
  _run uuid,
  _domain text,
  _key text,
  _title_fr text,
  _title_ar text,
  _cnt integer,
  _bad_status text,
  _bad_severity text,
  _desc_fr text,
  _impact_fr text,
  _action text,
  _entities jsonb default '[]'::jsonb
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity,
    description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    _run, _domain, _key, _title_fr, _title_ar,
    case when _cnt > 0 then _bad_status else 'OK' end,
    case when _cnt > 0 then _bad_severity else 'information' end,
    format(_desc_fr, _cnt),
    format('%s عنصر معني.', _cnt),
    _impact_fr, _action,
    jsonb_build_object('count', _cnt, 'entities', coalesce(_entities, '[]'::jsonb))
  );
$$;
revoke all on function public._audit_add(uuid, text, text, text, text, integer, text, text, text, text, text, jsonb) from public, anon, authenticated;

create or replace function public._trg_audit_runs_coverage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_only text := case when new.scope like 'domain:%' then nullif(btrim(substring(new.scope from 8)), '') else null end;
  v_cnt integer;
  v_ent jsonb;
  v_last timestamptz;
begin
  -- Catalogue: active variants sold at 0 DT
  if v_only is null or v_only = 'Catalogue' then
    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'label', v.sku)) filter (where v.rn <= 10), '[]')
    into v_cnt, v_ent
    from (
      select pv.id, pv.sku, row_number() over (order by pv.sku) rn
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
      where pv.is_active and p.status = 'published' and pv.price <= 0
    ) v;
    perform public._audit_add(new.id, 'Catalogue', 'cat_zero_price', 'Variantes actives à 0 DT', 'متغيرات نشطة بسعر 0',
      v_cnt, 'ERREUR', 'majeur', '%s variante(s) active(s) vendue(s) à 0 DT.',
      'Commande possible sans chiffre d''affaires.', 'Corriger le prix ou désactiver la variante.', v_ent);

    -- Active products with no sellable stock on any variant
    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'label', x.name_fr)) filter (where x.rn <= 10), '[]')
    into v_cnt, v_ent
    from (
      select p.id, p.name_fr, row_number() over (order by p.name_fr) rn
      from public.products p
      where p.status = 'published'
        and not exists (
          select 1 from public.product_variants pv
          join public.inventory i on i.variant_id = pv.id
          where pv.product_id = p.id and pv.is_active and i.available > 0
        )
    ) x;
    perform public._audit_add(new.id, 'Catalogue', 'cat_active_without_stock', 'Produits actifs sans stock', 'منتجات نشطة بدون مخزون',
      v_cnt, 'A_SURVEILLER', 'mineur', '%s produit(s) actif(s) sans aucune variante en stock.',
      'Pages produit visibles mais non commandables.', 'Réapprovisionner, activer l''alerte « retour en stock » ou masquer le produit.', v_ent);
  end if;

  -- Commandes: probable duplicates (same phone and total within 2 h, last 30 days)
  if v_only is null or v_only = 'Commandes' then
    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'label', d.reference)) filter (where d.rn <= 10), '[]')
    into v_cnt, v_ent
    from (
      select o2.id, o2.reference, row_number() over (order by o2.created_at desc) rn
      from public.orders o2
      where o2.archived_at is null
        and o2.status not in ('cancelled', 'returned')
        and o2.created_at > now() - interval '30 days'
        and exists (
          select 1 from public.orders o1
          where o1.id <> o2.id
            and o1.phone = o2.phone
            and o1.total = o2.total
            and o1.status not in ('cancelled', 'returned')
            and o1.created_at < o2.created_at
            and o1.created_at > o2.created_at - interval '2 hours'
        )
    ) d;
    perform public._audit_add(new.id, 'Commandes', 'orders_probable_duplicates', 'Commandes en double probables', 'طلبات مكررة محتملة',
      v_cnt, 'A_SURVEILLER', 'majeur', '%s commande(s) avec même téléphone et même montant à moins de 2 h d''une autre.',
      'Double expédition et double réservation de stock.', 'Appeler le client puis annuler le doublon.', v_ent);
  end if;

  -- Sécurité: staff without a verified TOTP factor; staff accounts inactive for 90 days
  if v_only is null or v_only = 'Sécurité' then
    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', s.user_id, 'label', s.role)), '[]')
    into v_cnt, v_ent
    from (
      select distinct on (ur.user_id) ur.user_id, ur.role::text as role
      from public.user_roles ur
      where not exists (select 1 from auth.mfa_factors f where f.user_id = ur.user_id and f.status = 'verified')
    ) s;
    perform public._audit_add(new.id, 'Sécurité', 'sec_staff_without_mfa', 'Comptes du personnel sans MFA', 'حسابات موظفين بدون مصادقة ثنائية',
      v_cnt, 'ERREUR', 'critique', '%s compte(s) du personnel sans facteur TOTP vérifié.',
      'Un mot de passe volé suffit pour accéder au back-office.', 'Activer le TOTP (Paramètres > Sécurité) puis la MFA obligatoire.', v_ent);

    begin
      execute $q$
        select count(*) from public.user_roles ur
        join auth.users u on u.id = ur.user_id
        where coalesce(u.last_sign_in_at, u.created_at) < now() - interval '90 days'
      $q$ into v_cnt;
      perform public._audit_add(new.id, 'Sécurité', 'sec_inactive_staff', 'Comptes du personnel inactifs (90 j)', 'حسابات موظفين غير نشطة',
        v_cnt, 'A_SURVEILLER', 'majeur', '%s compte(s) du personnel sans connexion depuis 90 jours.',
        'Compte oublié = porte d''entrée non surveillée.', 'Retirer le rôle des comptes qui ne servent plus.');
    exception when undefined_column then
      insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
      values (new.id, 'Sécurité', 'sec_inactive_staff', 'Comptes du personnel inactifs (90 j)', 'حسابات موظفين غير نشطة',
        'NON_TESTE', 'information', 'Date de dernière connexion indisponible.', 'غير متوفر.', 'Vérifier manuellement dans Supabase Auth.');
    end;
  end if;

  -- Livraison: parcels stuck with the carrier for more than 7 days
  if v_only is null or v_only = 'Livraison' then
    select count(*), coalesce(jsonb_agg(jsonb_build_object('id', ds.id, 'label', coalesce(ds.tracking_number, ds.order_reference))) filter (where ds.rn <= 10), '[]')
    into v_cnt, v_ent
    from (
      select s.id, s.tracking_number, s.order_reference, row_number() over (order by s.updated_at) rn
      from public.delivery_shipments s
      where s.status in ('picked_up', 'in_transit', 'out_for_delivery')
        and s.updated_at < now() - interval '7 days'
    ) ds;
    perform public._audit_add(new.id, 'Livraison', 'delivery_stuck_in_transit', 'Colis bloqués chez le transporteur (> 7 j)', 'طرود عالقة لدى شركة التوصيل',
      v_cnt, 'A_SURVEILLER', 'majeur', '%s colis sans mise à jour transporteur depuis plus de 7 jours.',
      'COD non encaissé, client sans nouvelles.', 'Relancer le transporteur et le client.', v_ent);
  end if;

  -- Sauvegardes: last successful backup
  if v_only is null or v_only = 'Sauvegardes' then
    select max(created_at) into v_last from public.backup_runs where status = 'success';
    if v_last is null then
      insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action)
      values (new.id, 'Sauvegardes', 'backup_recent', 'Dernière sauvegarde réussie', 'آخر نسخة احتياطية ناجحة',
        'NON_CONFIGURE', 'critique', 'Aucune sauvegarde enregistrée.', 'لا توجد نسخة احتياطية مسجلة.',
        'Perte définitive des données en cas d''incident (plan gratuit sans sauvegarde Supabase).',
        'Configurer SUPABASE_DB_URL et BACKUP_PASSPHRASE dans GitHub Actions (workflow db-backup), puis lancer le workflow.');
    else
      insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
      values (new.id, 'Sauvegardes', 'backup_recent', 'Dernière sauvegarde réussie', 'آخر نسخة احتياطية ناجحة',
        case when v_last < now() - interval '36 hours' then 'ERREUR' else 'OK' end,
        case when v_last < now() - interval '36 hours' then 'critique' else 'information' end,
        format('Dernière sauvegarde réussie : %s.', to_char(v_last at time zone 'Africa/Tunis', 'DD/MM/YYYY HH24:MI')),
        'آخر نسخة احتياطية.', 'Au-delà de 36 h, les données récentes ne sont plus protégées.',
        'Vérifier le workflow db-backup dans GitHub Actions.',
        jsonb_build_object('last_success', v_last,
          'failures_7d', (select count(*) from public.backup_runs where status = 'failed' and created_at > now() - interval '7 days')));
    end if;
  end if;

  return new;
end;
$$;
revoke all on function public._trg_audit_runs_coverage() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_coverage on public.audit_runs;
create trigger trg_audit_runs_coverage
  after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_coverage();
