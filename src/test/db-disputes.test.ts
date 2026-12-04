// @vitest-environment node
/** Migration 0110 against the real SQL migrations replayed in PGlite. */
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

describe("carrier disputes", () => {
  it("records a lost parcel and keeps the follow-up history", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    const order = await one<{ id: string }>(
      `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state)
       values ('T-LOST', 'X', '20111222', 'Tunis', 'rue', 'shipped', 'unpaid', 'cod', 10, 0, 0, 10, 'consumed') returning id`,
    );
    await db.query(
      `insert into delivery_shipments(order_id, order_reference, customer_name, customer_phone, city, address, tracking_number, status)
       values ($1, 'T-LOST', 'X', '20111222', 'Tunis', 'rue', 'FD9', 'lost')`,
      [order.id],
    );
    await expect(db.query(`select open_delivery_dispute('nope', 'perdu', 10)`)).rejects.toThrow(
      /shipment_not_found/,
    );
    const d = await one<{ id: string }>(
      `select open_delivery_dispute('fd9', 'colis perdu', 10) as id`,
    );
    await db.query(`select follow_up_delivery_dispute($1, 'remboursé', 'resolved')`, [d.id]);
    expect((await db.query(`select 1 from delivery_dispute_events`)).rows).toHaveLength(2);
    await act(await user());
    await expect(
      db.query(`select follow_up_delivery_dispute($1, 'x2', 'open')`, [d.id]),
    ).rejects.toThrow(/forbidden/);
  });
});
