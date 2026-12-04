// @vitest-environment node
/** Migration 0123 against the real SQL migrations replayed in PGlite. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();

beforeAll(async () => {
  // Same Supabase stubs as db-e2e.test.ts.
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

describe("price floor and last unit", () => {
  async function variant(price: number, stock: number) {
    const n = Math.random().toString(36).slice(2, 8);
    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('P', $1) returning id`,
      [n],
    );
    const p = await one<{ id: string }>(
      `insert into products(name_fr, name_ar, slug, sku, price, status, category_id)
       values ('P', 'P', $1, $1, $2, 'published', $3) returning id`,
      [n, price, cat.id],
    );
    await db.query(`delete from product_variants where product_id = $1`, [p.id]);
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price) values ($1, $2, $3) returning id`,
      [p.id, n + "-v", price],
    );
    await db.query(
      `insert into inventory(variant_id, available) values ($1, $2) on conflict (variant_id) do update set available = $2`,
      [v.id, stock],
    );
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 40) on conflict (variant_id) do update set cost = 40`,
      [v.id],
    );
    return v.id;
  }

  it("records a price change, wants a reason before approval and flags prices under the floor", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    await db.query(`update price_floor_settings set margin_pct = 25`);
    expect(
      (
        await one<{ ok: boolean }>(
          `select has_table_privilege('anon', 'price_floor_settings', 'select') ok`,
        )
      ).ok,
    ).toBe(false);
    const v = await variant(60, 5);
    await db.query(`update product_variants set price = 45 where id = $1`, [v]);
    const c = await one<{ id: string; old_price: string }>(
      `select id, old_price from price_changes where variant_id = $1`,
      [v],
    );
    expect(Number(c.old_price)).toBe(60);
    await expect(db.query(`select approve_price_change($1)`, [c.id])).rejects.toThrow(
      /invalid_transition/,
    );
    await db.query(`select document_price_change($1, 'liquidation')`, [c.id]);
    await db.query(`select approve_price_change($1)`, [c.id]);
    const low = await one<{ floor_price: string }>(
      `select floor_price from variants_below_floor() where variant_id = $1`,
      [v],
    );
    expect(Number(low.floor_price)).toBe(50);
    const run = await one<{ id: string }>(`insert into audit_runs default values returning id`);
    const f = await one<{ severity: string }>(
      `select severity from audit_findings where run_id = $1 and check_key = 'catalog_below_price_floor'`,
      [run.id],
    );
    expect(f.severity).toBe("moyen");
  });

  // PGlite has one connection: this proves the second claim is refused; the row lock in
  // _move_stock is what orders two simultaneous ones.
  it("never sells the last unit twice", async () => {
    const v = await variant(60, 1);
    const take = () =>
      db.query(
        `select _move_stock($1, 'available', 'reserved', 1, 'reservation', 'test', null, null, null)`,
        [v],
      );
    await take();
    await expect(take()).rejects.toThrow(/insufficient_stock/);
  });
});
