# TESTING & VERIFICATION LOG

## Automated Test Suite (`npm run test` — Vitest)

All **7 test files / 19 unit tests** passing:

1. `src/test/app-routing.test.tsx` (1 test) — router smoke check.
2. `src/lib/lot1.test.ts` (3 tests) — Lot 1 helpers, bulk price calculation, SEO/CMS guards.
3. `src/lib/erp/landed-cost.test.ts` (5 tests) — 5-method Landed Cost allocation (`quantity`, `weight`, `volume`, `value`, `manual`), exact TND millime (`0.001`) conservation, replenishment reorder math.
4. `src/lib/ops/delivery-crm.test.ts` (3 tests) — carrier COD net payout, CRM segmentation, bilingual notification templates.
5. `src/lib/marketing/marketing-metrics.test.ts` (2 tests) — ROAS/CTR/CPC/conversion math and XML escaping.
6. `src/lib/ai/business-intelligence.test.ts` (3 tests) — Pricing margin protection, dead-stock discounting, 30d/60d demand forecasting & risk classification.
7. `src/lib/bi/finance-bi.test.ts` (2 tests) — Tunisian P&L (Gross Profit, Net Profit, configurable VAT 19%, Timbre Fiscal) and Visual Automation condition evaluation.

## Quality Gates

- `npm run test` → **19 / 19 PASS**
- `npm run build` → **PASS** (client + Nitro SSR production bundles)
- `npm run typecheck` (`tsc --noEmit`) → **0 errors** (synced against live generated `src/integrations/supabase/types.ts`)
- `npm run lint` (`eslint .`) → **0 errors** across the entire repository
- Supabase Security Advisor (`get_advisors(security)`) → **0 ERRORs** (100% RLS enabled across all public tables, all views `security_invoker = true`, secret tables locked behind `SECURITY DEFINER` RPCs)

## Live Production E2E Verification (`https://greenshop-drab.vercel.app`)

| Lot       | Scope Verified Live                                                                                                                                                               | Console Errors | HTTP 4xx/5xx  | Status   |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------- | -------- |
| **Lot 1** | RBAC 10 roles, Audit Logs, Homepage CMS, Wishlist, Buy Now, Autocomplete, Newsletter, `/sitemap.xml`, `/robots.txt`, Admin Products Plus                                          | 0              | 0             | **PASS** |
| **Lot 2** | China Suppliers & FX, CNY Purchase Order (`PO-261128-4379`), Import (`IMP-261128-436`), Douane fee, Landed Cost (`13,700 DT/u`), Stock Batch receipt                              | 0              | 0             | **PASS** |
| **Lot 3** | Delivery Adapters & Shipment (`FIR-MX0LXRT3`), COD Reconciliation (`54,380 DT` net), CRM 360° note, Notifications & 7 FR/AR templates                                             | 0              | 0             | **PASS** |
| **Lot 4** | `/api/meta-catalog.xml`, Meta Pixel & CAPI diagnostics, Campaigns ROAS + approval gate, Abandoned Carts, Newsletter CSV                                                           | 0              | 0             | **PASS** |
| **Lot 5** | `/admin/ai-center`: SQL Business Analyst (`830,900 DT`), 53 SKUs Forecasting, Pricing Assistant, Human Approval Queue (`resolve_ai_approval`), AI Usage Logs                      | 0              | 0             | **PASS** |
| **Lot 6** | `/admin/automations` (4 visual workflows + live test run + execution logs), `/admin/finances` (P&L, OPEX create/delete, Tunisian Tax), `/admin/analytics` (Recharts BI + CSV/PDF) | 0              | 0             | **PASS** |
| **Lot 7** | Arabic RTL storefront (`dir="rtl"`), Client RBAC isolation (`client@weshop.tn` blocked from `/admin/*` & sensitive ERP/Finance/AI tables)                                         | Verified live  | Verified live | **PASS** |

## N-to-N business flow tests (`src/test/db-e2e.test.ts`)

Replays every file of `supabase/migrations` in an in-memory Postgres (PGlite) behind a stubbed `auth` schema, then drives the real RPCs as guest / customer / staff:
guest & customer orders, stock reservation/release, shipment, delivery finance entries, COD collection (once only), return request → approval → restock or damaged + loss, atomic rejection of over-stock orders, forbidden staff RPCs, RLS isolation, guest tracking (reference + phone).
Seed/storage-only migrations that need real Supabase are skipped; the core schema is asserted by the tests themselves.

`src/routes/api/webhooks.test.ts` covers the payment/carrier webhooks and the daily cron (secret checks, idempotent paid update, 503 without `CRON_SECRET`).
