// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Revue Lots 6-10 — Partie A (Bug 1 stock retrait & Bug 2 prix plancher)", () => {
  const db = new PGlite();
  const adminId = "00000000-0000-4000-8000-000000001661";
  const productStaffId = "00000000-0000-4000-8000-000000001662";
  const otherStaffId = "00000000-0000-4000-8000-000000001663";
  let whA: string;
  let whB: string;
  let prodId: string;
  let varId: string;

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
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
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

    for (const [id, email, name] of [
      [adminId, "admin-166@test.tn", "Admin 166"],
      [productStaffId, "prod-166@test.tn", "Prod Staff"],
      [otherStaffId, "sup-166@test.tn", "Support Staff"],
    ] as const) {
      await db.query(`insert into auth.users(id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
      await db.query(`insert into profiles(id, full_name) values ($1, $2) on conflict (id) do nothing`, [id, name]);
    }
    await db.query(`insert into user_roles(user_id, role) values ($1, 'admin'), ($2, 'staff'), ($3, 'staff') on conflict do nothing`, [
      adminId,
      productStaffId,
      otherStaffId,
    ]);
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values ($1, 'product_manager'), ($2, 'customer_support') on conflict do nothing`,
      [productStaffId, otherStaffId],
    );

    whA = (
      await one<{ id: string }>(
        `insert into warehouses(code, name_fr, name_ar, city, address, is_active, is_public_store, allow_click_collect)
         values ('MAG-A', 'Magasin A', 'متجر أ', 'Tunis', 'Rue A', true, true, true) returning id`,
      )
    ).id;
    whB = (
      await one<{ id: string }>(
        `insert into warehouses(code, name_fr, name_ar, city, address, is_active, is_public_store, allow_click_collect)
         values ('MAG-B', 'Magasin B', 'متجر ب', 'Sfax', 'Rue B', true, true, true) returning id`,
      )
    ).id;

    const cat = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('cat-166', 'Cat 166', 'فئة', true) returning id`,
    );
    prodId = (
      await one<{ id: string }>(
        `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
         values ('prod-166', 'P-166', 'Produit 166', 'منتج', $1, 700.000, 'published') returning id`,
        [cat.id],
      )
    ).id;
    varId = (
      await one<{ id: string }>(
        `insert into product_variants(product_id, sku, price, is_active)
         values ($1, 'VAR-166', 700.000, true) returning id`,
        [prodId],
      )
    ).id;
    await db.query(`insert into variant_costs(variant_id, cost) values ($1, 500.000) on conflict (variant_id) do update set cost = 500.000`, [varId]);
    await db.query(`update inventory set available = 15, reserved = 0 where variant_id = $1`, [varId]);

    // Seed 5 units in Magasin A and 10 units in Magasin B (older batch in B so global FIFO picks B first)
    await db.query(
      `insert into stock_batches(batch_code, variant_id, product_id, warehouse_id, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd, received_at)
       values ('LOT-B-1', $1, $2, $3, 'LOCAL', 10, 10, 500.000, now() - interval '5 days'),
              ('LOT-A-1', $1, $2, $4, 'LOCAL', 5, 5, 500.000, now() - interval '1 day')`,
      [varId, prodId, whB, whA],
    );
  }, 120_000);

  afterAll(async () => {
    await db?.close();
  });

  it("Bug 1: pickup order verifies store stock, decrements ONCE on confirmation, restores on cancel/expiry, and delivery uses global FIFO", async () => {
    // 1) Order of 6 at Magasin A (only 5 available) -> rejected with insufficient_stock_at_pickup
    await act(null);
    await expect(
      db.query(
        `select public.create_order(
           _customer_name => 'Client Trop', _phone => '+21627111222', _city => 'Tunis',
           _address => 'Retrait Magasin A', _instructions => null, _email => null,
           _items => $1::jsonb, _pickup_warehouse_id => $2::uuid
         )`,
        [JSON.stringify([{ variant_id: varId, quantity: 6 }]), whA],
      ),
    ).rejects.toThrow(/insufficient_stock_at_pickup/);

    // 2) Order of 2 at Magasin A -> stock stays 5 at creation, becomes 3 at confirmation
    const { r: ord } = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         _customer_name => 'Client Retrait', _phone => '+21627111223', _city => 'Tunis',
         _address => 'Retrait Magasin A', _instructions => null, _email => null,
         _items => $1::jsonb, _pickup_warehouse_id => $2::uuid
       ) as r`,
      [JSON.stringify([{ variant_id: varId, quantity: 2 }]), whA],
    );
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whA, varId])).quantity).toBe(5);

    await act(adminId);
    await db.query(`select public.update_order_status($1::uuid, 'confirmed'::order_status, 'ok')`, [ord.order_id]);
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whA, varId])).quantity).toBe(3);

    // 3) Cancel -> stock returns ONCE to 5
    await db.query(`select public.update_order_status($1::uuid, 'cancelled'::order_status, 'annulé')`, [ord.order_id]);
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whA, varId])).quantity).toBe(5);

    // 4) Expired pickup with expired_action='cancel' -> returns to 5
    await db.query(
      `select public.set_app_setting('features.click_collect', '{"enabled":true,"fee_tnd":0,"ready_hours":2,"hold_days":5,"expired_action":"cancel"}'::jsonb, 'test')`,
    );
    await act(null);
    const { r: ord2 } = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         _customer_name => 'Client Expire', _phone => '+21627111224', _city => 'Tunis',
         _address => 'Retrait Magasin A', _instructions => null, _email => null,
         _items => $1::jsonb, _pickup_warehouse_id => $2::uuid
       ) as r`,
      [JSON.stringify([{ variant_id: varId, quantity: 2 }]), whA],
    );
    await act(adminId);
    await db.query(`select public.update_order_status($1::uuid, 'confirmed'::order_status, 'ok')`, [ord2.order_id]);
    await db.query(`select public.mark_order_ready_for_pickup($1::uuid)`, [ord2.order_id]);
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whA, varId])).quantity).toBe(3);

    await db.query(`update orders set pickup_expires_at = now() - interval '1 hour' where id = $1`, [ord2.order_id]);
    await db.query(`select public.process_expired_pickups()`);
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whA, varId])).quantity).toBe(5);

    // 5) Classic delivery does NOT touch Magasin A (global FIFO picks older batch in Magasin B)
    await act(null);
    const { r: deliv } = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         _customer_name => 'Client Livraison', _phone => '+21627111225', _city => 'Tunis',
         _address => '10 Rue Livraison', _instructions => null, _email => null,
         _items => $1::jsonb
       ) as r`,
      [JSON.stringify([{ variant_id: varId, quantity: 2 }])],
    );
    await act(adminId);
    await db.query(`select public.update_order_status($1::uuid, 'confirmed'::order_status, 'ok')`, [deliv.order_id]);
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whA, varId])).quantity).toBe(5);
    expect((await one<{ quantity: number }>(`select quantity from warehouse_stock where warehouse_id = $1 and variant_id = $2`, [whB, varId])).quantity).toBe(8);

    // 6) Total warehouse_stock equals total remaining batches
    const totals = await one<{ ws_sum: number; sb_sum: number }>(
      `select
         (select coalesce(sum(quantity), 0)::int from warehouse_stock where variant_id = $1) as ws_sum,
         (select coalesce(sum(quantity_remaining), 0)::int from stock_batches where variant_id = $1) as sb_sum`,
      [varId],
    );
    expect(totals.ws_sum).toBe(totals.sb_sum);
  });

  it("Bug 2: price floor blocks non-admin, request upserts pending row, admin approve updates product_variants.price & audits, RLS hides from non-products staff", async () => {
    // Set block mode: min_margin_pct=20 -> floor on 500 DT cost = 600 DT, trigger >= 500 DT
    await act(adminId);
    await db.query(
      `select public.set_app_setting('pricing.floor_policy', '{"mode":"block","min_margin_pct":20,"trigger_amount_tnd":500}'::jsonb, 'test')`,
    );

    // 1) Staff with products.manage tries to set 550 DT directly -> blocked with price_below_floor
    await act(productStaffId);
    await expect(
      db.query(`update product_variants set price = 550.000 where id = $1`, [varId]),
    ).rejects.toThrow(/price_below_floor/);
    expect(Number((await one<{ price: number }>(`select price from product_variants where id = $1`, [varId])).price)).toBe(700);

    // 2) Staff creates approval request -> pending with right variant_id and floor_price = 600
    const { r: req1 } = await one<{ r: { id: string; variant_id: string; floor_price: number; status: string } }>(
      `select public.request_price_floor_approval($1, 'price', 550.000, 'Offre spéciale rentrée') as r`,
      [varId],
    );
    expect(req1.variant_id).toBe(varId);
    expect(Number(req1.floor_price)).toBe(600);
    expect(req1.status).toBe("pending");

    // 3) Second request on same variant+field updates existing pending row (no duplicate)
    const { r: req2 } = await one<{ r: { id: string; requested_price: number } }>(
      `select public.request_price_floor_approval($1, 'price', 560.000, 'Nouveau motif validé') as r`,
      [varId],
    );
    expect(req2.id).toBe(req1.id);
    expect(Number(req2.requested_price)).toBe(560);

    // 4) Staff without products.manage cannot read price_floor_approvals under RLS
    await act(otherStaffId);
    await db.exec("set role authenticated");
    const visibleToSupport = await one<{ n: number }>(`select count(*)::int n from price_floor_approvals`);
    await db.exec("reset role");
    expect(visibleToSupport.n).toBe(0);

    // 5) Admin approves -> product_variants.price becomes 560, products.promo_price stays NULL, audit_logs entry created
    await act(adminId);
    await db.query(`select public.review_price_floor_approval($1, true)`, [req1.id]);
    const vAfter = await one<{ price: number }>(`select price from product_variants where id = $1`, [varId]);
    const pAfter = await one<{ promo_price: number | null }>(`select promo_price from products where id = $1`, [prodId]);
    expect(Number(vAfter.price)).toBe(560);
    expect(pAfter.promo_price).toBeNull();
    const audit = await one<{ n: number }>(
      `select count(*)::int n from audit_logs where entity_id = $1 and action = 'price_floor_approved'`,
      [varId],
    );
    expect(audit.n).toBe(1);

    // 6) Admin rejects another request -> price unchanged
    await act(productStaffId);
    const { r: req3 } = await one<{ r: { id: string } }>(
      `select public.request_price_floor_approval($1, 'price', 510.000, 'Demande qui sera refusée') as r`,
      [varId],
    );
    await act(adminId);
    await db.query(`select public.review_price_floor_approval($1, false)`, [req3.id]);
    expect(Number((await one<{ price: number }>(`select price from product_variants where id = $1`, [varId])).price)).toBe(560);

    // 7) Alert mode does not block
    await db.query(
      `select public.set_app_setting('pricing.floor_policy', '{"mode":"alert","min_margin_pct":20,"trigger_amount_tnd":500}'::jsonb, 'test')`,
    );
    await act(productStaffId);
    await db.query(`update product_variants set price = 520.000 where id = $1`, [varId]);
    expect(Number((await one<{ price: number }>(`select price from product_variants where id = $1`, [varId])).price)).toBe(520);
  });
});
