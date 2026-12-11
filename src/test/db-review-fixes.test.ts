// @vitest-environment node
/** Database tests for the fixes of 0155 (review of lots 1 to 5). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const res = await db.query<T>(sql, params);
  if (!res.rows[0]) throw new Error(`Expected 1 row for: ${sql}`);
  return res.rows[0];
}

const ADMIN_ID = "00000000-0000-4000-8000-000000000155";
const STAFF_ID = "00000000-0000-4000-8000-000000000156";
const CUSTOMER_ID = "00000000-0000-4000-8000-000000000157";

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
  await db.exec(`
    update store_settings set require_phone_otp = false, delivery_fee = 7.000;
    update tax_settings set stamp_duty_tnd = 1.000;
    insert into auth.users(id, email) values ('${ADMIN_ID}', 'admin-fix@test.tn'), ('${STAFF_ID}', 'staff-fix@test.tn'), ('${CUSTOMER_ID}', 'client-fix@test.tn');
    insert into profiles(id, full_name) values ('${ADMIN_ID}', 'Admin'), ('${STAFF_ID}', 'Staff'), ('${CUSTOMER_ID}', 'Client') on conflict do nothing;
    insert into user_roles(user_id, role) values ('${ADMIN_ID}', 'admin'), ('${STAFF_ID}', 'staff') on conflict do nothing;
  `);
}, 120_000);

afterAll(() => db.close());

async function act(id: string | null) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id ?? ""]);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, [
    id ? "authenticated" : "anon",
  ]);
}

let phoneSeq = 100000;
async function order(items: unknown, extra = "") {
  phoneSeq += 1;
  return one<{ r: { order_id: string; total: number; delivery_fee: number } }>(
    `select public.create_order(
       _customer_name => 'Client Test', _phone => '+21622${phoneSeq}', _city => 'Tunis',
       _address => 'Rue de Marseille 12', _instructions => null, _email => null,
       _items => $1::jsonb ${extra}) as r`,
    [JSON.stringify(items)],
  );
}

describe("Corrections de la revue des lots 1 à 5", () => {
  let variantId: string;

  beforeAll(async () => {
    const c = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('fix-cat', 'Cat', 'قسم', true) returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('fix-p', 'FIX-01', 'Produit', 'منتج', $1, 100.000, 'published') returning id`,
      [c.id],
    );
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'FIX-01', 100.000, true) returning id`,
      [p.id],
    );
    variantId = v.id;
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 500, 0)
       on conflict (variant_id) do update set available = 500, reserved = 0`,
      [variantId],
    );
  });

  it("bug 1: express delivery is priced by the server and recorded on the order", async () => {
    await act(null);
    await db.query(`update store_settings set free_delivery_threshold = null`);
    const std = await order([{ variant_id: variantId, quantity: 2 }]);
    const exp = await order(
      [{ variant_id: variantId, quantity: 2 }],
      ", _delivery_mode => 'express'",
    );
    const row = await one<{ delivery_mode: string; delivery_fee: string }>(
      `select delivery_mode, delivery_fee from orders where id = $1`,
      [exp.r.order_id],
    );
    expect(row.delivery_mode).toBe("express");
    expect(Number(row.delivery_fee)).toBe(Number(std.r.delivery_fee) + 5);
    expect(Number(exp.r.total)).toBe(200 + Number(std.r.delivery_fee) + 5 + 1);

    // Free express from 250 DT of goods
    const free = await order(
      [{ variant_id: variantId, quantity: 3 }],
      ", _delivery_mode => 'express'",
    );
    expect(Number(free.r.delivery_fee)).toBe(0);

    // Feature switched off: the order falls back to standard
    await db.query(
      `update app_settings set value = jsonb_set(value, '{enabled}', 'false') where key = 'features.express_delivery'`,
    );
    const off = await order(
      [{ variant_id: variantId, quantity: 2 }],
      ", _delivery_mode => 'express'",
    );
    const offRow = await one<{ delivery_mode: string }>(
      `select delivery_mode from orders where id = $1`,
      [off.r.order_id],
    );
    expect(offRow.delivery_mode).toBe("standard");
    expect(Number(off.r.delivery_fee)).toBe(Number(std.r.delivery_fee));
    await db.query(
      `update app_settings set value = jsonb_set(value, '{enabled}', 'true') where key = 'features.express_delivery'`,
    );
  });

  it("bug 3: maximum quantity per line follows cart.max_line_qty", async () => {
    await act(null);
    await expect(order([{ variant_id: variantId, quantity: 21 }])).rejects.toThrow(
      /invalid_quantity/,
    );
    await db.query(`update app_settings set value = '30'::jsonb where key = 'cart.max_line_qty'`);
    const ok = await order([{ variant_id: variantId, quantity: 21 }]);
    expect(ok.r.order_id).toBeTruthy();
    await db.query(`update app_settings set value = '20'::jsonb where key = 'cart.max_line_qty'`);
  });

  it("bug 3: loyalty redemption uses the configured step and value", async () => {
    await db.query(
      `update app_settings set value = '{"points_per_tnd":1,"redeem_step_points":50,"redeem_value_tnd":10}'::jsonb where key = 'loyalty.rules'`,
    );
    await db.query(`select public._ensure_loyalty_account($1::uuid)`, [CUSTOMER_ID]);
    await db.query(`update loyalty_accounts set points_balance = 60 where user_id = $1`, [
      CUSTOMER_ID,
    ]);
    await act(CUSTOMER_ID);
    const res = await order([{ variant_id: variantId, quantity: 1 }], ", _loyalty_points => 50");
    const row = await one<{ loyalty_discount: string; loyalty_points_used: number }>(
      `select loyalty_discount, loyalty_points_used from orders where id = $1`,
      [res.r.order_id],
    );
    expect(Number(row.loyalty_discount)).toBe(10);
    expect(Number(row.loyalty_points_used)).toBe(50);
  });

  it("bug 2: a converted quote keeps its price and customer, even with phone verification on", async () => {
    await act(CUSTOMER_ID);
    const q = await one<{ r: { id: string; total_tnd: number } }>(
      `select public.request_customer_quote('Société Test', '+21655666777', null, 'STE', 'Tunis', 'Rue du Lac 5', null, $1::jsonb) as r`,
      [JSON.stringify([{ variant_id: variantId, quantity: 4 }])],
    );
    expect(Number(q.r.total_tnd)).toBe(400);
    // The customer cannot convert before the shop sends the quote back.
    await expect(
      db.query(`select public.convert_quote_to_order($1::uuid)`, [q.r.id]),
    ).rejects.toThrow(/forbidden/);

    await db.query(
      `update customer_quotes set discount_tnd = 40, total_tnd = 360, status = 'sent' where id = $1`,
      [q.r.id],
    );
    await db.query(`update product_variants set price = 110.000 where id = $1`, [variantId]);
    await db.query(`update store_settings set require_phone_otp = true`);
    await act(ADMIN_ID);
    const res = await one<{ r: { order_id: string } }>(
      `select public.convert_quote_to_order($1::uuid) as r`,
      [q.r.id],
    );
    const o = await one<{
      user_id: string;
      subtotal: string;
      discount_total: string;
      total: string;
      delivery_fee: string;
      stamp_duty: string;
    }>(
      `select user_id, subtotal, discount_total, total, delivery_fee, stamp_duty from orders where id = $1`,
      [res.r.order_id],
    );
    expect(o.user_id).toBe(CUSTOMER_ID);
    expect(Number(o.subtotal)).toBe(440);
    // 40 DT of price increase since the quote + 40 DT granted on the quote
    expect(Number(o.discount_total)).toBe(80);
    expect(Number(o.total)).toBe(360 + Number(o.delivery_fee) + Number(o.stamp_duty));
    await db.query(`update store_settings set require_phone_otp = false`);
    await db.query(`update product_variants set price = 100.000 where id = $1`, [variantId]);
  });

  it("bug 6: quotes honour the feature switch and the rate limit", async () => {
    await act(null);
    const ask = () =>
      db.query(
        `select public.request_customer_quote('Spam', '+21699000111', null, null, 'Tunis', 'Rue 1 bis', null, $1::jsonb)`,
        [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
      );
    for (let i = 0; i < 5; i++) await ask();
    await expect(ask()).rejects.toThrow(/too_many_requests/);
    await db.query(
      `update app_settings set value = jsonb_set(value, '{enabled}', 'false') where key = 'features.quotes'`,
    );
    await expect(
      db.query(
        `select public.request_customer_quote('Autre', '+21699000222', null, null, 'Tunis', 'Rue 2 bis', null, $1::jsonb)`,
        [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
      ),
    ).rejects.toThrow(/feature_disabled/);
    await expect(
      db.query(
        `select public.create_sav_repair('Client', '+21699000333', null, 'Casque', 'Ne charge plus', $1::uuid)`,
        ["00000000-0000-4000-8000-000000000999"],
      ),
    ).rejects.toThrow(/order_not_found/);
  });

  it("bug 3: F-31 blocks a price under the floor from 500 DT for non-admins, and keeps Finances in sync", async () => {
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 520) on conflict (variant_id) do update set cost = 520`,
      [variantId],
    );
    await act(STAFF_ID);
    // 550 < 520 × 1.15 = 598 and ≥ 500: blocked
    await expect(
      db.query(`update product_variants set price = 550 where id = $1`, [variantId]),
    ).rejects.toThrow(/price_below_floor/);
    // Under 500 DT: alert only (Audit Total), not blocked
    await db.query(`update variant_costs set cost = 40 where variant_id = $1`, [variantId]);
    await db.query(`update product_variants set price = 42 where id = $1`, [variantId]);
    // The administrator validates by setting the price himself
    await db.query(`update variant_costs set cost = 520 where variant_id = $1`, [variantId]);
    await act(ADMIN_ID);
    await db.query(`update product_variants set price = 550 where id = $1`, [variantId]);

    await db.query(
      `update app_settings set value = jsonb_set(value, '{min_margin_pct}', '25') where key = 'pricing.floor_policy'`,
    );
    const s = await one<{ margin_pct: string }>(`select margin_pct from price_floor_settings`);
    expect(Number(s.margin_pct)).toBe(25);
    await db.query(`update price_floor_settings set margin_pct = 12`);
    const a = await one<{ v: string }>(
      `select value->>'min_margin_pct' as v from app_settings where key = 'pricing.floor_policy'`,
    );
    expect(Number(a.v)).toBe(12);
  });
});
