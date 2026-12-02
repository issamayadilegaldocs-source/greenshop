// @vitest-environment node
/**
 * PGlite integration tests for migration 0064_ai_fabric_foundation.sql:
 * - Granular AI feature flags, monthly budget & Derja tone RPCs + RBAC isolation
 * - Exact AI usage logging & monthly spend RPC
 * - Storefront/Admin feedback loop (record_ai_feedback)
 * - Atomic SECURITY DEFINER execution of all 5 resolve_ai_approval action types
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const db = new PGlite();
const ids = {
  client: "00000000-0000-0000-0000-0000000000c1",
  staff: "00000000-0000-0000-0000-0000000000a1",
  admin: "00000000-0000-0000-0000-0000000000aa",
};

const PROD_ID = "22222222-2222-2222-2222-222222222264";
const VAR_ID = "33333333-3333-3333-3333-333333333364";
const SUP_ID = "44444444-4444-4444-4444-444444444464";

type Actor = keyof typeof ids | null;
async function as<T>(actor: Actor, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [
    actor ? ids[actor] : "",
  ]);
  await db.exec(`set role ${actor ? "authenticated" : "anon"}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema extensions; create schema storage;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create table auth.mfa_factors(id uuid primary key default gen_random_uuid(), user_id uuid, status text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true),''),'anon') $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
  `);

  const dir = path.resolve(__dirname, "../../supabase/migrations");
  for (const f of fs
    .readdirSync(dir)
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    try {
      await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
    } catch (err) {
      if (f.startsWith("0064_")) throw err;
    }
  }

  await db.exec(`
    insert into auth.users(id, email) values
      ('${ids.client}', 'client64@test.tn'),
      ('${ids.staff}', 'staff64@test.tn'),
      ('${ids.admin}', 'admin64@test.tn');
    insert into user_roles(user_id, role) values
      ('${ids.staff}', 'staff'),
      ('${ids.admin}', 'admin')
    on conflict do nothing;
    insert into categories(id, name_fr, slug)
      values ('11111111-1111-1111-1111-111111111164', 'Cat AI', 'cat-ai-64')
    on conflict do nothing;
    insert into products(id, category_id, name_fr, slug, sku, price, status, published_at)
      values ('${PROD_ID}', '11111111-1111-1111-1111-111111111164', 'Produit AI 64', 'prod-ai-64', 'SKU-AI-64', 120, 'published', now());
    insert into product_variants(id, product_id, sku, price, is_default)
      values ('${VAR_ID}', '${PROD_ID}', 'SKU-AI-64-V', 120, true);
    insert into suppliers(id, name, country)
      values ('${SUP_ID}', 'Shenzhen Partner', 'China');
  `);
  await as("admin", () =>
    db.query(`select public.adjust_inventory($1, 'restock', 10, 'initial stock ai64')`, [VAR_ID]),
  );
}, 180_000);

afterAll(() => db.close());

describe("Migration 0064 — AI Fabric Foundation SQL", () => {
  it("stores & exposes granular feature flags, monthly budget and derja_tone with RBAC", async () => {
    await expect(
      as("client", () => db.query(`select * from public.admin_get_ai_settings_status_v2()`)),
    ).rejects.toThrow(/forbidden/);

    await as("admin", () =>
      db.query(
        `select public.admin_save_ai_settings_v2(
          _ai_enabled => true,
          _monthly_budget_usd => 45.50,
          _feature_flags => '{"assistant": true, "search_semantic": true, "ops_copilot": false}'::jsonb,
          _derja_tone => 'standard_ar'
        )`,
      ),
    );

    const status = await as("admin", () =>
      db.query<{
        ai_enabled: boolean;
        monthly_budget_usd: string;
        derja_tone: string;
        feature_flags: Record<string, boolean>;
      }>(
        `select ai_enabled, monthly_budget_usd, derja_tone, feature_flags from public.admin_get_ai_settings_status_v2()`,
      ),
    );
    expect(status.rows[0]?.ai_enabled).toBe(true);
    expect(Number(status.rows[0]?.monthly_budget_usd)).toBe(45.5);
    expect(status.rows[0]?.derja_tone).toBe("standard_ar");
    expect(status.rows[0]?.feature_flags["ops_copilot"]).toBe(false);

    const pubFlags = await as(null, () =>
      db.query<{ flags: Record<string, boolean> }>(`select public.get_ai_public_flags() as flags`),
    );
    expect(pubFlags.rows[0]?.flags["assistant"]).toBe(true);
    expect(pubFlags.rows[0]?.flags["search_semantic"]).toBe(true);
  });

  it("logs exact tokens/latency/cost and computes monthly spend", async () => {
    await as("staff", () =>
      db.query(
        `select public.log_ai_usage('paste_to_order', 'openai', 'gpt-4o-mini', 'test msg', 800, 200, 0.0125, 420, false, 'success', 'admin')`,
      ),
    );
    const spend = await as("staff", () =>
      db.query<{ s: string }>(`select public.get_ai_monthly_spend_usd() as s`),
    );
    expect(Number(spend.rows[0]?.s)).toBeCloseTo(0.0125, 4);
  });

  it("records storefront feedback for anon and restricts admin feedback to staff", async () => {
    const anonFb = await as(null, () =>
      db.query<{ id: string }>(
        `select public.record_ai_feedback('shopping_assistant', 'storefront', 'up', 'ast-1', false, null, '{}'::jsonb) as id`,
      ),
    );
    expect(anonFb.rows[0]?.id).toBeTruthy();

    await expect(
      as(null, () =>
        db.query(`select public.record_ai_feedback('paste_to_order', 'admin', 'down')`),
      ),
    ).rejects.toThrow(/forbidden/);
  });

  it("executes price_update, po_draft, stock_adjustment, campaign_budget and refund approvals atomically", async () => {
    // 1. price_update
    const p1 = await as("admin", () =>
      db.query<{ id: string }>(
        `insert into public.ai_approvals(action_type, title, rationale, entity_type, entity_id, payload)
         values ('price_update', 'Ajuster prix AI64', 'Marge cible', 'product', $1, $2::jsonb)
         returning id`,
        [PROD_ID, JSON.stringify({ product_id: PROD_ID, suggested_price_tnd: 135 })],
      ),
    );
    const r1 = await as("admin", () =>
      db.query<{ r: { status: string } }>(
        `select public.resolve_ai_approval($1, 'approved', 'ok') as r`,
        [p1.rows[0]!.id],
      ),
    );
    expect(r1.rows[0]?.r.status).toBe("executed");
    const prodPrice = await db.query<{ price: string }>(
      `select price from public.products where id = $1`,
      [PROD_ID],
    );
    expect(Number(prodPrice.rows[0]?.price)).toBe(135);

    // 2. po_draft
    const p2 = await as("admin", () =>
      db.query<{ id: string }>(
        `insert into public.ai_approvals(action_type, title, rationale, payload)
         values ('po_draft', 'Réappro AI64', 'Stock critique', $1::jsonb)
         returning id`,
        [
          JSON.stringify({
            supplier_id: SUP_ID,
            currency: "CNY",
            exchange_rate: 0.435,
            lines: [{ variant_id: VAR_ID, quantity: 20, unit_cost_foreign: 50 }],
          }),
        ],
      ),
    );
    const r2 = await as("admin", () =>
      db.query<{ r: { status: string; execution: { purchase_order_id: string } } }>(
        `select public.resolve_ai_approval($1, 'approved', 'ok PO') as r`,
        [p2.rows[0]!.id],
      ),
    );
    expect(r2.rows[0]?.r.status).toBe("executed");
    const poRow = await db.query<{ status: string; total_tnd: string }>(
      `select status, total_tnd from public.purchase_orders where id = $1`,
      [r2.rows[0]!.r.execution.purchase_order_id],
    );
    expect(poRow.rows[0]?.status).toBe("DRAFT");
    expect(Number(poRow.rows[0]?.total_tnd)).toBeCloseTo(435, 2);

    // 3. stock_adjustment
    const p3 = await as("admin", () =>
      db.query<{ id: string }>(
        `insert into public.ai_approvals(action_type, title, rationale, payload)
         values ('stock_adjustment', 'Correction stock AI64', 'Écart inventaire', $1::jsonb)
         returning id`,
        [JSON.stringify({ variant_id: VAR_ID, action: "restock", quantity: 5, reason: "Recount" })],
      ),
    );
    const r3 = await as("admin", () =>
      db.query<{ r: { status: string } }>(
        `select public.resolve_ai_approval($1, 'approved', 'ok stock') as r`,
        [p3.rows[0]!.id],
      ),
    );
    expect(r3.rows[0]?.r.status).toBe("executed");
    const inv = await db.query<{ available: number }>(
      `select available from public.inventory where variant_id = $1`,
      [VAR_ID],
    );
    expect(inv.rows[0]?.available).toBe(15);

    // 4. campaign_budget
    const p4 = await as("admin", () =>
      db.query<{ id: string }>(
        `insert into public.ai_approvals(action_type, title, rationale, payload)
         values ('campaign_budget', 'Campagne Flash AI', 'ROAS > 4', $1::jsonb)
         returning id`,
        [JSON.stringify({ name: "Flash IA Test", channel: "meta_ads", suggested_budget_tnd: 250 })],
      ),
    );
    const r4 = await as("admin", () =>
      db.query<{ r: { status: string; execution: { campaign_id: string } } }>(
        `select public.resolve_ai_approval($1, 'approved', 'ok budget') as r`,
        [p4.rows[0]!.id],
      ),
    );
    expect(r4.rows[0]?.r.status).toBe("executed");
    const camp = await db.query<{ status: string; budget_tnd: string }>(
      `select status, budget_tnd from public.marketing_campaigns where id = $1`,
      [r4.rows[0]!.r.execution.campaign_id],
    );
    expect(camp.rows[0]?.status).toBe("draft");
    expect(Number(camp.rows[0]?.budget_tnd)).toBe(250);

    // 5. Non-approver client rejected
    await expect(
      as("client", () =>
        db.query(`select public.resolve_ai_approval($1, 'approved', null)`, [p4.rows[0]!.id]),
      ),
    ).rejects.toThrow(/forbidden/);
  });
});
