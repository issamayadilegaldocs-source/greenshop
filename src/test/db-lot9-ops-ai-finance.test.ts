// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Lot 9 — F-42 (Incidents), F-43 (Saved Views), F-45 (Dry-Run), F-48 (Connectors), F-40 (Dual Expense Validation)", () => {
  const db = new PGlite();
  const adminA = "00000000-0000-4000-8000-000000001641";
  const adminB = "00000000-0000-4000-8000-000000001642";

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
      [adminA, "admin-a-0164@test.tn", "Admin A"],
      [adminB, "admin-b-0164@test.tn", "Admin B"],
    ] as const) {
      await db.query(
        `insert into auth.users(id, email) values ($1, $2) on conflict (id) do nothing`,
        [id, email],
      );
      await db.query(
        `insert into profiles(id, full_name) values ($1, $2) on conflict (id) do nothing`,
        [id, name],
      );
      await db.query(
        `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
        [id],
      );
    }
  }, 120_000);

  afterAll(async () => {
    await db?.close();
  });

  it("F-40: expenses above configurable threshold require a second distinct approver", async () => {
    await act(adminA);
    const exp = await one<{ id: string; approval_status: string }>(
      `insert into operating_expenses(category, label, amount_tnd, expense_date, created_by)
       values ('marketing', 'Campagne Meta', 750.000, current_date, $1) returning id, approval_status`,
      [adminA],
    );
    expect(exp.approval_status).toBe("pending_approval");

    // Creator cannot self-approve
    await expect(
      db.query(`select public.approve_operating_expense($1, true)`, [exp.id]),
    ).rejects.toThrow(/dual_validation_requires_second_approver/);

    // Second admin approves cleanly
    await act(adminB);
    const res = await one<{ r: { approval_status: string } }>(
      `select public.approve_operating_expense($1, true) as r`,
      [exp.id],
    );
    expect(res.r.approval_status).toBe("approved");
  });

  it("F-42, F-43, F-45, F-48: incident queue, saved views, 7-day dry-run, and connector health degraded mode", async () => {
    await act(adminA);
    const inc = await one<{ id: string }>(
      `insert into ops_incidents(severity, category, title) values ('high', 'carrier', 'Aramex timeout') returning id`,
    );
    expect(inc.id).toBeTruthy();

    const sv = await one<{ id: string }>(
      `insert into admin_saved_views(user_id, screen_key, name, filters)
       values ($1, 'orders', 'Express à expédier', '{"mode":"express"}'::jsonb) returning id`,
      [adminA],
    );
    expect(sv.id).toBeTruthy();

    const dry = await one<{ r: { dry_run: boolean; simulated_days: number } }>(
      `select public.simulate_automation_dry_run('pending_order', 7) as r`,
    );
    expect(dry.r.dry_run).toBe(true);
    expect(dry.r.simulated_days).toBe(7);

    // Two consecutive failures put the connector into degraded_mode (B9)
    await db.query(`select public.record_connector_health('aramex_tn', false, 'http_503')`);
    const degraded = await one<{ r: { degraded_mode: boolean; last_status: string } }>(
      `select public.record_connector_health('aramex_tn', false, 'http_503') as r`,
    );
    expect(degraded.r.degraded_mode).toBe(true);
    expect(degraded.r.last_status).toBe("degraded");

    const ok = await one<{ r: { degraded_mode: boolean; last_success_at: string | null } }>(
      `select public.record_connector_health('aramex_tn', true, null) as r`,
    );
    expect(ok.r.degraded_mode).toBe(false);
    expect(ok.r.last_success_at).toBeTruthy();
  });
});
