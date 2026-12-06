// @vitest-environment node
/** F-51 database tests: warehouse_stock auto-sync on batch reception & transfer, and 4-status availability. */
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

describe("F-51: Disponibilité par point de vente", () => {
  it("updates warehouse_stock automatically on batch reception and transfer, returning in_stock, low_stock, order_48h, out_of_stock", async () => {
    const c = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('f51-cat', 'Audio', 'صوتيات', true) returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('f51-casque', 'CASQUE-51', 'Casque F51', 'سماعة', $1, 150.000, 'published') returning id`,
      [c.id],
    );
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'CASQUE-51', 150.000, true) returning id`,
      [p.id],
    );
    const whA = await one<{ id: string }>(`select id from warehouses where code = 'WH-TUNIS'`);
    const whB = await one<{ id: string }>(`select id from warehouses where code = 'SH-SOUSSE'`);
    await db.query(`update warehouses set is_public_store = true where id in ($1, $2)`, [
      whA.id,
      whB.id,
    ]);

    // Before any stock -> both stores are out_of_stock
    const avail0 = await one<{ r: { warehouse_id: string; status: string; quantity: number }[] }>(
      `select public.get_product_store_availability($1) as r`,
      [p.id],
    );
    expect(avail0.r.find((x) => x.warehouse_id === whA.id)?.status).toBe("out_of_stock");
    expect(avail0.r.find((x) => x.warehouse_id === whB.id)?.status).toBe("out_of_stock");

    // Receive 10 units into warehouse A via stock_batches
    await db.query(
      `insert into stock_batches(batch_code, variant_id, product_id, warehouse_id, quantity_initial, quantity_remaining, unit_landed_cost_tnd, origin_type)
       values ('BATCH-F51-A', $1, $2, $3, 10, 10, 80.000, 'LOCAL')`,
      [v.id, p.id, whA.id],
    );
    await db.query(`update inventory set available = 10 where variant_id = $1`, [v.id]);

    // Transfer 5 units from A to B (above low_stock_threshold=3)
    await db.query(
      `insert into warehouse_transfers(from_warehouse_id, to_warehouse_id, variant_id, sku, product_name, quantity, status)
       values ($1, $2, $3, 'CASQUE-51', 'Casque F51', 5, 'completed')`,
      [whA.id, whB.id, v.id],
    );

    const avail1 = await one<{ r: { warehouse_id: string; status: string; quantity: number }[] }>(
      `select public.get_product_store_availability($1) as r`,
      [p.id],
    );
    expect(avail1.r.find((x) => x.warehouse_id === whA.id)).toMatchObject({
      quantity: 5,
      status: "in_stock",
    });
    expect(avail1.r.find((x) => x.warehouse_id === whB.id)).toMatchObject({
      quantity: 5,
      status: "in_stock",
    });

    // Transfer 3 units back from B to A -> B has 2 (<= 3 => low_stock)
    await db.query(
      `insert into warehouse_transfers(from_warehouse_id, to_warehouse_id, variant_id, sku, product_name, quantity, status)
       values ($1, $2, $3, 'CASQUE-51', 'Casque F51', 3, 'completed')`,
      [whB.id, whA.id, v.id],
    );
    const avail2 = await one<{ r: { warehouse_id: string; status: string; quantity: number }[] }>(
      `select public.get_product_store_availability($1) as r`,
      [p.id],
    );
    expect(avail2.r.find((x) => x.warehouse_id === whB.id)).toMatchObject({
      quantity: 2,
      status: "low_stock",
    });

    // Transfer remaining 2 from B to A -> B has 0 while A has 10 => B is order_48h
    await db.query(
      `insert into warehouse_transfers(from_warehouse_id, to_warehouse_id, variant_id, sku, product_name, quantity, status)
       values ($1, $2, $3, 'CASQUE-51', 'Casque F51', 2, 'completed')`,
      [whB.id, whA.id, v.id],
    );
    const avail3 = await one<{ r: { warehouse_id: string; status: string; quantity: number }[] }>(
      `select public.get_product_store_availability($1) as r`,
      [p.id],
    );
    expect(avail3.r.find((x) => x.warehouse_id === whB.id)).toMatchObject({
      quantity: 0,
      status: "order_48h",
    });
  });
});
