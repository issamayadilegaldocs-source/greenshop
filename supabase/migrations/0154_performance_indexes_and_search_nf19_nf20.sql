-- 0154: Lot 5 (NF-19 & NF-20) — High-throughput performance & search indexes
-- Sized for 500,000 page views/day & 500 orders/day (50 req/s peak, p95 catalog <= 100ms, search <= 500ms).

-- Hot catalog & storefront browse indexes
create index if not exists idx_products_published_cat_updated
  on public.products (category_id, updated_at desc)
  where status = 'published';

create index if not exists idx_products_published_brand_updated
  on public.products (brand, updated_at desc)
  where status = 'published' and brand is not null;

create index if not exists idx_product_variants_active_product_price
  on public.product_variants (product_id, price)
  where is_active = true;

create index if not exists idx_product_images_product_pos
  on public.product_images (product_id, position);

create index if not exists idx_inventory_available_positive
  on public.inventory (variant_id)
  where available > 0;

-- Hot checkout, order duplicate guard & FIFO lot allocation indexes
create index if not exists idx_orders_dup_guard
  on public.orders (phone, items_signature, created_at desc)
  where status <> 'cancelled';

create index if not exists idx_orders_active_status_created
  on public.orders (status, created_at desc)
  where archived_at is null;

create index if not exists idx_order_items_order_variant
  on public.order_items (order_id, variant_id);

create index if not exists idx_stock_batches_fifo_lookup
  on public.stock_batches (variant_id, received_at asc, id asc)
  where quantity_remaining > 0;

-- NF-20: Trigram GIN indexes for tolerant FR/AR search (safe no-op if pg_trgm unavailable in PGlite)
do $$
begin
  create extension if not exists pg_trgm;
  execute 'create index if not exists idx_products_name_fr_trgm on public.products using gin (name_fr gin_trgm_ops)';
  execute 'create index if not exists idx_products_name_ar_trgm on public.products using gin (name_ar gin_trgm_ops)';
  execute 'create index if not exists idx_products_sku_trgm on public.products using gin (sku gin_trgm_ops)';
  execute 'create index if not exists idx_products_brand_trgm on public.products using gin (brand gin_trgm_ops)';
exception when others then
  null;
end;
$$;
