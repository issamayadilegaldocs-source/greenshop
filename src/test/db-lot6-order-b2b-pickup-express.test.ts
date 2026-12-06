// @vitest-environment node
/** Lot 6 DB tests: F-52 (Click & Collect fee, warehouse stock, ready notification, expiry), F-53 (zone express + promised date), F-56 (B2B prices & credit limit). */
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

const ADMIN_ID = "00000000-0000-4000-8000-000000000157";
const B2B_USER = "00000000-0000-4000-8000-000000000257";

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
    insert into auth.users(id, email) values ('${ADMIN_ID}', 'admin-0157@test.tn'), ('${B2B_USER}', 'pro-0157@test.tn');
    insert into profiles(id, full_name) values ('${ADMIN_ID}', 'Admin'), ('${B2B_USER}', 'Pro User') on conflict do nothing;
    insert into user_roles(user_id, role) values ('${ADMIN_ID}', 'admin') on conflict do nothing;
  `);
}, 120_000);

afterAll(() => db.close());

async function act(id: string | null) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id ?? ""]);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, [
    id ? "authenticated" : "anon",
  ]);
}

describe("Lot 6 — F-52, F-53, F-56", () => {
  let varA: string;
  let varB: string;
  let whSousse: string;

  beforeAll(async () => {
    const c = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('lot6-cat', 'Cat6', 'قسم6', true) returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('lot6-prod', 'L6-A', 'Produit L6', 'منتج', $1, 100.000, 'published') returning id`,
      [c.id],
    );
    varA = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'L6-A', 100.000, true) returning id`,
        [p.id],
      )
    ).id;
    varB = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'L6-B', 200.000, true) returning id`,
        [p.id],
      )
    ).id;
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 30, 0), ($2, 30, 0)
       on conflict (variant_id) do update set available = 30, reserved = 0`,
      [varA, varB],
    );
    whSousse = (await one<{ id: string }>(`select id from warehouses where code = 'SH-SOUSSE'`)).id;
    await db.query(
      `insert into stock_batches(batch_code, variant_id, product_id, warehouse_id, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd)
       select 'LOT-SOUSSE-1', pv.id, pv.product_id, $2, 'LOCAL', 10, 10, 50.000
         from product_variants pv where pv.id = $1`,
      [varA, whSousse],
    );
  });

  it("F-52: Click & Collect charges configured fee_tnd, decrements pickup store stock on confirmation, notifies ready once, and flags expired", async () => {
    await act(ADMIN_ID);
    await db.query(
      `select public.set_app_setting('features.click_collect', '{"enabled":true,"fee_tnd":2.5,"ready_hours":4,"hold_days":5,"expired_action":"flag"}'::jsonb, 'test')`,
    );

    await act(null);
    const { r } = await one<{ r: { order_id: string; delivery_fee: number; total: number } }>(
      `select public.create_order(
         _customer_name => 'Client Retrait', _phone => '+21624111222', _city => 'Sousse',
         _address => 'Retrait Sousse', _instructions => null, _email => 'retrait@test.tn',
         _items => $1::jsonb, _pickup_warehouse_id => $2::uuid
       ) as r`,
      [JSON.stringify([{ variant_id: varA, quantity: 3 }]), whSousse],
    );
    expect(Number(r.delivery_fee)).toBe(2.5);
    expect(Number(r.total)).toBe(300 + 2.5 + 1); // 3*100 + 2.5 fee + 1 stamp

    // Stock stays at 10 on creation, then decrements once to 7 on confirmation (Bug 1 fix)
    const wsBefore = await one<{ quantity: number }>(
      `select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`,
      [whSousse, varA],
    );
    expect(wsBefore.quantity).toBe(10);

    await act(ADMIN_ID);
    await db.query(`select public.update_order_status($1::uuid, 'confirmed'::order_status, 'ok')`, [
      r.order_id,
    ]);
    const ws = await one<{ quantity: number }>(
      `select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`,
      [whSousse, varA],
    );
    expect(ws.quantity).toBe(7);

    // Mark ready twice -> only 1 pickup_ready notification per channel in outbox
    await act(ADMIN_ID);
    const m1 = await one<{ r: { already_ready: boolean } }>(
      `select public.mark_order_ready_for_pickup($1::uuid) as r`,
      [r.order_id],
    );
    expect(m1.r.already_ready).toBe(false);
    const m2 = await one<{ r: { already_ready: boolean } }>(
      `select public.mark_order_ready_for_pickup($1::uuid) as r`,
      [r.order_id],
    );
    expect(m2.r.already_ready).toBe(true);

    const notifCount = await one<{ n: number }>(
      `select count(*)::int n from notification_outbox where order_id = $1 and event = 'pickup_ready' and channel = 'email'`,
      [r.order_id],
    );
    expect(notifCount.n).toBe(1);

    // Force expiry and verify process_expired_pickups flags it
    await db.query(
      `update orders set pickup_expires_at = now() - interval '1 hour' where id = $1`,
      [r.order_id],
    );
    const exp = await one<{ r: { flagged: number } }>(
      `select public.process_expired_pickups() as r`,
    );
    expect(exp.r.flagged).toBeGreaterThanOrEqual(1);
  });

  it("F-53: per-zone express surcharge overrides global default and records promised_dispatch_date", async () => {
    await db.query(`delete from delivery_zones where lower(governorate) = 'monastir'`);
    await db.query(
      `insert into delivery_zones(governorate, fee, express_surcharge_tnd, is_active)
       values ('Monastir', 8.000, 9.500, true)`,
    );
    await act(null);
    const { r } = await one<{
      r: { delivery_fee: number; delivery_mode: string; promised_dispatch_date: string | null };
    }>(
      `select public.create_order(
         _customer_name => 'Client Express', _phone => '+21624333444', _city => 'Monastir',
         _address => 'Avenue Habib Bourguiba 5', _instructions => null, _email => null,
         _items => $1::jsonb, _delivery_mode => 'express'
       ) as r`,
      [JSON.stringify([{ variant_id: varA, quantity: 1 }])],
    );
    expect(r.delivery_mode).toBe("express");
    expect(Number(r.delivery_fee)).toBe(17.5); // 8 base + 9.5 zone express surcharge
    expect(r.promised_dispatch_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("F-56: B2B approved account gets custom price override & discount_pct, pays on b2b_terms within credit limit, blocked above", async () => {
    const b2b = await one<{ id: string }>(
      `insert into b2b_accounts(user_id, company_name, tax_id, contact_name, phone, email, status, discount_pct, credit_limit_tnd, credit_used_tnd, payment_terms_days)
       values ($1, 'Carthage Pro', '9999999/B', 'Karim', '+21624555666', 'pro-0157@test.tn', 'approved', 10, 400.000, 0, 30) returning id`,
      [B2B_USER],
    );
    // Custom price override for varA: 75.000 DT (instead of 100 DT); varB uses 10% discount -> 180.000 DT
    await db.query(
      `insert into b2b_price_overrides(b2b_account_id, variant_id, custom_price_tnd) values ($1, $2, 75.000)`,
      [b2b.id, varA],
    );

    await act(B2B_USER);
    const { r } = await one<{
      r: { order_id: string; subtotal: number; total: number; b2b_due_date: string | null };
    }>(
      `select public.create_order(
         _customer_name => 'Karim Pro', _phone => '+21624555666', _city => 'Tunis',
         _address => 'Zone Industrielle Charguia 2', _instructions => null, _email => 'pro-0157@test.tn',
         _items => $1::jsonb, _payment_method => 'b2b_terms'
       ) as r`,
      [
        JSON.stringify([
          { variant_id: varA, quantity: 1 },
          { variant_id: varB, quantity: 1 },
        ]),
      ],
    );
    expect(Number(r.subtotal)).toBe(255); // 75 override + 180 (200 - 10%)
    expect(r.b2b_due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Credit used should now equal r.total (~263 DT), so a second 200 DT order on b2b_terms must be refused!
    await expect(
      db.query(
        `select public.create_order(
           _customer_name => 'Karim Pro', _phone => '+21624555666', _city => 'Tunis',
           _address => 'Zone Industrielle Charguia 2', _instructions => null, _email => 'pro-0157@test.tn',
           _items => $1::jsonb, _payment_method => 'b2b_terms'
         )`,
        [JSON.stringify([{ variant_id: varB, quantity: 2 }])],
      ),
    ).rejects.toThrow(/b2b_credit_exceeded/);

    // Admin records payment -> frees credit_used_tnd
    await act(ADMIN_ID);
    await db.query(`select public.record_b2b_payment($1::uuid, $2::numeric)`, [
      r.order_id,
      r.total,
    ]);
    const afterPay = await one<{ credit_used_tnd: string }>(
      `select credit_used_tnd from b2b_accounts where id = $1`,
      [b2b.id],
    );
    expect(Number(afterPay.credit_used_tnd)).toBe(0);
  });
});
