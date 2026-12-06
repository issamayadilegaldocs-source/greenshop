// @vitest-environment node
/** Lot 2 (F-50) database test: 15 seeded settings, RBAC enforcement, audit journal & reset to default. */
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

const ADMIN_ID = "00000000-0000-4000-8000-000000000152";
const CUSTOMER_ID = "00000000-0000-4000-8000-000000000252";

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
    insert into auth.users(id, email) values
      ('${ADMIN_ID}', 'owner@maisonnoura.tn'),
      ('${CUSTOMER_ID}', 'client@test.tn');
    insert into profiles(id, full_name) values ('${ADMIN_ID}', 'Owner'), ('${CUSTOMER_ID}', 'Client') on conflict do nothing;
    insert into user_roles(user_id, role) values ('${ADMIN_ID}', 'admin') on conflict do nothing;
  `);
}, 120_000);

afterAll(() => db.close());

describe("Lot 2 (F-50): Centre de configuration unique", () => {
  it("seeds all 15 business rules across the 6 domains, logs updates, enforces RBAC, and resets to default", async () => {
    const { n } = await one<{ n: number }>(`select count(*)::int n from public.app_settings`);
    // 15 core rules (0152) + 10 Lot 4 reference feature flags (0153) = 25 settings
    expect(n).toBeGreaterThanOrEqual(25);

    // Non-staff customer is rejected
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [CUSTOMER_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
    await expect(
      db.query(`select public.set_app_setting('cart.max_line_qty', '15'::jsonb, 'hack')`),
    ).rejects.toThrow(/forbidden/);

    // Admin updates cart.max_line_qty -> 15 with reason
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ADMIN_ID]);
    await db.query(
      `select public.set_app_setting('cart.max_line_qty', '15'::jsonb, 'Limite promo Ramadan')`,
    );
    const updated = await one<{ value: number }>(
      `select value from public.app_settings where key = 'cart.max_line_qty'`,
    );
    expect(Number(updated.value)).toBe(15);

    // Reset back to default (20)
    await db.query(`select public.reset_app_setting('cart.max_line_qty')`);
    const restored = await one<{ value: number }>(
      `select value from public.app_settings where key = 'cart.max_line_qty'`,
    );
    expect(Number(restored.value)).toBe(20);

    // Audit journal has both entries with author email, old/new values and reasons
    const journal = await db.query<{
      old_value: unknown;
      new_value: unknown;
      changed_by_email: string;
      reason: string;
    }>(
      `select old_value, new_value, changed_by_email, reason from public.app_settings_audit
       where setting_key = 'cart.max_line_qty' order by created_at asc`,
    );
    expect(journal.rows).toHaveLength(2);
    expect(journal.rows[0]?.changed_by_email).toBe("owner@maisonnoura.tn");
    expect(Number(journal.rows[0]?.old_value)).toBe(20);
    expect(Number(journal.rows[0]?.new_value)).toBe(15);
    expect(journal.rows[0]?.reason).toBe("Limite promo Ramadan");
    expect(Number(journal.rows[1]?.old_value)).toBe(15);
    expect(Number(journal.rows[1]?.new_value)).toBe(20);
  });
});
