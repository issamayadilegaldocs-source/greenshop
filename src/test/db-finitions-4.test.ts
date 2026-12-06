/**
 * @vitest-environment node
 *
 * PGlite integration tests for Prompt 4 (Finitions 4: Points 1, 2, 3).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Finitions 4 — Connecteurs auth_error, Cadeau journal stock, Export newsletter DB", () => {
  const db = new PGlite();
  const adminId = "44444444-4444-4444-8444-444444444441";
  const productStaffId = "44444444-4444-4444-8444-444444444442";
  const marketingStaffId = "44444444-4444-4444-8444-444444444443";
  const customerId = "44444444-4444-4444-8444-444444444444";

  let catId = "";
  let prodId = "";
  let varId = "";
  let giftProdId = "";
  let giftVarId = "";

  async function act(uid: string | null) {
    await db.query(
      `select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false)`,
      [uid ?? "", uid ? "authenticated" : "anon"],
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
        ($1, 'admin@fin4.tn'),
        ($2, 'prod@fin4.tn'),
        ($3, 'mkt@fin4.tn'),
        ($4, 'cust@fin4.tn')`,
      [adminId, productStaffId, marketingStaffId, customerId],
    );
    await db.query(
      `insert into user_roles(user_id, role) values
        ($1, 'admin'),
        ($2, 'staff'),
        ($3, 'staff')`,
      [adminId, productStaffId, marketingStaffId],
    );
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values
        ($1, 'product_manager'),
        ($2, 'marketing_manager')`,
      [productStaffId, marketingStaffId],
    );

    catId = (
      await one<{ id: string }>(
        `insert into categories(name_fr, name_ar, slug) values ('Fin4 Cat', 'فئة', 'fin4-cat') returning id`,
      )
    ).id;

    prodId = (
      await one<{ id: string }>(
        `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
         values ($1, 'Produit Principal', 'منتج', 'fin4-main', 'FIN4-MAIN', 100.000, 'published') returning id`,
        [catId],
      )
    ).id;
    varId = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active)
         values ($1, 'FIN4-MAIN-V1', 100.000, true) returning id`,
        [prodId],
      )
    ).id;
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 50.000)
       on conflict (variant_id) do update set cost = excluded.cost`,
      [varId],
    );
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 20, 0)
       on conflict (variant_id) do update set available = 20, reserved = 0`,
      [varId],
    );

    giftProdId = (
      await one<{ id: string }>(
        `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
         values ($1, 'Trousse Cadeau', 'هدية', 'fin4-gift', 'FIN4-GIFT', 25.000, 'published') returning id`,
        [catId],
      )
    ).id;
    giftVarId = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active)
         values ($1, 'FIN4-GIFT-V1', 25.000, true) returning id`,
        [giftProdId],
      )
    ).id;
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 12.000)
       on conflict (variant_id) do update set cost = excluded.cost`,
      [giftVarId],
    );
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 5, 0)
       on conflict (variant_id) do update set available = 5, reserved = 0`,
      [giftVarId],
    );
    await db.query(
      `insert into stock_batches(batch_code, product_id, variant_id, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd)
       values ('BATCH-GIFT-1', $1, $2, 'LOCAL', 5, 5, 12.000)`,
      [giftProdId, giftVarId],
    );
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it("Point 1 (Connecteurs auth_error): 2 auth_error failures trigger degraded_mode", async () => {
    await act(adminId);
    const r1 = await one<{ r: { degraded_mode: boolean; last_error: string } }>(
      `select public.record_connector_health('online_payment', false, 'auth_error') as r`,
    );
    expect(r1.r.degraded_mode).toBe(false);
    expect(r1.r.last_error).toBe("auth_error");

    const r2 = await one<{ r: { degraded_mode: boolean; last_error: string } }>(
      `select public.record_connector_health('online_payment', false, 'auth_error') as r`,
    );
    expect(r2.r.degraded_mode).toBe(true);
    expect(r2.r.last_error).toBe("auth_error");

    // Reset back to healthy
    await db.query(`select public.record_connector_health('online_payment', true, null)`);
  });

  it("Point 2 (Cadeau offert): uses _move_stock journal, records unit_cost & seller_group_id, restores on cancel & allocates batch on confirm", async () => {
    await act(adminId);
    await db.query(
      `insert into gift_rules(name_fr, name_ar, min_order_tnd, gift_variant_id, max_redemptions, is_active)
       values ('Trousse dès 90 DT', 'هدية', 90.000, $1, 10, true)`,
      [giftVarId],
    );

    // Order 1 -> triggers free gift via _move_stock
    await act(customerId);
    const ord1 = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         'Client Cadeau 1', '+21628400001', 'Tunis', '10 Rue Cadeau', null, null,
         jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 1))
       ) as r`,
      [varId],
    );

    // 1) Stock movement recorded in inventory_movements for the gift
    const giftMove = await one<{ n: number }>(
      `select count(*)::int n from inventory_movements
        where order_id = $1 and variant_id = $2 and movement_type = 'reservation' and quantity = 1`,
      [ord1.r.order_id, giftVarId],
    );
    expect(giftMove.n).toBe(1);

    // 2) Gift order_item has unit_cost = 12 and non-null seller_group_id; margin accounts for gift cost
    const giftItem = await one<{ unit_cost: number; seller_group_id: string | null }>(
      `select unit_cost, seller_group_id from order_items where order_id = $1 and is_gift = true`,
      [ord1.r.order_id],
    );
    expect(Number(giftItem.unit_cost)).toBe(12);
    expect(giftItem.seller_group_id).toBeTruthy();

    const marginRow = await one<{ margin: number }>(
      `select sum(line_total - discount_amount - unit_cost * quantity)::numeric(12,3) as margin
         from order_items where order_id = $1`,
      [ord1.r.order_id],
    );
    expect(Number(marginRow.margin)).toBe(38); // 100 - (50 + 12)

    // 3) Cancelling order 1 restores gift stock to available (5)
    await act(adminId);
    await db.query(`select public.update_order_status($1, 'cancelled', 'Annulation test')`, [
      ord1.r.order_id,
    ]);
    const invAfterCancel = await one<{ available: number; reserved: number }>(
      `select available, reserved from inventory where variant_id = $1`,
      [giftVarId],
    );
    expect(invAfterCancel.available).toBe(5);
    expect(invAfterCancel.reserved).toBe(0);

    // 4) Order 2 + confirmation allocates a FIFO batch for the gift once
    await act(customerId);
    const ord2 = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         'Client Cadeau 2', '+21628400002', 'Tunis', '10 Rue Cadeau', null, null,
         jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', 1))
       ) as r`,
      [varId],
    );
    await act(adminId);
    await db.query(`select public.update_order_status($1, 'confirmed', 'Confirmation test')`, [
      ord2.r.order_id,
    ]);
    const giftAlloc = await one<{ n: number }>(
      `select count(*)::int n
         from order_batch_allocations oba
         join order_items oi on oi.id = oba.order_item_id
        where oba.order_id = $1 and oi.is_gift = true and oba.released_at is null`,
      [ord2.r.order_id],
    );
    expect(giftAlloc.n).toBe(1);
    const batchRem = await one<{ quantity_remaining: number }>(
      `select quantity_remaining from stock_batches where batch_code = 'BATCH-GIFT-1'`,
    );
    expect(batchRem.quantity_remaining).toBe(4);
  });

  it("Point 3 (Export newsletter DB): enforces marketing.manage RBAC, excludes unsubscribed, logs sensitive_access_logs", async () => {
    await db.query(
      `insert into newsletter_subscribers(email, locale, is_subscribed) values
        ('active@fin4.tn', 'fr', true),
        ('unsub@fin4.tn', 'ar', false)`,
    );

    // Role without marketing.manage is rejected
    await act(productStaffId);
    await expect(db.query(`select public.export_newsletter_csv()`)).rejects.toThrow(
      /forbidden_newsletter_export/,
    );

    // Marketing manager succeeds, gets only active subscribers, and logs sensitive access
    await act(marketingStaffId);
    const res = await one<{ r: Array<{ Email: string; Locale: string }> }>(
      `select public.export_newsletter_csv() as r`,
    );
    const emails = res.r.map((x) => x.Email);
    expect(emails).toContain("active@fin4.tn");
    expect(emails).not.toContain("unsub@fin4.tn");

    const logCount = await one<{ n: number }>(
      `select count(*)::int n from sensitive_access_logs
        where actor_id = $1 and resource_type = 'newsletter_export' and action = 'export'`,
      [marketingStaffId],
    );
    expect(logCount.n).toBe(1);
  });
});
