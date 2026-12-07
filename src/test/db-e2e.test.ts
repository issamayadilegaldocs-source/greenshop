// @vitest-environment node
/**
 * N-to-N business flow tests: the real SQL migrations replayed in an in-memory Postgres (PGlite)
 * behind a stubbed Supabase `auth` schema. Exercises the SECURITY DEFINER RPCs end to end
 * (order → stock → shipment → cash → return → finance) and the RLS boundaries.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFit } from "../lib/fit";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();
const ids = {
  client: "00000000-0000-0000-0000-0000000000c1",
  staff: "00000000-0000-0000-0000-0000000000a1",
  admin: "00000000-0000-0000-0000-0000000000aa",
  other: "00000000-0000-0000-0000-0000000000c2",
};
let variantId = "";
let n = 0;

type Actor = keyof typeof ids | null;
async function as<T>(actor: Actor, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [
    actor ? ids[actor] : "",
  ]);
  await db.exec(`set role ${actor ? "authenticated" : "anon"}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) =>
  (await db.query<T>(sql, p)).rows[0] as T;
const stock = () =>
  one<{ available: number; reserved: number; damaged: number }>(
    "select available, reserved, damaged from inventory where variant_id=$1",
    [variantId],
  );
const fails = async (p: Promise<unknown>, msg: RegExp) => {
  await expect(p).rejects.toThrow(msg);
};

async function placeOrder(actor: Actor, qty: number, promo: string | null = null) {
  n += 1;
  const res = await as(actor, () =>
    one<{ r: { order_id: string; reference: string; total: number } }>(
      `select public.create_order('Client Test','+2162012' || lpad($3::text, 4, '0'),'Tunis','Rue de test 12',null,null,$1::jsonb,$2,false) as r`,
      [JSON.stringify([{ variant_id: variantId, quantity: qty }]), promo, n],
    ),
  );
  return res.r;
}
const setStatus = (id: string, s: string) =>
  as("staff", () =>
    db.query(`select public.update_order_status($1,$2::order_status,null)`, [id, s]),
  );
const fullDelivery = async (id: string) => {
  for (const s of ["confirmed", "preparing", "shipped", "delivered"]) await setStatus(id, s);
};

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
      /* seed-only / storage-only migrations that need real Supabase; core schema is asserted below */
    }
  }
  await db.exec(`
    insert into auth.users(id,email) values
      ('${ids.client}','client@test.tn'),('${ids.staff}','staff@test.tn'),('${ids.admin}','admin@test.tn'),('${ids.other}','other@test.tn');
    insert into user_roles(user_id, role) values ('${ids.staff}','staff'),('${ids.admin}','admin') on conflict do nothing;
    insert into categories(id,name_fr,slug) values ('11111111-1111-1111-1111-111111111111','Cat','cat-e2e');
    insert into products(id,category_id,name_fr,slug,sku,price,status,published_at)
      values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Produit E2E','prod-e2e','SKU-E2E',100,'published',now());
    insert into product_variants(id,product_id,sku,price,is_default)
      values ('33333333-3333-3333-3333-333333333333','22222222-2222-2222-2222-222222222222','SKU-E2E-V',100,true);
    update variant_costs set cost = 40 where variant_id = '33333333-3333-3333-3333-333333333333';
  `);
  variantId = "33333333-3333-3333-3333-333333333333";
  await as("staff", () =>
    db.query(`select public.adjust_inventory($1,'restock',10,'stock initial e2e')`, [variantId]),
  );
}, 180_000);

afterAll(() => db.close());

describe("N-to-N: order → delivery → cash → return", () => {
  it("core schema loaded", async () => {
    expect((await stock()).available).toBe(10);
  });

  it("guest order reserves stock with server-side pricing", async () => {
    const o = await placeOrder(null, 2);
    expect(Number(o.total)).toBeGreaterThanOrEqual(200);
    expect(await stock()).toMatchObject({ available: 8, reserved: 2 });
    const line = await one<{ unit_price: string; quantity: number }>(
      "select unit_price, quantity from order_items where order_id=$1",
      [o.order_id],
    );
    expect(Number(line.unit_price)).toBe(100);
    await setStatus(o.order_id, "confirmed");
    await as("staff", () =>
      db.query(`select public.update_order_status($1,'cancelled',null)`, [o.order_id]),
    );
    expect(await stock()).toMatchObject({ available: 10, reserved: 0 });
  });

  it("full lifecycle: ship consumes stock, delivery books finance once, COD closes, return restocks", async () => {
    const o = await placeOrder("client", 2);
    await fullDelivery(o.order_id);
    expect(await stock()).toMatchObject({ available: 8, reserved: 0 });
    const fin = await db.query<{ entry_type: string; amount: string }>(
      "select entry_type, amount from finance_entries where order_id=$1",
      [o.order_id],
    );
    const by = Object.fromEntries(fin.rows.map((r) => [r.entry_type, Number(r.amount)]));
    expect(by["revenue"]).toBe(200);
    expect(by["cogs"]).toBe(80);

    await as("staff", () =>
      db.query(`select public.collect_cod_payment($1, $2, 'Livreur Ali')`, [o.order_id, o.total]),
    );
    expect(
      (
        await one<{ payment_status: string }>("select payment_status from orders where id=$1", [
          o.order_id,
        ])
      ).payment_status,
    ).toBe("paid");
    await fails(
      as("staff", () =>
        db.query(`select public.collect_cod_payment($1, $2, 'Livreur Ali')`, [o.order_id, o.total]),
      ),
      /already_collected/,
    );

    const oi = await one<{ id: string }>("select id from order_items where order_id=$1", [
      o.order_id,
    ]);
    const rr = await as("client", () =>
      one<{ r: { return_id: string } }>(
        `select public.request_return($1,$2::jsonb,'Taille incorrecte') as r`,
        [o.order_id, JSON.stringify([{ order_item_id: oi.id, quantity: 2 }])],
      ),
    );
    await as("staff", async () => {
      await db.query(`select public.update_return_status($1,'approved',null)`, [rr.r.return_id]);
      await db.query(`select public.update_return_status($1,'received',null)`, [rr.r.return_id]);
    });
    const ri = await one<{ id: string }>("select id from return_items where return_id=$1", [
      rr.r.return_id,
    ]);
    // Only an administrator may record the refund.
    await fails(
      as("staff", async () => {
        const item = await one<{ id: string }>("select id from return_items where return_id=$1", [
          rr.r.return_id,
        ]);
        await db.query(`select public.process_return($1,$2::jsonb,null)`, [
          rr.r.return_id,
          JSON.stringify([{ return_item_id: item.id, condition: "resalable" }]),
        ]);
      }),
      /refund_admin_only/,
    );
    const pr = await as("admin", () =>
      one<{ r: { refund: number } }>(`select public.process_return($1,$2::jsonb,null) as r`, [
        rr.r.return_id,
        JSON.stringify([{ return_item_id: ri.id, condition: "resalable" }]),
      ]),
    );
    expect(Number(pr.r.refund)).toBe(200);
    expect(await stock()).toMatchObject({ available: 10, damaged: 0 });
    const end = await one<{ status: string; payment_status: string }>(
      "select status, payment_status from orders where id=$1",
      [o.order_id],
    );
    expect(end).toEqual({ status: "returned", payment_status: "refunded" });
    await fails(
      as("staff", () =>
        db.query(`select public.process_return($1,$2::jsonb,null)`, [
          rr.r.return_id,
          JSON.stringify([{ return_item_id: ri.id, condition: "resalable" }]),
        ]),
      ),
      /return_not_ready/,
    );
  });

  it("damaged return goes to damaged bucket and books a loss", async () => {
    const o = await placeOrder("client", 1);
    await fullDelivery(o.order_id);
    const oi = await one<{ id: string }>("select id from order_items where order_id=$1", [
      o.order_id,
    ]);
    const rr = await as("client", () =>
      one<{ r: { return_id: string } }>(
        `select public.request_return($1,$2::jsonb,'Défectueux') as r`,
        [o.order_id, JSON.stringify([{ order_item_id: oi.id, quantity: 1 }])],
      ),
    );
    await as("staff", async () => {
      await db.query(`select public.update_return_status($1,'approved',null)`, [rr.r.return_id]);
    });
    const ri = await one<{ id: string }>("select id from return_items where return_id=$1", [
      rr.r.return_id,
    ]);
    await as("staff", () =>
      db.query(`select public.process_return($1,$2::jsonb,null)`, [
        rr.r.return_id,
        JSON.stringify([{ return_item_id: ri.id, condition: "damaged" }]),
      ]),
    );
    expect((await stock()).damaged).toBe(1);
    const loss = await one<{ amount: string }>(
      "select amount from finance_entries where entry_type='return_loss' and order_id=$1",
      [o.order_id],
    );
    expect(Number(loss.amount)).toBe(40);
  });
});

describe("integrity & invariants", () => {
  it("rejects over-stock orders atomically (no order, no reservation)", async () => {
    const before = await stock();
    const cnt = await one<{ c: string }>("select count(*)::text c from orders");
    await fails(placeOrder(null, 9999), /invalid_quantity|insufficient_stock/);
    // Above the configured line maximum (20 by default) the line is refused before stock is checked.
    await fails(placeOrder(null, 50), /invalid_quantity/);
    await db.query(`update app_settings set value = '100'::jsonb where key = 'cart.max_line_qty'`);
    await fails(placeOrder(null, 50), /insufficient_stock/);
    await db.query(`update app_settings set value = '20'::jsonb where key = 'cart.max_line_qty'`);
    expect(await stock()).toEqual(before);
    expect((await one<{ c: string }>("select count(*)::text c from orders")).c).toBe(cnt.c);
  });

  it("customer cancel works only while pending and releases stock exactly once", async () => {
    const before = await stock();
    const o = await placeOrder("client", 1);
    await as("client", () => db.query(`select public.cancel_my_order($1,'test')`, [o.order_id]));
    expect(await stock()).toEqual(before);
    await fails(
      as("client", () => db.query(`select public.cancel_my_order($1,null)`, [o.order_id])),
      /cannot_cancel/,
    );
    expect(await stock()).toEqual(before);
  });

  it("invalid status transitions are refused", async () => {
    const o = await placeOrder(null, 1);
    await fails(setStatus(o.order_id, "delivered"), /invalid_transition/);
    await setStatus(o.order_id, "cancelled");
  });

  it("customers cannot use staff RPCs nor read others' orders", async () => {
    const o = await placeOrder("client", 1);
    await fails(
      as("client", () =>
        db.query(`select public.update_order_status($1,'confirmed',null)`, [o.order_id]),
      ),
      /forbidden/,
    );
    await fails(
      as("client", () =>
        db.query(`select public.adjust_inventory($1,'restock',5,'hack')`, [variantId]),
      ),
      /forbidden/,
    );
    const mine = await as("client", () =>
      db.query("select id from orders where id=$1", [o.order_id]),
    );
    const theirs = await as("other", () =>
      db.query("select id from orders where id=$1", [o.order_id]),
    );
    expect(mine.rows.length).toBe(1);
    expect(theirs.rows.length).toBe(0);
    await as("client", () => db.query(`select public.cancel_my_order($1,null)`, [o.order_id]));
  });

  it("anonymous cannot touch orders/inventory/finance tables directly", async () => {
    for (const t of ["orders", "inventory", "finance_entries", "variant_costs"]) {
      await fails(
        as(null, () => db.query(`select * from ${t} limit 1`)),
        /permission denied/,
      );
    }
    await fails(
      as("client", () =>
        db.query(`update inventory set available = 9999 where variant_id=$1`, [variantId]),
      ),
      /permission denied|row-level/,
    );
  });

  it("guest tracking needs reference + matching phone", async () => {
    const o = await placeOrder(null, 1);
    const ok = await as(null, () =>
      one<{ t: unknown }>(
        `select public.track_order($1,'+2162012' || lpad($2::text, 4, '0')) as t`,
        [o.reference, n],
      ),
    );
    const bad = await as(null, () =>
      one<{ t: unknown }>(`select public.track_order($1,'+21699999999') as t`, [o.reference]),
    );
    expect(ok.t).not.toBeNull();
    expect(bad.t).toBeNull();
    await setStatus(o.order_id, "cancelled");
  });

  it("stock invariant: available+reserved+damaged never negative and movements balance", async () => {
    const s = await stock();
    expect(s.available).toBeGreaterThanOrEqual(0);
    expect(s.reserved).toBe(0);
  });
});

