// @vitest-environment node
/** Migration 0182: GreenShop V5 §15 — COD statement import, duplicate detection, partials & disputes. */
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

describe("V5 COD Statement Import & Reconciliation (migration 0182)", () => {
  it("handles exact match, partial multi-remittance, fee dispute, unmatched & duplicate file block", async () => {
    const admin = await user();
    await db.query(
      `insert into user_roles(user_id, role) values ($1, 'admin') on conflict do nothing`,
      [admin],
    );
    await act(admin);

    const makeOrderShip = async (ref: string, tracking: string, cod: number, fee: number) => {
      const o = await one<{ id: string }>(
        `insert into orders(reference, customer_name, phone, city, address, status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total, stock_state)
         values ($1, 'Client', '22112233', 'Tunis', 'Rue 1', 'delivered', 'unpaid', 'cod', $2, 0, 0, $2, 'consumed') returning id`,
        [ref, cod],
      );
      await db.query(
        `insert into delivery_shipments(order_id, order_reference, tracking_number, customer_name, customer_phone, city, address, status, cod_amount_tnd, carrier_fee_tnd)
         values ($1, $2, $3, 'Client', '22112233', 'Tunis', 'Rue 1', 'delivered', $4, $5)`,
        [o.id, ref, tracking, cod, fee],
      );
      return o.id;
    };

    const oExact = await makeOrderShip("V5-COD-1", "TRK-EXACT", 107, 7); // expected net 100
    const oPartial = await makeOrderShip("V5-COD-2", "TRK-PARTIAL", 207, 7); // expected net 200
    const oDispute = await makeOrderShip("V5-COD-3", "TRK-DISPUTE", 107, 7); // expected net 100

    // Statement 1: exact + partial (120/200) + fee dispute (fee 12 instead of 7 -> net 95) + unmatched + intra-file duplicate
    const stmt1 = (
      await one<{
        r: {
          ok: boolean;
          matched_rows: number;
          partial_rows: number;
          disputed_rows: number;
          unmatched_rows: number;
          duplicate_rows: number;
        };
      }>(
        `select import_cod_statement(null, 'STMT-001', 'rel1.csv', 'hash-stmt-001', '2026-12-09', $1::jsonb) as r`,
        [
          JSON.stringify([
            {
              tracking_number: "TRK-EXACT",
              statement_amount_tnd: 107,
              carrier_fee_tnd: 7,
              net_remitted_tnd: 100,
            },
            {
              tracking_number: "TRK-EXACT",
              statement_amount_tnd: 107,
              carrier_fee_tnd: 7,
              net_remitted_tnd: 100,
            },
            {
              tracking_number: "TRK-PARTIAL",
              statement_amount_tnd: 127,
              carrier_fee_tnd: 7,
              net_remitted_tnd: 120,
            },
            {
              tracking_number: "TRK-DISPUTE",
              statement_amount_tnd: 107,
              carrier_fee_tnd: 12,
              net_remitted_tnd: 95,
            },
            {
              tracking_number: "TRK-UNKNOWN",
              statement_amount_tnd: 50,
              carrier_fee_tnd: 7,
              net_remitted_tnd: 43,
            },
          ]),
        ],
      )
    ).r;

    expect(stmt1).toMatchObject({
      ok: true,
      matched_rows: 1,
      partial_rows: 1,
      disputed_rows: 1,
      unmatched_rows: 1,
      duplicate_rows: 1,
    });

    // Reject duplicate statement file hash!
    await expect(
      db.query(
        `select import_cod_statement(null, 'STMT-001-DUP', 'rel1.csv', 'hash-stmt-001', '2026-12-09', '[]'::jsonb)`,
      ),
    ).rejects.toThrow(/duplicate_statement_file/);

    // Verify V5 collection_state on each order
    const states = await db.query<{ id: string; collection_state: string }>(
      `select id, collection_state from orders where id = any($1::uuid[])`,
      [[oExact, oPartial, oDispute]],
    );
    const byId = Object.fromEntries(states.rows.map((r) => [r.id, r.collection_state]));
    expect(byId[oExact]).toBe("RECONCILED");
    expect(byId[oPartial]).toBe("PARTIALLY_REMITTED");
    expect(byId[oDispute]).toBe("DISPUTED");

    // Statement 2: remaining 80 TND on TRK-PARTIAL completes reconciliation!
    const stmt2 = (
      await one<{ r: { matched_rows: number } }>(
        `select import_cod_statement(null, 'STMT-002', 'rel2.csv', 'hash-stmt-002', '2026-12-10', $1::jsonb) as r`,
        [
          JSON.stringify([
            {
              tracking_number: "TRK-PARTIAL",
              statement_amount_tnd: 80,
              carrier_fee_tnd: 0,
              net_remitted_tnd: 80,
            },
          ]),
        ],
      )
    ).r;
    expect(stmt2.matched_rows).toBe(1);

    const partialFinal = await one<{ collection_state: string }>(
      `select collection_state from orders where id = $1`,
      [oPartial],
    );
    expect(partialFinal.collection_state).toBe("RECONCILED");
  });
});
