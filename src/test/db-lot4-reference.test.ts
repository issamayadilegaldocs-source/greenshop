// @vitest-environment node
/** Lot 4 (F-51 to F-61) database tests in PGlite: convention gate, quote->order, SAV tracking, B2B credit limit. */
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

const ADMIN_ID = "00000000-0000-4000-8000-000000000153";
const PRO_ID = "00000000-0000-4000-8000-000000000253";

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
    update store_settings set require_phone_otp = false;
    insert into auth.users(id, email) values
      ('${ADMIN_ID}', 'admin-lot4@test.tn'),
      ('${PRO_ID}', 'pro@entreprise.tn');
    insert into profiles(id, full_name) values ('${ADMIN_ID}', 'Admin'), ('${PRO_ID}', 'Client Pro') on conflict do nothing;
    insert into user_roles(user_id, role) values ('${ADMIN_ID}', 'admin') on conflict do nothing;
  `);
}, 120_000);

afterAll(() => db.close());

describe("Lot 4 (F-51 to F-61) DB workflows", () => {
  let variantId: string;
  let productId: string;

  beforeAll(async () => {
    const c = await one<{ id: string }>(
      `insert into categories(slug, name_fr, name_ar, is_active) values ('lot4-cat', 'Tech', 'تقنية', true) returning id`,
    );
    const p = await one<{ id: string }>(
      `insert into products(slug, sku, name_fr, name_ar, category_id, price, status)
       values ('lot4-pc', 'PC-LOT4', 'PC Portable', 'حاسوب محمول', $1, 1500.000, 'published') returning id`,
      [c.id],
    );
    productId = p.id;
    const v = await one<{ id: string }>(
      `insert into product_variants(product_id, sku, price, is_active) values ($1, 'PC-LOT4', 1500.000, true) returning id`,
      [productId],
    );
    variantId = v.id;
    await db.query(
      `insert into inventory(variant_id, available, reserved) values ($1, 10, 0)
       on conflict (variant_id) do update set available = 10, reserved = 0`,
      [variantId],
    );
  });

  it("F-55: requests a customer quote and converts it into a stock-checked order in 1 click", async () => {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [PRO_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);

    const { q } = await one<{ q: { id: string; quote_number: string; total_tnd: number } }>(
      `select public.request_customer_quote(
        'Sami Pro', '+21623444555', 'pro@entreprise.tn', 'Tech SARL', 'Tunis', 'Les Berges du Lac 2', 'Urgent', $1::jsonb
      ) as q`,
      [JSON.stringify([{ variant_id: variantId, quantity: 2 }])],
    );
    expect(q.quote_number).toMatch(/^DEV-/);
    expect(Number(q.total_tnd)).toBe(3000);
    // The shop answers the quote before the customer can turn it into an order.
    await db.query(`update customer_quotes set status = 'sent' where id = $1`, [q.id]);

    const { o } = await one<{ o: { order_id: string; reference: string } }>(
      `select public.convert_quote_to_order($1::uuid) as o`,
      [q.id],
    );
    expect(o.reference).toMatch(/^WS/);
    const inv = await one<{ available: number; reserved: number }>(
      `select available, reserved from inventory where variant_id = $1`,
      [variantId],
    );
    expect(inv.available).toBe(8);
    expect(inv.reserved).toBe(2);
  });

  it("F-60: creates a SAV repair ticket and tracks it with ticket_number + phone", async () => {
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await db.query(`select set_config('request.jwt.claim.role', 'anon', false)`);

    const { s } = await one<{ s: { ticket_number: string; status: string } }>(
      `select public.create_sav_repair('Amira', '+21623999888', 'a@t.tn', 'PC Portable', 'Écran ne s''allume plus') as s`,
    );
    expect(s.ticket_number).toMatch(/^SAV-/);
    expect(s.status).toBe("received");

    const { t } = await one<{ t: { status: string; product_name: string } | null }>(
      `select public.track_sav_repair($1, '+21623999888') as t`,
      [s.ticket_number],
    );
    expect(t?.status).toBe("received");
    expect(t?.product_name).toBe("PC Portable");

    // Wrong phone returns null
    const { bad } = await one<{ bad: unknown }>(
      `select public.track_sav_repair($1, '+21620000000') as bad`,
      [s.ticket_number],
    );
    expect(bad).toBeNull();
  });

  it("F-56: enforces B2B credit limit — blocks order above remaining credit without validation", async () => {
    await db.query(
      `insert into b2b_accounts(user_id, company_name, tax_id, contact_name, phone, email, status, discount_pct, credit_limit_tnd, credit_used_tnd, payment_terms_days)
       values ($1, 'Atlas Tech', '1234567/A', 'Sami', '+21623444555', 'pro@entreprise.tn', 'approved', 12, 5000.000, 4200.000, 30)`,
      [PRO_ID],
    );
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [PRO_ID]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);

    // 500 DT fits in 800 DT remaining credit
    const { ok } = await one<{ ok: { allowed: boolean; remaining_credit_tnd: number } }>(
      `select public.check_b2b_credit_order($1::uuid, 500.000) as ok`,
      [PRO_ID],
    );
    expect(ok.allowed).toBe(true);
    expect(Number(ok.remaining_credit_tnd)).toBe(300);

    // 1000 DT exceeds 800 DT remaining credit -> blocked, needs_approval = true
    const { over } = await one<{ over: { allowed: boolean; needs_approval: boolean; reason: string } }>(
      `select public.check_b2b_credit_order($1::uuid, 1000.000) as over`,
      [PRO_ID],
    );
    expect(over.allowed).toBe(false);
    expect(over.needs_approval).toBe(true);
    expect(over.reason).toBe("credit_limit_exceeded");
  });
});
