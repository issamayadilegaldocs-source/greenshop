// @vitest-environment node
/** Migration 0183: GreenShop V5 §6.2 & §6.4 — PIM Attribute Types & Required Publish Guard. */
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

describe("V5 PIM attributes & publish guard (migration 0183)", () => {
  it("supports range/dimension/structured attributes and blocks publish when required attribute is missing", async () => {
    const cat = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar) values ('v5-elec', 'Électronique', 'إلكترونيات') returning id`,
    );

    const dimAttr = await one<{ id: string }>(
      `insert into category_attributes(category_id, name_fr, name_ar, code, type, unit, is_required, is_comparable)
       values ($1, 'Dimensions', 'الأبعاد', 'dimensions', 'dimension', 'cm', true, true) returning id`,
      [cat.id],
    );

    const rangeAttr = await one<{ id: string }>(
      `insert into category_attributes(category_id, name_fr, name_ar, code, type, unit, is_required, is_comparable)
       values ($1, 'Température', 'الحرارة', 'temp_range', 'range', 'C', false, true) returning id`,
      [cat.id],
    );

    const prod = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, price, status, category_id)
       values ('v5-phone', 'V5-PH-1', 'Smartphone V5', 'هاتف', 899, 'draft', $1) returning id`,
      [cat.id],
    );

    // Publishing without required 'dimensions' attribute must fail
    await expect(
      db.query(`update products set status = 'published' where id = $1`, [prod.id]),
    ).rejects.toThrow(/missing_required_category_attributes:dimensions/);

    // Fill structured dimension + range values
    await db.query(
      `insert into product_attribute_values(product_id, attribute_id, value_json)
       values ($1, $2, '{"length":15.2,"width":7.4,"height":0.8,"unit":"cm"}'::jsonb),
              ($1, $3, '{"min":0,"max":45,"unit":"C"}'::jsonb)`,
      [prod.id, dimAttr.id, rangeAttr.id],
    );

    // Now publishing succeeds
    await db.query(`update products set status = 'published' where id = $1`, [prod.id]);
    const st = await one<{ status: string }>(`select status::text from products where id = $1`, [
      prod.id,
    ]);
    expect(st.status).toBe("published");
  });
});
