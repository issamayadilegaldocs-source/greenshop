// @vitest-environment node
/** Migrations 0103/0104 against the real SQL migrations replayed in PGlite. */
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

describe("cash register", () => {
  it("counts cash only, refunds from the till and validates a gap", async () => {
    const admin = await user();
    const cashier = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'staff') on conflict do nothing`,
      [cashier],
    );
    await act(admin);
    const cat = await one<{ id: string }>(`select id from categories limit 1`);
    const p = await one<{ id: string }>(
      `insert into products(name_fr, name_ar, slug, sku, price, status, category_id)
       values ('Caisse', 'Caisse', 'caisse-t', 'caisse-t', 100, 'published', $1) returning id`,
      [cat.id],
    );
    await db.query(`delete from product_variants where product_id = $1`, [p.id]);
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price) values ($1, 'caisse-t-v', 100) returning id`,
      [p.id],
    );
    await db.query(
      `insert into inventory(variant_id, available) values ($1, 20) on conflict (variant_id) do update set available = 20`,
      [v.id],
    );
    const sell = (method: string) =>
      one<{ r: { order_id: string; reference: string } }>(
        `select create_pos_sale('X', '20111222', 'Tunis', '${method}', $1::jsonb, null) as r`,
        [JSON.stringify([{ variant_id: v.id, quantity: 1 }])],
      );

    await expect(sell("pos_cash")).rejects.toThrow(/no_open_cash_session/);
    await sell("pos_card");

    await act(cashier);
    await db.query(`select open_cash_session(50)`);
    await expect(db.query(`select open_cash_session(10)`)).rejects.toThrow(/already_open/);
    const sale = (await sell("pos_cash")).r;
    await sell("pos_card");
    await db.query(`select add_cash_movement('out', 20, 'banque')`);

    const item = await one<{ id: string }>(`select id from order_items where order_id = $1`, [
      sale.order_id,
    ]);
    const items = JSON.stringify([{ order_item_id: item.id, quantity: 1, condition: "resalable" }]);
    await expect(
      db.query(`select pos_refund($1, $2::jsonb, 'defaut')`, [sale.reference, items]),
    ).rejects.toThrow(/refund_admin_only/);
    await act(admin);
    const refund = await one<{ r: { refund: number } }>(
      `select pos_refund($1, $2::jsonb, 'defaut') as r`,
      [
        sale.reference,
        JSON.stringify([{ order_item_id: item.id, quantity: 1, condition: "resalable" }]),
      ],
    );
    expect(Number(refund.r.refund)).toBe(100);
    await act(cashier);
    const entries = await db.query<{ entry_type: string; n: number }>(
      `select entry_type::text, count(*)::int n from finance_entries where order_id = $1 group by 1`,
      [sale.order_id],
    );
    expect(entries.rows.filter((r) => r.n !== 1)).toEqual([]);

    const card = await db.query<{ t: string }>(
      `select distinct f.entry_type::text t from finance_entries f join orders o on o.id = f.order_id
       where o.payment_method = 'pos_card' and f.entry_type::text ~ '^(cash|card)_'`,
    );
    expect(card.rows.map((r) => r.t)).toEqual(["card_collected"]);

    // 50 float + 100 sale - 20 out - 100 refund = 30
    const closed = await one<{ r: { expected: number; variance: number } }>(
      `select close_cash_session(25) as r`,
    );
    expect([Number(closed.r.expected), Number(closed.r.variance)]).toEqual([30, -5]);
    const s = await one<{ id: string; status: string }>(`select id, status from cash_sessions`);
    expect(s.status).toBe("closed");

    await expect(db.query(`select validate_cash_session($1, 'erreur')`, [s.id])).rejects.toThrow(
      /forbidden/,
    );
    await act(admin);
    await expect(db.query(`select validate_cash_session($1, '')`, [s.id])).rejects.toThrow(
      /reason_required/,
    );
    await db.query(`select validate_cash_session($1, 'rendu de monnaie')`, [s.id]);
    expect((await one<{ status: string }>(`select status from cash_sessions`)).status).toBe(
      "validated",
    );
  });
});
