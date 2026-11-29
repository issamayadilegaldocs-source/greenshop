# PROJECT PROGRESS TRACKER

Last Updated: **2026-11-28**

## Overall Status — 100% COMPLETE (ALL 7 LOTS DELIVERED & LIVE E2E VERIFIED)

| Phase / Lot | Status | Verification Summary |
|---|---|---|
| **Baseline (`greenshop` live)** | **DONE** | Single-vendor FR/AR storefront, catalog, variants, COD checkout, orders, inventory reservations, returns, finances ledger, configurable AI keys, AI Writer, Photo-to-Product, Social/Video Studio, Shopping Assistant. |
| **Phase 0 — Architecture & `/docs/*`** | **DONE** | All 8 continuity & architecture documents created (`PRD.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `ROADMAP.md`, `PROGRESS.md`, `DECISIONS.md`, `TESTING.md`). |
| **Lot 1 — RBAC (10 Roles), Audit & E-Commerce Plus** | **DONE** | Migrations `0023`–`0025` live; 10 RBAC roles + 25 permissions, Audit Logs, Homepage CMS, Wishlist, Buy Now, Recently Viewed, Autocomplete, Newsletter, Testimonials, `/sitemap.xml`, `/robots.txt`, Schema.org JSON-LD, Admin Duplicate/CSV/Bulk Price. **Live E2E: 100% PASS (0 errors).** |
| **Lot 2 — China ERP (Suppliers, POs, Imports, Landed Cost)** | **DONE** | Migrations `0026`–`0027` live; Suppliers + FX rates, Multi-currency POs, Import Shipments, 5-Method Landed Cost engine (`quantity`/`weight`/`volume`/`value`/`manual`) with exact TND millime conservation, Stock Batch receiving, Replenishment. **Live E2E: 100% PASS (0 errors).** |
| **Lot 3 — Delivery Adapters, COD Recon, CRM & Notifications** | **DONE** | Migration `0028` live; 4 Tunisian carrier adapters (First Delivery, Aramex, Navex, Internal), Shipment tracking & COD Reconciliation RPC, CRM 360° profiles/segments/notes/consents, Bilingual FR/AR Notification Center & 7 templates. **Live E2E: 100% PASS (0 errors).** |
| **Lot 4 — Marketing & Meta Integration** | **DONE** | Migration `0029` live; `/api/meta-catalog.xml` live XML feed, Meta Pixel bridge + Conversions API server diagnostics + Graph API test, Campaigns manager (ROAS/CTR/approval gate), Abandoned Carts recovery, Newsletter CSV. **Live E2E: 100% PASS (0 errors).** |
| **Lot 5 — AI Center & Human Approvals** | **DONE** | Migration `0030` live; `/admin/ai-center` (SQL-grounded AI Business Analyst, 30j/60j Demand Forecasting, Pricing & Margin Assistant, Human Approval Queue with atomic `resolve_ai_approval` RPC, AI Usage Logs). **Live E2E: 100% PASS (0 errors).** |
| **Lot 6 — Automation Engine, Finance P&L & BI** | **DONE** | Migration `0031` live; `/admin/automations` visual workflow builder + live runner + execution logs, `/admin/finances` P&L + Operating Expenses + Tunisian Tax settings + Accounting CSV, `/admin/analytics` BI Dashboard with Recharts + CSV/PDF export. **Live E2E: 100% PASS (0 errors).** |
| **Lot 7 — Production Hardening, Security Audit & Final E2E QA** | **DONE** | Migration `0032` live (0 Supabase Security Advisor `ERROR`s), live `types.ts` regenerated across all 32 migrations, 19/19 Vitest unit tests, 0 TypeScript errors, 0 ESLint errors across the full repo, final FR+AR RTL & client RBAC isolation live E2E QA. |

---

## Plan 2 — Lot 1 : Checkout et commande (code écrit, base NON migrée)

Migrations `0048`–`0051` écrites et rejouées dans PGlite (tests `src/test/db-e2e.test.ts`) ; **pas encore appliquées à Supabase** (`npm run db:push`), donc `src/integrations/supabase/types.ts` n'a pas les nouvelles colonnes (casts temporaires à retirer après `npm run db:types`).

| # | Sujet | État | Vérifié |
|---|---|---|---|
| 1.1 | Frais par gouvernorat / délégation (`delivery_zones`, `quote_delivery`, calcul serveur dans `create_order`, onglet « Zones et tarifs » dans `/admin/delivery`, affichage panier) | Code fait | SQL testé (zone, seuil gratuit, délégation, repli sur `store_settings`, frais facturés par le serveur). UI non testée dans le navigateur. |
| 1.2 | Anti-doublon (clé d'idempotence UUID, index unique, refus même téléphone + mêmes lignes sous 10 min, bouton verrouillé) | Code fait | SQL testé (rejeu = même commande, stock réservé une fois, doublon refusé, commande annulée ne bloque pas). |
| 1.3 | OTP SMS (activable dans Paramètres) : code 6 chiffres haché+sel, 5 min, 5 essais, limitation de débit, preuve à usage unique consommée par `create_order` | Code fait | SQL testé (essais, expiration, hachage, preuve liée au téléphone, usage unique). Adaptateur SMS testé avec `fetch` simulé ; **aucun envoi réel** (Twilio/passerelle non configurés). |
| 1.4 | Limitation de débit sur la création de commande (10 / 10 min / IP) | Code fait | Portée `order` testée côté SQL ; la fonction serveur n'a pas de test dédié. |
| 1.5 | `notification_outbox` (e-mail, SMS, WhatsApp Cloud API), déclencheurs création + statuts confirmed/shipped/delivered/cancelled, reprise avec backoff, `dedupe_key` unique, routes `/api/cron/daily-ops` et `/api/cron/notifications` | Code fait | SQL testé (une ligne par canal, pas de doublon, claim/retry/dead/sent). Gabarits et adaptateurs testés. `processOutbox` lui-même et les envois réels (Resend/Brevo, Twilio, WhatsApp) **non testés**. Le cron Vercel du dépôt est quotidien : planifier `/api/cron/notifications` toutes les 5 min avec un ordonnanceur externe. |
| 1.6 | Textes selon le mode de paiement, points fidélité et carte cadeau au checkout (`create_order`) | Partiel | SQL testé (points, carte cadeau, plafonds). Titre/description/total du panier adaptés ; les autres textes COD (page de confirmation, métadonnées) restent à relire. La redirection vers la passerelle est le Lot 2. |

Limite connue : une carte cadeau réduit `orders.total` (traitée comme règlement) ; la comptabilité enregistre donc le net.

