# PROJECT PROGRESS TRACKER

Last Updated: **2026-11-28**

## Overall Status

| Phase / Lot | Status | Notes |
|---|---|---|
| **Baseline (`greenshop` live)** | **DONE** | Single-vendor FR/AR storefront, catalog, variants, COD checkout, orders, inventory reservations, returns, finances ledger, configurable AI keys, AI Writer, Photo-to-Product, Social/Video Studio, Shopping Assistant. |
| **Phase 0 — Architecture & `/docs/*`** | **DONE** | All 8 continuity & architecture documents created and committed (`80dba4a`). |
| **Lot 1 — RBAC (10 Roles), Audit & E-Commerce Plus** | **DONE** | 100% live E2E verified (0 errors). |
| **Lot 2 — China ERP (Suppliers, POs, Imports, Landed Cost)** | **DONE** | 100% live E2E verified (`PO-261128-4379` CNY → `IMP-261128-436` → Landed Cost `13,700 DT/u` → Stock Batch received, 0 errors). |
| **Lot 3 — Delivery Adapters, COD Recon, CRM & Notifications** | **DONE** | 100% live E2E verified (0 errors — shipment `FIR-MX0LXRT3` reconciled at `54,380 DT` net, CRM 360° note saved, 7 FR/AR notification templates & live alert). |
| **Lot 4 — Marketing & Meta Integration** | **DONE (verifying live)** | Migration `0029` applied live: `/api/meta-catalog.xml` live XML feed, Meta Pixel bridge + Conversions API server diagnostics + Graph API test, Campaigns manager with ROAS/CTR/approval gate, Abandoned Carts recovery, Newsletter subscribers CSV (`/admin/marketing`), + 2 unit tests. |
| **Lot 5 — AI Center & Human Approvals** | **NEXT** | Migration `0030`, AI Center dashboard, AI Business Analyst (real SQL), Demand Forecasting, Pricing Assistant, Approval Queue. |
| **Lot 6 — Automation Engine, Finance P&L & BI** | Pending | Migration `0028`, Visual Automation Builder + logs, Operating Expenses + P&L + Tax, BI Dashboard + Exports. |
| **Lot 7 — Production Hardening & Full E2E QA** | Pending | Full Vitest suite, RLS security audit, full FR/AR E2E verification, deployment sign-off. |

---

## Completed Lot 1 Deliverables

- [x] Fixed Shopping Assistant guest stock lookup (`get_variant_availability` RPC + refined FR/AR promo & budget matching)
- [x] Migration `0023_rbac_audit_and_storefront_plus.sql` applied live & bundled into `supabase/bootstrap.sql`
- [x] 10 PRD RBAC roles (`super_admin`..`analyst`) + 25 granular permissions + `has_permission()` + `get_my_rbac_profile()` + `useAuth().can()`
- [x] Immutable Audit Log enhancement (`log_audit_event()`) & Admin Audit Log viewer (`/admin/settings` → Journal d'audit)
- [x] Configurable Homepage CMS (`homepage_sections` table + `/admin/settings` → Page d'accueil CMS + live rendering in `/`)
- [x] Storefront Plus: Wishlist (`/wishlist` + ProductCard & Product Detail heart), Buy Now, Recently Viewed, Search Autocomplete, Newsletter subscription, Customer Testimonials
- [x] Technical SEO: dynamic `/sitemap.xml`, `/robots.txt`, Schema.org Product JSON-LD
- [x] Admin Products Plus: Duplicate product RPC, UTF-8 CSV Export, Bulk Price Adjustment with audit log, Barcode / Weight / Dimensions / Video URL / SEO Meta Title & Description
- [x] Unit tests (`src/lib/lot1.test.ts`)
