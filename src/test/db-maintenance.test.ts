// @vitest-environment node
/** Migration 0129 against the real SQL migrations replayed in PGlite. */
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

describe("maintenance mode", () => {
  it("refuses new online orders but lets staff record them", async () => {
    const client = await user();
    const staff = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'staff') on conflict do nothing`,
      [staff],
    );
    const order = (ref: string) =>
      db.query(
        `insert into orders(reference, user_id, customer_name, phone, city, address, subtotal, total) values ($1, $2, 'C', '+21620000002', 'Tunis', 'rue', 1, 1)`,
        [ref, client],
      );
    await db.query(`update store_settings set maintenance_mode = true`);
    await act(client);
    await expect(order("MN-M-1")).rejects.toThrow(/maintenance_mode/);
    await act(staff);
    await order("MN-M-2");
    await db.query(`update store_settings set maintenance_mode = false`);
    await act(client);
    await order("MN-M-3");
  });

  it("refuses an anonymous checkout through create_order", async () => {
    const c = await one<{ id: string }>(
      `insert into categories(name_fr, name_ar, slug) values ('M', 'M', 'maint-cat') returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(name_fr, name_ar, slug, sku, price, status, category_id) values ('M', 'M', 'maint', 'MAINT', 100, 'published', $1) returning id`,
      [c.id],
    );
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price) values ($1, 'MAINT-V', 100) returning id`,
      [p.id],
    );
    await db.query(
      `insert into inventory(variant_id, available) values ($1, 5) on conflict (variant_id) do update set available = 5`,
      [v.id],
    );
    const checkout = () =>
      db.query(
        `select create_order(_customer_name => 'Cliente Test', _phone => '20555222', _city => 'Tunis', _address => '1 rue de test', _instructions => '', _email => '', _items => $1::jsonb)`,
        [JSON.stringify([{ variant_id: v.id, quantity: 1 }])],
      );
    await act("");
    await db.query(`update store_settings set maintenance_mode = true`);
    await expect(checkout()).rejects.toThrow(/maintenance_mode/);
    await db.query(`update store_settings set maintenance_mode = false`);
    await checkout();
  });
});
