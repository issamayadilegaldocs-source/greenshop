// @vitest-environment node
/** Migration 0181: GreenShop V5 §11 & §12 — Picking, Packing, Handover & Barcode Scanning. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();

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
  await db.exec(`update store_settings set require_phone_otp = false`);
}, 120_000);

afterAll(() => db.close());

const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const user = async () =>
  (await one<{ id: string }>(`insert into auth.users default values returning id`)).id;
const act = (id: string) => db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);

describe("V5 Picking, Packing & Barcode Scanning (migration 0181)", () => {
  it("enforces exact SKU/barcode scanning, blocks incomplete packing, and completes handover", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);

    // Seed category + product + variant + order + order_item
    const cat = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar) values ('v5-pick-cat', 'Sacs', 'حقائب') returning id`,
    );
    const prod = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, price, status, category_id)
       values ('v5-pick-prod', 'GS-SAC', 'Sac Cuir', 'حقيبة', 120, 'published', $1) returning id`,
      [cat.id],
    );
    const variant = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_default)
       values ($1, 'GS-SAC-NOIR', 120, true) returning id`,
      [prod.id],
    );

    // Register internal barcode for variant
    const bc = (
      await one<{ r: { code: string; origin: string } }>(
        `select register_variant_barcode($1, null, 'internal', true) as r`,
        [variant.id],
      )
    ).r;
    expect(bc.code).toBe("GS-GS-SAC-NOIR");
    expect(bc.origin).toBe("internal");

    const order = await one<{ id: string }>(
      `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state)
       values ('V5-PK-001', 'Nour', '22110099', 'Sousse', 'Av Bourguiba', 'confirmed', 'unpaid', 'cod', 240, 0, 7, 247, 'reserved')
       returning id`,
    );
    await db.query(
      `insert into order_items(order_id, product_id, variant_id, product_name, variant_label, sku, quantity, unit_price, unit_cost, line_total)
       values ($1, $2, $3, 'Sac Cuir', 'Noir', 'GS-SAC-NOIR', 2, 120, 60, 240)`,
      [order.id, prod.id, variant.id],
    );

    // 1. Start fulfillment task -> moves order_state to PROCESSING
    const started = (
      await one<{ r: { task_id: string; status: string } }>(
        `select start_fulfillment_task($1) as r`,
        [order.id],
      )
    ).r;
    expect(started.status).toBe("picking");

    // 2. Wrong SKU scan -> rejected & logged
    const wrong = (
      await one<{ r: { ok: boolean; outcome: string } }>(
        `select scan_picking_item($1, 'WRONG-SKU-999', 1) as r`,
        [started.task_id],
      )
    ).r;
    expect(wrong.ok).toBe(false);
    expect(wrong.outcome).toBe("wrong_sku");

    // 3. Scan 1 unit via internal barcode -> accepted (1/2)
    const scan1 = (
      await one<{ r: { ok: boolean; picked_qty: number; all_picked: boolean } }>(
        `select scan_picking_item($1, $2, 1) as r`,
        [started.task_id, bc.code],
      )
    ).r;
    expect(scan1.ok).toBe(true);
    expect(scan1.picked_qty).toBe(1);
    expect(scan1.all_picked).toBe(false);

    // 4. Packing blocked while incomplete!
    await expect(
      db.query(
        `select complete_packing_and_handover($1, null, 1.2, '30x20x10', 'box', null, false, false)`,
        [started.task_id],
      ),
    ).rejects.toThrow(/picking_incomplete_packing_blocked/);

    // 5. Over-quantity scan (+2 when only 1 left) -> rejected & logged
    const over = (
      await one<{ r: { ok: boolean; outcome: string } }>(
        `select scan_picking_item($1, 'GS-SAC-NOIR', 2) as r`,
        [started.task_id],
      )
    ).r;
    expect(over.ok).toBe(false);
    expect(over.outcome).toBe("over_quantity");

    // 6. Scan 2nd unit by SKU -> completes picking & moves order_state to READY_TO_PACK
    const scan2 = (
      await one<{ r: { ok: boolean; picked_qty: number; all_picked: boolean } }>(
        `select scan_picking_item($1, 'GS-SAC-NOIR', 1) as r`,
        [started.task_id],
      )
    ).r;
    expect(scan2.ok).toBe(true);
    expect(scan2.all_picked).toBe(true);

    // 7. Complete packing & handover -> moves order_state to PACKED, shipment_state to HANDED_OVER, collection_state to COD_DUE
    const packed = (
      await one<{ r: { ok: boolean; status: string } }>(
        `select complete_packing_and_handover($1, '{"items_verified":true,"protective_wrap":true}'::jsonb, 1.4, '30x20x15', 'carton', 'MANIFEST-01', true, false) as r`,
        [started.task_id],
      )
    ).r;
    expect(packed.ok).toBe(true);
    expect(packed.status).toBe("handed_over");

    const orderAfter = await one<{
      order_state: string;
      shipment_state: string;
      collection_state: string;
    }>(`select order_state, shipment_state, collection_state from orders where id = $1`, [
      order.id,
    ]);
    expect(orderAfter).toEqual({
      order_state: "PACKED",
      shipment_state: "HANDED_OVER",
      collection_state: "COD_DUE",
    });

    // Scan log recorded wrong_sku, over_quantity, and 2 accepted scans
    const logs = await one<{ n: number }>(
      `select count(*)::int n from warehouse_scan_logs where task_id = $1`,
      [started.task_id],
    );
    expect(logs.n).toBe(4);
  });
});
