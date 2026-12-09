// @vitest-environment node
/** Migration 0180: GreenShop V5 §9 — Three independent state machines tested against PGlite. */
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
  await db.exec(`update store_settings set require_phone_otp = false`);
}, 120_000);

afterAll(() => db.close());

const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const user = async () =>
  (await one<{ id: string }>(`insert into auth.users default values returning id`)).id;
const act = (id: string) => db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);

describe("V5 three independent state machines (migration 0180)", () => {
  it("decouples order_state, shipment_state, and collection_state with idempotency and guards", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);

    const o = await one<{ id: string }>(
      `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state)
       values ('V5-SM-001', 'Sami', '22334455', 'Tunis', 'Rue 1', 'pending', 'unpaid', 'cod', 100, 0, 7, 107, 'reserved')
       returning id`,
    );

    const tr = async (
      domain: string,
      to: string,
      opts: { key?: string; reopen?: boolean; reason?: string } = {},
    ) =>
      (
        await one<{
          r: {
            ok: boolean;
            idempotent_replay: boolean;
            event_id: string;
          };
        }>(`select transition_order_domain_state($1, $2, $3, $4, 'test', $5, $6) as r`, [
          o.id,
          domain,
          to,
          opts.reason ?? null,
          opts.key ?? null,
          opts.reopen ?? false,
        ])
      ).r;

    // 1. Progress Order independently
    const r1 = await tr("order", "CONFIRMED", { key: "sm-key-1" });
    expect(r1.ok).toBe(true);
    expect(r1.idempotent_replay).toBe(false);

    // Idempotent replay returns same event without error
    const r1Replay = await tr("order", "CONFIRMED", { key: "sm-key-1" });
    expect(r1Replay.idempotent_replay).toBe(true);
    expect(r1Replay.event_id).toBe(r1.event_id);

    await tr("order", "PROCESSING");
    await tr("order", "READY_TO_PACK");
    await tr("order", "PACKED");
    await tr("order", "COMPLETED");

    // 2. Order is COMPLETED while Shipment & Collection progress independently!
    await tr("shipment", "LABEL_CREATED");
    await tr("shipment", "READY_FOR_PICKUP");
    await tr("shipment", "HANDED_OVER");

    // Auto-sets COD_DUE on COD handover
    const statesAfterHandover = await one<{
      order_state: string;
      shipment_state: string;
      collection_state: string;
    }>(`select order_state, shipment_state, collection_state from orders where id = $1`, [o.id]);
    expect(statesAfterHandover).toEqual({
      order_state: "COMPLETED",
      shipment_state: "HANDED_OVER",
      collection_state: "COD_DUE",
    });

    // Guard: cannot cancel order once parcel is handed over (even via reopen)
    await tr("order", "REVIEW_REQUIRED", { reopen: true, reason: "Customer called" });
    await expect(tr("order", "CANCELLED")).rejects.toThrow(/parcel_already_dispatched_use_return/);

    // 3. Collection transitions independently through dispute & reconciliation
    await tr("shipment", "DELIVERED");
    await tr("collection", "CARRIER_REPORTED_COLLECTED");
    await tr("collection", "DISPUTED", { reason: "Fee mismatch" });
    await tr("collection", "PARTIALLY_REMITTED");
    await tr("collection", "RECONCILED");

    const finalRow = await one<{ collection_state: string; payment_status: string }>(
      `select collection_state, payment_status::text from orders where id = $1`,
      [o.id],
    );
    expect(finalRow).toEqual({ collection_state: "RECONCILED", payment_status: "paid" });

    // Terminal state immutable without allow_reopen + reason
    await expect(tr("collection", "DISPUTED")).rejects.toThrow(/terminal_state_immutable/);
    await expect(tr("collection", "DISPUTED", { reopen: true })).rejects.toThrow(
      /reopen_reason_required/,
    );

    // Event log recorded all transitions
    const count = await one<{ n: number }>(
      `select count(*)::int n from order_state_events where order_id = $1`,
      [o.id],
    );
    expect(count.n).toBeGreaterThanOrEqual(12);
  });
});
