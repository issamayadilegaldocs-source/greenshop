// @vitest-environment node
/** Migration 0090 against the real SQL migrations replayed in PGlite. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();
const client = "00000000-0000-0000-0000-0000000000c1";

async function as<T>(role: "anon" | "authenticated", sub: string, fn: () => Promise<T>) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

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
  await db.query(`insert into auth.users(id, email) values ($1, 'client@e2e.test')`, [client]);
}, 120_000);

afterAll(() => db.close());

describe("0090: unsubscribe, follow-ups and quotes", () => {
  it("unsubscribes silently, whatever the address", async () => {
    await db.query(`insert into newsletter_subscribers(email) values ('a@e2e.test')`);
    await as("anon", "", () => db.query(`select unsubscribe_newsletter(' A@E2E.test ')`));
    await as("anon", "", () => db.query(`select unsubscribe_newsletter('unknown@e2e.test')`));
    const r = await db.query<{ is_subscribed: boolean; done: boolean }>(
      `select is_subscribed, unsubscribed_at is not null done from newsletter_subscribers`,
    );
    expect(r.rows[0]).toEqual({ is_subscribed: false, done: true });
  });

  it("keeps follow-ups and quotes away from shoppers", async () => {
    for (const table of ["follow_up_tasks", "supplier_quotes"]) {
      await expect(as("anon", "", () => db.query(`select * from ${table}`))).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(
      as("authenticated", client, () =>
        db.query(`insert into follow_up_tasks(title, due_at) values ('x', now())`),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
