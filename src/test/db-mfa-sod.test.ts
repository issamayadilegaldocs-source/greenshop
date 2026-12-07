/**
 * @vitest-environment node
 *
 * PGlite tests for B3 (MFA aal2 server-side enforcement + enrollment guard + Separation of Duties)
 * and B2 (48h backup staleness automatic incident).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("B2 & B3 — MFA aal2 enforcement, SoD, and 48h backup stale incident", () => {
  const db = new PGlite();
  const admin1 = "55555555-5555-4555-8555-555555555551";
  const admin2 = "55555555-5555-4555-8555-555555555552";

  async function act(uid: string | null, aal: "aal1" | "aal2" = "aal1") {
    await db.query(
      `select set_config('request.jwt.claim.sub', $1, false),
              set_config('request.jwt.claim.role', $2, false),
              set_config('request.jwt.claims', $3, false)`,
      [
        uid ?? "",
        uid ? "authenticated" : "anon",
        uid ? JSON.stringify({ sub: uid, role: "authenticated", aal }) : "",
      ],
    );
  }

  async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
    const res = await db.query<T>(sql, params);
    return res.rows[0]!;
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

    await db.query(
      `insert into auth.users(id, email) values ($1, 'a1@mfa.tn'), ($2, 'a2@mfa.tn')`,
      [admin1, admin2],
    );
    await db.query(`insert into user_roles(user_id, role) values ($1, 'admin'), ($2, 'admin')`, [
      admin1,
      admin2,
    ]);
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it("B3: refuses enabling MFA requirement without an enrolled admin; enforces aal2 when enabled", async () => {
    await act(admin1, "aal1");
    // No admin enrolled in auth.mfa_factors -> activation refused
    await expect(
      db.query(
        `update app_settings set value = 'true'::jsonb where key = 'security.mfa_required_admin_finance'`,
      ),
    ).rejects.toThrow(/mfa_admin_enrollment_required/);

    // Enroll admin1 with verified MFA factor -> activation now succeeds
    await db.query(`insert into auth.mfa_factors(user_id, status) values ($1, 'verified')`, [
      admin1,
    ]);
    await db.query(
      `update app_settings set value = 'true'::jsonb where key = 'security.mfa_required_admin_finance'`,
    );

    // Calling sensitive RPC in aal1 is refused
    await act(admin1, "aal1");
    await expect(
      db.query(`select public.export_accounting_ledger(current_date - 7, current_date)`),
    ).rejects.toThrow(/mfa_aal2_required/);

    // Calling same RPC in aal2 succeeds
    await act(admin1, "aal2");
    const rows = await one<{ r: unknown[] }>(
      `select public.export_accounting_ledger(current_date - 7, current_date) as r`,
    );
    expect(Array.isArray(rows.r)).toBe(true);
  });

  it("B3: enforces Separation of Duties on price floor approvals and operating expenses", async () => {
    await act(admin1, "aal2");
    await db.query(
      `update app_settings set value = 'true'::jsonb where key = 'security.enforce_sod'`,
    );

    const cat = await one<{ id: string }>(
      `insert into categories(name_fr, name_ar, slug) values ('SoD Cat', 'فئة', 'sod-cat') returning id`,
    );
    const prod = await one<{ id: string }>(
      `insert into products(category_id, name_fr, name_ar, slug, sku, price, status)
       values ($1, 'Prod SoD', 'منتج', 'prod-sod', 'SOD-1', 700.000, 'published') returning id`,
      [cat.id],
    );
    const vr = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'SOD-V1', 700.000, true) returning id`,
      [prod.id],
    );
    await db.query(
      `insert into variant_costs(variant_id, cost) values ($1, 600.000)
       on conflict (variant_id) do update set cost = excluded.cost`,
      [vr.id],
    );

    const req = await one<{ r: { id: string } }>(
      `select public.request_price_floor_approval($1, 'price', 620.000, 'Fin de série SoD') as r`,
      [vr.id],
    );

    // Same admin1 cannot approve own request
    await expect(
      db.query(`select public.review_price_floor_approval($1, true)`, [req.r.id]),
    ).rejects.toThrow(/sod_same_actor_forbidden/);

    // Second admin2 in aal2 CAN approve
    await act(admin2, "aal2");
    const approved = await one<{ r: { status: string } }>(
      `select public.review_price_floor_approval($1, true) as r`,
      [req.r.id],
    );
    expect(approved.r.status).toBe("approved");
  });

  it("B2: check_ops_stock_and_pickup_incidents raises deduped backup:stale incident when last success > 48h", async () => {
    await act(admin1, "aal2");
    await db.query(`delete from backup_runs`);
    await db.query(
      `insert into backup_runs(status, size_bytes, created_at) values ('success', 2048, now() - interval '50 hours')`,
    );
    const chk = await one<{ r: { backup_stale: boolean; backup_incident_id: string | null } }>(
      `select public.check_ops_stock_and_pickup_incidents() as r`,
    );
    expect(chk.r.backup_stale).toBe(true);
    expect(chk.r.backup_incident_id).toBeTruthy();

    // Fresh backup auto-resolves backup:stale
    await db.query(
      `insert into backup_runs(status, size_bytes, created_at) values ('success', 4096, now())`,
    );
    const chk2 = await one<{ r: { backup_stale: boolean } }>(
      `select public.check_ops_stock_and_pickup_incidents() as r`,
    );
    expect(chk2.r.backup_stale).toBe(false);
  });

  it("0177: a processed expense cannot be re-approved; same creator still refused", async () => {
    await act(admin1, "aal2");
    const exp = await one<{ id: string; approval_status: string }>(
      `insert into operating_expenses(category, label, amount_tnd, expense_date, created_by)
       values ('marketing', 'Campagne 0177', 900.000, current_date, $1) returning id, approval_status`,
      [admin1],
    );
    expect(exp.approval_status).toBe("pending_approval");
    await expect(
      db.query(`select public.approve_operating_expense($1, true)`, [exp.id]),
    ).rejects.toThrow(/dual_validation_requires_second_approver/);

    await act(admin2, "aal2");
    await db.query(`select public.approve_operating_expense($1, false)`, [exp.id]);
    // A rejected expense can no longer be turned into an approval
    await expect(
      db.query(`select public.approve_operating_expense($1, true)`, [exp.id]),
    ).rejects.toThrow(/expense_not_pending/);
  });

  it("0177: a price approval without variant is refused and no price changes; audit keeps price_floor_approved", async () => {
    await act(admin2, "aal2");
    const prod = await one<{ id: string }>(`select id from products where sku = 'SOD-1'`);
    const before = await db.query<{ price: string }>(
      `select price from product_variants where product_id = $1 order by sku`,
      [prod.id],
    );
    const legacy = await one<{ id: string }>(
      `insert into price_floor_approvals(product_id, variant_id, field, requested_price, floor_price, reason, status, requested_by)
       values ($1, null, 'price', 1.000, 690.000, 'ancienne demande', 'pending', $2) returning id`,
      [prod.id, admin1],
    );
    await expect(
      db.query(`select public.review_price_floor_approval($1, true)`, [legacy.id]),
    ).rejects.toThrow(/approval_variant_missing/);
    const after = await db.query<{ price: string }>(
      `select price from product_variants where product_id = $1 order by sku`,
      [prod.id],
    );
    expect(after.rows).toEqual(before.rows);

    const audit = await one<{ n: number }>(
      `select count(*)::int n from audit_logs where action = 'price_floor_approved' and module = 'pricing'`,
    );
    expect(audit.n).toBeGreaterThanOrEqual(1);
  });

  it("0178: MFA aal2 also guards other exports and the period lock", async () => {
    // security.mfa_required_admin_finance was enabled in the first test
    const st = await one<{ v: unknown }>(
      `select value as v from app_settings where key = 'security.mfa_required_admin_finance'`,
    );
    expect(st.v).toBe(true);
    await act(admin1, "aal1");
    for (const sql of [
      `select public.export_orders_csv()`,
      `select public.export_newsletter_csv()`,
      `select public.set_finance_period_lock('2000-01-31', 'clôture test')`,
    ]) {
      await expect(db.query(sql)).rejects.toThrow(/mfa_aal2_required/);
    }
    await act(admin1, "aal2");
    await db.query(`select public.export_orders_csv()`);
    await db.query(`select public.export_newsletter_csv()`);
    await db.query(`select public.set_finance_period_lock('2000-01-31', 'clôture test')`);
    await db.query(`select public.set_finance_period_lock(null, 'réouverture test')`);

    // With the requirement off, aal1 works again (admin2 has no enrolled factor)
    await db.query(
      `update app_settings set value = 'false'::jsonb where key = 'security.mfa_required_admin_finance'`,
    );
    await act(admin2, "aal1");
    await db.query(`select public.export_orders_csv()`);
  });
});
