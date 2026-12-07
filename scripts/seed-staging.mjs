#!/usr/bin/env node
/**
 * Seeds a staging Supabase database with realistic test data (stores, categories,
 * products, variants, batches, bundles, and sample orders).
 * Strictly REFUSES the production Supabase ref.
 */
import { execFileSync } from "node:child_process";

const PROD_REF = "msjlwxjsmijwnyywhknf";
const dbUrl = (process.env.STAGING_DB_URL || "").trim();

if (!dbUrl) {
  console.error("ERROR: STAGING_DB_URL environment variable is required.");
  process.exit(1);
}
if (dbUrl.toLowerCase().includes(PROD_REF)) {
  console.error(`REFUSED: STAGING_DB_URL points to production project (${PROD_REF}). Aborting.`);
  process.exit(2);
}

const sql = `
begin;
-- 1) Stores (Click & Collect)
insert into public.warehouses(code, name_fr, name_ar, city, address, phone, allow_click_collect, is_public_store, is_active, is_default)
values
  ('TUN-CENTRE', 'Boutique Tunis Lac', 'متجر تونس البحيرة', 'Tunis', 'Les Berges du Lac 1, Tunis', '+216 71 000 101', true, true, true, true),
  ('SOU-CENTRE', 'Boutique Sousse', 'متجر سوسة', 'Sousse', 'Avenue Habib Bourguiba, Sousse', '+216 73 000 102', true, true, true, false)
on conflict (code) do nothing;

-- 2) Categories
insert into public.categories(name_fr, name_ar, slug, display_order)
values
  ('Électroménager', 'الأجهزة المنزلية', 'electromenager-staging', 1),
  ('Audio & Tech', 'الصوتيات والتقنية', 'audio-tech-staging', 2),
  ('Maison & Déco', 'المنزل والديكور', 'maison-deco-staging', 3)
on conflict (slug) do nothing;

-- 3) Sample published products, variants, costs & batches
do $$
declare
  v_cat uuid;
  v_wh uuid;
  v_p1 uuid;
  v_p2 uuid;
  v_v1 uuid;
  v_v2 uuid;
begin
  select id into v_cat from public.categories where slug = 'electromenager-staging' limit 1;
  select id into v_wh from public.warehouses where code = 'TUN-CENTRE' limit 1;

  insert into public.products(category_id, name_fr, name_ar, slug, sku, price, status, is_featured)
  values (v_cat, 'Friteuse AirPure 5L (Staging)', 'قلاية هوائية 5 لتر', 'airpure-5l-staging', 'STG-AIR-5L', 289.000, 'published', true)
  on conflict (slug) do update set price = excluded.price
  returning id into v_p1;

  insert into public.product_variants(product_id, sku, price, is_active)
  values (v_p1, 'STG-AIR-5L-V1', 289.000, true)
  on conflict (sku) do update set price = excluded.price
  returning id into v_v1;

  insert into public.variant_costs(variant_id, cost) values (v_v1, 165.000)
  on conflict (variant_id) do update set cost = excluded.cost;

  insert into public.inventory(variant_id, available, reserved) values (v_v1, 25, 0)
  on conflict (variant_id) do update set available = 25, reserved = 0;

  insert into public.stock_batches(batch_code, product_id, variant_id, warehouse_id, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd)
  values ('STG-BATCH-1', v_p1, v_v1, v_wh, 'IMPORT', 25, 25, 165.000)
  on conflict (batch_code) do nothing;

  insert into public.products(category_id, name_fr, name_ar, slug, sku, price, status, is_featured)
  values (v_cat, 'Set Accessoires Air Fryer (Staging)', 'طقم ملحقات القلاية', 'set-accessoires-staging', 'STG-ACC-01', 49.000, 'published', false)
  on conflict (slug) do update set price = excluded.price
  returning id into v_p2;

  insert into public.product_variants(product_id, sku, price, is_active)
  values (v_p2, 'STG-ACC-01-V1', 49.000, true)
  on conflict (sku) do update set price = excluded.price
  returning id into v_v2;

  insert into public.variant_costs(variant_id, cost) values (v_v2, 22.000)
  on conflict (variant_id) do update set cost = excluded.cost;

  insert into public.inventory(variant_id, available, reserved) values (v_v2, 30, 0)
  on conflict (variant_id) do update set available = 30, reserved = 0;

  insert into public.stock_batches(batch_code, product_id, variant_id, warehouse_id, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd)
  values ('STG-BATCH-2', v_p2, v_v2, v_wh, 'LOCAL', 30, 30, 22.000)
  on conflict (batch_code) do nothing;

  insert into public.product_bundles(name_fr, name_ar, product_ids, bundle_price_tnd, compare_price_tnd, is_active)
  select 'Pack Cuisine Complète (Staging)', 'باقة المطبخ الكاملة', array[v_p1, v_p2], 310.000, 338.000, true
  where not exists (select 1 from public.product_bundles where name_fr = 'Pack Cuisine Complète (Staging)');
end $$;

select public.recalculate_warehouse_stock();
commit;
`;

execFileSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: "inherit" });
console.log("Staging seed completed successfully.");
