# Recette Cahier des Charges — Maison Noura Ultimate V2 (F-01 à F-61 & NF-01 à NF-21)

*Dernière mise à jour : 7 décembre 2026 — Migrations `0001` à `0176` · 130+ fichiers de tests (471+ tests verts).*

Légende : **Fait** (écran + règle serveur + test) · **Action propriétaire** (code/scripts prêts, activation ou saisie manuelle requise par le propriétaire).

---

## 1. Exigences fonctionnelles (F-01 à F-61)

| Code | Exigence | Statut | Écran / Fichier | Test de preuve |
| :--- | :--- | :--- | :--- | :--- |
| F-01 à F-04 | Catalogue bilingue FR/AR, variantes, recherche & filtres | **Fait** | `/shop`, `/product/$slug`, Admin → Produits | `src/test/db-e2e.test.ts` |
| F-05 | Identité légale, matricule fiscal, mentions & garde facture | **Action propriétaire** *(code fait, vraies coordonnées à saisir)* | Admin → Finances → Fiscalité, Paramètres, `orders.$orderId.tsx` | `src/test/db-mfa-sod.test.ts` (`fiscal.require_tax_id_for_invoice`) |
| F-06 à F-10 | Panier, checkout COD / paiement en ligne, timbre fiscal, suivi | **Fait** | `/cart`, `/track`, `create_order` | `src/test/db-e2e.test.ts`, `src/lib/payments/*.test.ts` |
| F-11 | Import produits CSV/Excel + annulation avec snapshots & conflits | **Fait** | Admin → Produits (`ImportRollbackPanel.tsx`, `products.index.tsx`) | `src/test/db-revue-lots-6-10-suite.test.ts` (`Point 2`) |
| F-12 à F-14 | CMS pages, blog, médiathèque protégée (`check_media_usage_before_delete`) | **Fait** | `/page/$slug`, `/blog/$slug`, Admin → Blog, Médiathèque | `src/test/db-lot7-cms-trends-import.test.ts`, `src/test/db-media.test.ts` |
| F-15 | Campagnes marketing, pages dédiées & restauration thème | **Fait** | `/campagne/$slug`, Admin → Marketing (`CampaignLandingCard.tsx`) | `src/test/db-delivery-campaigns.test.ts` |
| F-16 | Aperçu CMS avant publication (accueil, pages, blog, campagnes) + `noindex` SSR + `no-store` | **Fait** | Admin → Page d'accueil, Blog, Campagnes ; `?preview=<token>` | `src/test/db-revue-lots-6-10-suite.test.ts` (`Point 5`) |
| F-17 à F-20 | Recommandations, produits tendance en stock, ventes flash, fidélité | **Fait** | `/` (`TrendingProductsBlock.tsx`), `/cart` | `src/test/db-revue-lots-6-10.test.ts`, `src/test/db-e2e.test.ts` |
| F-21 à F-23 | Gestion commandes, retours, remboursements, caisse COD | **Fait** | Admin → Commandes, Retours, Finances | `src/test/db-e2e.test.ts`, `src/test/db-cash-register.test.ts` |
| F-24 | File de relance transporteurs & incident auto | **Fait** | Admin → Livraison, Système (`IncidentsAndConnectorsPanel.tsx`) | `src/test/db-lot8-commerce-crm.test.ts`, `src/test/db-revue-lots-6-10-suite.test.ts` (`Point 6`) |
| F-25 à F-30 | Stocks FIFO/CMP, lots, inventaire aveugle, achats, landed cost | **Fait** | Admin → Stock, Achats, Imports | `src/test/db-lot1-p0.test.ts`, `src/test/db-blind-count.test.ts` |
| F-31 | Prix plancher bloquant multi-variantes + workflow validation | **Fait** | Admin → Produits (`ProductForm.tsx`), Opérations (`Lot8OpsPanel.tsx`) | `src/test/db-revue-lots-6-10-suite.test.ts` (`Point 8`) |
| F-32 | Cadeaux offerts auto sur palier + journal `_move_stock` + coût | **Fait** | `/cart` (`CartGiftBanner.tsx`), Admin → Promos (`BundlesAndGiftsPanel.tsx`) | `src/test/db-finitions-4.test.ts` (`Point 2`) |
| F-33 | Packs produits (panier groupé, prix serveur, F-31, cumul promo) | **Fait** | `/product/$slug`, `/cart`, Admin → Promos | `src/test/db-revue-lots-6-10-suite.test.ts` (`Point 1`) |
| F-34 | Fiche client 360° (RBAC `customers.manage` + journal accès) | **Fait** | Admin → Clients (`Customer360Drawer.tsx`) | `src/test/db-revue-lots-6-10.test.ts` |
| F-35 à F-39 | Segmentation CRM, partenaires/affiliés, automatisations + simulation 7 j | **Fait** | Admin → CRM, Automatisations (`automations.tsx`) | `src/test/db-lot8-commerce-crm.test.ts`, `src/test/db-lot9-ops-ai-finance.test.ts` |
| F-40 | Double validation des dépenses (SoD) + clôture de période | **Fait** | Admin → Finances (`DbExportsAndExpensesPanel.tsx`) | `src/test/db-lot9-ops-ai-finance.test.ts`, `src/test/db-period-lock.test.ts` |
| F-41 à F-49 | Incidents auto (5 sources), vues enregistrées partagées, sondes connecteurs + `auth_error` + mode dégradé | **Fait** | Admin → Système (`IncidentsAndConnectorsPanel.tsx`), listes admin (`SavedViews.tsx`) | `src/lib/ops/connector-health.test.ts`, `src/test/db-revue-lots-6-10-suite.test.ts` (`Points 3, 6`) |
| F-50 | Centre de configuration dynamique (`app_settings` + `config-center.ts`) | **Fait** | Admin → Configuration | `src/lib/config-center.test.ts`, `src/test/db-lot2-config.test.ts` |
| F-51 | Disponibilité par point de vente (4 statuts, stock temps réel) | **Fait** | `/product/$slug`, Admin → Entrepôts | `src/test/db-f51-pos-availability.test.ts` |
| F-52 | Click & Collect avec réservation par magasin (`warehouse_stock.reserved`) | **Fait** | `/cart`, Admin → Commandes | `src/test/db-revue-lots-6-10-suite.test.ts` (`Point 7`) |
| F-53 à F-55 | Livraison express, facilités paiement, devis + suivi retards | **Fait** | `/cart`, `/devis`, Admin → Référentiel & Devis | `src/test/db-lot6-order-b2b-pickup-express.test.ts`, `src/test/db-lot6-quotes-sav-alerts.test.ts` |
| F-56 à F-61 | Portail B2B, store locator, alertes stock/précommande, SAV garantie, ops commerciales | **Fait** | `/magasins`, `/sav`, `/devis`, Admin → Référentiel | `src/test/db-lot6-quotes-sav-alerts.test.ts`, `src/test/db-preorders.test.ts` |

