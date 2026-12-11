// @vitest-environment node
/** Migration 0185: GreenShop V5 Audit Remediation — RBAC on BRE conflicts, atomic stock release on V5 cancel,
 *  picking scan idempotency, automatic quarantine on damaged picking item, COD line resolution, PIM value_json RPC. */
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
}, 120_000);

afterAll(() => db.close());

const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const createUser = async () =>
  (
    await one<{ id: string }>(
      `insert into auth.users(email) values ('u' || gen_random_uuid() || '@test.tn') returning id`,
    )
  ).id;

const setAuth = async (uid: string) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
};

describe("V5 Audit Remediation (Migration 0185)", () => {
  it("blocks non-staff from detect_automation_conflicts and allows admin", async () => {
    const customerId = await createUser();
    const adminId = await createUser();
    await db.query(`insert into user_roles(user_id, role) values ($1, 'admin')`, [adminId]);

    await setAuth(customerId);
    await expect(db.query(`select * from detect_automation_conflicts()`)).rejects.toThrow(
      /forbidden/,
    );

    await setAuth(adminId);
    const res = await db.query(`select * from detect_automation_conflicts()`);
    expect(Array.isArray(res.rows)).toBe(true);
  });

  it("releases reserved stock atomically when cancelling via transition_order_domain_state", async () => {
    const adminId = await createUser();
    await db.query(`insert into user_roles(user_id, role) values ($1, 'admin')`, [adminId]);
    await setAuth(adminId);

    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('Cat Cancel', 'cat-cancel-0185') returning id`,
    );
    const prod = await one<{ id: string }>(
      `insert into products(name_fr, slug, sku, category_id, price, status) values ('Test Cancel', 'test-cancel-0185', 'PROD-CANCEL-0185', $1, 50, 'published') returning id`,
      [cat.id],
    );
    const variant = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price) values ($1, 'SKU-CANCEL-0185', 50) returning id`,
      [prod.id],
    );
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 8, 2)
       on conflict (variant_id) do update set available = 8, reserved = 2`,
      [variant.id],
    );

    const order = await one<{ id: string }>(
      `insert into orders(reference, customer_name, phone, city, address, subtotal, delivery_fee, total, payment_method, status, stock_state)
       values ('WS-CANCEL-0185', 'Client Cancel', '+21622000185', 'Tunis', 'Rue 1', 100, 7, 107, 'cod', 'pending', 'reserved')
       returning id`,
    );
    await db.query(
      `insert into order_items(order_id, variant_id, product_name, sku, quantity, unit_price, line_total)
       values ($1, $2, 'Test Cancel', 'SKU-CANCEL-0185', 2, 50, 100)`,
      [order.id, variant.id],
    );

    await db.query(
      `select transition_order_domain_state($1, 'order', 'CANCELLED', 'Client annulé', 'admin', 'cancel-0185-key')`,
      [order.id],
    );

    const inv = await one<{ available: number; reserved: number }>(
      `select available, reserved from inventory where variant_id = $1`,
      [variant.id],
    );
    const ord = await one<{ status: string; order_state: string }>(
      `select status::text, order_state from orders where id = $1`,
      [order.id],
    );
    expect(inv.available).toBe(10);
    expect(inv.reserved).toBe(0);
    expect(ord.status).toBe("cancelled");
    expect(ord.order_state).toBe("CANCELLED");
  });

  it("enforces scan idempotency and quarantines damaged items during picking", async () => {
    const adminId = await createUser();
    await db.query(`insert into user_roles(user_id, role) values ($1, 'admin')`, [adminId]);
    await setAuth(adminId);

    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('Cat Pick', 'cat-pick-0185') returning id`,
    );
    const prod = await one<{ id: string }>(
      `insert into products(name_fr, slug, sku, category_id, price, status) values ('Pick Item', 'pick-item-0185', 'PROD-PICK-0185', $1, 40, 'published') returning id`,
      [cat.id],
    );
    const variant = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price) values ($1, 'SKU-PICK-0185', 40) returning id`,
      [prod.id],
    );
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 5, 2)
       on conflict (variant_id) do update set available = 5, reserved = 2`,
      [variant.id],
    );

    const order = await one<{ id: string }>(
      `insert into orders(reference, customer_name, phone, city, address, subtotal, delivery_fee, total, payment_method, status)
       values ('WS-PICK-0185', 'Client Pick', '+21622000186', 'Tunis', 'Rue 2', 80, 7, 87, 'cod', 'confirmed')
       returning id`,
    );
    await db.query(
      `insert into order_items(order_id, variant_id, product_name, sku, quantity, unit_price, line_total)
       values ($1, $2, 'Pick Item', 'SKU-PICK-0185', 2, 40, 80)`,
      [order.id, variant.id],
    );

    const started = (
      await one<{ r: { task_id: string } }>(`select start_fulfillment_task($1) as r`, [order.id])
    ).r;

    // Duplicate scan with same idempotency_key must only increment picked_qty ONCE
    const s1 = (
      await one<{ r: { ok: boolean; picked_qty: number; idempotent_replay: boolean } }>(
        `select scan_picking_item($1, 'SKU-PICK-0185', 1, 'scan-idem-1') as r`,
        [started.task_id],
      )
    ).r;
    const s2 = (
      await one<{ r: { ok: boolean; idempotent_replay: boolean } }>(
        `select scan_picking_item($1, 'SKU-PICK-0185', 1, 'scan-idem-1') as r`,
        [started.task_id],
      )
    ).r;
    expect(s1.ok).toBe(true);
    expect(s1.picked_qty).toBe(1);
    expect(s2.idempotent_replay).toBe(true);

    const item = await one<{ id: string; picked_qty: number }>(
      `select id, picked_qty from fulfillment_task_items where task_id = $1`,
      [started.task_id],
    );
    expect(item.picked_qty).toBe(1);

    // Report damaged item -> opens stock_quarantines entry & decrements available stock
    const exc = (
      await one<{ r: { ok: boolean; quarantine_id: string } }>(
        `select report_picking_exception($1, $2, 'damaged', 1, 'Boîte écrasée') as r`,
        [started.task_id, item.id],
      )
    ).r;
    expect(exc.ok).toBe(true);
    expect(exc.quarantine_id).toBeTruthy();

    const qRow = await one<{ status: string; quantity: number }>(
      `select status, quantity from stock_quarantines where id = $1`,
      [exc.quarantine_id],
    );
    expect(qRow.status).toBe("open");
    expect(qRow.quantity).toBe(1);
  });

  it("manually matches unmatched COD statement lines and saves PIM value_json", async () => {
    const adminId = await createUser();
    await db.query(`insert into user_roles(user_id, role) values ($1, 'admin')`, [adminId]);
    await setAuth(adminId);

    const provider = await one<{ id: string }>(
      `insert into delivery_providers(name, code) values ('Carrier 0185', 'c0185') returning id`,
    );
    const order = await one<{ id: string }>(
      `insert into orders(reference, customer_name, phone, city, address, subtotal, delivery_fee, total, payment_method, status)
       values ('WS-COD-0185', 'Client COD', '+21622000187', 'Tunis', 'Rue 3', 100, 7, 107, 'cod', 'delivered')
       returning id`,
    );
    const ship = await one<{ id: string }>(
      `insert into delivery_shipments(provider_id, order_id, order_reference, tracking_number, customer_name, customer_phone, city, address, cod_amount_tnd, carrier_fee_tnd, status)
       values ($1, $2, 'WS-COD-0185', 'TRK-REAL-0185', 'Client COD', '+21622000187', 'Tunis', 'Rue 3', 107, 7, 'delivered') returning id`,
      [provider.id, order.id],
    );

    await db.query(
      `select import_cod_statement($1, 'REL-0185', 'rel.csv', 'hash-0185-a', current_date, $2::jsonb)`,
      [
        provider.id,
        JSON.stringify([
          {
            tracking_number: "TRK-TYPO-0185",
            statement_amount_tnd: 107,
            carrier_fee_tnd: 7,
            net_remitted_tnd: 100,
          },
        ]),
      ],
    );

    const line = await one<{ id: string; match_status: string }>(
      `select id, match_status from cod_statement_lines where tracking_number = 'TRK-TYPO-0185'`,
    );
    expect(line.match_status).toBe("unmatched");

    const resolved = (
      await one<{ r: { ok: boolean; match_status: string } }>(
        `select resolve_cod_statement_line($1, 'match', $2, 'Typo tracking corrigé') as r`,
        [line.id, ship.id],
      )
    ).r;
    expect(resolved.ok).toBe(true);
    expect(resolved.match_status).toBe("matched");

    // Test PIM value_json RPC
    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('Cat 0185', 'cat-0185') returning id`,
    );
    const attr = await one<{ id: string }>(
      `insert into category_attributes(category_id, name_fr, code, type, unit, is_required)
       values ($1, 'Dimensions', 'dims_0185', 'dimension', 'cm', true) returning id`,
      [cat.id],
    );
    const prod = await one<{ id: string }>(
      `insert into products(name_fr, slug, sku, category_id, price, status) values ('Prod 0185', 'prod-0185', 'PROD-0185', $1, 99, 'draft') returning id`,
      [cat.id],
    );

    await db.query(`select upsert_product_attribute_json_values($1, $2::jsonb)`, [
      prod.id,
      JSON.stringify([
        {
          attribute_id: attr.id,
          value_text: "30 × 20 × 10 cm",
          value_json: { length: 30, width: 20, height: 10, unit: "cm" },
        },
      ]),
    ]);

    // Now publishing must succeed!
    await db.query(`update products set status = 'published' where id = $1`, [prod.id]);
    const pStatus = await one<{ status: string }>(
      `select status::text from products where id = $1`,
      [prod.id],
    );
    expect(pStatus.status).toBe("published");
  });
});