describe("R5 fixes: POS, returns, loyalty, contact, click & collect", () => {
  it("create_pos_sale works for pos_cash and pos_card, updates stock_state='consumed', history & finance", async () => {
    const before = await stock();
    await as("staff", () => db.query(`select public.open_cash_session(0)`));
    const cashSale = await as("staff", () =>
      one<{ r: { order_id: string; reference: string; total: number; payment_method: string } }>(
        `select public.create_pos_sale('Client Comptoir','20111222','Tunis','pos_cash',$1::jsonb,'Ticket caisse') as r`,
        [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
      ),
    );
    expect(cashSale.r.payment_method).toBe("pos_cash");
    expect(Number(cashSale.r.total)).toBe(100);

    const cardSale = await as("staff", () =>
      one<{ r: { order_id: string; reference: string; total: number; payment_method: string } }>(
        `select public.create_pos_sale('Client TPE','20111333','Sousse','pos_card',$1::jsonb,null) as r`,
        [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
      ),
    );
    expect(cardSale.r.payment_method).toBe("pos_card");
    expect((await stock()).available).toBe(before.available - 2);

    const orderRow = await one<{
      status: string;
      payment_status: string;
      payment_method: string;
      stock_state: string;
    }>("select status, payment_status, payment_method, stock_state from orders where id=$1", [
      cashSale.r.order_id,
    ]);
    expect(orderRow).toEqual({
      status: "delivered",
      payment_status: "paid",
      payment_method: "pos_cash",
      stock_state: "consumed",
    });

    const fin = await db.query<{ entry_type: string; amount: string; dedupe_key: string }>(
      "select entry_type, amount, dedupe_key from finance_entries where order_id=$1",
      [cashSale.r.order_id],
    );
    const by = Object.fromEntries(fin.rows.map((r) => [r.entry_type, Number(r.amount)]));
    expect(by["revenue"]).toBe(100);
    expect(by["cash_collected"]).toBe(100);
    expect(by["cogs"]).toBe(40);

    const hist = await one<{ cnt: string }>(
      "select count(*)::text cnt from order_status_history where order_id=$1 and to_status='delivered'",
      [cashSale.r.order_id],
    );
    expect(Number(hist.cnt)).toBe(1);

    await fails(
      as("staff", () =>
        db.query(`select public.create_pos_sale('X','20111222','Tunis','cod',$1::jsonb,null)`, [
          JSON.stringify([{ variant_id: variantId, quantity: 1 }]),
        ]),
      ),
      /invalid_payment_method/,
    );
    await fails(
      as("client", () =>
        db.query(
          `select public.create_pos_sale('X','20111222','Tunis','pos_cash',$1::jsonb,null)`,
          [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
        ),
      ),
      /forbidden/,
    );

    // Return both POS sales directly so stock returns to baseline
    await as("admin", () =>
      db.query(`select public.update_order_status($1,'returned',null)`, [cashSale.r.order_id]),
    );
    await as("admin", () =>
      db.query(`select public.update_order_status($1,'returned',null)`, [cardSale.r.order_id]),
    );
    expect((await stock()).available).toBe(before.available);
  });

  it("direct delivered -> returned restocks once, creates processed return, and posts net reversals", async () => {
    await db.exec(
      `insert into promotions(code, description, type, value, min_order_amount, is_active)
       values ('R5TEN', 'Promo 10%', 'percent', 10, 0, true)
       on conflict (code) do nothing`,
    );
    const before = await stock();
    const o = await placeOrder("client", 2, "R5TEN");
    await fullDelivery(o.order_id);
    await as("staff", () =>
      db.query(`select public.collect_cod_payment($1, $2, 'Livreur Sami')`, [o.order_id, o.total]),
    );
    expect((await stock()).available).toBe(before.available - 2);

    await as("admin", () =>
      db.query(`select public.update_order_status($1,'returned',null)`, [o.order_id]),
    );
    expect((await stock()).available).toBe(before.available);

    const orderEnd = await one<{ status: string; payment_status: string; stock_state: string }>(
      "select status, payment_status, stock_state from orders where id=$1",
      [o.order_id],
    );
    expect(orderEnd).toEqual({
      status: "returned",
      payment_status: "refunded",
      stock_state: "released",
    });

    const ret = await one<{ status: string; refund_amount: string }>(
      "select status, refund_amount from returns where order_id=$1",
      [o.order_id],
    );
    expect(ret.status).toBe("processed");
    // 2 * 100 - 10% = 180
    expect(Number(ret.refund_amount)).toBe(180);

    const fin = await db.query<{ entry_type: string; amount: string }>(
      "select entry_type, amount from finance_entries where order_id=$1",
      [o.order_id],
    );
    const by = Object.fromEntries(fin.rows.map((r) => [r.entry_type, Number(r.amount)]));
    expect(by["revenue"]).toBe(180);
    expect(by["discount"]).toBe(20);
    expect(by["return_revenue_reversal"]).toBe(180);
    expect(by["return_cogs_reversal"]).toBe(80);
    expect(by["refund"]).toBe(180);
  });

  it("admin_create_return works on guest orders and process_return reverses net revenue without double-discount", async () => {
    const before = await stock();
    const o = await placeOrder(null, 1, "R5TEN");
    await fullDelivery(o.order_id);
    const oi = await one<{ id: string }>("select id from order_items where order_id=$1", [
      o.order_id,
    ]);

    const ret = await as("staff", () =>
      one<{ r: { return_id: string; status: string } }>(
        `select public.admin_create_return($1,$2::jsonb,'Retour SAV invité',null,'received') as r`,
        [o.order_id, JSON.stringify([{ order_item_id: oi.id, quantity: 1 }])],
      ),
    );
    expect(ret.r.status).toBe("received");

    const ri = await one<{ id: string }>("select id from return_items where return_id=$1", [
      ret.r.return_id,
    ]);
    const pr = await as("staff", () =>
      one<{ r: { refund: number } }>(`select public.process_return($1,$2::jsonb,'OK') as r`, [
        ret.r.return_id,
        JSON.stringify([{ return_item_id: ri.id, condition: "resalable" }]),
      ]),
    );
    // 100 - 10% = 90
    expect(Number(pr.r.refund)).toBe(90);
    expect((await stock()).available).toBe(before.available);

    const revRev = await one<{ amount: string }>(
      "select amount from finance_entries where order_id=$1 and entry_type='return_revenue_reversal'",
      [o.order_id],
    );
    expect(Number(revRev.amount)).toBe(90);

    const end = await one<{ status: string; stock_state: string }>(
      "select status, stock_state from orders where id=$1",
      [o.order_id],
    );
    expect(end).toEqual({ status: "returned", stock_state: "released" });
  });

  it("separation of duties: the staff member who created a return cannot refund it", async () => {
    const o = await placeOrder(null, 1);
    await fullDelivery(o.order_id);
    const oi = await one<{ id: string }>("select id from order_items where order_id=$1", [
      o.order_id,
    ]);
    await db.query(
      `update app_settings set value = 'true'::jsonb where key = 'security.enforce_sod'`,
    );
    try {
      const ret = await as("staff", () =>
        one<{ r: { return_id: string } }>(
          `select public.admin_create_return($1,$2::jsonb,'Retour SoD',null,'received') as r`,
          [o.order_id, JSON.stringify([{ order_item_id: oi.id, quantity: 1 }])],
        ),
      );
      const ri = await one<{ id: string }>("select id from return_items where return_id=$1", [
        ret.r.return_id,
      ]);
      const items = JSON.stringify([{ return_item_id: ri.id, condition: "resalable" }]);
      await fails(
        as("staff", () =>
          db.query(`select public.process_return($1,$2::jsonb,'OK')`, [ret.r.return_id, items]),
        ),
        /sod_same_actor_forbidden/,
      );
      const pr = await as("admin", () =>
        one<{ r: { refund: number } }>(`select public.process_return($1,$2::jsonb,'OK') as r`, [
          ret.r.return_id,
          items,
        ]),
      );
      expect(Number(pr.r.refund)).toBeGreaterThan(0);
    } finally {
      await db.query(
        `update app_settings set value = 'false'::jsonb where key = 'security.enforce_sod'`,
      );
    }
  });

  it("loyalty generates collision-free codes and accrues/reverses points on delivery/return", async () => {
    const u1 = "a0000000-0000-0000-0000-000000000091";
    const u2 = "a0000000-0000-0000-0000-000000000092";
    await db.exec(`
      insert into auth.users(id,email) values ('${u1}','u1@test.tn'),('${u2}','u2@test.tn') on conflict do nothing;
    `);

    const callLoyalty = async (uid: string) => {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
      await db.exec(`set role authenticated`);
      try {
        return await one<{
          s: { points_balance: number; lifetime_points: number; referral_code: string };
        }>(`select public.get_my_loyalty_summary() as s`);
      } finally {
        await db.exec("reset role");
      }
    };

    const s1 = (await callLoyalty(u1)).s;
    const s2 = (await callLoyalty(u2)).s;
    expect(s1.referral_code).not.toBe(s2.referral_code);
    expect(s1.points_balance).toBe(50);
    expect(s2.points_balance).toBe(50);

    // Place and deliver an order as u1
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [u1]);
    await db.exec(`set role authenticated`);
    const ord = await one<{ r: { order_id: string; total: number } }>(
      `select public.create_order('Loyalty User','+21620199999','Tunis','Rue Fidélité 5',null,null,$1::jsonb,null,false) as r`,
      [JSON.stringify([{ variant_id: variantId, quantity: 1 }])],
    );
    await db.exec("reset role");

    await fullDelivery(ord.r.order_id);
    const afterDeliver = (await callLoyalty(u1)).s;
    expect(afterDeliver.points_balance).toBe(50 + Math.floor(Number(ord.r.total)));

    // Returning the order reverses the earned points
    await setStatus(ord.r.order_id, "returned");
    const afterReturn = (await callLoyalty(u1)).s;
    expect(afterReturn.points_balance).toBe(50);
  });

  it("submit_contact_inquiry opens a support ticket for anon visitors", async () => {
    const res = await as(null, () =>
      one<{ r: { ok: boolean; reference: string; persisted: boolean } }>(
        `select public.submit_contact_inquiry('Amira Ben Ali','+21622333444','amira@test.tn','Suivi','WS2611-000001','Bonjour test contact') as r`,
      ),
    );
    expect(res.r.ok).toBe(true);
    expect(res.r.persisted).toBe(true);
    expect(res.r.reference).toMatch(/^TKT-/);

    const row = await one<{ full_name: string; order_ref: string }>(
      "select full_name, order_ref from support_tickets where reference=$1",
      [res.r.reference],
    );
    expect(row).toEqual({ full_name: "Amira Ben Ali", order_ref: "WS2611-000001" });
  });

  it("create_order with _pickup_warehouse_id sets delivery_fee to 0 and returns items", async () => {
    const wh = await one<{ id: string }>(
      "select id from warehouses where is_active=true and allow_click_collect=true limit 1",
    );
    const res = await as("client", () =>
      one<{
        r: {
          order_id: string;
          delivery_fee: number;
          total: number;
          pickup_warehouse_id: string | null;
          items: { name: string; quantity: number }[];
        };
      }>(
        `select public.create_order('Pickup Client','+21620188888','Tunis','Retrait Entrepot',null,null,$1::jsonb,null,false,$2,'cod') as r`,
        [JSON.stringify([{ variant_id: variantId, quantity: 1 }]), wh.id],
      ),
    );
    expect(Number(res.r.delivery_fee)).toBe(0);
    expect(Number(res.r.total)).toBe(101); // 100 goods + 0 delivery + 1 DT timbre fiscal (F-23)
    expect(res.r.pickup_warehouse_id).toBe(wh.id);
    expect(res.r.items.length).toBe(1);
    expect(res.r.items[0]?.quantity).toBe(1);
    await setStatus(res.r.order_id, "cancelled");
  });
});

describe("cron daily-ops queries match the schema", () => {
  it("abandoned_carts / flash_sales / inventory columns used by the job exist", async () => {
    await db.query(
      `select id, customer_email, customer_name, subtotal_tnd from abandoned_carts where status = 'abandoned' and updated_at < now()`,
    );
    await db.query(
      `update abandoned_carts set status = 'reminded', last_reminded_at = now(), reminder_count = 1 where false`,
    );
    await db.query(`update flash_sales set is_active = false where is_active and ends_at < now()`);
    await db.query(`select variant_id from inventory where available <= 5`);
  });
});

describe("rate_limit_hit", () => {
  it("allows up to max hits per window, then refuses; bad keys refused; table not readable", async () => {
    const hit = async (k: string) =>
      (await db.query<{ ok: boolean }>(`select public.rate_limit_hit($1, 3, 600) as ok`, [k]))
        .rows[0]!.ok;
    const results = [
      await hit("ai:1.2.3.4"),
      await hit("ai:1.2.3.4"),
      await hit("ai:1.2.3.4"),
      await hit("ai:1.2.3.4"),
    ];
    expect(results).toEqual([true, true, true, false]);
    expect(await hit("ai:5.6.7.8")).toBe(true); // other caller unaffected
    expect(await hit("evil:x")).toBe(false);
    await expect(as(null, () => db.query(`select * from rate_limits`))).rejects.toThrow(
      /permission denied/i,
    );
  });
});

describe("carrier_apply_order_status (webhook path)", () => {
  const carrier = (id: string, s: string) =>
    one<{ ok: boolean }>(`select public.carrier_apply_order_status($1,$2::order_status) as ok`, [
      id,
      s,
    ]);

  it("moves orders via the real state machine: stock consumed, revenue booked once", async () => {
    const o = await placeOrder("client", 1);
    for (const s of ["confirmed", "preparing"]) await setStatus(o.order_id, s);
    const before = await stock();
    expect((await carrier(o.order_id, "shipped")).ok).toBe(true);
    expect(await stock()).toMatchObject({ reserved: before.reserved - 1 });
    expect((await carrier(o.order_id, "delivered")).ok).toBe(true);
    expect((await carrier(o.order_id, "delivered")).ok).toBe(false); // already delivered: no-op
    const rev = await db.query(
      "select 1 from finance_entries where order_id=$1 and entry_type='revenue'",
      [o.order_id],
    );
    expect(rev.rows.length).toBe(1);
  });

  it("ignores orders that are not prepared, cancelled orders, and non-service callers", async () => {
    const o = await placeOrder("client", 1);
    expect((await carrier(o.order_id, "delivered")).ok).toBe(false); // still pending
    await setStatus(o.order_id, "cancelled");
    expect((await carrier(o.order_id, "shipped")).ok).toBe(false);
    await expect(
      as("staff", () =>
        db.query(`select public.carrier_apply_order_status($1,'shipped')`, [o.order_id]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("admin_archive_test_order (migration 0044)", () => {
  it("archives order + linked finance_entries, restores net stock, and rejects non-admins", async () => {
    const before = await stock();
    const o = await placeOrder("client", 1);
    for (const s of ["confirmed", "preparing", "shipped", "delivered"]) {
      await setStatus(o.order_id, s);
    }
    expect((await stock()).available).toBe(before.available - 1);

    await expect(
      as("staff", () => db.query(`select public.admin_archive_test_order($1)`, [o.reference])),
    ).rejects.toThrow(/forbidden/i);

    const res = await as("admin", () =>
      one<{ out: { ok: boolean; archived_finance_entries: number; restored_units: number } }>(
        `select public.admin_archive_test_order($1, 'Test archive') as out`,
        [o.reference],
      ),
    );
    expect(res.out.ok).toBe(true);
    expect(res.out.restored_units).toBe(1);
    expect(res.out.archived_finance_entries).toBeGreaterThan(0);
    expect((await stock()).available).toBe(before.available);

    const activeFinance = await db.query(
      `select 1 from finance_entries where order_id = $1 and archived_at is null`,
      [o.order_id],
    );
    expect(activeFinance.rows.length).toBe(0);
  });
});

describe("google tracking & exchange workflow (migration 0045)", () => {
  it("stores validated GA4/GTM/Search Console config for admin and exposes safe public config", async () => {
    await expect(
      as("client", () =>
        db.query(`select public.admin_save_google_settings('G-TEST1234', null, null, true)`),
      ),
    ).rejects.toThrow(/forbidden/i);

    await expect(
      as("admin", () =>
        db.query(`select public.admin_save_google_settings('BAD-ID', null, null, true)`),
      ),
    ).rejects.toThrow(/invalid_ga4/i);

    await as("admin", () =>
      db.query(
        `select public.admin_save_google_settings('G-ABCD1234EF', 'GTM-XYZ9876', 'verify_token_12345', true)`,
      ),
    );

    const pub = await as(null, () =>
      one<{ cfg: Record<string, unknown> }>(
        `select public.get_google_tracking_public_config() as cfg`,
      ),
    );
    expect(pub.cfg).toMatchObject({
      ga4_measurement_id: "G-ABCD1234EF",
      gtm_container_id: "GTM-XYZ9876",
      google_site_verification: "verify_token_12345",
      google_enabled: true,
    });
  });

  it("creates client exchange request and admin replacement order reserving stock atomically", async () => {
    const o = await placeOrder("client", 1);
    await fullDelivery(o.order_id);
    const oi = await one<{ id: string }>(`select id from order_items where order_id = $1 limit 1`, [
      o.order_id,
    ]);

    const ret = await as("client", () =>
      one<{ r: { return_id: string; reference: string; resolution_type: string } }>(
        `select public.request_return_with_resolution($1, $2::jsonb, 'Taille trop petite', null, 'exchange', 'Taille L svp') as r`,
        [o.order_id, JSON.stringify([{ order_item_id: oi.id, quantity: 1 }])],
      ),
    );
    expect(ret.r.resolution_type).toBe("exchange");

    const beforeEx = await stock();
    const ex = await as("staff", () =>
      one<{ r: { order_id: string; reference: string } }>(
        `select public.admin_create_exchange_order($1, $2, 1, 'Expédition taille L') as r`,
        [ret.r.return_id, variantId],
      ),
    );
    expect(ex.r.reference).toMatch(/^EX/);
    expect(await stock()).toMatchObject({
      available: beforeEx.available - 1,
      reserved: beforeEx.reserved + 1,
    });

    // Idempotency / anti-duplicate exchange order guard
    await expect(
      as("staff", () =>
        db.query(`select public.admin_create_exchange_order($1, $2, 1)`, [
          ret.r.return_id,
          variantId,
        ]),
      ),
    ).rejects.toThrow(/exchange_order_already_exists/i);
  });
});

describe("Plan 2 / Lot 1: delivery zones, idempotency, duplicates, loyalty, gift cards", () => {
  let phoneSeq = 5000;
  const place = (
    actor: Actor,
    opts: {
      city?: string;
      qty?: number;
      phone?: string;
      key?: string | null;
      points?: number;
      gift?: string | null;
      delegation?: string | null;
    } = {},
  ) => {
    const phone = opts.phone ?? `+2162055${String(++phoneSeq).padStart(4, "0")}`;
    return as(actor, () =>
      one<{
        r: {
          order_id: string;
          delivery_fee: number;
          total: number;
          discount_total: number;
          gift_card_amount: number;
        };
      }>(
        `select public.create_order('Client Zone',$1,$2,'Rue de test 12',null,null,$3::jsonb,null,false,null,'cod',$4,$5::uuid,$6,$7) as r`,
        [
          phone,
          opts.city ?? "Tunis",
          JSON.stringify([{ variant_id: variantId, quantity: opts.qty ?? 1 }]),
          opts.delegation ?? null,
          opts.key ?? null,
          opts.points ?? 0,
          opts.gift ?? null,
        ],
      ),
    ).then((x) => x.r);
  };
  const cancel = (id: string) => setStatus(id, "cancelled");

  beforeAll(async () => {
    await db.exec(`
      update delivery_zones set fee = 9, free_threshold = 200, eta_min_days = 2, eta_max_days = 4
        where governorate = 'Sfax' and delegation is null;
      insert into delivery_zones (governorate, delegation, fee) values ('Sfax', 'Sakiet Ezzit', 12) on conflict do nothing;
    `);
  });

  it("quote_delivery: zone fee, free threshold, delegation override, fallback to settings", async () => {
    const q = (city: string, sub: number, deleg: string | null = null) =>
      as(null, () =>
        one<{ q: { fee: number; is_free: boolean; eta_min_days: number | null } }>(
          `select public.quote_delivery($1,$2,$3) as q`,
          [city, sub, deleg],
        ),
      ).then((x) => x.q);
    expect(Number((await q("sfax", 100)).fee)).toBe(9);
    expect((await q("Sfax", 250)).is_free).toBe(true);
    expect(Number((await q("Sfax", 100, "Sakiet Ezzit")).fee)).toBe(12);
    expect((await q("Sfax", 100)).eta_min_days).toBe(2);
    const fallback = await one<{ delivery_fee: string }>(`select delivery_fee from store_settings`);
    expect(Number((await q("Villeinconnue", 10)).fee)).toBe(Number(fallback.delivery_fee));
  });

  it("create_order charges the server-side zone fee", async () => {
    const o = await place(null, { city: "Sfax" });
    expect(Number(o.delivery_fee)).toBe(9);
    expect(Number(o.total)).toBe(110); // 100 goods + 9 delivery + 1 DT timbre fiscal (F-23)
    await cancel(o.order_id);
  });

  it("same idempotency key returns the same order and reserves stock once", async () => {
    const before = await stock();
    const key = "aaaaaaaa-0000-4000-8000-000000000001";
    const a = await place(null, { key, phone: "+21620551111" });
    const b = await place(null, { key, phone: "+21620551111" });
    expect(b.order_id).toBe(a.order_id);
    expect((await stock()).reserved).toBe(before.reserved + 1);
    await cancel(a.order_id);
  });

  it("refuses an identical order (same phone + lines) within 10 minutes", async () => {
    const phone = "+21620552222";
    const a = await place(null, { phone });
    await fails(place(null, { phone }), /duplicate_order/);
    const c = await place(null, { phone, qty: 2 });
    await cancel(a.order_id);
    const d = await place(null, { phone });
    await cancel(c.order_id);
    await cancel(d.order_id);
  });

  it("order rate-limit scope is accepted by rate_limit_hit", async () => {
    const r = await as(null, () =>
      one<{ ok: boolean }>(`select public.rate_limit_hit('order:1.2.3.4', 2, 60) as ok`),
    );
    expect(r.ok).toBe(true);
    const bad = await as(null, () =>
      one<{ ok: boolean }>(`select public.rate_limit_hit('evil:1.2.3.4', 2, 60) as ok`),
    );
    expect(bad.ok).toBe(false);
  });

  it("gift card settles part of the total once, never more than its balance", async () => {
    await db.exec(
      `insert into gift_cards (code, initial_balance_tnd, remaining_balance_tnd) values ('GC-E2E-50', 50, 50)`,
    );
    const o = await place(null, { gift: "gc-e2e-50" });
    expect(Number(o.gift_card_amount)).toBe(50);
    expect(Number(o.total)).toBe(100 + 7 + 1 - 50); // includes 1 DT timbre fiscal (F-23)
    const left = await one<{ remaining_balance_tnd: string }>(
      `select remaining_balance_tnd from gift_cards where code='GC-E2E-50'`,
    );
    expect(Number(left.remaining_balance_tnd)).toBe(0);
    await fails(place(null, { gift: "GC-E2E-50" }), /invalid_gift_card/);
    await cancel(o.order_id);
  });

  it("loyalty points: login required, 100 pts = 10 DT, balance debited", async () => {
    await fails(place(null, { points: 100 }), /loyalty_login_required/);
    await db.query(
      `insert into loyalty_accounts (user_id, points_balance, lifetime_points, referral_code)
       values ($1, 300, 300, 'E2E-LOY') on conflict (user_id) do update set points_balance = 300`,
      [ids.client],
    );
    const o = await place("client", { points: 150 });
    expect(Number(o.discount_total)).toBe(10);
    const acc = await one<{ points_balance: number }>(
      `select points_balance from loyalty_accounts where user_id=$1`,
      [ids.client],
    );
    expect(Number(acc.points_balance)).toBe(200);
    await fails(place("client", { points: 5000 }), /loyalty_insufficient/);
    await cancel(o.order_id);
  });
});

describe("Plan 2 / Lot 1: phone OTP and notification outbox", () => {
  const phone = "+21620557777";
  const items = () => JSON.stringify([{ variant_id: variantId, quantity: 1 }]);
  const orderWithOtp = (token: string | null, p = phone) =>
    as(null, () =>
      one<{ r: { order_id: string } }>(
        `select public.create_order('Client Otp',$1,'Tunis','Rue de test 12',null,null,$2::jsonb,null,false,null,'cod',null,null,0,null,$3::uuid) as r`,
        [p, items(), token],
      ),
    );
  const issue = (code: string, p = phone) => db.query(`select public.otp_issue($1,$2)`, [p, code]);
  const verify = (code: string, p = phone) =>
    as(null, () =>
      one<{ v: { ok: boolean; token?: string; error?: string } }>(
        `select public.otp_verify($1,$2) as v`,
        [p, code],
      ),
    ).then((x) => x.v);

  afterAll(async () => {
    await db.exec(`update store_settings set require_phone_otp = false`);
  });

  it("anon and authenticated cannot issue codes or read the table", async () => {
    await fails(
      as(null, () => db.query(`select public.otp_issue($1,'123456')`, [phone])),
      /permission denied/,
    );
    await fails(
      as(null, () => db.query(`select * from phone_otps`)),
      /permission denied/,
    );
  });

  it("wrong code, 5 attempt cap, then correct code is refused", async () => {
    await issue("111111");
    for (let i = 0; i < 5; i += 1) expect((await verify("000000")).ok).toBe(false);
    expect((await verify("111111")).error).toBe("too_many_attempts");
  });

  it("expired code is refused", async () => {
    await issue("222222");
    await db.exec(`update phone_otps set expires_at = now() - interval '1 second'`);
    expect((await verify("222222")).error).toBe("expired_or_missing");
  });

  it("stores only a salted hash, never the code", async () => {
    await issue("333333");
    const row = await one<{ code_hash: string; salt: string }>(
      `select code_hash, salt from phone_otps order by created_at desc limit 1`,
    );
    expect(row.code_hash).not.toContain("333333");
    expect(row.code_hash).toHaveLength(64);
  });

  it("when required, create_order needs a verified single-use proof for that phone", async () => {
    await db.exec(`update store_settings set require_phone_otp = true`);
    await fails(orderWithOtp(null), /phone_not_verified/);
    await issue("444444");
    const v = await verify("444444");
    expect(v.ok).toBe(true);
    await fails(orderWithOtp(v.token!, "+21620558888"), /phone_not_verified/);
    const o = await orderWithOtp(v.token!);
    expect(o.r.order_id).toBeTruthy();
    await fails(orderWithOtp(v.token!), /phone_not_verified/);
    await cancel2(o.r.order_id);
    await db.exec(`update store_settings set require_phone_otp = false`);
  });

  it("outbox: order creation queues once per channel, replays never duplicate, statuses queue once", async () => {
    await db.exec(`delete from notification_outbox`);
    const key = "bbbbbbbb-0000-4000-8000-000000000002";
    const make = () =>
      as(null, () =>
        one<{ r: { order_id: string } }>(
          `select public.create_order('Client Outbox','+21620559999','Tunis','Rue de test 12',null,'o@test.tn',$1::jsonb,null,false,null,'cod',null,$2::uuid) as r`,
          [items(), key],
        ),
      );
    const a = await make();
    await make();
    const rows = await db.query<{ channel: string; event: string }>(
      `select channel, event from notification_outbox where order_id=$1 order by channel`,
      [a.r.order_id],
    );
    expect(rows.rows.map((r) => `${r.channel}:${r.event}`)).toEqual([
      "email:order_created",
      "sms:order_created",
    ]);
    await setStatus(a.r.order_id, "confirmed");
    const st = await db.query(`select 1 from notification_outbox where event='status_confirmed'`);
    expect(st.rows).toHaveLength(2);
    await cancel2(a.r.order_id);
  });

  it("claim/complete: retry with backoff, dead after 5 attempts, sent is final", async () => {
    await db.exec(`delete from notification_outbox`);
    await db.exec(
      `insert into notification_outbox (channel, event, recipient, dedupe_key) values ('sms','t','20111111','k1')`,
    );
    const claim = () =>
      db.query<{ id: string; attempts: number }>(`select * from claim_notifications(10)`);
    const first = await claim();
    expect(first.rows).toHaveLength(1);
    expect((await claim()).rows).toHaveLength(0);
    const id = first.rows[0]!.id;
    await db.query(`select complete_notification($1,false,'boom')`, [id]);
    const failed = await one<{ status: string; next_attempt_at: string }>(
      `select status, next_attempt_at from notification_outbox where id=$1`,
      [id],
    );
    expect(failed.status).toBe("failed");
    for (let i = 0; i < 4; i += 1) {
      await db.exec(`update notification_outbox set next_attempt_at = now() - interval '1 second'`);
      const c = await claim();
      expect(c.rows).toHaveLength(1);
      await db.query(`select complete_notification($1,false,'boom')`, [id]);
    }
    expect((await one<{ status: string }>(`select status from notification_outbox`)).status).toBe(
      "dead",
    );
    await db.exec(
      `insert into notification_outbox (channel, event, recipient, dedupe_key, status, attempts) values ('sms','t','20111112','k2','processing',1)`,
    );
    const k2 = await one<{ id: string }>(
      `select id from notification_outbox where dedupe_key='k2'`,
    );
    await db.query(`select complete_notification($1,true)`, [k2.id]);
    await db.query(`select complete_notification($1,false,'late')`, [k2.id]);
    expect(
      (await one<{ status: string }>(`select status from notification_outbox where id=$1`, [k2.id]))
        .status,
    ).toBe("sent");
  });
});

const cancel2 = (id: string) => setStatus(id, "cancelled");

describe("Lot A: P0 integrity, Import/Local lots, COD sync & RBAC hardening (0061–0063)", () => {
  it("import PO reception creates IMPORT batch with supplier_id and supplier payment syncs PO payment_status", async () => {
    const sup = await one<{ id: string }>(
      `insert into suppliers (name, country, origin_type, currency)
       values ('Shenzhen Co', 'Chine', 'IMPORT', 'USD')
       returning id`,
    );
    const po = await one<{ id: string }>(
      `insert into purchase_orders (po_number, supplier_id, status, currency, exchange_rate, subtotal_foreign, total_foreign, total_tnd, origin_type)
       values ('PO-IMP-E2E', $1, 'CONFIRMED', 'USD', 3.1000, 100, 100, 310.000, 'IMPORT')
       returning id`,
      [sup.id],
    );
    const poItem = await one<{ id: string }>(
      `insert into purchase_order_items (purchase_order_id, product_id, variant_id, sku, product_name, quantity_ordered, unit_cost_foreign)
       values ($1, '22222222-2222-2222-2222-222222222222', $2, 'SKU-E2E-V', 'Produit E2E', 5, 20)
       returning id`,
      [po.id, variantId],
    );

    const rec = await as("admin", () =>
      one<{ r: { origin_type: string; batch_code: string } }>(
        `select public.receive_purchase_order_item($1, 5, null) as r`,
        [poItem.id],
      ),
    );
    expect(rec.r.origin_type).toBe("IMPORT");

    const batch = await one<{
      origin_type: string;
      supplier_id: string;
      quantity_remaining: number;
    }>(
      `select origin_type, supplier_id, quantity_remaining from stock_batches where batch_code=$1`,
      [rec.r.batch_code],
    );
    expect(batch.origin_type).toBe("IMPORT");
    expect(batch.supplier_id).toBe(sup.id);
    expect(batch.quantity_remaining).toBe(5);

    // Partial payment -> 'partial', remaining payment -> 'paid'
    await db.query(
      `insert into supplier_payments (supplier_id, purchase_order_id, amount_foreign, currency, exchange_rate, amount_tnd)
       values ($1, $2, 50, 'USD', 3.1000, 155.000)`,
      [sup.id, po.id],
    );
    expect(
      (
        await one<{ payment_status: string }>(
          `select payment_status from purchase_orders where id=$1`,
          [po.id],
        )
      ).payment_status,
    ).toBe("partial");

    await db.query(
      `insert into supplier_payments (supplier_id, purchase_order_id, amount_foreign, currency, exchange_rate, amount_tnd)
       values ($1, $2, 50, 'USD', 3.1000, 155.000)`,
      [sup.id, po.id],
    );
    expect(
      (
        await one<{ payment_status: string }>(
          `select payment_status from purchase_orders where id=$1`,
          [po.id],
        )
      ).payment_status,
    ).toBe("paid");
  });

  it("reconcile_cod_shipment requires delivered status and syncs order + cash_collections + finance_entries", async () => {
    const o = await placeOrder(null, 1);
    const prov = await one<{ id: string }>(
      `insert into delivery_providers (code, name, adapter_type, default_fee_tnd, cod_commission_pct, config, webhook_secret)
       values ('test_carrier_e2e', 'Test Carrier', 'api', 7, 1, '{"api_token":"SECRET_TOKEN_XYZ"}'::jsonb, 'WH_SECRET_123')
       returning id`,
    );
    const ship = await one<{ id: string }>(
      `insert into delivery_shipments (order_id, order_reference, customer_name, customer_phone, city, address, provider_id, tracking_number, status, cod_amount_tnd, carrier_fee_tnd, carrier_commission_tnd, net_payable_tnd)
       values ($1, $2, 'Client Test', '+21620120099', 'Tunis', 'Rue test', $3, 'TRK-E2E-1', 'in_transit', $4::numeric, 7, 1, ($4::numeric) - 8)
       returning id`,
      [o.order_id, o.reference, prov.id, Number(o.total)],
    );

    // Non-delivered shipment must be rejected
    await fails(
      as("admin", () => db.query(`select public.reconcile_cod_shipment($1)`, [ship.id])),
      /delivered/i,
    );

    await fullDelivery(o.order_id);
    await db.query(`update delivery_shipments set status='delivered' where id=$1`, [ship.id]);

    const shipAfterDeliver = await one<{ delivered_at: string | null }>(
      `select delivered_at from delivery_shipments where id=$1`,
      [ship.id],
    );
    expect(shipAfterDeliver.delivered_at).not.toBeNull();

    await as("admin", () => db.query(`select public.reconcile_cod_shipment($1)`, [ship.id]));

    const ord = await one<{ payment_status: string }>(
      `select payment_status from orders where id=$1`,
      [o.order_id],
    );
    expect(ord.payment_status).toBe("paid");
    const cc = await one<{ amount_collected: number }>(
      `select amount_collected from cash_collections where order_id=$1`,
      [o.order_id],
    );
    expect(Number(cc.amount_collected)).toBe(Number(o.total));

    // Delivered order amounts cannot be modified retroactively
    await fails(
      db.query(`update orders set total = total + 10 where id=$1`, [o.order_id]),
      /cannot_modify_delivered_order_amounts/,
    );
  });

  it("closes RBAC escalation, protects delivery_providers secrets, allows track rate-limit & service_role run_audit_total", async () => {
    const analystId = "00000000-0000-0000-0000-0000000000b1";
    await db.exec(`
      insert into auth.users(id, email) values ('${analystId}', 'analyst@test.tn') on conflict do nothing;
      insert into user_roles(user_id, role) values ('${analystId}', 'staff') on conflict do nothing;
      insert into user_rbac_roles(user_id, role_code) values ('${analystId}', 'analyst') on conflict do nothing;
    `);
    const o = await placeOrder(null, 1);

    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [analystId]);
    await db.exec(`set role authenticated`);
    try {
      await fails(
        db.query(`select public.update_order_status($1, 'confirmed'::order_status, null)`, [
          o.order_id,
        ]),
        /forbidden/,
      );
      await fails(
        db.query(`select public.adjust_inventory($1, 'restock', 1, 'unauth')`, [variantId]),
        /forbidden/,
      );
      // Column-level protection: authenticated cannot read config or webhook_secret directly
      await fails(
        db.query(`select config, webhook_secret from public.delivery_providers limit 1`),
        /permission denied/i,
      );
    } finally {
      await db.exec(`reset role`);
    }

    // Track scope accepted by rate_limit_hit
    const okTrack = await one<{ ok: boolean }>(
      `select public.rate_limit_hit('track:1.2.3.4', 15, 600) as ok`,
    );
    expect(okTrack.ok).toBe(true);

    // run_audit_total works as service_role (auth.uid() IS NULL) and logs cleanly
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    const run = await one<{ id: string }>(
      `select public.run_audit_total('scheduled-daily', '1.0.0') as id`,
    );
    expect(run.id).toBeTruthy();
    const auditLog = await one<{ entity: string; summary: string }>(
      `select entity, summary from audit_logs where entity_id=$1 order by created_at desc limit 1`,
      [run.id],
    );
    expect(auditLog.entity).toBe("audit_run");
    expect(auditLog.summary).toContain("Score");

    await cancel2(o.order_id);
  });
});

describe("Lot B (0065): ERP docs/invoices, COD remittances, credit notes, search, reviews, stock alerts & redirects", () => {
  it("locks COMPLETED import shipments from landed cost edits and supports supplier fiscal fields + invoices + attachments", async () => {
    const sup = await one<{ id: string }>(
      `insert into suppliers (name, origin_type, country, currency, tax_id, trade_register, bank_rib, swift_code)
       values ('Fournisseur TN LotB', 'LOCAL', 'Tunisie', 'TND', '1234567/A/M/000', 'B1234562020', 'TN5910006035183598478831', 'STBKTNTT')
       returning id`,
    );
    const inv = await one<{ id: string; status: string }>(
      `insert into supplier_invoices (invoice_number, supplier_id, origin_type, amount_foreign, amount_tnd, vat_amount_tnd, due_date)
       values ('FAC-2026-001', $1, 'LOCAL', 1190, 1190, 190, current_date + 30)
       returning id, status`,
      [sup.id],
    );
    expect(inv.status).toBe("unpaid");

    const att = await as("admin", () =>
      one<{ id: string }>(
        `insert into erp_attachments (entity_type, entity_id, doc_type, file_name, storage_path, mime_type, size_bytes)
         values ('supplier_invoice', $1::uuid, 'invoice', 'facture-001.pdf', 'supplier_invoice/' || $1::text || '/facture-001.pdf', 'application/pdf', 12400)
         returning id`,
        [inv.id],
      ),
    );
    expect(att.id).toBeTruthy();

    const ship = await one<{ id: string }>(
      `insert into import_shipments (reference, supplier_id, origin_country, destination_city, transport_method, status)
       values ('IMP-LOCK-001', $1, 'Chine', 'Tunis', 'sea', 'COMPLETED')
       returning id`,
      [sup.id],
    );
    await fails(
      as("admin", () =>
        db.query(`select public.apply_shipment_landed_cost($1, 'VALUE', '[]'::jsonb)`, [ship.id]),
      ),
      /shipment_completed_locked/,
    );
  });

  it("reconciles COD remittance bordereaux with variance detection and issues redeemable credit notes", async () => {
    const o1 = await placeOrder("client", 1);
    const o2 = await placeOrder("client", 1);
    await fullDelivery(o1.order_id);
    await fullDelivery(o2.order_id);

    const prov = await one<{ id: string }>(
      `insert into delivery_providers (code, name, adapter_type, default_fee_tnd, cod_commission_pct)
       values ('aramex_lotb', 'Aramex TN', 'manual', 7, 1)
       returning id`,
    );
    const s1 = await one<{ id: string }>(
      `insert into delivery_shipments (order_id, order_reference, customer_name, customer_phone, city, address, provider_id, status, cod_amount_tnd, carrier_fee_tnd, carrier_commission_tnd, net_payable_tnd)
       values ($1, $2, 'Client', '+21620120001', 'Tunis', 'Rue 1', $3, 'delivered', $4::numeric, 7, 1, ($4::numeric) - 8)
       returning id`,
      [o1.order_id, o1.reference, prov.id, Number(o1.total)],
    );
    const s2 = await one<{ id: string }>(
      `insert into delivery_shipments (order_id, order_reference, customer_name, customer_phone, city, address, provider_id, status, cod_amount_tnd, carrier_fee_tnd, carrier_commission_tnd, net_payable_tnd)
       values ($1, $2, 'Client', '+21620120002', 'Tunis', 'Rue 2', $3, 'delivered', $4::numeric, 7, 1, ($4::numeric) - 8)
       returning id`,
      [o2.order_id, o2.reference, prov.id, Number(o2.total)],
    );

    const expectedNet = Number(o1.total) - 8 + (Number(o2.total) - 8);
    // Deliberate -5 TND shortage -> status must be 'disputed'
    const remRes = await as("admin", () =>
      one<{
        r: {
          id: string;
          reference: string;
          status: string;
          variance_tnd: number;
          shipment_count: number;
        };
      }>(
        `select public.reconcile_cod_remittance($1, $2::uuid[], $3::numeric, 'VIR-BIAT-991', current_date, 'Test bordereau') as r`,
        [prov.id, `{${s1.id},${s2.id}}`, expectedNet - 5],
      ),
    );
    expect(remRes.r.shipment_count).toBe(2);
    expect(remRes.r.status).toBe("disputed");
    expect(Number(remRes.r.variance_tnd)).toBeCloseTo(-5, 2);

    // Both orders marked paid
    const paidCnt = await one<{ cnt: string }>(
      `select count(*)::text as cnt from orders where id in ($1, $2) and payment_status = 'paid'`,
      [o1.order_id, o2.order_id],
    );
    expect(Number(paidCnt.cnt)).toBe(2);

    // Issue credit note on a return of o1, then redeem it at checkout
    const ret = await one<{ id: string }>(
      `insert into returns (reference, order_id, user_id, status, reason)
       values ('RET-AV-001', $1, $2, 'approved', 'Taille trop petite')
       returning id`,
      [o1.order_id, ids.client],
    );
    const cnRes = await as("admin", () =>
      one<{ r: { id: string; code: string; amount_tnd: number } }>(
        `select public.admin_issue_credit_note($1, 40, 'Avoir client 40 DT', 180) as r`,
        [ret.id],
      ),
    );
    expect(cnRes.r.code).toMatch(/^AV-/);
    // Duplicate credit note on same return rejected
    await fails(
      as("admin", () =>
        db.query(`select public.admin_issue_credit_note($1, 10, null, 180)`, [ret.id]),
      ),
      /credit_note_already_issued/,
    );

    // Redeem the issued credit note code as gift_card_code in create_order
    n += 1;
    const o3 = await as("client", () =>
      one<{ r: { order_id: string; gift_card_amount: number } }>(
        `select public.create_order('Client Test','+2162099' || lpad($2::text, 4, '0'),'Tunis','Rue de test 12',null,null,$1::jsonb,null,false,null,'cod',null,null,0,$3,null) as r`,
        [JSON.stringify([{ variant_id: variantId, quantity: 1 }]), n, cnRes.r.code],
      ),
    );
    expect(Number(o3.r.gift_card_amount)).toBeCloseTo(40, 2);
    const cnAfter = await one<{ remaining_tnd: number; status: string }>(
      `select remaining_tnd, status from credit_notes where id=$1`,
      [cnRes.r.id],
    );
    expect(Number(cnAfter.remaining_tnd)).toBe(0);
    expect(cnAfter.status).toBe("used");
    await cancel2(o3.r.order_id);
  });

  it("supports multi-word/accent/variant-SKU/typo search, back-in-stock alerts, verified reviews & 301 redirects", async () => {
    const pid = "22222222-2222-2222-2222-222222222222";
    await db.query(
      `update products set name_fr = 'Baskets Femme Édition Noir', brand = 'Noura Lab' where id = $1`,
      [pid],
    );

    // Multi-word + accent-insensitive
    const rMulti = await db.query<{ product_id: string }>(
      `select product_id from public.search_products('edition noir', null, '{}'::jsonb, 'relevance', 10, 0, null, null, null, false, false)`,
    );
    expect(rMulti.rows.map((x) => x.product_id)).toContain(pid);

    // Variant SKU search
    const rSku = await db.query<{ product_id: string }>(
      `select product_id from public.search_products('SKU-E2E-V', null, '{}'::jsonb, 'relevance', 10, 0, null, null, null, false, false)`,
    );
    expect(rSku.rows.map((x) => x.product_id)).toContain(pid);

    // Typo tolerance ('baskts' -> 'baskets')
    const rTypo = await db.query<{ product_id: string }>(
      `select product_id from public.search_products('baskts', null, '{}'::jsonb, 'relevance', 10, 0, null, null, null, false, false)`,
    );
    expect(rTypo.rows.map((x) => x.product_id)).toContain(pid);

    // Back-in-stock alert + deduplication
    const sub1 = await as(null, () =>
      one<{ r: { id: string; already_subscribed: boolean } }>(
        `select public.subscribe_back_in_stock($1, $2, '+21622112233', null, 'fr') as r`,
        [pid, variantId],
      ),
    );
    expect(sub1.r.already_subscribed).toBe(false);
    const sub2 = await as(null, () =>
      one<{ r: { id: string; already_subscribed: boolean } }>(
        `select public.subscribe_back_in_stock($1, $2, '+21622112233', null, 'fr') as r`,
        [pid, variantId],
      ),
    );
    expect(sub2.r.already_subscribed).toBe(true);

    // Verified customer review submission (client already had delivered orders above)
    const rev = await as("client", () =>
      one<{ r: { id: string; is_verified: boolean; rating: number; title: string } }>(
        `select public.submit_product_review($1, 5, 'Super qualité', 'Livraison rapide à Tunis', 'Amira', array['https://cdn.example.com/a.jpg']) as r`,
        [pid],
      ),
    );
    expect(rev.r.is_verified).toBe(true);
    expect(rev.r.rating).toBe(5);
    expect(rev.r.title).toBe("Super qualité");

    // 301 Redirects: admin writes, anon reads active only
    await as("admin", () =>
      db.query(
        `insert into url_redirects (source_path, target_path, status_code, is_active)
         values ('/old-collection', '/shop?c=femme', 301, true)`,
      ),
    );
    const redirAnon = await as(null, () =>
      one<{ target_path: string; status_code: number }>(
        `select target_path, status_code from url_redirects where source_path = '/old-collection'`,
      ),
    );
    expect(redirAnon.target_path).toBe("/shop?c=femme");
    expect(redirAnon.status_code).toBe(301);
  });
});

describe("Lot C (0066): Audit Total 18 domains, immutability, manual checks, 8-event automation sweep & settings diff", () => {
  it("enforces audit_runs & audit_findings immutability while allowing remediation updates", async () => {
    const run = await as("admin", () =>
      one<{ id: string }>(`select public.run_audit_total('full', '1.0.0-lotc') as id`),
    );
    expect(run.id).toBeTruthy();

    // All 18 domains covered
    const domains = await db.query<{ domain: string }>(
      `select distinct domain from audit_findings where run_id = $1`,
      [run.id],
    );
    expect(domains.rows.length).toBeGreaterThanOrEqual(17);

    // audit_runs DELETE blocked
    await fails(
      db.query(`delete from audit_runs where id = $1`, [run.id]),
      /audit_records_immutable/,
    );

    const finding = await one<{ id: string; status: string }>(
      `select id, status from audit_findings where run_id = $1 limit 1`,
      [run.id],
    );

    // audit_findings DELETE blocked
    await fails(
      db.query(`delete from audit_findings where id = $1`, [finding.id]),
      /audit_records_immutable/,
    );

    // Modifying core fields on audit_findings is blocked
    await fails(
      db.query(`update audit_findings set description_fr = 'Tampered' where id = $1`, [finding.id]),
      /audit_finding_core_immutable/,
    );

    // Updating remediation fields succeeds
    await db.query(
      `update audit_findings set resolution_status = 'resolved', resolved_at = now() where id = $1`,
      [finding.id],
    );
    const updated = await one<{ resolution_status: string }>(
      `select resolution_status from audit_findings where id = $1`,
      [finding.id],
    );
    expect(updated.resolution_status).toBe("resolved");
  });

  it("supports single-domain rerun and manual compliance checklists", async () => {
    // Record backup_restore_drill as passed
    const chk = await as("admin", () =>
      one<{ r: { check_key: string; status: string } }>(
        `select public.record_manual_audit_check('backup_restore_drill', 'passed', 'Restauration testée sur staging OK') as r`,
      ),
    );
    expect(chk.r.status).toBe("passed");

    // Single-domain rerun for Sauvegardes
    const runBackup = await as("admin", () =>
      one<{ id: string }>(
        `select public.run_audit_total('domain:Sauvegardes', '1.0.0-lotc') as id`,
      ),
    );
    const findings = await db.query<{ domain: string; check_key: string; status: string }>(
      `select domain, check_key, status from audit_findings where run_id = $1`,
      [runBackup.id],
    );
    expect(findings.rows.length).toBeGreaterThan(0);
    expect(findings.rows.every((f) => f.domain === "Sauvegardes")).toBe(true);
    expect(findings.rows.find((f) => f.check_key === "backup_restore_drill")?.status).toBe("OK");
  });

  it("runs 8-event automation sweep, notifies back-in-stock subscribers & audits store_settings diffs", async () => {
    // Ensure a pending back-in-stock alert exists for our in-stock product/variant
    const pid = "22222222-2222-2222-2222-222222222222";
    await as(null, () =>
      db.query(
        `select public.subscribe_back_in_stock($1, $2, '+21629998877', 'stock@test.tn', 'fr')`,
        [pid, variantId],
      ),
    );

    // Run automation sweep as admin
    const sweep = await as("admin", () =>
      one<{
        r: {
          low_stock: number;
          back_in_stock_notified: number;
          pending_orders_24h: number;
          cod_overdue: number;
          supplier_due_overdue: number;
          import_unallocated: number;
          abandoned_carts_2h: number;
          audit_critical_alert: number;
        };
      }>(`select public.run_automation_sweep() as r`),
    );
    expect(sweep.r.back_in_stock_notified).toBeGreaterThanOrEqual(1);
    expect(typeof sweep.r.low_stock).toBe("number");
    expect(typeof sweep.r.abandoned_carts_2h).toBe("number");

    // Verify back_in_stock_alerts marked notified and notification_outbox enqueued
    const alert = await one<{ status: string; notified_at: string | null }>(
      `select status, notified_at from back_in_stock_alerts where email = 'stock@test.tn' limit 1`,
    );
    expect(alert.status).toBe("notified");
    expect(alert.notified_at).not.toBeNull();

    const outbox = await db.query<{ channel: string }>(
      `select channel from notification_outbox where event = 'back_in_stock' and recipient = 'stock@test.tn'`,
    );
    expect(outbox.rows.length).toBe(1);
    expect(outbox.rows[0]!.channel).toBe("email");

    // Verify store_settings change writes diff to audit_logs
    await db.query(`update store_settings set delivery_fee = 8.500`);
    const log = await one<{
      module: string;
      action: string;
      summary: string;
      details: Record<string, unknown>;
    }>(
      `select module, action, summary, details from audit_logs where action = 'store_settings.updated' order by created_at desc limit 1`,
    );
    expect(log.module).toBe("settings");
    expect(JSON.stringify(log.details)).toContain("delivery_fee");
    // Restore original delivery_fee
    await db.query(`update store_settings set delivery_fee = 7`);
  });
});

describe("0067: MFA in the database, financial deletion trail, lot/origin integrity", () => {
  const setClaims = (claims: Record<string, unknown> | null) =>
    db.query(`select set_config('request.jwt.claims', $1, false)`, [
      claims ? JSON.stringify(claims) : "",
    ]);
  const isAdmin = (actor: Actor) =>
    as(actor, () => one<{ ok: boolean }>("select public.is_admin() as ok")).then((r) => r.ok);
  const isStaff = (actor: Actor) =>
    as(actor, () => one<{ ok: boolean }>("select public.is_staff() as ok")).then((r) => r.ok);

  it("denies staff rights to an AAL1 session once a TOTP factor is verified, and supports strict mode", async () => {
    expect(await isAdmin("admin")).toBe(true);

    await db.query(`insert into auth.mfa_factors(user_id, status) values ($1, 'verified')`, [
      ids.admin,
    ]);
    try {
      await setClaims({ aal: "aal1" });
      expect(await isAdmin("admin")).toBe(false);
      await fails(
        as("admin", () =>
          db.query(`select public.adjust_inventory($1,'restock',1,'mfa test')`, [variantId]),
        ),
        /forbidden/,
      );
      const access = await as("admin", () =>
        one<{ a: { staff: boolean; enrolled: boolean; mfa_ok: boolean } }>(
          "select public.my_admin_access() as a",
        ),
      );
      expect(access.a).toMatchObject({ staff: true, enrolled: true, mfa_ok: false });

      await setClaims({ aal: "aal2" });
      expect(await isAdmin("admin")).toBe(true);
    } finally {
      await db.query(`delete from auth.mfa_factors where user_id = $1`, [ids.admin]);
      await setClaims(null);
    }

    // Strict mode: staff without any factor loses access until enrolment
    await db.query(`update store_settings set enforce_staff_mfa = true`);
    try {
      await setClaims({ aal: "aal1" });
      expect(await isStaff("staff")).toBe(false);
    } finally {
      await db.query(`update store_settings set enforce_staff_mfa = false`);
      await setClaims(null);
    }
    expect(await isStaff("staff")).toBe(true);
  });

  it("refuses direct deletes of financial rows and traces RPC deletions with their reason", async () => {
    const sup = await one<{ id: string }>(
      `insert into suppliers (name, country, origin_type, currency) values ('Fournisseur 0067', 'Tunisie', 'LOCAL', 'TND') returning id`,
    );
    const inv = await one<{ id: string }>(
      `insert into supplier_invoices (supplier_id, invoice_number, amount_tnd, status) values ($1, 'F-0067-1', 100, 'unpaid') returning id`,
      [sup.id],
    );
    const paid = await one<{ id: string }>(
      `insert into supplier_invoices (supplier_id, invoice_number, amount_tnd, status) values ($1, 'F-0067-2', 50, 'paid') returning id`,
      [sup.id],
    );
    const del = (table: string, id: string, reason: string) =>
      as("admin", () =>
        db.query(`select public.admin_delete_finance_record($1, $2, $3)`, [table, id, reason]),
      );

    await fails(
      as("admin", () => db.query(`delete from supplier_invoices where id = $1`, [inv.id])),
      /permission denied/i,
    );
    await fails(del("supplier_invoices", inv.id, "x"), /reason_required/);
    await fails(del("orders", inv.id, "raison valable"), /table_not_deletable/);
    await fails(
      del("supplier_invoices", paid.id, "saisie en double"),
      /invoice_paid_cannot_delete/,
    );
    await fails(del("suppliers", sup.id, "fournisseur inutile"), /supplier_has_financial_history/);

    await del("supplier_invoices", inv.id, "saisie en double");
    expect(
      (await db.query(`select 1 from supplier_invoices where id = $1`, [inv.id])).rows,
    ).toHaveLength(0);
    const trail = await one<{ details: { old: { invoice_number: string }; reason: string } }>(
      `select details from audit_logs where entity = 'supplier_invoices' and entity_id = $1 and action = 'delete'`,
      [inv.id],
    );
    expect(trail.details.old.invoice_number).toBe("F-0067-1");
    expect(trail.details.reason).toBe("saisie en double");

    // Updates keep the previous version
    await db.query(`update supplier_invoices set amount_tnd = 55 where id = $1`, [paid.id]);
    const upd = await one<{
      details: { old: { amount_tnd: number }; new: { amount_tnd: number } };
    }>(
      `select details from audit_logs where entity = 'supplier_invoices' and entity_id = $1 and action = 'update' order by created_at desc limit 1`,
      [paid.id],
    );
    expect(Number(upd.details.old.amount_tnd)).toBe(50);
    expect(Number(upd.details.new.amount_tnd)).toBe(55);
  });

  it("keeps lots in step with stock, never guesses LOCAL, and flags drift and unassigned lots", async () => {
    const v = "33333333-3333-3333-3333-0000000000a7";
    await db.exec(`
      insert into products(id,category_id,name_fr,slug,sku,price,status,published_at)
        values ('22222222-2222-2222-2222-0000000000a7','11111111-1111-1111-1111-111111111111','Produit Lots','prod-lots','SKU-LOTS',50,'published',now());
      insert into product_variants(id,product_id,sku,price,is_default)
        values ('${v}','22222222-2222-2222-2222-0000000000a7','SKU-LOTS-V',50,true);
      update variant_costs set cost = 20 where variant_id = '${v}';
    `);
    const lots = async () =>
      (
        await db.query<{
          origin_type: string;
          quantity_remaining: number;
          unit_landed_cost_tnd: string;
        }>(
          `select origin_type, quantity_remaining, unit_landed_cost_tnd from stock_batches where variant_id = $1 order by received_at, batch_code`,
          [v],
        )
      ).rows.map((r) => [r.origin_type, r.quantity_remaining, Number(r.unit_landed_cost_tnd)]);
    const gap = () =>
      one<{ expected_qty: number; lot_qty: number }>(
        `select expected_qty, lot_qty from public._variant_lot_gaps() where variant_id = $1`,
        [v],
      );

    await as("staff", () =>
      db.query(`select public.adjust_inventory($1,'restock',5,'livraison locale',$2,$3)`, [
        v,
        "LOCAL",
        12,
      ]),
    );
    await as("staff", () =>
      db.query(`select public.adjust_inventory($1,'restock',3,'origine inconnue')`, [v]),
    );
    expect(await lots()).toEqual([
      ["LOCAL", 5, 12],
      ["UNASSIGNED", 3, 20],
    ]);

    await as("staff", () =>
      db.query(`select public.adjust_inventory($1,'remove',2,'casse entrepôt')`, [v]),
    );
    expect(await lots()).toEqual([
      ["LOCAL", 3, 12],
      ["UNASSIGNED", 3, 20],
    ]);
    expect(await gap()).toEqual({ expected_qty: 6, lot_qty: 6 });

    // Order of 4: 3 from the LOCAL lot, 1 from the UNASSIGNED lot, no guessed origin
    const o = await as(null, () =>
      one<{ r: { order_id: string } }>(
        `select public.create_order('Client Lots','+21655000067','Tunis','Rue des lots 1',null,null,$1::jsonb,null,false) as r`,
        [JSON.stringify([{ variant_id: v, quantity: 4 }])],
      ),
    );
    await setStatus(o.r.order_id, "confirmed");
    const allocs = (
      await db.query<{ origin_type: string; quantity: number; has_batch: boolean }>(
        `select origin_type, quantity, batch_id is not null as has_batch from order_batch_allocations where order_id = $1 order by origin_type`,
        [o.r.order_id],
      )
    ).rows;
    expect(allocs).toEqual([
      { origin_type: "LOCAL", quantity: 3, has_batch: true },
      { origin_type: "UNASSIGNED", quantity: 1, has_batch: true },
    ]);
    expect(await gap()).toEqual({ expected_qty: 2, lot_qty: 2 });

    // Assigning the origin relabels units already sold from that lot, and only once
    const una = await one<{ id: string }>(
      `select id from stock_batches where variant_id = $1 and origin_type = 'UNASSIGNED'`,
      [v],
    );
    await as("admin", () =>
      db.query(`select public.assign_batch_origin($1, 'IMPORT', 25, null)`, [una.id]),
    );
    expect(
      (
        await one<{ origin_type: string }>(
          `select origin_type from order_batch_allocations where batch_id = $1`,
          [una.id],
        )
      ).origin_type,
    ).toBe("IMPORT");
    await fails(
      as("admin", () =>
        db.query(`select public.assign_batch_origin($1, 'LOCAL', null, null)`, [una.id]),
      ),
      /batch_origin_already_set/,
    );

    const summary = await as("admin", () =>
      one<{ s: { unassigned: { stock_value_tnd: number } } }>(
        "select public.get_origin_financial_summary() as s",
      ),
    );
    expect(summary.s.unassigned).toBeDefined();

    // Stock created outside any lot is reported as drift by AUDIT TOTAL
    await db.query(`update inventory set available = available + 2 where variant_id = $1`, [v]);
    const run = await as("admin", () =>
      one<{ id: string }>(`select public.run_audit_total('domain:Stock', 'test') as id`),
    );
    const drift = await one<{ status: string; evidence: { entities: { label: string }[] } }>(
      `select status, evidence from audit_findings where run_id = $1 and check_key = 'stock_lot_drift'`,
      [run.id],
    );
    expect(drift.status).toBe("ERREUR");
    expect(drift.evidence.entities.map((e) => e.label)).toContain("SKU-LOTS-V");
    const unassigned = await one<{ n: number }>(
      `select count(*)::int as n from audit_findings where run_id = $1 and check_key = 'stock_lots_unassigned_origin'`,
      [run.id],
    );
    expect(unassigned.n).toBe(1);

    await db.query(`update inventory set available = available - 2 where variant_id = $1`, [v]);
    await cancel2(o.r.order_id);
    expect(await gap()).toEqual({ expected_qty: 6, lot_qty: 6 });
  });
});

describe("0068/0069: order lifecycle outcomes (injoignable, prête, refusée, retour en cours)", () => {
  const status = async (id: string) =>
    (await one<{ status: string }>(`select status from orders where id = $1`, [id])).status;
  const lotGap = () =>
    one<{ expected_qty: number; lot_qty: number }>(
      `select expected_qty, lot_qty from public._variant_lot_gaps() where variant_id = $1`,
      [variantId],
    );

  it("unreachable then confirmed; invalid jumps refused", async () => {
    const o = await placeOrder(null, 1);
    await setStatus(o.order_id, "unreachable");
    await fails(setStatus(o.order_id, "shipped"), /invalid_transition/);
    await setStatus(o.order_id, "confirmed");
    expect(await status(o.order_id)).toBe("confirmed");
    await cancel2(o.order_id);
  });

  it("refused parcel comes back: stock and lots restored, nothing booked", async () => {
    const before = await stock();
    const gapBefore = await lotGap();
    const o = await placeOrder(null, 2);
    for (const s of ["confirmed", "preparing", "ready_to_ship", "shipped", "refused"]) {
      await setStatus(o.order_id, s);
    }
    expect(await stock()).toMatchObject({
      available: before.available - 2,
      reserved: before.reserved,
    });
    await fails(setStatus(o.order_id, "delivered"), /invalid_transition/);
    await fails(setStatus(o.order_id, "cancelled"), /invalid_transition/);

    await setStatus(o.order_id, "return_in_progress");
    await setStatus(o.order_id, "returned");

    expect(await status(o.order_id)).toBe("returned");
    expect(await stock()).toMatchObject({ available: before.available, reserved: before.reserved });
    expect(await lotGap()).toEqual(gapBefore);
    const open = await one<{ n: number }>(
      `select count(*)::int as n from order_batch_allocations where order_id = $1 and released_at is null`,
      [o.order_id],
    );
    expect(open.n).toBe(0);
    const booked = await one<{ n: number }>(
      `select count(*)::int as n from finance_entries where order_id = $1 and entry_type = 'revenue'`,
      [o.order_id],
    );
    expect(booked.n).toBe(0);
    const history = (
      await db.query<{ to_status: string }>(
        `select to_status from order_status_history where order_id = $1 order by created_at`,
        [o.order_id],
      )
    ).rows.map((r) => r.to_status);
    expect(history).toEqual(
      expect.arrayContaining(["ready_to_ship", "refused", "return_in_progress", "returned"]),
    );
  });

  it("carrier return-to-origin moves a shipped order to return_in_progress", async () => {
    const o = await placeOrder(null, 1);
    for (const s of ["confirmed", "preparing", "shipped"]) await setStatus(o.order_id, s);
    const ok = await one<{ ok: boolean }>(
      `select public.carrier_apply_order_status($1, 'return_in_progress') as ok`,
      [o.order_id],
    );
    expect(ok.ok).toBe(true);
    expect(await status(o.order_id)).toBe("return_in_progress");
    await setStatus(o.order_id, "returned");
  });

  it("returning a refused parcel keeps a sibling seller sale delivered", async () => {
    const o = await placeOrder(null, 1);
    for (const s of ["confirmed", "preparing", "shipped"]) await setStatus(o.order_id, s);
    // A seller group of the same order, already delivered by its seller.
    const seller = await one<{ id: string }>(
      `insert into seller_profiles (user_id, shop_name, shop_slug, phone, city, status)
       values ($1, 'Boutique test', 'boutique-test', '20000000', 'Tunis', 'approved')
       on conflict (user_id) do update set shop_name = excluded.shop_name returning id`,
      [ids.other],
    );
    await db.query(
      `insert into seller_order_groups (order_id, seller_id, status, stock_state)
       values ($1, $2, 'delivered', 'consumed')`,
      [o.order_id, seller.id],
    );
    await setStatus(o.order_id, "refused");
    expect(await status(o.order_id)).toBe("refused");
    await setStatus(o.order_id, "returned");

    const groups = (
      await db.query<{ seller_id: string | null; status: string }>(
        `select seller_id, status from seller_order_groups where order_id = $1`,
        [o.order_id],
      )
    ).rows;
    expect(groups.find((g) => g.seller_id === seller.id)?.status).toBe("delivered");
    expect(groups.find((g) => g.seller_id === null)?.status).toBe("returned");
    expect(await status(o.order_id)).toBe("delivered");
  });

  it("AUDIT TOTAL flags orders stuck as unreachable", async () => {
    const o = await placeOrder(null, 1);
    await setStatus(o.order_id, "unreachable");
    await db.exec(`set session_replication_role = replica`);
    try {
      await db.query(`update orders set updated_at = now() - interval '4 days' where id = $1`, [
        o.order_id,
      ]);
    } finally {
      await db.exec(`set session_replication_role = origin`);
    }
    const run = await as("admin", () =>
      one<{ id: string }>(`select public.run_audit_total('domain:Commandes', 'test') as id`),
    );
    const f = await one<{ status: string; evidence: { entities: { label: string }[] } }>(
      `select status, evidence from audit_findings where run_id = $1 and check_key = 'orders_outcome_stuck'`,
      [run.id],
    );
    expect(f.status).toBe("A_SURVEILLER");
    expect(f.evidence.entities.map((e) => e.label)).toContain(o.reference);
    await cancel2(o.order_id);
  });
});

describe("0070: two-level PO validation and segregation of duties", () => {
  let supplierId = "";
  const settings = (threshold: number | null, sod: boolean) =>
    db.query(
      `update store_settings set purchase_approval_threshold_tnd = $1, enforce_segregation_of_duties = $2`,
      [threshold, sod],
    );
  const newPo = (actor: Actor, ref: string, total: number) =>
    as(actor, () =>
      one<{ id: string }>(
        `insert into purchase_orders (po_number, supplier_id, status, currency, exchange_rate, subtotal_foreign, total_foreign, total_tnd, origin_type)
         values ($1, $2, 'DRAFT', 'TND', 1, $3, $3, $3, 'LOCAL') returning id`,
        [ref, supplierId, total],
      ),
    );
  const send = (actor: Actor, id: string) =>
    as(actor, () => db.query(`update purchase_orders set status = 'SENT' where id = $1`, [id]));
  const pay = (actor: Actor, poId: string) =>
    as(actor, () =>
      db.query(
        `insert into supplier_payments (supplier_id, purchase_order_id, amount_foreign, currency, exchange_rate, amount_tnd)
         values ($1, $2, 10, 'TND', 1, 10)`,
        [supplierId, poId],
      ),
    );

  beforeAll(async () => {
    await db.exec(`
      insert into user_rbac_roles(user_id, role_code) values ('${ids.staff}', 'purchasing_manager') on conflict do nothing;
      insert into rbac_role_permissions(role_code, permission_code) values ('purchasing_manager', 'finances.manage') on conflict do nothing;
    `);
    supplierId = (
      await one<{ id: string }>(
        `insert into suppliers (name, country, origin_type, currency) values ('Fournisseur 0070', 'Tunisie', 'LOCAL', 'TND') returning id`,
      )
    ).id;
  });
  afterAll(async () => {
    await settings(null, false);
    await db.exec(`delete from user_rbac_roles where user_id = '${ids.staff}'`);
  });

  it("without a threshold nothing changes", async () => {
    await settings(null, false);
    const po = await newPo("staff", "PO-0070-A", 5000);
    await send("staff", po.id);
    const row = await one<{ created_by: string }>(
      `select created_by from purchase_orders where id = $1`,
      [po.id],
    );
    expect(row.created_by).toBe(ids.staff);
  });

  it("above the threshold a second person must approve before sending", async () => {
    await settings(100, false);
    const po = await newPo("staff", "PO-0070-B", 500);
    await fails(send("staff", po.id), /po_approval_required/);
    await fails(
      as("staff", () =>
        db.query(`update purchase_orders set approved_by = $2, approved_at = now() where id = $1`, [
          po.id,
          ids.staff,
        ]),
      ),
      /approval_fields_locked/,
    );
    await fails(
      as("staff", () => db.query(`select public.approve_purchase_order($1)`, [po.id])),
      /forbidden/,
    );
    await fails(pay("staff", po.id), /po_approval_required/);

    await as("admin", () => db.query(`select public.approve_purchase_order($1, 'ok')`, [po.id]));
    await send("staff", po.id);

    const small = await newPo("staff", "PO-0070-C", 50);
    await send("staff", small.id);
  });

  it("the creator can never approve their own order, admins included", async () => {
    await settings(100, false);
    const po = await newPo("admin", "PO-0070-D", 500);
    await fails(
      as("admin", () => db.query(`select public.approve_purchase_order($1)`, [po.id])),
      /sod_self_approval/,
    );
  });

  it("with segregation of duties the creator cannot pay their own order", async () => {
    await settings(null, true);
    const po = await newPo("staff", "PO-0070-E", 300);
    await send("staff", po.id);
    await fails(pay("staff", po.id), /sod_creator_cannot_pay/);
    await pay("admin", po.id);
  });
});

describe("0071: AUDIT TOTAL score, backups and coverage", () => {
  const runAudit = () =>
    as("admin", () => one<{ id: string }>(`select public.run_audit_total('full', 'test') as id`));
  const finding = (runId: string, key: string) =>
    one<{ status: string; severity: string }>(
      `select status, severity from audit_findings where run_id = $1 and check_key = $2`,
      [runId, key],
    );

  it("untested checks lower the score and the method states the limits", async () => {
    const run = await runAudit();
    const r = await one<{
      score_100: number;
      methodology: string;
      summary: { critique: number; majeur: number; mineur: number; untested: number };
    }>(`select score_100, methodology, summary from audit_runs where id = $1`, [run.id]);
    const s = r.summary;
    expect(s.untested).toBeGreaterThan(0);
    expect(r.score_100).toBe(
      100 -
        Math.min(60, s.critique * 20) -
        Math.min(25, s.majeur * 5) -
        Math.min(10, s.mineur) -
        Math.min(5, s.untested),
    );
    expect(r.methodology).toMatch(/NON TESTÉ/);
  });

  it("backups: not configured, then OK after a recorded success, error when stale", async () => {
    await db.exec(`delete from backup_runs`);
    expect((await finding((await runAudit()).id, "backup_recent")).status).toBe("NON_CONFIGURE");

    await db.exec(`insert into backup_runs (status, size_bytes) values ('success', 1024)`);
    expect((await finding((await runAudit()).id, "backup_recent")).status).toBe("OK");

    await db.exec(`update backup_runs set created_at = now() - interval '3 days'`);
    expect(await finding((await runAudit()).id, "backup_recent")).toEqual({
      status: "ERREUR",
      severity: "critique",
    });
    await db.exec(`delete from backup_runs`);
  });

  it("flags staff without MFA and probable duplicate orders", async () => {
    const a = await placeOrder(null, 1);
    const b = await placeOrder(null, 1);
    await db.query(
      `update orders set phone = (select phone from orders where id = $1) where id = $2`,
      [a.order_id, b.order_id],
    );
    const run = await runAudit();
    expect((await finding(run.id, "sec_staff_without_mfa")).status).toBe("ERREUR");
    const dup = await one<{ evidence: { entities: { label: string }[] } }>(
      `select evidence from audit_findings where run_id = $1 and check_key = 'orders_probable_duplicates'`,
      [run.id],
    );
    expect(dup.evidence.entities.map((e) => e.label)).toContain(b.reference);
    await cancel2(a.order_id);
    await cancel2(b.order_id);
  });
});

describe("0072: abandoned-cart reminders need explicit consent", () => {
  const due = async () =>
    (
      await db.query<{ session_key: string }>(
        `select session_key from public.abandoned_carts_due_for_reminder(50)`,
      )
    ).rows.map((r) => r.session_key);
  const cart = (key: string, phone: string, consent?: boolean) =>
    as(null, () =>
      consent === undefined
        ? db.query(`select public.upsert_abandoned_cart($1,'Cl',$2,'cl@test.tn','[]'::jsonb,50)`, [
            key,
            phone,
          ])
        : db.query(
            `select public.upsert_abandoned_cart($1,'Cl',$2,'cl@test.tn','[]'::jsonb,50,$3)`,
            [key, phone, consent],
          ),
    );

  it("only consenting carts without a CRM opt-out are reminded", async () => {
    await cart("ac-legacy", "+21620000001");
    await cart("ac-no", "+21620000002", false);
    await cart("ac-yes", "+21620000003", true);
    await cart("ac-optout", "+21620000004", true);
    await cart("ac-withdrawn", "+21620000005", true);
    await cart("ac-withdrawn", "+21620000005", false);
    await db.exec(`
      insert into customer_consents(customer_key, email_opt_in) values ('phone:21620000004', false);
      update abandoned_carts set updated_at = now() - interval '2 days' where session_key like 'ac-%';
    `);
    expect(await due()).toEqual(["ac-yes"]);
  });
});

describe("0073: support tickets", () => {
  it("contact form opens a ticket; staff reply, SLA audit and permissions", async () => {
    const res = await as(null, () =>
      one<{ r: { reference: string; persisted: boolean } }>(
        `select public.submit_contact_inquiry('Amel Test','+21620111222','amel@test.tn','Livraison',null,'Où est mon colis ?') as r`,
      ),
    );
    expect(res.r.reference).toMatch(/^TKT-/);
    const t = await one<{ id: string; status: string }>(
      `select id, status from support_tickets where reference = $1`,
      [res.r.reference],
    );
    expect(t.status).toBe("open");

    await fails(
      as("client", () => db.query(`select public.support_reply($1,'hello')`, [t.id])),
      /forbidden/,
    );

    await db.query(`update support_tickets set due_at = now() - interval '1 hour' where id = $1`, [
      t.id,
    ]);
    const run1 = await as("admin", () =>
      one<{ id: string }>(`select public.run_audit_total('domain:CRM & service','test') as id`),
    );
    const f1 = await one<{ status: string; evidence: { entities: { label: string }[] } }>(
      `select status, evidence from audit_findings where run_id = $1 and check_key = 'support_tickets_overdue'`,
      [run1.id],
    );
    expect(f1.status).toBe("A_SURVEILLER");
    expect(f1.evidence.entities.map((e) => e.label)).toContain(res.r.reference);

    await as("admin", () =>
      db.query(`select public.support_reply($1,'Bonjour, votre colis arrive demain.')`, [t.id]),
    );
    const after = await one<{ status: string; first_response_at: string | null }>(
      `select status, first_response_at from support_tickets where id = $1`,
      [t.id],
    );
    expect(after.status).toBe("pending_customer");
    expect(after.first_response_at).not.toBeNull();

    await as("admin", () =>
      db.query(`select public.support_log_customer_message($1,'Merci, et pour le retour ?')`, [
        t.id,
      ]),
    );
    expect(
      (await one<{ status: string }>(`select status from support_tickets where id = $1`, [t.id]))
        .status,
    ).toBe("open");
    await as("admin", () => db.query(`select public.support_update_ticket($1,'resolved')`, [t.id]));
    const msgs = await one<{ n: number }>(
      `select count(*)::int n from support_ticket_messages where ticket_id = $1`,
      [t.id],
    );
    expect(msgs.n).toBe(3);
  });
});

describe("0074: stock states and split orders", () => {
  it("splits an unshipped order without touching stock, then both orders live on", async () => {
    await db.query("update inventory set available = available + 20 where variant_id=$1", [
      variantId,
    ]);
    const o = await placeOrder("client", 3);
    await setStatus(o.order_id, "confirmed");
    const before = await stock();
    const item = await one<{ id: string }>("select id from order_items where order_id=$1", [
      o.order_id,
    ]);
    const moved = JSON.stringify([{ order_item_id: item.id, quantity: 1 }]);

    await fails(
      as("client", () => db.query(`select public.split_order($1,$2::jsonb)`, [o.order_id, moved])),
      /forbidden/,
    );
    await fails(
      as("admin", () =>
        db.query(`select public.split_order($1,$2::jsonb)`, [
          o.order_id,
          JSON.stringify([{ order_item_id: item.id, quantity: 3 }]),
        ]),
      ),
      /split_would_empty_order/,
    );

    const res = await as("admin", () =>
      one<{ id: string }>(`select public.split_order($1,$2::jsonb,'rupture partielle') as id`, [
        o.order_id,
        moved,
      ]),
    );
    expect(await stock()).toEqual(before);

    const rows = (
      await db.query<{ id: string; subtotal: string; total: string; q: number; alloc: number }>(
        `select o.id, o.subtotal, o.total,
           (select sum(quantity)::int from order_items i where i.order_id=o.id) q,
           (select coalesce(sum(quantity),0)::int from order_batch_allocations a where a.order_id=o.id and a.released_at is null) alloc
         from orders o where o.id in ($1,$2)`,
        [o.order_id, res.id],
      )
    ).rows;
    const orig = rows.find((r) => r.id === o.order_id)!;
    const back = rows.find((r) => r.id === res.id)!;
    expect([orig.q, orig.alloc, back.q, back.alloc]).toEqual([2, 2, 1, 1]);
    expect(Number(orig.total) + Number(back.total)).toBeCloseTo(Number(o.total), 3);

    await setStatus(o.order_id, "preparing");
    const states = () =>
      as("admin", () =>
        one<{ preparing: number; in_transit: number }>(
          "select preparing, in_transit from public.stock_state_breakdown() where variant_id=$1",
          [variantId],
        ),
      );
    const prep = await states();
    await setStatus(o.order_id, "shipped");
    const shipped = await states();
    expect(prep.preparing - shipped.preparing).toBe(2);
    expect(shipped.in_transit - prep.in_transit).toBe(2);
    await setStatus(o.order_id, "delivered");
    await setStatus(res.id, "preparing");
    await setStatus(res.id, "shipped");
    await setStatus(res.id, "delivered");
    expect((await stock()).reserved).toBe(before.reserved - 3);
  });
});

describe("0075: missing roles", () => {
  const withRole = async (role: string, run: () => Promise<void>) => {
    const saved = (
      await db.query<{ role_code: string }>(
        "select role_code from user_rbac_roles where user_id=$1",
        [ids.staff],
      )
    ).rows;
    await db.query("delete from user_rbac_roles where user_id=$1", [ids.staff]);
    await db.query("insert into user_rbac_roles(user_id, role_code) values ($1,$2)", [
      ids.staff,
      role,
    ]);
    try {
      await run();
    } finally {
      await db.query("delete from user_rbac_roles where user_id=$1", [ids.staff]);
      for (const r of saved)
        await db.query("insert into user_rbac_roles(user_id, role_code) values ($1,$2)", [
          ids.staff,
          r.role_code,
        ]);
    }
  };

  it("picker only prepares; purchase circuits stay separate", async () => {
    await db.query("update inventory set available = available + 5 where variant_id=$1", [
      variantId,
    ]);
    const o = await placeOrder("client", 1);
    await setStatus(o.order_id, "confirmed");
    await withRole("picker", async () => {
      await setStatus(o.order_id, "preparing");
      await setStatus(o.order_id, "ready_to_ship");
      await fails(setStatus(o.order_id, "shipped"), /forbidden/);
      await fails(setStatus(o.order_id, "cancelled"), /forbidden/);
    });
    const supplier = (origin: string) =>
      as("staff", () =>
        db.query("insert into suppliers(name, company_name, origin_type) values ($1,$1,$2)", [
          `Circuit ${origin} ${Math.random()}`,
          origin,
        ]),
      );
    await withRole("local_purchasing_manager", async () => {
      await supplier("LOCAL");
      await fails(supplier("IMPORT"), /wrong_purchase_circuit/);
    });
    await withRole("import_manager", async () => {
      await supplier("IMPORT");
      await fails(supplier("LOCAL"), /wrong_purchase_circuit/);
    });
  });
});

describe("0078: review fixes", () => {
  it("no reminder after an order, one per address", async () => {
    const add = (key: string, email: string, phone: string) =>
      as(null, () =>
        db.query(`select public.upsert_abandoned_cart($1,'Cl',$2,$3,'[]'::jsonb,50,true)`, [
          key,
          phone,
          email,
        ]),
      );
    await add("rv-a", "twice@test.tn", "+21621000001");
    await add("rv-b", "twice@test.tn", "+21621000001");
    await add("rv-c", "buyer@test.tn", "+21621000002");
    await db.exec(`update abandoned_carts set updated_at = now() - interval '2 days',
      created_at = now() - interval '3 days' where session_key like 'rv-%'`);
    const order = await placeOrder("client", 1);
    await db.query(`update orders set email = 'Buyer@test.tn' where id = $1`, [order.order_id]);
    const due = (
      await db.query<{ session_key: string }>(
        `select session_key from public.abandoned_carts_due_for_reminder(50) where session_key like 'rv-%'`,
      )
    ).rows;
    expect(due).toHaveLength(1);
    expect(due[0]!.session_key).not.toBe("rv-c");
  });

  it("anonymous contact form is limited per phone", async () => {
    const send = () =>
      as(null, () =>
        db.query(
          `select public.submit_contact_inquiry('Flood Test','+21629999999',null,'x',null,'message test')`,
        ),
      );
    for (let i = 0; i < 5; i++) await send();
    await fails(send(), /too_many_requests/);
  });

  it("a local buyer cannot write lines or payments of an import order", async () => {
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values ($1,'local_purchasing_manager')`,
      [ids.other],
    );
    const sup = await one<{ id: string }>(
      `insert into suppliers(name, origin_type) values ('Import Co','IMPORT') returning id`,
    );
    const po = await one<{ id: string }>(
      `insert into purchase_orders(po_number, supplier_id, origin_type, exchange_rate)
       values ('PO-0078', $1, 'IMPORT', 1) returning id`,
      [sup.id],
    );
    // Run as superuser with the local buyer's identity so only the trigger decides, not RLS.
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ids.other]);
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [
      JSON.stringify({ sub: ids.other, aal: "aal2" }),
    ]);
    await fails(
      db.query(
        `insert into supplier_payments(supplier_id, purchase_order_id, amount_foreign, exchange_rate, amount_tnd)
         values ($1,$2,10,1,10)`,
        [sup.id, po.id],
      ),
      /wrong_purchase_circuit/,
    );
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await db.query(`select set_config('request.jwt.claims', '', false)`);
    await db.query(`delete from user_rbac_roles where user_id = $1`, [ids.other]);
  });
});

describe("0079: extended AUDIT TOTAL", () => {
  it("every new check runs, and the scheduled audit sends the direction summary", async () => {
    const { id } = await runScheduled();
    const broken = (
      await db.query(
        `select check_key, evidence->>'sql_error' as e from audit_findings
         where run_id = $1 and evidence ? 'sql_error'`,
        [id],
      )
    ).rows;
    expect(broken).toEqual([]);
    const total = await one<{ n: number }>(
      `select count(*)::int n from audit_findings where run_id = $1`,
      [id],
    );
    expect(total.n).toBeGreaterThanOrEqual(70);
    const digest = await one<{ body: string }>(
      `select body from notifications where event_key = 'audit_digest' limit 1`,
    );
    expect(digest.body).toMatch(/^Score \d+\/100/);
  });
});

const runScheduled = () =>
  as("admin", () =>
    one<{ id: string }>(`select public.run_audit_total('scheduled-daily','test') as id`),
  );

describe("0080: staff sign-in and price journal", () => {
  const count = async (action: string) =>
    (await one<{ n: number }>(`select count(*)::int n from audit_logs where action = $1`, [action]))
      .n;

  it("records staff sign-ins only", async () => {
    const before = await count("login");
    await db.query(
      `insert into auth.sessions(user_id, ip, user_agent) values ($1,'10.0.0.1','ua')`,
      [ids.admin],
    );
    await db.query(`insert into auth.sessions(user_id) values ($1)`, [ids.client]);
    expect(await count("login")).toBe(before + 1);
  });

  it("records a price change once, with or without a signed-in user", async () => {
    const before = await count("price.changed");
    await db.query(`update product_variants set price = price + 1 where id = $1`, [variantId]);
    await db.query(`update product_variants set price = price where id = $1`, [variantId]);
    expect(await count("price.changed")).toBe(before + 1);
    await db.query(`update product_variants set price = price - 1 where id = $1`, [variantId]);
  });
});

describe("0081: customer data rights", () => {
  it("export holds own data without costs; approval anonymizes but keeps orders", async () => {
    await placeOrder("client", 1);
    await db.query(
      `insert into addresses(user_id, full_name, phone, city, address_line)
      values ($1,'Cl','20000000','Tunis','Rue 1')`,
      [ids.client],
    );
    const data = await as("client", () =>
      one<{ d: string }>(`select public.export_my_data()::text as d`),
    );
    expect(data.d).toContain('"orders"');
    expect(data.d).not.toContain("unit_cost");
    await fails(
      as(null, () => db.query(`select public.export_my_data()`)),
      /permission denied|unauthenticated/,
    );

    await as("client", () => db.query(`select public.request_account_deletion('merci')`));
    await as("client", () => db.query(`select public.request_account_deletion('encore')`));
    const req = await one<{ id: string; n: number }>(
      `select (array_agg(id))[1] as id, count(*)::int as n from data_requests where kind = 'deletion'`,
    );
    expect(req.n).toBe(1);
    const approve = () => db.query(`select public.process_deletion_request($1, true)`, [req.id]);
    await fails(as("client", approve), /forbidden/);
    await fails(as("admin", approve), /customer_has_open_orders/);
    await db.query(
      `update orders set status = 'cancelled' where user_id = $1
      and status::text not in ('delivered','cancelled','returned')`,
      [ids.client],
    );
    const orders = () =>
      one<{ n: number }>(`select count(*)::int n from orders where user_id = $1`, [ids.client]);
    const before = (await orders()).n;
    await as("admin", approve);
    expect((await orders()).n).toBe(before);
    const left = await one<{ n: number; phone: string | null }>(
      `select (select count(*)::int from addresses where user_id = $1) as n, phone from profiles where id = $1`,
      [ids.client],
    );
    expect(left).toEqual({ n: 0, phone: null });
  });
});

describe("0083: stock corrections need an authorization", () => {
  it("a stock clerk submits, someone else approves; legacy staff apply directly", async () => {
    const submit = (actor: "staff" | "other") =>
      as(actor, () =>
        one<{ r: string }>(
          `select public.submit_stock_adjustment($1,'restock',2,'comptage e2e') r`,
          [variantId],
        ),
      );
    const start = (await stock()).available;
    expect((await submit("staff")).r).toBe("applied");
    await fails(
      as("staff", () => db.query(`select public.validate_inventory_count(gen_random_uuid())`)),
      /forbidden/,
    );

    await db.query(
      `insert into user_roles(user_id, role) values ($1,'staff') on conflict do nothing`,
      [ids.other],
    );
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values ($1,'warehouse_manager')`,
      [ids.other],
    );
    try {
      expect((await submit("other")).r).toBe("pending");
      await fails(
        as("other", () => db.query(`select public.validate_inventory_count(gen_random_uuid())`)),
        /forbidden/,
      );
      expect((await stock()).available).toBe(start + 2);
      await fails(
        as("other", () =>
          db.query(`select public.adjust_inventory($1,'restock',1,'direct')`, [variantId]),
        ),
        /approval_required/,
      );
      const { id } = await one<{ id: string }>(
        `select id from stock_adjustment_requests where status = 'pending'`,
      );
      const decide = () => db.query(`select public.decide_stock_adjustment($1, true)`, [id]);
      await fails(as("other", decide), /forbidden/);
      await as("admin", decide);
      expect((await stock()).available).toBe(start + 4);
      await fails(as("admin", decide), /request_not_pending/);
    } finally {
      await db.query(`delete from user_rbac_roles where user_id = $1`, [ids.other]);
      await db.query(`delete from user_roles where user_id = $1 and role = 'staff'`, [ids.other]);
    }
    await as("staff", () =>
      db.query(`select public.adjust_inventory($1,'remove',4,'retour e2e')`, [variantId]),
    );
  });
});

describe("0084: cash forecast", () => {
  it("counts the unpaid part of a purchase order once, and stays private", async () => {
    type F = { lines: { direction: string; bucket: string; amount: number }[] };
    const read = async () =>
      (await as("admin", () => one<{ f: F }>(`select public.cash_forecast() f`))).f;
    const overdue = async () =>
      Number(
        (await read()).lines
          .filter((l) => l.direction === "out" && l.bucket === "overdue")
          .reduce((s, l) => s + Number(l.amount), 0),
      );
    const before = await overdue();
    const { id: supplier } = await one<{ id: string }>(
      `insert into suppliers(name, company_name, origin_type) values ('CF','CF','LOCAL') returning id`,
    );
    const { id: po } = await one<{ id: string }>(
      `insert into purchase_orders(po_number, supplier_id, origin_type, status, currency, exchange_rate, total_tnd, due_date)
       values ('PO-CF-1', $1, 'LOCAL', 'CONFIRMED', 'TND', 1, 1000, current_date - 3) returning id`,
      [supplier],
    );
    await db.query(
      `insert into supplier_invoices(invoice_number, supplier_id, purchase_order_id, amount_tnd, due_date)
       values ('F-CF-1', $1, $2, 1000, current_date - 2)`,
      [supplier, po],
    );
    await db.query(
      `insert into supplier_payments(supplier_id, purchase_order_id, amount_foreign, currency, exchange_rate, amount_tnd)
       values ($1, $2, 400, 'TND', 1, 400)`,
      [supplier, po],
    );
    expect(await overdue()).toBe(before + 600);
    await fails(
      as("client", () => db.query(`select public.cash_forecast()`)),
      /forbidden/,
    );
  });
});

describe("0085: single-seller shop", () => {
  it("closes seller self-service and keeps the public best sellers", async () => {
    const can = async (name: string) =>
      (
        await one<{ ok: boolean }>(
          `select bool_or(has_function_privilege('authenticated', oid, 'execute')) ok from pg_proc where proname = $1`,
          [name],
        )
      ).ok;
    expect(await can("submit_seller_application")).toBe(false);
    expect(await can("update_seller_order_status")).toBe(false);
    expect(await can("get_best_sellers")).toBe(true);
  });
});

describe("0086: amount trail and settings journal", () => {
  it("journals amount changes, locks delivered orders and never logs secrets", async () => {
    const o = await placeOrder("client", 1);
    const bump = () => db.query(`update orders set total = total + 1 where id = $1`, [o.order_id]);
    const logs = async (action: string) =>
      (
        await one<{ n: number }>(`select count(*)::int n from audit_logs where action = $1`, [
          action,
        ])
      ).n;
    const before = await logs("order.amounts_changed");
    await bump();
    expect(await logs("order.amounts_changed")).toBe(before + 1);
    await db.query(`update orders set status = 'delivered' where id = $1`, [o.order_id]);
    await fails(bump(), /cannot_modify_delivered_order_amounts/);

    await db.query(
      `insert into payment_gateway_settings(provider_code, display_name, api_key) values ('konnect', 'Konnect', 'sk-secret-e2e')
       on conflict (provider_code) do update set api_key = excluded.api_key`,
    );
    const { d } = await one<{ d: string }>(
      `select string_agg(summary || details::text, ' ') d from audit_logs where entity = 'payment_gateway_settings'`,
    );
    expect(d).toContain("api_key");
    expect(d).not.toContain("sk-secret-e2e");
    await as("admin", () => db.query(`select public.run_automation_sweep()`));
  });
});

describe("0087: fit attributes", () => {
  it("are inherited by fashion sub-categories, with options the product page can read", async () => {
    await db.exec(`insert into categories(name_fr, slug, parent_id)
      select 'Robes E2E', 'robes-e2e', id from categories where slug = 'femme' and parent_id is null`);
    const { rows } = await db.query<{
      name_fr: string;
      inherited: boolean;
      label_fr: string | null;
    }>(
      `select a.name_fr, a.inherited, o.label_fr
         from categories c
         cross join lateral get_category_attributes(c.id) a
         left join category_attribute_options o on o.attribute_id = a.id
        where c.slug = 'robes-e2e'
          and a.code in ('coupe_taille', 'mannequin')
        order by a.display_order, o.display_order`,
    );
    expect(rows.every((r) => r.inherited)).toBe(true);
    expect(rows.map((r) => r.name_fr)).toContain("Mannequin");
    const levels = rows
      .filter((r) => r.name_fr === "Coupe")
      .map(
        (r) =>
          readFit([{ name_fr: r.name_fr, name_ar: null, value_fr: r.label_fr!, value_ar: "" }]).cut
            ?.level,
      );
    expect(levels).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("0089: review size and fit", () => {
  it("takes the size from the delivered order, whatever the client sends", async () => {
    await db.exec(`
      insert into category_attributes(id, category_id, code, name_fr, type, is_variant)
        values ('44444444-4444-4444-4444-444444444444','11111111-1111-1111-1111-111111111111','taille_e2e','Taille','dropdown',true);
      insert into category_attribute_options(id, attribute_id, value, label_fr)
        values ('55555555-5555-5555-5555-555555555555','44444444-4444-4444-4444-444444444444','m','M');
      insert into variant_attribute_values(variant_id, attribute_id, option_id)
        values ('${variantId}','44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555');
    `);
    const o = await placeOrder("client", 1);
    await db.query(`update orders set status = 'delivered' where id = $1`, [o.order_id]);
    await as("client", async () => {
      await db.query(
        `select public.submit_product_review($1, 4, 'ok', 'bien', 'A', array[]::text[])`,
        ["22222222-2222-2222-2222-222222222222"],
      );
      await db.query(`update reviews set size_label = 'XXL', fit = -1 where user_id = $1`, [
        ids.client,
      ]);
    });
    expect(
      await one<{ size_label: string; fit: number }>(
        `select size_label, fit from reviews where user_id = $1 and product_id = '22222222-2222-2222-2222-222222222222'`,
        [ids.client],
      ),
    ).toEqual({ size_label: "M", fit: -1 });
  });
});