---

## 2. Exigences non-fonctionnelles (NF-01 à NF-21)

| Code | Exigence | Statut | Preuve / Fichier |
| :--- | :--- | :--- | :--- |
| NF-01 | Environnement de staging isolé, bandeau STAGING, mode simulation | **Action propriétaire** *(scripts & garde-fous faits, projet Supabase staging à créer)* | `docs/STAGING-ET-DEPLOIEMENT.md`, `scripts/staging-apply-migrations.mjs`, `src/lib/env-mode.test.ts` |
| NF-02 à NF-03 | TypeScript strict, tests PGlite + unitaires, déploiement continu | **Fait** | `npx tsc --noEmit` (0 erreur), `npx vitest run` (471+ tests) |
| NF-04, NF-17 à NF-20 | Charge 500k PV/j, 500 cmd/j, pic ×5, concurrence stock 0 survente | **Action propriétaire** *(scripts sécurisés faits, exécution sur staging à lancer)* | `docs/TESTS-DE-CHARGE.md`, `scripts/load-test.mjs`, `scripts/stock-race-test.mjs` |
| NF-05 à NF-07 | Bilingue FR/AR + RTL, SSR SEO, canonical par langue, `noindex` admin/preview | **Fait** | `src/lib/growth/seo.test.ts`, `src/test/db-review-fixes.test.ts` |
| NF-08 | MFA obligatoire (`aal2` serveur) & séparation des tâches (SoD) | **Action propriétaire** *(code & tests faits, enrôlement MFA + activation à faire)* | `supabase/migrations/0176_b2_b3_b5_backup_mfa_sod_legal.sql`, `src/test/db-mfa-sod.test.ts` |
| NF-09 à NF-11 | RBAC granulaire, exports protégés en base, journalisation & purge RGPD | **Fait** | `src/test/db-lot10-rbac-retention.test.ts`, `src/test/db-finitions-4.test.ts` (`Point 3`) |
| NF-12 | Sauvegardes chiffrées nocturnes + test restauration mensuel + alerte 48 h | **Action propriétaire** *(workflows & route faits, dépôt privé + secrets à configurer)* | `.github/workflows/backup.yml`, `.github/workflows/backup-restore-test.yml`, `src/test/db-mfa-sod.test.ts` |
| NF-13 à NF-16 | Sécurité secrets serveur, rate-limit public, audit total, intégrité stock | **Fait** | `src/test/db-rate-limit-scopes.test.ts`, `src/test/db-e2e.test.ts` |
| NF-21 | Documentation d'exploitation, runbooks et cahier de tests | **Fait** | `docs/RUNBOOK-EXPLOITATION-ET-SECURITE.md`, `docs/CAHIER-DE-TESTS.md` |
