// @vitest-environment node
/** Migrations 0121 and 0122 against the real SQL migrations replayed in PGlite. */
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

describe("closed periods and product states", () => {
  it("refuses changes inside a closed period and keeps reopening for administrators", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);
    const old = await one<{ id: string }>(
      `insert into operating_expenses(category, label, amount_tnd, expense_date) values ('rent', 'loyer', 10, '2020-01-10') returning id`,
    );
    await db.query(`select set_finance_period_lock('2020-01-31', 'janvier clos')`);
    await expect(
      db.query(`update operating_expenses set amount_tnd = 11 where id = $1`, [old.id]),
    ).rejects.toThrow(/period_locked/);
    await expect(
      db.query(`delete from operating_expenses where id = $1`, [old.id]),
    ).rejects.toThrow(/period_locked/);
    await expect(
      db.query(
        `insert into finance_entries(entry_type, amount, dedupe_key, created_at) values ('damage_loss', 1, 'x', '2020-01-31T22:00:00Z')`,
      ),
    ).rejects.toThrow(/period_locked/);
    await db.query(
      `insert into finance_entries(entry_type, amount, dedupe_key) values ('damage_loss', 1, 'y')`,
    );
    // Regardless of session timezone (UTC, Pacific/Honolulu, etc.), today in Africa/Tunis is rejected
    for (const tz of ["UTC", "Pacific/Honolulu", "Asia/Tokyo"]) {
      await db.query(`set timezone = '${tz}'`);
      await expect(
        db.query(
          `select set_finance_period_lock((now() at time zone 'Africa/Tunis')::date, 'trop tôt')`,
        ),
      ).rejects.toThrow(/period_not_finished/);
    }
    await db.query(`set timezone = 'UTC'`);
    await db.query(`select set_finance_period_lock(null, 'réouverture')`);
    await db.query(`delete from operating_expenses where id = $1`, [old.id]);
  });

  it("accepts the ready to publish state", async () => {
    const r = await one<{ n: number }>(
      `select count(*)::int n from pg_proc where prosrc like '%''paused'', ''ready''%'`,
    );
    expect(r.n).toBeGreaterThan(0);
    await db.query(`select 'ready'::public.product_status`);
  });
});
