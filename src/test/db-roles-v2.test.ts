// @vitest-environment node
/** Migrations 0121 and 0125 with real roles against the real SQL migrations replayed in PGlite. */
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

describe("V2 roles", () => {
  async function member(role: string) {
    const id = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'staff') on conflict do nothing`,
      [id],
    );
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values ($1, $2) on conflict do nothing`,
      [id, role],
    );
    return id;
  }
  async function seen(id: string, table: string) {
    await act(id);
    await db.exec("set role authenticated");
    try {
      return (await one<{ n: number }>(`select count(*)::int n from ${table}`)).n;
    } finally {
      await db.exec("reset role");
    }
  }

  it("lets the Finance role read what it exports, and not customer support", async () => {
    await db.query(
      `insert into finance_entries(entry_type, amount, dedupe_key) values ('damage_loss', 1, 'r1')`,
    );
    await db.query(
      `insert into operating_expenses(category, label, amount_tnd) values ('rent', 'loyer', 10)`,
    );
    const accountant = await member("accountant");
    const support = await member("customer_support");
    for (const table of ["finance_entries", "operating_expenses"]) {
      expect(await seen(accountant, table)).toBeGreaterThan(0);
      expect(await seen(support, table)).toBe(0);
    }
  });

  it("lets customer support receive a return but not refund it", async () => {
    const support = await member("customer_support");
    const client = await user();
    const order = await one<{ id: string }>(
      `insert into orders(reference, user_id, customer_name, phone, city, address, subtotal, total, payment_status, status)
       values ('MN-R-1', $1, 'C', '+21620000001', 'Tunis', 'rue', 10, 10, 'paid', 'delivered') returning id`,
      [client],
    );
    const item = await one<{ id: string; variant_id: string }>(
      `insert into order_items(order_id, variant_id, product_name, sku, quantity, unit_price, unit_cost, line_total)
       select $1, v.id, 'P', v.sku, 1, 10, 4, 10 from product_variants v limit 1 returning id, variant_id`,
      [order.id],
    );
    const ret = await one<{ id: string }>(
      `insert into returns(reference, order_id, user_id, status, reason) values ('RET-R-1', $1, $2, 'approved', 'Défectueux') returning id`,
      [order.id, client],
    );
    const line = await one<{ id: string }>(
      `insert into return_items(return_id, order_item_id, variant_id, quantity) values ($1, $2, $3, 1) returning id`,
      [ret.id, item.id, item.variant_id],
    );
    await act(support);
    await db.query(`select update_return_status($1, 'received', null)`, [ret.id]);
    await expect(
      db.query(`select process_return($1, $2::jsonb, null)`, [
        ret.id,
        JSON.stringify([{ return_item_id: line.id, condition: "resalable" }]),
      ]),
    ).rejects.toThrow(/refund_admin_only/);
  });

  it("saves a product as ready to publish through the product form function", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, slug) values ('S', 'ready-cat') returning id`,
    );
    const saved = await one<{ id: string }>(
      `select save_product($1::jsonb, '[]'::jsonb, $2::jsonb, '[]'::jsonb) as id`,
      [
        JSON.stringify({
          name_fr: "Prêt",
          name_ar: "جاهز",
          slug: "pret",
          sku: "PRET-1",
          category_id: cat.id,
          status: "ready",
          has_variants: false,
        }),
        JSON.stringify([{ sku: "PRET-1", price: "10", stock: "0" }]),
      ],
    );
    expect(
      (await one<{ status: string }>(`select status from products where id = $1`, [saved.id]))
        .status,
    ).toBe("ready");
  });
});
