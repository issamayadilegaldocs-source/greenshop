// @vitest-environment node
/** Migration 0092 against the real SQL migrations replayed in PGlite. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();
const client = "00000000-0000-0000-0000-0000000000c1";
const admin = "00000000-0000-0000-0000-0000000000a1";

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
  await db.query(
    `insert into auth.users(id, email) values ($1, 'client@e2e.test'), ($2, 'admin@e2e.test')`,
    [client, admin],
  );
  await db.query(
    `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
    [admin],
  );
  await db.exec(`update store_settings set enforce_staff_mfa = false`);
}, 120_000);

afterAll(() => db.close());

const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;

async function product(slug: string) {
  const p = await one<{ id: string }>(
    `insert into products(name_fr, name_ar, slug, sku, price, status, category_id) values ($1, $1, $1, $1, 100, 'published', (select id from categories limit 1)) returning id`,
    [slug],
  );
  await db.query(`delete from product_variants where product_id = $1`, [p.id]);
  const v = await one<{ id: string }>(
    `insert into product_variants(product_id, sku, price) values ($1, $2, 100) returning id`,
    [p.id, `${slug}-v`],
  );
  await db.query(
    `insert into inventory(variant_id, damaged) values ($1, 3) on conflict (variant_id) do update set damaged = 3`,
    [v.id],
  );
  return { id: p.id, variant: v.id };
}

describe("0092: supplier returns", () => {
  it("moves damaged units out once and tracks the expected credit", async () => {
    const p = await product("ret-sup");
    const s = await one<{ id: string }>(`insert into suppliers(name) values ('Four') returning id`);
    const call = (who: string, qty: number) =>
      as("authenticated", who, () =>
        db.query(`select return_to_supplier($1, $2, $3, 40, 'défaut tissu')`, [
          p.variant,
          qty,
          s.id,
        ]),
      );
    await expect(call(client, 1)).rejects.toThrow(/forbidden/);
    await call(admin, 2);
    // The failing call must not leave a credit note behind.
    await expect(call(admin, 5)).rejects.toThrow();
    const stock = await one<{ damaged: number }>(
      `select damaged from inventory where variant_id = $1`,
      [p.variant],
    );
    expect(stock.damaged).toBe(1);
    const note = await one<{ id: string }>(`select id from supplier_credit_notes`);
    const open = () =>
      as("authenticated", admin, () => one<{ t: string }>(`select open_supplier_credits() t`));
    expect(Number((await open()).t)).toBe(40);
    const settle = () =>
      as("authenticated", admin, () =>
        db.query(`select set_supplier_credit_status($1, 'settled')`, [note.id]),
      );
    await settle();
    await expect(settle()).rejects.toThrow(/invalid_action/);
    expect(Number((await open()).t)).toBe(0);
    await expect(
      as("authenticated", admin, () => db.query(`update supplier_credit_notes set amount_tnd = 1`)),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("0092: scheduled prices", () => {
  const promo = async (id: string) =>
    Number(
      (await one<{ p: string | null }>(`select promo_price p from products where id = $1`, [id]))
        .p ?? 0,
    );
  const schedule = (id: string, price: number, from: string, to: string) =>
    as("authenticated", admin, () =>
      one<{ i: string }>(
        `select schedule_price($1, $2, now() + $3::interval, now() + $4::interval) i`,
        [id, price, from, to],
      ),
    );

  it("applies at once when started, refuses overlaps and restores on cancel", async () => {
    const p = await product("promo-a");
    await db.query(`update products set promo_price = 90 where id = $1`, [p.id]);
    const { i } = await schedule(p.id, 70, "-1 minute", "1 day");
    expect(await promo(p.id)).toBe(70);
    await expect(schedule(p.id, 60, "1 hour", "2 days")).rejects.toThrow(/schedule_overlap/);
    await expect(schedule(p.id, 100, "3 days", "4 days")).rejects.toThrow(/invalid_promo_price/);
    await as("authenticated", admin, () => db.query(`select cancel_scheduled_price($1)`, [i]));
    expect(await promo(p.id)).toBe(90);
  });

  it("restores at the end but keeps a price changed by hand", async () => {
    const p = await product("promo-b");
    await schedule(p.id, 70, "-1 minute", "1 day");
    await db.query(`update products set promo_price = 55 where id = $1`, [p.id]);
    await db.query(
      `update scheduled_prices set starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where product_id = $1`,
      [p.id],
    );
    await db.query(`select apply_scheduled_prices()`);
    expect(await promo(p.id)).toBe(55);
    const v = await one<{ p: string | null }>(
      `select promo_price p from product_variants where id = $1`,
      [p.variant],
    );
    expect(v.p).toBeNull();
  });

  it("is not callable by shoppers", async () => {
    await expect(
      as("authenticated", client, () => db.query(`select apply_scheduled_prices()`)),
    ).rejects.toThrow(/permission denied/);
    await expect(as("anon", "", () => db.query(`select * from error_events`))).rejects.toThrow(
      /permission denied/,
    );
  });
});
