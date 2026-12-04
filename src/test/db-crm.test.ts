// @vitest-environment node
/** Migration 0114 against the real SQL migrations replayed in PGlite. */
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

describe("loyalty expiry and customer merge", () => {
  it("expires only old unused points, once, and only when enabled", async () => {
    const u = await user();
    await db.query(
      `insert into loyalty_accounts(user_id, points_balance, lifetime_points, referral_code) values ($1, 150, 300, 'R1')
       on conflict (user_id) do update set points_balance = 150`,
      [u],
    );
    await db.query(
      `insert into loyalty_transactions(user_id, points_delta, reason, created_at) values
       ($1, 200, 'vieux', now() - interval '14 months'), ($1, -150, 'usage', now() - interval '13 months'),
       ($1, 100, 'recent', now())`,
      [u],
    );
    const run = async () =>
      Number((await one<{ n: number }>(`select expire_loyalty_points() as n`)).n);
    expect(await run()).toBe(0);
    await db.query(`update store_settings set loyalty_expiry_enabled = true`);
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    const a = await one<{ b: number }>(
      `select points_balance b from loyalty_accounts where user_id = $1`,
      [u],
    );
    expect(a.b).toBe(100);
  });
  it("merges reversibly and refuses loops", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    const m = await one<{ id: string }>(`select merge_customers('phone:1', 'phone:2') as id`);
    await db.query(`select merge_customers('phone:2', 'phone:3')`);
    await expect(db.query(`select merge_customers('phone:3', 'phone:1')`)).rejects.toThrow(
      /merge_loop/,
    );
    await expect(db.query(`select merge_customers('phone:1', 'phone:4')`)).rejects.toThrow(
      /already_merged/,
    );
    await db.query(`select unmerge_customers($1)`, [m.id]);
    await db.query(`select merge_customers('phone:1', 'phone:4')`);
  });
});
