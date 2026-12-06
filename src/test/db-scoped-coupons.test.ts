// @vitest-environment node
/** Migration 0093 against the real SQL migrations replayed in PGlite. */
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

describe("0093: scoped coupons", () => {
  it("discounts covered lines only and limits each customer", async () => {
    const parent = await category("cp-parent");
    const covered = await variant("cp-in", await category("cp-child", parent));
    const outside = await variant("cp-out", await category("cp-other"));
    await db.query(
      `insert into promotions(code, type, value, category_id, max_uses_per_customer) values ('CAT10', 'percent', 10, $1, 1)`,
      [parent],
    );
    const items = (...ids: string[]) =>
      JSON.stringify(ids.map((id) => ({ variant_id: id, quantity: 1 })));
    const check = async (list: string) =>
      (
        await one<{ r: { valid: boolean; discount?: number; error?: string } }>(
          `select check_promo_items('cat10', $1) r`,
          [list],
        )
      ).r;
    expect(await check(items(covered, outside))).toMatchObject({ valid: true, discount: 10 });
    expect(await check(items(outside))).toMatchObject({ error: "promo_not_applicable" });

    const order = (phone: string, list: string) =>
      one<{ r: { order_id: string; discount_total: number } }>(
        `select create_order(_customer_name => 'Test Client', _phone => $1, _city => 'Tunis',
           _address => '1 rue du test', _instructions => '', _email => null, _items => $2::jsonb,
           _promo_code => 'CAT10') r`,
        [phone, list],
      ).then((x) => x.r);
    const first = await order("20111222", items(covered, outside));
    expect(Number(first.discount_total)).toBe(10);
    const lines = await db.query<{ sku: string; d: string }>(
      `select sku, discount_amount d from order_items where order_id = $1 order by sku`,
      [first.order_id],
    );
    expect(lines.rows.map((l) => [l.sku, Number(l.d)])).toEqual([
      ["cp-in-v", 10],
      ["cp-out-v", 0],
    ]);
    await expect(order("20111222", items(covered))).rejects.toThrow(/promo_customer_limit/);
    await expect(order("20333444", items(outside))).rejects.toThrow(/promo_not_applicable/);
    expect(Number((await order("20333444", items(covered))).discount_total)).toBe(10);
  });

  it("keeps an unscoped coupon spread over every line", async () => {
    const c = await category("cp-all");
    const a = await variant("cp-a", c);
    const b = await variant("cp-b", c);
    await db.exec(`insert into promotions(code, type, value) values ('ALL15', 'fixed', 15)`);
    const r = (
      await one<{ r: { order_id: string } }>(
        `select create_order(_customer_name => 'Test Client', _phone => '20555666', _city => 'Tunis',
           _address => '1 rue du test', _instructions => '', _email => null, _items => $1::jsonb,
           _promo_code => 'ALL15') r`,
        [JSON.stringify([a, b].map((id) => ({ variant_id: id, quantity: 1 })))],
      )
    ).r;
    const sum = await one<{ s: string; m: string }>(
      `select sum(discount_amount) s, max(discount_amount) m from order_items where order_id = $1`,
      [r.order_id],
    );
    expect([Number(sum.s), Number(sum.m)]).toEqual([15, 7.5]);
  });

  it("keeps line, order and group discounts equal with loyalty points and a gift card", async () => {
    const c = await category("cp-mix");
    const a = await variant("cp-mix-a", c);
    const b = await variant("cp-mix-b", await category("cp-mix-out"));
    const user = "00000000-0000-0000-0000-0000000000d1";
    await db.query(`insert into auth.users(id, email) values ($1, 'mix@e2e.test')`, [user]);
    await db.query(
      `insert into loyalty_accounts(user_id, points_balance, referral_code) values ($1, 500, 'REF-MIX')
       on conflict (user_id) do update set points_balance = 500`,
      [user],
    );
    await db.query(
      `insert into promotions(code, type, value, category_id) values ('MIX50', 'percent', 50, $1)`,
      [c],
    );
    await db.exec(
      `insert into gift_cards(code, initial_balance_tnd, remaining_balance_tnd) values ('GIFT-MIX', 30, 30)`,
    );
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    const r = (
      await one<{ r: { order_id: string } }>(
        `select create_order(_customer_name => 'Test Client', _phone => '20777888', _city => 'Tunis',
           _address => '1 rue du test', _instructions => '', _email => null, _items => $1::jsonb,
           _promo_code => 'MIX50', _loyalty_points => 500, _gift_card_code => 'GIFT-MIX') r`,
        [JSON.stringify([a, b].map((id) => ({ variant_id: id, quantity: 1 })))],
      )
    ).r;
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    const t = await one<Record<string, string>>(
      `select o.discount_total, o.total, o.delivery_fee, o.stamp_duty, o.subtotal,
         (select sum(discount_amount) from order_items where order_id = o.id) lines,
         (select sum(discount_total) from seller_order_groups where order_id = o.id) groups,
         (select min(line_total - discount_amount) from order_items where order_id = o.id) lowest
       from orders o where o.id = $1`,
      [r.order_id],
    );
    // 50 % of the covered line plus 500 points (50 TND) spread over what is left to pay.
    expect(Number(t["discount_total"])).toBe(100);
    expect(Number(t["lines"])).toBe(100);
    expect(Number(t["groups"])).toBe(100);
    expect(Number(t["lowest"])).toBeGreaterThanOrEqual(0);
    expect(Number(t["total"])).toBe(
      Number(t["subtotal"]) - 100 + Number(t["delivery_fee"]) + Number(t["stamp_duty"]) - 30,
    );
  });

  it("leaves a single order function, so a call with few arguments resolves", async () => {
    const r = await one<{ n: number }>(
      `select count(*)::int n from pg_proc where proname in ('create_order', '_create_order_legacy_unused')`,
    );
    expect(r.n).toBe(1);
  });
});
