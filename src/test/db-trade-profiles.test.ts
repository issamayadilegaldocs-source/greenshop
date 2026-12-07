// @vitest-environment node
/** Database tests for 0179: product trade profile (IMPORT / LOCAL / EXPORT, customs, VAT). */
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

const ADMIN_ID = "00000000-0000-4000-8000-000000000179";
const STAFF_ID = "00000000-0000-4000-8000-000000000180";
const CUSTOMER_ID = "00000000-0000-4000-8000-000000000181";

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
    insert into auth.users(id, email) values ('${ADMIN_ID}', 'admin-trade@test.tn'), ('${STAFF_ID}', 'staff-trade@test.tn'), ('${CUSTOMER_ID}', 'client-trade@test.tn');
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

async function asUser<T>(id: string, fn: () => Promise<T>): Promise<T> {
  await act(id);
  await db.exec("set role authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

const save = (productId: string, profile: unknown) =>
  db.query(`select public.save_product_trade_profile($1, $2::jsonb)`, [
    productId,
    JSON.stringify(profile),
  ]);

describe("Profil import / export des produits (0179)", () => {
  let productId: string;
  const PM_ID = "00000000-0000-4000-8000-000000000182";

  beforeAll(async () => {
    const c = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('trade-cat', 'Cat', 'قسم', true) returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('trade-p', 'TRADE-01', 'Bouilloire', 'غلاية', $1, 89.000, 'published') returning id`,
      [c.id],
    );
    productId = p.id;
    await db.query(`insert into auth.users(id, email) values ($1, 'pm-trade@test.tn')`, [PM_ID]);
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'staff') on conflict do nothing`,
      [PM_ID],
    );
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values ($1, 'product_manager') on conflict do nothing`,
      [PM_ID],
    );
  });

  it("admin saves an IMPORT profile; the customs code keeps digits only; the save is audited", async () => {
    await act(ADMIN_ID);
    await save(productId, {
      trade_type: "import",
      hs_code: "8516.71 00",
      origin_country: "Chine",
      customs_duty_pct: 20,
      consumption_tax_pct: "10",
      vat_rate_pct: 19,
      cost_assumptions: { supplier_unit_price: 10, currency: "USD", exchange_rate: 3.1 },
    });
    const row = await one<{
      trade_type: string;
      hs_code: string;
      origin_country: string;
      customs_duty_pct: string;
      consumption_tax_pct: string;
      vat_rate_pct: string;
      cost_assumptions: { currency: string };
      updated_by: string;
    }>(`select * from product_trade_profiles where product_id = $1`, [productId]);
    expect(row.trade_type).toBe("IMPORT");
    expect(row.hs_code).toBe("85167100");
    expect(row.origin_country).toBe("Chine");
    expect(Number(row.customs_duty_pct)).toBe(20);
    expect(Number(row.consumption_tax_pct)).toBe(10);
    expect(Number(row.vat_rate_pct)).toBe(19);
    expect(row.cost_assumptions.currency).toBe("USD");
    expect(row.updated_by).toBe(ADMIN_ID);
    const audit = await one<{ n: number }>(
      `select count(*)::int n from audit_logs where action = 'products.trade_profile_saved' and entity_id = $1`,
      [productId],
    );
    expect(audit.n).toBe(1);
  });

  it("updates in place: switching to EXPORT with the store VAT rate (null)", async () => {
    await act(ADMIN_ID);
    await save(productId, {
      trade_type: "EXPORT",
      destination_country: "France",
      vat_rate_pct: "",
    });
    const row = await one<{
      trade_type: string;
      vat_rate_pct: string | null;
      hs_code: string | null;
      n: number;
    }>(
      `select trade_type, vat_rate_pct, hs_code, (select count(*)::int from product_trade_profiles) n
         from product_trade_profiles where product_id = $1`,
      [productId],
    );
    expect(row.trade_type).toBe("EXPORT");
    expect(row.vat_rate_pct).toBeNull();
    expect(row.hs_code).toBeNull();
    expect(row.n).toBe(1);
  });

  it("rejects bad values", async () => {
    await act(ADMIN_ID);
    await expect(save(productId, { trade_type: "TRANSIT" })).rejects.toThrow(/invalid_trade_type/);
    await expect(save(productId, { hs_code: "85" })).rejects.toThrow(/invalid_hs_code/);
    await expect(save(productId, { customs_duty_pct: -1 })).rejects.toThrow(/invalid_rate/);
    await expect(save(productId, { vat_rate_pct: 80 })).rejects.toThrow(/invalid_vat_rate/);
    await expect(save(productId, { cost_assumptions: [1] })).rejects.toThrow(/cost_assumptions/);
    await expect(save("00000000-0000-4000-8000-0000000009ff", {})).rejects.toThrow(
      /product_not_found/,
    );
  });

  it("product managers may save; plain staff and customers may not", async () => {
    await act(PM_ID);
    await save(productId, { trade_type: "LOCAL" });
    await act(STAFF_ID);
    await expect(save(productId, { trade_type: "IMPORT" })).rejects.toThrow(/forbidden/);
    await act(CUSTOMER_ID);
    await expect(save(productId, { trade_type: "IMPORT" })).rejects.toThrow(/forbidden/);
    await act(null);
    await expect(save(productId, { trade_type: "IMPORT" })).rejects.toThrow(/not_authenticated/);
  });

  it("rows are readable by product managers only, never by customers, and not writable directly", async () => {
    const count = `select count(*)::int n from product_trade_profiles`;
    expect((await asUser(PM_ID, () => one<{ n: number }>(count))).n).toBe(1);
    expect((await asUser(CUSTOMER_ID, () => one<{ n: number }>(count))).n).toBe(0);
    await expect(
      asUser(ADMIN_ID, () =>
        db.query(`update product_trade_profiles set customs_duty_pct = 99 where product_id = $1`, [
          productId,
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
