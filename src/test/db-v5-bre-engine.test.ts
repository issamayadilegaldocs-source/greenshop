// @vitest-environment node
/** Migration 0184: GreenShop V5 §20 — BRE Priority Conflicts, Versioning/Rollback, Dead-Letter & Safety Guards. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();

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
}, 120_000);

afterAll(() => db.close());

const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const user = async () =>
  (await one<{ id: string }>(`insert into auth.users default values returning id`)).id;
const act = (id: string) => db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);

describe("V5 Business Rules Engine governance (migration 0184)", () => {
  it("enforces security guardrails, conflict detection, rollback, and dead-letter backoff", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);

    // 1. Security guardrail blocks forbidden actions
    await expect(
      db.query(
        `insert into automation_workflows(slug, name_fr, name_ar, trigger_event, actions)
         values ('evil-rule', 'Evil', 'Evil', 'order_created', '[{"type":"disable_audit"}]'::jsonb)`,
      ),
    ).rejects.toThrow(/forbidden_bre_action_security_violation/);

    // 2. Create two active rules with same trigger & priority -> detected as conflict
    const wf1 = await one<{ id: string }>(
      `insert into automation_workflows(slug, name_fr, name_ar, trigger_event, priority, conditions, actions, version)
       values ('v5-bre-1', 'Règle 1', 'قاعدة 1', 'low_stock', 50, '[{"field":"stock","op":"lte","value":5}]'::jsonb, '[{"type":"notify_admin"}]'::jsonb, 1)
       returning id`,
    );
    await db.query(
      `insert into automation_workflows(slug, name_fr, name_ar, trigger_event, priority, conditions, actions, version)
       values ('v5-bre-2', 'Règle 2', 'قاعدة 2', 'low_stock', 50, '[]'::jsonb, '[{"type":"notify_admin"}]'::jsonb, 1)`,
    );

    const conflicts = await db.query<{
      trigger_event: string;
      priority: number;
      conflicting_slugs: string[];
    }>(`select * from detect_automation_conflicts()`);
    const lowStockConflict = conflicts.rows.find(
      (c) => c.trigger_event === "low_stock" && c.priority === 50,
    );
    expect(lowStockConflict?.conflicting_slugs).toEqual(["v5-bre-1", "v5-bre-2"]);

    // 3. Update wf1 to v2 then rollback to v1
    await db.query(`update automation_workflows set priority = 10, version = 2 where id = $1`, [
      wf1.id,
    ]);
    const rb = (
      await one<{ r: { ok: boolean; restored_from_version: number; new_version: number } }>(
        `select rollback_automation_workflow($1, 1) as r`,
        [wf1.id],
      )
    ).r;
    expect(rb).toMatchObject({ ok: true, restored_from_version: 1, new_version: 3 });

    const wfAfter = await one<{ priority: number }>(
      `select priority from automation_workflows where id = $1`,
      [wf1.id],
    );
    expect(wfAfter.priority).toBe(50);

    // 4. Dead-letter enqueue with idempotency + retry with backoff + resolve
    const dl1 = (
      await one<{ r: { id: string; idempotent_replay: boolean } }>(
        `select enqueue_automation_dead_letter($1, 'low_stock', 'corr-123', '{"sku":"A"}'::jsonb, 'SMTP timeout', 'dl-key-1') as r`,
        [wf1.id],
      )
    ).r;
    expect(dl1.idempotent_replay).toBe(false);

    const dl1Dup = (
      await one<{ r: { id: string; idempotent_replay: boolean } }>(
        `select enqueue_automation_dead_letter($1, 'low_stock', 'corr-123', '{"sku":"A"}'::jsonb, 'SMTP timeout', 'dl-key-1') as r`,
        [wf1.id],
      )
    ).r;
    expect(dl1Dup.idempotent_replay).toBe(true);
    expect(dl1Dup.id).toBe(dl1.id);

    const retried = (
      await one<{ r: { status: string; attempt_count: number } }>(
        `select retry_automation_dead_letter($1, false) as r`,
        [dl1.id],
      )
    ).r;
    expect(retried).toMatchObject({ status: "retrying", attempt_count: 2 });

    const resolved = (
      await one<{ r: { status: string } }>(`select retry_automation_dead_letter($1, true) as r`, [
        dl1.id,
      ])
    ).r;
    expect(resolved.status).toBe("resolved");
  });
});
