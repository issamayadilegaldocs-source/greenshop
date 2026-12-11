/**
 * @vitest-environment node
 *
 * PGlite integration tests for Prompt 3 (Points 1 to 8) — strictly one `it(...)` per point.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Revue Lots 6-10 Suite — Points 1 à 8", () => {
  const db = new PGlite();
  const adminId = "11111111-1111-4111-8111-111111111111";
  const productStaffId = "22222222-2222-4222-8222-222222222222";
  const customerId = "33333333-3333-4333-8333-333333333333";

  let catId = "";
  let whStoreId = "";
  let prodAId = "";
  let varAId = "";
  let prodBId = "";
  let varBId = "";

  async function act(uid: string | null) {
    await db.query(
      `select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)`,
      [uid ? JSON.stringify({ sub: uid, role: "authenticated" }) : "", uid ?? ""],
    );
  }

  async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
    const res = await db.query<T>(sql, params);
    return res.rows[0]!;
  }

  beforeAll(async () => {
    await db.exec(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin;
      create schema auth; create schema extensions; create schema storage;
      create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
      create table auth.mfa_factors(id uuid primary key default gen_random_uuid(), user_id uuid, status text);
      create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid, ip inet, user_agent text, created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true),''),'anon') $$;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
      create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
      grant usage on schema public, auth to anon, authenticated, service_role;
    `);
    const demoSeedOnly = new Set([52, 53, 54, 55, 56, 58, 59]);
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    for (const f of fs
      .readdirSync(dir)
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      const num = Number(f.slice(0, 4));
      if (demoSeedOnly.has(num)) continue;
      try {
        await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
      } catch (err) {
        if (f.startsWith("0037_") || f.startsWith("0038_") || f.startsWith("0039_") || num >= 48) {
          throw err;
        }
      }
    }

    await db.query(
      `insert into auth.users(id, email) values
        ($1, 'admin@suite.tn'),
        ($2, 'prod@suite.tn'),
        ($3, 'cust@suite.tn')`,
      [adminId, productStaffId, customerId],
    );
    await db.query(
      `insert into user_roles(user_id, role) values
        ($1, 'admin'),
        ($2, 'staff')`,
      [adminId, productStaffId],
    );
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values
        ($1, 'product_manager')`,
      [productStaffId],
    );

    await db.query(`update tax_settings set stamp_duty_tnd = 1.000`);

    catId = (
      await one<{ id: string }>(
        `insert into categories(name_fr, name_ar, slug) values ('Suite Cat', 'فئة', 'suite-cat') returning id`,
      )
    ).id;

    whStoreId = (
      await one<{ id: string }>(
        `insert into warehouses(code, name_fr, name_ar, city, address, allow_click_collect, is_public_store, is_active)
         values ('SUITE-WH', 'Magasin Suite', 'متجر', 'Tunis', '10 Avenue Suite', true, true, true) returning id`,
      )
    ).id;

    prodAId = (
      await one<{ id: string }>(
        `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
         values ($1, 'Produit A', 'منتج أ', 'suite-prod-a', 'SUITE-A', 50.000, 'published') returning id`,
        [catId],
      )
    ).id;
    varAId = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active)
         values ($1, 'SUITE-A-V1', 50.000, true) returning id`,
        [prodAId],
      )
    ).id;
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 20.000)
       on conflict (variant_id) do update set cost = excluded.cost`,
      [varAId],
    );
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 50, 0)
       on conflict (variant_id) do update set available = 50, reserved = 0`,
      [varAId],
    );

    prodBId = (
      await one<{ id: string }>(
        `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
         values ($1, 'Produit B', 'منتج ب', 'suite-prod-b', 'SUITE-B', 30.000, 'published') returning id`,
        [catId],
      )
    ).id;
    varBId = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active)
         values ($1, 'SUITE-B-V1', 30.000, true) returning id`,
        [prodBId],
      )
    ).id;
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 15.000)
       on conflict (variant_id) do update set cost = excluded.cost`,
      [varBId],
    );
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 50, 0)
       on conflict (variant_id) do update set available = 50, reserved = 0`,
      [varBId],
    );
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it("Point 1 (Packs): applies bundle price server-side, validates components/dates/floor, ignores client price", async () => {
    await act(adminId);
    const bundle = await one<{ id: string }>(
      `insert into product_bundles(name_fr, name_ar, product_ids, bundle_price_tnd, compare_price_tnd, is_active)
       values ('Pack A+B', 'باقة', ARRAY[$1::uuid, $2::uuid], 65.000, 80.000, true) returning id`,
      [prodAId, prodBId],
    );

    // 1 pack: A (50) + B (30) sold at 65 DT (+ 1 DT stamp) & ignores bogus client unitPrice=1
    await act(customerId);
    const ord1 = await one<{
      r: { order_id: string; subtotal: number; stamp_duty: number; total: number };
    }>(
      `select public.create_order(
         'Client Pack 1', '+21629100001', 'Tunis', '10 Rue Pack', null, null,
         jsonb_build_array(
           jsonb_build_object('variant_id', $1::uuid, 'quantity', 1, 'bundle_id', $3::uuid, 'unitPrice', 1),
           jsonb_build_object('variant_id', $2::uuid, 'quantity', 1, 'bundle_id', $3::uuid, 'unitPrice', 1)
         )
       ) as r`,
      [varAId, varBId, bundle.id],
    );
    expect(Number(ord1.r.subtotal)).toBe(65);
    expect(Number(ord1.r.stamp_duty)).toBe(1);
    const bLines = await one<{ n: number }>(
      `select count(*)::int n from order_items where order_id = $1 and bundle_id = $2`,
      [ord1.r.order_id, bundle.id],
    );
    expect(bLines.n).toBe(2);

    // 2 packs: 130 DT
    const ord2 = await one<{ r: { subtotal: number } }>(
      `select public.create_order(
         'Client Pack 2', '+21629100002', 'Tunis', '10 Rue Pack', null, null,
         jsonb_build_array(
           jsonb_build_object('variant_id', $1::uuid, 'quantity', 2, 'bundle_id', $3::uuid),
           jsonb_build_object('variant_id', $2::uuid, 'quantity', 2, 'bundle_id', $3::uuid)
         )
       ) as r`,
      [varAId, varBId, bundle.id],
    );
    expect(Number(ord2.r.subtotal)).toBe(130);

    // Same components WITHOUT bundle_id: normal price 80 DT
    const ordNormal = await one<{ r: { subtotal: number } }>(
      `select public.create_order(
         'Client Normal', '+21629100003', 'Tunis', '10 Rue Pack', null, null,
         jsonb_build_array(
           jsonb_build_object('variant_id', $1::uuid, 'quantity', 1),
           jsonb_build_object('variant_id', $2::uuid, 'quantity', 1)
         )
       ) as r`,
      [varAId, varBId],
    );
    expect(Number(ordNormal.r.subtotal)).toBe(80);

    // Mismatched component quantity -> invalid_bundle
    await expect(
      db.query(
        `select public.create_order(
           'Client Bad Qty', '+21629100004', 'Tunis', '10 Rue Pack', null, null,
           jsonb_build_array(
             jsonb_build_object('variant_id', $1::uuid, 'quantity', 2, 'bundle_id', $3::uuid),
             jsonb_build_object('variant_id', $2::uuid, 'quantity', 1, 'bundle_id', $3::uuid)
           )
         )`,
        [varAId, varBId, bundle.id],
      ),
    ).rejects.toThrow(/invalid_bundle/);

    // Expired bundle -> invalid_bundle
    const expiredBundle = await one<{ id: string }>(
      `insert into product_bundles(name_fr, name_ar, product_ids, bundle_price_tnd, compare_price_tnd, is_active, ends_at)
       values ('Pack Expire', 'منتهي', ARRAY[$1::uuid, $2::uuid], 65.000, 80.000, true, now() - interval '1 hour') returning id`,
      [prodAId, prodBId],
    );
    await expect(
      db.query(
        `select public.create_order(
           'Client Exp', '+21629100005', 'Tunis', '10 Rue Pack', null, null,
           jsonb_build_array(
             jsonb_build_object('variant_id', $1::uuid, 'quantity', 1, 'bundle_id', $3::uuid),
             jsonb_build_object('variant_id', $2::uuid, 'quantity', 1, 'bundle_id', $3::uuid)
           )
         )`,
        [varAId, varBId, expiredBundle.id],
      ),
    ).rejects.toThrow(/invalid_bundle/);

    // Bundle below F-31 floor in block mode -> price_below_floor (cost sum = 35, 15% floor = 40.25)
    await act(adminId);
    await db.query(
      `update app_settings set value = '{"mode":"block","trigger_amount_tnd":10,"min_margin_pct":15}'::jsonb where key = 'pricing.floor_policy'`,
    );
    const lowBundle = await one<{ id: string }>(
      `insert into product_bundles(name_fr, name_ar, product_ids, bundle_price_tnd, compare_price_tnd, is_active)
       values ('Pack Trop Bas', 'منخفض', ARRAY[$1::uuid, $2::uuid], 30.000, 80.000, true) returning id`,
      [prodAId, prodBId],
    );
    await act(customerId);
    await expect(
      db.query(
        `select public.create_order(
           'Client Low', '+21629100006', 'Tunis', '10 Rue Pack', null, null,
           jsonb_build_array(
             jsonb_build_object('variant_id', $1::uuid, 'quantity', 1, 'bundle_id', $3::uuid),
             jsonb_build_object('variant_id', $2::uuid, 'quantity', 1, 'bundle_id', $3::uuid)
           )
         )`,
        [varAId, varBId, lowBundle.id],
      ),
    ).rejects.toThrow(/price_below_floor/);
  });

  it("Point 2 (Import Rollback): deletes created products, restores modified prices, archives ordered, guards expiry & replay", async () => {
    await act(adminId);
    const batchId = (
      await one<{ id: string }>(
        `select public.create_product_import_batch('catalogue-test.xlsx', 4) as id`,
      )
    ).id;

    // 3 created products
    const createdIds: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const p = await one<{ id: string }>(
        `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
         values ($1, $2, $2, $3, $4, 40.000, 'published') returning id`,
        [catId, `Imp Prod ${i}`, `imp-prod-${i}`, `IMP-SKU-${i}`],
      );
      await db.query(`select public.record_import_product_created($1, $2)`, [batchId, p.id]);
      createdIds.push(p.id);
    }

    // Modify existing prodB (30 -> 45)
    await db.query(
      `select public.apply_import_product_update($1, $2, 'Produit B Mod', 'منتج ب', 45.000, 15.000)`,
      [batchId, prodBId],
    );
    expect(
      Number(
        (await one<{ price: number }>(`select price from products where id = $1`, [prodBId])).price,
      ),
    ).toBe(45);

    // Rollback -> 3 created deleted, prodB restored to 30
    const rb = await one<{
      r: { deleted: number; archived: number; restored: number; conflicts: unknown[] };
    }>(`select public.rollback_product_import_batch($1) as r`, [batchId]);
    expect(rb.r.deleted).toBe(3);
    expect(rb.r.restored).toBeGreaterThanOrEqual(1);
    expect(
      Number(
        (await one<{ price: number }>(`select price from products where id = $1`, [prodBId])).price,
      ),
    ).toBe(30);

    // Second rollback -> import_already_rolled_back
    await expect(
      db.query(`select public.rollback_product_import_batch($1)`, [batchId]),
    ).rejects.toThrow(/import_already_rolled_back/);

    // Expired batch -> import_rollback_expired
    const oldBatch = (
      await one<{ id: string }>(
        `insert into product_import_batches(filename, row_count, created_at)
         values ('old.csv', 1, now() - interval '15 days') returning id`,
      )
    ).id;
    await expect(
      db.query(`select public.rollback_product_import_batch($1)`, [oldBatch]),
    ).rejects.toThrow(/import_rollback_expired/);
  });

  it("Point 3 (Degraded Mode): create_order blocks online payment with payment_method_disabled while COD succeeds", async () => {
    await act(adminId);
    await db.query(
      `insert into payment_gateway_settings(provider_code, display_name, is_enabled, mode)
       values ('konnect', 'Konnect', true, 'sandbox')
       on conflict (provider_code) do update set is_enabled = true`,
    );
    // 2 consecutive failures put online_payment into degraded_mode
    await db.query(`select public.record_connector_health('online_payment', false, 'http_503')`);
    await db.query(`select public.record_connector_health('online_payment', false, 'http_503')`);

    const deg = await one<{ r: string[] }>(`select public.get_degraded_connectors() as r`);
    expect(deg.r).toContain("online_payment");

    await act(customerId);
    await expect(
      db.query(
        `select public.create_order(
           'Client Online', '+21629200001', 'Tunis', '10 Rue Pay', null, null,
           jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 1)),
           null, false, null, 'konnect'
         )`,
        [varAId],
      ),
    ).rejects.toThrow(/payment_method_disabled/);

    // COD still passes
    const cod = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         'Client COD', '+21629200002', 'Tunis', '10 Rue Pay', null, null,
         jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 1)),
         null, false, null, 'cod'
       ) as r`,
      [varAId],
    );
    expect(cod.r.order_id).toBeTruthy();

    // Recover connector
    await act(adminId);
    await db.query(`select public.record_connector_health('online_payment', true, null)`);
  });

  it("Point 4 (Protected Exports): enforces role permissions, logs sensitive access, and preserves carrier columns", async () => {
    // product_manager has neither finances.manage nor delivery.manage
    await act(productStaffId);
    await expect(
      db.query(`select public.export_accounting_ledger(current_date - 30, current_date)`),
    ).rejects.toThrow(/forbidden_accounting_export/);
    await expect(db.query(`select public.export_carrier_manifest('all')`)).rejects.toThrow(
      /forbidden_carrier_export/,
    );

    await act(adminId);
    const manifest = await one<{ r: Array<Record<string, unknown>> }>(
      `select public.export_carrier_manifest('all') as r`,
    );
    expect(Array.isArray(manifest.r)).toBe(true);
    if (manifest.r.length > 0) {
      const first = manifest.r[0]!;
      expect(first).toHaveProperty("Reference");
      expect(first).toHaveProperty("Destinataire");
      expect(first).toHaveProperty("Telephone");
      expect(first).toHaveProperty("Gouvernorat");
      expect(first).toHaveProperty("Adresse");
      expect(first).toHaveProperty("Montant COD (TND)");
      expect(first).toHaveProperty("Transporteur");
      expect(first).toHaveProperty("Tracking");
    }

    const logCount = await one<{ n: number }>(
      `select count(*)::int n from sensitive_access_logs where resource_type = 'carrier_manifest_export'`,
    );
    expect(logCount.n).toBeGreaterThanOrEqual(1);
  });

  it("Point 5 (CMS Preview): valid token resolves draft, wrong-entity token returns null, expired token returns null", async () => {
    await act(adminId);
    const postA = await one<{ id: string }>(
      `insert into blog_posts(slug, title_fr, excerpt_fr, content_fr, is_published)
       values ('draft-article-a', 'Brouillon A', 'Extrait A', 'Contenu A', false) returning id`,
    );
    const postB = await one<{ id: string }>(
      `insert into blog_posts(slug, title_fr, excerpt_fr, content_fr, is_published)
       values ('pub-article-b', 'Publié B', 'Extrait B', 'Contenu B', true) returning id`,
    );

    const tokA = await one<{ r: { token: string } }>(
      `select public.create_cms_preview_token('/blog/draft-article-a', '{}'::jsonb, 'blog', $1) as r`,
      [postA.id],
    );

    // Valid token for A resolves draft A
    await act(null);
    const resolvedA = await one<{ r: { title_fr: string } | null }>(
      `select public.resolve_cms_preview_entity($1, 'blog', 'draft-article-a') as r`,
      [tokA.r.token],
    );
    expect(resolvedA.r?.title_fr).toBe("Brouillon A");

    // Token for A used on article B returns null (must NOT unlock B)
    const crossB = await one<{ r: unknown }>(
      `select public.resolve_cms_preview_entity($1, 'blog', 'pub-article-b') as r`,
      [tokA.r.token],
    );
    expect(crossB.r).toBeNull();
    expect(postB.id).toBeTruthy();

    // Expired token returns null
    await db.query(
      `update cms_preview_tokens set expires_at = now() - interval '1 minute' where token = $1`,
      [tokA.r.token],
    );
    const expiredRes = await one<{ r: unknown }>(
      `select public.resolve_cms_preview_entity($1, 'blog', 'draft-article-a') as r`,
      [tokA.r.token],
    );
    expect(expiredRes.r).toBeNull();
  });

  it("Point 6 (Automatic Ops Incidents): deduplicates repeated causes and respects disabled sources", async () => {
    await act(adminId);
    // Repeated carrier_sync_failures -> 1 single open incident for the same day/provider
    const ord = await one<{ id: string }>(`select id from orders limit 1`);
    await db.query(
      `insert into carrier_sync_failures(order_id, carrier_code, operation, payload, error_message, status)
       values ($1, 'aramex_tn', 'create_parcel', '{}'::jsonb, 'timeout 1', 'pending')`,
      [ord.id],
    );
    await db.query(
      `insert into carrier_sync_failures(order_id, carrier_code, operation, payload, error_message, status)
       values ($1, 'aramex_tn', 'create_parcel', '{}'::jsonb, 'timeout 2', 'pending')`,
      [ord.id],
    );
    const carrierInc = await one<{ n: number }>(
      `select count(*)::int n from ops_incidents where dedupe_key like 'carrier:aramex_tn:%' and status <> 'resolved'`,
    );
    expect(carrierInc.n).toBe(1);

    // Disabled source creates nothing
    await db.query(
      `update app_settings
          set value = jsonb_set(value, '{sources,ai_budget,enabled}', 'false'::jsonb)
        where key = 'ops.incidents'`,
    );
    const disabledId = await one<{ id: string | null }>(
      `select public.raise_ops_incident('ai', 'medium', 'Budget IA', '{}'::jsonb, 'ai:budget:disabled-test', 'ai_budget') as id`,
    );
    expect(disabledId.id).toBeNull();
  });

  it("Point 7 (Pickup Reservation): concurrent pickup orders reserve warehouse_stock, block overflow, release on cancel & confirm", async () => {
    await act(adminId);
    // Seed 5 units at whStoreId for varAId via stock_batches
    await db.query(
      `insert into stock_batches(batch_code, product_id, variant_id, warehouse_id, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd)
       values ('BATCH-P7-001', $1, $2, $3, 'LOCAL', 5, 5, 20.000)`,
      [prodAId, varAId, whStoreId],
    );
    await db.query(`select public.recalculate_warehouse_stock()`);

    // Order 1: pickup 3 units -> accepted (quantity=5, reserved=3, avail=2)
    await act(customerId);
    const p1 = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         'Pickup 1', '+21629700001', 'Tunis', 'Retrait Magasin', null, null,
         jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 3)),
         null, false, $2::uuid, 'cod'
       ) as r`,
      [varAId, whStoreId],
    );
    const ws1 = await one<{ quantity: number; reserved: number }>(
      `select quantity, reserved from warehouse_stock where warehouse_id = $1 and variant_id = $2`,
      [whStoreId, varAId],
    );
    expect(ws1.quantity).toBe(5);
    expect(ws1.reserved).toBe(3);

    // Order 2: pickup 3 units -> refused with insufficient_stock_at_pickup (only 2 left!)
    await expect(
      db.query(
        `select public.create_order(
           'Pickup 2', '+21629700002', 'Tunis', 'Retrait Magasin', null, null,
           jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 3)),
           null, false, $2::uuid, 'cod'
         )`,
        [varAId, whStoreId],
      ),
    ).rejects.toThrow(/insufficient_stock_at_pickup/);

    // Order 3: pickup 2 units -> accepted (reserved=5)
    const p3 = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         'Pickup 3', '+21629700003', 'Tunis', 'Retrait Magasin', null, null,
         jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 2)),
         null, false, $2::uuid, 'cod'
       ) as r`,
      [varAId, whStoreId],
    );
    expect(p3.r.order_id).toBeTruthy();

    // Cancel p3 before confirmation -> reserved drops from 5 to 3
    await act(adminId);
    await db.query(`select public.update_order_status($1, 'cancelled', 'Annulation test')`, [
      p3.r.order_id,
    ]);
    const wsAfterCancel = await one<{ quantity: number; reserved: number }>(
      `select quantity, reserved from warehouse_stock where warehouse_id = $1 and variant_id = $2`,
      [whStoreId, varAId],
    );
    expect(wsAfterCancel.quantity).toBe(5);
    expect(wsAfterCancel.reserved).toBe(3);

    // Confirm p1 -> quantity drops 5 -> 2 and reserved drops 3 -> 0
    await db.query(`select public.update_order_status($1, 'confirmed', 'Confirmation test')`, [
      p1.r.order_id,
    ]);
    const wsAfterConfirm = await one<{ quantity: number; reserved: number }>(
      `select quantity, reserved from warehouse_stock where warehouse_id = $1 and variant_id = $2`,
      [whStoreId, varAId],
    );
    expect(wsAfterConfirm.quantity).toBe(2);
    expect(wsAfterConfirm.reserved).toBe(0);

    // Recalculate gives exact same result
    await db.query(`select public.recalculate_warehouse_stock()`);
    const wsAfterRecalc = await one<{ quantity: number; reserved: number }>(
      `select quantity, reserved from warehouse_stock where warehouse_id = $1 and variant_id = $2`,
      [whStoreId, varAId],
    );
    expect(wsAfterRecalc).toEqual(wsAfterConfirm);
  });

  it("Point 8 (Multi-Variant Price Floor): identifies exact blocked variants and aligns floor_price with request_price_floor_approval", async () => {
    await act(adminId);
    await db.query(
      `update app_settings set value = '{"mode":"block","trigger_amount_tnd":500,"min_margin_pct":15}'::jsonb where key = 'pricing.floor_policy'`,
    );

    const multiProd = await one<{ id: string }>(
      `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
       values ($1, 'Multi Var', 'متعدد', 'multi-var-p8', 'MULTI-P8', 800.000, 'published') returning id`,
      [catId],
    );
    const v1 = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'MV-1', 800.000, true) returning id`,
        [multiProd.id],
      )
    ).id;
    const v2 = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'MV-2', 800.000, true) returning id`,
        [multiProd.id],
      )
    ).id;
    const v3 = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'MV-3', 800.000, true) returning id`,
        [multiProd.id],
      )
    ).id;
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 600.000), ($2, 600.000), ($3, 600.000)
       on conflict (variant_id) do update set cost = excluded.cost`,
      [v1, v2, v3],
    );

    // Non-admin checks 3 variants: v1 OK (750 >= 690), v2 blocked (620 < 690), v3 promo blocked (600 < 690)
    await act(productStaffId);
    const check = await one<{
      r: Array<{
        variant_id: string;
        sku: string;
        field: string;
        requested_price: number;
        floor_price: number;
      }>;
    }>(`select public.check_product_price_floors($1::jsonb) as r`, [
      JSON.stringify([
        { id: v1, sku: "MV-1", price: 750, promo_price: null },
        { id: v2, sku: "MV-2", price: 620, promo_price: null },
        { id: v3, sku: "MV-3", price: 800, promo_price: 600 },
      ]),
    ]);
    expect(check.r).toHaveLength(2);
    expect(check.r.map((x) => x.variant_id)).toEqual([v2, v3]);
    expect(check.r[0]!.field).toBe("price");
    expect(check.r[1]!.field).toBe("promo_price");
    expect(Number(check.r[0]!.floor_price)).toBe(690);

    // Request approval for v2 and v3 -> 2 distinct approvals with exact same floor_price (690)
    const req2 = await one<{ r: { id: string; floor_price: number } }>(
      `select public.request_price_floor_approval($1, 'price', 620, 'Fin de série v2') as r`,
      [v2],
    );
    const req3 = await one<{ r: { id: string; floor_price: number } }>(
      `select public.request_price_floor_approval($1, 'promo_price', 600, 'Fin de série v3') as r`,
      [v3],
    );
    expect(req2.r.id).not.toBe(req3.r.id);
    expect(Number(req2.r.floor_price)).toBe(Number(check.r[0]!.floor_price));
    expect(Number(req3.r.floor_price)).toBe(Number(check.r[1]!.floor_price));
  });
});
