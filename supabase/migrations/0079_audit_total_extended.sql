-- 0079: AUDIT TOTAL (§16.2) wider automatic coverage, manual checks for what SQL cannot verify,
-- and the daily / weekly summary to the direction (§16.6).
-- Each check is one query returning (id, label); labels hold references only, no personal data.
-- A check whose query fails is reported NON_TESTE, never OK.

create or replace function public._trg_audit_runs_extended()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_only text := case when new.scope like 'domain:%' then nullif(btrim(substring(new.scope from 8)), '') else null end;
  c record;
  v_cnt integer;
  v_ent jsonb;
begin
  for c in
    select * from (values
    ('Catalogue','cat_missing_sku','Variantes actives sans SKU','متغيرات بدون رمز','ERREUR','majeur','Préparation et stock non fiables.','Renseigner le SKU.',
     $q$select id::text, id::text as label from product_variants where is_active and btrim(coalesce(sku,''))=''$q$),
    ('Catalogue','cat_duplicate_barcode','Codes-barres en double','رموز شريطية مكررة','ERREUR','majeur','Scan ambigu en caisse et à la préparation.','Corriger les codes-barres.',
     $q$select min(id::text) as id, barcode as label from product_variants where nullif(btrim(barcode),'') is not null group by barcode having count(*)>1$q$),
    ('Catalogue','cat_variant_without_inventory','Variantes sans fiche stock','متغيرات بدون مخزون','ERREUR','majeur','Variante invendable ou stock invisible.','Créer le stock de la variante.',
     $q$select v.id::text, v.sku as label from product_variants v where v.is_active and not exists (select 1 from inventory i where i.variant_id=v.id)$q$),
    ('Catalogue','cat_empty_category','Catégories actives vides','فئات نشطة فارغة','A_SURVEILLER','mineur','Page vide pour le client.','Masquer la catégorie ou y publier des produits.',
     $q$select k.id::text, k.name_fr as label from categories k where k.is_active and not exists (select 1 from categories s where s.parent_id=k.id) and not exists (select 1 from products p where p.category_id=k.id and p.status='published')$q$),
    ('Stock','stock_reserved_mismatch','Réservations incohérentes','حجوزات غير متطابقة','ERREUR','critique','Survente ou stock bloqué.','Contrôler les commandes et mouvements de la variante.',
     $q$select i.variant_id::text as id, v.sku as label from inventory i join product_variants v on v.id=i.variant_id where i.reserved <> coalesce((select sum(oi.quantity) from order_items oi join orders o on o.id=oi.order_id left join seller_order_groups g on g.id=oi.seller_group_id where oi.variant_id=i.variant_id and coalesce(g.stock_state,o.stock_state)::text='reserved'),0)$q$),
    ('Stock','stock_batch_quantity_invalid','Lots avec quantité incohérente','دفعات بكمية غير صحيحة','ERREUR','critique','Valorisation et traçabilité fausses.','Corriger le lot après contrôle physique.',
     $q$select id::text, batch_code as label from stock_batches where quantity_remaining<0 or quantity_remaining>quantity_initial$q$),
    ('Stock','stock_count_pending','Inventaires non validés (> 7 j)','جرد غير مصادق','A_SURVEILLER','mineur','Écarts connus mais non appliqués.','Valider ou supprimer l''inventaire.',
     $q$select id::text, reference as label from inventory_counts where status='draft' and created_at<now()-interval '7 days'$q$),
    ('Stock','stock_low','Variantes sous le seuil de stock','متغيرات تحت حد المخزون','A_SURVEILLER','mineur','Rupture proche.','Réapprovisionner.',
     $q$select i.variant_id::text as id, v.sku as label from inventory i join product_variants v on v.id=i.variant_id join products p on p.id=v.product_id where v.is_active and p.status='published' and i.available<=i.low_stock_threshold$q$),
    ('Stock','stock_manual_move_without_reason','Mouvements manuels sans motif (30 j)','حركات يدوية بدون سبب','A_SURVEILLER','majeur','Écart de stock non justifiable.','Exiger un motif.',
     $q$select id::text, sku as label from inventory_movements where movement_type::text in ('removal','damage','damage_writeoff') and btrim(coalesce(reason,''))='' and created_at>now()-interval '30 days'$q$),
    ('Commandes','orders_missing_contact','Commandes actives sans coordonnées suffisantes','طلبات ببيانات ناقصة','ERREUR','majeur','Livraison impossible.','Compléter avant expédition.',
     $q$select id::text, reference as label from orders where archived_at is null and status::text not in ('delivered','cancelled','returned') and coalesce(channel::text,'')<>'pos' and (length(regexp_replace(coalesce(phone,''),'\D','','g'))<8 or length(btrim(coalesce(address,'')))<5)$q$),
    ('Commandes','orders_without_items','Commandes sans article','طلبات بدون منتجات','ERREUR','critique','Commande erronée.','Analyser puis annuler.',
     $q$select o.id::text, o.reference as label from orders o where o.archived_at is null and not exists (select 1 from order_items i where i.order_id=o.id)$q$),
    ('Commandes','orders_stock_state_incoherent','Commandes closes avec stock encore réservé','طلبات مغلقة بمخزون محجوز','ERREUR','critique','Stock bloqué à tort.','Vérifier l''historique de la commande.',
     $q$select id::text, reference as label from orders where archived_at is null and status::text in ('cancelled','delivered','returned') and stock_state::text='reserved'$q$),
    ('Commandes','orders_confirmed_not_shipped','Commandes confirmées non expédiées (> 3 j)','طلبات مؤكدة لم تُشحن','A_SURVEILLER','majeur','Délai client dépassé.','Préparer ou informer le client.',
     $q$select id::text, reference as label from orders where archived_at is null and status::text in ('confirmed','preparing','ready_to_ship') and confirmed_at<now()-interval '3 days'$q$),
    ('Commandes','orders_delivered_without_date','Commandes livrées sans date','طلبات مسلمة بدون تاريخ','A_SURVEILLER','mineur','Délais et retours mal calculés.','Contrôler l''historique.',
     $q$select id::text, reference as label from orders where archived_at is null and status::text='delivered' and delivered_at is null$q$),
    ('COD & paiements','cod_amount_mismatch','Montants encaissés divergents','مبالغ محصلة مختلفة','ERREUR','majeur','Écart de caisse.','Justifier l''écart.',
     $q$select c.id::text, o.reference as label from cash_collections c join orders o on o.id=c.order_id where o.archived_at is null and abs(c.amount_collected-c.amount_expected)>0.001$q$),
    ('COD & paiements','cod_paid_without_collection','Commandes COD payées sans encaissement','طلبات مدفوعة بدون تحصيل','ERREUR','critique','Paiement sans preuve.','Vérifier la caisse.',
     $q$select o.id::text, o.reference as label from orders o where o.archived_at is null and o.payment_method::text='cod' and o.payment_status::text='paid' and o.total>0 and coalesce(o.channel::text,'')<>'pos' and not exists (select 1 from cash_collections c where c.order_id=o.id)$q$),
    ('COD & paiements','cod_not_remitted','COD livré non reversé par le transporteur (> 14 j)','أموال لم تُحوّل من شركة التوصيل','A_SURVEILLER','majeur','Trésorerie immobilisée.','Rapprocher le bordereau.',
     $q$select id::text, coalesce(tracking_number,order_reference) as label from delivery_shipments where status::text='delivered' and cod_amount_tnd>0 and cod_remittance_id is null and delivered_at<now()-interval '14 days'$q$),
    ('Livraison','delivery_shipped_without_shipment','Commandes expédiées sans colis enregistré','طلبات مشحونة بدون طرد','A_SURVEILLER','mineur','Suivi impossible.','Saisir le transporteur et le numéro de suivi.',
     $q$select o.id::text, o.reference as label from orders o where o.archived_at is null and o.status::text in ('shipped','out_for_delivery') and o.shipped_at<now()-interval '1 day' and not exists (select 1 from delivery_shipments s where s.order_id=o.id)$q$),
    ('Livraison','delivery_failure_rate','Taux d''échec de livraison anormal (30 j)','نسبة فشل توصيل مرتفعة','A_SURVEILLER','majeur','Coût de retour et chiffre d''affaires perdu.','Analyser par transporteur et ville.',
     $q$select 'rate' as id, 'plus de 15 %' as label from delivery_shipments where created_at>now()-interval '30 days' having count(*)>=10 and count(*) filter (where status::text in ('failed_delivery','returned_to_origin'))>0.15*count(*)$q$),
    ('Livraison','delivery_webhook_rejected','Notifications transporteur rejetées (7 j)','إشعارات مرفوضة','A_SURVEILLER','mineur','Statuts colis non mis à jour.','Vérifier le secret et le format.',
     $q$select id::text, coalesce(tracking_number,provider_code) as label from carrier_webhook_logs where not accepted and created_at>now()-interval '7 days'$q$),
    ('Importations','import_missing_exchange_rate','Imports en devise avec taux égal à 1','استيراد بسعر صرف غير صحيح','ERREUR','majeur','Coûts et marges faux.','Saisir le taux réel.',
     $q$select id::text, po_number as label from purchase_orders where origin_type::text='IMPORT' and currency<>'TND' and exchange_rate=1 and status<>'CANCELLED'$q$),
    ('Importations','import_arrived_not_closed','Arrivages non clôturés (> 7 j)','وصول غير مغلق','A_SURVEILLER','majeur','Stock non disponible à la vente.','Réceptionner et clôturer.',
     $q$select id::text, reference as label from import_shipments where status='ARRIVED' and updated_at<now()-interval '7 days'$q$),
    ('Importations','import_without_expenses','Dossiers terminés sans aucun frais','ملفات منتهية بدون مصاريف','A_SURVEILLER','majeur','Coût de revient sous-estimé.','Saisir transport et douane.',
     $q$select id::text, reference as label from import_shipments where status='COMPLETED' and total_expenses_tnd=0$q$),
    ('Importations','import_late','Imports en retard','استيراد متأخر','A_SURVEILLER','mineur','Rupture possible.','Relancer le fournisseur ou le transitaire.',
     $q$select id::text, reference as label from import_shipments where estimated_arrival<current_date and actual_arrival is null and status<>'COMPLETED'$q$),
    ('Importations','import_received_without_invoice','Imports reçus sans facture fournisseur','استلام بدون فاتورة','A_SURVEILLER','majeur','Dette et coût non justifiés.','Saisir la facture.',
     $q$select p.id::text, p.po_number as label from purchase_orders p where p.origin_type::text='IMPORT' and p.status in ('RECEIVED','CLOSED') and not exists (select 1 from supplier_invoices f where f.purchase_order_id=p.id)$q$),
    ('Achats locaux','local_received_without_invoice','Achats locaux reçus sans facture','استلام محلي بدون فاتورة','A_SURVEILLER','majeur','Facture non rapprochée.','Saisir la facture.',
     $q$select p.id::text, p.po_number as label from purchase_orders p where p.origin_type::text='LOCAL' and p.status in ('RECEIVED','CLOSED') and not exists (select 1 from supplier_invoices f where f.purchase_order_id=p.id)$q$),
    ('Achats locaux','local_po_late','Commandes locales en retard','طلبيات محلية متأخرة','A_SURVEILLER','mineur','Réapprovisionnement retardé.','Relancer le fournisseur.',
     $q$select id::text, po_number as label from purchase_orders where origin_type::text='LOCAL' and status in ('SENT','CONFIRMED') and expected_at<current_date$q$),
    ('Achats locaux','local_supplier_without_tax_id','Fournisseurs locaux sans matricule fiscal','مزودون بدون معرف جبائي','A_SURVEILLER','mineur','Factures contestables.','Compléter la fiche fournisseur.',
     $q$select id::text, name as label from suppliers where origin_type::text='LOCAL' and is_active and btrim(coalesce(tax_id,''))=''$q$),
    ('Finance','finance_unclassified_expense','Dépenses non classées (90 j)','مصاريف غير مصنفة','A_SURVEILLER','mineur','Analyse des charges faussée.','Choisir une catégorie.',
     $q$select id::text, label from operating_expenses where lower(btrim(coalesce(category::text,''))) in ('','other','autre') and expense_date>current_date-90$q$),
    ('Finance','finance_invoice_overpaid','Factures fournisseurs surpayées','فواتير مدفوعة بزيادة','ERREUR','critique','Perte de trésorerie.','Vérifier les paiements.',
     $q$select id::text, invoice_number as label from supplier_invoices where paid_tnd>amount_tnd+0.001$q$),
    ('Finance','finance_payment_unmatched','Paiements fournisseurs sans bon de commande (90 j)','دفعات بدون طلبية','A_SURVEILLER','majeur','Dette non rapprochée.','Rattacher le paiement.',
     $q$select id::text, coalesce(reference,id::text) as label from supplier_payments where purchase_order_id is null and paid_at>now()-interval '90 days'$q$),
    ('Finance','finance_disputed_invoices','Factures fournisseurs en litige','فواتير متنازع عليها','A_SURVEILLER','mineur','Dette incertaine.','Suivre le litige.',
     $q$select id::text, invoice_number as label from supplier_invoices where status='disputed'$q$),
    ('Finance','finance_delivered_without_revenue','Livraisons sans écriture de revenu','تسليم بدون قيد إيراد','ERREUR','critique','Rapports financiers incomplets.','Analyser la commande.',
     $q$select o.id::text, o.reference as label from orders o where o.archived_at is null and o.status::text='delivered' and o.total>0 and not exists (select 1 from seller_order_groups g where g.order_id=o.id and g.seller_id is not null) and not exists (select 1 from finance_entries f where f.order_id=o.id and f.entry_type::text='revenue')$q$),
    ('Retours & SAV','returns_received_not_processed','Retours reçus non traités (> 3 j)','إرجاع مستلم لم يُعالج','A_SURVEILLER','majeur','Client non remboursé, stock non remis.','Traiter le retour.',
     $q$select id::text, reference as label from returns where status::text='received' and updated_at<now()-interval '3 days'$q$),
    ('Conversion','conv_expired_promo_active','Codes promo expirés encore actifs','رموز خصم منتهية','A_SURVEILLER','mineur','Message client incohérent.','Désactiver le code.',
     $q$select id::text, code as label from promotions where is_active and ends_at<now()$q$),
    ('Conversion','conv_exhausted_promo_active','Codes promo épuisés encore actifs','رموز خصم مستنفدة','A_SURVEILLER','mineur','Refus au checkout.','Désactiver ou augmenter la limite.',
     $q$select id::text, code as label from promotions where is_active and max_uses is not null and used_count>=max_uses$q$),
    ('Conversion','conv_expired_flash_sale','Ventes flash terminées encore actives','تخفيضات منتهية','A_SURVEILLER','mineur','Bannière périmée.','Désactiver la vente flash.',
     $q$select id::text, title_fr as label from flash_sales where is_active and ends_at<now()$q$),
    ('CRM & service','crm_ticket_unassigned','Tickets ouverts sans responsable (> 24 h)','تذاكر بدون مسؤول','A_SURVEILLER','mineur','Demande oubliée.','Assigner le ticket.',
     $q$select id::text, reference as label from support_tickets where status='open' and assigned_to is null and created_at<now()-interval '24 hours'$q$),
    ('CRM & service','crm_reminder_without_consent','Rappels de panier envoyés sans consentement','تذكير بدون موافقة','ERREUR','critique','Non-conformité.','Vérifier la tâche de rappel.',
     $q$select id::text, id::text as label from abandoned_carts where status='reminded' and not marketing_consent and last_reminded_at>timestamptz '2026-12-03'$q$),
    ('Marketing & SEO','seo_missing_meta','Produits publiés sans titre ou description SEO','منتجات بدون بيانات SEO','A_SURVEILLER','mineur','Référencement faible.','Compléter les métadonnées.',
     $q$select id::text, coalesce(sku,name_fr) as label from products where status='published' and (btrim(coalesce(seo_title_fr,''))='' or btrim(coalesce(seo_description_fr,''))='')$q$),
    ('Marketing & SEO','seo_blog_missing_meta','Articles publiés sans description SEO','مقالات بدون وصف','A_SURVEILLER','mineur','Référencement faible.','Compléter l''article.',
     $q$select id::text, slug as label from blog_posts where is_published and btrim(coalesce(seo_description_fr,''))=''$q$),
    ('Marketing & SEO','mkt_no_tracking','Aucun outil de mesure configuré','لا توجد أداة قياس','NON_CONFIGURE','mineur','Campagnes non mesurables.','Configurer Meta Pixel ou Google.',
     $q$select 'tracking' as id, 'Meta / Google' as label where not exists (select 1 from meta_integration_settings where pixel_enabled) and not exists (select 1 from google_integration_settings where google_enabled)$q$),
    ('Intégrations','integ_outbox_stale','Notifications en attente (> 26 h)','إشعارات عالقة','A_SURVEILLER','majeur','File d''attente non traitée.','Vérifier la tâche planifiée.',
     $q$select id::text, event::text as label from notification_outbox where status in ('pending','processing') and created_at<now()-interval '26 hours'$q$),
    ('Intégrations','integ_meta_error','Erreur d''intégration Meta','خطأ في ربط Meta','A_SURVEILLER','mineur','Catalogue ou événements non synchronisés.','Vérifier les accès Meta.',
     $q$select 'meta' as id, left(last_error,80) as label from meta_integration_settings where nullif(btrim(last_error),'') is not null$q$),
    ('Intégrations','integ_exchange_rate_stale','Taux de change non mis à jour (30 j)','أسعار صرف قديمة','A_SURVEILLER','mineur','Coûts d''import approximatifs.','Saisir les taux du jour.',
     $q$select 'fx' as id, 'Taux de change' as label where exists (select 1 from purchase_orders where currency<>'TND' and status not in ('CLOSED','CANCELLED')) and coalesce((select max(effective_date)::date from exchange_rates),date '2000-01-01')<current_date-30$q$),
    ('Sécurité','sec_too_many_admins','Trop de comptes administrateurs','عدد كبير من المسؤولين','A_SURVEILLER','majeur','Surface d''attaque élevée.','Appliquer le moindre privilège.',
     $q$select user_id::text as id, 'admin' as label from user_roles where role::text='admin' and (select count(*) from user_roles where role::text='admin')>3$q$),
    ('Sécurité','sec_mfa_not_enforced','MFA du personnel non obligatoire','المصادقة الثنائية غير إلزامية','ERREUR','majeur','Compte compromis par mot de passe.','Activer l''obligation après enrôlement de tous.',
     $q$select 'mfa' as id, 'enforce_staff_mfa' as label from store_settings where not enforce_staff_mfa$q$),
    ('Sécurité','sec_sod_disabled','Séparation des tâches désactivée','فصل المهام معطل','ERREUR','majeur','Une personne peut tout valider seule.','Activer la séparation des tâches.',
     $q$select 'sod' as id, 'enforce_segregation_of_duties' as label from store_settings where not enforce_segregation_of_duties$q$),
    ('Sécurité','sec_phone_otp_off','Vérification SMS des commandes désactivée','التحقق بالرسائل معطل','A_SURVEILLER','mineur','Fausses commandes COD.','Configurer un fournisseur SMS.',
     $q$select 'otp' as id, 'require_phone_otp' as label from store_settings where not require_phone_otp$q$),
    ('Données & conformité','data_cart_retention','Paniers abandonnés conservés plus de 180 j','سلات محفوظة أكثر من اللازم','A_SURVEILLER','mineur','Données personnelles conservées sans besoin.','Supprimer les anciens paniers.',
     $q$select id::text, id::text as label from abandoned_carts where updated_at<now()-interval '180 days'$q$),
    ('Données & conformité','data_fiscal_id_missing','Matricule fiscal de la boutique absent','المعرف الجبائي غير موجود','NON_CONFIGURE','majeur','Factures non conformes.','Renseigner le matricule fiscal.',
     $q$select 'tax' as id, 'fiscal_id' as label where not exists (select 1 from tax_settings where nullif(btrim(fiscal_id),'') is not null)$q$),
    ('Données & conformité','data_support_contact_missing','Contact service client non renseigné','بيانات خدمة الحرفاء ناقصة','NON_CONFIGURE','mineur','Le client ne peut pas exercer ses droits.','Renseigner téléphone et e-mail.',
     $q$select 'contact' as id, 'support' as label from store_settings where btrim(coalesce(support_email,''))='' or btrim(coalesce(support_phone,''))=''$q$),
    ('Infrastructure','infra_daily_audit_missing','Audit planifié absent depuis 48 h','التدقيق المجدول غائب','A_SURVEILLER','majeur','Les tâches quotidiennes ne tournent plus.','Vérifier le cron daily-ops.',
     $q$select 'cron' as id, 'daily-ops' as label where not exists (select 1 from audit_runs where scope='scheduled-daily' and started_at>now()-interval '48 hours')$q$)
    ) as t(domain, key, title_fr, title_ar, bad_status, severity, impact, action, q)
    where v_only is null or t.domain = v_only
  loop
    begin
      execute format(
        'select count(*)::int, coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''label'', label)) filter (where rn <= 10), ''[]'')
           from (select s.id, s.label, row_number() over () rn from (%s) s) x', c.q)
      into v_cnt, v_ent;
      perform public._audit_add(new.id, c.domain, c.key, c.title_fr, c.title_ar, v_cnt, c.bad_status, c.severity,
        replace(c.title_fr, '%', '%%') || ' : %s.', c.impact, c.action, v_ent);
    exception when others then
      insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity,
        description_fr, description_ar, recommended_action, evidence)
      values (new.id, c.domain, c.key, c.title_fr, c.title_ar, 'NON_TESTE', 'information',
        'Contrôle non exécuté.', 'لم يتم الفحص.', c.action, jsonb_build_object('sql_error', sqlerrm));
    end;
  end loop;
  return new;
