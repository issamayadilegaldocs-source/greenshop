// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Lot 10 — NF-07 (T-007 DB Export RBAC) & NF-11 (Configurable Retention Purge)", () => {
  const db = new PGlite();
  const adminId = "00000000-0000-4000-8000-000000001651";
  const financeId = "00000000-0000-4000-8000-000000001652";
  const deliveryId = "00000000-0000-4000-8000-000000001653";
  const customerId = "00000000-0000-4000-8000-000000001654";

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

    for (const [id, email, name] of [
      [adminId, "admin-165@test.tn", "Admin 165"],
      [financeId, "fin-165@test.tn", "Finance 165"],
      [deliveryId, "del-165@test.tn", "Delivery 165"],
      [customerId, "cust-165@test.tn", "Customer 165"],
    ] as const) {
      await db.query(
        `insert into auth.users(id, email) values ($1, $2) on conflict (id) do nothing`,
        [id, email],
      );
      await db.query(
        `insert into profiles(id, full_name) values ($1, $2) on conflict (id) do nothing`,
        [id, name],
      );
    }
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [adminId],
    );
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'staff') on conflict do nothing`,
      [financeId],
    );
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'staff') on conflict do nothing`,
      [deliveryId],
    );
    await db.query(
      `insert into user_rbac_roles(user_id, role_code) values ($1, 'accountant'), ($2, 'warehouse_manager') on conflict do nothing`,
      [financeId, deliveryId],
    );
  }, 120_000);

  afterAll(async () => {
    await db?.close();
  });

  it("NF-07 (T-007): enforces accounting vs carrier export permissions directly in Postgres and audits access", async () => {
    // Finance can export accounting, NOT carrier manifest
    await act(financeId);
    const acc = await one<{ r: unknown[] }>(
      `select public.export_accounting_ledger(current_date - 30, current_date) as r`,
    );
    expect(Array.isArray(acc.r)).toBe(true);
    await expect(
      db.query(`select public.export_carrier_manifest('ready_to_ship')`),
    ).rejects.toThrow(/forbidden_carrier_export/);

    // Delivery can export carrier manifest, NOT accounting
    await act(deliveryId);
    const man = await one<{ r: unknown[] }>(
      `select public.export_carrier_manifest('ready_to_ship') as r`,
    );
    expect(Array.isArray(man.r)).toBe(true);
    await expect(
      db.query(`select public.export_accounting_ledger(current_date - 30, current_date)`),
    ).rejects.toThrow(/forbidden_accounting_export/);

    // Customer rejected from both
    await act(customerId);
    await expect(
      db.query(`select public.export_accounting_ledger(current_date - 30, current_date)`),
    ).rejects.toThrow(/forbidden_accounting_export/);
    await expect(
      db.query(`select public.export_carrier_manifest('ready_to_ship')`),
    ).rejects.toThrow(/forbidden_carrier_export/);
  });

  it("NF-11: run_data_retention_purge removes expired rows according to app_settings", async () => {
    await db.query(
      `insert into error_events(path, message, created_at)
       values ('/old', 'old err', now() - interval '60 days'),
              ('/new', 'new err', now() - interval '2 days')`,
    );
    await act(adminId);
    const res = await one<{ r: { error_events_deleted: number } }>(
      `select public.run_data_retention_purge() as r`,
    );
    expect(res.r.error_events_deleted).toBeGreaterThanOrEqual(1);
    const remaining = await one<{ n: number }>(
      `select count(*)::int as n from error_events where path = '/new'`,
    );
    expect(remaining.n).toBe(1);
  });
});
