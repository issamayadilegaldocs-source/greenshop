// @vitest-environment node
/** Migration 0098 against the real SQL migrations replayed in PGlite. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();
const admin = "00000000-0000-0000-0000-0000000000a1";
const client = "00000000-0000-0000-0000-0000000000c1";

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
  await db.exec(`update store_settings set require_phone_otp = false, enforce_staff_mfa = false`);
  await db.query(
    `insert into auth.users(id, email) values ($1, 'a@e2e.test'), ($2, 'c@e2e.test')`,
    [admin, client],
  );
  await db.query(
    `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
    [admin],
  );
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

async function as<T>(role: "anon" | "authenticated", sub: string, fn: () => Promise<T>) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

describe("0098: conversion and acquisition", () => {
  it("counts a visitor once a day and only a first sale as a new customer", async () => {
    const visitor = "11111111-1111-1111-1111-111111111111";
    const visit = (v: string) =>
      as("anon", "", () => db.query(`select record_site_visit($1)`, [v]));
    const count = () => one<{ n: number }>(`select count(*)::int n from site_visits`);
    await visit(visitor);
    expect((await count()).n).toBe(0); // measurement is off by default
    await db.query(`update store_settings set measure_visits = true`);
    await visit(visitor);
    await visit(visitor);
    await visit("22222222-2222-2222-2222-222222222222");
    expect((await count()).n).toBe(2);
    await expect(as("anon", "", () => db.query(`select * from site_visits`))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      as("authenticated", client, () => db.query(`select conversion_stats()`)),
    ).rejects.toThrow(/forbidden/);

    const v = await variant("acq-a", await category("acq-cat"));
    await db.query(
      `insert into marketing_campaigns(name, spend_tnd, utm_campaign) values ('Été', 60, 'Ete')`,
    );
    const order = async (quantity: number) => {
      const r = await one<{ r: { order_id: string } }>(
        `select create_order(_customer_name => 'Cliente Test', _phone => '20555111', _city => 'Tunis',
           _address => '1 rue du test', _instructions => '', _email => null,
           _items => jsonb_build_array(jsonb_build_object('variant_id', $1::uuid, 'quantity', $2::int))) r`,
        [v, quantity],
      );
      await db.query(
        `insert into order_attribution(order_id, source, campaign) values ($1, 'fb', 'ete')`,
        [r.r.order_id],
      );
      return r.r.order_id;
    };
    const first = await order(1);
    await order(2);
    await db.query(`update site_visits set order_id = $1 where visitor = $2`, [first, visitor]);
    const stats = await as("authenticated", admin, () =>
      one<{ s: { visitors: number; buyers: number } }>(`select conversion_stats(30) s`),
    );
    expect(stats.s).toEqual({ visitors: 2, buyers: 1 });
    const cac = await as("authenticated", admin, () =>
      one<{ spend: string; orders: number; new_customers: number }>(
        `select * from campaign_acquisition()`,
      ),
    );
    expect([Number(cac.spend), Number(cac.orders), Number(cac.new_customers)]).toEqual([60, 2, 1]);
  });
});