end;
$fn$;
revoke all on function public._trg_audit_runs_extended() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_extended on public.audit_runs;
create trigger trg_audit_runs_extended
  after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_extended();

-- What SQL cannot verify stays visible as a human step (§16.5).
insert into public.audit_manual_checks (check_key, domain, title_fr, title_ar, guidance_fr, cadence_days)
values
  ('front_pages_mobile_rtl', 'Front Office', 'Parcours mobile, tablette, desktop, FR et AR', 'تجربة الهاتف والحاسوب بالعربية والفرنسية', 'Ouvrir accueil, boutique, fiche produit, panier et suivi : liens, images, affichage RTL.', 7),
  ('conv_checkout_walkthrough', 'Conversion', 'Commande test de bout en bout', 'طلب تجريبي كامل', 'Passer une commande test (remise, livraison, confirmation), vérifier les événements analytics, puis l''archiver.', 7),
  ('perf_web_vitals', 'Performance', 'Core Web Vitals et pages lentes', 'أداء الصفحات', 'Relever LCP, INP et CLS dans Vercel Speed Insights ou PageSpeed.', 30),
  ('sec_dependencies', 'Sécurité', 'Dépendances vulnérables', 'مكتبات بها ثغرات', 'Lancer npm audit et traiter les failles hautes et critiques.', 30),
  ('sec_tls_headers', 'Sécurité', 'Certificat TLS, cookies et en-têtes', 'الشهادة والترويسات', 'Vérifier HTTPS, la date du certificat et les en-têtes de sécurité du site.', 90),
  ('sec_login_attempts', 'Sécurité', 'Tentatives de connexion suspectes', 'محاولات دخول مشبوهة', 'Consulter les journaux Auth Supabase des 7 derniers jours.', 7),
  ('legal_fiscal_review', 'Données & conformité', 'Revue juridique et fiscale', 'مراجعة قانونية وجبائية', 'Faire valider CGV, confidentialité, facturation et conservation par un professionnel.', 365),
  ('carrier_contracts', 'Livraison', 'Contrats transporteurs', 'عقود شركات التوصيل', 'Vérifier tarifs, reversement COD et responsabilité en cas de perte.', 180),
  ('product_quality', 'Catalogue', 'Contrôle qualité physique', 'مراقبة جودة المنتجات', 'Contrôler un échantillon : matière, taille, conformité à la fiche.', 30)
