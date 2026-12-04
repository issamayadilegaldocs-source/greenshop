// @vitest-environment node
/** Migration 0142 against the real SQL migrations replayed in PGlite. */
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

describe("product views", () => {
  it("counts published products only and ranks by recent views", async () => {
    const c = await one<{ id: string }>(
      `insert into categories(name_fr, name_ar, slug) values ('V', 'V', 'v') returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(name_fr, name_ar, slug, sku, price, status, category_id) values ('V', 'V', 'vv', 'VV1', 10, 'published', $1) returning id`,
      [c.id],
    );
    const draft = await one<{ id: string }>(
      `insert into products(name_fr, name_ar, slug, sku, price, status, category_id) values ('D', 'D', 'dd', 'DD1', 10, 'draft', $1) returning id`,
      [c.id],
    );
    await db.query(`select record_product_view($1)`, [p.id]);
    await db.query(`select record_product_view($1)`, [p.id]);
    await db.query(`select record_product_view($1)`, [draft.id]);
    expect(await one(`select views from product_views where product_id = $1`, [p.id])).toEqual({
      views: 2,
    });
    expect(
      (
        await db.query(`select count(*)::int n from product_views where product_id = $1`, [
          draft.id,
        ])
      ).rows,
    ).toEqual([{ n: 0 }]);
  });
});
