// @vitest-environment node
/** Migration 0096 against the real SQL migrations replayed in PGlite. */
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

const stock = (v: string) =>
  one<{ available: number; reserved: number; incoming: number }>(
    `select available, reserved, incoming from inventory where variant_id = $1`,
    [v],
  );

describe("0096: pre-orders", () => {
  it("caps requests at incoming stock, reserves nothing and converts once", async () => {
    const v = await variant("pre-a", await category("pre-cat"));
    await db.query(`update inventory set available = 0, incoming = 3 where variant_id = $1`, [v]);
    const request = (phone: string, qty: number) =>
      as("anon", "", () =>
        db.query(`select create_preorder($1, $2, 'Cliente Test', $3, 'Tunis', '1 rue du test')`, [
          v,
          qty,
          phone,
        ]),
      );
    // Off by default.
    await expect(request("20100100", 1)).rejects.toThrow(/preorder_unavailable/);
    await expect(
      as("authenticated", client, () =>
        db.query(`select set_variant_preorder($1, true, '3 semaines')`, [v]),
      ),
    ).rejects.toThrow(/forbidden/);
    await as("authenticated", admin, () =>
      db.query(`select set_variant_preorder($1, true, '3 semaines')`, [v]),
    );
    await request("20100100", 2);
    await expect(request("20100100", 1)).rejects.toThrow(/preorder_exists/);
    await expect(request("20200200", 2)).rejects.toThrow(/preorder_full/);
    await request("20200200", 1);
    expect(await stock(v)).toMatchObject({ available: 0, reserved: 0, incoming: 3 });
    await expect(as("anon", "", () => db.query(`select * from preorders`))).rejects.toThrow(
      /permission denied/,
    );

    const ids = (await db.query<{ id: string }>(`select id from preorders order by quantity desc`))
      .rows;
    const convert = () =>
      as("authenticated", admin, () => db.query(`select convert_preorder($1)`, [ids[0]!.id]));
    // Nothing in stock yet.
    await expect(convert()).rejects.toThrow(/insufficient_stock/);
    await db.query(`update inventory set available = 3, incoming = 0 where variant_id = $1`, [v]);
    await convert();
    expect(await stock(v)).toMatchObject({ available: 1, reserved: 2 });
    await expect(convert()).rejects.toThrow(/invalid_action/);
    const owner = await one<{ u: string | null }>(
      `select o.user_id u from preorders p join orders o on o.id = p.order_id`,
    );
    expect(owner.u).toBeNull();
    await as("authenticated", admin, () => db.query(`select cancel_preorder($1)`, [ids[1]!.id]));
    expect(await stock(v)).toMatchObject({ available: 1, reserved: 2 });
  });
});
