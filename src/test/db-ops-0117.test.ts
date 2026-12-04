// @vitest-environment node
/** Migration 0117 against the real SQL migrations replayed in PGlite. */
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

describe("rotating count and return spike", () => {
  it("takes uncounted variants first", async () => {
    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('Rot', 'rot') returning id`,
    );
    for (const n of ["r1", "r2"]) {
      const p = await one<{ id: string }>(
        `insert into products(name_fr, name_ar, slug, sku, price, status, category_id)
         values ($1, $1, $1, $1, 10, 'published', $2) returning id`,
        [n, cat.id],
      );
      await db.query(`delete from product_variants where product_id = $1`, [p.id]);
      const v = await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price) values ($1, $2, 10) returning id`,
        [p.id, n + "-v"],
      );
      await db.query(
        `insert into inventory(variant_id, available) values ($1, 3) on conflict (variant_id) do nothing`,
        [v.id],
      );
    }
    const next = async () =>
      (await one<{ variant_id: string }>(`select variant_id from next_cycle_count_variants(1)`))
        .variant_id;
    const first = await next();
    const c = await one<{ id: string }>(
      `insert into inventory_counts(reference, count_type) values ('INV-T', 'cycle') returning id`,
    );
    await db.query(
      `insert into inventory_count_lines(count_id, variant_id, expected_qty) values ($1, $2, 0)`,
      [c.id, first],
    );
    expect(await next()).not.toBe(first);
  });

  it("flags a jump in refused parcels", async () => {
    const add = async (status: string, days: number, n: number) => {
      for (let i = 0; i < n; i += 1) {
        const o = await one<{ id: string }>(
          `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state)
           values ($1, 'X', '20111222', 'Tunis', 'rue', 'delivered', 'unpaid', 'cod', 10, 0, 0, 10, 'consumed') returning id`,
          [`S-${status}-${days}-${i}`],
        );
        await db.query(
          `insert into order_status_history(order_id, to_status, created_at) values ($1, $2::order_status, now() - make_interval(days => $3))`,
          [o.id, status, days],
        );
      }
    };
    const flag = async () => {
      const run = await one<{ id: string }>(
        `insert into audit_runs(scope) values ('full') returning id`,
      );
      return (
        await one<{ status: string }>(
          `select status from audit_findings where run_id = $1 and check_key = 'orders_return_spike'`,
          [run.id],
        )
      ).status;
    };
    await add("delivered", 20, 20);
    await add("refused", 20, 1);
    await add("delivered", 2, 5);
    const calm = await flag();
    await add("refused", 2, 6);
    expect([calm === "ERREUR", await flag()]).toEqual([false, "ERREUR"]);
  });
});
