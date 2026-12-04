// @vitest-environment node
/** Migration 0118 against the real SQL migrations replayed in PGlite. */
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

describe("quarantine", () => {
  it("takes units out of sale, then puts them back or books the loss", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('Q', 'q') returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(name_fr, name_ar, slug, sku, price, status, category_id)
       values ('Q', 'Q', 'q-t', 'q-t', 10, 'published', $1) returning id`,
      [cat.id],
    );
    await db.query(`delete from product_variants where product_id = $1`, [p.id]);
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price) values ($1, 'q-t-v', 10) returning id`,
      [p.id],
    );
    await db.query(
      `insert into inventory(variant_id, available) values ($1, 10) on conflict (variant_id) do update set available = 10`,
      [v.id],
    );
    const stock = () =>
      one<{ a: number; d: number }>(
        `select available a, damaged d from inventory where variant_id = $1`,
        [v.id],
      );
    const open = async (n: number) =>
      (await one<{ id: string }>(`select quarantine_stock('Q-T-V', $1, 'rayures') as id`, [n])).id;
    const first = await open(4);
    const second = await open(3);
    expect(await stock()).toEqual({ a: 3, d: 0 });
    await expect(db.query(`select quarantine_stock('q-t-v', 4, 'trop')`)).rejects.toThrow(
      /insufficient_stock/,
    );
    await db.query(`select decide_quarantine($1, true, 'conforme')`, [first]);
    await db.query(`select decide_quarantine($1, false, 'cassé')`, [second]);
    expect(await stock()).toEqual({ a: 7, d: 3 });
    await expect(db.query(`select decide_quarantine($1, true, 'encore')`, [first])).rejects.toThrow(
      /invalid_transition/,
    );
  });
});
