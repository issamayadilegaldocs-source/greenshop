# Cahier des charges Maison Noura « Ultimate » V2.0 : premier contrôle

Daté du 4 décembre 2026. La V2 dit qu'en cas de contradiction elle prévaut sur les versions
antérieures (référence qu'elle cite : version consolidée du 01/12/2026).

**Méthode et limites.** Recherche de preuves dans le code et le schéma, section par section. « Présent »
ne veut pas dire testé : la V2 (§ priorités) n'accepte une fonction que si elle est opérationnelle,
testée, documentée et acceptée. Les écrans d'administration n'ont pas été parcourus. La matrice V1
(`RECETTE-CDC-V1.md`) reste la source pour les points communs.

## Déjà largement présent

| § | Domaine |
|---|---|
| 0.2, 2.4 | mono-vendeur, TND, commandes et stock transactionnels, idempotence |
| 3.4, 3.5 | fiche produit, variantes, zoom, avis, panier, commande invité, suivi, compte, retours |
| 4.1 | référentiel produit, attributs, import/export, modification groupée |
| 7.2, 7.3 | suivi et rapprochement COD, totaux recalculés en base |
| 8.1 à 8.3 | cycle de commande, transporteurs (suivi manuel et fichier), litiges, retours avec contrôle qualité |
| 9 | import et local séparés, devises, frais répartis (quantité, poids, volume, valeur, manuel), pièces jointes, réceptions |
| 10 | lots et origine, inventaire à l'aveugle et tournant, corrections approuvées, entrepôts |
| 11.3 | points crédités à la livraison et repris au retour, expiration réglable |
| 12.1 | fiche client, segments réglables, fusion réversible, consentements (voir segment « actif » plus bas) |
| 15.1 | tableau de bord, période libre, comparaison, filtres, détail des commandes |
| 20.1 | automatisations déclencheur / conditions / actions avec historique |
| 22 | Audit Total avec gravité, preuve, responsable, échéance, statut |

## Contradiction tranchée

§19.1, décision du propriétaire du 4 décembre 2026 : suivre la V2. Le rôle disposant de
`finances.manage` exporte la comptabilité ; le rôle `delivery.manage` exporte le CSV transporteur (bordereau) ; le Service client réceptionne un retour ; le remboursement
reste réservé à l’administrateur (refus en base, `0115`). La restriction d’export est appliquée à
l’écran, les lectures de tables restant régies par les droits de la base : T-007 n’est pas couvert
pour l’export.

## Lot de lancement (P0) : avancement

| § / test | Exigence | État |
|---|---|---|
| 3.3, T-008 | blocs d’accueil programmés (début et retrait, heure de Tunis) | Fait, à recetter |
| 5.3, T-008 | brouillon et aperçu avant publication | Fait (`0120`), à recetter ; aperçu FR/AR, mobile et ordinateur ; sans versions ni retour arrière ; l’ordre et l’affichage d’un bloc s’appliquent immédiatement |
| 10 | quarantaine pour contrôle qualité | Fait (`0118`), à recetter ; mise en quarantaine manuelle, sans photos ni blocage automatique à la réception |
| 3.2, T-002 | facture, bon de livraison et préparation en arabe (RTL) | Fait, à recetter sur papier ; étiquette comprise ; langue de l’écran d’administration, e-mail de facture compris (pas celle du client) ; noms d’articles tels qu’enregistrés |
| 22.2, T-009 | cinq gravités et six statuts de constat | Fait (`0119`), à recetter ; suivi reporté d’un audit au suivant ; la gravité d’un constat reste non modifiable (`0066`) et « Moyenne » est émise par le contrôle du prix plancher |
| 4.3 | états à valider, prêt à publier, suspendu | Fait (`0121`), à recetter ; « épuisé » se déduit du stock ; pas de circuit d’approbation distinct |
| 14 | clôture de période comptable | Fait (`0122`), à recetter ; écritures et charges d’exploitation ; réouverture réservée à l’administrateur ; double validation limitée aux achats ; nettoyer les données de test avant la première clôture (leur archivage est ensuite refusé) |
| 27, T-004 | concurrence sur la dernière unité | Verrou de ligne en base ; second prélèvement refusé en test. Simultanéité réelle et essais de charge à faire sur un environnement de recette |
| 11.1 | seuil de prix minimum, historique avec motif et approbation | Fait (`0123`, `0124`), à recetter ; seuil = coût + marge paramétrée ; alerte sans blocage de la vente |

## Partiel

| § | Exigence V2 | Ce qui manque |
|---|---|---|
| 3.2 | RTL partout, e-mails compris | facture e-mail dans la langue du compte client si connue (sinon langue de l’écran), à recetter ; clients sans compte : langue de l’écran |
| 5.2 | accueil et pages administrables | ordre et visibilité des blocs d'accueil ; liens ajoutables dans l'en-tête et le pied de page (`0134`, à recetter) ; catégories principales retirables du menu (`0136`) ; liens « Liens utiles » du pied réglables (`0143`, à recetter) ; libellés des colonnes et contact fixes |
| 11.2, 11.3 | bundles, cadeaux, conflits, simulation | chevauchements de remises signalés au calendrier ; les lots se créent dans l’administration mais ne sont pas vendus en boutique, simulation de marge d'une remise (administrateur, lecture seule), à recetter ; pas de cadeaux |
| 12.2 | tickets : catégorie, délais, réouverture, satisfaction | fait (`0126`), à recetter ; page /avis-service, lien envoyé à la main ; modèles et articles internes FR/AR modifiables (`0132`) |
| 13.1, 13.3 | CAC, ROAS, déduplication, tunnel, tests A/B | CAC, ROAS, attribution, A/B et tunnel des commandes présents, à recetter ; vue produit et ajout panier comptés par visiteur consentant (`0133`), à recetter |
| 5.4 | calendrier des campagnes | calendrier (codes, ventes flash, livraison, blocs datés) avec chevauchements signalés, à recetter ; page publique /campagne/slug par campagne active (`0141`, à recetter) ; pas de thème ni de bannière dédiée |
| 12.1 | journal de consultation des données sensibles | consultations de fiches clients et exports journalisés par l’écran (module « privacy ») ; pas de contrôle des lectures directes en base ; segment « actif » ajouté |
| 20.3 | rejeu d’une tâche échouée sans doublon | fait pour les envois (`0128`), à recetter ; le balayage d’automatisation se relance déjà sans doublon |
| 15.2 | centre quotidien | anomalies d’audit ouvertes sur le tableau de bord (gravité, impact, source, date, responsable, échéance, statut), traitées dans Audit Total ; incidents techniques des 24 h affichés et filtre par priorité (à recetter) ; file d’incidents complète absente |
| 17, 18 | supervision Supabase et Vercel | écran Système : audit, automatisations, sauvegardes, 2FA ; mode maintenance fait (`0129`, à recetter) ; volume base et fichiers comparé à l’offre gratuite (`0135`, à recetter) ; pas de bande passante, déploiements ni surveillance externe |
| 5.5 | médiathèque centralisée | liste par dossier, recherche, aperçu, usages et copie du lien (`0130`), à recetter ; suppression volontairement absente (aucune sauvegarde), ALT FR/AR, tags et droits par média (`0139`) ; pas de recadrage ni de variantes d’image |
| 6.2, 6.3 | merchandising, recommandations | épinglage et exclusion datés et journalisés sur l’accueil, indisponibles en dernier (`0131`), à recetter ; affichages et clics de « Complétez le look » comptés (`0137`) ; pas de vues par produit par jour, sans identifiant visiteur, avec tendance 7 j contre 7 j (`0142`, à recetter) ; pas de bloc vitrine « tendances » ni de marge publique |
| 5.3 | éditeur visuel, versions, retour arrière | brouillon, aperçu, publication et rétablissement des 20 dernières versions de chaque bloc (`0138`), à recetter ; ordre des blocs par glisser-déposer ou flèches ; édition depuis l’accueil par le bouton admin « Modifier l’accueil » (`HomeEditBar`, à recetter) |
| 23.1 | hreflang FR/AR | sitemap et données structurées présents ; hreflang absent |
| 25 | sauvegardes et restauration prouvée | sauvegarde planifiée écrite, activation et essai de restauration à faire |

## Absent (aucune preuve trouvée)

| § | Exigence V2 | Priorité annoncée par la V2 (§28) |
|---|---|---|
| 5.6 | thèmes et tokens réglables | P1 |
| 27 | tests de charge 500 commandes/jour, endurance, pannes simulées | exigé pour la recette |

## Hors code ou décision du propriétaire

- Environnements de développement, staging et production séparés (§2.3).
- MFA des comptes privilégiés (§19.2) : réglage à confirmer avant lancement.
- Prestataire de paiement, transporteurs, comptes e-mail/SMS/WhatsApp et publicitaires (§7.1, §24).
- Validations juridiques, fiscales et comptables ; contrat, SLA, formation (§19.3, §29, §30).
- Annexe A (checklist de lancement) et annexe B (T-001 à T-012) : preuves à produire en recette.

## Non vérifié

§16.2 : vues enregistrées sur les produits, les clients, les commandes et le service client (navigateur, `SavedViews`) ; référence de diagnostic ajoutée aux erreurs,
à recetter. §21 : interrupteur, budget mensuel et journal IA présents dans le code, à recetter ;
alerte à 80 % du plafond dans les réglages et e-mail mensuel à la boutique (`0140`, cron quotidien).

§23.2 et §23.3, mesure Lighthouse mobile simulée du 04/12/2026 (accueil et boutique, une passe) :
accessibilité 91-92 puis 96 après correctifs ; performance 63 à 78, plus grande image affichée en 3,9 à
6,8 s (images de démonstration hébergées chez un tiers). Pas de données de terrain ni d’audit manuel.

§28.1 (complétude des livrables).

## Addendum final : état par point

| Point | Statut | Détail |
|---|---|---|
| 2 CMS visuel | Partiel | pop-ups et annonces ajoutés (`0145`, à recetter) ; manquent : thèmes, réglage par appareil du contenu |
| 3 Campagnes | Partiel | fin automatique des campagnes échues (tâche quotidienne, `status = ended`) ; manquent : identité visuelle par événement, retour automatique à la configuration précédente |
| 7 CRM 360 | Partiel | manquent : historique des réclamations complet, satisfaction, délais de réponse |
| 8 Intégrations | Partiel | page d'état par présence des réglages (sans valeur affichée) ; pas de test ni de dernière synchronisation par intégration |
| 1, 4, 5, 6, 9 | Partiel | voir les lignes ci-dessus ; non fait : WebP/AVIF, tokens de design, constructeur d'automatisations déclencheur/condition/action |
| 10 Validation | Non fait | démonstrations, charge 500 commandes/jour, restauration, documentation administrateur |

### Corrections et mises à jour (addendum)

- Automatisations (§6 addendum) : moteur déclencheur → conditions → actions existe (`0031`, page Automatisations, exécutions journalisées). Statut : intégré, à recetter.
- CRM (§7 addendum) : délais de première réponse, respect des délais, résolution, réouvertures et satisfaction existent (Support → Qualité). Statut : intégré, à recetter.
- Identité visuelle par campagne (§3) : image et couleur d'accent sur la page campagne (`0146`, à recetter). Manquent : retour automatique à la configuration précédente.
- WebP/AVIF (§5) : non fait ; demande un service de transformation d'image (plan Supabase payant ou sharp côté serveur).
- Tokens de design (§5) : non fait ; dépend du choix de thème.

- Documentation administrateur (§10 addendum) : `docs/GUIDE-ADMIN-MODULES.md`, à relire et valider sur les écrans.

- Thèmes (§5.6) : configurables depuis Réglages → Thèmes (`0147`, à recetter). Cinq thèmes ; quatre sont des valeurs de départ à valider par le propriétaire (noms marqués « à valider »). Un seul actif à la fois. Seules les couleurs hex et les polices Montserrat ou Georgia sont acceptées.


## Lot 6 — Fonctions de référence (F-51 à F-61)

| Exigence | Statut | Preuves (migrations, écrans, tests) |
|---|---|---|
| F-51 Disponibilité par point de vente | Fait | `0156_f51_warehouse_stock_sync.sql` (triggers `stock_batches` + `warehouse_transfers`, 4 statuts `in_stock` / `low_stock` / `order_48h` / `out_of_stock`), `ProductReferenceWidgets.tsx`, `src/test/db-f51-pos-availability.test.ts` |
| F-52 Retrait en magasin (Click & Collect) | Fait | `0157_f52_f53_f56_order_b2b_pickup_express.sql` (frais configurés `fee_tnd`, décrément du bon dépôt, `mark_order_ready_for_pickup`, notification unique `pickup_ready`, `process_expired_pickups`), `cart.tsx`, `orders.$orderId.tsx`, `daily-ops.ts`, `src/test/db-lot6-order-b2b-pickup-express.test.ts` |
| F-53 Livraison Express | Fait | `0157_f52_f53_f56_order_b2b_pickup_express.sql` (`delivery_zones.express_surcharge_tnd`, `orders.promised_dispatch_date`), `DeliveryZonesPanel.tsx`, `cart.tsx`, `templates.ts`, `orders.$orderId.tsx`, `src/test/db-lot6-order-b2b-pickup-express.test.ts` |
| F-54 Paiement en plusieurs fois | Fait | `ProductReferenceWidgets.tsx` (filtre `category_ids`, affichage `conditions_fr`/`conditions_ar`, garde `has_signed_convention`) |
| F-55 Devis clients complet | Fait | `0158_f55_quotes_complete.sql` (trigger recalcul totaux, `send_customer_quote`, `get_overdue_quotes`), `QuoteEditorRow.tsx`, `MyQuotesPanel.tsx`, `my-account.tsx`, `reference-hub.tsx`, `src/test/db-lot6-quotes-sav-alerts.test.ts` |
| F-56 Espace entreprise B2B | Fait | `0157_f52_f53_f56_order_b2b_pickup_express.sql` (tarifs négociés `b2b_price_overrides`, remise %, paiement `b2b_terms` + plafond crédit, `record_b2b_payment`), `use-b2b-pricing.ts`, `ProductCard.tsx`, `product.$slug.tsx`, `cart.tsx`, `B2bPriceGridPanel.tsx`, `B2bReceivablesPanel.tsx`, `src/test/db-lot6-order-b2b-pickup-express.test.ts` |
| F-57 Fiche technique & comparateur | Fait | `ProductAccordions.tsx` (onglets Descriptif / Fiche technique / Avis), `CompareBar.tsx` (limite `compare.max_items`, attributs ligne par ligne, avertissement mélange de catégories) |
| F-58 Alerte retour en stock & précommande | Fait | `0160_f58_stock_alerts_idempotent.sql` (`allow_stock_alert`, `supplier_lead_days`, `back_in_stock_dispatches` idempotent au réapprovisionnement), `src/test/db-lot6-quotes-sav-alerts.test.ts` |
| F-60 SAV complet & garantie | Fait | `0159_f60_sav_history_warranty.sql` (`sav_repair_events`, calcul `under_warranty` produit/marque/défaut, `returns.manage`, retard `is_overdue`), `sav.tsx`, `reference-hub.tsx`, `src/test/db-lot6-quotes-sav-alerts.test.ts` |
| F-61 Opérations commerciales | Fait | `ProductCard.tsx` (`formatPromoBadge`), `campagne.$slug.tsx` (`order_phone`) |


## Lot 8 — Commerce, Transporteurs, CRM & Marketing

| Exigence | Statut | Preuves (migrations, écrans, tests) |
|---|---|---|
| F-33 Packs / Bundles | Fait | `0161_lot8_bundles_gifts_price_approvals.sql` (`order_product_bundle` décrémentant le stock de chaque composant + `get_bundle_margin`), `src/test/db-lot8-commerce-crm.test.ts` |
| F-32 Cadeaux (Free Gifts) | Fait | `0161_lot8_bundles_gifts_price_approvals.sql` (`gift_rules`, `claim_order_gift` avec décrément stock, `preview_gift_margin` + détection conflits promos), `src/test/db-lot8-commerce-crm.test.ts` |
| F-31 Approbation sous prix plancher | Fait | `0161_lot8_bundles_gifts_price_approvals.sql` (`price_floor_approvals`, `review_price_floor_approval`), `Lot8OpsPanel.tsx`, `src/test/db-lot8-commerce-crm.test.ts` |
| F-24 Adaptateur Aramex & file d'échecs | Fait | `0162_lot8_crm360_partner_reports_carrier_queue.sql` (`carrier_sync_failures`, `record_carrier_failure_replay` idempotent), `aramex-adapter.server.ts`, `aramex-adapter.test.ts`, `Lot8OpsPanel.tsx` |
| F-34 CRM 360 & journalisation accès | Fait | `0162_lot8_crm360_partner_reports_carrier_queue.sql` (`sensitive_access_logs`, `get_customer_360` journalisant en base), `src/test/db-lot8-commerce-crm.test.ts` |
| F-36 Rapports partenaires (fournisseurs & transporteurs) | Fait | `0162_lot8_crm360_partner_reports_carrier_queue.sql` (`get_partner_performance_report`), `Lot8OpsPanel.tsx`, `src/test/db-lot8-commerce-crm.test.ts` |
| F-37 Déduplication Meta Pixel / CAPI | Fait | `src/lib/marketing/meta-dedup.ts` (`buildMetaEventId`), `MetaPixelBridge.tsx`, `src/lib/marketing/meta-dedup.test.ts` |
| F-38 Flux catalogue Meta / Instagram | Fait | `src/routes/api/meta-catalog[.]xml.ts` |


## Lot 7 — Vitrine, SEO, CMS, Campagnes, Tendances & Imports

| Exigence | Statut | Preuves (migrations, écrans, tests) |
|---|---|---|
| F-03 SEO bilingue FR/AR (`?lang=ar`) | Fait | `src/lib/growth/seo.ts` (`buildBilingualSeoMeta`, `og:locale` `ar_TN`/`fr_TN`), `campagne.$slug.tsx`, `src/lib/growth/seo.test.ts` |
| F-05 / F-14 Audit CMS (liens cassés, images, textes factices) & aperçu partageable | Fait | `0163_lot7_cms_preview_campaign_snapshot_import_rollback.sql` (`cms_preview_tokens`, `validate_cms_preview_token`), `src/lib/cms/broken-links.ts`, `src/lib/cms/broken-links.test.ts`, `src/test/db-lot7-cms-trends-import.test.ts` |
| F-15 Restauration automatique du thème en fin de campagne | Fait | `0163_lot7_cms_preview_campaign_snapshot_import_rollback.sql` (`campaign_theme_snapshots`, `restore_ended_campaign_snapshots`), `src/routes/api/cron/daily-ops.ts` |
| F-16 Garde suppression média utilisé | Fait | `0163_lot7_cms_preview_campaign_snapshot_import_rollback.sql` (`check_media_usage_before_delete`), `src/test/db-lot7-cms-trends-import.test.ts` |
| F-18 Bloc public « Tendances » (7 jours) | Fait | `0163_lot7_cms_preview_campaign_snapshot_import_rollback.sql` (`get_trending_products`), `src/test/db-lot7-cms-trends-import.test.ts` |
| F-19 Recommandations consenties & suivi CA | Fait | `0163_lot7_cms_preview_campaign_snapshot_import_rollback.sql` (`recommendation_block_events`, `record_recommendation_event`), `src/test/db-lot7-cms-trends-import.test.ts` |
| F-11 Rollback d'import produit par lot (`import_batch_id`) | Fait | `0163_lot7_cms_preview_campaign_snapshot_import_rollback.sql` (`rollback_product_import_batch`), `src/test/db-lot7-cms-trends-import.test.ts` |


## Lot 9 — Exploitation, Alertes, IA, Connecteurs & Finance

| Exigence | Statut | Preuves (migrations, écrans, tests) |
|---|---|---|
| F-42 File complète d'incidents opérationnels | Fait | `0164_lot9_ops_saved_views_dryrun_connectors_dual_expense.sql` (`ops_incidents`), `src/test/db-lot9-ops-ai-finance.test.ts` |
| F-43 Vues enregistrées en base par utilisateur | Fait | `0164_lot9_ops_saved_views_dryrun_connectors_dual_expense.sql` (`admin_saved_views` + RLS par utilisateur), `src/test/db-lot9-ops-ai-finance.test.ts` |
| F-44 / NF-13 Point de santé `/api/health` | Fait | `src/routes/api/health.ts` (vérification DB, version, latence, `Cache-Control: no-store`, zéro secret exposé) |
| F-45 Simulation d'automatisation 7 jours (dry-run) | Fait | `0164_lot9_ops_saved_views_dryrun_connectors_dual_expense.sql` (`simulate_automation_dry_run` lecture seule), `src/test/db-lot9-ops-ai-finance.test.ts` |
| F-46 Garde-fou IA (aucune mutation sans humain) | Fait | `src/lib/ai/safety-guard.test.ts` (vérification statique que `src/lib/ai/` n'écrit jamais directement dans `products`/`inventory`/`orders`) |
| F-48 Santé connecteurs & mode dégradé | Fait | `0164_lot9_ops_saved_views_dryrun_connectors_dual_expense.sql` (`connector_health_checks`, `record_connector_health`), `src/test/db-lot9-ops-ai-finance.test.ts` |
| F-40 Double validation des dépenses > seuil configurable | Fait | `0164_lot9_ops_saved_views_dryrun_connectors_dual_expense.sql` (`finance.expense_dual_validation_tnd`, trigger + `approve_operating_expense` interdisant l'auto-validation), `config-center.ts`, `src/test/db-lot9-ops-ai-finance.test.ts` |


## Lot 10 — Non-fonctionnel, Sécurité, Rétention & Runbooks

| Exigence | Statut | Preuves (migrations, code, documentation, tests) |
|---|---|---|
| NF-07 (T-007) Restrictions d'export en base | Fait | `0165_lot10_export_rbac_and_retention.sql` (`export_accounting_ledger`, `export_carrier_manifest` + audit `sensitive_access_logs`), `src/test/db-lot10-rbac-retention.test.ts` |
| NF-10 Validation stricte des fichiers (magic-bytes / MIME) | Fait | `src/lib/security/file-magic.ts`, `src/lib/security/file-magic.test.ts` |
| NF-11 Durées de rétention configurables & purge auto | Fait | `0165_lot10_export_rbac_and_retention.sql` (`privacy.retention_days`, `run_data_retention_purge`), `config-center.ts`, `daily-ops.ts`, `src/test/db-lot10-rbac-retention.test.ts` |
| NF-02 / NF-04 / NF-05 / NF-06 / NF-15 / NF-16 / NF-17..20 | Fait (code + runbook) | `docs/RUNBOOK-EXPLOITATION-ET-SECURITE.md` (scripts down `0156`–`0165`, smoke tests, protocole charge staging, CDN, accessibilité, registre sous-traitants) |
