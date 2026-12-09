# GreenShop V5 — Rapport d'Audit, Matrice de Conformité & Decision Register

*Date : 9 décembre 2026 · Dernière migration appliquée sur Supabase (`msjlwxjsmijwnyywhknf`) : `0184`.*

## 1. Synthèse de conformité V5 (après Lots 1 → 7)

| Module V5 | Priorité | Statut | Preuves (Code, Migrations & Tests) |
|---|---|---|---|
| **3 State Machines indépendantes (§9)** | P0 | **Implemented & Verified** | `0180`, `src/lib/state-machines.ts`, `OrderStateMachinesCard.tsx`, `db-v5-state-machines.test.ts` |
| **Picking, Packing & Handover (§11)** | P0 | **Implemented & Verified** | `0181`, `/admin/picking`, `src/lib/ops/picking-packing.ts`, `db-v5-picking-packing.test.ts` |
| **SKU, Barcode & Scanning (§12)** | P0 | **Implemented & Verified** | `0181` (`variant_barcodes`, `warehouse_scan_logs`, `register_variant_barcode`), `barcode-picking.test.ts` |
| **COD Relevés CSV/XLSX & Litiges (§15)** | P0 | **Implemented & Verified** | `0182`, `src/lib/ops/cod-statement.ts`, `CodStatementImportPanel.tsx`, `db-v5-cod-statement.test.ts` |
| **PIM 9 Types Attributs & Garde Publication (§6)** | P0/P1 | **Implemented & Verified** | `0183`, `AttributeDialog.tsx`, `types.ts`, `db-v5-pim-attributes.test.ts` |
| **Business Rules Engine (§20)** | P0/P1 | **Implemented & Verified** | `0184` (priorités, conflits, versions/rollback, dead-letter backoff, garde-fou sécurité), `db-v5-bre-engine.test.ts` |
| **Sécurité RBAC / RLS / MFA (§3 & §23)** | P0 | **Implemented & Verified** | `admin-rbac.ts` (`ADMIN_MFA_REQUIRED` actif par défaut), `0178`, `db-mfa-sod.test.ts`, `admin-rbac.test.ts` |
| **Tests E2E Playwright & Charge k6 (§25 & §26)** | P0 | **Implemented (À exécuter en staging)** | `playwright.config.ts`, `e2e/v5-storefront-and-ops.spec.ts`, `scripts/k6-v5-load-plan.js` |
| **Livrables V5 (§4.3, §5, §27)** | P0/P1 | **Implemented** | `V5-STATE-MACHINES.md`, `V5-UX-ACCEPTANCE-CRITERIA.md`, `V5-MARKET-BENCHMARK.md` |
| **Staging, Repo Privé & Backups (§28)** | P0 | **Action Propriétaire** | Workflows CI/backup présents ; secrets GitHub, projet Supabase Staging et test de restauration réel à activer. |

## 2. Decision Register Propriétaire (§30 — DEC-01 à DEC-15)

| ID | Décision à confirmer par le propriétaire | État actuel provisoire sûr | Statut |
|---|---|---|---|
| **DEC-01** | Nom commercial final (`GreenShop` vs `Maison Noura`) | Configurable dans `store_settings` | À confirmer |
| **DEC-02** | Zones géographiques desservies au lancement | 24 gouvernorats configurables | À confirmer |
| **DEC-03** | Transporteurs réels, contrats, API et formats relevés COD | Aramex + import CSV/XLSX générique | À confirmer |
| **DEC-04** | Grille de frais de livraison & seuil de gratuité | Paramétrable dans Admin → Livraison | À confirmer |
| **DEC-05** | Valorisation FIFO & allocation landed cost (validation comptable) | FIFO actif (`0151`) + landed cost (`0024`/`0179`) | À confirmer |
| **DEC-06** | Politique de réservation stock & délai confirmation | Réservation atomique à la commande | À confirmer |
| **DEC-07** | Tentatives confirmation & revue humaine fraude COD | File `queue.tsx` + score COD explicable | À confirmer |
| **DEC-08** | Politique légale retours, remboursements, garantie & timbre fiscal | RMA quarantaine + timbre configurable | À confirmer |
| **DEC-09** | Plancher de marge & approbation promotions | Plancher + approbation active (`0167`/`0177`) | À confirmer |
| **DEC-10** | Paiement en ligne (Konnect / Flouci / Paymee) vs COD | COD prioritaire ; adaptateurs prêts en sandbox | À confirmer |
| **DEC-11** | Fournisseurs SMS / Email / WhatsApp & budget | Mode simulation sûr si non configuré | À confirmer |
| **DEC-12** | Liste nominateurs, rôles internes & seuils d'approbation | RBAC + MFA par défaut + double validation | À confirmer |
| **DEC-13** | Objectifs de charge (100 → 500 cmd/j) & budget Supabase/Vercel Pro | Plan k6 prêt (`scripts/k6-v5-load-plan.js`) | À confirmer |
| **DEC-14** | RPO/RTO, conservation des données & politique d'accès | Purge automatique + workflow backup prêt | À confirmer |
| **DEC-15** | Matériel d'entrepôt (smartphone / lecteur HID / imprimante thermique) | Compatible clavier HID + étiquettes Code-39 SVG | À confirmer |
