// @vitest-environment node
/** Migration 0095 against the real SQL migrations replayed in PGlite. */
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

async function variant(slug: string, categoryId: string) {
  const p = await one<{ id: string }>(
    `insert into products(name_fr, name_ar, slug, sku, price, status, category_id)
     values ($1, $1, $1, $1, 100, 'published', $2) returning id`,
    [slug, categoryId],
  );
  await db.query(`delete from product_variants where product_id = $1`, [p.id]);
  const v = await one<{ id: string }>(
    `insert into product_variants(product_id, sku, price) values ($1, $2, 100) returning id`,
    [p.id, `${slug}-v`],
  );
  await db.query(
    `insert into inventory(variant_id, available) values ($1, 20) on conflict (variant_id) do update set available = 20`,
    [v.id],
  );
  return v.id;
}

const category = (slug: string, parent: string | null = null) =>
  one<{ id: string }>(
    `insert into categories(name_fr, name_ar, slug, parent_id) values ($1, $1, $1, $2) returning id`,
    [slug, parent],
  ).then((r) => r.id);

describe("0095: weight surcharge", () => {
  it("charges the same fee in the preview and the order, and waives it with free delivery", async () => {
    const v = await variant("kg-a", await category("kg-cat"));
    await db.query(
      `update products set weight_grams = 1200 where id = (select product_id from product_variants where id = $1)`,
      [v],
    );
    await db.exec(`delete from delivery_zones`);
    await db.exec(`update store_settings set delivery_fee = 7, free_delivery_threshold = 500`);
    const items = JSON.stringify([{ variant_id: v, quantity: 2 }]);
    const quote = async (subtotal: number) =>
      (
        await one<{ q: { fee: number; weight_fee: number } }>(
          `select quote_delivery('Tunis', $1, null, $2::jsonb) q`,
          [subtotal, items],
        )
      ).q;
    // Off by default.
    expect(Number((await quote(200)).fee)).toBe(7);
    await db.exec(`update store_settings set weight_included_grams = 1000, weight_fee_per_kg = 2`);
    // 2.4 kg: 1.4 kg above the included weight, so two started kilograms.
    expect(await quote(200)).toMatchObject({ fee: 11, weight_fee: 4 });
    expect(await quote(600)).toMatchObject({ fee: 0, weight_fee: 0 });
    const order = (
      await one<{ r: { delivery_fee: number } }>(
        `select create_order(_customer_name => 'Test Client', _phone => '20123123', _city => 'Tunis',
           _address => '1 rue du test', _instructions => '', _email => null, _items => $1::jsonb) r`,
        [items],
      )
    ).r;
    expect(Number(order.delivery_fee)).toBe(11);
  });

  it("still resolves the three-argument call", async () => {
    const r = await one<{ q: { fee: number } }>(`select quote_delivery('Tunis', 10, null) q`);
    expect(Number(r.q.fee)).toBe(7);
  });
});
