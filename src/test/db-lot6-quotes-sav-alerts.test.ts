// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Lot 6 — F-55 (Quotes), F-60 (SAV), F-58 (Back-in-stock)", () => {
  const db = new PGlite();
  const adminId = "00000000-0000-4000-8000-000000001581";
  const customerId = "00000000-0000-4000-8000-000000001582";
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
    for (const [id, email, name, role] of [
      [adminId, "admin-0158@test.tn", "Admin 0158", "admin"],
      [customerId, "cust-0158@test.tn", "Client 0158", "customer"],
    ] as const) {
      await db.query(
        `insert into auth.users(id, email) values ($1, $2) on conflict (id) do nothing`,
        [id, email],
      );
      await db.query(
        `insert into profiles(id, full_name) values ($1, $2) on conflict (id) do nothing`,
        [id, name],
      );
      if (role === "admin") {
        await db.query(
          `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
          [id],
        );
      }
    }

    const cat = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('cat-0158', 'Cat 0158', 'فئة', true) returning id`,
    );
    const prod = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status, warranty_months)
       values ('prod-0158', 'P-0158', 'Produit 0158', 'منتج', $1, 120.000, 'published', 6) returning id`,
      [cat.id],
    );
    prodId = prod.id;
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'SKU-0158', 120.000, true) returning id`,
      [prodId],
    );
    varId = v.id;
    await db.query(`update inventory set available = 10, reserved = 0 where variant_id = $1`, [
      varId,
    ]);
  }, 120_000);

  afterAll(async () => {
    await db?.close();
  });

  it("F-55: quote totals recalculate via trigger, staff sends quote, customer converts in 1 click at quoted price, overdue SLA detected", async () => {
    await act(customerId);
    const req = await one<{ r: { id: string; quote_number: string } }>(
      `select public.request_customer_quote(
         'Client Devis', '+21625111222', 'devis@test.tn', 'Acme TN', 'Tunis', '10 Rue de France', 'Urgent', $1::jsonb
       ) as r`,
      [JSON.stringify([{ variant_id: varId, quantity: 2 }])],
    );

    // Staff edits unit price to 95 DT and discount 10 DT -> subtotal must be 190, total must be 180
    await act(adminId);
    const sent = await one<{
      r: { status: string; subtotal_tnd: number; discount_tnd: number; total_tnd: number };
    }>(`select public.send_customer_quote($1, $2::jsonb, 10.000, current_date + 20) as r`, [
      req.r.id,
      JSON.stringify([
        { variant_id: varId, product_name: "Produit 0158", quantity: 2, unit_price_tnd: 95.0 },
      ]),
    ]);
    expect(sent.r.status).toBe("sent");
    expect(Number(sent.r.subtotal_tnd)).toBe(190);
    expect(Number(sent.r.total_tnd)).toBe(180);

    // Customer converts their own sent quote in 1 click
    await act(customerId);
    const conv = await one<{ r: { order_id: string; total: number; discount_total: number } }>(
      `select public.convert_quote_to_order($1) as r`,
      [req.r.id],
    );
    expect(conv.r.order_id).toBeTruthy();
    // 240 public subtotal - 60 extra discount (190 - 10 = 180) + delivery/stamp
    expect(Number(conv.r.discount_total)).toBe(60);

    // Overdue SLA quote detection
    await act(customerId);
    const oldReq = await one<{ r: { id: string } }>(
      `select public.request_customer_quote(
         'Client Lent', '+21625111333', 'lent@test.tn', null, 'Tunis', '12 Rue de Paris', null, $1::jsonb
       ) as r`,
      [JSON.stringify([{ variant_id: varId, quantity: 1 }])],
    );
    await db.query(
      `update customer_quotes set created_at = now() - interval '48 hours' where id = $1`,
      [oldReq.r.id],
    );
    await act(adminId);
    const overdue = await one<{ r: Array<{ id: string }> }>(
      `select public.get_overdue_quotes() as r`,
    );
    expect(overdue.r.some((q) => q.id === oldReq.r.id)).toBe(true);
  });

  it("F-60: SAV computes under_warranty from order delivery date and records step-by-step history + overdue flag", async () => {
    // Create an order delivered 2 months ago (inside 6-month product warranty)
    await act(customerId);
    const ord = await one<{ r: { order_id: string } }>(
      `select public.create_order(
         _customer_name => 'Client SAV', _phone => '+21625222333', _city => 'Tunis',
         _address => '5 Rue Liberté', _instructions => null, _email => null,
         _items => $1::jsonb
       ) as r`,
      [JSON.stringify([{ variant_id: varId, quantity: 1 }])],
    );
    await db.query(`update orders set delivered_at = now() - interval '2 months' where id = $1`, [
      ord.r.order_id,
    ]);

    const sav1 = await one<{ r: { id: string; ticket_number: string; under_warranty: boolean } }>(
      `select public.create_sav_repair(
         'Client SAV', '+21625222333', 'sav@test.tn', 'Produit 0158', 'Écran ne s''allume plus', $1, $2, 'SN-123'
       ) as r`,
      [ord.r.order_id, prodId],
    );
    expect(sav1.r.under_warranty).toBe(true);

    // Move order delivery date to 10 months ago (outside 6-month warranty)
    await db.query(`update orders set delivered_at = now() - interval '10 months' where id = $1`, [
      ord.r.order_id,
    ]);
    const sav2 = await one<{ r: { under_warranty: boolean } }>(
      `select public.create_sav_repair(
         'Client SAV', '+21625222333', 'sav@test.tn', 'Produit 0158', 'Batterie HS hors garantie', $1, $2, 'SN-124'
       ) as r`,
      [ord.r.order_id, prodId],
    );
    expect(sav2.r.under_warranty).toBe(false);

    // Update status twice as admin and verify step-by-step history + overdue flag
    await act(adminId);
    await db.query(
      `update sav_repairs set status = 'diagnosing', technician_notes = 'Test carte mère' where id = $1`,
      [sav1.r.id],
    );
    await db.query(
      `update sav_repairs set status = 'repairing', target_date = current_date - 2 where id = $1`,
      [sav1.r.id],
    );

    await act(null);
    const tracked = await one<{
      r: { status: string; is_overdue: boolean; events: Array<{ to_status: string }> };
    }>(`select public.track_sav_repair($1, '+21625222333') as r`, [sav1.r.ticket_number]);
    expect(tracked.r.status).toBe("repairing");
    expect(tracked.r.is_overdue).toBe(true);
    expect(tracked.r.events.map((e) => e.to_status)).toEqual([
      "received",
      "diagnosing",
      "repairing",
    ]);
  });

  it("F-58: restocking dispatches back-in-stock alert exactly once (idempotent)", async () => {
    // Zero out stock
    await db.query(`update inventory set available = 0, reserved = 0 where variant_id = $1`, [
      varId,
    ]);

    await act(null);
    await db.query(
      `select public.subscribe_back_in_stock($1, $2, '+21625999888', 'alerte@test.tn', 'fr')`,
      [prodId, varId],
    );

    // Restock 0 -> 5 triggers automatic dispatch
    await db.query(`update inventory set available = 5 where variant_id = $1`, [varId]);

    const alertRow = await one<{ status: string; notified_at: string | null }>(
      `select status, notified_at from back_in_stock_alerts where product_id = $1 and email = 'alerte@test.tn'`,
      [prodId],
    );
    expect(alertRow.status).toBe("notified");
    expect(alertRow.notified_at).toBeTruthy();

    // Restock cycle 0 -> 5 again must NOT create a duplicate dispatch
    await db.query(`update inventory set available = 0 where variant_id = $1`, [varId]);
    await db.query(`update inventory set available = 5 where variant_id = $1`, [varId]);

    const dispatches = await one<{ n: number }>(
      `select count(*)::int as n from back_in_stock_dispatches d
        join back_in_stock_alerts a on a.id = d.alert_id
       where a.product_id = $1 and a.email = 'alerte@test.tn'`,
      [prodId],
    );
    expect(dispatches.n).toBe(1);
  });
});