on conflict (check_key) do nothing;

-- §16.6: daily summary to administrators and direction; on Mondays it adds the week:
-- score trend, recurring anomalies and weakest domains. Sent when the scheduled audit finishes.
create or replace function public._trg_audit_runs_zdigest()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text;
  v_prev integer;
  v_recurring text;
  v_domains text;
  v_weekly boolean := extract(isodow from now() at time zone 'Africa/Tunis') = 1;
begin
  if new.scope <> 'scheduled-daily' or new.finished_at is null or old.finished_at is not null then
    return new;
  end if;
  v_body := format('Score %s/100 — %s critique(s), %s majeure(s), %s mineure(s), %s contrôle(s) non testé(s).',
    new.score_100, new.summary->>'critique', new.summary->>'majeur', new.summary->>'mineur', new.summary->>'untested');
  if v_weekly then
    select score_100 into v_prev from public.audit_runs
    where id <> new.id and finished_at is not null and scope = new.scope and started_at <= new.started_at - interval '6 days'
    order by started_at desc limit 1;
    select string_agg(title_fr || ' (' || n || 'x)', ' ; ') into v_recurring from (
      select f.title_fr, count(distinct f.run_id) n
      from public.audit_findings f join public.audit_runs r on r.id = f.run_id
      where r.started_at > now() - interval '7 days' and r.scope = new.scope and f.status in ('ERREUR', 'A_SURVEILLER')
      group by f.check_key, f.title_fr having count(distinct f.run_id) > 1
      order by n desc, f.title_fr limit 5) s;
    select string_agg(domain || ' (' || n || ')', ', ') into v_domains from (
      select domain, count(*) n from public.audit_findings
      where run_id = new.id and status in ('ERREUR', 'A_SURVEILLER')
      group by domain order by n desc, domain limit 3) s;
    v_body := v_body || format(' Semaine : score il y a 7 jours %s. Domaines fragiles : %s. Récurrentes : %s.',
      coalesce(v_prev::text, 'inconnu'), coalesce(v_domains, 'aucun'), coalesce(v_recurring, 'aucune'));
  end if;
  insert into public.notifications (user_id, event_key, channel, title, title_ar, body, body_ar, link, status)
  select u.user_id, 'audit_digest', 'in_app',
    case when v_weekly then 'Rapport hebdomadaire AUDIT TOTAL' else 'Rapport quotidien AUDIT TOTAL' end,
    case when v_weekly then 'التقرير الأسبوعي للتدقيق' else 'التقرير اليومي للتدقيق' end,
    v_body, v_body, '/admin/audit-total', 'unread'
  from (
    select user_id from public.user_roles where role = 'admin'
    union
    select user_id from public.user_rbac_roles where role_code in ('super_admin', 'admin', 'direction')
  ) u;
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_zdigest() from public, anon, authenticated;

-- BEFORE UPDATE triggers fire in name order: "zdigest" runs after "score" and reads the final score.
drop trigger if exists trg_audit_runs_zdigest on public.audit_runs;
create trigger trg_audit_runs_zdigest
  before update on public.audit_runs
  for each row execute function public._trg_audit_runs_zdigest();
