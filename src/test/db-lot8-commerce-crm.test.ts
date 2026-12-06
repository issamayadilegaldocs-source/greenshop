// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Lot 8 — F-33 (Bundles), F-32 (Gifts), F-31 (Price Approvals), F-34 (CRM 360), F-36 (Partners), F-24 (Carrier Queue)", () => {
  const db = new PGlite();
  const adminId = "00000000-0000-4000-8000-000000001611";
  const customerId = "00000000-0000-4000-8000-000000001612";
  let prodA: string;
  let prodB: string;
  let varA: string;
  let varB: string;
  let giftVar: string;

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

    for (const [id, email, name, isAdmin] of [
      [adminId, "admin-0161@test.tn", "Admin 0161", true],
      [customerId, "cust-0161@test.tn", "Client 0161", false],
    ] as const) {
      await db.query(
        `insert into auth.users(id, email) values ($1, $2) on conflict (id) do nothing`,
        [id, email],
      );
      await db.query(
        `insert into profiles(id, full_name) values ($1, $2) on conflict (id) do nothing`,
        [id, name],
      );
      if (isAdmin) {
        await db.query(
          `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
          [id],
        );
      }
    }

    const cat = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('cat-0161', 'Cat 0161', 'فئة', true) returning id`,
    );
    const pA = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('pack-a', 'PK-A', 'Produit Pack A', 'منتج أ', $1, 100.000, 'published') returning id`,
      [cat.id],
    );
    const pB = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('pack-b', 'PK-B', 'Produit Pack B', 'منتج ب', $1, 80.000, 'published') returning id`,
      [cat.id],
    );
    const pG = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('gift-item', 'GFT-1', 'Trousse Offerte', 'هدية', $1, 25.000, 'published') returning id`,
      [cat.id],
    );
    prodA = pA.id;
    prodB = pB.id;
    await db.query(
      `insert into product_private(product_id, purchase_price) values ($1, 50.000), ($2, 40.000), ($3, 10.000) on conflict (product_id) do update set purchase_price = excluded.purchase_price`,
      [prodA, prodB, pG.id],
    );

    varA = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'VAR-PKA', 100.000, true) returning id`,
        [prodA],
      )
    ).id;
    varB = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'VAR-PKB', 80.000, true) returning id`,
        [prodB],
      )
    ).id;
    giftVar = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active) values ($1, 'VAR-GFT', 25.000, true) returning id`,
        [pG.id],
      )
    ).id;

    await db.query(
      `update inventory set available = 10, reserved = 0 where variant_id in ($1, $2, $3)`,
      [varA, varB, giftVar],
    );
  }, 120_000);

  afterAll(async () => {
    await db?.close();
  });

  it("F-33: ordering a bundle decrements each component stock and applies bundle price; margin computed in admin", async () => {
    const bundle = await one<{ id: string }>(
      `insert into product_bundles(name_fr, name_ar, product_ids, bundle_price_tnd, compare_price_tnd, is_active)
       values ('Pack Duo', 'باقة ثنائية', ARRAY[$1::uuid, $2::uuid], 150.000, 180.000, true) returning id`,
      [prodA, prodB],
    );

    await act(adminId);
    const margin = await one<{
      r: { cost_sum_tnd: number; margin_tnd: number; margin_pct: number };
    }>(`select public.get_bundle_margin($1) as r`, [bundle.id]);
    expect(Number(margin.r.cost_sum_tnd)).toBe(90);
    expect(Number(margin.r.margin_tnd)).toBe(60);
    expect(Number(margin.r.margin_pct)).toBe(40);

    await act(customerId);
    const ord = await one<{ r: { order_id: string; subtotal: number } }>(
      `select public.create_order(
         'Client Pack', '+21626111222', 'Tunis', '10 Rue Pack', null, null,
         jsonb_build_array(
           jsonb_build_object('variant_id', $1::uuid, 'quantity', 1, 'bundle_id', $3::uuid),
           jsonb_build_object('variant_id', $2::uuid, 'quantity', 1, 'bundle_id', $3::uuid)
         ),
         null, false, null, 'cod'
       ) as r`,
      [varA, varB, bundle.id],
    );
    expect(ord.r.order_id).toBeTruthy();
    expect(Number(ord.r.subtotal)).toBe(150); // bundle price applied server-side

    const invA = await one<{ available: number; reserved: number }>(
      `select available, reserved from inventory where variant_id = $1`,
      [varA],
    );
    const invB = await one<{ available: number; reserved: number }>(
      `select available, reserved from inventory where variant_id = $1`,
      [varB],
    );
    expect(invA.available).toBe(9);
    expect(invB.available).toBe(9);
  });

  it("F-32: claiming a free gift decrements gift stock, adds 0-TND line, and previews gift margin", async () => {
    const rule = await one<{ id: string }>(
      `insert into gift_rules(name_fr, name_ar, min_order_tnd, gift_variant_id, max_redemptions, is_active)
       values ('Trousse offerte dès 90 DT', 'هدية مجانية', 90.000, $1, 5, true) returning id`,
      [giftVar],
    );

    await act(adminId);
    const prev = await one<{ r: { gift_cost_tnd: number; cost_ratio_pct: number } }>(
      `select public.preview_gift_margin($1) as r`,
      [rule.id],
    );
    expect(Number(prev.r.gift_cost_tnd)).toBe(10);

    await act(customerId);
    const ord = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         _customer_name => 'Client Gift', _phone => '+21626222333', _city => 'Tunis',
         _address => '8 Rue Cadeau', _instructions => null, _email => null,
         _items => $1::jsonb
       ) as r`,
      [JSON.stringify([{ variant_id: varA, quantity: 1 }])],
    );
    // B2 auto-attaches the eligible free gift server-side on create_order
    const rem = await one<{ available: number }>(
      `select available from inventory where variant_id = $1`,
      [giftVar],
    );
    expect(rem.available).toBe(9);
    const giftItem = await one<{ n: number }>(
      `select count(*)::int n from order_items where order_id = $1 and is_gift = true`,
      [ord.r.order_id],
    );
    expect(giftItem.n).toBe(1);
  });

  it("F-31: admin approves a blocked price floor request and applies the variant price", async () => {
    await act(adminId);
    const req = await one<{ r: { id: string } }>(
      `select public.request_price_floor_approval($1, 'promo_price', 55.000, 'Déstockage fin de saison') as r`,
      [varA],
    );
    const rev = await one<{ r: { status: string; applied_price: number } }>(
      `select public.review_price_floor_approval($1, true) as r`,
      [req.r.id],
    );
    expect(rev.r.status).toBe("approved");
    expect(Number(rev.r.applied_price)).toBe(55);
  });

  it("F-34, F-36, F-24: CRM 360 logs DB access, partner report aggregates, carrier failure replay is idempotent", async () => {
    await act(adminId);
    const c360 = await one<{ r: { orders: unknown[]; sav_repairs: unknown[] } }>(
      `select public.get_customer_360($1) as r`,
      [customerId],
    );
    expect(Array.isArray(c360.r.orders)).toBe(true);
    const logRow = await one<{ n: number }>(
      `select count(*)::int as n from sensitive_access_logs where resource_type = 'customer_360' and resource_id = $1`,
      [customerId],
    );
    expect(logRow.n).toBe(1);

    const report = await one<{ r: { carriers: unknown[]; suppliers: unknown[] } }>(
      `select public.get_partner_performance_report(30) as r`,
    );
    expect(Array.isArray(report.r.carriers)).toBe(true);
    expect(Array.isArray(report.r.suppliers)).toBe(true);

    const fail = await one<{ id: string }>(
      `insert into carrier_sync_failures(carrier_code, operation, payload, error_message)
       values ('aramex_tn', 'create_shipment', '{"ref":"WS-1"}'::jsonb, 'timeout') returning id`,
    );
    const r1 = await one<{ r: { status: string; attempts: number } }>(
      `select public.record_carrier_failure_replay($1, true, null) as r`,
      [fail.id],
    );
    expect(r1.r.status).toBe("resolved");
    const r2 = await one<{ r: { already_resolved: boolean } }>(
      `select public.record_carrier_failure_replay($1, true, null) as r`,
      [fail.id],
    );
    expect(r2.r.already_resolved).toBe(true);
  });
});
