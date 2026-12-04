// @vitest-environment node
/** Migration 0116 against the real SQL migrations replayed in PGlite. */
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

describe("customer retention", () => {
  it("proposes only old customers and anonymises on an administrator's confirmation", async () => {
    const admin = await user();
    const old = await user();
    const fresh = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await db.query(
      `update profiles set full_name = 'Ancien', created_at = now() - interval '5 years' where id = $1`,
      [old],
    );
    await db.query(
      `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state, created_at)
       values ('T-OLD', 'Invite', '20999888', 'Tunis', 'rue', 'delivered', 'paid', 'cod', 10, 0, 0, 10, 'consumed', now() - interval '4 years')`,
    );
    await db.query(
      `insert into customer_notes(customer_key, channel, note) values ('phone:20999888', 'phone', 'x')`,
    );
    await act(old);
    await expect(db.query(`select * from retention_candidates()`)).rejects.toThrow(/forbidden/);
    await act(admin);
    const keys = async () =>
      (
        await db.query<{ customer_key: string }>(`select customer_key from retention_candidates()`)
      ).rows.map((r) => r.customer_key);
    expect(await keys()).toEqual(expect.arrayContaining([old, "phone:20999888"]));
    expect(await keys()).not.toContain(fresh);
    await expect(db.query(`select anonymise_inactive_customer($1)`, [fresh])).rejects.toThrow(
      /not_inactive/,
    );
    await db.query(`select anonymise_inactive_customer($1)`, [old]);
    await db.query(`select anonymise_inactive_customer('phone:20999888')`);
    expect(await keys()).toEqual([]);
    expect(
      (await one<{ n: string | null }>(`select full_name n from profiles where id = $1`, [old])).n,
    ).toBeNull();
    expect((await one<{ n: number }>(`select count(*)::int n from customer_notes`)).n).toBe(0);
    expect(
      (await one<{ n: number }>(`select count(*)::int n from orders where reference = 'T-OLD'`)).n,
    ).toBe(1);
  });
});
