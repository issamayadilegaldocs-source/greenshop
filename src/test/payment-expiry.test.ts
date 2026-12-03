// @vitest-environment node
/** Migration 0088 against the real SQL migrations replayed in PGlite. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { categoryRow, DEFAULT_TAIL } from "@/lib/home-config";

const db = new PGlite();
const client = "00000000-0000-0000-0000-0000000000c1";
const staff = "00000000-0000-0000-0000-0000000000a1";
const variant = "33333333-3333-3333-3333-333333333333";

const one = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0] as T;

async function as<T>(role: "anon" | "authenticated", sub: string, fn: () => Promise<T>) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

const stock = () =>
  one<{ available: number; reserved: number }>(
    "select available, reserved from inventory where variant_id=$1",
    [variant],
  );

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
  await db.exec(`
    insert into auth.users(id,email) values ('${client}','client@test.tn'),('${staff}','staff@test.tn');
    insert into user_roles(user_id, role) values ('${staff}','staff') on conflict do nothing;
    insert into categories(id,name_fr,slug) values ('11111111-1111-1111-1111-111111111111','Cat','cat-pay');
    insert into products(id,category_id,name_fr,slug,sku,price,status,published_at)
      values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Produit','prod-pay','SKU-PAY',100,'published',now());
    insert into product_variants(id,product_id,sku,price,is_default)
      values ('${variant}','22222222-2222-2222-2222-222222222222','SKU-PAY-V',100,true);
    insert into payment_gateway_settings(provider_code, display_name, is_enabled)
      values ('konnect','Konnect',true) on conflict (provider_code) do update set is_enabled = true;
  `);
  await as("authenticated", staff, () =>
    db.query(`select public.adjust_inventory($1,'restock',5,'stock initial')`, [variant]),
  );
}, 180_000);

afterAll(() => db.close());

describe("0088: unpaid online orders expire", () => {
  it("offers a gateway at checkout only once it has its credentials", async () => {
    const offered = () =>
      as(
        "anon",
        "",
        async () =>
          (await db.query(`select provider_code from public.get_public_payment_methods()`)).rows,
      );
    expect(await offered()).toEqual([]);
    await db.query(
      `update payment_gateway_settings set api_key = 'k', merchant_or_wallet_id = 'w' where provider_code = 'konnect'`,
    );
    expect(await offered()).toEqual([{ provider_code: "konnect" }]);
  });

  it("accepts an online order, cancels it once stale and releases its stock", async () => {
    const before = await stock();
    const { r } = await as("anon", "", () =>
      one<{ r: { order_id: string } }>(
        `select public.create_order('Client Online','+21620877777','Tunis','Rue de test 12',null,null,$1::jsonb,null,false,null,'konnect') as r`,
        [JSON.stringify([{ variant_id: variant, quantity: 1 }])],
      ),
    );
    expect((await stock()).reserved).toBe(before.reserved + 1);
    const expire = async () =>
      (await one<{ n: number }>(`select public.expire_unpaid_online_orders(120) n`)).n;
    await expect(as("authenticated", client, expire)).rejects.toThrow(/permission denied/);
    expect(await expire()).toBe(0);
    await db.query(`update orders set created_at = now() - interval '3 hours' where id = $1`, [
      r.order_id,
    ]);
    expect(await expire()).toBe(1);
    const order = await one<{ status: string }>(`select status from orders where id = $1`, [
      r.order_id,
    ]);
    expect(order.status).toBe("cancelled");
    expect(await stock()).toEqual(before);
    // The late-payment journal row written by confirmPayment fits the table.
    await db.query(
      `insert into audit_logs(module, action, entity, entity_id, summary, details)
       values ('orders', 'payment.late', 'orders', $1, 'test', '{}'::jsonb)`,
      [r.order_id],
    );
  });
});

describe("the server key can do its work", () => {
  // Production default privileges give service_role no read or write on new tables.
  it.each([
    ["ai_provider_settings", "select"],
    ["ai_usage_logs", "insert"],
    ["payment_gateway_settings", "select"],
    ["orders", "update"],
  ])("%s: %s", async (table, privilege) => {
    const { ok } = await one<{ ok: boolean }>(
      `select has_table_privilege('service_role', 'public.${table}', '${privilege}') ok`,
    );
    expect(ok).toBe(true);
  });

  it("also on tables created later", async () => {
    await db.exec("create table public.later_probe(id int)");
    const { ok } = await one<{ ok: boolean }>(
      `select has_table_privilege('service_role', 'public.later_probe', 'select') ok`,
    );
    expect(ok).toBe(true);
  });
});

describe("0099: home page blocks", () => {
  it("seeds exactly the blocks the page showed before, after the existing sections", async () => {
    const { rows } = await db.query<{ section_key: string; config: unknown }>(
      `select section_key, config from homepage_sections
       where display_order > 8 order by display_order`,
    );
    expect(rows.map((r) => r.section_key)).toEqual(DEFAULT_TAIL.map((s) => s.section_key));
    rows.forEach((r, i) =>
      expect(categoryRow(r.config)).toEqual(categoryRow(DEFAULT_TAIL[i]!.config)),
    );
  });
});
