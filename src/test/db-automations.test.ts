// @vitest-environment node
/** Migration 0148 (automation executor) against the real SQL migrations replayed in PGlite. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();

beforeAll(async () => {
  // Same Supabase stubs as db-merchandising.test.ts.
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

describe("automation executor (0148)", () => {
  it("runs notify_admin for real, dedupes per day, and reports unexecuted actions honestly", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );

    // Make at least one active variant unavailable so the trigger fires.
    await db.exec(`update inventory set available = 0`);

    await act(admin);
    await db.query(
      `insert into automation_workflows(slug, name_fr, name_ar, trigger_event, actions)
       values ('t-mixed', 'Test mixte', 'اختبار', 'product_unavailable',
         '[{"type":"notify_admin","label":"Alerte"},{"type":"queue_notification","label":"SMS client"}]'::jsonb)`,
    );
    await db.query(
      `insert into automation_workflows(slug, name_fr, name_ar, trigger_event, actions)
       values ('t-ai', 'Test IA', 'اختبار ذكاء', 'product_unavailable',
         '[{"type":"ai_draft_message","label":"Brouillon"}]'::jsonb)`,
    );

    await db.query(`select public.run_automation_sweep()`);

    const execs = (
      await db.query<{ workflow_name: string; status: string; steps: { ok: boolean }[] }>(
        `select workflow_name, status, steps_executed as steps from automation_executions
         where workflow_name like 'Test %' order by workflow_name`,
      )
    ).rows;
    expect(execs.map((e) => [e.workflow_name, e.status])).toEqual([
      ["Test IA", "skipped"],
      ["Test mixte", "partial"],
    ]);
    const mixed = execs.find((e) => e.workflow_name === "Test mixte")!;
    expect(mixed.steps.map((s) => s.ok)).toEqual([true, false]);

    const notifs = await one<{ n: number }>(
      `select count(*)::int n from notifications where user_id = $1 and title = '[Automatisation] Test mixte'`,
      [admin],
    );
    expect(notifs.n).toBe(1);

    // Same day, second sweep: no duplicate notification.
    await db.query(`select public.run_automation_sweep()`);
    const again = await one<{ n: number }>(
      `select count(*)::int n from notifications where user_id = $1 and title = '[Automatisation] Test mixte'`,
      [admin],
    );
    expect(again.n).toBe(1);

    // Dry run writes nothing.
    const wf = await one<{ id: string }>(
      `select id from automation_workflows where slug = 't-mixed'`,
    );
    const before = await one<{ n: number }>(`select count(*)::int n from automation_executions`);
    const preview = (
      await db.query<{ r: { status: string; steps: unknown[] } }>(
        `select public.preview_automation_workflow($1) as r`,
        [wf.id],
      )
    ).rows[0]!.r;
    expect(preview.steps).toHaveLength(2);
    const after = await one<{ n: number }>(`select count(*)::int n from automation_executions`);
    expect(after.n).toBe(before.n);
  });

  it("refuses the sweep and the dry run to a user without automations.manage", async () => {
    const outsider = await user();
    await act(outsider);
    await expect(db.query(`select public.run_automation_sweep()`)).rejects.toThrow(/forbidden/);
    await expect(
      db.query(`select public.preview_automation_workflow(gen_random_uuid())`),
    ).rejects.toThrow(/forbidden/);
  });
});
