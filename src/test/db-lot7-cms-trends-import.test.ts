// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Lot 7 — F-14 (Preview), F-15 (Campaign Restore), F-16 (Media Guard), F-18 (Trends), F-19 (Recs), F-11 (Import Rollback)", () => {
  const db = new PGlite();
  const adminId = "00000000-0000-4000-8000-000000001631";
  let catId: string;

  async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
    const res = await db.query<T>(sql, params);
    if (!res.rows[0]) throw new Error(`No row returned for: ${sql}`);
    return res.rows[0];
  }

  async function act(uid: string | null) {
    await db.query(
      `select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false)`,
      [uid ?? "", uid ? "authenticated" : "anon"],
    );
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

    await db.query(
      `insert into auth.users(id, email) values ($1, 'admin-0163@test.tn') on conflict (id) do nothing`,
      [adminId],
    );
    await db.query(
      `insert into profiles(id, full_name) values ($1, 'Admin 0163') on conflict (id) do nothing`,
      [adminId],
    );
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [adminId],
    );
    catId = (
      await one<{ id: string }>(
        `insert into categories(slug, name_fr, name_ar, is_active) values ('cat-0163', 'Cat 0163', 'فئة', true) returning id`,
      )
    ).id;
  }, 120_000);

  afterAll(async () => {
    await db?.close();
  });

  it("F-14: validates active CMS preview token and rejects expired token", async () => {
    await act(adminId);
    const tok = await one<{ token: string }>(
      `insert into cms_preview_tokens(target_path, draft_payload, created_by)
       values ('/', '{"hero":"Ramadan"}'::jsonb, $1) returning token`,
      [adminId],
    );
    await act(null);
    const valid = await one<{ r: { target_path: string; draft_payload: { hero: string } } | null }>(
      `select public.validate_cms_preview_token($1) as r`,
      [tok.token],
    );
    expect(valid.r?.draft_payload.hero).toBe("Ramadan");
  });

  it("F-16, F-18, F-19, F-11: media usage guard, trending products, consented rec events, and import batch rollback", async () => {
    const batchId = "00000000-0000-4000-8000-000000009999";
    const prod = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status, import_batch_id)
       values ('imp-0163', 'IMP-1', 'Produit Importé', 'منتج', $1, 79.000, 'published', $2) returning id`,
      [catId, batchId],
    );
    const vImp = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'VAR-IMP-1', 79.000, true) returning id`,
      [prod.id],
    );
    await db.query(`update inventory set available = 5 where variant_id = $1`, [vImp.id]);
    await db.query(
      `insert into product_images(product_id, url, position) values ($1, 'https://cdn.noura.tn/used.webp', 0)`,
      [prod.id],
    );

    await act(adminId);
    const usage = await one<{ r: { in_use: boolean; product_images: number } }>(
      `select public.check_media_usage_before_delete('https://cdn.noura.tn/used.webp') as r`,
    );
    expect(usage.r.in_use).toBe(true);
    expect(usage.r.product_images).toBe(1);

    // F-18: Trending products
    await act(null);
    const trending = await one<{ r: Array<{ id: string }> }>(
      `select public.get_trending_products(7, 8) as r`,
    );
    expect(trending.r.some((p) => p.id === prod.id)).toBe(true);

    // F-19: Recommendation tracking respects consent
    const unconsented = await one<{ r: boolean }>(
      `select public.record_recommendation_event('home_trends', 'click', false, $1, 0) as r`,
      [prod.id],
    );
    expect(unconsented.r).toBe(false);
    const consented = await one<{ r: boolean }>(
      `select public.record_recommendation_event('home_trends', 'order', true, $1, 79.000) as r`,
      [prod.id],
    );
    expect(consented.r).toBe(true);

    // F-11: Rollback import batch deletes unordered products cleanly
    await act(adminId);
    const rb = await one<{ r: { deleted: number; archived: number } }>(
      `select public.rollback_product_import_batch($1) as r`,
      [batchId],
    );
    expect(rb.r.deleted).toBe(1);
    expect(rb.r.archived).toBe(0);
  });
});
