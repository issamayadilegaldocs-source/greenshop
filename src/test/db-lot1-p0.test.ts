// @vitest-environment node
/** Lot 1 (P0) database tests: F-02 (guest locale), F-23 (timbre fiscal), F-28 (import/local consolidation), F-30 (FIFO). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const res = await db.query<T>(sql, params);
  if (!res.rows[0]) throw new Error(`Expected 1 row for: ${sql}`);
  return res.rows[0];
}

const ADMIN_ID = "00000000-0000-4000-8000-000000000149";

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
  await db.exec(`
    update store_settings set require_phone_otp = false, stock_valuation_method = 'FIFO', delivery_fee = 7.000;
    update tax_settings set stamp_duty_tnd = 1.000;
    insert into auth.users(id, email) values ('${ADMIN_ID}', 'admin-lot1@test.tn');
    insert into profiles(id, full_name) values ('${ADMIN_ID}', 'Admin Lot1') on conflict do nothing;
    insert into user_roles(user_id, role) values ('${ADMIN_ID}', 'admin') on conflict do nothing;
  `);
}, 120_000);

afterAll(() => db.close());

describe("Lot 1 (P0) — F-02, F-23, F-28, F-30", () => {
  let variantId: string;
  let productId: string;

  beforeAll(async () => {
    const c = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('lot1-cat', 'Cat Lot1', 'قسم 1', true) returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('lot1-fifo-sku', 'FIFO-SKU-01', 'Produit FIFO', 'منتج فيفو', $1, 100.000, 'published') returning id`,
      [c.id],
    );
    productId = p.id;
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'FIFO-SKU-01', 100.000, true) returning id`,
      [productId],
    );
    variantId = v.id;
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 8, 0)
       on conflict (variant_id) do update set available = 8, reserved = 0`,
      [variantId],
    );
  });

  it("F-02 & F-23: guest Arabic checkout persists locale='ar' and includes 1.000 DT timbre fiscal in total", async () => {
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await db.query(`select set_config('request.jwt.claim.role', 'anon', false)`);

    const stamp = await one<{ s: string }>(`select public.get_public_stamp_duty() as s`);
    expect(Number(stamp.s)).toBe(1);

    const res = await one<{
      r: {
        order_id: string;
        total: number;
        stamp_duty: number;
        locale: string;
        delivery_fee: number;
      };
    }>(
      `select public.create_order(
         _customer_name => 'أميرة التونسية',
         _phone => '+21622111222',
         _city => 'Tunis',
         _address => 'شارع الحبيب بورقيبة 10',
         _instructions => null,
         _email => 'amira@test.tn',
         _items => $1::jsonb,
         _locale => 'ar'
       ) as r`,
      [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
    );

    expect(res.r.locale).toBe("ar");
    expect(Number(res.r.stamp_duty)).toBe(1);
    // 100.000 goods + delivery_fee + 1.000 stamp duty
    expect(Number(res.r.total)).toBe(100 + Number(res.r.delivery_fee) + 1);

    const row = await one<{ locale: string; stamp_duty: string; total: string }>(
      `select locale, stamp_duty, total from orders where id = $1`,
      [res.r.order_id],
    );
    expect(row.locale).toBe("ar");
    expect(Number(row.stamp_duty)).toBe(1);
    expect(Number(row.total)).toBe(Number(res.r.total));

    // Cancel so stock returns to 8 for FIFO test
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ADMIN_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
    await db.query(
      `select public.update_order_status($1::uuid, 'cancelled'::order_status, 'cleanup')`,
      [res.r.order_id],
    );
  });

  it("F-30: FIFO consumes oldest batch first on a two-batch SKU and values remaining stock accurately", async () => {
    // Two batches for the same SKU: Lot 1 (IMPORT, 3 units @ 40 DT, older) and Lot 2 (LOCAL, 5 units @ 60 DT, newer)
    const lot1 = await one<{ id: string }>(
      `insert into stock_batches(batch_code, variant_id, product_id, quantity_initial, quantity_remaining, unit_landed_cost_tnd, origin_type, received_at)
       values ('FIFO-LOT-1', $1, $2, 3, 3, 40.000, 'IMPORT', now() - interval '10 days') returning id`,
      [variantId, productId],
    );
    const lot2 = await one<{ id: string }>(
      `insert into stock_batches(batch_code, variant_id, product_id, quantity_initial, quantity_remaining, unit_landed_cost_tnd, origin_type, received_at)
       values ('FIFO-LOT-2', $1, $2, 5, 5, 60.000, 'LOCAL', now() - interval '2 days') returning id`,
      [variantId, productId],
    );

    // Order 1: qty 2 -> must come 100% from Lot 1 @ 40.000 DT
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    const o1 = await one<{ r: { order_id: string } }>(
      `select public.create_order('Client FIFO 1', '+21622333444', 'Tunis', 'Rue FIFO 1', null, null, $1::jsonb) as r`,
      [JSON.stringify([{ variant_id: variantId, quantity: 2 }])],
    );
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ADMIN_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
    await db.query(
      `select public.update_order_status($1::uuid, 'confirmed'::order_status, 'fifo1')`,
      [o1.r.order_id],
    );

    const item1 = await one<{ unit_cost: string }>(
      `select unit_cost from order_items where order_id = $1`,
      [o1.r.order_id],
    );
    expect(Number(item1.unit_cost)).toBe(40);

    // Order 2: qty 3 -> must take remaining 1 from Lot 1 @ 40 DT + 2 from Lot 2 @ 60 DT => avg 53.333 DT
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    const o2 = await one<{ r: { order_id: string } }>(
      `select public.create_order('Client FIFO 2', '+21622555666', 'Tunis', 'Rue FIFO 2', null, null, $1::jsonb) as r`,
      [JSON.stringify([{ variant_id: variantId, quantity: 3 }])],
    );
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ADMIN_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
    await db.query(
      `select public.update_order_status($1::uuid, 'confirmed'::order_status, 'fifo2')`,
      [o2.r.order_id],
    );

    const item2 = await one<{ unit_cost: string }>(
      `select unit_cost from order_items where order_id = $1`,
      [o2.r.order_id],
    );
    expect(Number(item2.unit_cost)).toBe(53.333);

    const rem1 = await one<{ quantity_remaining: number }>(
      `select quantity_remaining from stock_batches where id = $1`,
      [lot1.id],
    );
    const rem2 = await one<{ quantity_remaining: number }>(
      `select quantity_remaining from stock_batches where id = $1`,
      [lot2.id],
    );
    expect(rem1.quantity_remaining).toBe(0);
    expect(rem2.quantity_remaining).toBe(3);
  });

  it("F-28: consolidated executive summary equals import + local + unassigned to the exact millime without double counting", async () => {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ADMIN_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);

    const supImp = await one<{ id: string }>(
      `insert into suppliers(name, origin_type) values ('Fournisseur Import CN', 'IMPORT') returning id`,
    );
    const supLoc = await one<{ id: string }>(
      `insert into suppliers(name, origin_type) values ('Fournisseur Local TN', 'LOCAL') returning id`,
    );

    await db.query(
      `insert into purchase_orders(po_number, supplier_id, status, currency, exchange_rate, subtotal_foreign, total_foreign, total_tnd, origin_type)
       values ('PO-IMP-F28', $1, 'CONFIRMED', 'USD', 3.100, 100, 100, 310.000, 'IMPORT'),
              ('PO-LOC-F28', $2, 'CONFIRMED', 'TND', 1.000, 200, 200, 200.000, 'LOCAL')`,
      [supImp.id, supLoc.id],
    );
    // Intentional overpayment on IMPORT (350 > 310) + partial payment on LOCAL (80 < 200)
    await db.query(
      `insert into supplier_payments(supplier_id, currency, exchange_rate, amount_foreign, amount_tnd, payment_method)
       values ($1, 'TND', 1.000, 350.000, 350.000, 'wire'), ($2, 'TND', 1.000, 80.000, 80.000, 'bank_transfer')`,
      [supImp.id, supLoc.id],
    );

    const { s } = await one<{
      s: {
        valuation_method: string;
        import: Record<string, number>;
        local: Record<string, number>;
        unassigned: Record<string, number>;
        consolidated: Record<string, number>;
      };
    }>(
      `select public.get_origin_financial_summary(now() - interval '30 days', now() + interval '1 day') as s`,
    );

    expect(s.valuation_method).toBe("FIFO");
    for (const k of [
      "purchases_tnd",
      "paid_tnd",
      "payable_tnd",
      "stock_value_tnd",
      "cogs_tnd",
      "revenue_tnd",
      "gross_margin_tnd",
    ]) {
      const sum = Number(s.import[k] ?? 0) + Number(s.local[k] ?? 0) + Number(s.unassigned[k] ?? 0);
      expect(Number(s.consolidated[k])).toBeCloseTo(sum, 3);
    }
    // Import payable = 0 (overpaid), Local payable = 120 -> Consolidated payable MUST be 120 (not 80)
    expect(Number(s.import["payable_tnd"])).toBe(0);
    expect(Number(s.local["payable_tnd"])).toBe(120);
    expect(Number(s.consolidated["payable_tnd"])).toBe(120);
  });
});
