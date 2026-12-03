// @vitest-environment node
/** Migration 0100 against the real SQL migrations replayed in PGlite. */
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

describe("0100: volume and campaigns", () => {
  it("bills the volumetric weight and applies a campaign only inside its dates", async () => {
    const v = await variant("vol-a", await category("vol-cat"));
    await db.query(
      `update products set weight_grams = 200, dimensions_cm = '50 x 40 × 30,0 cm'
        where id = (select product_id from product_variants where id = $1)`,
      [v],
    );
    await db.exec(`delete from delivery_zones`);
    await db.exec(`update store_settings set delivery_fee = 7, free_delivery_threshold = 500,
      weight_included_grams = 1000, weight_fee_per_kg = 1`);
    const items = JSON.stringify([{ variant_id: v, quantity: 1 }]);
    const quote = async () =>
      (
        await one<{ q: { fee: number; campaign: string | null } }>(
          `select quote_delivery('Tunis', 50, null, $1::jsonb) q`,
          [items],
        )
      ).q;
    // 50 × 40 × 30 / 5000 = 12 kg, so 11 started kilograms above the included one.
    expect(await quote()).toMatchObject({ fee: 18, campaign: null });
    await db.exec(`insert into delivery_campaigns(name, starts_at, ends_at, fee)
      values ('Passée', now() - interval '3 days', now() - interval '1 day', 0)`);
    expect((await quote()).fee).toBe(18);
    await db.exec(`insert into delivery_campaigns(name, starts_at, ends_at, fee)
      values ('Offerte', now() - interval '1 hour', now() + interval '1 day', 0)`);
    expect(await quote()).toMatchObject({ fee: 0, campaign: "Offerte" });
    const order = await one<{ r: { delivery_fee: number } }>(
      `select create_order(_customer_name => 'Test Client', _phone => '20123999', _city => 'Tunis',
         _address => '1 rue du test', _instructions => '', _email => null, _items => $1::jsonb) r`,
      [items],
    );
    expect(Number(order.r.delivery_fee)).toBe(0);
    await db.exec("set role anon");
    await expect(db.query(`select * from delivery_campaigns`)).rejects.toThrow(/permission denied/);
    await db.query(`select quote_delivery('Tunis', 10, null)`);
    await db.exec("reset role");
  });
});
