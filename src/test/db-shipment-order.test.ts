// @vitest-environment node
/** Migration 0111 against the real SQL migrations replayed in PGlite. */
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

describe("parcel status moves the order", () => {
  it("delivers or returns through normal transitions, and reports refusals", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    const parcel = async (ref: string, status: string) => {
      const o = await one<{ id: string }>(
        `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state)
         values ($1, 'X', '20111222', 'Tunis', 'rue', $2, 'unpaid', 'cod', 10, 0, 0, 10, 'consumed') returning id`,
        [ref, status],
      );
      const s = await one<{ id: string }>(
        `insert into delivery_shipments(order_id, order_reference, customer_name, customer_phone, city, address, status)
         values ($1, $2, 'X', '20111222', 'Tunis', 'rue', 'in_transit') returning id`,
        [o.id, ref],
      );
      return { order: o.id, ship: s.id };
    };
    const set = async (id: string, st: string) =>
      (
        await one<{ r: { refused: string | null } }>(`select set_shipment_status($1, $2) as r`, [
          id,
          st,
        ])
      ).r.refused;
    const status = async (id: string) =>
      (await one<{ s: string }>(`select status::text s from orders where id = $1`, [id])).s;

    const a = await parcel("T-DLV", "shipped");
    expect(await set(a.ship, "delivered")).toBeNull();
    expect(await set(a.ship, "delivered")).toBeNull();
    expect(await status(a.order)).toBe("delivered");
    const entries = await db.query<{ n: number }>(
      `select count(*)::int n from finance_entries where order_id = $1 group by entry_type`,
      [a.order],
    );
    expect(entries.rows.length).toBeGreaterThan(0);
    expect(entries.rows.every((r) => r.n === 1)).toBe(true);

    const b = await parcel("T-RTO", "shipped");
    expect(await set(b.ship, "returned_to_origin")).toBeNull();
    expect(await status(b.order)).toBe("return_in_progress");

    const c = await parcel("T-CAN", "cancelled");
    expect(await set(c.ship, "delivered")).toMatch(/invalid_transition/);
    expect(await status(c.order)).toBe("cancelled");
  });
});
