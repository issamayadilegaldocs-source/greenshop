-- =========================================================
-- Maison Noura database bootstrap (clean reset + full schema)
-- =========================================================
-- GENERATED FILE — do not edit by hand. Source of truth: supabase/migrations/.
-- Regenerate with: npm run db:bundle
--
-- Apply to a Supabase project (empties old public objects, storage policies,
-- auth triggers, and auth users before recreating the full schema & seed data):
--   Supabase Dashboard -> SQL Editor -> paste this file -> Run
-- or with the CLI (on an empty project): npm run db:push
--
-- Note: To also delete old files/buckets from Storage, empty/delete them in
-- Supabase Dashboard -> Storage (Supabase blocks raw SQL DELETE on storage.*).
--
-- Files included (in order):
--   0001_core_schema.sql
--   0002_transactional_functions.sql
--   0003_description_templates.sql
--   0004_storage_policies.sql
--   0005_catalog_rpcs.sql
--   0006_seed_demo_catalog.sql
--   0007_marketplace_enums.sql
--   0008_marketplace_schema.sql
--   0009_seller_functions.sql
--   0010_marketplace_orders.sql
--   0011_search_and_policies.sql
--   0012_test_users_and_orders.sql
--   0013_marketplace_admin.sql
--   0014_tokens_and_product_boosts.sql
--   0015_marketplace_demo_data.sql
--   0016_more_categories.sql
--   0017_clothing_storefront.sql
--   0018_maison_noura_catalog.sql
--   0019_fix_description_newlines.sql
--   0020_expand_catalog_categories.sql
--   0021_fix_returns_rls_recursion.sql
--   0022_ai_provider_settings.sql
--   0023_rbac_audit_and_storefront_plus.sql
--   0024_lot1_table_grants.sql
--   0025_wishlist_update_grant.sql
--   0026_erp_suppliers_purchases_imports.sql
--   0027_fix_erp_rpc_columns.sql
--   0028_delivery_crm_notifications.sql
--   0029_marketing_meta_abandoned_carts.sql
--   0030_ai_center_and_approvals.sql
--   0031_automation_pnl_bi.sql
--   0032_security_hardening_audit.sql
--   0033_crm_contacts_and_crud.sql
--   0034_conversion_loyalty_payments.sql
--   0035_anticod_and_carrier_webhooks.sql
--   0036_messaging_warehouses_pos.sql
--   0037_performance_indexes_and_rls_initplan.sql
--   0038_growth_blog_cms_influencers_email.sql
--   0039_r5_pos_returns_loyalty_checkout_contact.sql
--   0040_rate_limits.sql
--   0041_carrier_order_status_rpc.sql
--   0042_track_order_carrier_shipment.sql
--   0043_tighten_staff_rls_permissions.sql
--   0044_archive_test_orders.sql
--   0045_google_tracking_and_exchanges.sql
--   0046_fix_exchange_order_variant_label.sql
--   0047_drest_style_categories.sql
--   0048_delivery_zones.sql
--   0049_checkout_idempotency_loyalty_giftcard.sql
--   0050_phone_otp.sql
--   0051_notification_outbox.sql
--   0052_demo_articles_drest_layout.sql
--   0053_more_demo_articles.sql
--   0054_drest_subcategories_demo.sql
--   0055_more_demo_articles_per_category.sql
--   0056_five_more_demo_articles_per_category.sql
--   0057_search_products_brand_sale_filters.sql
--   0058_six_more_demo_articles_per_category.sql
--   0059_replace_green_demo_images.sql
--   0060_drest_catalog_and_stock_filter.sql
--   0061_p0_audit_total_and_import_local.sql
--   0062_p0_completion.sql
--   0063_lot_a_p0_integrity_security.sql
--   0064_ai_fabric_foundation.sql
-- =========================================================

-- ===== 0000_clean_old_supabase =====
-- Clean all user-created objects from an existing Supabase project while
-- keeping Supabase-managed schemas, extensions, and default public grants.
begin;

do $$
declare
  r record;
begin
  -- 1. Drop custom (non-internal) triggers on auth.users and storage tables
  for r in
    select n.nspname as table_schema, c.relname as table_name, t.tgname as trigger_name
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace fn on fn.oid = p.pronamespace
    where not t.tgisinternal
      and (
        (n.nspname = 'auth' and c.relname = 'users')
        or (n.nspname = 'storage' and c.relname in ('objects', 'buckets'))
      )
      and fn.nspname not in (
        'auth', 'storage', 'realtime', 'supabase_functions',
        'pg_catalog', 'information_schema', 'extensions'
      )
  loop
    execute format('drop trigger if exists %I on %I.%I cascade', r.trigger_name, r.table_schema, r.table_name);
  end loop;

  -- 2. Drop all RLS policies on storage.objects and storage.buckets
  for r in
    select tablename, policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename in ('objects', 'buckets')
  loop
    execute format('drop policy if exists %I on storage.%I', r.policyname, r.tablename);
  end loop;

  -- 3. Drop all non-extension views and materialized views in public
  for r in
    select c.relname, c.relkind
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('v', 'm')
      and not exists (
        select 1 from pg_depend d
        where d.objid = c.oid and d.deptype = 'e'
      )
  loop
    execute format(
      'drop %s if exists public.%I cascade',
      case when r.relkind = 'm' then 'materialized view' else 'view' end,
      r.relname
    );
  end loop;

  -- 4. Drop all non-extension tables (regular, partitioned, foreign) in public
  for r in
    select c.relname, c.relkind
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'f')
      and not exists (
        select 1 from pg_depend d
        where d.objid = c.oid and d.deptype = 'e'
      )
  loop
    execute format(
      'drop %s if exists public.%I cascade',
      case when r.relkind = 'f' then 'foreign table' else 'table' end,
      r.relname
    );
  end loop;

  -- 5. Drop any remaining non-extension sequences in public
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'S'
      and not exists (
        select 1 from pg_depend d
        where d.objid = c.oid and d.deptype = 'e'
      )
  loop
    execute format('drop sequence if exists public.%I cascade', r.relname);
  end loop;

  -- 6. Drop all non-extension functions, procedures, and aggregates in public
  for r in
    select
      p.proname,
      p.prokind,
      pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (
        select 1 from pg_depend d
        where d.objid = p.oid and d.deptype = 'e'
      )
  loop
    execute format(
      'drop %s if exists public.%I(%s) cascade',
      case r.prokind
        when 'p' then 'procedure'
        when 'a' then 'aggregate'
        else 'function'
      end,
      r.proname,
      r.args
    );
  end loop;

  -- 7. Drop all non-extension custom types and domains in public
  for r in
    select t.typname, t.typtype
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public'
      and t.typtype in ('e', 'c', 'd', 'r', 'm')
      and (t.typtype <> 'c' or t.typrelid = 0)
      and not exists (
        select 1 from pg_depend d
        where d.objid = t.oid and d.deptype = 'e'
      )
  loop
    execute format(
      'drop %s if exists public.%I cascade',
      case when r.typtype = 'd' then 'domain' else 'type' end,
      r.typname
    );
  end loop;

  -- 8. Remove existing auth users from the old project (cascades identities/sessions)
  delete from auth.users;

  -- 9. Clear old Supabase CLI migration history if present
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    begin
      truncate table supabase_migrations.schema_migrations;
    exception when insufficient_privilege then
      null;
    end;
  end if;
end $$;

commit;

begin;

-- ===== 0001_core_schema.sql =====
-- =========================================================
-- weshop core schema
-- =========================================================

-- ---------- ENUMS ----------
create type public.app_role as enum ('admin','staff');
create type public.attribute_type as enum ('text','number','boolean','dropdown','multi_select','color','date','measurement');
create type public.product_status as enum ('draft','published','archived');
create type public.order_status as enum ('pending','confirmed','preparing','shipped','out_for_delivery','delivered','cancelled','returned');
create type public.payment_status as enum ('unpaid','paid','refunded');
create type public.stock_state as enum ('reserved','consumed','released');
create type public.movement_type as enum ('initial','restock','removal','reservation','reservation_release','shipment','delivery_return','return_restock','return_damaged','damage','damage_writeoff','damage_repaired','incoming','incoming_received');
create type public.return_status as enum ('requested','approved','rejected','received','processed');
create type public.return_condition as enum ('resalable','damaged','unsellable');
create type public.review_status as enum ('published','hidden');
create type public.promotion_type as enum ('percent','fixed');
create type public.finance_entry_type as enum ('revenue','cogs','discount','delivery_income','cash_collected','refund','return_revenue_reversal','return_cogs_reversal','return_loss','damage_loss');

create sequence public.order_ref_seq start 1001;
create sequence public.return_ref_seq start 101;

-- ---------- helpers ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- PROFILES ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (full_name is null or length(full_name) <= 120),
  phone text check (phone is null or length(phone) <= 20),
  email text,
  preferred_locale text not null default 'fr' check (preferred_locale in ('fr','ar')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

-- ---------- ROLES ----------
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select, insert, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin','staff'))
$$;

create policy "Users read own roles; admins read all" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "Admins grant roles" on public.user_roles
  for insert to authenticated with check (public.is_admin());
create policy "Admins revoke roles" on public.user_roles
  for delete to authenticated using (public.is_admin() and user_id <> auth.uid());

create policy "Read own profile; staff read all" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_staff());
create policy "Insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "Update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id,
          left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), 120),
          new.email)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- AUDIT LOGS ----------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_audit_logs_entity on public.audit_logs(entity, entity_id);
create index idx_audit_logs_created on public.audit_logs(created_at desc);
grant select on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create policy "Admins read audit logs" on public.audit_logs for select to authenticated using (public.is_admin());

create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id'),
          case when tg_op = 'DELETE' then jsonb_build_object('old', to_jsonb(old))
               when tg_op = 'UPDATE' then jsonb_build_object('new', to_jsonb(new))
               else jsonb_build_object('new', to_jsonb(new)) end);
  return coalesce(new, old);
end $$;

create trigger trg_audit_user_roles after insert or delete on public.user_roles
  for each row execute function public.audit_row();

-- first admin setup
create or replace function public.admin_exists()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where role = 'admin')
$$;

create or replace function public.claim_first_admin()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(7710001);
  if exists (select 1 from public.user_roles where role = 'admin') then
    return false;
  end if;
  insert into public.user_roles(user_id, role) values (auth.uid(), 'admin');
  return true;
end $$;
revoke execute on function public.claim_first_admin() from public, anon;
grant execute on function public.claim_first_admin() to authenticated;

-- ---------- STORE SETTINGS (singleton) ----------
create table public.store_settings (
  id boolean primary key default true check (id),
  store_name text not null default 'weshop',
  currency text not null default 'TND',
  delivery_fee numeric(12,3) not null default 7 check (delivery_fee >= 0),
  free_delivery_threshold numeric(12,3) check (free_delivery_threshold is null or free_delivery_threshold >= 0),
  support_phone text,
  support_email text,
  default_low_stock_threshold int not null default 5 check (default_low_stock_threshold >= 0),
  return_window_days int not null default 14 check (return_window_days between 0 and 365),
  delivery_cities text[] not null default array[]::text[],
  announcement_fr text,
  announcement_ar text,
  updated_at timestamptz not null default now()
);
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
grant all on public.store_settings to service_role;
alter table public.store_settings enable row level security;
create policy "Anyone reads store settings" on public.store_settings for select to anon, authenticated using (true);
create policy "Admins update store settings" on public.store_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create trigger trg_settings_updated before update on public.store_settings for each row execute function public.set_updated_at();
create trigger trg_audit_settings after update on public.store_settings for each row execute function public.audit_row();

insert into public.store_settings (id, delivery_fee, free_delivery_threshold, delivery_cities, announcement_fr, announcement_ar)
values (true, 7, 150,
  array['Tunis','Ariana','Ben Arous','Manouba','Nabeul','Zaghouan','Bizerte','Béja','Jendouba','Le Kef','Siliana','Sousse','Monastir','Mahdia','Sfax','Kairouan','Kasserine','Sidi Bouzid','Gabès','Médenine','Tataouine','Gafsa','Tozeur','Kébili'],
  'Paiement à la livraison partout en Tunisie',
  'الدفع عند الاستلام في كامل تراب الجمهورية');

-- ---------- CATEGORIES ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  name_fr text not null check (length(trim(name_fr)) between 1 and 120),
  name_ar text check (name_ar is null or length(name_ar) <= 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description_fr text check (description_fr is null or length(description_fr) <= 2000),
  description_ar text check (description_ar is null or length(description_ar) <= 2000),
  image_url text,
  display_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_categories_parent on public.categories(parent_id);
grant select on public.categories to anon;
grant select, insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;
alter table public.categories enable row level security;
create policy "Public reads active categories" on public.categories for select to anon, authenticated using (is_active or public.is_staff());
create policy "Admins insert categories" on public.categories for insert to authenticated with check (public.is_admin());
create policy "Admins update categories" on public.categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete categories" on public.categories for delete to authenticated using (public.is_admin());
create trigger trg_categories_updated before update on public.categories for each row execute function public.set_updated_at();
create trigger trg_audit_categories after insert or update or delete on public.categories for each row execute function public.audit_row();

create or replace function public.prevent_category_cycle()
returns trigger language plpgsql set search_path = public as $$
declare v_parent uuid := new.parent_id; v_depth int := 0;
begin
  while v_parent is not null loop
    if v_parent = new.id then raise exception 'category_cycle'; end if;
    select parent_id into v_parent from public.categories where id = v_parent;
    v_depth := v_depth + 1;
    if v_depth > 20 then raise exception 'category_too_deep'; end if;
  end loop;
  return new;
end $$;
create trigger trg_categories_cycle before insert or update of parent_id on public.categories
  for each row execute function public.prevent_category_cycle();

-- ---------- CATEGORY ATTRIBUTES ----------
create table public.category_attributes (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9]+(_[a-z0-9]+)*$'),
  name_fr text not null check (length(trim(name_fr)) between 1 and 80),
  name_ar text check (name_ar is null or length(name_ar) <= 80),
  type public.attribute_type not null default 'text',
  unit text check (unit is null or length(unit) <= 20),
  is_required boolean not null default false,
  is_filterable boolean not null default false,
  is_searchable boolean not null default false,
  is_variant boolean not null default false,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (category_id, code),
  check (not is_variant or type in ('dropdown','color'))
);
create index idx_cat_attr_category on public.category_attributes(category_id);
grant select on public.category_attributes to anon;
grant select, insert, update, delete on public.category_attributes to authenticated;
grant all on public.category_attributes to service_role;
alter table public.category_attributes enable row level security;
create policy "Public reads attributes" on public.category_attributes for select to anon, authenticated using (true);
create policy "Admins insert attributes" on public.category_attributes for insert to authenticated with check (public.is_admin());
create policy "Admins update attributes" on public.category_attributes for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete attributes" on public.category_attributes for delete to authenticated using (public.is_admin());
create trigger trg_audit_cat_attr after insert or update or delete on public.category_attributes for each row execute function public.audit_row();

create table public.category_attribute_options (
  id uuid primary key default gen_random_uuid(),
  attribute_id uuid not null references public.category_attributes(id) on delete cascade,
  value text not null check (length(trim(value)) between 1 and 80),
  label_fr text check (label_fr is null or length(label_fr) <= 80),
  label_ar text check (label_ar is null or length(label_ar) <= 80),
  color_hex text check (color_hex is null or color_hex ~ '^#[0-9a-fA-F]{6}$'),
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (attribute_id, value)
);
create index idx_attr_opts_attr on public.category_attribute_options(attribute_id);
grant select on public.category_attribute_options to anon;
grant select, insert, update, delete on public.category_attribute_options to authenticated;
grant all on public.category_attribute_options to service_role;
alter table public.category_attribute_options enable row level security;
create policy "Public reads options" on public.category_attribute_options for select to anon, authenticated using (true);
create policy "Admins insert options" on public.category_attribute_options for insert to authenticated with check (public.is_admin());
create policy "Admins update options" on public.category_attribute_options for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete options" on public.category_attribute_options for delete to authenticated using (public.is_admin());

-- attributes inherited from ancestor categories (root first)
create or replace function public.get_category_attributes(_category_id uuid)
returns table (
  id uuid, category_id uuid, code text, name_fr text, name_ar text, type public.attribute_type,
  unit text, is_required boolean, is_filterable boolean, is_searchable boolean, is_variant boolean,
  display_order int, depth int, inherited boolean
) language sql stable set search_path = public as $$
  with recursive chain as (
    select c.id, c.parent_id, 0 as depth from public.categories c where c.id = _category_id
    union all
    select p.id, p.parent_id, chain.depth + 1 from public.categories p join chain on p.id = chain.parent_id
    where chain.depth < 20
  )
  select a.id, a.category_id, a.code, a.name_fr, a.name_ar, a.type, a.unit, a.is_required,
         a.is_filterable, a.is_searchable, a.is_variant, a.display_order, chain.depth, chain.depth > 0
  from chain join public.category_attributes a on a.category_id = chain.id
  order by chain.depth desc, a.display_order, a.name_fr
$$;

-- ---------- PRODUCTS ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  name_fr text not null check (length(trim(name_fr)) between 1 and 200),
  name_ar text check (name_ar is null or length(name_ar) <= 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sku text not null unique check (length(trim(sku)) between 1 and 64),
  description_fr text check (description_fr is null or length(description_fr) <= 10000),
  description_ar text check (description_ar is null or length(description_ar) <= 10000),
  brand text check (brand is null or length(brand) <= 80),
  model text check (model is null or length(model) <= 80),
  price numeric(12,3) not null check (price >= 0),
  promo_price numeric(12,3) check (promo_price is null or (promo_price >= 0 and promo_price < price)),
  warranty text check (warranty is null or length(warranty) <= 200),
  status public.product_status not null default 'draft',
  has_variants boolean not null default false,
  is_featured boolean not null default false,
  rating_avg numeric(3,2) not null default 0,
  rating_count int not null default 0,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_products_category on public.products(category_id);
create index idx_products_status on public.products(status);
create index idx_products_created on public.products(created_at desc);
grant select on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
create policy "Public reads published products" on public.products for select to anon, authenticated using (status = 'published' or public.is_staff());
create policy "Admins insert products" on public.products for insert to authenticated with check (public.is_admin());
create policy "Admins update products" on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete products" on public.products for delete to authenticated using (public.is_admin());
create trigger trg_products_updated before update on public.products for each row execute function public.set_updated_at();
create trigger trg_audit_products after insert or update or delete on public.products for each row execute function public.audit_row();

create or replace function public.set_published_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') and new.published_at is null then
    new.published_at = now();
  end if;
  return new;
end $$;
create trigger trg_products_published before insert or update of status on public.products for each row execute function public.set_published_at();

-- admin-only product cost info
create table public.product_private (
  product_id uuid primary key references public.products(id) on delete cascade,
  purchase_price numeric(12,3) not null default 0 check (purchase_price >= 0),
  internal_notes text,
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.product_private to authenticated;
grant all on public.product_private to service_role;
alter table public.product_private enable row level security;
create policy "Admins manage product costs" on public.product_private for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table public.product_attribute_values (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  attribute_id uuid not null references public.category_attributes(id) on delete cascade,
  option_id uuid references public.category_attribute_options(id) on delete cascade,
  value_text text check (value_text is null or length(value_text) <= 1000),
  value_number numeric,
  value_boolean boolean,
  value_date date
);
create unique index uq_product_attr_value on public.product_attribute_values(product_id, attribute_id, coalesce(option_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index idx_pav_attr_option on public.product_attribute_values(attribute_id, option_id);
grant select on public.product_attribute_values to anon;
grant select, insert, update, delete on public.product_attribute_values to authenticated;
grant all on public.product_attribute_values to service_role;
alter table public.product_attribute_values enable row level security;
create policy "Public reads values of published products" on public.product_attribute_values for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy "Admins manage attribute values" on public.product_attribute_values for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text,
  url text not null,
  alt text check (alt is null or length(alt) <= 200),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index idx_product_images_product on public.product_images(product_id, position);
grant select on public.product_images to anon;
grant select, insert, update, delete on public.product_images to authenticated;
grant all on public.product_images to service_role;
alter table public.product_images enable row level security;
create policy "Public reads images of published products" on public.product_images for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy "Admins manage images" on public.product_images for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- VARIANTS ----------
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null unique check (length(trim(sku)) between 1 and 64),
  combination_key text not null default ('v:' || gen_random_uuid()::text),
  price numeric(12,3) not null check (price >= 0),
  promo_price numeric(12,3) check (promo_price is null or (promo_price >= 0 and promo_price < price)),
  barcode text check (barcode is null or length(barcode) <= 64),
  is_active boolean not null default true,
  is_default boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_variant_combination unique (product_id, combination_key) deferrable initially deferred
);
create index idx_variants_product on public.product_variants(product_id);
grant select on public.product_variants to anon;
grant select, insert, update, delete on public.product_variants to authenticated;
grant all on public.product_variants to service_role;
alter table public.product_variants enable row level security;
create policy "Public reads variants of published products" on public.product_variants for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy "Admins insert variants" on public.product_variants for insert to authenticated with check (public.is_admin());
create policy "Admins update variants" on public.product_variants for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete variants" on public.product_variants for delete to authenticated using (public.is_admin());
create trigger trg_variants_updated before update on public.product_variants for each row execute function public.set_updated_at();
create trigger trg_audit_variants after insert or update or delete on public.product_variants for each row execute function public.audit_row();

create table public.variant_costs (
  variant_id uuid primary key references public.product_variants(id) on delete cascade,
  cost numeric(12,3) not null default 0 check (cost >= 0),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.variant_costs to authenticated;
grant all on public.variant_costs to service_role;
alter table public.variant_costs enable row level security;
create policy "Admins manage variant costs" on public.variant_costs for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table public.variant_attribute_values (
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  attribute_id uuid not null references public.category_attributes(id) on delete cascade,
  option_id uuid not null references public.category_attribute_options(id) on delete cascade,
  primary key (variant_id, attribute_id)
);
create index idx_vav_option on public.variant_attribute_values(option_id);
grant select on public.variant_attribute_values to anon;
grant select, insert, update, delete on public.variant_attribute_values to authenticated;
grant all on public.variant_attribute_values to service_role;
alter table public.variant_attribute_values enable row level security;
create policy "Public reads variant values" on public.variant_attribute_values for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.product_variants v join public.products p on p.id = v.product_id where v.id = variant_id and p.status = 'published'));
create policy "Admins manage variant values" on public.variant_attribute_values for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.refresh_variant_combination()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid := coalesce(new.variant_id, old.variant_id);
begin
  update public.product_variants
     set combination_key = coalesce(
       (select string_agg(attribute_id::text || ':' || option_id::text, '|' order by attribute_id)
          from public.variant_attribute_values where variant_id = v_id),
       'v:' || v_id::text)
   where id = v_id;
  return null;
end $$;
create trigger trg_vav_combination after insert or update or delete on public.variant_attribute_values
  for each row execute function public.refresh_variant_combination();

-- ---------- INVENTORY ----------
create table public.inventory (
  variant_id uuid primary key references public.product_variants(id) on delete cascade,
  available int not null default 0 check (available >= 0),
  reserved int not null default 0 check (reserved >= 0),
  damaged int not null default 0 check (damaged >= 0),
  incoming int not null default 0 check (incoming >= 0),
  low_stock_threshold int not null default 5 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now()
);
grant select on public.inventory to authenticated;
grant all on public.inventory to service_role;
alter table public.inventory enable row level security;
create policy "Staff read inventory" on public.inventory for select to authenticated using (public.is_staff());

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid references public.product_variants(id) on delete set null,
  sku text,
  from_bucket text check (from_bucket in ('available','reserved','damaged','incoming')),
  to_bucket text check (to_bucket in ('available','reserved','damaged','incoming')),
  quantity int not null check (quantity > 0),
  movement_type public.movement_type not null,
  reason text check (reason is null or length(reason) <= 500),
  order_id uuid,
  return_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (from_bucket is not null or to_bucket is not null)
);
create index idx_movements_variant on public.inventory_movements(variant_id, created_at desc);
create index idx_movements_created on public.inventory_movements(created_at desc);
grant select on public.inventory_movements to authenticated;
grant all on public.inventory_movements to service_role;
alter table public.inventory_movements enable row level security;
create policy "Staff read movements" on public.inventory_movements for select to authenticated using (public.is_staff());

create or replace function public.handle_new_variant()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.inventory(variant_id, low_stock_threshold)
  values (new.id, coalesce((select default_low_stock_threshold from public.store_settings where id), 5))
  on conflict do nothing;
  insert into public.variant_costs(variant_id, cost)
  values (new.id, coalesce((select purchase_price from public.product_private where product_id = new.product_id), 0))
  on conflict do nothing;
  return new;
end $$;
create trigger trg_variant_created after insert on public.product_variants for each row execute function public.handle_new_variant();

-- ---------- ADDRESSES ----------
create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  label text check (label is null or length(label) <= 60),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  phone text not null check (length(phone) between 8 and 20),
  city text not null check (length(trim(city)) between 2 and 80),
  address_line text not null check (length(trim(address_line)) between 5 and 500),
  instructions text check (instructions is null or length(instructions) <= 500),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_addresses_user on public.addresses(user_id);
grant select, insert, update, delete on public.addresses to authenticated;
grant all on public.addresses to service_role;
alter table public.addresses enable row level security;
create policy "Users manage own addresses" on public.addresses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Staff read addresses" on public.addresses for select to authenticated using (public.is_staff());

-- ---------- PROMOTIONS ----------
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  description text check (description is null or length(description) <= 300),
  type public.promotion_type not null default 'percent',
  value numeric(12,3) not null check (value > 0),
  min_order_amount numeric(12,3) not null default 0 check (min_order_amount >= 0),
  max_uses int check (max_uses is null or max_uses > 0),
  used_count int not null default 0 check (used_count >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (type <> 'percent' or value <= 100)
);
grant select, insert, update, delete on public.promotions to authenticated;
grant all on public.promotions to service_role;
alter table public.promotions enable row level security;
create policy "Admins manage promotions" on public.promotions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create trigger trg_audit_promotions after insert or update or delete on public.promotions for each row execute function public.audit_row();

-- ---------- ORDERS ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid,
  customer_name text not null,
  phone text not null,
  email text,
  city text not null,
  address text not null,
  instructions text,
  status public.order_status not null default 'pending',
  payment_status public.payment_status not null default 'unpaid',
  payment_method text not null default 'cod' check (payment_method = 'cod'),
  subtotal numeric(12,3) not null default 0,
  discount_total numeric(12,3) not null default 0,
  delivery_fee numeric(12,3) not null default 0,
  total numeric(12,3) not null default 0,
  promotion_id uuid references public.promotions(id) on delete set null,
  promo_code text,
  stock_state public.stock_state not null default 'reserved',
  confirmed_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_orders_user on public.orders(user_id, created_at desc);
create index idx_orders_status on public.orders(status);
create index idx_orders_created on public.orders(created_at desc);
create index idx_orders_phone on public.orders(phone);
grant select on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "Customers read own orders; staff read all" on public.orders for select to authenticated using (user_id = auth.uid() or public.is_staff());
create trigger trg_orders_updated before update on public.orders for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  product_name text not null,
  variant_label text,
  sku text not null,
  image_url text,
  unit_price numeric(12,3) not null check (unit_price >= 0),
  unit_cost numeric(12,3) not null default 0 check (unit_cost >= 0),
  quantity int not null check (quantity > 0),
  line_total numeric(12,3) not null
);
create index idx_order_items_order on public.order_items(order_id);
create index idx_order_items_variant on public.order_items(variant_id);
create index idx_order_items_product on public.order_items(product_id);
grant select on public.order_items to authenticated;
grant all on public.order_items to service_role;
alter table public.order_items enable row level security;
create policy "Read items of own orders; staff all" on public.order_items for select to authenticated
  using (public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  note text,
  changed_by uuid,
  created_at timestamptz not null default now()
);
create index idx_osh_order on public.order_status_history(order_id, created_at);
grant select on public.order_status_history to authenticated;
grant all on public.order_status_history to service_role;
alter table public.order_status_history enable row level security;
create policy "Read history of own orders; staff all" on public.order_status_history for select to authenticated
  using (public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

create table public.order_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  note text not null check (length(trim(note)) between 1 and 2000),
  author_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index idx_order_notes_order on public.order_notes(order_id);
grant select, insert on public.order_notes to authenticated;
grant all on public.order_notes to service_role;
alter table public.order_notes enable row level security;
create policy "Staff read order notes" on public.order_notes for select to authenticated using (public.is_staff());
create policy "Staff add order notes" on public.order_notes for insert to authenticated with check (public.is_staff() and author_id = auth.uid());

create table public.cash_collections (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  amount_expected numeric(12,3) not null,
  amount_collected numeric(12,3) not null check (amount_collected >= 0),
  collected_at timestamptz not null,
  collected_by_name text not null,
  recorded_by uuid,
  note text,
  created_at timestamptz not null default now()
);
grant select on public.cash_collections to authenticated;
grant all on public.cash_collections to service_role;
alter table public.cash_collections enable row level security;
create policy "Staff read cash collections" on public.cash_collections for select to authenticated using (public.is_staff());

-- ---------- RETURNS ----------
create table public.returns (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null,
  status public.return_status not null default 'requested',
  reason text not null check (length(trim(reason)) between 2 and 200),
  description text check (description is null or length(description) <= 2000),
  photos text[] not null default array[]::text[],
  admin_note text,
  refund_amount numeric(12,3) not null default 0,
  processed_at timestamptz,
  processed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_returns_order on public.returns(order_id);
create index idx_returns_user on public.returns(user_id);
grant select on public.returns to authenticated;
grant all on public.returns to service_role;
alter table public.returns enable row level security;
create policy "Customers read own returns; staff all" on public.returns for select to authenticated using (user_id = auth.uid() or public.is_staff());
create trigger trg_returns_updated before update on public.returns for each row execute function public.set_updated_at();

create table public.return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.returns(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  variant_id uuid not null,
  quantity int not null check (quantity > 0),
  condition public.return_condition,
  processed_at timestamptz,
  loss_amount numeric(12,3) not null default 0
);
create index idx_return_items_return on public.return_items(return_id);
create index idx_return_items_order_item on public.return_items(order_item_id);
grant select on public.return_items to authenticated;
grant all on public.return_items to service_role;
alter table public.return_items enable row level security;
create policy "Read items of own returns; staff all" on public.return_items for select to authenticated
  using (public.is_staff() or exists (select 1 from public.returns r where r.id = return_id and r.user_id = auth.uid()));

create table public.return_status_history (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.returns(id) on delete cascade,
  from_status public.return_status,
  to_status public.return_status not null,
  note text,
  changed_by uuid,
  created_at timestamptz not null default now()
);
create index idx_rsh_return on public.return_status_history(return_id, created_at);
grant select on public.return_status_history to authenticated;
grant all on public.return_status_history to service_role;
alter table public.return_status_history enable row level security;
create policy "Read history of own returns; staff all" on public.return_status_history for select to authenticated
  using (public.is_staff() or exists (select 1 from public.returns r where r.id = return_id and r.user_id = auth.uid()));

-- ---------- REVIEWS ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  author_name text check (author_name is null or length(author_name) <= 80),
  rating int not null check (rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 2000),
  is_verified boolean not null default false,
  status public.review_status not null default 'published',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index idx_reviews_product on public.reviews(product_id, status);
grant select on public.reviews to anon;
grant select, insert, update, delete on public.reviews to authenticated;
grant all on public.reviews to service_role;
alter table public.reviews enable row level security;

create or replace function public.has_purchased(_product_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
    where oi.product_id = _product_id and o.user_id = auth.uid() and o.status in ('delivered','returned')
  )
$$;

create policy "Public reads published reviews" on public.reviews for select to anon, authenticated
  using (status = 'published' or user_id = auth.uid() or public.is_staff());
create policy "Purchasers write reviews" on public.reviews for insert to authenticated
  with check (user_id = auth.uid() and public.has_purchased(product_id));
create policy "Authors edit own reviews; staff moderate" on public.reviews for update to authenticated
  using (user_id = auth.uid() or public.is_staff()) with check (user_id = auth.uid() or public.is_staff());
create policy "Authors or admins delete reviews" on public.reviews for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

create or replace function public.guard_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.is_verified := public.has_purchased(new.product_id);
    new.status := 'published';
    if new.author_name is null then
      select left(split_part(coalesce(full_name, ''), ' ', 1), 80) into new.author_name from public.profiles where id = new.user_id;
    end if;
  elsif not public.is_staff() then
    new.status := old.status;
    new.is_verified := old.is_verified;
    new.user_id := old.user_id;
    new.product_id := old.product_id;
  end if;
  return new;
end $$;
create trigger trg_reviews_guard before insert or update on public.reviews for each row execute function public.guard_review();
create trigger trg_reviews_updated before update on public.reviews for each row execute function public.set_updated_at();

create or replace function public.refresh_product_rating()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_pid uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products p set
    rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.reviews where product_id = v_pid and status = 'published'), 0),
    rating_count = (select count(*) from public.reviews where product_id = v_pid and status = 'published')
  where p.id = v_pid;
  return null;
end $$;
create trigger trg_reviews_rating after insert or update or delete on public.reviews for each row execute function public.refresh_product_rating();

-- ---------- NOTIFICATIONS ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_notifications_user on public.notifications(user_id, created_at desc);
grant select, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "Users read own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "Users mark own notifications" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Users delete own notifications" on public.notifications for delete to authenticated using (user_id = auth.uid());

-- ---------- FINANCE LEDGER ----------
create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  entry_type public.finance_entry_type not null,
  amount numeric(12,3) not null check (amount >= 0),
  order_id uuid references public.orders(id) on delete set null,
  return_id uuid references public.returns(id) on delete set null,
  variant_id uuid,
  dedupe_key text not null unique,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index idx_finance_type_date on public.finance_entries(entry_type, created_at);
grant select on public.finance_entries to authenticated;
grant all on public.finance_entries to service_role;
alter table public.finance_entries enable row level security;
create policy "Admins read finance" on public.finance_entries for select to authenticated using (public.is_admin());

-- ---------- REALTIME ----------
-- New Supabase projects ship with the supabase_realtime publication, but guard it
-- so the migration is safe on projects where it was dropped.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_status_history'
    ) then
      alter publication supabase_realtime add table public.order_status_history;
    end if;
  end if;
end $$;

-- ===== 0002_transactional_functions.sql =====
-- =========================================================
-- weshop transactional business functions
-- =========================================================

-- normalize Tunisian phone to 8 digits (returns null if invalid)
create or replace function public.normalize_phone(_phone text)
returns text language plpgsql immutable set search_path = public as $$
declare v text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g');
begin
  if v like '00216%' then v := substr(v, 6); end if;
  if v like '216%' and length(v) = 11 then v := substr(v, 4); end if;
  if v ~ '^[2-9][0-9]{7}$' then return v; end if;
  return null;
end $$;

-- ---------- internal: move stock between buckets with movement log ----------
create or replace function public._move_stock(
  _variant_id uuid, _from text, _to text, _qty int, _type public.movement_type,
  _reason text, _order_id uuid, _return_id uuid, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_inv public.inventory; v_sku text;
begin
  if _qty is null or _qty <= 0 then raise exception 'invalid_quantity'; end if;
  select * into v_inv from public.inventory where variant_id = _variant_id for update;
  if not found then raise exception 'inventory_not_found'; end if;
  if _from = 'available' and v_inv.available < _qty then raise exception 'insufficient_stock'; end if;
  if _from = 'reserved'  and v_inv.reserved  < _qty then raise exception 'insufficient_reserved'; end if;
  if _from = 'damaged'   and v_inv.damaged   < _qty then raise exception 'insufficient_damaged'; end if;
  if _from = 'incoming'  and v_inv.incoming  < _qty then raise exception 'insufficient_incoming'; end if;

  update public.inventory set
    available = available - (case when _from = 'available' then _qty else 0 end) + (case when _to = 'available' then _qty else 0 end),
    reserved  = reserved  - (case when _from = 'reserved'  then _qty else 0 end) + (case when _to = 'reserved'  then _qty else 0 end),
    damaged   = damaged   - (case when _from = 'damaged'   then _qty else 0 end) + (case when _to = 'damaged'   then _qty else 0 end),
    incoming  = incoming  - (case when _from = 'incoming'  then _qty else 0 end) + (case when _to = 'incoming'  then _qty else 0 end),
    updated_at = now()
  where variant_id = _variant_id;

  select sku into v_sku from public.product_variants where id = _variant_id;
  insert into public.inventory_movements(variant_id, sku, from_bucket, to_bucket, quantity, movement_type, reason, order_id, return_id, created_by)
  values (_variant_id, v_sku, _from, _to, _qty, _type, left(_reason, 500), _order_id, _return_id, _actor);
end $$;
revoke execute on function public._move_stock(uuid, text, text, int, public.movement_type, text, uuid, uuid, uuid) from public, anon, authenticated;

-- ---------- availability for storefront ----------
create or replace function public.get_variant_availability(_product_ids uuid[])
returns table (variant_id uuid, product_id uuid, available int)
language sql stable security definer set search_path = public as $$
  select v.id, v.product_id, i.available
  from public.product_variants v
  join public.products p on p.id = v.product_id
  join public.inventory i on i.variant_id = v.id
  where v.product_id = any(_product_ids) and p.status = 'published' and v.is_active
$$;
grant execute on function public.get_variant_availability(uuid[]) to anon, authenticated;

-- ---------- CREATE ORDER (COD) ----------
create or replace function public.create_order(
  _customer_name text, _phone text, _city text, _address text,
  _instructions text, _email text, _items jsonb,
  _promo_code text default null, _save_address boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
  v_settings public.store_settings;
  v_promo public.promotions;
  v_lines int := 0;
begin
  if coalesce(length(trim(_customer_name)), 0) < 2 or length(_customer_name) > 120 then raise exception 'invalid_name'; end if;
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if coalesce(length(trim(_city)), 0) < 2 or length(_city) > 80 then raise exception 'invalid_city'; end if;
  if coalesce(length(trim(_address)), 0) < 5 or length(_address) > 500 then raise exception 'invalid_address'; end if;
  if length(coalesce(_instructions, '')) > 500 then raise exception 'invalid_instructions'; end if;
  if _email is not null and length(trim(_email)) > 0 and _email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 or jsonb_array_length(_items) > 50 then
    raise exception 'invalid_items';
  end if;

  select * into v_settings from public.store_settings where id;

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  insert into public.orders(reference, user_id, customer_name, phone, email, city, address, instructions, status, stock_state)
  values (v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''), trim(_city), trim(_address),
          nullif(trim(coalesce(_instructions, '')), ''), 'pending', 'reserved')
  returning id into v_order_id;

  -- aggregate duplicate lines; lock in variant id order to avoid deadlocks
  for r in
    select (e->>'variant_id')::uuid as variant_id, sum((e->>'quantity')::int) as qty
    from jsonb_array_elements(_items) e
    group by 1 order by 1
  loop
    if r.variant_id is null or r.qty is null or r.qty < 1 or r.qty > 100 then raise exception 'invalid_quantity'; end if;

    select v.id, v.sku, v.price, v.promo_price, v.is_active, p.id as product_id, p.name_fr, p.status,
           coalesce(c.cost, 0) as cost,
           (select string_agg(coalesce(o.label_fr, o.value), ' / ' order by a.display_order, a.name_fr)
              from public.variant_attribute_values vav
              join public.category_attribute_options o on o.id = vav.option_id
              join public.category_attributes a on a.id = vav.attribute_id
             where vav.variant_id = v.id) as label,
           (select pi.url from public.product_images pi where pi.product_id = p.id order by pi.position limit 1) as image
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
      left join public.variant_costs c on c.variant_id = v.id
     where v.id = r.variant_id;

    if not found or not v_var.is_active or v_var.status <> 'published' then
      raise exception 'variant_unavailable';
    end if;

    perform 1 from public.inventory where variant_id = r.variant_id and available >= r.qty for update;
    if not found then raise exception 'insufficient_stock:%', v_var.sku; end if;

    perform public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);
    insert into public.order_items(order_id, product_id, variant_id, product_name, variant_label, sku, image_url, unit_price, unit_cost, quantity, line_total)
    values (v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image, v_unit, v_var.cost, r.qty, v_unit * r.qty);

    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  end loop;

  if v_lines = 0 then raise exception 'invalid_items'; end if;

  if _promo_code is not null and length(trim(_promo_code)) > 0 then
    select * into v_promo from public.promotions
     where code = upper(trim(_promo_code)) and is_active
       and (starts_at is null or starts_at <= now())
       and (ends_at is null or ends_at >= now())
       and (max_uses is null or used_count < max_uses)
     for update;
    if not found then raise exception 'invalid_promo'; end if;
    if v_subtotal < v_promo.min_order_amount then raise exception 'promo_min_not_met'; end if;
    v_discount := case when v_promo.type = 'percent' then round(v_subtotal * v_promo.value / 100, 3)
                       else least(v_promo.value, v_subtotal) end;
    update public.promotions set used_count = used_count + 1 where id = v_promo.id;
  end if;

  v_fee := case when v_settings.free_delivery_threshold is not null and (v_subtotal - v_discount) >= v_settings.free_delivery_threshold
                then 0 else coalesce(v_settings.delivery_fee, 0) end;

  update public.orders set
    subtotal = v_subtotal, discount_total = v_discount, delivery_fee = v_fee,
    total = v_subtotal - v_discount + v_fee,
    promotion_id = v_promo.id, promo_code = v_promo.code
  where id = v_order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (v_order_id, null, 'pending', 'Commande passée', v_uid);

  if v_uid is not null and _save_address then
    if not exists (select 1 from public.addresses where user_id = v_uid and address_line = trim(_address) and city = trim(_city)) then
      insert into public.addresses(user_id, full_name, phone, city, address_line, instructions, is_default)
      values (v_uid, trim(_customer_name), v_phone, trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
              not exists (select 1 from public.addresses where user_id = v_uid));
    end if;
  end if;

  return jsonb_build_object('order_id', v_order_id, 'reference', v_ref, 'total', v_subtotal - v_discount + v_fee);
end $$;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text, boolean) to anon, authenticated;

-- ---------- promo preview (no side effects) ----------
create or replace function public.check_promo(_code text, _subtotal numeric)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.promotions; v_discount numeric(12,3);
begin
  select * into v from public.promotions
   where code = upper(trim(_code)) and is_active
     and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
     and (max_uses is null or used_count < max_uses);
  if not found then return jsonb_build_object('valid', false, 'error', 'invalid_promo'); end if;
  if _subtotal < v.min_order_amount then return jsonb_build_object('valid', false, 'error', 'promo_min_not_met', 'min', v.min_order_amount); end if;
  v_discount := case when v.type = 'percent' then round(_subtotal * v.value / 100, 3) else least(v.value, _subtotal) end;
  return jsonb_build_object('valid', true, 'code', v.code, 'discount', v_discount);
end $$;
grant execute on function public.check_promo(text, numeric) to anon, authenticated;

-- ---------- internal: apply order status ----------
create or replace function public._apply_order_status(_order_id uuid, _status public.order_status, _note text, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_allowed boolean;
  r record;
  v_cogs numeric(12,3);
begin
  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_order.status = _status then raise exception 'same_status'; end if;

  v_allowed := case v_order.status
    when 'pending' then _status in ('confirmed','cancelled')
    when 'confirmed' then _status in ('preparing','cancelled')
    when 'preparing' then _status in ('shipped','cancelled')
    when 'shipped' then _status in ('out_for_delivery','delivered','cancelled')
    when 'out_for_delivery' then _status in ('delivered','cancelled')
    when 'delivered' then _status in ('returned')
    else false end;
  if not v_allowed then raise exception 'invalid_transition'; end if;

  -- stock leaves the warehouse
  if _status in ('shipped','delivered') and v_order.stock_state = 'reserved' then
    for r in select variant_id, sum(quantity)::int q from public.order_items where order_id = _order_id group by variant_id order by variant_id loop
      perform public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, _order_id, null, _actor);
    end loop;
    update public.orders set stock_state = 'consumed' where id = _order_id;
    v_order.stock_state := 'consumed';
  end if;

  -- cancellation: release exactly once
  if _status = 'cancelled' then
    if v_order.stock_state = 'reserved' then
      for r in select variant_id, sum(quantity)::int q from public.order_items where order_id = _order_id group by variant_id order by variant_id loop
        perform public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, _order_id, null, _actor);
      end loop;
    elsif v_order.stock_state = 'consumed' then
      for r in select variant_id, sum(quantity)::int q from public.order_items where order_id = _order_id group by variant_id order by variant_id loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, _order_id, null, _actor);
      end loop;
    end if;
    update public.orders set stock_state = 'released' where id = _order_id;
  end if;

  -- delivered: book the sale once
  if _status = 'delivered' then
    select coalesce(sum(unit_cost * quantity), 0) into v_cogs from public.order_items where order_id = _order_id;
    insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by)
    values ('revenue', v_order.subtotal, _order_id, 'revenue:' || _order_id, _actor),
           ('cogs', v_cogs, _order_id, 'cogs:' || _order_id, _actor),
           ('discount', v_order.discount_total, _order_id, 'discount:' || _order_id, _actor),
           ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    on conflict (dedupe_key) do nothing;
  end if;

  update public.orders set
    status = _status,
    confirmed_at = case when _status = 'confirmed' then now() else confirmed_at end,
    shipped_at   = case when _status = 'shipped' then now() else shipped_at end,
    delivered_at = case when _status = 'delivered' then now() else delivered_at end,
    cancelled_at = case when _status = 'cancelled' then now() else cancelled_at end
  where id = _order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (_order_id, v_order.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  if v_order.user_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || _status::text, '/my-orders');
  end if;
end $$;
revoke execute on function public._apply_order_status(uuid, public.order_status, text, uuid) from public, anon, authenticated;

create or replace function public.update_order_status(_order_id uuid, _status public.order_status, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  perform public._apply_order_status(_order_id, _status, _note, auth.uid());
end $$;
revoke execute on function public.update_order_status(uuid, public.order_status, text) from public, anon;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;

create or replace function public.cancel_my_order(_order_id uuid, _reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v from public.orders where id = _order_id;
  if not found or v.user_id is distinct from auth.uid() then raise exception 'order_not_found'; end if;
  if v.status <> 'pending' then raise exception 'cannot_cancel'; end if;
  perform public._apply_order_status(_order_id, 'cancelled', coalesce('Annulée par le client. ' || _reason, 'Annulée par le client'), auth.uid());
end $$;
revoke execute on function public.cancel_my_order(uuid, text) from public, anon;
grant execute on function public.cancel_my_order(uuid, text) to authenticated;

-- ---------- CASH COLLECTION ----------
create or replace function public.collect_cod_payment(_order_id uuid, _amount numeric, _collected_by text, _collected_at timestamptz default now(), _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if _amount is null or _amount < 0 then raise exception 'invalid_amount'; end if;
  if coalesce(length(trim(_collected_by)), 0) < 2 then raise exception 'collector_required'; end if;
  select * into v from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v.status <> 'delivered' then raise exception 'order_not_delivered'; end if;
  if v.payment_status <> 'unpaid' then raise exception 'already_collected'; end if;

  insert into public.cash_collections(order_id, amount_expected, amount_collected, collected_at, collected_by_name, recorded_by, note)
  values (_order_id, v.total, _amount, coalesce(_collected_at, now()), trim(_collected_by), auth.uid(), nullif(trim(coalesce(_note, '')), ''));

  update public.orders set payment_status = 'paid' where id = _order_id;

  insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by, note)
  values ('cash_collected', _amount, _order_id, 'cash:' || _order_id, auth.uid(), 'Encaissé par ' || trim(_collected_by))
  on conflict (dedupe_key) do nothing;

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (_order_id, v.status, v.status, 'Paiement encaissé : ' || _amount::text || ' TND (' || trim(_collected_by) || ')', auth.uid());
end $$;
revoke execute on function public.collect_cod_payment(uuid, numeric, text, timestamptz, text) from public, anon;
grant execute on function public.collect_cod_payment(uuid, numeric, text, timestamptz, text) to authenticated;

-- ---------- INVENTORY ADJUSTMENTS ----------
create or replace function public.adjust_inventory(_variant_id uuid, _action text, _quantity int, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_cost numeric(12,3); v_mid uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if coalesce(length(trim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 then raise exception 'invalid_quantity'; end if;

  case _action
    when 'restock'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'restock', _reason, null, null, auth.uid());
    when 'initial'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'initial', _reason, null, null, auth.uid());
    when 'remove'           then perform public._move_stock(_variant_id, 'available', null, _quantity, 'removal', _reason, null, null, auth.uid());
    when 'damage'           then perform public._move_stock(_variant_id, 'available', 'damaged', _quantity, 'damage', _reason, null, null, auth.uid());
    when 'repair_damaged'   then perform public._move_stock(_variant_id, 'damaged', 'available', _quantity, 'damage_repaired', _reason, null, null, auth.uid());
    when 'writeoff_damaged' then perform public._move_stock(_variant_id, 'damaged', null, _quantity, 'damage_writeoff', _reason, null, null, auth.uid());
    when 'incoming'         then perform public._move_stock(_variant_id, null, 'incoming', _quantity, 'incoming', _reason, null, null, auth.uid());
    when 'receive_incoming' then perform public._move_stock(_variant_id, 'incoming', 'available', _quantity, 'incoming_received', _reason, null, null, auth.uid());
    else raise exception 'invalid_action';
  end case;

  if _action = 'damage' then
    select cost into v_cost from public.variant_costs where variant_id = _variant_id;
    select id into v_mid from public.inventory_movements where variant_id = _variant_id order by created_at desc limit 1;
    insert into public.finance_entries(entry_type, amount, variant_id, dedupe_key, created_by, note)
    values ('damage_loss', coalesce(v_cost, 0) * _quantity, _variant_id, 'damage:' || v_mid, auth.uid(), left(_reason, 300))
    on conflict (dedupe_key) do nothing;
  end if;
end $$;
revoke execute on function public.adjust_inventory(uuid, text, int, text) from public, anon;
grant execute on function public.adjust_inventory(uuid, text, int, text) to authenticated;

create or replace function public.set_low_stock_threshold(_variant_id uuid, _threshold int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if _threshold is null or _threshold < 0 or _threshold > 100000 then raise exception 'invalid_threshold'; end if;
  update public.inventory set low_stock_threshold = _threshold, updated_at = now() where variant_id = _variant_id;
end $$;
revoke execute on function public.set_low_stock_threshold(uuid, int) from public, anon;
grant execute on function public.set_low_stock_threshold(uuid, int) to authenticated;

-- ---------- RETURNS ----------
create or replace function public.request_return(_order_id uuid, _items jsonb, _reason text, _description text default null, _photos text[] default array[]::text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_window int;
  v_return_id uuid;
  v_ref text;
  r record;
  v_oi public.order_items;
  v_already int;
  v_count int := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if coalesce(length(trim(_reason)), 0) < 2 or length(_reason) > 200 then raise exception 'invalid_reason'; end if;
  if length(coalesce(_description, '')) > 2000 then raise exception 'invalid_description'; end if;
  if coalesce(array_length(_photos, 1), 0) > 6 then raise exception 'too_many_photos'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then raise exception 'invalid_items'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found or v_order.user_id is distinct from auth.uid() then raise exception 'order_not_found'; end if;
  if v_order.status <> 'delivered' then raise exception 'order_not_delivered'; end if;
  select return_window_days into v_window from public.store_settings where id;
  if v_order.delivered_at < now() - make_interval(days => v_window) then raise exception 'return_window_expired'; end if;

  v_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
  insert into public.returns(reference, order_id, user_id, reason, description, photos)
  values (v_ref, _order_id, auth.uid(), trim(_reason), nullif(trim(coalesce(_description, '')), ''), coalesce(_photos, array[]::text[]))
  returning id into v_return_id;

  for r in select (e->>'order_item_id')::uuid as oid, (e->>'quantity')::int as qty from jsonb_array_elements(_items) e loop
    if r.qty is null or r.qty <= 0 then continue; end if;
    select * into v_oi from public.order_items where id = r.oid and order_id = _order_id;
    if not found then raise exception 'invalid_item'; end if;
    select coalesce(sum(ri.quantity), 0) into v_already
      from public.return_items ri join public.returns rt on rt.id = ri.return_id
     where ri.order_item_id = r.oid and rt.status <> 'rejected';
    if v_already + r.qty > v_oi.quantity then raise exception 'quantity_exceeds_order'; end if;
    insert into public.return_items(return_id, order_item_id, variant_id, quantity) values (v_return_id, r.oid, v_oi.variant_id, r.qty);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then raise exception 'invalid_items'; end if;

  insert into public.return_status_history(return_id, from_status, to_status, note, changed_by)
  values (v_return_id, null, 'requested', 'Demande de retour', auth.uid());

  return jsonb_build_object('return_id', v_return_id, 'reference', v_ref);
end $$;
revoke execute on function public.request_return(uuid, jsonb, text, text, text[]) from public, anon;
grant execute on function public.request_return(uuid, jsonb, text, text, text[]) to authenticated;

create or replace function public.update_return_status(_return_id uuid, _status public.return_status, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.returns; v_ok boolean;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into v from public.returns where id = _return_id for update;
  if not found then raise exception 'return_not_found'; end if;
  v_ok := case v.status
    when 'requested' then _status in ('approved','rejected')
    when 'approved' then _status in ('received','rejected')
    else false end;
  if not v_ok then raise exception 'invalid_transition'; end if;
  update public.returns set status = _status, admin_note = coalesce(nullif(trim(coalesce(_note, '')), ''), admin_note) where id = _return_id;
  insert into public.return_status_history(return_id, from_status, to_status, note, changed_by)
  values (_return_id, v.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());
  insert into public.notifications(user_id, title, body, link)
  values (v.user_id, 'Retour ' || v.reference, 'Statut : ' || _status::text, '/my-returns');
end $$;
revoke execute on function public.update_return_status(uuid, public.return_status, text) from public, anon;
grant execute on function public.update_return_status(uuid, public.return_status, text) to authenticated;

-- _items: [{ "return_item_id": uuid, "condition": "resalable"|"damaged"|"unsellable" }]
create or replace function public.process_return(_return_id uuid, _items jsonb, _note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ret public.returns;
  v_order public.orders;
  r record;
  v_ri public.return_items;
  v_oi public.order_items;
  v_cond public.return_condition;
  v_refund numeric(12,3) := 0;
  v_loss numeric(12,3) := 0;
  v_ordered int; v_returned int;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into v_ret from public.returns where id = _return_id for update;
  if not found then raise exception 'return_not_found'; end if;
  if v_ret.status not in ('approved','received') then raise exception 'return_not_ready'; end if;
  select * into v_order from public.orders where id = v_ret.order_id for update;

  for r in select (e->>'return_item_id')::uuid as rid, (e->>'condition') as cond from jsonb_array_elements(_items) e loop
    select * into v_ri from public.return_items where id = r.rid and return_id = _return_id for update;
    if not found then raise exception 'invalid_item'; end if;
    if v_ri.processed_at is not null then raise exception 'already_processed'; end if;
    v_cond := r.cond::public.return_condition;
    select * into v_oi from public.order_items where id = v_ri.order_item_id;

    if v_cond = 'resalable' then
      perform public._move_stock(v_ri.variant_id, null, 'available', v_ri.quantity, 'return_restock', 'Retour ' || v_ret.reference, v_ret.order_id, _return_id, auth.uid());
      update public.return_items set condition = v_cond, processed_at = now(), loss_amount = 0 where id = v_ri.id;
    else
      perform public._move_stock(v_ri.variant_id, null, 'damaged', v_ri.quantity, 'return_damaged', 'Retour ' || v_ret.reference || ' (' || v_cond::text || ')', v_ret.order_id, _return_id, auth.uid());
      update public.return_items set condition = v_cond, processed_at = now(), loss_amount = v_oi.unit_cost * v_ri.quantity where id = v_ri.id;
      insert into public.finance_entries(entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
      values ('return_loss', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_loss:' || v_ri.id, auth.uid())
      on conflict (dedupe_key) do nothing;
      v_loss := v_loss + v_oi.unit_cost * v_ri.quantity;
    end if;

    insert into public.finance_entries(entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
    values ('return_revenue_reversal', v_oi.unit_price * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_rev:' || v_ri.id, auth.uid()),
           ('return_cogs_reversal', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_cogs:' || v_ri.id, auth.uid())
    on conflict (dedupe_key) do nothing;

    v_refund := v_refund + v_oi.unit_price * v_ri.quantity;
  end loop;

  if exists (select 1 from public.return_items where return_id = _return_id and processed_at is null) then
    raise exception 'all_items_required';
  end if;

  update public.returns set status = 'processed', refund_amount = v_refund, processed_at = now(), processed_by = auth.uid(),
         admin_note = coalesce(nullif(trim(coalesce(_note, '')), ''), admin_note)
   where id = _return_id;
  insert into public.return_status_history(return_id, from_status, to_status, note, changed_by)
  values (_return_id, v_ret.status, 'processed', nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  if v_order.payment_status = 'paid' and v_refund > 0 then
    insert into public.finance_entries(entry_type, amount, order_id, return_id, dedupe_key, created_by)
    values ('refund', v_refund, v_order.id, _return_id, 'refund:' || _return_id, auth.uid())
    on conflict (dedupe_key) do nothing;
  end if;

  -- whole order returned?
  select coalesce(sum(quantity), 0) into v_ordered from public.order_items where order_id = v_order.id;
  select coalesce(sum(ri.quantity), 0) into v_returned from public.return_items ri join public.returns rt on rt.id = ri.return_id
   where rt.order_id = v_order.id and rt.status = 'processed';
  if v_returned >= v_ordered and v_order.status = 'delivered' then
    perform public._apply_order_status(v_order.id, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
    if v_order.payment_status = 'paid' then
      update public.orders set payment_status = 'refunded' where id = v_order.id;
    end if;
  end if;

  insert into public.notifications(user_id, title, body, link)
  values (v_ret.user_id, 'Retour ' || v_ret.reference, 'Votre retour a été traité', '/my-returns');

  return jsonb_build_object('refund', v_refund, 'loss', v_loss);
end $$;
revoke execute on function public.process_return(uuid, jsonb, text) from public, anon;
grant execute on function public.process_return(uuid, jsonb, text) to authenticated;

-- ---------- GUEST TRACKING ----------
create or replace function public.track_order(_reference text, _phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.orders; v_phone text := public.normalize_phone(_phone);
begin
  if v_phone is null or coalesce(length(trim(_reference)), 0) < 4 then return null; end if;
  select * into v from public.orders where reference = upper(trim(_reference)) and phone = v_phone;
  if not found then return null; end if;
  return jsonb_build_object(
    'id', v.id, 'reference', v.reference, 'status', v.status, 'payment_status', v.payment_status,
    'created_at', v.created_at, 'customer_name', v.customer_name, 'city', v.city, 'address', v.address,
    'subtotal', v.subtotal, 'discount_total', v.discount_total, 'delivery_fee', v.delivery_fee, 'total', v.total,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_name', product_name, 'variant_label', variant_label,
                'quantity', quantity, 'unit_price', unit_price, 'line_total', line_total, 'image_url', image_url))
              from public.order_items where order_id = v.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('to_status', to_status, 'created_at', created_at) order by created_at)
              from public.order_status_history where order_id = v.id and from_status is distinct from to_status), '[]'::jsonb)
  );
end $$;
grant execute on function public.track_order(text, text) to anon, authenticated;

-- ---------- ADMIN: role management ----------
create or replace function public.set_user_role(_user_id uuid, _role public.app_role, _grant boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _grant then
    insert into public.user_roles(user_id, role) values (_user_id, _role) on conflict do nothing;
  else
    if _user_id = auth.uid() and _role = 'admin' then raise exception 'cannot_remove_self'; end if;
    delete from public.user_roles where user_id = _user_id and role = _role;
  end if;
end $$;
revoke execute on function public.set_user_role(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.set_user_role(uuid, public.app_role, boolean) to authenticated;

-- internal helpers shouldn't be callable directly by clients
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_variant() from public, anon, authenticated;
revoke execute on function public.refresh_variant_combination() from public, anon, authenticated;
revoke execute on function public.refresh_product_rating() from public, anon, authenticated;
revoke execute on function public.audit_row() from public, anon, authenticated;
revoke execute on function public.guard_review() from public, anon, authenticated;

-- ===== 0003_description_templates.sql =====
CREATE TABLE public.description_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  summary text CHECK (summary IS NULL OR char_length(summary) <= 200),
  instructions text NOT NULL CHECK (char_length(btrim(instructions)) BETWEEN 10 AND 3000),
  target_length text NOT NULL DEFAULT 'medium' CHECK (target_length IN ('short','medium','long')),
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.description_templates TO authenticated;
GRANT ALL ON public.description_templates TO service_role;

ALTER TABLE public.description_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read description templates" ON public.description_templates
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "Admins insert description templates" ON public.description_templates
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admins update description templates" ON public.description_templates
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admins delete description templates" ON public.description_templates
  FOR DELETE TO authenticated USING (public.is_admin());

CREATE TRIGGER description_templates_updated_at BEFORE UPDATE ON public.description_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER description_templates_audit AFTER INSERT OR UPDATE OR DELETE ON public.description_templates
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();


-- Seed rows for description_templates live in 0006_seed_demo_catalog.sql.

-- ===== 0004_storage_policies.sql =====
-- =========================================================
-- Storage: private buckets + object policies
-- =========================================================
-- Both buckets are private. The app uploads files and stores long-lived signed
-- URLs on catalog rows (see src/lib/storage.ts), so anonymous shoppers can still
-- render images without a public bucket.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('catalog', 'catalog', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('return-photos', 'return-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

-- Catalog images: anyone can read (signed links), only admins write
create policy "Catalog images readable" on storage.objects for select to anon, authenticated
  using (bucket_id = 'catalog');
create policy "Admins upload catalog images" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and public.is_admin());
create policy "Admins update catalog images" on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and public.is_admin());
create policy "Admins delete catalog images" on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and public.is_admin());

-- Return photos: customers write into their own folder; owner + staff read
create policy "Customers upload own return photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'return-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Owner or staff read return photos" on storage.objects for select to authenticated
  using (bucket_id = 'return-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));
create policy "Owner deletes own return photos" on storage.objects for delete to authenticated
  using (bucket_id = 'return-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== 0005_catalog_rpcs.sql =====
-- =========================================================
-- weshop catalog / marketplace-independent RPCs
-- Reconstructed on the fresh Supabase project.
-- Apply after 0004_storage_policies.sql. Depends on:
--   0001_core_schema.sql (tables, enums, RLS, triggers, helpers)
--   0002_transactional_functions.sql (public._move_stock)
--
--   save_product    : admin-only catalog writer (product + specs + variants + images)
--   delete_product  : admin-only delete; archives instead when order history exists
--   search_products : anonymous storefront listing (facets, sort, count)
--   get_best_sellers: anonymous storefront ranking by units sold
-- =========================================================

-- ---------- ADMIN: upsert one product with its attributes, variants and images ----------
create or replace function public.save_product(
  _product jsonb,
  _attributes jsonb,
  _variants jsonb,
  _images jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_category_id uuid;
  v_name_fr text;
  v_name_ar text;
  v_slug text;
  v_sku text;
  v_description_fr text;
  v_description_ar text;
  v_brand text;
  v_model text;
  v_warranty text;
  v_status public.product_status;
  v_status_txt text;
  v_is_featured boolean;
  v_has_variants boolean;
  v_purchase numeric(12,3);
  v_attrs jsonb;
  v_vars jsonb;
  v_imgs jsonb;
  v_n int;
  v_i int;
  v_j int;
  v_e jsonb;
  v_o jsonb;
  v_opt_list jsonb;
  v_attr_id uuid;
  v_opt_id uuid;
  v_vid uuid;
  v_is_new boolean;
  v_sku_v text;
  v_price numeric(12,3);
  v_promo numeric(12,3);
  v_cost numeric(12,3);
  v_barcode text;
  v_is_active boolean;
  v_stock int;
  v_txt text;
  v_min_price numeric(12,3);
  v_min_eff numeric(12,3);
  v_eff numeric(12,3);
  v_active_count int := 0;
  v_skus_seen text[] := '{}';
  v_combo_keys text[] := '{}';
  v_combo text;
  v_missing text;
  v_kept_ids uuid[] := '{}';
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if _product is null or jsonb_typeof(_product) <> 'object' then
    raise exception 'invalid_payload: product';
  end if;

  v_attrs := case when _attributes is null or jsonb_typeof(_attributes) <> 'array' then '[]'::jsonb else _attributes end;
  v_vars  := case when _variants   is null or jsonb_typeof(_variants)   <> 'array' then '[]'::jsonb else _variants   end;
  v_imgs  := case when _images     is null or jsonb_typeof(_images)     <> 'array' then '[]'::jsonb else _images     end;

  -- ---------- product scalars ----------
  v_name_fr := btrim(coalesce(_product->>'name_fr', ''));
  if v_name_fr = '' or length(v_name_fr) > 200 then
    raise exception 'invalid_payload: name_fr';
  end if;

  v_name_ar := nullif(btrim(coalesce(_product->>'name_ar', '')), '');
  if v_name_ar is not null and length(v_name_ar) > 200 then
    raise exception 'invalid_payload: name_ar';
  end if;

  v_slug := btrim(coalesce(_product->>'slug', ''));
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'invalid_payload: slug';
  end if;

  v_sku := btrim(coalesce(_product->>'sku', ''));
  if v_sku = '' or length(v_sku) > 64 then
    raise exception 'invalid_payload: sku';
  end if;

  v_description_fr := nullif(btrim(coalesce(_product->>'description_fr', '')), '');
  if v_description_fr is not null and length(v_description_fr) > 10000 then
    raise exception 'invalid_payload: description_fr';
  end if;

  v_description_ar := nullif(btrim(coalesce(_product->>'description_ar', '')), '');
  if v_description_ar is not null and length(v_description_ar) > 10000 then
    raise exception 'invalid_payload: description_ar';
  end if;

  v_brand := nullif(btrim(coalesce(_product->>'brand', '')), '');
  if v_brand is not null and length(v_brand) > 80 then
    raise exception 'invalid_payload: brand';
  end if;

  v_model := nullif(btrim(coalesce(_product->>'model', '')), '');
  if v_model is not null and length(v_model) > 80 then
    raise exception 'invalid_payload: model';
  end if;

  v_warranty := nullif(btrim(coalesce(_product->>'warranty', '')), '');
  if v_warranty is not null and length(v_warranty) > 200 then
    raise exception 'invalid_payload: warranty';
  end if;

  v_status_txt := coalesce(nullif(btrim(coalesce(_product->>'status', '')), ''), 'draft');
  if v_status_txt not in ('draft', 'published', 'archived') then
    raise exception 'invalid_payload: status';
  end if;
  v_status := v_status_txt::public.product_status;

  v_is_featured := coalesce((_product->>'is_featured')::boolean, false);
  v_has_variants := coalesce((_product->>'has_variants')::boolean, false);

  v_txt := nullif(btrim(coalesce(_product->>'purchase_price', '')), '');
  if v_txt is null then
    v_purchase := 0;
  elsif v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'invalid_payload: purchase_price';
  else
    v_purchase := v_txt::numeric(12,3);
  end if;

  -- ---------- category + target product ----------
  if nullif(btrim(coalesce(_product->>'category_id', '')), '') is null then
    raise exception 'category_required';
  end if;
  v_category_id := (_product->>'category_id')::uuid;
  if not exists (select 1 from public.categories c where c.id = v_category_id) then
    raise exception 'invalid_payload: category';
  end if;

  v_txt := nullif(btrim(coalesce(_product->>'id', '')), '');
  if v_txt is not null then
    v_id := v_txt::uuid;
    if not exists (select 1 from public.products p where p.id = v_id) then
      raise exception 'invalid_payload: product not found';
    end if;
  end if;

  -- case-insensitive uniqueness, excluding the row being edited
  if exists (
    select 1 from public.products p
    where lower(p.sku) = lower(v_sku) and p.id is distinct from v_id
  ) then
    raise exception 'duplicate_sku: %', v_sku;
  end if;
  if exists (
    select 1 from public.products p
    where lower(p.slug) = lower(v_slug) and p.id is distinct from v_id
  ) then
    raise exception 'duplicate_slug: %', v_slug;
  end if;

  -- ---------- images ----------
  if jsonb_array_length(v_imgs) > 20 then
    raise exception 'too_many_images';
  end if;
  for v_i in 0 .. jsonb_array_length(v_imgs) - 1 loop
    v_e := v_imgs -> v_i;
    if jsonb_typeof(v_e) <> 'object' then
      raise exception 'invalid_payload: image';
    end if;
    if nullif(btrim(coalesce(v_e->>'url', '')), '') is null then
      raise exception 'invalid_payload: image url';
    end if;
    if nullif(btrim(coalesce(v_e->>'storage_path', '')), '') is not null and length(v_e->>'storage_path') > 1000 then
      raise exception 'invalid_payload: image storage_path';
    end if;
    if length(coalesce(v_e->>'alt', '')) > 200 then
      raise exception 'invalid_payload: image alt';
    end if;
  end loop;

  -- ---------- attribute values (spec sheet) ----------
  if jsonb_array_length(v_attrs) > 500 then
    raise exception 'invalid_payload: attributes';
  end if;
  for v_i in 0 .. jsonb_array_length(v_attrs) - 1 loop
    v_e := v_attrs -> v_i;
    if jsonb_typeof(v_e) <> 'object' then
      raise exception 'invalid_payload: attribute';
    end if;
    if nullif(btrim(coalesce(v_e->>'attribute_id', '')), '') is null then
      raise exception 'invalid_attribute';
    end if;
    v_attr_id := (v_e->>'attribute_id')::uuid;
    if not exists (
      select 1 from public.get_category_attributes(v_category_id) ca where ca.id = v_attr_id
    ) then
      raise exception 'invalid_attribute';
    end if;
    if nullif(btrim(coalesce(v_e->>'option_id', '')), '') is not null then
      v_opt_id := (v_e->>'option_id')::uuid;
      if not exists (
        select 1 from public.category_attribute_options o
        where o.id = v_opt_id and o.attribute_id = v_attr_id
      ) then
        raise exception 'invalid_option';
      end if;
    end if;
    v_txt := nullif(btrim(coalesce(v_e->>'value_number', '')), '');
    if v_txt is not null and v_txt !~ '^-?[0-9]+(\.[0-9]+)?$' then
      raise exception 'invalid_payload: value_number';
    end if;
    v_txt := nullif(btrim(coalesce(v_e->>'value_boolean', '')), '');
    if v_txt is not null and lower(v_txt) not in ('true', 'false') then
      raise exception 'invalid_payload: value_boolean';
    end if;
    v_txt := nullif(btrim(coalesce(v_e->>'value_date', '')), '');
    if v_txt is not null and v_txt !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'invalid_payload: value_date';
    end if;
  end loop;

  -- required, non-variant attributes of the category (inherited included)
  select string_agg(ca.name_fr, ', ')
    into v_missing
  from public.get_category_attributes(v_category_id) ca
  where ca.is_required
    and not ca.is_variant
    and not exists (
      select 1
      from jsonb_array_elements(v_attrs) e
      where (e->>'attribute_id')::uuid = ca.id
        and (
          nullif(btrim(coalesce(e->>'option_id', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_text', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_number', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_boolean', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_date', '')), '') is not null
        )
    );
  if v_missing is not null then
    raise exception 'missing_required: %', v_missing;
  end if;

  -- ---------- variants, first pass: validate + derive the product price ----------
  v_n := jsonb_array_length(v_vars);
  if v_n = 0 then
    raise exception 'variants_required';
  end if;
  if v_n > 200 then
    raise exception 'too_many_variants';
  end if;
  if not v_has_variants and v_n <> 1 then
    raise exception 'invalid_payload: exactly one variant is required when has_variants is false';
  end if;

  for v_i in 0 .. v_n - 1 loop
    v_e := v_vars -> v_i;
    if jsonb_typeof(v_e) <> 'object' then
      raise exception 'invalid_payload: variant';
    end if;

    if nullif(btrim(coalesce(v_e->>'id', '')), '') is not null then
      v_vid := (v_e->>'id')::uuid;
      if v_id is null or not exists (
        select 1 from public.product_variants pv where pv.id = v_vid and pv.product_id = v_id
      ) then
        raise exception 'invalid_payload: variant does not belong to this product';
      end if;
    end if;

    v_sku_v := btrim(coalesce(v_e->>'sku', ''));
    if v_sku_v = '' or length(v_sku_v) > 64 then
      raise exception 'invalid_payload: variant sku';
    end if;
    if lower(v_sku_v) = any (v_skus_seen) then
      raise exception 'duplicate_sku: %', v_sku_v;
    end if;
    if exists (
      select 1 from public.product_variants pv
      where lower(pv.sku) = lower(v_sku_v)
        and (v_id is null or pv.product_id is distinct from v_id)
    ) then
      raise exception 'duplicate_sku: %', v_sku_v;
    end if;
    v_skus_seen := array_append(v_skus_seen, lower(v_sku_v));

    v_txt := nullif(btrim(coalesce(v_e->>'price', '')), '');
    if v_txt is null or v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
      raise exception 'invalid_payload: variant price';
    end if;
    v_price := v_txt::numeric(12,3);

    v_txt := nullif(btrim(coalesce(v_e->>'promo_price', '')), '');
    v_promo := null;
    if v_txt is not null then
      if v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
        raise exception 'invalid_payload: variant promo_price';
      end if;
      v_promo := v_txt::numeric(12,3);
      if v_promo >= v_price then
        raise exception 'invalid_payload: promo_price must be lower than price';
      end if;
    end if;

    v_txt := nullif(btrim(coalesce(v_e->>'cost', '')), '');
    v_cost := 0;
    if v_txt is not null then
      if v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
        raise exception 'invalid_payload: variant cost';
      end if;
      v_cost := v_txt::numeric(12,3);
    end if;

    v_barcode := nullif(btrim(coalesce(v_e->>'barcode', '')), '');
    if v_barcode is not null and length(v_barcode) > 64 then
      raise exception 'invalid_payload: variant barcode';
    end if;

    v_is_active := coalesce((v_e->>'is_active')::boolean, true);

    v_stock := 0;
    if nullif(btrim(coalesce(v_e->>'id', '')), '') is null then
      v_txt := nullif(btrim(coalesce(v_e->>'initial_stock', '')), '');
      if v_txt is not null then
        if v_txt !~ '^[0-9]+$' then
          raise exception 'invalid_quantity';
        end if;
        v_stock := v_txt::int;
        if v_stock > 100000 then
          raise exception 'invalid_quantity';
        end if;
      end if;
    end if;

    v_opt_list := coalesce(v_e->'options', '[]'::jsonb);
    if jsonb_typeof(v_opt_list) <> 'array' then
      raise exception 'invalid_payload: variant options';
    end if;
    if jsonb_array_length(v_opt_list) > 0 then
      if jsonb_array_length(v_opt_list) > 20 then
        raise exception 'invalid_payload: variant options';
      end if;
      for v_j in 0 .. jsonb_array_length(v_opt_list) - 1 loop
        v_o := v_opt_list -> v_j;
        if jsonb_typeof(v_o) <> 'object' then
          raise exception 'invalid_payload: variant option';
        end if;
        if nullif(btrim(coalesce(v_o->>'attribute_id', '')), '') is null
           or nullif(btrim(coalesce(v_o->>'option_id', '')), '') is null then
          raise exception 'invalid_payload: variant option';
        end if;
        v_attr_id := (v_o->>'attribute_id')::uuid;
        v_opt_id := (v_o->>'option_id')::uuid;
        if not exists (
          select 1 from public.get_category_attributes(v_category_id) ca where ca.id = v_attr_id
        ) then
          raise exception 'invalid_attribute';
        end if;
        if not exists (
          select 1 from public.category_attribute_options o
          where o.id = v_opt_id and o.attribute_id = v_attr_id
        ) then
          raise exception 'invalid_option';
        end if;
      end loop;

      -- canonical combination key (same idea as public.refresh_variant_combination)
      select string_agg((o->>'attribute_id') || ':' || (o->>'option_id'), '|' order by (o->>'attribute_id'))
        into v_combo
      from jsonb_array_elements(v_opt_list) o;
      if v_combo = any (v_combo_keys) then
        raise exception 'duplicate_combination';
      end if;
      v_combo_keys := array_append(v_combo_keys, v_combo);
    elsif v_has_variants then
      raise exception 'variant_options_required';
    end if;

    if v_is_active then
      v_active_count := v_active_count + 1;
      if v_min_price is null or v_price < v_min_price then
        v_min_price := v_price;
      end if;
      v_eff := coalesce(v_promo, v_price);
      if v_min_eff is null or v_eff < v_min_eff then
        v_min_eff := v_eff;
      end if;
    end if;
  end loop;

  if v_active_count = 0 then
    raise exception 'active_variant_required';
  end if;

  -- ---------- product row ----------
  if v_id is null then
    insert into public.products (
      category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, model, price, promo_price, warranty, status, has_variants, is_featured
    ) values (
      v_category_id, v_name_fr, v_name_ar, v_slug, v_sku, v_description_fr, v_description_ar,
      v_brand, v_model, v_min_price,
      case when v_min_eff is not null and v_min_eff < v_min_price then v_min_eff else null end,
      v_warranty, v_status, v_has_variants, v_is_featured
    )
    returning id into v_id;
  else
    update public.products set
      category_id = v_category_id,
      name_fr = v_name_fr,
      name_ar = v_name_ar,
      slug = v_slug,
      sku = v_sku,
      description_fr = v_description_fr,
      description_ar = v_description_ar,
      brand = v_brand,
      model = v_model,
      price = v_min_price,
      promo_price = case when v_min_eff is not null and v_min_eff < v_min_price then v_min_eff else null end,
      warranty = v_warranty,
      status = v_status,
      has_variants = v_has_variants,
      is_featured = v_is_featured
    where id = v_id;
  end if;

  -- published_at is left to public.set_published_at() (trigger on 0001) to avoid double stamping.

  -- admin-only purchase cost (trigger handle_new_variant copies it to new variant costs)
  insert into public.product_private (product_id, purchase_price, updated_at)
  values (v_id, v_purchase, now())
  on conflict (product_id) do update
    set purchase_price = excluded.purchase_price, updated_at = now();

  -- ---------- replace attributes and images wholesale ----------
  delete from public.product_attribute_values where product_id = v_id;
  if jsonb_array_length(v_attrs) > 0 then
    insert into public.product_attribute_values (
      product_id, attribute_id, option_id, value_text, value_number, value_boolean, value_date
    )
    select distinct on (
      (e->>'attribute_id')::uuid,
      coalesce(nullif(btrim(coalesce(e->>'option_id', '')), '')::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
    )
      v_id,
      (e->>'attribute_id')::uuid,
      nullif(btrim(coalesce(e->>'option_id', '')), '')::uuid,
      nullif(btrim(coalesce(e->>'value_text', '')), ''),
      nullif(btrim(coalesce(e->>'value_number', '')), '')::numeric,
      case lower(btrim(coalesce(e->>'value_boolean', '')))
        when 'true' then true
        when 'false' then false
        else null
      end,
      nullif(btrim(coalesce(e->>'value_date', '')), '')::date
    from jsonb_array_elements(v_attrs) e
    where nullif(btrim(coalesce(e->>'option_id', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_text', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_number', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_boolean', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_date', '')), '') is not null;
  end if;

  delete from public.product_images where product_id = v_id;
  if jsonb_array_length(v_imgs) > 0 then
    insert into public.product_images (product_id, storage_path, url, alt, position)
    select
      v_id,
      nullif(btrim(coalesce(e->>'storage_path', '')), ''),
      btrim(coalesce(e->>'url', '')),
      nullif(btrim(coalesce(e->>'alt', '')), ''),
      (t.ord - 1)::int
    from jsonb_array_elements(v_imgs) with ordinality as t(e, ord);
  end if;

  -- ---------- variants, second pass: upsert rows, options, costs, initial stock ----------
  v_kept_ids := '{}';
  for v_i in 0 .. v_n - 1 loop
    v_e := v_vars -> v_i;
    v_is_new := nullif(btrim(coalesce(v_e->>'id', '')), '') is null;

    -- values were validated in the first pass
    v_price := (v_e->>'price')::numeric(12,3);
    v_promo := nullif(btrim(coalesce(v_e->>'promo_price', '')), '')::numeric(12,3);
    v_cost := coalesce(nullif(btrim(coalesce(v_e->>'cost', '')), '')::numeric(12,3), 0);
    v_barcode := nullif(btrim(coalesce(v_e->>'barcode', '')), '');
    v_is_active := coalesce((v_e->>'is_active')::boolean, true);
    v_stock := case
      when v_is_new then coalesce(nullif(btrim(coalesce(v_e->>'initial_stock', '')), '')::int, 0)
      else 0
    end;
    v_opt_list := coalesce(v_e->'options', '[]'::jsonb);

    if v_is_new then
      insert into public.product_variants (
        product_id, sku, price, promo_price, barcode, is_active, is_default, position
      ) values (
        v_id, btrim(v_e->>'sku'), v_price, v_promo, v_barcode, v_is_active,
        (not v_has_variants or v_i = 0), v_i
      )
      returning id into v_vid;
    else
      v_vid := (v_e->>'id')::uuid;
      update public.product_variants set
        sku = btrim(v_e->>'sku'),
        price = v_price,
        promo_price = v_promo,
        barcode = v_barcode,
        is_active = v_is_active,
        is_default = (not v_has_variants or v_i = 0),
        position = v_i
      where id = v_vid and product_id = v_id;
    end if;

    delete from public.variant_attribute_values where variant_id = v_vid;
    if jsonb_array_length(v_opt_list) > 0 then
      insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
      select distinct on ((o->>'attribute_id')::uuid)
        v_vid, (o->>'attribute_id')::uuid, (o->>'option_id')::uuid
      from jsonb_array_elements(v_opt_list) o;
    end if;

    insert into public.variant_costs (variant_id, cost)
    values (v_vid, v_cost)
    on conflict (variant_id) do update
      set cost = excluded.cost, updated_at = now();

    if v_is_new and v_stock > 0 then
      perform public._move_stock(v_vid, null, 'available', v_stock, 'initial', 'Stock initial', null, null, auth.uid());
    end if;

    v_kept_ids := array_append(v_kept_ids, v_vid);
  end loop;

  -- Removed variants: order lines keep a FK on the variant, so keep ordered ones (inactive)
  -- and hard-delete the rest.
  delete from public.product_variants pv
  where pv.product_id = v_id
    and not (pv.id = any (v_kept_ids))
    and not exists (select 1 from public.order_items oi where oi.variant_id = pv.id);

  update public.product_variants pv
  set is_active = false, is_default = false
  where pv.product_id = v_id
    and not (pv.id = any (v_kept_ids));

  -- Surface combination conflicts raised by the deferred unique constraint now,
  -- instead of at commit time.
  set constraints public.uq_variant_combination immediate;

  return v_id;
exception
  when invalid_text_representation then
    raise exception 'invalid_payload: invalid value';
  when invalid_datetime_format then
    raise exception 'invalid_payload: invalid date';
  when numeric_value_out_of_range then
    raise exception 'invalid_payload: value out of range';
  when string_data_right_truncation then
    raise exception 'invalid_payload: value too long';
end $$;

revoke all on function public.save_product(jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_product(jsonb, jsonb, jsonb, jsonb) to authenticated;

-- ---------- PUBLIC: storefront search (category tree, facets, sort, total count) ----------
create or replace function public.search_products(
  _q text default null,
  _category_id uuid default null,
  _filters jsonb default '{}'::jsonb,
  _sort text default 'relevance',
  _limit int default 24,
  _offset int default 0,
  _min_price numeric default null,
  _max_price numeric default null
) returns table (product_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  with recursive category_tree as (
    select c.id
    from public.categories c
    where c.id = _category_id
    union all
    select c.id
    from public.categories c
    join category_tree t on c.parent_id = t.id
  ),
  base as (
    select
      p.id,
      p.category_id,
      p.name_fr,
      p.name_ar,
      p.sku,
      p.brand,
      p.is_featured,
      p.rating_avg,
      p.rating_count,
      p.created_at,
      coalesce(p.published_at, p.created_at) as listed_at,
      coalesce(vp.min_variant_price, coalesce(p.promo_price, p.price)) as effective_price,
      coalesce(sold.total, 0)::bigint as sold,
      lower(btrim(coalesce(_q, ''))) as q_key,
      case
        when coalesce(nullif(btrim(_sort), ''), 'relevance') in
             ('relevance', 'new', 'price_asc', 'price_desc', 'popular', 'rating')
          then coalesce(nullif(btrim(_sort), ''), 'relevance')
        else 'relevance'
      end as sort_key
    from public.products p
    left join lateral (
      select min(coalesce(v.promo_price, v.price)) as min_variant_price
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ) vp on true
    left join lateral (
      select sum(oi.quantity) as total
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p.id
        and o.status not in ('cancelled', 'returned')
    ) sold on true
    where p.status = 'published'
  ),
  matched as (
    select b.*
    from base b
    where (_category_id is null or b.category_id in (select id from category_tree))
      and (
        b.q_key = ''
        or position(b.q_key in lower(b.name_fr)) > 0
        or position(b.q_key in lower(coalesce(b.name_ar, ''))) > 0
        or position(b.q_key in lower(b.sku)) > 0
        or position(b.q_key in lower(coalesce(b.brand, ''))) > 0
      )
      and (_min_price is null or b.effective_price >= _min_price)
      and (_max_price is null or b.effective_price <= _max_price)
      and not exists (
        select 1
        from jsonb_each(
          case
            when jsonb_typeof(coalesce(_filters, '{}'::jsonb)) = 'object'
              then coalesce(_filters, '{}'::jsonb)
            else '{}'::jsonb
          end
        ) f
        where jsonb_typeof(f.value) = 'array'
          and jsonb_array_length(f.value) > 0
          and not exists (
            -- product-level specs (text/number/boolean/dropdown values)
            select 1
            from public.product_attribute_values pav
            where pav.product_id = b.id
              and pav.attribute_id::text = f.key
              and pav.option_id::text in (select jsonb_array_elements_text(f.value))
            union all
            -- variant axes (size, colour...) carried by active variants
            select 1
            from public.variant_attribute_values vav
            join public.product_variants pv on pv.id = vav.variant_id
            where pv.product_id = b.id
              and pv.is_active
              and vav.attribute_id::text = f.key
              and vav.option_id::text in (select jsonb_array_elements_text(f.value))
          )
      )
  ),
  ranked as (
    select
      m.*,
      count(*) over () as total,
      case
        when m.q_key = '' then 0
        when lower(m.name_fr) = m.q_key
          or lower(coalesce(m.name_ar, '')) = m.q_key
          or lower(m.sku) = m.q_key then 0
        when starts_with(lower(m.name_fr), m.q_key)
          or starts_with(lower(coalesce(m.name_ar, '')), m.q_key) then 1
        when starts_with(lower(coalesce(m.brand, '')), m.q_key) then 2
        else 3
      end as match_rank
    from matched m
  )
  select r.id as product_id, r.total
  from ranked r
  order by
    case when r.sort_key = 'relevance' then r.match_rank end asc nulls last,
    case when r.sort_key = 'new' then r.listed_at end desc nulls last,
    case when r.sort_key = 'price_asc' then r.effective_price end asc nulls last,
    case when r.sort_key = 'price_desc' then r.effective_price end desc nulls last,
    case when r.sort_key = 'popular' then r.sold end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_avg end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_count end desc nulls last,
    r.is_featured desc,
    r.listed_at desc nulls last,
    r.created_at desc,
    r.id asc
  limit least(greatest(coalesce(_limit, 24), 0), 500)
  offset greatest(coalesce(_offset, 0), 0)
$$;

revoke all on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric) from public, anon;
grant execute on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric) to anon, authenticated;

-- ---------- PUBLIC: best sellers (units sold, published products only) ----------
create or replace function public.get_best_sellers(_limit int default 8)
returns table (product_id uuid, sold bigint)
language sql stable security definer set search_path = public as $$
  select oi.product_id, sum(oi.quantity)::bigint as sold
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.products p on p.id = oi.product_id
  where p.status = 'published'
    and o.status not in ('cancelled', 'returned')
  group by oi.product_id
  order by sum(oi.quantity) desc, max(o.created_at) desc, oi.product_id
  limit least(greatest(coalesce(_limit, 8), 0), 100)
$$;

revoke all on function public.get_best_sellers(int) from public, anon;
grant execute on function public.get_best_sellers(int) to anon, authenticated;

-- ---------- ADMIN: delete a product, or archive it when order history exists ----------
-- Matches the generated RPC contract: returns 'deleted' on a hard delete and
-- 'archived' when order lines force us to keep the catalog row for history.
create or replace function public.delete_product(_product_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if _product_id is null then
    raise exception 'invalid_payload: product id';
  end if;
  if not exists (select 1 from public.products p where p.id = _product_id) then
    raise exception 'product_not_found';
  end if;

  -- order_items.variant_id is ON DELETE RESTRICT and product_id is ON DELETE SET NULL:
  -- deleting would fail or orphan history, so keep every row and archive the product instead.
  if exists (
    select 1
    from public.order_items oi
    where oi.product_id = _product_id
      or oi.variant_id in (select pv.id from public.product_variants pv where pv.product_id = _product_id)
  ) then
    update public.products
    set status = 'archived'
    where id = _product_id and status <> 'archived';
    return 'archived';
  end if;

  -- Safe to drop the movement log too: with no order line, these rows are not referenced
  -- by any order and the variant FK would only null them out.
  delete from public.inventory_movements im
  where im.variant_id in (select pv.id from public.product_variants pv where pv.product_id = _product_id);

  -- Cascades: product_private, product_attribute_values, product_images, product_variants,
  -- variant_costs, variant_attribute_values, inventory, reviews.
  delete from public.products p where p.id = _product_id;
  return 'deleted';
end $$;

revoke all on function public.delete_product(uuid) from public, anon;
grant execute on function public.delete_product(uuid) to authenticated;

-- ===== 0006_seed_demo_catalog.sql =====
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
INSERT INTO public.profiles (id, full_name, email)
SELECT u.id, left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), 120), u.email FROM auth.users u
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.store_settings (id, delivery_fee, free_delivery_threshold, delivery_cities, announcement_fr, announcement_ar)
VALUES (true, 7, 150, ARRAY['Tunis','Ariana','Ben Arous','Manouba','Nabeul','Zaghouan','Bizerte','Béja','Jendouba','Le Kef','Siliana','Sousse','Monastir','Mahdia','Sfax','Kairouan','Kasserine','Sidi Bouzid','Gabès','Médenine','Tataouine','Gafsa','Tozeur','Kébili']::text[],
  'Livraison offerte dès 150 DT — paiement à la livraison', 'توصيل مجاني ابتداءً من 150 د.ت — الدفع عند الاستلام')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.description_templates (id, name, summary, instructions, target_length, display_order) VALUES
(md5('tpl-fiche')::uuid, 'Fiche complète', 'Accroche, paragraphe de présentation, points forts et conseils d''utilisation.', 'Commence par une phrase d''accroche qui donne envie. Enchaîne avec un paragraphe qui présente le produit et son usage. Ajoute une liste de 4 à 6 points forts concrets tirés des caractéristiques. Termine par une courte phrase rassurante (livraison partout en Tunisie, paiement à la livraison). Ton chaleureux et professionnel.', 'long', 1),
(md5('tpl-courte')::uuid, 'Courte & percutante', 'Deux ou trois phrases efficaces, idéales pour mobile.', 'Rédige 2 à 3 phrases maximum, directes et dynamiques. Mets en avant le bénéfice principal et une ou deux caractéristiques clés. Pas de liste à puces.', 'short', 2),
(md5('tpl-seo')::uuid, 'Optimisée SEO', 'Texte structuré qui reprend naturellement les mots-clés du produit.', 'Reprends naturellement le nom du produit, la marque, la catégorie et les caractéristiques importantes comme mots-clés, sans bourrage. Utilise un paragraphe d''introduction, puis une liste de points forts, puis un court paragraphe de conclusion. Phrases claires et lisibles.', 'medium', 3),
(md5('tpl-tech')::uuid, 'Technique à puces', 'Une phrase d''introduction puis les caractéristiques en liste.', 'Écris une seule phrase d''introduction, puis présente les caractéristiques techniques sous forme de liste à puces claire (nom de la caractéristique : valeur avec unité). Ton neutre et précis, sans superlatifs.', 'medium', 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, parent_id, name_fr, name_ar, slug, description_fr, description_ar, image_url, display_order, is_active) VALUES
(md5('cat-mode')::uuid, NULL, 'Mode & Vêtements', 'موضة وأزياء', 'mode', 'Vêtements du quotidien, confortables et faciles à porter.', 'ملابس يومية مريحة وسهلة الارتداء.', '/demo/robe-ete-fleurie.jpg', 1, true),
(md5('cat-electronique')::uuid, NULL, 'Électronique & High-Tech', 'إلكترونيات وتكنولوجيا', 'electronique', 'Audio, montres et accessoires pour votre téléphone.', 'سماعات، ساعات وإكسسوارات لهاتفك.', '/demo/ecouteurs-sans-fil.jpg', 2, true),
(md5('cat-maison-cuisine')::uuid, NULL, 'Maison & Cuisine', 'المنزل والمطبخ', 'maison-cuisine', 'Artisanat tunisien et rangement malin pour la maison.', 'حرف تونسية وحلول تخزين ذكية للمنزل.', '/demo/theiere-ceramique.jpg', 3, true),
(md5('cat-beaute')::uuid, NULL, 'Beauté & Bien-être', 'الجمال والعناية', 'beaute', 'Soins naturels inspirés des traditions méditerranéennes.', 'منتجات عناية طبيعية مستوحاة من التقاليد المتوسطية.', '/demo/huile-argan.jpg', 4, true),
(md5('cat-artisanat-terroir')::uuid, NULL, 'Artisanat & Terroir', 'صناعات تقليدية ومنتجات محلية', 'artisanat-terroir', 'Le savoir-faire authentique des artisans tunisiens : poterie, tissage et terroir.', 'أصالة الصناعة التقليدية التونسية: فخار نابل، مرقوم القيروان ومنتجات التراث.', '/demo/theiere-ceramique.jpg', 5, true),
(md5('cat-sport')::uuid, NULL, 'Sport & Fitness', 'رياضة ولياقة بدنية', 'sport-fitness', 'Matériel d''entraînement, tenues sportives et accessoires outdoor.', 'معدات التمارين الرياضية، ملابس رياضية مريحة ومستلزمات اللياقة.', '/demo/montre-connectee.jpg', 6, true),
(md5('cat-bebe-enfants')::uuid, NULL, 'Bébés & Enfants', 'أطفال ورضع', 'bebes-enfants', 'Vêtements doux pour bébés, puériculture et jeux d''éveil.', 'ملابس قطنية ناعمة للمواليد، ألعاب ذكاء وتنمية المهارات ومستلزمات الأطفال.', '/demo/robe-ete-fleurie.jpg', 7, true),
(md5('cat-livres-culture')::uuid, NULL, 'Livres & Papeterie', 'كتب وقرطاسية', 'livres-papeterie', 'Romans passionnants, livres, carnets et stylos de calligraphie.', 'روايات أدبية، كتب تطوير الذات، دفاتر ملاحظات فاخرة وأدوات خط عربي.', '/demo/theiere-ceramique.jpg', 8, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, parent_id, name_fr, name_ar, slug, image_url, display_order, is_active) VALUES
(md5('cat-t-shirts-sweats')::uuid, md5('cat-mode')::uuid, 'T-shirts & Sweats', 'تي شيرت وسويت شيرت', 't-shirts-sweats', '/demo/tshirt-coton-bio.jpg', 1, true),
(md5('cat-chemises')::uuid, md5('cat-mode')::uuid, 'Chemises & Hauts', 'قمصان وبلوزات', 'chemises', '/demo/chemise-lin.jpg', 2, true),
(md5('cat-robes')::uuid, md5('cat-mode')::uuid, 'Robes & Jupes', 'فساتين وتنانير', 'robes', '/demo/robe-ete-fleurie.jpg', 3, true),
(md5('cat-pantalons')::uuid, md5('cat-mode')::uuid, 'Pantalons & Jeans', 'سراويل وجينز', 'pantalons-jeans', '/demo/sweat-capuche.jpg', 4, true),
(md5('cat-chaussures')::uuid, md5('cat-mode')::uuid, 'Chaussures & Baskets', 'أحذية وأحذية رياضية', 'chaussures', '/demo/tshirt-coton-bio.jpg', 5, true),
(md5('cat-maroquinerie')::uuid, md5('cat-mode')::uuid, 'Sacs & Maroquinerie', 'حقائب ومصنوعات جلدية', 'sacs-maroquinerie', '/demo/robe-ete-fleurie.jpg', 6, true),

(md5('cat-audio')::uuid, md5('cat-electronique')::uuid, 'Audio & Écouteurs', 'صوتيات وسماعات', 'audio', '/demo/enceinte-bluetooth.jpg', 1, true),
(md5('cat-montres-accessoires')::uuid, md5('cat-electronique')::uuid, 'Montres Connectées', 'ساعات ذكية', 'montres-accessoires', '/demo/montre-connectee.jpg', 2, true),
(md5('cat-telephones-tablettes')::uuid, md5('cat-electronique')::uuid, 'Smartphones & Tablettes', 'هواتف وأجهزة لوحية', 'smartphones-tablettes', '/demo/chargeur-rapide.jpg', 3, true),
(md5('cat-accessoires-charge')::uuid, md5('cat-electronique')::uuid, 'Chargeurs & Câbles', 'شواحن وكابلات', 'chargeurs-cables', '/demo/chargeur-rapide.jpg', 4, true),
(md5('cat-gaming')::uuid, md5('cat-electronique')::uuid, 'Gaming & Jeux vidéo', 'ألعاب الفيديو وملحقاتها', 'gaming', '/demo/enceinte-bluetooth.jpg', 5, true),

(md5('cat-cuisine')::uuid, md5('cat-maison-cuisine')::uuid, 'Cuisine & Arts de la table', 'أدوات المطبخ ومائدة الطعام', 'cuisine', '/demo/theiere-ceramique.jpg', 1, true),
(md5('cat-rangement')::uuid, md5('cat-maison-cuisine')::uuid, 'Rangement & Organisation', 'تنظيم وترتيب المنزل', 'rangement', '/demo/bocaux-verre.jpg', 2, true),
(md5('cat-decoration')::uuid, md5('cat-maison-cuisine')::uuid, 'Décoration d''intérieur', 'ديكور المنزل والتحف', 'decoration-interieur', '/demo/theiere-ceramique.jpg', 3, true),
(md5('cat-linge-maison')::uuid, md5('cat-maison-cuisine')::uuid, 'Linge de lit & Bain', 'مفروشات ومناشف', 'linge-maison', '/demo/chemise-lin.jpg', 4, true),

(md5('cat-soins-visage')::uuid, md5('cat-beaute')::uuid, 'Soins du Visage', 'العناية بالوجه', 'soins-visage', '/demo/huile-argan.jpg', 1, true),
(md5('cat-soins')::uuid, md5('cat-beaute')::uuid, 'Soins du Corps & Bain', 'العناية بالجسم والاستحمام', 'soins-corps', '/demo/savon-naturel.jpg', 2, true),
(md5('cat-cheveux')::uuid, md5('cat-beaute')::uuid, 'Soins Capillaires', 'العناية بالشعر', 'soins-capillaires', '/demo/huile-argan.jpg', 3, true),
(md5('cat-parfums')::uuid, md5('cat-beaute')::uuid, 'Parfums & Brumes', 'عطور ومعطرات', 'parfums', '/demo/savon-naturel.jpg', 4, true),

(md5('cat-poterie-nabeul')::uuid, md5('cat-artisanat-terroir')::uuid, 'Poterie & Céramique de Nabeul', 'خزف وفخار نابل', 'poterie-ceramique', '/demo/theiere-ceramique.jpg', 1, true),
(md5('cat-bois-olivier')::uuid, md5('cat-artisanat-terroir')::uuid, 'Bois d''Olivier sculpté', 'خشب الزيتون المنحوت', 'bois-olivier', '/demo/bocaux-verre.jpg', 2, true),
(md5('cat-tapis-margoum')::uuid, md5('cat-artisanat-terroir')::uuid, 'Tapis & Margoum de Kairouan', 'زرابي ومرقوم القيروان', 'tapis-margoum', '/demo/chemise-lin.jpg', 3, true),
(md5('cat-terroir-tunisien')::uuid, md5('cat-artisanat-terroir')::uuid, 'Produits du Terroir & Huile d''Olive', 'زيت زيتون ومؤونة تونسية', 'produits-terroir', '/demo/huile-argan.jpg', 4, true),

(md5('cat-fitness-equipement')::uuid, md5('cat-sport')::uuid, 'Équipements de Musculation', 'معدات وأوزان رياضية', 'musculation-fitness', '/demo/montre-connectee.jpg', 1, true),
(md5('cat-sport-textile')::uuid, md5('cat-sport')::uuid, 'Vêtements & Baskets de Sport', 'أزياء رياضية وأحذية تمرين', 'textile-sport', '/demo/tshirt-coton-bio.jpg', 2, true),
(md5('cat-camping-outdoor')::uuid, md5('cat-sport')::uuid, 'Camping & Randonnée', 'تخييم ورحلات برية', 'camping-randonnee', '/demo/enceinte-bluetooth.jpg', 3, true),

(md5('cat-mode-bebe')::uuid, md5('cat-bebe-enfants')::uuid, 'Vêtements Bébé & Enfant', 'ملابس الرضع والأطفال', 'mode-bebe-enfant', '/demo/tshirt-coton-bio.jpg', 1, true),
(md5('cat-jouets-eveil')::uuid, md5('cat-bebe-enfants')::uuid, 'Jeux & Jouets d''éveil', 'ألعاب تعليمية وترفيهية', 'jouets-eveil', '/demo/bocaux-verre.jpg', 2, true),

(md5('cat-litterature')::uuid, md5('cat-livres-culture')::uuid, 'Romans & Littérature', 'روايات وأدب', 'romans-litterature', '/demo/theiere-ceramique.jpg', 1, true),
(md5('cat-papeterie')::uuid, md5('cat-livres-culture')::uuid, 'Carnets & Fournitures de Bureau', 'أجندات ومستلزمات مكتبية', 'papeterie-bureau', '/demo/bocaux-verre.jpg', 2, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.category_attributes (id, category_id, code, name_fr, name_ar, type, unit, is_required, is_filterable, is_searchable, is_variant, display_order) VALUES
(md5('att-mode.taille')::uuid, md5('cat-mode')::uuid, 'taille', 'Taille', 'المقاس', 'dropdown', NULL, false, true, false, true, 1),
(md5('att-mode.couleur')::uuid, md5('cat-mode')::uuid, 'couleur', 'Couleur', 'اللون', 'color', NULL, false, true, true, true, 2),
(md5('att-mode.matiere')::uuid, md5('cat-mode')::uuid, 'matiere', 'Matière', 'الخامة', 'text', NULL, true, false, true, false, 3),
(md5('att-mode.entretien')::uuid, md5('cat-mode')::uuid, 'entretien', 'Entretien', 'العناية', 'text', NULL, false, false, false, false, 4),
(md5('att-elec.couleur')::uuid, md5('cat-electronique')::uuid, 'couleur', 'Couleur', 'اللون', 'color', NULL, false, true, true, true, 1),
(md5('att-elec.autonomie')::uuid, md5('cat-electronique')::uuid, 'autonomie', 'Autonomie', 'عمر البطارية', 'measurement', 'h', false, false, false, false, 2),
(md5('att-audio.connectivite')::uuid, md5('cat-audio')::uuid, 'connectivite', 'Connectivité', 'الاتصال', 'dropdown', NULL, false, true, true, false, 1),
(md5('att-audio.etanche')::uuid, md5('cat-audio')::uuid, 'etanche', 'Résistant à l''eau', 'مقاوم للماء', 'boolean', NULL, false, false, false, false, 2),
(md5('att-acc.puissance')::uuid, md5('cat-montres-accessoires')::uuid, 'puissance', 'Puissance', 'القوة', 'measurement', 'W', false, false, false, false, 1),
(md5('att-maison.matiere')::uuid, md5('cat-maison-cuisine')::uuid, 'matiere', 'Matière', 'الخامة', 'dropdown', NULL, false, true, true, false, 1),
(md5('att-maison.capacite')::uuid, md5('cat-maison-cuisine')::uuid, 'capacite', 'Capacité', 'السعة', 'measurement', 'L', false, false, false, false, 2),
(md5('att-maison.faitmain')::uuid, md5('cat-maison-cuisine')::uuid, 'fait_main', 'Fait main', 'صنع يدوي', 'boolean', NULL, false, false, false, false, 3),
(md5('att-beaute.contenance')::uuid, md5('cat-beaute')::uuid, 'contenance', 'Contenance', 'الحجم', 'dropdown', NULL, false, true, false, true, 1),
(md5('att-beaute.peau')::uuid, md5('cat-beaute')::uuid, 'type_peau', 'Type de peau', 'نوع البشرة', 'multi_select', NULL, false, true, true, false, 2),
(md5('att-beaute.bio')::uuid, md5('cat-beaute')::uuid, 'bio', 'Certifié bio', 'عضوي معتمد', 'boolean', NULL, false, false, false, false, 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.category_attribute_options (id, attribute_id, value, label_fr, label_ar, color_hex, display_order)
SELECT md5('opt-' || o.att || '-' || o.val)::uuid, md5('att-' || o.att)::uuid, o.val, o.fr, o.ar, o.hex, o.ord
FROM (VALUES
  ('mode.taille','S','S','S',NULL,1), ('mode.taille','M','M','M',NULL,2), ('mode.taille','L','L','L',NULL,3), ('mode.taille','XL','XL','XL',NULL,4),
  ('mode.couleur','blanc','Blanc','أبيض','#FFFFFF',1), ('mode.couleur','noir','Noir','أسود','#1F2937',2), ('mode.couleur','gris','Gris chiné','رمادي','#9CA3AF',3),
  ('mode.couleur','vert-sauge','Vert sauge','أخضر مريمي','#9CAF88',4), ('mode.couleur','beige','Beige','بيج','#D6C7A1',5), ('mode.couleur','bleu-ciel','Bleu ciel','أزرق سماوي','#9CC9E8',6),
  ('elec.couleur','blanc','Blanc','أبيض','#FFFFFF',1), ('elec.couleur','noir','Noir','أسود','#1F2937',2), ('elec.couleur','bleu-canard','Bleu canard','أزرق بترولي','#0F5257',3),
  ('audio.connectivite','bt53','Bluetooth 5.3','بلوتوث 5.3',NULL,1), ('audio.connectivite','bt50','Bluetooth 5.0','بلوتوث 5.0',NULL,2),
  ('maison.matiere','ceramique','Céramique','خزف',NULL,1), ('maison.matiere','verre','Verre','زجاج',NULL,2), ('maison.matiere','bambou','Bambou','خيزران',NULL,3),
  ('beaute.contenance','50ml','50 ml','50 مل',NULL,1), ('beaute.contenance','100ml','100 ml','100 مل',NULL,2),
  ('beaute.peau','tous','Tous types','كل الأنواع',NULL,1), ('beaute.peau','seche','Peau sèche','بشرة جافة',NULL,2), ('beaute.peau','sensible','Peau sensible','بشرة حساسة',NULL,3)
) AS o(att, val, fr, ar, hex, ord)
ON CONFLICT (id) DO NOTHING;

DO $seed$
DECLARE
  d jsonb := $json$[
{"slug":"tshirt-coton-bio","sku":"WS-TS-001","cat":"t-shirts-sweats","fr":"T-shirt col rond coton bio","ar":"تي شيرت بياقة دائرية من القطن العضوي","brand":"Medina Wear","model":"MW-100","price":39.9,"cost":18,"featured":true,"days":2,"img":"tshirt-coton-bio",
 "dfr":"Le basique qu'on porte tous les jours. Coupe régulière, col rond côtelé et coton bio doux au toucher.\n\n• 100 % coton bio, 180 g/m²\n• Ne rétrécit pas au lavage\n• Coutures renforcées aux épaules",
 "dar":"القطعة الأساسية التي تلبسها كل يوم. قصة عادية، ياقة دائرية وقطن عضوي ناعم.\n\n• قطن عضوي 100٪، 180 غ/م²\n• لا ينكمش عند الغسيل\n• خياطة مقواة عند الكتفين",
 "attrs":[{"a":"mode.matiere","text":"100 % coton bio"},{"a":"mode.entretien","text":"Lavage en machine à 30 °C"}],
 "axes":[["mode.taille",["S","M","L","XL"]],["mode.couleur",["blanc","noir"]]]},
{"slug":"sweat-capuche-molleton","sku":"WS-SW-002","cat":"t-shirts-sweats","fr":"Sweat à capuche molleton","ar":"سويت شيرت بقبعة مبطن","brand":"Medina Wear","model":"MW-220","price":79,"promo":65,"cost":35,"featured":false,"days":6,"img":"sweat-capuche",
 "dfr":"Chaud sans être lourd, ce sweat à capuche molletonné accompagne vos soirées fraîches.\n\n• Intérieur molletonné doux\n• Capuche doublée avec cordon\n• Bords côtelés aux poignets et à la taille",
 "dar":"دافئ دون أن يكون ثقيلاً، يرافقك في الأمسيات الباردة.\n\n• بطانة داخلية ناعمة\n• قبعة مبطنة بحبل\n• حواف مضلعة عند المعصمين والخصر",
 "attrs":[{"a":"mode.matiere","text":"80 % coton, 20 % polyester"},{"a":"mode.entretien","text":"Lavage à 30 °C, sur l'envers"}],
 "axes":[["mode.taille",["M","L","XL"]],["mode.couleur",["gris","vert-sauge"]]]},
{"slug":"chemise-lin","sku":"WS-CH-003","cat":"chemises","fr":"Chemise en lin","ar":"قميص من الكتان","brand":"Sidi Bou","model":"SB-LIN","price":89,"cost":40,"featured":false,"days":10,"img":"chemise-lin",
 "dfr":"Légère et respirante, la chemise en lin idéale pour l'été tunisien.\n\n• 100 % lin lavé\n• Poche poitrine\n• Boutons nacrés",
 "dar":"خفيف ويسمح بمرور الهواء، القميص المثالي لصيف تونس.\n\n• كتان مغسول 100٪\n• جيب على الصدر\n• أزرار صدفية",
 "attrs":[{"a":"mode.matiere","text":"100 % lin"}],
 "axes":[["mode.taille",["S","M","L","XL"]],["mode.couleur",["beige","bleu-ciel"]]]},
{"slug":"robe-ete-fleurie","sku":"WS-RB-004","cat":"robes","fr":"Robe d'été fleurie","ar":"فستان صيفي مزهر","brand":"Jasmin","model":"JS-24","price":99,"promo":79,"cost":38,"featured":true,"days":1,"img":"robe-ete-fleurie",
 "dfr":"Une robe midi fluide aux motifs floraux terracotta et vert canard, avec manches ballon.\n\n• Viscose légère\n• Taille ajustée, jupe à volants\n• Longueur mi-mollet",
 "dar":"فستان متوسط الطول بنقوش زهور بلون التيراكوتا والأخضر، بأكمام منفوخة.\n\n• فسكوز خفيف\n• خصر محدد وتنورة بكشكش\n• طول إلى منتصف الساق",
 "attrs":[{"a":"mode.matiere","text":"100 % viscose"},{"a":"mode.entretien","text":"Lavage délicat à 30 °C"}],
 "axes":[["mode.taille",["S","M","L"]]]},
{"slug":"ecouteurs-sans-fil","sku":"WS-EC-005","cat":"audio","fr":"Écouteurs sans fil","ar":"سماعات أذن لاسلكية","brand":"SonicTN","model":"Buds Pro","warranty":"1 an","price":129,"promo":99,"cost":55,"featured":true,"days":3,"img":"ecouteurs-sans-fil",
 "dfr":"Un son clair et jusqu'à 24 heures d'écoute avec le boîtier de charge.\n\n• Bluetooth 5.3, connexion instantanée\n• Embouts en silicone en 3 tailles\n• Résistants aux éclaboussures",
 "dar":"صوت نقي وحتى 24 ساعة استماع مع علبة الشحن.\n\n• بلوتوث 5.3 واتصال فوري\n• سدادات سيليكون بثلاثة مقاسات\n• مقاومة للرذاذ",
 "attrs":[{"a":"elec.autonomie","num":24},{"a":"audio.connectivite","option":"bt53"},{"a":"audio.etanche","bool":true}],
 "axes":[["elec.couleur",["blanc","noir"]]]},
{"slug":"enceinte-bluetooth-portable","sku":"WS-EN-006","cat":"audio","fr":"Enceinte Bluetooth portable","ar":"مكبر صوت بلوتوث محمول","brand":"SonicTN","model":"Go Mini","warranty":"1 an","price":149,"cost":70,"featured":false,"days":12,"img":"enceinte-bluetooth",
 "dfr":"Compacte, avec sa dragonne, elle vous suit à la plage comme en terrasse.\n\n• 12 heures d'autonomie\n• Tissu résistant à l'eau\n• Commandes sur le dessus",
 "dar":"صغيرة الحجم مع حزام للحمل، ترافقك إلى الشاطئ أو الشرفة.\n\n• 12 ساعة تشغيل\n• قماش مقاوم للماء\n• أزرار تحكم في الأعلى",
 "attrs":[{"a":"elec.autonomie","num":12},{"a":"audio.connectivite","option":"bt50"},{"a":"audio.etanche","bool":true}],"axes":[]},
{"slug":"montre-connectee","sku":"WS-MT-007","cat":"montres-accessoires","fr":"Montre connectée","ar":"ساعة ذكية","brand":"SonicTN","model":"Fit 2","warranty":"1 an","price":199,"promo":169,"cost":95,"featured":true,"days":4,"img":"montre-connectee",
 "dfr":"Suivez vos pas, votre sommeil et vos notifications d'un coup d'œil.\n\n• Écran tactile lumineux\n• Bracelet silicone confortable\n• Jusqu'à 7 jours d'autonomie",
 "dar":"تابع خطواتك ونومك وإشعاراتك بنظرة واحدة.\n\n• شاشة لمس مضيئة\n• سوار سيليكون مريح\n• حتى 7 أيام من البطارية",
 "attrs":[{"a":"elec.autonomie","num":168}],"axes":[]},
{"slug":"chargeur-rapide-usb-c-20w","sku":"WS-CR-008","cat":"montres-accessoires","fr":"Chargeur rapide USB-C 20 W","ar":"شاحن سريع USB-C بقوة 20 واط","brand":"SonicTN","model":"PD20","warranty":"6 mois","price":35,"cost":14,"featured":false,"days":15,"img":"chargeur-rapide",
 "dfr":"Rechargez votre téléphone rapidement grâce à la charge 20 W. Câble USB-C inclus.\n\n• Charge rapide 20 W\n• Câble USB-C vers USB-C de 1 m\n• Format compact",
 "dar":"اشحن هاتفك بسرعة بفضل الشحن بقوة 20 واط. الكابل مرفق.\n\n• شحن سريع 20 واط\n• كابل USB-C إلى USB-C بطول 1 م\n• حجم صغير",
 "attrs":[{"a":"acc.puissance","num":20}],"axes":[]},
{"slug":"theiere-ceramique-peinte-main","sku":"WS-TH-009","cat":"cuisine","fr":"Théière en céramique peinte main","ar":"إبريق شاي خزفي مرسوم يدوياً","brand":"Nabeul Artisanat","price":59,"cost":25,"featured":true,"days":5,"img":"theiere-ceramique",
 "dfr":"Façonnée et peinte à la main à Nabeul, cette théière apporte une touche artisanale à votre table.\n\n• Céramique émaillée\n• Contenance 1 litre\n• Motifs uniques : chaque pièce est différente",
 "dar":"مصنوع ومرسوم يدوياً في نابل، يضيف لمسة حرفية إلى طاولتك.\n\n• خزف مطلي\n• سعة لتر واحد\n• نقوش فريدة، كل قطعة مختلفة",
 "attrs":[{"a":"maison.matiere","option":"ceramique"},{"a":"maison.capacite","num":1},{"a":"maison.faitmain","bool":true}],"axes":[]},
{"slug":"lot-3-bocaux-verre-bambou","sku":"WS-BC-010","cat":"rangement","fr":"Lot de 3 bocaux en verre et bambou","ar":"طقم 3 برطمانات من الزجاج والخيزران","brand":"Dar Home","price":45,"promo":39,"cost":18,"featured":false,"days":8,"img":"bocaux-verre",
 "dfr":"Rangez épices, café ou céréales avec style. Trois tailles, couvercles en bambou.\n\n• Verre borosilicate\n• Couvercles bambou avec joint\n• Capacité totale 1,5 litre",
 "dar":"رتّب التوابل أو القهوة أو الحبوب بأناقة. ثلاثة أحجام بأغطية من الخيزران.\n\n• زجاج بوروسيليكات\n• أغطية خيزران بحلقة عازلة\n• سعة إجمالية 1.5 لتر",
 "attrs":[{"a":"maison.matiere","option":"verre"},{"a":"maison.capacite","num":1.5},{"a":"maison.faitmain","bool":false}],"axes":[]},
{"slug":"huile-argan-bio","sku":"WS-HA-011","cat":"soins","fr":"Huile d'argan bio","ar":"زيت الأرغان العضوي","brand":"Zitouna","price":39,"cost":15,"featured":true,"days":7,"img":"huile-argan",
 "dfr":"Pressée à froid, l'huile d'argan nourrit la peau, les cheveux et les ongles.\n\n• 100 % pure, pressée à froid\n• Flacon en verre ambré avec pipette\n• Convient à tous les types de peau",
 "dar":"معصور على البارد، يغذي البشرة والشعر والأظافر.\n\n• نقي 100٪ ومعصور على البارد\n• قارورة زجاج كهرماني مع قطارة\n• مناسب لكل أنواع البشرة",
 "attrs":[{"a":"beaute.peau","options":["tous","seche"]},{"a":"beaute.bio","bool":true}],
 "axes":[["beaute.contenance",["50ml","100ml"]]],"vprice":{"50ml":[39,null,15],"100ml":[65,59,26]}},
{"slug":"savons-naturels-lot-3","sku":"WS-SV-012","cat":"soins","fr":"Savons naturels (lot de 3)","ar":"صابون طبيعي (3 قطع)","brand":"Zitouna","price":24,"cost":9,"featured":false,"days":9,"img":"savon-naturel",
 "dfr":"Trois savons saponifiés à froid : lait d'amande, olive & sauge, lavande.\n\n• Ingrédients d'origine naturelle\n• Sans parfum de synthèse\n• Environ 100 g par savon",
 "dar":"ثلاث قطع صابون مصنوعة على البارد: حليب اللوز، الزيتون والمريمية، الخزامى.\n\n• مكونات طبيعية\n• بدون عطور صناعية\n• حوالي 100 غ للقطعة",
 "attrs":[{"a":"beaute.peau","options":["tous","sensible"]},{"a":"beaute.bio","bool":false}],"axes":[]}
]$json$::jsonb;
  stocks int[] := ARRAY[14, 22, 9, 3, 18, 0, 12, 25, 7, 16, 11, 5];
  p jsonb; pa jsonb; t text; a1 text; a2 text; v1 text; v2 text; vk text; vp jsonb;
  pid uuid; vid uuid; pos int; si int := 0; vprice numeric; vpromo numeric; vcost numeric; st int;
BEGIN
  FOR p IN SELECT * FROM jsonb_array_elements(d) LOOP
    pid := md5('prod-' || (p->>'slug'))::uuid;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.products WHERE id = pid OR slug = p->>'slug' OR sku = p->>'sku');
    INSERT INTO public.products (id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar, brand, model, price, promo_price,
                                 warranty, status, has_variants, is_featured, published_at)
    VALUES (pid, md5('cat-' || (p->>'cat'))::uuid, p->>'fr', p->>'ar', p->>'slug', p->>'sku', p->>'dfr', p->>'dar', p->>'brand', p->>'model',
            (p->>'price')::numeric, (p->>'promo')::numeric, p->>'warranty', 'published',
            jsonb_array_length(p->'axes') > 0, (p->>'featured')::boolean, now() - make_interval(days => (p->>'days')::int));
    INSERT INTO public.product_private (product_id, purchase_price) VALUES (pid, (p->>'cost')::numeric) ON CONFLICT (product_id) DO NOTHING;
    INSERT INTO public.product_images (product_id, url, alt, position) VALUES (pid, '/demo/' || (p->>'img') || '.jpg', p->>'fr', 0);

    FOR pa IN SELECT * FROM jsonb_array_elements(p->'attrs') LOOP
      IF pa ? 'options' THEN
        FOR t IN SELECT * FROM jsonb_array_elements_text(pa->'options') LOOP
          INSERT INTO public.product_attribute_values (product_id, attribute_id, option_id)
          VALUES (pid, md5('att-' || (pa->>'a'))::uuid, md5('opt-' || (pa->>'a') || '-' || t)::uuid);
        END LOOP;
      ELSE
        INSERT INTO public.product_attribute_values (product_id, attribute_id, option_id, value_text, value_number, value_boolean)
        VALUES (pid, md5('att-' || (pa->>'a'))::uuid,
                CASE WHEN pa ? 'option' THEN md5('opt-' || (pa->>'a') || '-' || (pa->>'option'))::uuid END,
                pa->>'text', (pa->>'num')::numeric, (pa->>'bool')::boolean);
      END IF;
    END LOOP;

    a1 := p->'axes'->0->>0;
    a2 := p->'axes'->1->>0;
    pos := 0;
    FOR v1 IN SELECT x FROM jsonb_array_elements_text(coalesce(p->'axes'->0->1, '[""]'::jsonb)) x LOOP
      FOR v2 IN SELECT x FROM jsonb_array_elements_text(coalesce(p->'axes'->1->1, '[""]'::jsonb)) x LOOP
        pos := pos + 1;
        si := si + 1;
        vk := (p->>'slug') || '|' || v1 || '|' || v2;
        vid := md5('var-' || vk)::uuid;
        vp := p->'vprice'->v1;
        vprice := coalesce((vp->>0)::numeric, (p->>'price')::numeric);
        vpromo := CASE WHEN vp IS NOT NULL THEN (vp->>1)::numeric ELSE (p->>'promo')::numeric END;
        vcost := coalesce((vp->>2)::numeric, (p->>'cost')::numeric);
        INSERT INTO public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
        VALUES (vid, pid,
                (p->>'sku') || CASE WHEN v1 <> '' THEN '-' || upper(replace(v1, '-', '')) ELSE '' END || CASE WHEN v2 <> '' THEN '-' || upper(replace(v2, '-', '')) ELSE '' END,
                vprice, vpromo, true, a1 IS NULL, pos);
        IF a1 IS NOT NULL THEN
          INSERT INTO public.variant_attribute_values (variant_id, attribute_id, option_id) VALUES (vid, md5('att-' || a1)::uuid, md5('opt-' || a1 || '-' || v1)::uuid);
        END IF;
        IF a2 IS NOT NULL THEN
          INSERT INTO public.variant_attribute_values (variant_id, attribute_id, option_id) VALUES (vid, md5('att-' || a2)::uuid, md5('opt-' || a2 || '-' || v2)::uuid);
        END IF;
        UPDATE public.variant_costs SET cost = vcost WHERE variant_id = vid;
        st := stocks[((si - 1) % array_length(stocks, 1)) + 1];
        IF st > 0 THEN
          PERFORM public._move_stock(vid, NULL, 'available', st, 'initial', 'Stock initial (catalogue de démonstration)', NULL, NULL, NULL);
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
END $seed$;

-- ===== 0007_marketplace_enums.sql =====
-- =========================================================
-- weshop marketplace — enums
-- New values must land in their own migration so the following
-- migrations can safely use them in functions and policies.
-- =========================================================

-- Seller-owned listings need their own editorial lifecycle on top of
-- the existing admin catalogue lifecycle.
alter type public.product_status add value if not exists 'pending';
alter type public.product_status add value if not exists 'rejected';
alter type public.product_status add value if not exists 'paused';

-- Marketplace money movements: platform commission and its reversal.
alter type public.finance_entry_type add value if not exists 'commission';
alter type public.finance_entry_type add value if not exists 'commission_reversal';
alter type public.finance_entry_type add value if not exists 'seller_settlement';

do $$ begin
  create type public.seller_status as enum ('pending', 'approved', 'rejected', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.settlement_status as enum ('pending', 'partial', 'paid', 'cancelled');
exception when duplicate_object then null; end $$;

-- Second-hand condition. Categories opt in; the administrator controls the
-- allowed labels in store_settings.condition_options.
do $$ begin
  create type public.listing_condition as enum ('new', 'like_new', 'good', 'acceptable', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.moderation_action as enum (
    'submitted', 'approved', 'rejected', 'paused', 'reactivated', 'archived', 'updated'
  );
exception when duplicate_object then null; end $$;

commit;

begin;

-- ===== 0008_marketplace_schema.sql =====
-- =========================================================
-- weshop marketplace — schema
-- Seller profiles, listing ownership, seller order groups,
-- commission snapshots, settlements and moderation history.
-- =========================================================

-- ---------- STORE SETTINGS: marketplace configuration ----------
alter table public.store_settings
  add column if not exists default_commission_pct numeric(5,2) not null default 0
    check (default_commission_pct between 0 and 100),
  add column if not exists commission_fixed_fee numeric(12,3) not null default 0
    check (commission_fixed_fee >= 0),
  add column if not exists reapprove_seller_edits boolean not null default true,
  add column if not exists condition_options text[] not null
    default array['new', 'like_new', 'good', 'acceptable', 'other'],
  add column if not exists seller_terms_fr text,
  add column if not exists seller_terms_ar text;

-- Categories opt in to the second-hand condition field (furniture may, new
-- phones may not). The label list itself is global and admin-editable.
alter table public.categories
  add column if not exists allows_condition boolean not null default false;

-- ---------- SELLER PROFILES ----------
create table if not exists public.seller_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  shop_name text not null check (length(trim(shop_name)) between 2 and 80),
  shop_slug text not null unique check (shop_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  phone text not null check (length(phone) between 8 and 20),
  email text check (email is null or length(email) <= 200),
  city text not null check (length(trim(city)) between 2 and 80),
  address text check (address is null or length(address) <= 500),
  description_fr text check (description_fr is null or length(description_fr) <= 2000),
  description_ar text check (description_ar is null or length(description_ar) <= 2000),
  logo_url text,
  status public.seller_status not null default 'pending',
  admin_note text check (admin_note is null or length(admin_note) <= 2000),
  extra jsonb not null default '{}'::jsonb,
  rating_avg numeric(3,2) not null default 0 check (rating_avg between 0 and 5),
  rating_count int not null default 0 check (rating_count >= 0),
  approved_at timestamptz,
  approved_by uuid,
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_seller_profiles_status on public.seller_profiles(status);
create index if not exists idx_seller_profiles_user on public.seller_profiles(user_id);
create trigger trg_seller_profiles_updated before update on public.seller_profiles
  for each row execute function public.set_updated_at();
create trigger trg_audit_seller_profiles after insert or update or delete on public.seller_profiles
  for each row execute function public.audit_row();

create table if not exists public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_name text not null,
  shop_slug text not null,
  phone text not null,
  email text,
  city text not null,
  address text,
  description_fr text,
  description_ar text,
  logo_url text,
  extra jsonb not null default '{}'::jsonb,
  status public.seller_status not null default 'pending',
  admin_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_seller_applications_user on public.seller_applications(user_id, created_at desc);
create index if not exists idx_seller_applications_status on public.seller_applications(status, created_at);
-- one open application per user
create unique index if not exists uq_seller_application_pending
  on public.seller_applications(user_id) where status = 'pending';

create table if not exists public.seller_status_history (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles(id) on delete cascade,
  from_status public.seller_status,
  to_status public.seller_status not null,
  note text check (note is null or length(note) <= 2000),
  changed_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_seller_status_history_seller
  on public.seller_status_history(seller_id, created_at desc);

-- ---------- COMMISSION SETTINGS ----------
-- One row per seller override plus exactly one default row (seller_id is null).
create table if not exists public.seller_commission_settings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid references public.seller_profiles(id) on delete cascade,
  commission_pct numeric(5,2) not null check (commission_pct between 0 and 100),
  fixed_fee numeric(12,3) not null default 0 check (fixed_fee >= 0),
  note text check (note is null or length(note) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_commission_seller
  on public.seller_commission_settings(seller_id) where seller_id is not null;
create unique index if not exists uq_commission_default
  on public.seller_commission_settings((seller_id is null)) where seller_id is null;
create trigger trg_commission_updated before update on public.seller_commission_settings
  for each row execute function public.set_updated_at();

insert into public.seller_commission_settings (seller_id, commission_pct, fixed_fee, note)
select null, 0, 0, 'Taux par défaut — à configurer par l''administrateur'
where not exists (select 1 from public.seller_commission_settings where seller_id is null);

-- ---------- ADMIN-CONFIGURED SELLER APPLICATION QUESTIONS ----------
create table if not exists public.seller_application_fields (
  id uuid primary key default gen_random_uuid(),
  field_key text not null unique check (field_key ~ '^[a-z0-9]+(_[a-z0-9]+)*$'),
  label_fr text not null check (length(trim(label_fr)) between 1 and 120),
  label_ar text check (label_ar is null or length(label_ar) <= 120),
  field_type text not null default 'text' check (field_type in ('text', 'number', 'boolean', 'select')),
  options text[] not null default array[]::text[],
  is_required boolean not null default false,
  display_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_seller_fields_updated before update on public.seller_application_fields
  for each row execute function public.set_updated_at();

alter table public.seller_application_fields enable row level security;

-- ---------- PRODUCT OWNERSHIP ----------
alter table public.products
  add column if not exists seller_id uuid references public.seller_profiles(id) on delete restrict,
  add column if not exists condition public.listing_condition,
  add column if not exists moderation_feedback text check (moderation_feedback is null or length(moderation_feedback) <= 2000),
  add column if not exists submitted_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid;
create index if not exists idx_products_seller on public.products(seller_id, status);
create index if not exists idx_products_status_seller on public.products(status) where seller_id is not null;

-- ---------- SELLER ORDER GROUPS ----------
-- One order stays one customer-facing order. Each seller portion gets a
-- group so sellers can fulfill independently without seeing other sellers.
create table if not exists public.seller_order_groups (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_id uuid not null references public.seller_profiles(id) on delete restrict,
  status public.order_status not null default 'pending',
  subtotal numeric(12,3) not null default 0 check (subtotal >= 0),
  discount_total numeric(12,3) not null default 0 check (discount_total >= 0),
  refund_total numeric(12,3) not null default 0 check (refund_total >= 0),
  commission_rate numeric(5,2) not null default 0 check (commission_rate between 0 and 100),
  commission_fixed numeric(12,3) not null default 0 check (commission_fixed >= 0),
  commission_total numeric(12,3) not null default 0 check (commission_total >= 0),
  commission_reversed numeric(12,3) not null default 0 check (commission_reversed >= 0),
  net_amount numeric(12,3) not null default 0,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, seller_id)
);
create index if not exists idx_seller_groups_seller on public.seller_order_groups(seller_id, created_at desc);
create index if not exists idx_seller_groups_order on public.seller_order_groups(order_id);
create index if not exists idx_seller_groups_status on public.seller_order_groups(seller_id, status);
create trigger trg_seller_groups_updated before update on public.seller_order_groups
  for each row execute function public.set_updated_at();

create table if not exists public.seller_order_status_history (
  id uuid primary key default gen_random_uuid(),
  seller_group_id uuid not null references public.seller_order_groups(id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  note text check (note is null or length(note) <= 500),
  changed_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_seller_order_history_group
  on public.seller_order_status_history(seller_group_id, created_at);

alter table public.order_items
  add column if not exists seller_id uuid references public.seller_profiles(id) on delete set null,
  add column if not exists seller_group_id uuid references public.seller_order_groups(id) on delete set null,
  add column if not exists commission_rate numeric(5,2) not null default 0
    check (commission_rate between 0 and 100),
  add column if not exists commission_amount numeric(12,3) not null default 0
    check (commission_amount >= 0),
  add column if not exists discount_amount numeric(12,3) not null default 0
    check (discount_amount >= 0);
create index if not exists idx_order_items_seller on public.order_items(seller_id);
create index if not exists idx_order_items_seller_group on public.order_items(seller_group_id);

alter table public.orders
  add column if not exists has_seller_items boolean not null default false;

-- ---------- LISTING MODERATION ----------
create table if not exists public.listing_moderation_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  action public.moderation_action not null,
  note text check (note is null or length(note) <= 2000),
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_listing_moderation_product
  on public.listing_moderation_history(product_id, created_at desc);

-- ---------- SELLER SETTLEMENTS ----------
create table if not exists public.seller_settlements (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  seller_id uuid not null references public.seller_profiles(id) on delete restrict,
  period_start date,
  period_end date,
  gross_sales numeric(12,3) not null default 0 check (gross_sales >= 0),
  discounts numeric(12,3) not null default 0 check (discounts >= 0),
  refunds numeric(12,3) not null default 0 check (refunds >= 0),
  commission numeric(12,3) not null default 0 check (commission >= 0),
  fees numeric(12,3) not null default 0 check (fees >= 0),
  net_amount numeric(12,3) not null default 0,
  paid_amount numeric(12,3) not null default 0 check (paid_amount >= 0),
  status public.settlement_status not null default 'pending',
  note text check (note is null or length(note) <= 2000),
  settled_at timestamptz,
  settled_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_settlements_seller on public.seller_settlements(seller_id, created_at desc);
create trigger trg_settlements_updated before update on public.seller_settlements
  for each row execute function public.set_updated_at();

create table if not exists public.seller_settlement_items (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.seller_settlements(id) on delete cascade,
  seller_group_id uuid not null unique references public.seller_order_groups(id) on delete restrict,
  gross_amount numeric(12,3) not null default 0,
  commission_amount numeric(12,3) not null default 0,
  net_amount numeric(12,3) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_settlement_items_settlement on public.seller_settlement_items(settlement_id);

create table if not exists public.seller_settlement_payments (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.seller_settlements(id) on delete cascade,
  amount numeric(12,3) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  recorded_by uuid,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists idx_settlement_payments_settlement on public.seller_settlement_payments(settlement_id);

-- ---------- SELLER RETURN NOTES ----------
create table if not exists public.seller_return_notes (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.returns(id) on delete cascade,
  seller_id uuid not null references public.seller_profiles(id) on delete cascade,
  note text not null check (length(trim(note)) between 1 and 2000),
  author_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_seller_return_notes_return on public.seller_return_notes(return_id, created_at);

-- ---------- REVIEWS: SELLER RATING ----------
alter table public.reviews
  add column if not exists seller_id uuid references public.seller_profiles(id) on delete set null;
create index if not exists idx_reviews_seller on public.reviews(seller_id, status);

create or replace function public.set_review_seller()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select p.seller_id into new.seller_id from public.products p where p.id = new.product_id;
  return new;
end $$;
drop trigger if exists trg_reviews_seller on public.reviews;
create trigger trg_reviews_seller before insert or update of product_id on public.reviews
  for each row execute function public.set_review_seller();

create or replace function public.refresh_seller_rating()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_seller uuid := coalesce(new.seller_id, old.seller_id);
begin
  if v_seller is null then return null; end if;
  update public.seller_profiles sp set
    rating_avg = coalesce((
      select round(avg(r.rating)::numeric, 2)
      from public.reviews r
      where r.seller_id = v_seller and r.status = 'published'
    ), 0),
    rating_count = (
      select count(*) from public.reviews r
      where r.seller_id = v_seller and r.status = 'published'
    )
  where sp.id = v_seller;
  return null;
end $$;
drop trigger if exists trg_reviews_seller_rating on public.reviews;
create trigger trg_reviews_seller_rating after insert or update or delete on public.reviews
  for each row execute function public.refresh_seller_rating();

-- ---------- FINANCE LEDGER SUB-LEDGER ----------
alter table public.finance_entries
  add column if not exists seller_id uuid references public.seller_profiles(id) on delete set null,
  add column if not exists seller_group_id uuid references public.seller_order_groups(id) on delete set null;
create index if not exists idx_finance_seller on public.finance_entries(seller_id, created_at desc);

-- ---------- PUBLIC SHOP DIRECTORY ----------
-- Security-definer view: only approved shops and only public-safe columns.
-- Private seller contact details, address and notes stay behind RLS.
create or replace view public.public_seller_shops
with (security_invoker = false) as
select
  id, shop_slug, shop_name, description_fr, description_ar, logo_url, city,
  rating_avg, rating_count, created_at
from public.seller_profiles
where status = 'approved';
grant select on public.public_seller_shops to anon, authenticated;

-- ---------- GRANTS + RLS ----------
alter table public.seller_profiles enable row level security;
alter table public.seller_applications enable row level security;
alter table public.seller_status_history enable row level security;
alter table public.seller_commission_settings enable row level security;
alter table public.seller_order_groups enable row level security;
alter table public.seller_order_status_history enable row level security;
alter table public.listing_moderation_history enable row level security;
alter table public.seller_settlements enable row level security;
alter table public.seller_settlement_items enable row level security;
alter table public.seller_settlement_payments enable row level security;
alter table public.seller_return_notes enable row level security;

grant select on public.seller_profiles to authenticated;
grant select on public.seller_applications to authenticated;
grant select on public.seller_status_history to authenticated;
grant select on public.seller_commission_settings to authenticated;
grant select on public.seller_order_groups to authenticated;
grant select on public.seller_order_status_history to authenticated;
grant select on public.listing_moderation_history to authenticated;
grant select on public.seller_settlements to authenticated;
grant select on public.seller_settlement_items to authenticated;
grant select on public.seller_settlement_payments to authenticated;
grant select on public.seller_return_notes to authenticated;
grant select, insert, update, delete on public.seller_application_fields to authenticated;

grant all on public.seller_profiles to service_role;
grant all on public.seller_applications to service_role;
grant all on public.seller_status_history to service_role;
grant all on public.seller_commission_settings to service_role;
grant all on public.seller_order_groups to service_role;
grant all on public.seller_order_status_history to service_role;
grant all on public.listing_moderation_history to service_role;
grant all on public.seller_settlements to service_role;
grant all on public.seller_settlement_items to service_role;
grant all on public.seller_settlement_payments to service_role;
grant all on public.seller_return_notes to service_role;
grant all on public.seller_application_fields to service_role;

-- ---------- REALTIME ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'seller_order_groups'
    ) then
      alter publication supabase_realtime add table public.seller_order_groups;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'seller_profiles'
    ) then
      alter publication supabase_realtime add table public.seller_profiles;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'returns'
    ) then
      alter publication supabase_realtime add table public.returns;
    end if;
  end if;
end $$;

-- ===== 0009_seller_functions.sql =====
-- =========================================================
-- weshop marketplace — seller & listing functions
-- Onboarding, moderation, seller-owned catalog writes and
-- seller-safe inventory adjustments.
-- =========================================================

-- ---------- helpers ----------
-- Any seller profile for the caller (pending applications included).
create or replace function public.my_seller_id()
returns uuid language sql stable security definer set search_path = public as $$
  select sp.id from public.seller_profiles sp
  where sp.user_id = auth.uid()
  order by sp.created_at
  limit 1
$$;

-- Only an approved seller can sell.
create or replace function public.current_seller_id()
returns uuid language sql stable security definer set search_path = public as $$
  select sp.id from public.seller_profiles sp
  where sp.user_id = auth.uid() and sp.status = 'approved'
  limit 1
$$;

create or replace function public.is_seller()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_seller_id() is not null
$$;

revoke execute on function public.my_seller_id() from public, anon;
revoke execute on function public.current_seller_id() from public, anon;
revoke execute on function public.is_seller() from public, anon;
grant execute on function public.my_seller_id() to authenticated;
grant execute on function public.current_seller_id() to authenticated;
grant execute on function public.is_seller() to authenticated;

create or replace function public.require_seller()
returns public.seller_profiles language plpgsql stable security definer set search_path = public as $$
declare v public.seller_profiles;
begin
  select * into v from public.seller_profiles where user_id = auth.uid() and status = 'approved' limit 1;
  if not found then raise exception 'not_a_seller'; end if;
  return v;
end $$;
revoke execute on function public.require_seller() from public, anon, authenticated;
-- internal only: callers must be SECURITY DEFINER functions

-- ---------- SELLER ONBOARDING ----------
create or replace function public.submit_seller_application(_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.seller_profiles;
  v_seller_id uuid;
  v_name text;
  v_slug text;
  v_phone text;
  v_email text;
  v_city text;
  v_address text;
  v_desc_fr text;
  v_desc_ar text;
  v_logo text;
  v_extra jsonb;
  v_from public.seller_status;
  r record;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if _payload is null or jsonb_typeof(_payload) <> 'object' then raise exception 'invalid_payload'; end if;

  v_name := btrim(coalesce(_payload->>'shop_name', ''));
  if length(v_name) < 2 or length(v_name) > 80 then raise exception 'invalid_shop_name'; end if;

  v_slug := btrim(coalesce(_payload->>'shop_slug', ''));
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 80 then raise exception 'invalid_shop_slug'; end if;
  if exists (select 1 from public.seller_profiles sp where sp.shop_slug = v_slug and sp.user_id <> v_uid) then
    raise exception 'shop_slug_taken';
  end if;

  v_phone := public.normalize_phone(_payload->>'phone');
  if v_phone is null then raise exception 'invalid_phone'; end if;

  v_email := nullif(btrim(coalesce(_payload->>'email', '')), '');
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'invalid_email';
  end if;

  v_city := btrim(coalesce(_payload->>'city', ''));
  if length(v_city) < 2 or length(v_city) > 80 then raise exception 'invalid_city'; end if;

  v_address := nullif(btrim(coalesce(_payload->>'address', '')), '');
  if v_address is not null and length(v_address) > 500 then raise exception 'invalid_address'; end if;

  v_desc_fr := nullif(btrim(coalesce(_payload->>'description_fr', '')), '');
  if v_desc_fr is not null and length(v_desc_fr) > 2000 then raise exception 'invalid_description'; end if;
  v_desc_ar := nullif(btrim(coalesce(_payload->>'description_ar', '')), '');
  if v_desc_ar is not null and length(v_desc_ar) > 2000 then raise exception 'invalid_description'; end if;

  v_logo := nullif(btrim(coalesce(_payload->>'logo_url', '')), '');
  if v_logo is not null and length(v_logo) > 1000 then raise exception 'invalid_logo'; end if;

  v_extra := case when jsonb_typeof(coalesce(_payload->'extra', '{}'::jsonb)) = 'object'
                  then coalesce(_payload->'extra', '{}'::jsonb) else '{}'::jsonb end;

  -- Admin-configured application questions: required fields must be filled.
  for r in select * from public.seller_application_fields where is_active and is_required loop
    if nullif(btrim(coalesce(v_extra->>r.field_key, '')), '') is null then
      raise exception 'missing_required: %', r.label_fr;
    end if;
    if r.field_type = 'select' and array_length(r.options, 1) > 0
       and not ((v_extra->>r.field_key) = any (r.options)) then
      raise exception 'invalid_option: %', r.label_fr;
    end if;
  end loop;

  select * into v_profile from public.seller_profiles where user_id = v_uid for update;
  if found then
    v_from := v_profile.status;
    if v_profile.status = 'approved' then raise exception 'already_seller'; end if;
    if v_profile.status = 'pending' then raise exception 'application_pending'; end if;
    if v_profile.status = 'suspended' then raise exception 'seller_suspended'; end if;

    v_seller_id := v_profile.id;
    update public.seller_profiles set
      shop_name = v_name,
      shop_slug = v_slug,
      phone = v_phone,
      email = v_email,
      city = v_city,
      address = v_address,
      description_fr = v_desc_fr,
      description_ar = v_desc_ar,
      logo_url = v_logo,
      extra = v_extra,
      status = 'pending',
      admin_note = null,
      approved_at = null,
      approved_by = null,
      suspended_at = null
    where id = v_seller_id;
  else
    v_from := null;
    insert into public.seller_profiles(
      user_id, shop_name, shop_slug, phone, email, city, address,
      description_fr, description_ar, logo_url, extra, status
    ) values (
      v_uid, v_name, v_slug, v_phone, v_email, v_city, v_address,
      v_desc_fr, v_desc_ar, v_logo, v_extra, 'pending'
    ) returning id into v_seller_id;
  end if;

  insert into public.seller_applications(
    seller_id, user_id, shop_name, shop_slug, phone, email, city, address,
    description_fr, description_ar, logo_url, extra, status
  ) values (
    v_seller_id, v_uid, v_name, v_slug, v_phone, v_email, v_city, v_address,
    v_desc_fr, v_desc_ar, v_logo, v_extra, 'pending'
  );

  insert into public.seller_status_history(seller_id, from_status, to_status, note, changed_by)
  values (v_seller_id, v_from, 'pending', 'Candidature envoyée', v_uid);

  return jsonb_build_object('seller_id', v_seller_id, 'shop_slug', v_slug, 'status', 'pending');
end $$;
revoke execute on function public.submit_seller_application(jsonb) from public, anon;
grant execute on function public.submit_seller_application(jsonb) to authenticated;

-- Seller updates their public shop details (never status or rating).
create or replace function public.update_seller_profile(_payload jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_seller public.seller_profiles;
  v_name text;
  v_slug text;
  v_phone text;
  v_email text;
  v_city text;
  v_address text;
  v_desc_fr text;
  v_desc_ar text;
  v_logo text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_seller from public.seller_profiles where user_id = v_uid for update;
  if not found then raise exception 'not_a_seller'; end if;
  if v_seller.status = 'suspended' then raise exception 'seller_suspended'; end if;
  if _payload is null or jsonb_typeof(_payload) <> 'object' then raise exception 'invalid_payload'; end if;

  v_name := btrim(coalesce(_payload->>'shop_name', v_seller.shop_name));
  if length(v_name) < 2 or length(v_name) > 80 then raise exception 'invalid_shop_name'; end if;

  v_slug := btrim(coalesce(_payload->>'shop_slug', v_seller.shop_slug));
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 80 then raise exception 'invalid_shop_slug'; end if;
  if exists (select 1 from public.seller_profiles sp where sp.shop_slug = v_slug and sp.id <> v_seller.id) then
    raise exception 'shop_slug_taken';
  end if;

  v_phone := public.normalize_phone(coalesce(_payload->>'phone', v_seller.phone));
  if v_phone is null then raise exception 'invalid_phone'; end if;

  v_email := nullif(btrim(coalesce(_payload->>'email', v_seller.email, '')), '');
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'invalid_email';
  end if;

  v_city := btrim(coalesce(_payload->>'city', v_seller.city));
  if length(v_city) < 2 or length(v_city) > 80 then raise exception 'invalid_city'; end if;

  v_address := nullif(btrim(coalesce(_payload->>'address', v_seller.address, '')), '');
  if v_address is not null and length(v_address) > 500 then raise exception 'invalid_address'; end if;

  v_desc_fr := nullif(btrim(coalesce(_payload->>'description_fr', v_seller.description_fr, '')), '');
  if v_desc_fr is not null and length(v_desc_fr) > 2000 then raise exception 'invalid_description'; end if;
  v_desc_ar := nullif(btrim(coalesce(_payload->>'description_ar', v_seller.description_ar, '')), '');
  if v_desc_ar is not null and length(v_desc_ar) > 2000 then raise exception 'invalid_description'; end if;

  v_logo := nullif(btrim(coalesce(_payload->>'logo_url', v_seller.logo_url, '')), '');
  if v_logo is not null and length(v_logo) > 1000 then raise exception 'invalid_logo'; end if;

  update public.seller_profiles set
    shop_name = v_name,
    shop_slug = v_slug,
    phone = v_phone,
    email = v_email,
    city = v_city,
    address = v_address,
    description_fr = v_desc_fr,
    description_ar = v_desc_ar,
    logo_url = v_logo,
    extra = case when jsonb_typeof(coalesce(_payload->'extra', v_seller.extra)) = 'object'
                 then coalesce(_payload->'extra', v_seller.extra) else v_seller.extra end
  where id = v_seller.id;
end $$;
revoke execute on function public.update_seller_profile(jsonb) from public, anon;
grant execute on function public.update_seller_profile(jsonb) to authenticated;

-- Admin approves, rejects or suspends a seller.
create or replace function public.admin_review_seller(
  _seller_id uuid,
  _status public.seller_status,
  _note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v public.seller_profiles;
  v_note text := nullif(left(btrim(coalesce(_note, '')), 2000), '');
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _status not in ('approved', 'rejected', 'suspended') then raise exception 'invalid_status'; end if;

  select * into v from public.seller_profiles where id = _seller_id for update;
  if not found then raise exception 'seller_not_found'; end if;
  if v.status = _status then raise exception 'same_status'; end if;
  if v.status = 'pending' and _status = 'suspended' then raise exception 'invalid_transition'; end if;
  if v.status = 'suspended' and _status = 'rejected' then raise exception 'invalid_transition'; end if;

  update public.seller_profiles set
    status = _status,
    admin_note = coalesce(v_note, admin_note),
    approved_at = case when _status = 'approved' then now() else approved_at end,
    approved_by = case when _status = 'approved' then auth.uid() else approved_by end,
    suspended_at = case when _status = 'suspended' then now() else suspended_at end
  where id = _seller_id;

  if _status = 'suspended' then
    update public.products
    set status = 'paused'
    where seller_id = _seller_id and status = 'published';
  end if;

  update public.seller_applications
  set status = _status, reviewed_by = auth.uid(), reviewed_at = now(), admin_note = coalesce(v_note, admin_note)
  where seller_id = _seller_id and status = 'pending';

  insert into public.seller_status_history(seller_id, from_status, to_status, note, changed_by)
  values (_seller_id, v.status, _status, v_note, auth.uid());

  insert into public.notifications(user_id, title, body, link)
  values (v.user_id, 'Boutique ' || v.shop_name, 'Statut : ' || _status::text, '/seller/dashboard');
end $$;
revoke execute on function public.admin_review_seller(uuid, public.seller_status, text) from public, anon;
grant execute on function public.admin_review_seller(uuid, public.seller_status, text) to authenticated;

-- ---------- LISTING LIFECYCLE ----------
create or replace function public.submit_listing(_product_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid := public.current_seller_id();
  v public.products;
begin
  if v_seller_id is null then raise exception 'not_a_seller'; end if;
  select * into v from public.products where id = _product_id for update;
  if not found or v.seller_id is distinct from v_seller_id then raise exception 'product_not_found'; end if;
  if v.status not in ('draft', 'rejected', 'paused') then raise exception 'invalid_status'; end if;

  update public.products set
    status = 'pending',
    submitted_at = now(),
    moderation_feedback = null
  where id = _product_id;

  insert into public.listing_moderation_history(product_id, action, note, actor_id)
  values (_product_id, 'submitted', 'Soumis à validation', auth.uid());
end $$;
revoke execute on function public.submit_listing(uuid) from public, anon;
grant execute on function public.submit_listing(uuid) to authenticated;

create or replace function public.moderate_listing(
  _product_id uuid,
  _action public.moderation_action,
  _note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v public.products;
  v_seller_user uuid;
  v_note text := nullif(left(btrim(coalesce(_note, '')), 2000), '');
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v from public.products where id = _product_id for update;
  if not found then raise exception 'product_not_found'; end if;
  if v.seller_id is null then raise exception 'not_a_listing'; end if;

  case _action
    when 'approved' then
      update public.products set status = 'published', approved_at = now(), approved_by = auth.uid(),
        moderation_feedback = null where id = _product_id;
    when 'reactivated' then
      update public.products set status = 'published', approved_at = now(), approved_by = auth.uid(),
        moderation_feedback = null where id = _product_id;
    when 'rejected' then
      if v_note is null then raise exception 'note_required'; end if;
      update public.products set status = 'rejected', moderation_feedback = v_note where id = _product_id;
    when 'paused' then
      update public.products set status = 'paused' where id = _product_id;
    when 'archived' then
      update public.products set status = 'archived' where id = _product_id;
    else
      raise exception 'invalid_action';
  end case;

  insert into public.listing_moderation_history(product_id, action, note, actor_id)
  values (_product_id, _action, v_note, auth.uid());

  select sp.user_id into v_seller_user from public.seller_profiles sp where sp.id = v.seller_id;
  if v_seller_user is not null then
    insert into public.notifications(user_id, title, body, link)
    values (v_seller_user, 'Annonce ' || v.name_fr, 'Modération : ' || _action::text, '/seller/listings');
  end if;
end $$;
revoke execute on function public.moderate_listing(uuid, public.moderation_action, text) from public, anon;
grant execute on function public.moderate_listing(uuid, public.moderation_action, text) to authenticated;

create or replace function public.seller_set_listing_status(_product_id uuid, _status public.product_status)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid := public.current_seller_id();
  v public.products;
  v_action public.moderation_action;
begin
  if v_seller_id is null then raise exception 'not_a_seller'; end if;
  if _status not in ('draft', 'paused', 'archived') then raise exception 'invalid_status'; end if;
  select * into v from public.products where id = _product_id for update;
  if not found or v.seller_id is distinct from v_seller_id then raise exception 'product_not_found'; end if;
  if v.status = _status then raise exception 'same_status'; end if;

  update public.products set status = _status where id = _product_id;

  v_action := case _status
    when 'paused' then 'paused'::public.moderation_action
    when 'archived' then 'archived'::public.moderation_action
    else 'updated'::public.moderation_action
  end;
  insert into public.listing_moderation_history(product_id, action, note, actor_id)
  values (_product_id, v_action, 'Action vendeur', auth.uid());
end $$;
revoke execute on function public.seller_set_listing_status(uuid, public.product_status) from public, anon;
grant execute on function public.seller_set_listing_status(uuid, public.product_status) to authenticated;

-- ---------- SELLER INVENTORY ----------
create or replace function public.seller_adjust_inventory(
  _variant_id uuid,
  _action text,
  _quantity int,
  _reason text
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid := public.current_seller_id();
  v_product uuid;
begin
  if v_seller_id is null then raise exception 'not_a_seller'; end if;
  if coalesce(length(trim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 then raise exception 'invalid_quantity'; end if;

  select pv.product_id into v_product
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  where pv.id = _variant_id and p.seller_id = v_seller_id;
  if v_product is null then raise exception 'variant_not_found'; end if;

  case _action
    when 'restock'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'restock', _reason, null, null, auth.uid());
    when 'remove'           then perform public._move_stock(_variant_id, 'available', null, _quantity, 'removal', _reason, null, null, auth.uid());
    when 'damage'           then perform public._move_stock(_variant_id, 'available', 'damaged', _quantity, 'damage', _reason, null, null, auth.uid());
    when 'repair_damaged'   then perform public._move_stock(_variant_id, 'damaged', 'available', _quantity, 'damage_repaired', _reason, null, null, auth.uid());
    when 'writeoff_damaged' then perform public._move_stock(_variant_id, 'damaged', null, _quantity, 'damage_writeoff', _reason, null, null, auth.uid());
    else raise exception 'invalid_action';
  end case;
end $$;
revoke execute on function public.seller_adjust_inventory(uuid, text, int, text) from public, anon;
grant execute on function public.seller_adjust_inventory(uuid, text, int, text) to authenticated;

-- ---------- CATALOG WRITER (admin + seller aware) ----------
create or replace function public.save_product(
  _product jsonb,
  _attributes jsonb,
  _variants jsonb,
  _images jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_seller_id uuid;
  v_id uuid;
  v_owner_id uuid;
  v_prev_status public.product_status;
  v_prev_condition public.listing_condition;
  v_category_id uuid;
  v_name_fr text;
  v_name_ar text;
  v_slug text;
  v_sku text;
  v_description_fr text;
  v_description_ar text;
  v_brand text;
  v_model text;
  v_warranty text;
  v_status public.product_status;
  v_status_txt text;
  v_is_featured boolean;
  v_has_variants boolean;
  v_purchase numeric(12,3);
  v_condition public.listing_condition;
  v_condition_txt text;
  v_attrs jsonb;
  v_vars jsonb;
  v_imgs jsonb;
  v_n int;
  v_i int;
  v_j int;
  v_e jsonb;
  v_o jsonb;
  v_opt_list jsonb;
  v_attr_id uuid;
  v_opt_id uuid;
  v_vid uuid;
  v_is_new boolean;
  v_sku_v text;
  v_price numeric(12,3);
  v_promo numeric(12,3);
  v_cost numeric(12,3);
  v_barcode text;
  v_is_active boolean;
  v_stock int;
  v_txt text;
  v_min_price numeric(12,3);
  v_min_eff numeric(12,3);
  v_eff numeric(12,3);
  v_active_count int := 0;
  v_skus_seen text[] := '{}';
  v_combo_keys text[] := '{}';
  v_combo text;
  v_missing text;
  v_kept_ids uuid[] := '{}';
  v_settings public.store_settings;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  v_is_admin := public.is_admin();
  if not v_is_admin then
    v_seller_id := public.current_seller_id();
    if v_seller_id is null then raise exception 'forbidden'; end if;
  end if;

  if _product is null or jsonb_typeof(_product) <> 'object' then
    raise exception 'invalid_payload: product';
  end if;

  select * into v_settings from public.store_settings where id;

  v_attrs := case when _attributes is null or jsonb_typeof(_attributes) <> 'array' then '[]'::jsonb else _attributes end;
  v_vars  := case when _variants   is null or jsonb_typeof(_variants)   <> 'array' then '[]'::jsonb else _variants   end;
  v_imgs  := case when _images     is null or jsonb_typeof(_images)     <> 'array' then '[]'::jsonb else _images     end;

  -- ---------- product scalars ----------
  v_name_fr := btrim(coalesce(_product->>'name_fr', ''));
  if v_name_fr = '' or length(v_name_fr) > 200 then
    raise exception 'invalid_payload: name_fr';
  end if;

  v_name_ar := nullif(btrim(coalesce(_product->>'name_ar', '')), '');
  if v_name_ar is not null and length(v_name_ar) > 200 then
    raise exception 'invalid_payload: name_ar';
  end if;

  v_slug := btrim(coalesce(_product->>'slug', ''));
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'invalid_payload: slug';
  end if;

  v_sku := btrim(coalesce(_product->>'sku', ''));
  if v_sku = '' or length(v_sku) > 64 then
    raise exception 'invalid_payload: sku';
  end if;

  v_description_fr := nullif(btrim(coalesce(_product->>'description_fr', '')), '');
  if v_description_fr is not null and length(v_description_fr) > 10000 then
    raise exception 'invalid_payload: description_fr';
  end if;

  v_description_ar := nullif(btrim(coalesce(_product->>'description_ar', '')), '');
  if v_description_ar is not null and length(v_description_ar) > 10000 then
    raise exception 'invalid_payload: description_ar';
  end if;

  v_brand := nullif(btrim(coalesce(_product->>'brand', '')), '');
  if v_brand is not null and length(v_brand) > 80 then
    raise exception 'invalid_payload: brand';
  end if;

  v_model := nullif(btrim(coalesce(_product->>'model', '')), '');
  if v_model is not null and length(v_model) > 80 then
    raise exception 'invalid_payload: model';
  end if;

  v_warranty := nullif(btrim(coalesce(_product->>'warranty', '')), '');
  if v_warranty is not null and length(v_warranty) > 200 then
    raise exception 'invalid_payload: warranty';
  end if;

  -- ---------- category + target product ----------
  if nullif(btrim(coalesce(_product->>'category_id', '')), '') is null then
    raise exception 'category_required';
  end if;
  v_category_id := (_product->>'category_id')::uuid;
  if not exists (select 1 from public.categories c where c.id = v_category_id and c.is_active) then
    raise exception 'invalid_payload: category';
  end if;

  v_txt := nullif(btrim(coalesce(_product->>'id', '')), '');
  if v_txt is not null then
    v_id := v_txt::uuid;
    select p.status, p.seller_id, p.condition
      into v_prev_status, v_owner_id, v_prev_condition
    from public.products p where p.id = v_id for update;
    if not found then raise exception 'invalid_payload: product not found'; end if;
    if not v_is_admin and v_owner_id is distinct from v_seller_id then raise exception 'forbidden'; end if;
  end if;

  -- ---------- status rules ----------
  v_status_txt := coalesce(
    nullif(btrim(coalesce(_product->>'status', '')), ''),
    case when v_id is null then 'draft' else v_prev_status::text end
  );

  if v_is_admin then
    if v_status_txt not in ('draft', 'published', 'archived', 'pending', 'rejected', 'paused') then
      raise exception 'invalid_payload: status';
    end if;
    v_status := v_status_txt::public.product_status;
  else
    if v_status_txt not in ('draft', 'published', 'pending', 'paused') then
      raise exception 'invalid_payload: status';
    end if;
    if v_id is null then
      if v_status_txt = 'published' then raise exception 'cannot_publish'; end if;
      v_status := case when v_status_txt = 'pending' then 'pending'::public.product_status else 'draft'::public.product_status end;
    elsif v_status_txt = 'published' then
      if v_prev_status <> 'published' then raise exception 'cannot_publish'; end if;
      v_status := case when coalesce(v_settings.reapprove_seller_edits, true)
                       then 'pending'::public.product_status else 'published'::public.product_status end;
    else
      v_status := v_status_txt::public.product_status;
    end if;
  end if;

  -- ---------- condition (second-hand) ----------
  if _product ? 'condition' then
    v_condition_txt := nullif(btrim(coalesce(_product->>'condition', '')), '');
    if v_condition_txt is not null then
      if v_condition_txt not in ('new', 'like_new', 'good', 'acceptable', 'other') then
        raise exception 'invalid_payload: condition';
      end if;
      if not exists (select 1 from public.categories c where c.id = v_category_id and c.allows_condition) then
        raise exception 'condition_not_allowed';
      end if;
      if not (v_condition_txt = any (coalesce(v_settings.condition_options, array[]::text[]))) then
        raise exception 'invalid_payload: condition';
      end if;
      v_condition := v_condition_txt::public.listing_condition;
    else
      v_condition := null;
    end if;
  else
    v_condition := v_prev_condition;
  end if;

  v_is_featured := coalesce((_product->>'is_featured')::boolean, false);
  v_has_variants := coalesce((_product->>'has_variants')::boolean, false);

  v_txt := nullif(btrim(coalesce(_product->>'purchase_price', '')), '');
  if v_txt is null then
    v_purchase := 0;
  elsif v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'invalid_payload: purchase_price';
  else
    v_purchase := v_txt::numeric(12,3);
  end if;

  -- case-insensitive uniqueness, excluding the row being edited
  if exists (
    select 1 from public.products p
    where lower(p.sku) = lower(v_sku) and p.id is distinct from v_id
  ) then
    raise exception 'duplicate_sku: %', v_sku;
  end if;
  if exists (
    select 1 from public.products p
    where lower(p.slug) = lower(v_slug) and p.id is distinct from v_id
  ) then
    raise exception 'duplicate_slug: %', v_slug;
  end if;

  -- ---------- images ----------
  if jsonb_array_length(v_imgs) > 20 then
    raise exception 'too_many_images';
  end if;
  for v_i in 0 .. jsonb_array_length(v_imgs) - 1 loop
    v_e := v_imgs -> v_i;
    if jsonb_typeof(v_e) <> 'object' then
      raise exception 'invalid_payload: image';
    end if;
    if nullif(btrim(coalesce(v_e->>'url', '')), '') is null then
      raise exception 'invalid_payload: image url';
    end if;
    if nullif(btrim(coalesce(v_e->>'storage_path', '')), '') is not null then
      if length(v_e->>'storage_path') > 1000 then
        raise exception 'invalid_payload: image storage_path';
      end if;
      if not v_is_admin and (v_e->>'storage_path') not like ('sellers/' || v_seller_id::text || '/%') then
        raise exception 'invalid_image_path';
      end if;
    end if;
    if length(coalesce(v_e->>'alt', '')) > 200 then
      raise exception 'invalid_payload: image alt';
    end if;
  end loop;

  -- ---------- attribute values (spec sheet) ----------
  if jsonb_array_length(v_attrs) > 500 then
    raise exception 'invalid_payload: attributes';
  end if;
  for v_i in 0 .. jsonb_array_length(v_attrs) - 1 loop
    v_e := v_attrs -> v_i;
    if jsonb_typeof(v_e) <> 'object' then
      raise exception 'invalid_payload: attribute';
    end if;
    if nullif(btrim(coalesce(v_e->>'attribute_id', '')), '') is null then
      raise exception 'invalid_attribute';
    end if;
    v_attr_id := (v_e->>'attribute_id')::uuid;
    if not exists (
      select 1 from public.get_category_attributes(v_category_id) ca where ca.id = v_attr_id
    ) then
      raise exception 'invalid_attribute';
    end if;
    if nullif(btrim(coalesce(v_e->>'option_id', '')), '') is not null then
      v_opt_id := (v_e->>'option_id')::uuid;
      if not exists (
        select 1 from public.category_attribute_options o
        where o.id = v_opt_id and o.attribute_id = v_attr_id
      ) then
        raise exception 'invalid_option';
      end if;
    end if;
    v_txt := nullif(btrim(coalesce(v_e->>'value_number', '')), '');
    if v_txt is not null and v_txt !~ '^-?[0-9]+(\.[0-9]+)?$' then
      raise exception 'invalid_payload: value_number';
    end if;
    v_txt := nullif(btrim(coalesce(v_e->>'value_boolean', '')), '');
    if v_txt is not null and lower(v_txt) not in ('true', 'false') then
      raise exception 'invalid_payload: value_boolean';
    end if;
    v_txt := nullif(btrim(coalesce(v_e->>'value_date', '')), '');
    if v_txt is not null and v_txt !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'invalid_payload: value_date';
    end if;
  end loop;

  -- required, non-variant attributes of the category (inherited included)
  select string_agg(ca.name_fr, ', ')
    into v_missing
  from public.get_category_attributes(v_category_id) ca
  where ca.is_required
    and not ca.is_variant
    and not exists (
      select 1
      from jsonb_array_elements(v_attrs) e
      where (e->>'attribute_id')::uuid = ca.id
        and (
          nullif(btrim(coalesce(e->>'option_id', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_text', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_number', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_boolean', '')), '') is not null
          or nullif(btrim(coalesce(e->>'value_date', '')), '') is not null
        )
    );
  if v_missing is not null then
    raise exception 'missing_required: %', v_missing;
  end if;

  -- ---------- variants, first pass: validate + derive the product price ----------
  v_n := jsonb_array_length(v_vars);
  if v_n = 0 then
    raise exception 'variants_required';
  end if;
  if v_n > 200 then
    raise exception 'too_many_variants';
  end if;
  if not v_has_variants and v_n <> 1 then
    raise exception 'invalid_payload: exactly one variant is required when has_variants is false';
  end if;

  for v_i in 0 .. v_n - 1 loop
    v_e := v_vars -> v_i;
    if jsonb_typeof(v_e) <> 'object' then
      raise exception 'invalid_payload: variant';
    end if;

    if nullif(btrim(coalesce(v_e->>'id', '')), '') is not null then
      v_vid := (v_e->>'id')::uuid;
      if v_id is null or not exists (
        select 1 from public.product_variants pv where pv.id = v_vid and pv.product_id = v_id
      ) then
        raise exception 'invalid_payload: variant does not belong to this product';
      end if;
    end if;

    v_sku_v := btrim(coalesce(v_e->>'sku', ''));
    if v_sku_v = '' or length(v_sku_v) > 64 then
      raise exception 'invalid_payload: variant sku';
    end if;
    if lower(v_sku_v) = any (v_skus_seen) then
      raise exception 'duplicate_sku: %', v_sku_v;
    end if;
    if exists (
      select 1 from public.product_variants pv
      where lower(pv.sku) = lower(v_sku_v)
        and (v_id is null or pv.product_id is distinct from v_id)
    ) then
      raise exception 'duplicate_sku: %', v_sku_v;
    end if;
    v_skus_seen := array_append(v_skus_seen, lower(v_sku_v));

    v_txt := nullif(btrim(coalesce(v_e->>'price', '')), '');
    if v_txt is null or v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
      raise exception 'invalid_payload: variant price';
    end if;
    v_price := v_txt::numeric(12,3);

    v_txt := nullif(btrim(coalesce(v_e->>'promo_price', '')), '');
    v_promo := null;
    if v_txt is not null then
      if v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
        raise exception 'invalid_payload: variant promo_price';
      end if;
      v_promo := v_txt::numeric(12,3);
      if v_promo >= v_price then
        raise exception 'invalid_payload: promo_price must be lower than price';
      end if;
    end if;

    v_txt := nullif(btrim(coalesce(v_e->>'cost', '')), '');
    v_cost := 0;
    if v_txt is not null then
      if v_txt !~ '^[0-9]+(\.[0-9]+)?$' then
        raise exception 'invalid_payload: variant cost';
      end if;
      v_cost := v_txt::numeric(12,3);
    end if;

    v_barcode := nullif(btrim(coalesce(v_e->>'barcode', '')), '');
    if v_barcode is not null and length(v_barcode) > 64 then
      raise exception 'invalid_payload: variant barcode';
    end if;

    v_is_active := coalesce((v_e->>'is_active')::boolean, true);

    v_stock := 0;
    if nullif(btrim(coalesce(v_e->>'id', '')), '') is null then
      v_txt := nullif(btrim(coalesce(v_e->>'initial_stock', '')), '');
      if v_txt is not null then
        if v_txt !~ '^[0-9]+$' then
          raise exception 'invalid_quantity';
        end if;
        v_stock := v_txt::int;
        if v_stock > 100000 then
          raise exception 'invalid_quantity';
        end if;
      end if;
    end if;

    v_opt_list := coalesce(v_e->'options', '[]'::jsonb);
    if jsonb_typeof(v_opt_list) <> 'array' then
      raise exception 'invalid_payload: variant options';
    end if;
    if jsonb_array_length(v_opt_list) > 0 then
      if jsonb_array_length(v_opt_list) > 20 then
        raise exception 'invalid_payload: variant options';
      end if;
      for v_j in 0 .. jsonb_array_length(v_opt_list) - 1 loop
        v_o := v_opt_list -> v_j;
        if jsonb_typeof(v_o) <> 'object' then
          raise exception 'invalid_payload: variant option';
        end if;
        if nullif(btrim(coalesce(v_o->>'attribute_id', '')), '') is null
           or nullif(btrim(coalesce(v_o->>'option_id', '')), '') is null then
          raise exception 'invalid_payload: variant option';
        end if;
        v_attr_id := (v_o->>'attribute_id')::uuid;
        v_opt_id := (v_o->>'option_id')::uuid;
        if not exists (
          select 1 from public.get_category_attributes(v_category_id) ca where ca.id = v_attr_id
        ) then
          raise exception 'invalid_attribute';
        end if;
        if not exists (
          select 1 from public.category_attribute_options o
          where o.id = v_opt_id and o.attribute_id = v_attr_id
        ) then
          raise exception 'invalid_option';
        end if;
      end loop;

      select string_agg((o->>'attribute_id') || ':' || (o->>'option_id'), '|' order by (o->>'attribute_id'))
        into v_combo
      from jsonb_array_elements(v_opt_list) o;
      if v_combo = any (v_combo_keys) then
        raise exception 'duplicate_combination';
      end if;
      v_combo_keys := array_append(v_combo_keys, v_combo);
    elsif v_has_variants then
      raise exception 'variant_options_required';
    end if;

    if v_is_active then
      v_active_count := v_active_count + 1;
      if v_min_price is null or v_price < v_min_price then
        v_min_price := v_price;
      end if;
      v_eff := coalesce(v_promo, v_price);
      if v_min_eff is null or v_eff < v_min_eff then
        v_min_eff := v_eff;
      end if;
    end if;
  end loop;

  if v_active_count = 0 then
    raise exception 'active_variant_required';
  end if;

  -- ---------- product row ----------
  if v_id is null then
    insert into public.products (
      category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, model, price, promo_price, warranty, status, has_variants, is_featured,
      seller_id, condition
    ) values (
      v_category_id, v_name_fr, v_name_ar, v_slug, v_sku, v_description_fr, v_description_ar,
      v_brand, v_model, v_min_price,
      case when v_min_eff is not null and v_min_eff < v_min_price then v_min_eff else null end,
      v_warranty, v_status, v_has_variants,
      case when v_is_admin then v_is_featured else false end,
      v_seller_id, v_condition
    )
    returning id into v_id;
  else
    update public.products set
      category_id = v_category_id,
      name_fr = v_name_fr,
      name_ar = v_name_ar,
      slug = v_slug,
      sku = v_sku,
      description_fr = v_description_fr,
      description_ar = v_description_ar,
      brand = v_brand,
      model = v_model,
      price = v_min_price,
      promo_price = case when v_min_eff is not null and v_min_eff < v_min_price then v_min_eff else null end,
      warranty = v_warranty,
      status = v_status,
      has_variants = v_has_variants,
      is_featured = case when v_is_admin then v_is_featured else is_featured end,
      seller_id = case when v_is_admin then seller_id else v_seller_id end,
      condition = v_condition,
      submitted_at = case when v_status = 'pending' and v_prev_status is distinct from 'pending' then now() else submitted_at end,
      moderation_feedback = case when v_status = 'pending' then null else moderation_feedback end
    where id = v_id;
  end if;

  if v_is_admin and v_owner_id is not null and v_status = 'published' and v_prev_status is distinct from 'published' then
    update public.products set approved_at = now(), approved_by = v_uid, moderation_feedback = null where id = v_id;
  end if;

  if not v_is_admin then
    insert into public.listing_moderation_history(product_id, action, note, actor_id)
    values (
      v_id,
      case v_status
        when 'pending' then 'submitted'::public.moderation_action
        when 'paused' then 'paused'::public.moderation_action
        when 'archived' then 'archived'::public.moderation_action
        else 'updated'::public.moderation_action
      end,
      'Mise à jour vendeur',
      v_uid
    );
  end if;

  -- published_at is left to public.set_published_at() (trigger on 0001).

  -- admin-only purchase cost (trigger handle_new_variant copies it to new variant costs)
  if v_is_admin then
    insert into public.product_private (product_id, purchase_price, updated_at)
    values (v_id, v_purchase, now())
    on conflict (product_id) do update
      set purchase_price = excluded.purchase_price, updated_at = now();
  end if;

  -- ---------- replace attributes and images wholesale ----------
  delete from public.product_attribute_values where product_id = v_id;
  if jsonb_array_length(v_attrs) > 0 then
    insert into public.product_attribute_values (
      product_id, attribute_id, option_id, value_text, value_number, value_boolean, value_date
    )
    select distinct on (
      (e->>'attribute_id')::uuid,
      coalesce(nullif(btrim(coalesce(e->>'option_id', '')), '')::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
    )
      v_id,
      (e->>'attribute_id')::uuid,
      nullif(btrim(coalesce(e->>'option_id', '')), '')::uuid,
      nullif(btrim(coalesce(e->>'value_text', '')), ''),
      nullif(btrim(coalesce(e->>'value_number', '')), '')::numeric,
      case lower(btrim(coalesce(e->>'value_boolean', '')))
        when 'true' then true
        when 'false' then false
        else null
      end,
      nullif(btrim(coalesce(e->>'value_date', '')), '')::date
    from jsonb_array_elements(v_attrs) e
    where nullif(btrim(coalesce(e->>'option_id', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_text', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_number', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_boolean', '')), '') is not null
       or nullif(btrim(coalesce(e->>'value_date', '')), '') is not null;
  end if;

  delete from public.product_images where product_id = v_id;
  if jsonb_array_length(v_imgs) > 0 then
    insert into public.product_images (product_id, storage_path, url, alt, position)
    select
      v_id,
      nullif(btrim(coalesce(e->>'storage_path', '')), ''),
      btrim(coalesce(e->>'url', '')),
      nullif(btrim(coalesce(e->>'alt', '')), ''),
      (t.ord - 1)::int
    from jsonb_array_elements(v_imgs) with ordinality as t(e, ord);
  end if;

  -- ---------- variants, second pass: upsert rows, options, costs, initial stock ----------
  v_kept_ids := '{}';
  for v_i in 0 .. v_n - 1 loop
    v_e := v_vars -> v_i;
    v_is_new := nullif(btrim(coalesce(v_e->>'id', '')), '') is null;

    v_price := (v_e->>'price')::numeric(12,3);
    v_promo := nullif(btrim(coalesce(v_e->>'promo_price', '')), '')::numeric(12,3);
    v_cost := coalesce(nullif(btrim(coalesce(v_e->>'cost', '')), '')::numeric(12,3), 0);
    v_barcode := nullif(btrim(coalesce(v_e->>'barcode', '')), '');
    v_is_active := coalesce((v_e->>'is_active')::boolean, true);
    v_stock := case
      when v_is_new then coalesce(nullif(btrim(coalesce(v_e->>'initial_stock', '')), '')::int, 0)
      else 0
    end;
    v_opt_list := coalesce(v_e->'options', '[]'::jsonb);

    if v_is_new then
      insert into public.product_variants (
        product_id, sku, price, promo_price, barcode, is_active, is_default, position
      ) values (
        v_id, btrim(v_e->>'sku'), v_price, v_promo, v_barcode, v_is_active,
        (not v_has_variants or v_i = 0), v_i
      )
      returning id into v_vid;
    else
      v_vid := (v_e->>'id')::uuid;
      update public.product_variants set
        sku = btrim(v_e->>'sku'),
        price = v_price,
        promo_price = v_promo,
        barcode = v_barcode,
        is_active = v_is_active,
        is_default = (not v_has_variants or v_i = 0),
        position = v_i
      where id = v_vid and product_id = v_id;
    end if;

    delete from public.variant_attribute_values where variant_id = v_vid;
    if jsonb_array_length(v_opt_list) > 0 then
      insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
      select distinct on ((o->>'attribute_id')::uuid)
        v_vid, (o->>'attribute_id')::uuid, (o->>'option_id')::uuid
      from jsonb_array_elements(v_opt_list) o;
    end if;

    if v_is_admin then
      insert into public.variant_costs (variant_id, cost)
      values (v_vid, v_cost)
      on conflict (variant_id) do update
        set cost = excluded.cost, updated_at = now();
    else
      -- keep any cost already set by the platform; new rows default to 0 (trigger).
      insert into public.variant_costs (variant_id, cost)
      values (v_vid, 0)
      on conflict (variant_id) do nothing;
    end if;

    if v_is_new and v_stock > 0 then
      perform public._move_stock(v_vid, null, 'available', v_stock, 'initial', 'Stock initial', null, null, v_uid);
    end if;

    v_kept_ids := array_append(v_kept_ids, v_vid);
  end loop;

  -- Removed variants: order lines keep a FK on the variant, so keep ordered ones (inactive)
  -- and hard-delete the rest.
  delete from public.product_variants pv
  where pv.product_id = v_id
    and not (pv.id = any (v_kept_ids))
    and not exists (select 1 from public.order_items oi where oi.variant_id = pv.id);

  update public.product_variants pv
  set is_active = false, is_default = false
  where pv.product_id = v_id
    and not (pv.id = any (v_kept_ids));

  -- Surface combination conflicts raised by the deferred unique constraint now.
  set constraints public.uq_variant_combination immediate;

  return v_id;
exception
  when invalid_text_representation then
    raise exception 'invalid_payload: invalid value';
  when invalid_datetime_format then
    raise exception 'invalid_payload: invalid date';
  when numeric_value_out_of_range then
    raise exception 'invalid_payload: value out of range';
  when string_data_right_truncation then
    raise exception 'invalid_payload: value too long';
end $$;

revoke all on function public.save_product(jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_product(jsonb, jsonb, jsonb, jsonb) to authenticated;

-- ---------- DELETE LISTING (admin + owner seller) ----------
create or replace function public.delete_product(_product_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid;
  v_owner uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if _product_id is null then raise exception 'invalid_payload: product id'; end if;

  select p.seller_id into v_owner from public.products p where p.id = _product_id;
  if not found then raise exception 'product_not_found'; end if;

  if not public.is_admin() then
    v_seller_id := public.current_seller_id();
    if v_seller_id is null or v_owner is distinct from v_seller_id then raise exception 'forbidden'; end if;
  end if;

  -- order history forces us to keep the catalog row
  if exists (
    select 1
    from public.order_items oi
    where oi.product_id = _product_id
      or oi.variant_id in (select pv.id from public.product_variants pv where pv.product_id = _product_id)
  ) then
    update public.products
    set status = 'archived'
    where id = _product_id and status <> 'archived';
    return 'archived';
  end if;

  delete from public.inventory_movements im
  where im.variant_id in (select pv.id from public.product_variants pv where pv.product_id = _product_id);

  delete from public.products p where p.id = _product_id;
  return 'deleted';
end $$;

revoke all on function public.delete_product(uuid) from public, anon;
grant execute on function public.delete_product(uuid) to authenticated;

-- ===== 0010_marketplace_orders.sql =====
-- =========================================================
-- weshop marketplace — orders, fulfillment, returns, finance
-- One customer-facing order, one group per seller (plus one
-- platform group for admin-owned items), commission snapshots,
-- seller settlements and admin customer aggregates.
-- =========================================================

-- ---------- GROUP-LEVEL STOCK + PLATFORM GROUPS ----------
-- A platform group (seller_id is null) carries admin-owned lines so
-- every order line follows the same reservation/consumption path.
alter table public.seller_order_groups
  alter column seller_id drop not null,
  add column if not exists stock_state public.stock_state not null default 'reserved';

alter table public.seller_order_groups
  drop constraint if exists seller_order_groups_order_id_seller_id_key;

create unique index if not exists uq_seller_group_order_seller
  on public.seller_order_groups(order_id, coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid));

create sequence if not exists public.settlement_ref_seq start 1001;

-- ---------- status helpers ----------
create or replace function public._order_status_rank(_status public.order_status)
returns int language sql immutable set search_path = public as $$
  select case _status
    when 'pending' then 0
    when 'confirmed' then 1
    when 'preparing' then 2
    when 'shipped' then 3
    when 'out_for_delivery' then 4
    when 'delivered' then 5
    else 9
  end
$$;
revoke execute on function public._order_status_rank(public.order_status) from public, anon, authenticated;

create or replace function public._order_status_from_rank(_rank int)
returns public.order_status language sql immutable set search_path = public as $$
  select case _rank
    when 0 then 'pending'::public.order_status
    when 1 then 'confirmed'::public.order_status
    when 2 then 'preparing'::public.order_status
    when 3 then 'shipped'::public.order_status
    when 4 then 'out_for_delivery'::public.order_status
    else 'delivered'::public.order_status
  end
$$;
revoke execute on function public._order_status_from_rank(int) from public, anon, authenticated;

-- ---------- CREATE ORDER (COD, mixed vendors) ----------
create or replace function public.create_order(
  _customer_name text, _phone text, _city text, _address text,
  _instructions text, _email text, _items jsonb,
  _promo_code text default null, _save_address boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
  v_settings public.store_settings;
  v_promo public.promotions;
  v_lines int := 0;
  v_group_id uuid;
  v_rate numeric(5,2);
  v_fixed numeric(12,3);
  v_group_commission numeric(12,3);
  v_group_subtotal numeric(12,3);
  v_group_discount numeric(12,3);
  v_has_seller boolean := false;
begin
  if coalesce(length(trim(_customer_name)), 0) < 2 or length(_customer_name) > 120 then raise exception 'invalid_name'; end if;
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if coalesce(length(trim(_city)), 0) < 2 or length(_city) > 80 then raise exception 'invalid_city'; end if;
  if coalesce(length(trim(_address)), 0) < 5 or length(_address) > 500 then raise exception 'invalid_address'; end if;
  if length(coalesce(_instructions, '')) > 500 then raise exception 'invalid_instructions'; end if;
  if _email is not null and length(trim(_email)) > 0 and _email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 or jsonb_array_length(_items) > 50 then
    raise exception 'invalid_items';
  end if;

  select * into v_settings from public.store_settings where id;

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  insert into public.orders(reference, user_id, customer_name, phone, email, city, address, instructions, status, stock_state)
  values (v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''), trim(_city), trim(_address),
          nullif(trim(coalesce(_instructions, '')), ''), 'pending', 'reserved')
  returning id into v_order_id;

  -- aggregate duplicate lines; lock in variant id order to avoid deadlocks
  for r in
    select (e->>'variant_id')::uuid as variant_id, sum((e->>'quantity')::int) as qty
    from jsonb_array_elements(_items) e
    group by 1 order by 1
  loop
    if r.variant_id is null or r.qty is null or r.qty < 1 or r.qty > 100 then raise exception 'invalid_quantity'; end if;

    select v.id, v.sku, v.price, v.promo_price, v.is_active, p.id as product_id, p.name_fr, p.status,
           p.seller_id,
           coalesce(c.cost, 0) as cost,
           (select string_agg(coalesce(o.label_fr, o.value), ' / ' order by a.display_order, a.name_fr)
              from public.variant_attribute_values vav
              join public.category_attribute_options o on o.id = vav.option_id
              join public.category_attributes a on a.id = vav.attribute_id
             where vav.variant_id = v.id) as label,
           (select pi.url from public.product_images pi where pi.product_id = p.id order by pi.position limit 1) as image
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
      left join public.variant_costs c on c.variant_id = v.id
     where v.id = r.variant_id;

    if not found or not v_var.is_active or v_var.status <> 'published' then
      raise exception 'variant_unavailable';
    end if;

    -- a suspended seller's items must not be sellable even if a listing is stale
    if v_var.seller_id is not null and not exists (
      select 1 from public.seller_profiles sp where sp.id = v_var.seller_id and sp.status = 'approved'
    ) then
      raise exception 'variant_unavailable';
    end if;

    perform 1 from public.inventory where variant_id = r.variant_id and available >= r.qty for update;
    if not found then raise exception 'insufficient_stock:%', v_var.sku; end if;

    perform public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);
    insert into public.order_items(order_id, product_id, variant_id, product_name, variant_label, sku, image_url, unit_price, unit_cost, quantity, line_total, seller_id)
    values (v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image, v_unit, v_var.cost, r.qty, v_unit * r.qty, v_var.seller_id);

    if v_var.seller_id is not null then v_has_seller := true; end if;
    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  end loop;

  if v_lines = 0 then raise exception 'invalid_items'; end if;

  if _promo_code is not null and length(trim(_promo_code)) > 0 then
    select * into v_promo from public.promotions
     where code = upper(trim(_promo_code)) and is_active
       and (starts_at is null or starts_at <= now())
       and (ends_at is null or ends_at >= now())
       and (max_uses is null or used_count < max_uses)
     for update;
    if not found then raise exception 'invalid_promo'; end if;
    if v_subtotal < v_promo.min_order_amount then raise exception 'promo_min_not_met'; end if;
    v_discount := case when v_promo.type = 'percent' then round(v_subtotal * v_promo.value / 100, 3)
                       else least(v_promo.value, v_subtotal) end;
    update public.promotions set used_count = used_count + 1 where id = v_promo.id;
  end if;

  v_fee := case when v_settings.free_delivery_threshold is not null and (v_subtotal - v_discount) >= v_settings.free_delivery_threshold
                then 0 else coalesce(v_settings.delivery_fee, 0) end;

  -- allocate the order-level discount to each line (last line takes the rounding remainder)
  if v_discount > 0 then
    with base as (
      select oi.id,
             round(v_discount * oi.line_total / nullif(v_subtotal, 0), 3) as d,
             row_number() over (order by oi.id) as rn,
             count(*) over () as cnt
      from public.order_items oi
      where oi.order_id = v_order_id
    ), calc as (
      select b.id,
             case when b.rn = b.cnt
                  then v_discount - coalesce(sum(b.d) over (order by b.id rows between unbounded preceding and 1 preceding), 0)
                  else b.d end as d
      from base b
    )
    update public.order_items oi
    set discount_amount = greatest(calc.d, 0)
    from calc
    where oi.id = calc.id;
  end if;

  -- ---------- seller groups ----------
  for r in
    select oi.seller_id,
           sum(oi.line_total) as subtotal,
           sum(oi.discount_amount) as discount
    from public.order_items oi
    where oi.order_id = v_order_id and oi.seller_id is not null
    group by oi.seller_id
    order by oi.seller_id
  loop
    select coalesce((select scs.commission_pct from public.seller_commission_settings scs where scs.seller_id = r.seller_id),
                    (select scs.commission_pct from public.seller_commission_settings scs where scs.seller_id is null),
                    v_settings.default_commission_pct, 0)
      into v_rate;
    select coalesce((select scs.fixed_fee from public.seller_commission_settings scs where scs.seller_id = r.seller_id),
                    (select scs.fixed_fee from public.seller_commission_settings scs where scs.seller_id is null),
                    v_settings.commission_fixed_fee, 0)
      into v_fixed;

    insert into public.seller_order_groups(
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) values (
      v_order_id, r.seller_id, 'pending', r.subtotal, r.discount,
      v_rate, v_fixed, 0, 0, 'reserved'
    ) returning id into v_group_id;

    update public.order_items set
      seller_group_id = v_group_id,
      commission_rate = v_rate,
      commission_amount = round((line_total - discount_amount) * v_rate / 100, 3)
    where order_id = v_order_id and seller_id = r.seller_id;

    select coalesce(sum(commission_amount), 0) into v_group_commission
    from public.order_items where seller_group_id = v_group_id;

    update public.seller_order_groups set
      commission_total = v_group_commission,
      net_amount = r.subtotal - r.discount - v_group_commission - v_fixed
    where id = v_group_id;

    insert into public.seller_order_status_history(seller_group_id, from_status, to_status, note, changed_by)
    values (v_group_id, null, 'pending', 'Commande passée', v_uid);
  end loop;

  -- ---------- platform group (admin-owned lines) ----------
  select sum(oi.line_total), sum(oi.discount_amount)
    into v_group_subtotal, v_group_discount
  from public.order_items oi
  where oi.order_id = v_order_id and oi.seller_id is null;

  if v_group_subtotal is not null then
    insert into public.seller_order_groups(
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) values (
      v_order_id, null, 'pending', v_group_subtotal, v_group_discount,
      0, 0, 0, v_group_subtotal - v_group_discount, 'reserved'
    ) returning id into v_group_id;

    update public.order_items set seller_group_id = v_group_id
    where order_id = v_order_id and seller_id is null;

    insert into public.seller_order_status_history(seller_group_id, from_status, to_status, note, changed_by)
    values (v_group_id, null, 'pending', 'Commande passée', v_uid);
  end if;

  update public.orders set
    subtotal = v_subtotal, discount_total = v_discount, delivery_fee = v_fee,
    total = v_subtotal - v_discount + v_fee,
    promotion_id = v_promo.id, promo_code = v_promo.code,
    has_seller_items = v_has_seller
  where id = v_order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (v_order_id, null, 'pending', 'Commande passée', v_uid);

  if v_uid is not null and _save_address then
    if not exists (select 1 from public.addresses where user_id = v_uid and address_line = trim(_address) and city = trim(_city)) then
      insert into public.addresses(user_id, full_name, phone, city, address_line, instructions, is_default)
      values (v_uid, trim(_customer_name), v_phone, trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
              not exists (select 1 from public.addresses where user_id = v_uid));
    end if;
  end if;

  return jsonb_build_object('order_id', v_order_id, 'reference', v_ref, 'total', v_subtotal - v_discount + v_fee,
                            'has_seller_items', v_has_seller);
end $$;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text, boolean) to anon, authenticated;

-- ---------- internal: fulfill one group ----------
create or replace function public._apply_group_status(
  _group_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_group public.seller_order_groups;
  v_order public.orders;
  r record;
  v_rev numeric(12,3);
  v_cogs numeric(12,3);
  v_disc numeric(12,3);
begin
  select * into v_group from public.seller_order_groups where id = _group_id for update;
  if not found then raise exception 'seller_group_not_found'; end if;
  if v_group.status = _status then raise exception 'same_status'; end if;
  if v_group.status in ('cancelled', 'returned') then raise exception 'invalid_transition'; end if;
  if v_group.status = 'delivered' and _status <> 'returned' then raise exception 'invalid_transition'; end if;
  if _status = 'returned' and v_group.status <> 'delivered' then raise exception 'invalid_transition'; end if;

  select * into v_order from public.orders where id = v_group.order_id;

  -- stock leaves the seller / platform warehouse exactly once
  if _status in ('shipped', 'out_for_delivery', 'delivered') and v_group.stock_state = 'reserved' then
    for r in select variant_id, sum(quantity)::int q from public.order_items
             where seller_group_id = _group_id group by variant_id order by variant_id loop
      perform public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, v_order.id, null, _actor);
    end loop;
    update public.seller_order_groups set stock_state = 'consumed' where id = _group_id;
    v_group.stock_state := 'consumed';
  end if;

  if _status = 'cancelled' then
    if v_group.stock_state = 'reserved' then
      for r in select variant_id, sum(quantity)::int q from public.order_items
               where seller_group_id = _group_id group by variant_id order by variant_id loop
        perform public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, v_order.id, null, _actor);
      end loop;
    elsif v_group.stock_state = 'consumed' then
      for r in select variant_id, sum(quantity)::int q from public.order_items
               where seller_group_id = _group_id group by variant_id order by variant_id loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, v_order.id, null, _actor);
      end loop;
    end if;
    update public.seller_order_groups set stock_state = 'released' where id = _group_id;
    v_group.stock_state := 'released';
  end if;

  update public.seller_order_groups set
    status = _status,
    delivered_at = case when _status = 'delivered' then now() else delivered_at end
  where id = _group_id;

  insert into public.seller_order_status_history(seller_group_id, from_status, to_status, note, changed_by)
  values (_group_id, v_group.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  if _status = 'delivered' then
    if v_group.seller_id is null then
      select coalesce(sum(line_total - discount_amount), 0),
             coalesce(sum(unit_cost * quantity), 0),
             coalesce(sum(discount_amount), 0)
        into v_rev, v_cogs, v_disc
      from public.order_items where seller_group_id = _group_id;

      insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by)
      values ('revenue', v_rev, v_order.id, 'revenue:' || v_order.id, _actor),
             ('cogs', v_cogs, v_order.id, 'cogs:' || v_order.id, _actor),
             ('discount', v_disc, v_order.id, 'discount:' || v_order.id, _actor)
      on conflict (dedupe_key) do nothing;
    else
      insert into public.finance_entries(entry_type, amount, order_id, seller_id, seller_group_id, dedupe_key, created_by, note)
      values ('commission', v_group.commission_total + v_group.commission_fixed, v_order.id, v_group.seller_id, _group_id,
              'commission:' || _group_id, _actor, 'Commission ' || v_group.commission_rate::text || '%')
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
end $$;
revoke execute on function public._apply_group_status(uuid, public.order_status, text, uuid) from public, anon, authenticated;

-- ---------- internal: derive the customer-facing order status ----------
create or replace function public._refresh_order_status_from_groups(_order_id uuid, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_total int;
  v_cancelled int;
  v_delivered int;
  v_returned int;
  v_min int;
  v_target public.order_status;
begin
  select * into v_order from public.orders where id = _order_id for update;
  if not found then return; end if;

  select count(*),
         count(*) filter (where status = 'cancelled'),
         count(*) filter (where status = 'delivered'),
         count(*) filter (where status = 'returned')
    into v_total, v_cancelled, v_delivered, v_returned
  from public.seller_order_groups where order_id = _order_id;

  if v_total = 0 then return; end if;

  if v_cancelled = v_total then
    v_target := 'cancelled';
  elsif v_returned = v_total then
    v_target := 'returned';
  elsif v_delivered + v_returned + v_cancelled = v_total and v_delivered > 0 then
    v_target := 'delivered';
  else
    select min(public._order_status_rank(status))
      into v_min
    from public.seller_order_groups
    where order_id = _order_id and status not in ('cancelled', 'returned');
    if v_min is null then
      v_target := case when v_returned > 0 then 'returned'::public.order_status else 'cancelled'::public.order_status end;
    else
      v_target := public._order_status_from_rank(v_min);
    end if;
  end if;

  if v_order.status = v_target then return; end if;

  update public.orders set
    status = v_target,
    stock_state = case
      when v_target = 'cancelled' then 'released'::public.stock_state
      when v_target in ('shipped','out_for_delivery','delivered','returned') then 'consumed'::public.stock_state
      else stock_state
    end,
    confirmed_at = case when v_target = 'confirmed' then coalesce(confirmed_at, now()) else confirmed_at end,
    shipped_at   = case when v_target = 'shipped' then coalesce(shipped_at, now()) else shipped_at end,
    delivered_at = case when v_target = 'delivered' then coalesce(delivered_at, now()) else delivered_at end,
    cancelled_at = case when v_target = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end
  where id = _order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (_order_id, v_order.status, v_target, 'Mise à jour du statut', _actor);

  if v_target = 'delivered' then
    insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by)
    values ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    on conflict (dedupe_key) do nothing;
  end if;

  if v_order.user_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || v_target::text, '/my-orders');
  end if;
end $$;
revoke execute on function public._refresh_order_status_from_groups(uuid, uuid) from public, anon, authenticated;

-- ---------- admin: apply a status to the whole order ----------
create or replace function public._apply_order_status(_order_id uuid, _status public.order_status, _note text, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_allowed boolean;
  v_group public.seller_order_groups;
  r record;
  v_cogs numeric(12,3);
  v_has_groups boolean;
begin
  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_order.status = _status then raise exception 'same_status'; end if;

  v_allowed := case v_order.status
    when 'pending' then _status in ('confirmed','cancelled')
    when 'confirmed' then _status in ('preparing','cancelled')
    when 'preparing' then _status in ('shipped','cancelled')
    when 'shipped' then _status in ('out_for_delivery','delivered','cancelled')
    when 'out_for_delivery' then _status in ('delivered','cancelled')
    when 'delivered' then _status in ('returned')
    else false end;
  if not v_allowed then raise exception 'invalid_transition'; end if;

  select exists (select 1 from public.seller_order_groups where order_id = _order_id) into v_has_groups;

  if v_has_groups then
    if _status = 'returned' then
      for v_group in select * from public.seller_order_groups where order_id = _order_id loop
        if v_group.status = 'delivered' then
          perform public._apply_group_status(v_group.id, 'returned', _note, _actor);
        elsif v_group.status not in ('returned', 'cancelled') then
          raise exception 'invalid_transition';
        end if;
      end loop;
    elsif _status = 'cancelled' then
      for v_group in select * from public.seller_order_groups
                     where order_id = _order_id and status not in ('cancelled','returned') loop
        if v_group.status = 'delivered' then raise exception 'invalid_transition'; end if;
        perform public._apply_group_status(v_group.id, 'cancelled', _note, _actor);
      end loop;
    else
      for v_group in select * from public.seller_order_groups where order_id = _order_id loop
        if v_group.status in ('cancelled','returned') then continue; end if;
        -- groups already ahead of the requested order status keep their progress
        if public._order_status_rank(v_group.status) >= public._order_status_rank(_status) then continue; end if;
        perform public._apply_group_status(v_group.id, _status, _note, _actor);
      end loop;
    end if;

    perform public._refresh_order_status_from_groups(_order_id, _actor);
    return;
  end if;

  -- ---------- legacy orders created before seller groups ----------
  if _status in ('shipped','delivered') and v_order.stock_state = 'reserved' then
    for r in select variant_id, sum(quantity)::int q from public.order_items where order_id = _order_id group by variant_id order by variant_id loop
      perform public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, _order_id, null, _actor);
    end loop;
    update public.orders set stock_state = 'consumed' where id = _order_id;
    v_order.stock_state := 'consumed';
  end if;

  if _status = 'cancelled' then
    if v_order.stock_state = 'reserved' then
      for r in select variant_id, sum(quantity)::int q from public.order_items where order_id = _order_id group by variant_id order by variant_id loop
        perform public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, _order_id, null, _actor);
      end loop;
    elsif v_order.stock_state = 'consumed' then
      for r in select variant_id, sum(quantity)::int q from public.order_items where order_id = _order_id group by variant_id order by variant_id loop
        perform public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, _order_id, null, _actor);
      end loop;
    end if;
    update public.orders set stock_state = 'released' where id = _order_id;
  end if;

  if _status = 'delivered' then
    select coalesce(sum(unit_cost * quantity), 0) into v_cogs from public.order_items where order_id = _order_id;
    insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by)
    values ('revenue', v_order.subtotal, _order_id, 'revenue:' || _order_id, _actor),
           ('cogs', v_cogs, _order_id, 'cogs:' || _order_id, _actor),
           ('discount', v_order.discount_total, _order_id, 'discount:' || _order_id, _actor),
           ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    on conflict (dedupe_key) do nothing;
  end if;

  update public.orders set
    status = _status,
    confirmed_at = case when _status = 'confirmed' then now() else confirmed_at end,
    shipped_at   = case when _status = 'shipped' then now() else shipped_at end,
    delivered_at = case when _status = 'delivered' then now() else delivered_at end,
    cancelled_at = case when _status = 'cancelled' then now() else cancelled_at end
  where id = _order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (_order_id, v_order.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  if v_order.user_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || _status::text, '/my-orders');
  end if;
end $$;
revoke execute on function public._apply_order_status(uuid, public.order_status, text, uuid) from public, anon, authenticated;

-- ---------- seller fulfillment ----------
create or replace function public.update_seller_order_status(
  _seller_group_id uuid,
  _status public.order_status,
  _note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid := public.current_seller_id();
  v_group public.seller_order_groups;
  v_allowed boolean;
begin
  if v_seller_id is null then raise exception 'not_a_seller'; end if;
  select * into v_group from public.seller_order_groups where id = _seller_group_id for update;
  if not found or v_group.seller_id is distinct from v_seller_id then raise exception 'seller_group_not_found'; end if;
  if v_group.status = _status then raise exception 'same_status'; end if;

  v_allowed := case v_group.status
    when 'pending' then _status in ('confirmed','cancelled')
    when 'confirmed' then _status in ('preparing','cancelled')
    when 'preparing' then _status in ('shipped','cancelled')
    when 'shipped' then _status in ('out_for_delivery','delivered','cancelled')
    when 'out_for_delivery' then _status in ('delivered','cancelled')
    else false end;
  if not v_allowed then raise exception 'invalid_transition'; end if;

  perform public._apply_group_status(_seller_group_id, _status, _note, auth.uid());
  perform public._refresh_order_status_from_groups(v_group.order_id, auth.uid());
end $$;
revoke execute on function public.update_seller_order_status(uuid, public.order_status, text) from public, anon;
grant execute on function public.update_seller_order_status(uuid, public.order_status, text) to authenticated;

-- ---------- seller-specific returns ----------
create or replace function public.seller_update_return_status(
  _return_id uuid,
  _status public.return_status,
  _note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_seller_id uuid := public.current_seller_id();
  v_ret public.returns;
  v_ok boolean;
  v_bad int;
begin
  if v_seller_id is null then raise exception 'not_a_seller'; end if;
  select * into v_ret from public.returns where id = _return_id for update;
  if not found then raise exception 'return_not_found'; end if;

  -- a seller may only act when every returned line belongs to them
  select count(*) into v_bad
  from public.return_items ri
  join public.order_items oi on oi.id = ri.order_item_id
  where ri.return_id = _return_id and oi.seller_id is distinct from v_seller_id;
  if v_bad > 0 or not exists (select 1 from public.return_items ri where ri.return_id = _return_id) then
    raise exception 'forbidden';
  end if;

  v_ok := case v_ret.status
    when 'requested' then _status in ('approved','rejected')
    when 'approved' then _status in ('received','rejected')
    else false end;
  if not v_ok then raise exception 'invalid_transition'; end if;

  update public.returns
  set status = _status,
      admin_note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), admin_note)
  where id = _return_id;

  insert into public.return_status_history(return_id, from_status, to_status, note, changed_by)
  values (_return_id, v_ret.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  insert into public.notifications(user_id, title, body, link)
  values (v_ret.user_id, 'Retour ' || v_ret.reference, 'Statut : ' || _status::text, '/my-returns');
end $$;
revoke execute on function public.seller_update_return_status(uuid, public.return_status, text) from public, anon;
grant execute on function public.seller_update_return_status(uuid, public.return_status, text) to authenticated;

-- ---------- internal: is every line of a group fully returned? ----------
create or replace function public._seller_group_fully_returned(_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.order_items oi
    where oi.seller_group_id = _group_id
      and oi.quantity > coalesce((
        select sum(ri.quantity)
        from public.return_items ri
        join public.returns rt on rt.id = ri.return_id
        where ri.order_item_id = oi.id and rt.status = 'processed' and ri.processed_at is not null
      ), 0)
  )
$$;
revoke execute on function public._seller_group_fully_returned(uuid) from public, anon, authenticated;

-- ---------- admin: process a return ----------
create or replace function public.process_return(_return_id uuid, _items jsonb, _note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ret public.returns;
  v_order public.orders;
  r record;
  v_ri public.return_items;
  v_oi public.order_items;
  v_cond public.return_condition;
  v_refund numeric(12,3) := 0;
  v_loss numeric(12,3) := 0;
  v_ordered int;
  v_returned int;
  v_line_refund numeric(12,3);
  v_comm_rev numeric(12,3);
  v_group_ids uuid[] := '{}';
  v_gid uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into v_ret from public.returns where id = _return_id for update;
  if not found then raise exception 'return_not_found'; end if;
  if v_ret.status not in ('approved','received') then raise exception 'return_not_ready'; end if;
  select * into v_order from public.orders where id = v_ret.order_id for update;

  for r in select (e->>'return_item_id')::uuid as rid, (e->>'condition') as cond from jsonb_array_elements(_items) e loop
    select * into v_ri from public.return_items where id = r.rid and return_id = _return_id for update;
    if not found then raise exception 'invalid_item'; end if;
    if v_ri.processed_at is not null then raise exception 'already_processed'; end if;
    v_cond := r.cond::public.return_condition;
    select * into v_oi from public.order_items where id = v_ri.order_item_id;

    if v_cond = 'resalable' then
      perform public._move_stock(v_ri.variant_id, null, 'available', v_ri.quantity, 'return_restock', 'Retour ' || v_ret.reference, v_ret.order_id, _return_id, auth.uid());
      update public.return_items set condition = v_cond, processed_at = now(), loss_amount = 0 where id = v_ri.id;
    else
      perform public._move_stock(v_ri.variant_id, null, 'damaged', v_ri.quantity, 'return_damaged', 'Retour ' || v_ret.reference || ' (' || v_cond::text || ')', v_ret.order_id, _return_id, auth.uid());
      update public.return_items set condition = v_cond, processed_at = now(), loss_amount = v_oi.unit_cost * v_ri.quantity where id = v_ri.id;
      -- platform-owned loss is booked here; seller-owned loss stays on the seller's net
      if v_oi.seller_id is null then
        insert into public.finance_entries(entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
        values ('return_loss', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_loss:' || v_ri.id, auth.uid())
        on conflict (dedupe_key) do nothing;
        v_loss := v_loss + v_oi.unit_cost * v_ri.quantity;
      end if;
    end if;

    v_line_refund := round((v_oi.line_total - v_oi.discount_amount) * v_ri.quantity / v_oi.quantity, 3);

    if v_oi.seller_id is null then
      insert into public.finance_entries(entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
      values ('return_revenue_reversal', v_oi.unit_price * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_rev:' || v_ri.id, auth.uid()),
             ('return_cogs_reversal', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_cogs:' || v_ri.id, auth.uid())
      on conflict (dedupe_key) do nothing;
    else
      -- reverse the platform commission on the returned seller quantity
      v_comm_rev := round(v_oi.commission_amount * v_ri.quantity / v_oi.quantity, 3);
      if v_comm_rev > 0 then
        insert into public.finance_entries(entry_type, amount, order_id, return_id, seller_id, seller_group_id, dedupe_key, created_by)
        values ('commission_reversal', v_comm_rev, v_ret.order_id, _return_id, v_oi.seller_id, v_oi.seller_group_id, 'commission_rev:' || v_ri.id, auth.uid())
        on conflict (dedupe_key) do nothing;

        update public.seller_order_groups set
          commission_reversed = commission_reversed + v_comm_rev,
          net_amount = subtotal - discount_total - refund_total - (commission_total - (commission_reversed + v_comm_rev)) - commission_fixed
        where id = v_oi.seller_group_id;
      end if;
    end if;

    if v_oi.seller_group_id is not null then
      update public.seller_order_groups set
        refund_total = refund_total + v_line_refund,
        net_amount = subtotal - discount_total - (refund_total + v_line_refund)
                    - (commission_total - commission_reversed)
                    - case when seller_id is null then 0 else commission_fixed end
      where id = v_oi.seller_group_id;
      if v_oi.seller_group_id <> all (v_group_ids) then
        v_group_ids := array_append(v_group_ids, v_oi.seller_group_id);
      end if;
    end if;

    v_refund := v_refund + v_line_refund;
  end loop;

  if exists (select 1 from public.return_items where return_id = _return_id and processed_at is null) then
    raise exception 'all_items_required';
  end if;

  update public.returns set
    status = 'processed', refund_amount = v_refund, processed_at = now(), processed_by = auth.uid(),
    admin_note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), admin_note)
  where id = _return_id;

  insert into public.return_status_history(return_id, from_status, to_status, note, changed_by)
  values (_return_id, v_ret.status, 'processed', nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  if v_order.payment_status = 'paid' and v_refund > 0 then
    insert into public.finance_entries(entry_type, amount, order_id, return_id, dedupe_key, created_by)
    values ('refund', v_refund, v_order.id, _return_id, 'refund:' || _return_id, auth.uid())
    on conflict (dedupe_key) do nothing;
  end if;

  -- mark groups whose every line is returned
  foreach v_gid in array v_group_ids loop
    if public._seller_group_fully_returned(v_gid) then
      if exists (select 1 from public.seller_order_groups where id = v_gid and status = 'delivered') then
        perform public._apply_group_status(v_gid, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
      end if;
    end if;
  end loop;

  select coalesce(sum(quantity), 0) into v_ordered from public.order_items where order_id = v_order.id;
  select coalesce(sum(ri.quantity), 0) into v_returned
  from public.return_items ri join public.returns rt on rt.id = ri.return_id
  where rt.order_id = v_order.id and rt.status = 'processed';

  if v_returned >= v_ordered and v_order.status = 'delivered' then
    perform public._apply_order_status(v_order.id, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
    if v_order.payment_status = 'paid' then
      update public.orders set payment_status = 'refunded' where id = v_order.id;
    end if;
  else
    perform public._refresh_order_status_from_groups(v_order.id, auth.uid());
  end if;

  insert into public.notifications(user_id, title, body, link)
  values (v_ret.user_id, 'Retour ' || v_ret.reference, 'Votre retour a été traité', '/my-returns');

  return jsonb_build_object('refund', v_refund, 'loss', v_loss);
end $$;
revoke execute on function public.process_return(uuid, jsonb, text) from public, anon;
grant execute on function public.process_return(uuid, jsonb, text) to authenticated;

-- ---------- settlements ----------
create or replace function public.admin_create_settlement(
  _seller_id uuid,
  _period_start date default null,
  _period_end date default null,
  _note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_seller public.seller_profiles;
  v_window int;
  v_ref text;
  v_id uuid;
  v_count int;
  v_gross numeric(12,3);
  v_discounts numeric(12,3);
  v_refunds numeric(12,3);
  v_commission numeric(12,3);
  v_fees numeric(12,3);
  v_net numeric(12,3);
  v_start date;
  v_end date;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v_seller from public.seller_profiles where id = _seller_id;
  if not found then raise exception 'seller_not_found'; end if;
  if v_seller.status <> 'approved' then raise exception 'seller_not_approved'; end if;
  if _period_start is not null and _period_end is not null and _period_start > _period_end then
    raise exception 'invalid_period';
  end if;

  select return_window_days into v_window from public.store_settings where id;

  select count(*),
         coalesce(sum(g.subtotal), 0),
         coalesce(sum(g.discount_total), 0),
         coalesce(sum(g.refund_total), 0),
         coalesce(sum(g.commission_total - g.commission_reversed), 0),
         coalesce(sum(g.commission_fixed), 0),
         coalesce(sum(g.net_amount), 0),
         min(g.delivered_at::date),
         max(g.delivered_at::date)
    into v_count, v_gross, v_discounts, v_refunds, v_commission, v_fees, v_net, v_start, v_end
  from public.seller_order_groups g
  join public.orders o on o.id = g.order_id
  where g.seller_id = _seller_id
    and g.status = 'delivered'
    and o.payment_status = 'paid'
    and g.delivered_at <= now() - make_interval(days => coalesce(v_window, 0))
    and (_period_start is null or g.delivered_at::date >= _period_start)
    and (_period_end is null or g.delivered_at::date <= _period_end)
    and not exists (select 1 from public.seller_settlement_items si where si.seller_group_id = g.id)
    and not exists (
      select 1
      from public.returns rt
      join public.return_items ri on ri.return_id = rt.id
      join public.order_items oi on oi.id = ri.order_item_id
      where oi.seller_group_id = g.id
        and rt.status in ('requested','approved','received')
    );

  if v_count = 0 then raise exception 'no_eligible_groups'; end if;

  v_ref := 'ST' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.settlement_ref_seq')::text, 5, '0');

  insert into public.seller_settlements(
    reference, seller_id, period_start, period_end,
    gross_sales, discounts, refunds, commission, fees, net_amount,
    status, note, created_at
  ) values (
    v_ref, _seller_id, coalesce(_period_start, v_start), coalesce(_period_end, v_end),
    v_gross, v_discounts, v_refunds, v_commission, v_fees, v_net,
    'pending', nullif(left(trim(coalesce(_note, '')), 2000), ''), now()
  ) returning id into v_id;

  insert into public.seller_settlement_items(settlement_id, seller_group_id, gross_amount, commission_amount, net_amount)
  select v_id, g.id, g.subtotal - g.discount_total - g.refund_total,
         g.commission_total - g.commission_reversed + g.commission_fixed,
         g.net_amount
  from public.seller_order_groups g
  join public.orders o on o.id = g.order_id
  where g.seller_id = _seller_id
    and g.status = 'delivered'
    and o.payment_status = 'paid'
    and g.delivered_at <= now() - make_interval(days => coalesce(v_window, 0))
    and (_period_start is null or g.delivered_at::date >= _period_start)
    and (_period_end is null or g.delivered_at::date <= _period_end)
    and not exists (select 1 from public.seller_settlement_items si where si.seller_group_id = g.id)
    and not exists (
      select 1
      from public.returns rt
      join public.return_items ri on ri.return_id = rt.id
      join public.order_items oi on oi.id = ri.order_item_id
      where oi.seller_group_id = g.id
        and rt.status in ('requested','approved','received')
    );

  return jsonb_build_object(
    'settlement_id', v_id, 'reference', v_ref, 'group_count', v_count,
    'net_amount', v_net, 'commission', v_commission, 'fees', v_fees
  );
end $$;
revoke execute on function public.admin_create_settlement(uuid, date, date, text) from public, anon;
grant execute on function public.admin_create_settlement(uuid, date, date, text) to authenticated;

create or replace function public.admin_record_settlement_payment(
  _settlement_id uuid,
  _amount numeric,
  _note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.seller_settlements;
  v_payment_id uuid;
  v_paid numeric(12,3);
  v_remaining numeric(12,3);
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _amount is null or _amount <= 0 then raise exception 'invalid_amount'; end if;
  select * into v from public.seller_settlements where id = _settlement_id for update;
  if not found then raise exception 'settlement_not_found'; end if;
  if v.status = 'cancelled' then raise exception 'settlement_cancelled'; end if;

  v_remaining := v.net_amount - v.paid_amount;
  if v_remaining <= 0 then raise exception 'already_paid'; end if;
  if _amount > v_remaining then raise exception 'amount_exceeds_balance'; end if;
  if _note is not null and length(_note) > 500 then raise exception 'invalid_note'; end if;

  insert into public.seller_settlement_payments(settlement_id, amount, recorded_by, note)
  values (_settlement_id, _amount, auth.uid(), nullif(left(trim(_note), 500), ''))
  returning id into v_payment_id;

  v_paid := v.paid_amount + _amount;

  update public.seller_settlements set
    paid_amount = v_paid,
    status = case when v_paid >= v.net_amount then 'paid'::public.settlement_status else 'partial'::public.settlement_status end,
    settled_at = case when v_paid >= v.net_amount then now() else settled_at end,
    settled_by = case when v_paid >= v.net_amount then auth.uid() else settled_by end
  where id = _settlement_id;

  insert into public.finance_entries(entry_type, amount, seller_id, dedupe_key, created_by, note)
  values ('seller_settlement', _amount, v.seller_id, 'settlement_pay:' || v_payment_id, auth.uid(),
          'Règlement ' || v.reference)
  on conflict (dedupe_key) do nothing;

  return jsonb_build_object('settlement_id', _settlement_id, 'paid_amount', v_paid, 'net_amount', v.net_amount,
                            'status', case when v_paid >= v.net_amount then 'paid' else 'partial' end);
end $$;
revoke execute on function public.admin_record_settlement_payment(uuid, numeric, text) from public, anon;
grant execute on function public.admin_record_settlement_payment(uuid, numeric, text) to authenticated;

create or replace function public.admin_cancel_settlement(_settlement_id uuid, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.seller_settlements;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v from public.seller_settlements where id = _settlement_id for update;
  if not found then raise exception 'settlement_not_found'; end if;
  if v.status <> 'pending' or v.paid_amount > 0 then raise exception 'cannot_cancel'; end if;

  delete from public.seller_settlement_items where settlement_id = _settlement_id;
  update public.seller_settlements set
    status = 'cancelled',
    note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), note)
  where id = _settlement_id;
end $$;
revoke execute on function public.admin_cancel_settlement(uuid, text) from public, anon;
grant execute on function public.admin_cancel_settlement(uuid, text) to authenticated;

-- ---------- admin customer directory ----------
create or replace function public.admin_customer_directory(
  _q text default null,
  _limit int default 25,
  _offset int default 0
) returns table (
  customer_key text, user_id uuid, full_name text, phone text, email text, city text,
  order_count bigint, delivered_count bigint, cancelled_count bigint,
  total_spent numeric, last_order_at timestamptz, first_order_at timestamptz, total bigint
) language plpgsql stable security definer set search_path = public as $$
declare v_q text := nullif(lower(btrim(coalesce(_q, ''))), '');
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
  with grouped as (
    select
      case when o.user_id is not null then 'u:' || o.user_id::text else 'g:' || o.phone end as customer_key,
      max(o.user_id::text)::uuid as user_id,
      max(o.customer_name) as full_name,
      max(o.phone) as phone,
      max(o.email) as email,
      max(o.city) as city,
      count(*) as order_count,
      count(*) filter (where o.status = 'delivered') as delivered_count,
      count(*) filter (where o.status = 'cancelled') as cancelled_count,
      coalesce(sum(o.total) filter (where o.status = 'delivered'), 0)::numeric(12,3) as total_spent,
      max(o.created_at) as last_order_at,
      min(o.created_at) as first_order_at
    from public.orders o
    group by 1
  ), filtered as (
    select g.* from grouped g
    where v_q is null
       or position(v_q in lower(g.full_name)) > 0
       or position(v_q in g.phone) > 0
       or position(v_q in lower(coalesce(g.email, ''))) > 0
       or position(v_q in lower(coalesce(g.city, ''))) > 0
  )
  select f.customer_key, f.user_id, f.full_name, f.phone, f.email, f.city,
         f.order_count, f.delivered_count, f.cancelled_count, f.total_spent,
         f.last_order_at, f.first_order_at, count(*) over () as total
  from filtered f
  order by f.last_order_at desc, f.customer_key
  limit least(greatest(coalesce(_limit, 25), 1), 200)
  offset greatest(coalesce(_offset, 0), 0);
end $$;
revoke execute on function public.admin_customer_directory(text, int, int) from public, anon;
grant execute on function public.admin_customer_directory(text, int, int) to authenticated;

-- ===== 0011_search_and_policies.sql =====
-- =========================================================
-- weshop marketplace — public search + row-level security
-- Sellers only ever see their own shop, listings, order lines,
-- returns and settlements. Public reads stay published-only.
-- =========================================================

-- ---------- PUBLIC: storefront search (seller-approved only) ----------
create or replace function public.search_products(
  _q text default null,
  _category_id uuid default null,
  _filters jsonb default '{}'::jsonb,
  _sort text default 'relevance',
  _limit int default 24,
  _offset int default 0,
  _min_price numeric default null,
  _max_price numeric default null
) returns table (product_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  with recursive category_tree as (
    select c.id
    from public.categories c
    where c.id = _category_id
    union all
    select c.id
    from public.categories c
    join category_tree t on c.parent_id = t.id
  ),
  base as (
    select
      p.id,
      p.category_id,
      p.name_fr,
      p.name_ar,
      p.sku,
      p.brand,
      p.is_featured,
      p.rating_avg,
      p.rating_count,
      p.created_at,
      coalesce(p.published_at, p.created_at) as listed_at,
      coalesce(vp.min_variant_price, coalesce(p.promo_price, p.price)) as effective_price,
      coalesce(sold.total, 0)::bigint as sold,
      lower(btrim(coalesce(_q, ''))) as q_key,
      case
        when coalesce(nullif(btrim(_sort), ''), 'relevance') in
             ('relevance', 'new', 'price_asc', 'price_desc', 'popular', 'rating')
          then coalesce(nullif(btrim(_sort), ''), 'relevance')
        else 'relevance'
      end as sort_key
    from public.products p
    left join lateral (
      select min(coalesce(v.promo_price, v.price)) as min_variant_price
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ) vp on true
    left join lateral (
      select sum(oi.quantity) as total
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p.id
        and o.status not in ('cancelled', 'returned')
    ) sold on true
    where p.status = 'published'
      and (p.seller_id is null or exists (
        select 1 from public.seller_profiles sp
        where sp.id = p.seller_id and sp.status = 'approved'
      ))
  ),
  matched as (
    select b.*
    from base b
    where (_category_id is null or b.category_id in (select id from category_tree))
      and (
        b.q_key = ''
        or position(b.q_key in lower(b.name_fr)) > 0
        or position(b.q_key in lower(coalesce(b.name_ar, ''))) > 0
        or position(b.q_key in lower(b.sku)) > 0
        or position(b.q_key in lower(coalesce(b.brand, ''))) > 0
      )
      and (_min_price is null or b.effective_price >= _min_price)
      and (_max_price is null or b.effective_price <= _max_price)
      and not exists (
        select 1
        from jsonb_each(
          case
            when jsonb_typeof(coalesce(_filters, '{}'::jsonb)) = 'object'
              then coalesce(_filters, '{}'::jsonb)
            else '{}'::jsonb
          end
        ) f
        where jsonb_typeof(f.value) = 'array'
          and jsonb_array_length(f.value) > 0
          and not exists (
            select 1
            from public.product_attribute_values pav
            where pav.product_id = b.id
              and pav.attribute_id::text = f.key
              and pav.option_id::text in (select jsonb_array_elements_text(f.value))
            union all
            select 1
            from public.variant_attribute_values vav
            join public.product_variants pv on pv.id = vav.variant_id
            where pv.product_id = b.id
              and pv.is_active
              and vav.attribute_id::text = f.key
              and vav.option_id::text in (select jsonb_array_elements_text(f.value))
          )
      )
  ),
  ranked as (
    select
      m.*,
      count(*) over () as total,
      case
        when m.q_key = '' then 0
        when lower(m.name_fr) = m.q_key
          or lower(coalesce(m.name_ar, '')) = m.q_key
          or lower(m.sku) = m.q_key then 0
        when starts_with(lower(m.name_fr), m.q_key)
          or starts_with(lower(coalesce(m.name_ar, '')), m.q_key) then 1
        when starts_with(lower(coalesce(m.brand, '')), m.q_key) then 2
        else 3
      end as match_rank
    from matched m
  )
  select r.id as product_id, r.total
  from ranked r
  order by
    case when r.sort_key = 'relevance' then r.match_rank end asc nulls last,
    case when r.sort_key = 'new' then r.listed_at end desc nulls last,
    case when r.sort_key = 'price_asc' then r.effective_price end asc nulls last,
    case when r.sort_key = 'price_desc' then r.effective_price end desc nulls last,
    case when r.sort_key = 'popular' then r.sold end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_avg end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_count end desc nulls last,
    r.is_featured desc,
    r.listed_at desc nulls last,
    r.created_at desc,
    r.id asc
  limit least(greatest(coalesce(_limit, 24), 0), 500)
  offset greatest(coalesce(_offset, 0), 0)
$$;

revoke all on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric) from public, anon;
grant execute on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric) to anon, authenticated;

create or replace function public.get_best_sellers(_limit int default 8)
returns table (product_id uuid, sold bigint)
language sql stable security definer set search_path = public as $$
  select oi.product_id, sum(oi.quantity)::bigint as sold
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.products p on p.id = oi.product_id
  where p.status = 'published'
    and (p.seller_id is null or exists (
      select 1 from public.seller_profiles sp
      where sp.id = p.seller_id and sp.status = 'approved'
    ))
    and o.status not in ('cancelled', 'returned')
  group by oi.product_id
  order by sum(oi.quantity) desc, max(o.created_at) desc, oi.product_id
  limit least(greatest(coalesce(_limit, 8), 0), 100)
$$;

revoke all on function public.get_best_sellers(int) from public, anon;
grant execute on function public.get_best_sellers(int) to anon, authenticated;

create or replace function public.get_variant_availability(_product_ids uuid[])
returns table (variant_id uuid, product_id uuid, available int)
language sql stable security definer set search_path = public as $$
  select v.id, v.product_id, i.available
  from public.product_variants v
  join public.products p on p.id = v.product_id
  join public.inventory i on i.variant_id = v.id
  where v.product_id = any(_product_ids)
    and p.status = 'published'
    and v.is_active
    and (p.seller_id is null or exists (
      select 1 from public.seller_profiles sp
      where sp.id = p.seller_id and sp.status = 'approved'
    ))
$$;
grant execute on function public.get_variant_availability(uuid[]) to anon, authenticated;

-- ---------- PUBLIC SHOP HELPERS ----------
create or replace function public.get_seller_shop(_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(s) from public.public_seller_shops s where s.shop_slug = lower(btrim(coalesce(_slug, ''))) limit 1
$$;
grant execute on function public.get_seller_shop(text) to anon, authenticated;

-- ---------- SELLER ORDER VIEW ----------
-- Seller-safe projection: their group totals + delivery details only.
create or replace view public.seller_orders_view
with (security_invoker = false) as
select
  g.id as seller_group_id,
  g.order_id,
  o.reference,
  o.customer_name,
  o.phone,
  o.email,
  o.city,
  o.address,
  o.instructions,
  o.status as order_status,
  g.status,
  g.subtotal,
  g.discount_total,
  g.refund_total,
  g.commission_rate,
  g.commission_fixed,
  g.commission_total,
  g.commission_reversed,
  g.net_amount,
  g.stock_state,
  g.delivered_at,
  g.created_at,
  o.payment_status,
  o.created_at as order_created_at,
  (select count(*) from public.order_items oi where oi.seller_group_id = g.id) as item_count
from public.seller_order_groups g
join public.orders o on o.id = g.order_id
where g.seller_id = public.current_seller_id();

grant select on public.seller_orders_view to authenticated;

-- ---------- SELLER PROFILES ----------
drop policy if exists "Sellers read own profile" on public.seller_profiles;
create policy "Sellers read own profile" on public.seller_profiles
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Sellers read own applications" on public.seller_applications;
create policy "Sellers read own applications" on public.seller_applications
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Sellers read own status history" on public.seller_status_history;
create policy "Sellers read own status history" on public.seller_status_history
  for select to authenticated using (
    public.is_admin() or exists (
      select 1 from public.seller_profiles sp where sp.id = seller_id and sp.user_id = auth.uid()
    )
  );

drop policy if exists "Sellers read own commission" on public.seller_commission_settings;
create policy "Sellers read own commission" on public.seller_commission_settings
  for select to authenticated using (
    public.is_admin() or seller_id in (select sp.id from public.seller_profiles sp where sp.user_id = auth.uid())
  );

drop policy if exists "Application fields readable" on public.seller_application_fields;
create policy "Application fields readable" on public.seller_application_fields
  for select to authenticated using (is_active or public.is_admin());
drop policy if exists "Admins manage application fields" on public.seller_application_fields;
create policy "Admins manage application fields" on public.seller_application_fields
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- LISTINGS ----------
drop policy if exists "Sellers read own products" on public.products;
create policy "Sellers read own products" on public.products
  for select to authenticated using (seller_id = public.current_seller_id());

drop policy if exists "Sellers read own product values" on public.product_attribute_values;
create policy "Sellers read own product values" on public.product_attribute_values
  for select to authenticated using (exists (
    select 1 from public.products p where p.id = product_id and p.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own product images" on public.product_images;
create policy "Sellers read own product images" on public.product_images
  for select to authenticated using (exists (
    select 1 from public.products p where p.id = product_id and p.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own variants" on public.product_variants;
create policy "Sellers read own variants" on public.product_variants
  for select to authenticated using (exists (
    select 1 from public.products p where p.id = product_id and p.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own variant values" on public.variant_attribute_values;
create policy "Sellers read own variant values" on public.variant_attribute_values
  for select to authenticated using (exists (
    select 1
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = variant_id and p.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own inventory" on public.inventory;
create policy "Sellers read own inventory" on public.inventory
  for select to authenticated using (exists (
    select 1
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = variant_id and p.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own movements" on public.inventory_movements;
create policy "Sellers read own movements" on public.inventory_movements
  for select to authenticated using (exists (
    select 1
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = variant_id and p.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own moderation" on public.listing_moderation_history;
create policy "Sellers read own moderation" on public.listing_moderation_history
  for select to authenticated using (
    public.is_admin() or exists (
      select 1 from public.products p where p.id = product_id and p.seller_id = public.current_seller_id()
    )
  );

-- ---------- SELLER ORDERS ----------
drop policy if exists "Sellers read own groups" on public.seller_order_groups;
create policy "Sellers read own groups" on public.seller_order_groups
  for select to authenticated using (public.is_admin() or seller_id = public.current_seller_id());

drop policy if exists "Sellers read own group history" on public.seller_order_status_history;
create policy "Sellers read own group history" on public.seller_order_status_history
  for select to authenticated using (
    public.is_admin() or exists (
      select 1 from public.seller_order_groups g where g.id = seller_group_id and g.seller_id = public.current_seller_id()
    )
  );

drop policy if exists "Sellers read own order items" on public.order_items;
create policy "Sellers read own order items" on public.order_items
  for select to authenticated using (seller_id = public.current_seller_id());

-- ---------- SELLER RETURNS ----------
drop policy if exists "Sellers read returns with own items" on public.returns;
create policy "Sellers read returns with own items" on public.returns
  for select to authenticated using (exists (
    select 1
    from public.return_items ri
    join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = returns.id and oi.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own return items" on public.return_items;
create policy "Sellers read own return items" on public.return_items
  for select to authenticated using (exists (
    select 1 from public.order_items oi where oi.id = order_item_id and oi.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own return history" on public.return_status_history;
create policy "Sellers read own return history" on public.return_status_history
  for select to authenticated using (exists (
    select 1
    from public.return_items ri
    join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = return_id and oi.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own return notes" on public.seller_return_notes;
create policy "Sellers read own return notes" on public.seller_return_notes
  for select to authenticated using (seller_id = public.current_seller_id() or public.is_admin());

drop policy if exists "Sellers add own return notes" on public.seller_return_notes;
create policy "Sellers add own return notes" on public.seller_return_notes
  for insert to authenticated with check (
    seller_id = public.current_seller_id() and author_id = auth.uid()
  );

-- ---------- SELLER REVIEWS ----------
drop policy if exists "Sellers read reviews of own products" on public.reviews;
create policy "Sellers read reviews of own products" on public.reviews
  for select to authenticated using (exists (
    select 1 from public.products p where p.id = product_id and p.seller_id = public.current_seller_id()
  ));

-- ---------- SETTLEMENTS ----------
drop policy if exists "Sellers read own settlements" on public.seller_settlements;
create policy "Sellers read own settlements" on public.seller_settlements
  for select to authenticated using (seller_id = public.current_seller_id() or public.is_admin());

drop policy if exists "Sellers read own settlement items" on public.seller_settlement_items;
create policy "Sellers read own settlement items" on public.seller_settlement_items
  for select to authenticated using (public.is_admin() or exists (
    select 1 from public.seller_settlements s where s.id = settlement_id and s.seller_id = public.current_seller_id()
  ));

drop policy if exists "Sellers read own settlement payments" on public.seller_settlement_payments;
create policy "Sellers read own settlement payments" on public.seller_settlement_payments
  for select to authenticated using (public.is_admin() or exists (
    select 1 from public.seller_settlements s where s.id = settlement_id and s.seller_id = public.current_seller_id()
  ));

-- ---------- STORAGE: SELLER UPLOADS ----------
-- Path convention: sellers/<seller_id>/<random>.<ext> inside the private catalog bucket.
drop policy if exists "Sellers upload own catalog images" on storage.objects;
create policy "Sellers upload own catalog images" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'catalog'
    and (storage.foldername(name))[1] = 'sellers'
    and (storage.foldername(name))[2] = public.current_seller_id()::text
  );

drop policy if exists "Sellers update own catalog images" on storage.objects;
create policy "Sellers update own catalog images" on storage.objects for update to authenticated
  using (
    bucket_id = 'catalog'
    and (storage.foldername(name))[1] = 'sellers'
    and (storage.foldername(name))[2] = public.current_seller_id()::text
  );

drop policy if exists "Sellers delete own catalog images" on storage.objects;
create policy "Sellers delete own catalog images" on storage.objects for delete to authenticated
  using (
    bucket_id = 'catalog'
    and (storage.foldername(name))[1] = 'sellers'
    and (storage.foldername(name))[2] = public.current_seller_id()::text
  );

-- ===== 0012_test_users_and_orders.sql =====
-- =========================================================
-- weshop — demo accounts, shops, addresses and promotions
-- Apply after 0011_search_and_policies.sql.
--
-- Every account uses the password: Password123!
-- Orders, returns, reviews and settlements are seeded by
-- 0014_marketplace_demo_data.sql through the transactional RPCs.
-- =========================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- 1. AUTH USERS + IDENTITIES ----------
do $$
declare
  u record;
begin
  -- Delete any pre-existing unconfirmed signups with colliding emails
  delete from auth.users where email in (
    'admin@weshop.tn', 'staff@weshop.tn', 'client@weshop.tn', 'sarra@weshop.tn',
    'seller@weshop.tn', 'seller2@weshop.tn', 'seller3@weshop.tn', 'candidat@weshop.tn',
    'suspendu@weshop.tn', 'ines@weshop.tn', 'mehdi@weshop.tn', 'awa@weshop.tn', 'karim.b@weshop.tn'
  ) and id not in (
    'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002',
    'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004',
    'a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000006',
    'a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000008',
    'a0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000010',
    'a0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000012',
    'a0000000-0000-0000-0000-000000000013'
  );

  for u in
    select *
    from (values
      ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin@weshop.tn',    'Emna Admin',       '+216 71 000 001', 'fr'),
      ('a0000000-0000-0000-0000-000000000002'::uuid, 'staff@weshop.tn',    'Karim Staff',      '+216 71 000 002', 'fr'),
      ('a0000000-0000-0000-0000-000000000003'::uuid, 'client@weshop.tn',   'Yassine Trabelsi', '+216 98 123 456', 'fr'),
      ('a0000000-0000-0000-0000-000000000004'::uuid, 'sarra@weshop.tn',    'Sarra Mansour',    '+216 22 789 012', 'ar'),
      ('a0000000-0000-0000-0000-000000000005'::uuid, 'seller@weshop.tn',   'Artisan Carthage', '+216 71 234 567', 'fr'),
      ('a0000000-0000-0000-0000-000000000006'::uuid, 'seller2@weshop.tn',  'Maison Nabeul',    '+216 72 345 678', 'fr'),
      ('a0000000-0000-0000-0000-000000000007'::uuid, 'seller3@weshop.tn',  'Atelier Kairouan', '+216 77 456 789', 'fr'),
      ('a0000000-0000-0000-0000-000000000008'::uuid, 'candidat@weshop.tn', 'Nour Ben Ali',     '+216 25 345 678', 'fr'),
      ('a0000000-0000-0000-0000-000000000009'::uuid, 'suspendu@weshop.tn', 'Ancien Atelier',   '+216 73 456 789', 'fr'),
      ('a0000000-0000-0000-0000-000000000010'::uuid, 'ines@weshop.tn',     'Ines Gharbi',      '+216 94 567 890', 'fr'),
      ('a0000000-0000-0000-0000-000000000011'::uuid, 'mehdi@weshop.tn',    'Mehdi Ayari',      '+216 97 678 901', 'ar'),
      ('a0000000-0000-0000-0000-000000000012'::uuid, 'awa@weshop.tn',      'Awa Diallo',       '+216 55 789 012', 'fr'),
      ('a0000000-0000-0000-0000-000000000013'::uuid, 'karim.b@weshop.tn',  'Karim Bouzid',     '+216 56 890 123', 'ar')
    ) as t(id, email, full_name, phone, locale)
  loop
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at, phone, phone_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      u.id,
      '00000000-0000-0000-0000-000000000000'::uuid,
      'authenticated', 'authenticated', u.email,
      extensions.crypt('Password123!', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', u.full_name, 'name', u.full_name),
      false, now(), now(), u.phone, now(), '', '', '', ''
    )
    on conflict (id) do update set
      email = excluded.email,
      encrypted_password = excluded.encrypted_password,
      email_confirmed_at = coalesce(auth.users.email_confirmed_at, excluded.email_confirmed_at),
      raw_user_meta_data = excluded.raw_user_meta_data,
      phone = excluded.phone,
      updated_at = now();

    insert into auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) values (
      u.id, u.id,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', u.id::text, now(), now(), now()
    )
    on conflict (provider_id, provider) do update set
      identity_data = excluded.identity_data,
      updated_at = now();
  end loop;
end $$;

-- ---------- 2. PROFILES ----------
insert into public.profiles (id, full_name, email, phone, preferred_locale)
select u.id, u.full_name, u.email, u.phone, u.locale
from (values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'Emna Admin',       'admin@weshop.tn',    '+216 71 000 001', 'fr'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'Karim Staff',      'staff@weshop.tn',    '+216 71 000 002', 'fr'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'Yassine Trabelsi', 'client@weshop.tn',   '+216 98 123 456', 'fr'),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'Sarra Mansour',    'sarra@weshop.tn',    '+216 22 789 012', 'ar'),
  ('a0000000-0000-0000-0000-000000000005'::uuid, 'Artisan Carthage', 'seller@weshop.tn',   '+216 71 234 567', 'fr'),
  ('a0000000-0000-0000-0000-000000000006'::uuid, 'Maison Nabeul',    'seller2@weshop.tn',  '+216 72 345 678', 'fr'),
  ('a0000000-0000-0000-0000-000000000007'::uuid, 'Atelier Kairouan', 'seller3@weshop.tn',  '+216 77 456 789', 'fr'),
  ('a0000000-0000-0000-0000-000000000008'::uuid, 'Nour Ben Ali',     'candidat@weshop.tn', '+216 25 345 678', 'fr'),
  ('a0000000-0000-0000-0000-000000000009'::uuid, 'Ancien Atelier',   'suspendu@weshop.tn', '+216 73 456 789', 'fr'),
  ('a0000000-0000-0000-0000-000000000010'::uuid, 'Ines Gharbi',      'ines@weshop.tn',     '+216 94 567 890', 'fr'),
  ('a0000000-0000-0000-0000-000000000011'::uuid, 'Mehdi Ayari',      'mehdi@weshop.tn',    '+216 97 678 901', 'ar'),
  ('a0000000-0000-0000-0000-000000000012'::uuid, 'Awa Diallo',       'awa@weshop.tn',      '+216 55 789 012', 'fr'),
  ('a0000000-0000-0000-0000-000000000013'::uuid, 'Karim Bouzid',     'karim.b@weshop.tn',  '+216 56 890 123', 'ar')
) as u(id, full_name, email, phone, locale)
on conflict (id) do update set
  full_name = excluded.full_name,
  email = excluded.email,
  phone = excluded.phone,
  preferred_locale = excluded.preferred_locale;

-- ---------- 3. ROLES ----------
insert into public.user_roles (user_id, role)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'staff')
on conflict (user_id, role) do nothing;

-- ---------- 4. SELLER PROFILES ----------
insert into public.seller_profiles (
  id, user_id, shop_name, shop_slug, phone, email, city, address,
  description_fr, description_ar, logo_url, status, admin_note, rating_avg, rating_count,
  approved_at, approved_by
)
values
  (
    'c1000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid,
    'Artisanat Carthage', 'artisanat-carthage', '+216 71 234 567', 'seller@weshop.tn',
    'Tunis', '12 Rue de la Médina, Sidi Bou Saïd, Tunis',
    'Céramiques, tissages et objets façonnés à la main par des artisans de Carthage et de Nabeul.',
    'خزف ومنسوجات وقطع يدوية الصنع من حرفيي قرطاج ونابل.',
    '/demo/theiere-ceramique.jpg', 'approved', null, 4.8, 0, now() - interval '90 days',
    'a0000000-0000-0000-0000-000000000001'::uuid
  ),
  (
    'c1000000-0000-0000-0000-000000000002'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid,
    'Maison Nabeul', 'maison-nabeul', '+216 72 345 678', 'seller2@weshop.tn',
    'Nabeul', 'Route de Hammamet km 4, Nabeul',
    'Maison de céramique et de décoration : vaisselle, luminaires et textiles naturels.',
    'دار الخزف والديكور: أواني وإضاءة ومنسوجات طبيعية.',
    '/demo/bocaux-verre.jpg', 'approved', null, 4.7, 0, now() - interval '60 days',
    'a0000000-0000-0000-0000-000000000001'::uuid
  ),
  (
    'c1000000-0000-0000-0000-000000000003'::uuid, 'a0000000-0000-0000-0000-000000000007'::uuid,
    'Atelier Kairouan', 'atelier-kairouan', '+216 77 456 789', 'seller3@weshop.tn',
    'Kairouan', 'Avenue de la Grande Mosquée, Kairouan',
    'Tapis noués et tissages traditionnels de Kairouan, en laine naturelle.',
    'سجاد ومنسوجات تقليدية من القيروان، من الصوف الطبيعي.',
    '/demo/robe-ete-fleurie.jpg', 'approved', null, 4.9, 0, now() - interval '45 days',
    'a0000000-0000-0000-0000-000000000001'::uuid
  ),
  (
    'c1000000-0000-0000-0000-000000000004'::uuid, 'a0000000-0000-0000-0000-000000000008'::uuid,
    'Nour Bijoux', 'nour-bijoux', '+216 25 345 678', 'candidat@weshop.tn',
    'Sfax', 'Rue Hédi Chaker, Sfax',
    'Bijoux fantaisie faits main, perles et fil doré.',
    'مجوهرات يدوية من الخرز والخيط الذهبي.',
    null, 'pending', null, 0, 0, null, null
  ),
  (
    'c1000000-0000-0000-0000-000000000005'::uuid, 'a0000000-0000-0000-0000-000000000009'::uuid,
    'Ancien Atelier', 'ancien-atelier', '+216 73 456 789', 'suspendu@weshop.tn',
    'Sousse', 'Boulevard de la Corniche, Sousse',
    'Atelier de menuiserie suspendu pour non-respect des délais.',
    'ورشة نجارة موقوفة لعدم احترام الآجال.',
    null, 'suspended', 'Délais de livraison non respectés — boutique suspendue.',
    0, 0, now() - interval '120 days', 'a0000000-0000-0000-0000-000000000001'::uuid
  )
on conflict (user_id) do update set
  shop_name = excluded.shop_name,
  shop_slug = excluded.shop_slug,
  phone = excluded.phone,
  email = excluded.email,
  city = excluded.city,
  address = excluded.address,
  description_fr = excluded.description_fr,
  description_ar = excluded.description_ar,
  logo_url = excluded.logo_url,
  status = excluded.status,
  admin_note = excluded.admin_note,
  approved_at = excluded.approved_at,
  approved_by = excluded.approved_by,
  suspended_at = case when excluded.status = 'suspended' then now() - interval '10 days' else null end;

-- ---------- 5. SELLER APPLICATIONS + STATUS HISTORY ----------
insert into public.seller_applications (
  id, seller_id, user_id, shop_name, shop_slug, phone, email, city, address,
  description_fr, description_ar, logo_url, extra, status, admin_note, reviewed_by, reviewed_at
)
select
  md5('seller-app-' || sp.id)::uuid, sp.id, sp.user_id, sp.shop_name, sp.shop_slug,
  sp.phone, sp.email, sp.city, sp.address, sp.description_fr, sp.description_ar,
  sp.logo_url, '{}'::jsonb, sp.status,
  case when sp.status = 'pending' then null else sp.admin_note end,
  case when sp.status = 'pending' then null else sp.approved_by end,
  case when sp.status = 'pending' then null else coalesce(sp.approved_at, now() - interval '10 days') end
from public.seller_profiles sp
where sp.id in (
  'c1000000-0000-0000-0000-000000000001',
  'c1000000-0000-0000-0000-000000000002',
  'c1000000-0000-0000-0000-000000000003',
  'c1000000-0000-0000-0000-000000000004',
  'c1000000-0000-0000-0000-000000000005'
)
on conflict (id) do update set
  status = excluded.status,
  admin_note = excluded.admin_note,
  reviewed_by = excluded.reviewed_by,
  reviewed_at = excluded.reviewed_at;

insert into public.seller_status_history (seller_id, from_status, to_status, note, changed_by, created_at)
select h.seller_id, h.from_status, h.to_status, h.note, h.changed_by, h.created_at
from (values
  ('c1000000-0000-0000-0000-000000000001'::uuid, null::public.seller_status, 'approved'::public.seller_status, 'Boutique validée', 'a0000000-0000-0000-0000-000000000001'::uuid, now() - interval '90 days'),
  ('c1000000-0000-0000-0000-000000000002'::uuid, null, 'approved', 'Boutique validée', 'a0000000-0000-0000-0000-000000000001'::uuid, now() - interval '60 days'),
  ('c1000000-0000-0000-0000-000000000003'::uuid, null, 'approved', 'Boutique validée', 'a0000000-0000-0000-0000-000000000001'::uuid, now() - interval '45 days'),
  ('c1000000-0000-0000-0000-000000000004'::uuid, null, 'pending', 'Candidature envoyée', 'a0000000-0000-0000-0000-000000000008'::uuid, now() - interval '3 days'),
  ('c1000000-0000-0000-0000-000000000005'::uuid, 'approved', 'suspended', 'Délais non respectés', 'a0000000-0000-0000-0000-000000000001'::uuid, now() - interval '10 days')
) as h(seller_id, from_status, to_status, note, changed_by, created_at)
where not exists (
  select 1 from public.seller_status_history x
  where x.seller_id = h.seller_id and x.to_status = h.to_status
);

-- ---------- 6. COMMISSION + MARKETPLACE SETTINGS ----------
update public.store_settings
set default_commission_pct = 8,
    commission_fixed_fee = 0.5,
    reapprove_seller_edits = true,
    condition_options = array['new', 'like_new', 'good', 'acceptable', 'other'],
    seller_terms_fr = 'Commission de 8 % + 0,500 DT par commande. Les retours traités réduisent la commission. Le règlement est versé après la fenêtre de retour.',
    seller_terms_ar = 'عمولة 8٪ + 0.500 د.ت لكل طلب. تقل العمولة عند معالجة الإرجاع. تُدفع التسوية بعد انتهاء مدة الإرجاع.'
where id;

insert into public.seller_commission_settings (seller_id, commission_pct, fixed_fee, note, created_by)
values
  (null, 8, 0.5, 'Taux plateforme par défaut', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('c1000000-0000-0000-0000-000000000001'::uuid, 5, 0.5, 'Partenaire historique', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('c1000000-0000-0000-0000-000000000002'::uuid, 10, 0.5, 'Taux standard', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('c1000000-0000-0000-0000-000000000003'::uuid, 7, 0.5, 'Artisanat — taux réduit', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('c1000000-0000-0000-0000-000000000005'::uuid, 12, 1, 'Boutique suspendue', 'a0000000-0000-0000-0000-000000000001'::uuid)
on conflict do nothing;

update public.seller_commission_settings s
set commission_pct = v.pct, fixed_fee = v.fee, note = v.note
from (values
  (null::uuid, 8::numeric, 0.5::numeric, 'Taux plateforme par défaut'),
  ('c1000000-0000-0000-0000-000000000001'::uuid, 5, 0.5, 'Partenaire historique'),
  ('c1000000-0000-0000-0000-000000000002'::uuid, 10, 0.5, 'Taux standard'),
  ('c1000000-0000-0000-0000-000000000003'::uuid, 7, 0.5, 'Artisanat — taux réduit'),
  ('c1000000-0000-0000-0000-000000000005'::uuid, 12, 1, 'Boutique suspendue')
) as v(seller_id, pct, fee, note)
where s.seller_id is not distinct from v.seller_id;

insert into public.seller_application_fields (
  field_key, label_fr, label_ar, field_type, options, is_required, display_order, is_active
)
values
  ('matricule_fiscal', 'Matricule fiscal', 'المعرف الجبائي', 'text', array[]::text[], true, 1, true),
  ('type_activite', 'Type d''activité', 'نوع النشاط', 'select', array['Artisanat', 'Mode', 'Maison', 'Électronique', 'Beauté'], true, 2, true),
  ('annees_experience', 'Années d''expérience', 'سنوات الخبرة', 'number', array[]::text[], false, 3, true),
  ('site_web', 'Site web ou page Facebook', 'موقع ويب أو صفحة فيسبوك', 'text', array[]::text[], false, 4, true)
on conflict (field_key) do update set
  label_fr = excluded.label_fr,
  label_ar = excluded.label_ar,
  field_type = excluded.field_type,
  options = excluded.options,
  is_required = excluded.is_required,
  display_order = excluded.display_order,
  is_active = excluded.is_active;

-- ---------- 7. SAVED ADDRESSES ----------
insert into public.addresses (id, user_id, label, full_name, phone, city, address_line, instructions, is_default)
values
  ('b1000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'Maison', 'Yassine Trabelsi', '+216 98 123 456', 'Tunis', '12 Avenue Habib Bourguiba, Résidence du Parc, Apt 4B', 'Sonner à l''interphone Trabelsi', true),
  ('b1000000-0000-0000-0000-000000000002'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'Bureau', 'Yassine Trabelsi', '+216 98 123 456', 'Ariana', 'Pôle Technologique El Ghazala, Bloc B2', 'Appeler à l''arrivée', false),
  ('b1000000-0000-0000-0000-000000000003'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'Domicile', 'Sarra Mansour', '+216 22 789 012', 'Sousse', '45 Boulevard du 14 Janvier, Khezama Est', 'Deuxième étage à gauche', true),
  ('b1000000-0000-0000-0000-000000000004'::uuid, 'a0000000-0000-0000-0000-000000000010'::uuid, 'Maison', 'Ines Gharbi', '+216 94 567 890', 'Monastir', '8 Rue du Ribat, Apt 2', null, true),
  ('b1000000-0000-0000-0000-000000000005'::uuid, 'a0000000-0000-0000-0000-000000000011'::uuid, 'Domicile', 'Mehdi Ayari', '+216 97 678 901', 'Gabès', 'Route de Médenine km 2, Maison Ayari', 'Appeler avant 18h', true),
  ('b1000000-0000-0000-0000-000000000006'::uuid, 'a0000000-0000-0000-0000-000000000012'::uuid, 'Maison', 'Awa Diallo', '+216 55 789 012', 'Djerba', 'Houmt Souk, Rue des Palmiers', null, true)
on conflict (id) do nothing;

-- ---------- 8. PROMOTIONS ----------
insert into public.promotions (id, code, description, type, value, min_order_amount, max_uses, used_count, is_active)
values
  ('c2000000-0000-0000-0000-000000000001'::uuid, 'BIENVENUE10', '10 % de réduction de bienvenue dès 50 DT d''achat', 'percent', 10, 50, 500, 18, true),
  ('c2000000-0000-0000-0000-000000000002'::uuid, 'RAMADAN20', '20 DT de réduction immédiate dès 100 DT d''achat', 'fixed', 20, 100, 200, 42, true),
  ('c2000000-0000-0000-0000-000000000003'::uuid, 'SOLDE15', '15 % de remise pour les soldes de mi-saison', 'percent', 15, 80, 1000, 95, true),
  ('c2000000-0000-0000-0000-000000000004'::uuid, 'ARTISAN5', '5 DT offerts sur l''artisanat tunisien dès 60 DT', 'fixed', 5, 60, 300, 7, true)
on conflict (code) do nothing;

-- ---------- 9. WELCOME NOTIFICATIONS ----------
insert into public.notifications (user_id, title, body, link, created_at)
select n.user_id, n.title, n.body, n.link, now() - n.age
from (values
  ('a0000000-0000-0000-0000-000000000005'::uuid, 'Boutique approuvée', 'Votre boutique Artisanat Carthage est en ligne.', '/seller/dashboard', interval '90 days'),
  ('a0000000-0000-0000-0000-000000000006'::uuid, 'Boutique approuvée', 'Votre boutique Maison Nabeul est en ligne.', '/seller/dashboard', interval '60 days'),
  ('a0000000-0000-0000-0000-000000000007'::uuid, 'Boutique approuvée', 'Votre boutique Atelier Kairouan est en ligne.', '/seller/dashboard', interval '45 days'),
  ('a0000000-0000-0000-0000-000000000008'::uuid, 'Candidature reçue', 'Votre candidature Nour Bijoux est en cours d''examen.', '/sell', interval '3 days'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'Bienvenue chez weshop', 'Votre compte client est prêt. Paiement à la livraison.', '/shop', interval '30 days')
) as n(user_id, title, body, link, age)
where not exists (
  select 1 from public.notifications x where x.user_id = n.user_id and x.title = n.title
);

-- ===== 0013_marketplace_admin.sql =====
-- =========================================================
-- weshop marketplace — admin commission controls & seller views
-- =========================================================

-- ---------- ADMIN: COMMISSION SETTINGS ----------
-- _seller_id = null updates the platform-wide default row.
create or replace function public.admin_set_seller_commission(
  _seller_id uuid,
  _commission_pct numeric,
  _fixed_fee numeric default 0,
  _note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_note text := nullif(left(btrim(coalesce(_note, '')), 500), '');
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _commission_pct is null or _commission_pct < 0 or _commission_pct > 100 then
    raise exception 'invalid_commission';
  end if;
  if _fixed_fee is null or _fixed_fee < 0 then
    raise exception 'invalid_fixed_fee';
  end if;
  if _seller_id is not null and not exists (
    select 1 from public.seller_profiles sp where sp.id = _seller_id
  ) then
    raise exception 'seller_not_found';
  end if;

  select id into v_id from public.seller_commission_settings
  where seller_id is not distinct from _seller_id
  limit 1;

  if v_id is null then
    insert into public.seller_commission_settings(seller_id, commission_pct, fixed_fee, note, created_by)
    values (_seller_id, round(_commission_pct, 2), round(_fixed_fee, 3), v_note, auth.uid());
  else
    update public.seller_commission_settings
    set commission_pct = round(_commission_pct, 2),
        fixed_fee = round(_fixed_fee, 3),
        note = v_note
    where id = v_id;
  end if;
end $$;
revoke execute on function public.admin_set_seller_commission(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.admin_set_seller_commission(uuid, numeric, numeric, text) to authenticated;

-- ---------- SELLER-SAFE RETURN PROJECTION ----------
-- A seller only sees returns that contain at least one of their lines.
-- all_mine tells the client whether the seller may act on the whole return.
create or replace view public.seller_returns_view
with (security_invoker = false) as
select
  rt.id,
  rt.reference,
  rt.order_id,
  o.reference as order_reference,
  rt.user_id,
  rt.status,
  rt.reason,
  rt.description,
  rt.photos,
  rt.admin_note,
  rt.refund_amount,
  rt.created_at,
  rt.processed_at,
  o.customer_name,
  o.phone,
  o.city,
  o.address,
  (select count(*)
     from public.return_items ri
     join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = rt.id
      and oi.seller_id = public.current_seller_id()) as my_item_count,
  (select count(*) from public.return_items ri where ri.return_id = rt.id) as total_item_count,
  (select coalesce(sum(round((oi.line_total - oi.discount_amount) * ri.quantity / greatest(oi.quantity, 1), 3)), 0)
     from public.return_items ri
     join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = rt.id
      and oi.seller_id = public.current_seller_id()) as my_refund_estimate,
  (select coalesce(bool_and(oi.seller_id = public.current_seller_id()), false)
     from public.return_items ri
     join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = rt.id) as all_mine
from public.returns rt
join public.orders o on o.id = rt.order_id
where exists (
  select 1
  from public.return_items ri
  join public.order_items oi on oi.id = ri.order_item_id
  where ri.return_id = rt.id
    and oi.seller_id = public.current_seller_id()
);

grant select on public.seller_returns_view to authenticated;

-- ---------- SELLER: RETURN NOTES (append-only) ----------
drop policy if exists "Sellers add own return notes" on public.seller_return_notes;
create policy "Sellers add own return notes" on public.seller_return_notes
  for insert to authenticated with check (
    seller_id = public.current_seller_id()
    and author_id = auth.uid()
    and exists (
      select 1 from public.seller_returns_view v where v.id = return_id
    )
  );

-- ---------- SELLER: MODERATION FEEDBACK ----------
create or replace function public.seller_listing_detail(_product_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(p) || jsonb_build_object(
    'moderation_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'action', h.action, 'note', h.note, 'created_at', h.created_at
      ) order by h.created_at desc)
      from public.listing_moderation_history h
      where h.product_id = p.id
    ), '[]'::jsonb)
  )
  from public.products p
  where p.id = _product_id and p.seller_id = public.current_seller_id()
$$;
revoke execute on function public.seller_listing_detail(uuid) from public, anon;
grant execute on function public.seller_listing_detail(uuid) to authenticated;

-- ===== 0014_tokens_and_product_boosts.sql =====
-- =========================================================
-- weshop: Tokens economy & Product Boosts
-- 0013_tokens_and_product_boosts.sql
-- =========================================================

-- 1. Alter products table with boost columns
alter table public.products
  add column if not exists is_boosted boolean not null default false,
  add column if not exists boost_tier text check (boost_tier in ('spotlight', 'category', 'search', 'flash')),
  add column if not exists boosted_at timestamptz,
  add column if not exists boosted_until timestamptz,
  add column if not exists boost_score int not null default 0;

create index if not exists idx_products_boosted on public.products(is_boosted, boost_tier, boosted_until);

-- 2. Token Balances
create table if not exists public.token_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  balance int not null default 100 check (balance >= 0),
  total_earned int not null default 100 check (total_earned >= 0),
  total_spent int not null default 0 check (total_spent >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_token_balances_user on public.token_balances(user_id);

-- 3. Token Transactions Ledger
create table if not exists public.token_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount int not null,
  balance_after int not null,
  reason text not null check (reason in ('welcome_bonus', 'admin_grant', 'admin_deduct', 'purchase', 'product_boost', 'boost_refund')),
  product_id uuid references public.products(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_token_transactions_user on public.token_transactions(user_id, created_at desc);

-- 4. Enable Row Level Security
alter table public.token_balances enable row level security;
alter table public.token_transactions enable row level security;

create policy "Users can view own token balance"
  on public.token_balances for select
  using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));

create policy "Users can view own token transactions"
  on public.token_transactions for select
  using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));

-- 5. Helper Function: Get or Create Token Balance
create or replace function public.get_or_create_token_balance(_user_id uuid default null)
returns table (
  user_id uuid,
  balance int,
  total_earned int,
  total_spent int
)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := coalesce(_user_id, auth.uid());
  v_bal public.token_balances;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_bal from public.token_balances where token_balances.user_id = v_uid;
  if not found then
    insert into public.token_balances (user_id, balance, total_earned, total_spent)
    values (v_uid, 100, 100, 0)
    returning * into v_bal;

    insert into public.token_transactions (user_id, amount, balance_after, reason, note)
    values (v_uid, 100, 100, 'welcome_bonus', 'Cadeau de bienvenue : 100 tokens offerts pour booster vos premiers produits !');
  end if;

  return query select v_bal.user_id, v_bal.balance, v_bal.total_earned, v_bal.total_spent;
end $$;

-- 6. SECURITY DEFINER: Boost Product Function
create or replace function public.boost_product(
  _product_id uuid,
  _tier text,
  _days int default 7
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cost int;
  v_balance int;
  v_new_balance int;
  v_product public.products;
  v_until timestamptz;
  v_is_admin boolean;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  v_is_admin := public.has_role(v_uid, 'admin');

  -- Verify product exists
  select * into v_product from public.products where id = _product_id;
  if not found then
    raise exception 'Product not found';
  end if;

  -- Verify ownership unless admin
  if not v_is_admin and v_product.seller_id is not null then
    if not exists (select 1 from public.seller_profiles where id = v_product.seller_id and user_id = v_uid) then
      raise exception 'Unauthorized: you do not own this product';
    end if;
  end if;

  -- Determine cost
  case _tier
    when 'spotlight' then v_cost := 50;
    when 'category' then v_cost := 25;
    when 'flash' then v_cost := 15;
    when 'search' then v_cost := 10;
    else raise exception 'Invalid boost tier: %', _tier;
  end case;

  -- Adjust cost by duration multiplier (7 days is baseline)
  if _days > 7 then
    v_cost := v_cost * ceil(_days::numeric / 7);
  end if;

  -- Check token balance
  perform public.get_or_create_token_balance(v_uid);
  select balance into v_balance from public.token_balances where user_id = v_uid for update;

  if v_balance < v_cost then
    raise exception 'Solde insuffisant : il vous faut % tokens (solde actuel : %)', v_cost, v_balance;
  end if;

  -- Deduct tokens
  v_new_balance := v_balance - v_cost;
  update public.token_balances
  set
    balance = v_new_balance,
    total_spent = total_spent + v_cost,
    updated_at = now()
  where user_id = v_uid;

  -- Record transaction
  insert into public.token_transactions (
    user_id, amount, balance_after, reason, product_id, note
  ) values (
    v_uid, -v_cost, v_new_balance, 'product_boost', _product_id,
    format('Boost %s appliqué pour %s jours (-%s tokens)', _tier, _days, v_cost)
  );

  -- Apply boost on product
  v_until := now() + (_days || ' days')::interval;
  update public.products
  set
    is_boosted = true,
    boost_tier = _tier,
    boosted_at = now(),
    boosted_until = v_until,
    boost_score = v_cost,
    is_featured = case when _tier = 'spotlight' then true else is_featured end
  where id = _product_id;

  return jsonb_build_object(
    'success', true,
    'product_id', _product_id,
    'tier', _tier,
    'cost', v_cost,
    'new_balance', v_new_balance,
    'boosted_until', v_until
  );
end $$;

-- 7. SECURITY DEFINER: Admin Grant or Deduct Tokens
create or replace function public.admin_manage_tokens(
  _target_user_id uuid,
  _amount int,
  _note text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_current_bal int;
  v_new_bal int;
  v_reason text;
begin
  if not public.has_role(v_uid, 'admin') then
    raise exception 'Unauthorized: Admin privileges required';
  end if;

  perform public.get_or_create_token_balance(_target_user_id);
  select balance into v_current_bal from public.token_balances where user_id = _target_user_id for update;

  v_new_bal := v_current_bal + _amount;
  if v_new_bal < 0 then
    raise exception 'Cannot deduct more tokens than current balance (% tokens available)', v_current_bal;
  end if;

  v_reason := case when _amount >= 0 then 'admin_grant' else 'admin_deduct' end;

  update public.token_balances
  set
    balance = v_new_bal,
    total_earned = case when _amount > 0 then total_earned + _amount else total_earned end,
    total_spent = case when _amount < 0 then total_spent + abs(_amount) else total_spent end,
    updated_at = now()
  where user_id = _target_user_id;

  insert into public.token_transactions (
    user_id, amount, balance_after, reason, note
  ) values (
    _target_user_id, _amount, v_new_bal, v_reason,
    coalesce(_note, format('Ajustement manuel par l''administrateur (%s tokens)', _amount))
  );

  return jsonb_build_object(
    'success', true,
    'user_id', _target_user_id,
    'amount', _amount,
    'new_balance', v_new_bal
  );
end $$;

-- 8. Seed Initial Balances for Demo Accounts
insert into public.token_balances (user_id, balance, total_earned, total_spent)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 1000, 1000, 0), -- admin
  ('a0000000-0000-0000-0000-000000000002'::uuid, 500, 500, 0),   -- staff
  ('a0000000-0000-0000-0000-000000000003'::uuid, 150, 150, 0),   -- client
  ('a0000000-0000-0000-0000-000000000004'::uuid, 120, 120, 0),   -- sarra
  ('a0000000-0000-0000-0000-000000000005'::uuid, 350, 450, 100)  -- seller (Artisan Carthage)
on conflict (user_id) do update set
  balance = excluded.balance;

-- ===== 0015_marketplace_demo_data.sql =====
-- =========================================================
-- weshop — rich marketplace demo data
-- Run after 0013_marketplace_admin.sql.
--
-- Seeds seller listings, then drives the real transactional
-- functions (create_order, collect_cod_payment, request_return,
-- process_return, settlements) so stock, commissions, finance,
-- returns and seller balances stay consistent.
-- =========================================================

-- ---------- 1. CATEGORY CONFIGURATION ----------
update public.categories
set allows_condition = true
where slug in ('mode', 'maison-cuisine', 'beaute');

update public.categories
set allows_condition = false
where slug = 'electronique';

insert into public.categories (
  id, parent_id, name_fr, name_ar, slug, description_fr, description_ar,
  image_url, display_order, is_active, allows_condition
)
values (
  md5('cat-decoration')::uuid, md5('cat-maison-cuisine')::uuid,
  'Décoration', 'ديكور', 'decoration',
  'Objets décoratifs, luminaires et textiles pour la maison.',
  'قطع ديكور وإضاءة ومنسوجات للمنزل.',
  '/demo/theiere-ceramique.jpg', 3, true, true
)
on conflict (id) do update set
  allows_condition = excluded.allows_condition,
  is_active = excluded.is_active;

-- ---------- 2. SELLER LISTINGS ----------
do $seed$
declare
  d jsonb := $json$[
{"slug":"plat-ceramique-nabeul","sku":"ART-CER-001","seller":"artisanat-carthage","cat":"cuisine","fr":"Plat en céramique de Nabeul","ar":"طبق خزفي من نابل","brand":"Artisanat Carthage","price":45,"cost":18,"condition":"new","status":"published","days":35,"img":"theiere-ceramique","stock":12,
 "dfr":"Plat de service émaillé et peint à la main, motif jasmin. Chaque pièce est unique.\n\n• Diamètre 32 cm\n• Céramique émaillée\n• Compatible lave-vaisselle",
 "dar":"طبق تقديم مطلي ومرسوم يدوياً بنقشة الياسمين. كل قطعة فريدة.\n\n• القطر 32 سم\n• خزف مطلي\n• مناسب لغسالة الأطباق"},
{"slug":"tapis-kairouan-laine","sku":"ART-TAP-002","seller":"artisanat-carthage","cat":"decoration","fr":"Tapis Kairouan en laine","ar":"سجادة القيروان من الصوف","brand":"Artisanat Carthage","price":189,"cost":92,"condition":"new","status":"published","days":28,"img":"robe-ete-fleurie","stock":4,
 "dfr":"Tapis noué main en laine naturelle, motifs géométriques traditionnels de Kairouan.\n\n• 100 % laine\n• 120 × 180 cm\n• Noué à la main",
 "dar":"سجادة مصنوعة يدوياً من الصوف الطبيعي بنقوش هندسية تقليدية من القيروان.\n\n• صوف 100٪\n• 120 × 180 سم\n• مصنوعة يدوياً"},
{"slug":"miroir-bois-olivier","sku":"ART-MIR-003","seller":"artisanat-carthage","cat":"decoration","fr":"Miroir en bois d'olivier","ar":"مرآة من خشب الزيتون","brand":"Artisanat Carthage","price":129,"cost":58,"condition":"like_new","status":"published","days":21,"img":"bocaux-verre","stock":3,
 "dfr":"Miroir arrondi dans un cadre en bois d'olivier massif, finition huilée.\n\n• Diamètre 50 cm\n• Bois d'olivier local\n• Fixation murale incluse",
 "dar":"مرآة دائرية بإطار من خشب الزيتون الصلب بلمسة زيتية.\n\n• القطر 50 سم\n• خشب زيتون محلي\n• تثبيت حائطي مرفق"},
{"slug":"coussin-brode-main","sku":"ART-COU-004","seller":"artisanat-carthage","cat":"decoration","fr":"Coussin brodé main","ar":"وسادة مطرزة يدوياً","brand":"Artisanat Carthage","price":39,"cost":15,"condition":"good","status":"pending","days":2,"img":"savon-naturel","stock":8,
 "dfr":"Coussin en coton avec broderie florale faite main.\n\n• 45 × 45 cm\n• Housse déhoussable\n• Broderie artisanale",
 "dar":"وسادة قطنية بتطريز زهري يدوي.\n\n• 45 × 45 سم\n• غلاف قابل للنزع\n• تطريز حرفي"},
{"slug":"vase-terracotta","sku":"ART-VAS-005","seller":"artisanat-carthage","cat":"decoration","fr":"Vase en terracotta","ar":"مزهرية من الفخار","brand":"Artisanat Carthage","price":55,"cost":20,"condition":"acceptable","status":"rejected","days":4,"img":"theiere-ceramique","stock":0,
 "dfr":"Vase en terre cuite tourné main, idéal pour branches séchées.\n\n• Hauteur 28 cm\n• Terre cuite naturelle\n• Pièce unique",
 "dar":"مزهرية من الطين المشوي يدوياً، مناسبة للأغصان الجافة.\n\n• الارتفاع 28 سم\n• طين طبيعي\n• قطعة فريدة"},
{"slug":"set-6-verres-the","sku":"ART-VER-006","seller":"artisanat-carthage","cat":"cuisine","fr":"Set de 6 verres à thé","ar":"طقم 6 كؤوس شاي","brand":"Artisanat Carthage","price":49,"cost":22,"condition":"new","status":"published","days":18,"img":"bocaux-verre","stock":20,
 "dfr":"Six verres à thé gravés à la main, parfaits pour le thé à la menthe.\n\n• 6 pièces\n• Verre épais\n• Motifs gravés",
 "dar":"ستة كؤوس شاي محفورة يدوياً، مثالية لشاي بالنعناع.\n\n• 6 قطع\n• زجاج سميك\n• نقوش محفورة"},
{"slug":"tableau-mosaique-tunis","sku":"NAB-MOS-001","seller":"maison-nabeul","cat":"decoration","fr":"Tableau en mosaïque de Tunis","ar":"لوحة فسيفساء تونسية","brand":"Maison Nabeul","price":149,"cost":70,"condition":"new","status":"published","days":25,"img":"robe-ete-fleurie","stock":5,
 "dfr":"Tableau mural en mosaïque artisanale, inspiré des zelliges de la Médina.\n\n• 40 × 30 cm\n• Mosaïque émaillée\n• Accroche incluse",
 "dar":"لوحة جدارية من الفسيفساء الحرفية مستوحاة من زليج المدينة.\n\n• 40 × 30 سم\n• فسيفساء مطلي\n• تعليق مرفق"},
{"slug":"lanterne-cuivre","sku":"NAB-LAN-002","seller":"maison-nabeul","cat":"decoration","fr":"Lanterne en cuivre","ar":"فانوس نحاسي","brand":"Maison Nabeul","price":89,"cost":38,"condition":"new","status":"published","days":17,"img":"theiere-ceramique","stock":7,
 "dfr":"Lanterne en cuivre martelé avec verre dépoli, lumière chaude garantie.\n\n• Hauteur 35 cm\n• Cuivre martelé main\n• Verre dépoli",
 "dar":"فانوس من النحاس المطرق بزجاج مصنفر، لإضاءة دافئة.\n\n• الارتفاع 35 سم\n• نحاس مطروق يدوياً\n• زجاج مصنفر"},
{"slug":"panier-osier","sku":"NAB-PAN-003","seller":"maison-nabeul","cat":"decoration","fr":"Panier en osier tressé","ar":"سلة من الخيزران","brand":"Maison Nabeul","price":59,"cost":24,"condition":"good","status":"paused","days":14,"img":"bocaux-verre","stock":9,
 "dfr":"Grand panier en osier tressé main, pour rangements ou sorties au marché.\n\n• 45 × 35 cm\n• Osier naturel\n• Anses renforcées",
 "dar":"سلة كبيرة من الخيزران المنسوج يدوياً للتخزين أو السوق.\n\n• 45 × 35 سم\n• خيزران طبيعي\n• مقابض مقواة"},
{"slug":"assiette-faience","sku":"NAB-ASS-004","seller":"maison-nabeul","cat":"cuisine","fr":"Assiette en faïence peinte","ar":"طبق فخاري مرسوم","brand":"Maison Nabeul","price":35,"cost":14,"condition":"like_new","status":"published","days":12,"img":"savon-naturel","stock":15,
 "dfr":"Assiette en faïence au motif bleu traditionnel, parfaite pour le service.\n\n• Diamètre 26 cm\n• Faïence émaillée\n• Motif peint main",
 "dar":"طبق فخاري بنقشة زرقاء تقليدية، مثالي للتقديم.\n\n• القطر 26 سم\n• فخار مطلي\n• نقشة مرسومة يدوياً"},
{"slug":"boite-bois-sculpte","sku":"NAB-BOI-005","seller":"maison-nabeul","cat":"decoration","fr":"Boîte en bois sculpté","ar":"صندوق خشبي منقوش","brand":"Maison Nabeul","price":75,"cost":30,"condition":"new","status":"draft","days":1,"img":"chemise-lin","stock":0,
 "dfr":"Boîte de rangement en bois d'olivier sculptée à la main.\n\n• 20 × 15 cm\n• Bois massif\n• Fermeture aimantée",
 "dar":"صندوق تخزين من خشب الزيتون المنقوش يدوياً.\n\n• 20 × 15 سم\n• خشب صلب\n• إغلاق مغناطيسي"},
{"slug":"tapis-berbere-rouge","sku":"KAI-TAP-001","seller":"atelier-kairouan","cat":"decoration","fr":"Tapis berbère rouge","ar":"سجادة أمازيغية حمراء","brand":"Atelier Kairouan","price":249,"cost":120,"condition":"new","status":"published","days":30,"img":"robe-ete-fleurie","stock":3,
 "dfr":"Tapis berbère noué main aux teintes rouges et indigo, pièce unique.\n\n• 100 % laine\n• 150 × 200 cm\n• Teintures naturelles",
 "dar":"سجادة أمازيغية مصنوعة يدوياً بألوان حمراء ونيلية، قطعة فريدة.\n\n• صوف 100٪\n• 150 × 200 سم\n• أصباغ طبيعية"},
{"slug":"couverture-laine-kairouan","sku":"KAI-COU-002","seller":"atelier-kairouan","cat":"decoration","fr":"Couverture en laine de Kairouan","ar":"بطانية صوف من القيروان","brand":"Atelier Kairouan","price":159,"cost":72,"condition":"good","status":"published","days":22,"img":"sweat-capuche","stock":6,
 "dfr":"Couverture chaude en laine tissée, parfaite pour les soirées d'hiver.\n\n• 130 × 190 cm\n• Laine locale\n• Tissage traditionnel",
 "dar":"بطانية دافئة من الصوف المنسوج، مثالية لأمسيات الشتاء.\n\n• 130 × 190 سم\n• صوف محلي\n• نسج تقليدي"},
{"slug":"coussin-tissage-raye","sku":"KAI-CUS-003","seller":"atelier-kairouan","cat":"decoration","fr":"Coussin en tissage rayé","ar":"وسادة بنسيج مخطط","brand":"Atelier Kairouan","price":45,"cost":18,"condition":"like_new","status":"published","days":11,"img":"savon-naturel","stock":11,
 "dfr":"Coussin tissé main aux rayures terracotta et crème.\n\n• 45 × 45 cm\n• Laine et coton\n• Fermeture zippée",
 "dar":"وسادة منسوجة يدوياً بخطوط تيراكوتا وكريمية.\n\n• 45 × 45 سم\n• صوف وقطن\n• سحاب"},
{"slug":"tapis-couloir-raye","sku":"KAI-TAP-004","seller":"atelier-kairouan","cat":"decoration","fr":"Tapis de couloir rayé","ar":"سجادة ممر مخططة","brand":"Atelier Kairouan","price":119,"cost":50,"condition":"acceptable","status":"archived","days":40,"img":"robe-ete-fleurie","stock":2,
 "dfr":"Tapis de couloir étroit, rayures multicolores et franges nouées.\n\n• 80 × 200 cm\n• Laine mélangée\n• Franges nouées main",
 "dar":"سجادة ممر ضيقة بخطوط متعددة الألوان وأهداب معقودة.\n\n• 80 × 200 سم\n• صوف مخلوط\n• أهداب معقودة يدوياً"}
]$json$::jsonb;
  p jsonb;
  v_seller public.seller_profiles;
  v_seller_user uuid;
  v_pid uuid;
  v_vid uuid;
  v_stock int;
  v_mod public.moderation_action;
begin
  for p in select * from jsonb_array_elements(d) loop
    select * into v_seller from public.seller_profiles where shop_slug = p->>'seller';
    if not found then raise exception 'seed: seller % not found', p->>'seller'; end if;
    select user_id into v_seller_user from public.seller_profiles where id = v_seller.id;

    v_pid := md5('seller-prod-' || (p->>'slug'))::uuid;
    continue when exists (select 1 from public.products where id = v_pid or slug = p->>'slug' or sku = p->>'sku');

    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, status, has_variants, is_featured, seller_id, condition,
      submitted_at, approved_at, approved_by, moderation_feedback, published_at,
      created_at, updated_at
    ) values (
      v_pid, md5('cat-' || (p->>'cat'))::uuid, p->>'fr', p->>'ar', p->>'slug', p->>'sku',
      p->>'dfr', p->>'dar', p->>'brand', (p->>'price')::numeric,
      (p->>'status')::public.product_status, false, false, v_seller.id,
      nullif(p->>'condition', '')::public.listing_condition,
      now() - make_interval(days => (p->>'days')::int),
      case when p->>'status' in ('published', 'paused', 'archived')
           then now() - make_interval(days => (p->>'days')::int) end,
      case when p->>'status' in ('published', 'paused', 'archived')
           then 'a0000000-0000-0000-0000-000000000001'::uuid end,
      case when p->>'status' = 'rejected'
           then 'Photos trop sombres et description incomplète. Merci de rajouter des dimensions précises.' end,
      case when p->>'status' in ('published', 'paused', 'archived')
           then now() - make_interval(days => (p->>'days')::int) end,
      now() - make_interval(days => (p->>'days')::int),
      now()
    );

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, (p->>'cost')::numeric, 'Coût vendeur (démo)');

    insert into public.product_images (product_id, url, alt, position)
    values (v_pid, '/demo/' || (p->>'img') || '.jpg', p->>'fr', 0);

    v_vid := md5('seller-var-' || (p->>'sku'))::uuid;
    insert into public.product_variants (
      id, product_id, sku, price, is_active, is_default, position,
      combination_key
    ) values (
      v_vid, v_pid, p->>'sku', (p->>'price')::numeric,
      p->>'status' = 'published', true, 0, 'v:' || v_vid::text
    );

    v_stock := coalesce((p->>'stock')::int, 0);
    if v_stock > 0 then
      perform public._move_stock(
        v_vid, null, 'available', v_stock, 'initial',
        'Stock initial vendeur (démo)', null, null, v_seller_user
      );
    end if;

    insert into public.listing_moderation_history (product_id, action, note, actor_id, created_at)
    values (v_pid, 'submitted', 'Annonce soumise', v_seller_user,
            now() - make_interval(days => (p->>'days')::int));

    if p->>'status' in ('published', 'paused', 'archived') then
      insert into public.listing_moderation_history (product_id, action, note, actor_id, created_at)
      values (v_pid, 'approved', 'Annonce validée', 'a0000000-0000-0000-0000-000000000001',
              now() - make_interval(days => (p->>'days')::int) + interval '2 hours');
    elsif p->>'status' = 'rejected' then
      insert into public.listing_moderation_history (product_id, action, note, actor_id, created_at)
      values (v_pid, 'rejected', 'Photos trop sombres et description incomplète.',
              'a0000000-0000-0000-0000-000000000001',
              now() - make_interval(days => (p->>'days')::int) + interval '2 hours');
    end if;

    if p->>'status' = 'paused' then
      insert into public.listing_moderation_history (product_id, action, note, actor_id, created_at)
      values (v_pid, 'paused', 'Mise en pause vendeur', v_seller_user, now() - interval '2 days');
    elsif p->>'status' = 'archived' then
      insert into public.listing_moderation_history (product_id, action, note, actor_id, created_at)
      values (v_pid, 'archived', 'Annonce archivée', v_seller_user, now() - interval '5 days');
    end if;
  end loop;
end $seed$;

-- ---------- 4. ORDERS — CREATED THROUGH THE REAL RPC ----------
create temp table if not exists seed_order_specs (
  sort_order int primary key,
  key text not null unique,
  user_id uuid,
  full_name text not null,
  email text,
  phone text not null,
  city text not null,
  address text not null,
  items jsonb not null,
  target public.order_status not null,
  paid boolean not null,
  days_ago int not null
) on commit drop;
truncate seed_order_specs;

insert into seed_order_specs
  (sort_order, key, user_id, full_name, email, phone, city, address, items, target, paid, days_ago)
values
  (1, 'o1', 'a0000000-0000-0000-0000-000000000003', 'Yassine Trabelsi', 'client@weshop.tn', '+216 98 123 456', 'Tunis', '12 Avenue Habib Bourguiba, Apt 4B',
   '[{"sku":"ART-CER-001","qty":1},{"sku":"ART-TAP-002","qty":1},{"sku":"WS-TS-001-M-NOIR","qty":2}]', 'delivered', true, 20),
  (2, 'o2', 'a0000000-0000-0000-0000-000000000003', 'Yassine Trabelsi', 'client@weshop.tn', '+216 98 123 456', 'Ariana', 'Pôle Technologique El Ghazala, Bloc B2',
   '[{"sku":"NAB-ASS-004","qty":2}]', 'shipped', false, 2),
  (3, 'o3', 'a0000000-0000-0000-0000-000000000003', 'Yassine Trabelsi', 'client@weshop.tn', '+216 98 123 456', 'Tunis', '12 Avenue Habib Bourguiba, Apt 4B',
   '[{"sku":"KAI-COU-002","qty":1},{"sku":"ART-VER-006","qty":1}]', 'confirmed', false, 1),
  (4, 'o4', 'a0000000-0000-0000-0000-000000000003', 'Yassine Trabelsi', 'client@weshop.tn', '+216 98 123 456', 'Tunis', '12 Avenue Habib Bourguiba, Apt 4B',
   '[{"sku":"ART-MIR-003","qty":1}]', 'cancelled', false, 6),
  (5, 'o5', 'a0000000-0000-0000-0000-000000000004', 'Sarra Mansour', 'sarra@weshop.tn', '+216 22 789 012', 'Sousse', '45 Boulevard du 14 Janvier, Khezama Est',
   '[{"sku":"NAB-LAN-002","qty":1},{"sku":"WS-RB-004-M","qty":1}]', 'delivered', true, 6),
  (6, 'o6', 'a0000000-0000-0000-0000-000000000004', 'Sarra Mansour', 'sarra@weshop.tn', '+216 22 789 012', 'Sousse', '45 Boulevard du 14 Janvier, Khezama Est',
   '[{"sku":"ART-TAP-002","qty":1}]', 'pending', false, 0),
  (7, 'o7', 'a0000000-0000-0000-0000-000000000004', 'Sarra Mansour', 'sarra@weshop.tn', '+216 22 789 012', 'Sousse', '45 Boulevard du 14 Janvier, Khezama Est',
   '[{"sku":"KAI-CUS-003","qty":2}]', 'out_for_delivery', false, 1),
  (8, 'o8', null, 'Anis Ben Salah', 'anis@gmail.com', '+216 55 432 109', 'Sfax', 'Route de Téniour km 3',
   '[{"sku":"NAB-MOS-001","qty":1},{"sku":"ART-MIR-003","qty":1}]', 'delivered', true, 30),
  (9, 'o9', 'a0000000-0000-0000-0000-000000000010', 'Ines Gharbi', 'ines@weshop.tn', '+216 94 567 890', 'Monastir', '8 Rue du Ribat, Apt 2',
   '[{"sku":"KAI-TAP-001","qty":1},{"sku":"ART-CER-001","qty":1}]', 'delivered', false, 3),
  (10, 'o10', 'a0000000-0000-0000-0000-000000000010', 'Ines Gharbi', 'ines@weshop.tn', '+216 94 567 890', 'Monastir', '8 Rue du Ribat, Apt 2',
   '[{"sku":"NAB-ASS-004","qty":1}]', 'pending', false, 0),
  (11, 'o11', 'a0000000-0000-0000-0000-000000000011', 'Mehdi Ayari', 'mehdi@weshop.tn', '+216 97 678 901', 'Gabès', 'Route de Médenine km 2, Maison Ayari',
   '[{"sku":"ART-VER-006","qty":2},{"sku":"NAB-LAN-002","qty":1}]', 'delivered', true, 4),
  (12, 'o12', 'a0000000-0000-0000-0000-000000000011', 'Mehdi Ayari', 'mehdi@weshop.tn', '+216 97 678 901', 'Gabès', 'Route de Médenine km 2, Maison Ayari',
   '[{"sku":"KAI-COU-002","qty":1}]', 'preparing', false, 1),
  (13, 'o13', 'a0000000-0000-0000-0000-000000000012', 'Awa Diallo', 'awa@weshop.tn', '+216 55 789 012', 'Djerba', 'Houmt Souk, Rue des Palmiers',
   '[{"sku":"NAB-MOS-001","qty":1}]', 'delivered', false, 3),
  (14, 'o14', 'a0000000-0000-0000-0000-000000000012', 'Awa Diallo', 'awa@weshop.tn', '+216 55 789 012', 'Djerba', 'Houmt Souk, Rue des Palmiers',
   '[{"sku":"KAI-TAP-001","qty":1}]', 'delivered', true, 20),
  (15, 'o15', 'a0000000-0000-0000-0000-000000000013', 'Karim Bouzid', 'karim.b@weshop.tn', '+216 56 890 123', 'Bizerte', '18 Rue de la Plage, Bizerte',
   '[{"sku":"ART-CER-001","qty":2},{"sku":"ART-VER-006","qty":1}]', 'delivered', true, 10),
  (16, 'o16', 'a0000000-0000-0000-0000-000000000013', 'Karim Bouzid', 'karim.b@weshop.tn', '+216 56 890 123', 'Bizerte', '18 Rue de la Plage, Bizerte',
   '[{"sku":"NAB-ASS-004","qty":1},{"sku":"KAI-CUS-003","qty":1}]', 'pending', false, 0);

create temp table if not exists seed_orders (
  key text primary key,
  order_id uuid not null,
  target public.order_status not null,
  paid boolean not null,
  days_ago int not null
) on commit drop;
truncate seed_orders;

-- act as a given user inside this migration transaction
create or replace function pg_temp.seed_act_as(_uid uuid)
returns void language plpgsql as $$
begin
  if _uid is null then
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claim.role', 'anon', true);
  else
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', _uid::text, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', _uid::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
  end if;
end $$;

do $$
declare
  s record;
  v_items jsonb;
  v_res jsonb;
  v_missing int;
begin
  for s in select * from seed_order_specs order by sort_order loop
    perform pg_temp.seed_act_as(s.user_id);

    select jsonb_agg(jsonb_build_object('variant_id', v.id, 'quantity', i.qty) order by v.id),
           count(*) filter (where v.id is null)
      into v_items, v_missing
    from jsonb_to_recordset(s.items) as i(sku text, qty int)
    left join public.product_variants v on v.sku = i.sku;

    if v_items is null or v_missing > 0 then
      raise exception 'seed: order % has an unknown SKU', s.key;
    end if;

    v_res := public.create_order(
      s.full_name, s.phone, s.city, s.address, null, s.email, v_items, null, false
    );

    insert into seed_orders(key, order_id, target, paid, days_ago)
    values (s.key, (v_res->>'order_id')::uuid, s.target, s.paid, s.days_ago);
  end loop;
end $$;

-- progress orders exactly like the admin/seller UI does
do $$
declare
  o record;
  v_total numeric;
  v_admin uuid := 'a0000000-0000-0000-0000-000000000001';
begin
  perform pg_temp.seed_act_as(v_admin);
  for o in select * from seed_orders order by days_ago desc, key loop
    if o.target = 'cancelled' then
      perform public._apply_order_status(o.order_id, 'cancelled', 'Annulation démo', v_admin);
    elsif o.target = 'confirmed' then
      perform public._apply_order_status(o.order_id, 'confirmed', 'Commande confirmée', v_admin);
    elsif o.target = 'preparing' then
      perform public._apply_order_status(o.order_id, 'confirmed', 'Commande confirmée', v_admin);
      perform public._apply_order_status(o.order_id, 'preparing', 'Préparation en cours', v_admin);
    elsif o.target = 'shipped' then
      perform public._apply_order_status(o.order_id, 'confirmed', 'Commande confirmée', v_admin);
      perform public._apply_order_status(o.order_id, 'preparing', 'Préparation en cours', v_admin);
      perform public._apply_order_status(o.order_id, 'shipped', 'Colis remis au livreur', v_admin);
    elsif o.target = 'out_for_delivery' then
      perform public._apply_order_status(o.order_id, 'confirmed', 'Commande confirmée', v_admin);
      perform public._apply_order_status(o.order_id, 'preparing', 'Préparation en cours', v_admin);
      perform public._apply_order_status(o.order_id, 'shipped', 'Colis remis au livreur', v_admin);
      perform public._apply_order_status(o.order_id, 'out_for_delivery', 'En cours de livraison', v_admin);
    elsif o.target = 'delivered' then
      perform public._apply_order_status(o.order_id, 'confirmed', 'Commande confirmée', v_admin);
      perform public._apply_order_status(o.order_id, 'preparing', 'Préparation en cours', v_admin);
      perform public._apply_order_status(o.order_id, 'shipped', 'Colis remis au livreur', v_admin);
      perform public._apply_order_status(o.order_id, 'delivered', 'Livraison effectuée', v_admin);
    end if;

    if o.paid and o.target = 'delivered' then
      select total into v_total from public.orders where id = o.order_id;
      perform public.collect_cod_payment(
        o.order_id, v_total, 'Livreur Express ' || o.key,
        now() - make_interval(days => o.days_ago) + interval '2 days 3 hours',
        'Encaissement démo'
      );
    end if;
  end loop;
end $$;

-- backdate the generated records so charts and settlement windows look real
do $$
declare
  o record;
  v_created timestamptz;
begin
  for o in select * from seed_orders loop
    v_created := now() - make_interval(days => o.days_ago);

    update public.orders set
      created_at = v_created,
      confirmed_at = case when target in ('confirmed','preparing','shipped','out_for_delivery','delivered','cancelled')
                          then v_created + interval '2 hours' end,
      shipped_at = case when target in ('shipped','out_for_delivery','delivered')
                        then v_created + interval '1 day' end,
      delivered_at = case when target = 'delivered' then v_created + interval '2 days' end,
      cancelled_at = case when target = 'cancelled' then v_created + interval '3 hours' end,
      updated_at = v_created + interval '2 days'
    from seed_orders s
    where orders.id = s.order_id;

    update public.seller_order_groups set
      created_at = v_created,
      delivered_at = case when status = 'delivered' then v_created + interval '2 days' end,
      updated_at = v_created + interval '2 days'
    where order_id = o.order_id;

    with ranked as (
      select id, row_number() over (order by created_at, id) as rn
      from public.order_status_history
      where order_id = o.order_id
    )
    update public.order_status_history h
    set created_at = v_created + (r.rn - 1) * interval '6 hours'
    from ranked r
    where h.id = r.id;

    with ranked as (
      select h.id, row_number() over (order by h.created_at, h.id) as rn
      from public.seller_order_status_history h
      join public.seller_order_groups g on g.id = h.seller_group_id
      where g.order_id = o.order_id
    )
    update public.seller_order_status_history h
    set created_at = v_created + (r.rn - 1) * interval '6 hours'
    from ranked r
    where h.id = r.id;

    update public.cash_collections set
      collected_at = v_created + interval '2 days 3 hours',
      created_at = v_created + interval '2 days 3 hours'
    where order_id = o.order_id;

    update public.finance_entries set created_at = v_created + interval '2 days'
    where order_id = o.order_id;

    update public.notifications n set created_at = v_created + interval '2 days'
    from public.orders ord
    where ord.id = o.order_id
      and n.user_id = ord.user_id
      and n.title = 'Commande ' || ord.reference;
  end loop;
end $$;

-- ---------- 5. PRODUCT REVIEWS ----------
-- Inserted after the orders so `has_purchased()` marks them as verified.
do $$
declare
  r record;
  v_product uuid;
begin
  for r in
    select * from (values
      ('a0000000-0000-0000-0000-000000000003'::uuid, 'ART-CER-001', 5, 'Le plat est encore plus beau en vrai. Emballage impeccable, livraison rapide à Tunis.', 8),
      ('a0000000-0000-0000-0000-000000000003'::uuid, 'ART-TAP-002', 5, 'Tapis magnifique, couleurs profondes et tissage très soigné. Un vrai coup de cœur.', 7),
      ('a0000000-0000-0000-0000-000000000003'::uuid, 'WS-TS-001-M-NOIR', 4, 'T-shirt confortable et coton agréable. Taille un peu grande, prenez votre taille habituelle.', 6),
      ('a0000000-0000-0000-0000-000000000004'::uuid, 'NAB-LAN-002', 5, 'La lanterne donne une lumière superbe sur la terrasse. Très bien emballée.', 5),
      ('a0000000-0000-0000-0000-000000000004'::uuid, 'WS-RB-004-M', 5, 'Robe légère et coupe parfaite pour l''été. Livraison à Sousse en 2 jours.', 5),
      ('a0000000-0000-0000-0000-000000000010'::uuid, 'KAI-TAP-001', 4, 'Tapis authentique et chaleureux. Les franges sont bien finies. Il perd un peu de laine au début.', 2),
      ('a0000000-0000-0000-0000-000000000011'::uuid, 'ART-VER-006', 5, 'Verres solides et jolis, parfaits pour le thé. Je recommande ce vendeur.', 3),
      ('a0000000-0000-0000-0000-000000000011'::uuid, 'NAB-LAN-002', 4, 'Belle finition, un peu plus petite que sur la photo mais très jolie.', 3),
      ('a0000000-0000-0000-0000-000000000012'::uuid, 'NAB-MOS-001', 5, 'Le tableau est superbe dans mon salon. Travail artisanal remarquable.', 1),
      ('a0000000-0000-0000-0000-000000000012'::uuid, 'KAI-TAP-001', 5, 'Deuxième achat chez cet atelier, qualité toujours au rendez-vous.', 18),
      ('a0000000-0000-0000-0000-000000000013'::uuid, 'ART-CER-001', 4, 'Très joli plat, un petit éclat sur le bord mais le vendeur a proposé un geste commercial.', 9),
      ('a0000000-0000-0000-0000-000000000013'::uuid, 'ART-VER-006', 5, 'Exactement ce que je cherchais. Emballage soigné.', 8)
    ) as t(user_id, sku, rating, comment, days_ago)
  loop
    select product_id into v_product from public.product_variants where sku = r.sku limit 1;
    if v_product is null then continue; end if;

    perform pg_temp.seed_act_as(r.user_id);
    insert into public.reviews (product_id, user_id, rating, comment, is_verified, status, created_at)
    values (v_product, r.user_id, r.rating, r.comment, true, 'published', now() - make_interval(days => r.days_ago))
    on conflict (product_id, user_id) do nothing;
  end loop;
end $$;

-- ---------- 6. RETURNS AT EVERY STAGE ----------
create temp table if not exists seed_returns (
  key text primary key,
  order_key text not null,
  sku text not null,
  customer_id uuid not null,
  reason text not null,
  description text not null,
  processing text not null,
  condition public.return_condition
) on commit drop;
truncate seed_returns;

insert into seed_returns (key, order_key, sku, customer_id, reason, description, processing, condition)
values
  ('r1', 'o5', 'NAB-LAN-002', 'a0000000-0000-0000-0000-000000000004', 'Article différent', 'La lanterne est plus petite que prévu, je souhaite la retourner.', 'processed', 'resalable'),
  ('r2', 'o9', 'KAI-TAP-001', 'a0000000-0000-0000-0000-000000000010', 'Défaut', 'Une frange est décousue sur le côté. Photos envoyées.', 'requested', null),
  ('r3', 'o11', 'ART-VER-006', 'a0000000-0000-0000-0000-000000000011', 'Changement d''avis', 'Finalement je préfère un autre modèle, les verres sont intacts.', 'approved', null),
  ('r4', 'o13', 'NAB-MOS-001', 'a0000000-0000-0000-0000-000000000012', 'Ne correspond pas', 'Les couleurs sont plus foncées que sur les photos.', 'rejected', null),
  ('r5', 'o15', 'ART-CER-001', 'a0000000-0000-0000-0000-000000000013', 'Article endommagé', 'Un plat est arrivé avec un éclat sur le bord.', 'received', null);

create temp table if not exists seed_return_ids (
  key text primary key,
  return_id uuid not null
) on commit drop;
truncate seed_return_ids;

do $$
declare
  r record;
  o record;
  v_item_id uuid;
  v_res jsonb;
  v_ret uuid;
  v_ri record;
  v_seller_id uuid;
  v_seller_user uuid;
  v_admin uuid := 'a0000000-0000-0000-0000-000000000001';
begin
  for r in select * from seed_returns loop
    select * into o from seed_orders where key = r.order_key;

    select oi.id into v_item_id
    from public.order_items oi
    where oi.order_id = o.order_id and oi.sku = r.sku
    limit 1;
    if v_item_id is null then raise exception 'seed: return % item % not found', r.key, r.sku; end if;

    perform pg_temp.seed_act_as(r.customer_id);
    v_res := public.request_return(
      o.order_id,
      jsonb_build_array(jsonb_build_object('order_item_id', v_item_id, 'quantity', 1)),
      r.reason, r.description, array[]::text[]
    );
    v_ret := (v_res->>'return_id')::uuid;
    insert into seed_return_ids(key, return_id) values (r.key, v_ret);

    perform pg_temp.seed_act_as(v_admin);
    if r.processing in ('approved', 'received', 'processed') then
      perform public.update_return_status(v_ret, 'approved', 'Retour accepté — merci de renvoyer l''article.');
    end if;
    if r.processing in ('received', 'processed') then
      perform public.update_return_status(v_ret, 'received', 'Colis reçu par l''atelier.');
    end if;
    if r.processing = 'processed' then
      select jsonb_agg(jsonb_build_object('return_item_id', ri.id, 'condition', r.condition))
        into v_res
      from public.return_items ri where ri.return_id = v_ret;
      perform public.process_return(v_ret, v_res, 'Retour traité et article remis en stock.');
    elsif r.processing = 'rejected' then
      perform public.update_return_status(v_ret, 'rejected', 'Article non éligible : couleurs conformes aux photos.');
    end if;

    -- a seller note on returns that belong to a single shop
    select oi.seller_id into v_seller_id
    from public.return_items ri
    join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = v_ret
    limit 1;

    if v_seller_id is not null then
      select user_id into v_seller_user from public.seller_profiles where id = v_seller_id;
      perform pg_temp.seed_act_as(v_seller_user);
      insert into public.seller_return_notes (return_id, seller_id, note, author_id)
      values (v_ret, v_seller_id,
              case when r.processing = 'processed'
                   then 'Article contrôlé : remis en vente, aucune casse.'
                   else 'Bien reçu, nous revenons vers le client rapidement.' end,
              v_seller_user)
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------- 6. SELLER SETTLEMENTS ----------
do $$
declare
  v_admin uuid := 'a0000000-0000-0000-0000-000000000001';
  v_res jsonb;
  v_id uuid;
  v_net numeric;
  v_seller uuid;
  s record;
begin
  perform pg_temp.seed_act_as(v_admin);

  for s in
    select * from (values
      ('c1000000-0000-0000-0000-000000000001'::uuid, 'paid'),
      ('c1000000-0000-0000-0000-000000000002'::uuid, 'partial'),
      ('c1000000-0000-0000-0000-000000000003'::uuid, 'pending')
    ) as t(seller_id, payment)
  loop
    v_seller := s.seller_id;
    v_res := public.admin_create_settlement(v_seller, null, null, 'Règlement de démonstration');
    v_id := (v_res->>'settlement_id')::uuid;
    v_net := (v_res->>'net_amount')::numeric;

    if s.payment = 'paid' and v_net > 0 then
      perform public.admin_record_settlement_payment(v_id, v_net, 'Virement bancaire — démo');
    elsif s.payment = 'partial' and v_net > 0 then
      perform public.admin_record_settlement_payment(v_id, round(v_net / 2, 3), 'Acompte — démo');
    end if;
  end loop;
end $$;

-- ---------- 7. SELLER INVENTORY OPERATIONS ----------
do $$
declare
  v_seller_user uuid := 'a0000000-0000-0000-0000-000000000005';
  v_variant uuid;
begin
  perform pg_temp.seed_act_as(v_seller_user);

  select id into v_variant from public.product_variants where sku = 'ART-CER-001';
  if v_variant is not null then
    perform public.seller_adjust_inventory(v_variant, 'damage', 1, 'Casse lors du transport');
  end if;

  select id into v_variant from public.product_variants where sku = 'ART-VER-006';
  if v_variant is not null then
    perform public.seller_adjust_inventory(v_variant, 'restock', 6, 'Réassort atelier');
  end if;
end $$;

-- ---------- 8. RESET AUTH CONTEXT ----------
select pg_temp.seed_act_as(null);
drop function if exists pg_temp.seed_act_as(uuid);

-- ===== 0016_more_categories.sql =====
-- =========================================================
-- weshop: Enriched Categories & Subcategories Taxonomy
-- 0016_more_categories.sql
-- =========================================================

-- 1. ROOT CATEGORIES (8 verticals)
insert into public.categories (id, parent_id, name_fr, name_ar, slug, description_fr, description_ar, image_url, display_order, is_active)
values
  (md5('cat-mode')::uuid, null, 'Mode & Vêtements', 'موضة وأزياء', 'mode',
   'Prêt-à-porter pour hommes, femmes et enfants. Styles tendances et confort quotidien.',
   'أحدث صيحات الموضة للرجال والنساء والأطفال. أزياء مريحة وأنيقة لكل يوم.',
   '/demo/robe-ete-fleurie.jpg', 1, true),

  (md5('cat-electronique')::uuid, null, 'Électronique & High-Tech', 'إلكترونيات وتكنولوجيا', 'electronique',
   'Gadgets connectés, audio haute fidélité et accessoires mobiles.',
   'أحدث الأجهزة الذكية، سماعات احترافية وإكسسوارات الهواتف.',
   '/demo/ecouteurs-sans-fil.jpg', 2, true),

  (md5('cat-maison-cuisine')::uuid, null, 'Maison & Cuisine', 'المنزل والمطبخ', 'maison-cuisine',
   'Artisanat d''intérieur, vaisselle, rangements pratiques et petit électroménager.',
   'ديكورات داخلية أنيقة، أدوات مطبخ عصرية وحلول تخزين ذكية.',
   '/demo/theiere-ceramique.jpg', 3, true),

  (md5('cat-beaute')::uuid, null, 'Beauté & Bien-être', 'الجمال والعناية', 'beaute',
   'Soins naturels du visage, du corps et huiles précieuses de Méditerranée.',
   'منتجات عناية طبيعية بالبشرة والشعر، وزيوت نباتية نقية 100٪.',
   '/demo/huile-argan.jpg', 4, true),

  (md5('cat-artisanat-terroir')::uuid, null, 'Artisanat & Terroir', 'صناعات تقليدية ومنتجات محلية', 'artisanat-terroir',
   'Le savoir-faire authentique des artisans tunisiens : poterie, tissage et terroir.',
   'أصالة الصناعة التقليدية التونسية: فخار نابل، مرقوم القيروان ومنتجات التراث.',
   '/demo/theiere-ceramique.jpg', 5, true),

  (md5('cat-sport')::uuid, null, 'Sport & Fitness', 'رياضة ولياقة بدنية', 'sport-fitness',
   'Matériel d''entraînement, tenues sportives et accessoires outdoor.',
   'معدات التمارين الرياضية، ملابس رياضية مريحة ومستلزمات اللياقة.',
   '/demo/montre-connectee.jpg', 6, true),

  (md5('cat-bebe-enfants')::uuid, null, 'Bébés & Enfants', 'أطفال ورضع', 'bebes-enfants',
   'Vêtements doux pour bébés, puériculture et jeux d''éveil.',
   'ملابس قطنية ناعمة للمواليد، ألعاب ذكاء وتنمية المهارات ومستلزمات الأطفال.',
   '/demo/robe-ete-fleurie.jpg', 7, true),

  (md5('cat-livres-culture')::uuid, null, 'Livres & Papeterie', 'كتب وقرطاسية', 'livres-papeterie',
   'Romans passionnants, livres, carnets et stylos de calligraphie.',
   'روايات أدبية، كتب تطوير الذات، دفاتر ملاحظات فاخرة وأدوات خط عربي.',
   '/demo/theiere-ceramique.jpg', 8, true)
on conflict (id) do update set
  name_fr = excluded.name_fr,
  name_ar = excluded.name_ar,
  description_fr = excluded.description_fr,
  description_ar = excluded.description_ar,
  display_order = excluded.display_order;

-- 2. SUBCATEGORIES (34 subcategories)
insert into public.categories (id, parent_id, name_fr, name_ar, slug, description_fr, description_ar, image_url, display_order, is_active)
values
  -- Mode
  (md5('cat-t-shirts-sweats')::uuid, md5('cat-mode')::uuid, 'T-shirts & Sweats', 'تي شيرت وسويت شيرت', 't-shirts-sweats',
   'T-shirts en coton bio et sweats à capuche.', 'تي شيرت من القطن العضوي وسويت شيرت مريح.', '/demo/tshirt-coton-bio.jpg', 1, true),
  (md5('cat-chemises')::uuid, md5('cat-mode')::uuid, 'Chemises & Hauts', 'قمصان وبلوزات', 'chemises',
   'Chemises en lin léger et coupes modernes.', 'قمصان من الكتان الخفيف وقصات عصرية.', '/demo/chemise-lin.jpg', 2, true),
  (md5('cat-robes')::uuid, md5('cat-mode')::uuid, 'Robes & Jupes', 'فساتين وتنانير', 'robes',
   'Robes d''été fleuries et jupes élégantes.', 'فساتين صيفية مزهرة وتنانير مريحة.', '/demo/robe-ete-fleurie.jpg', 3, true),
  (md5('cat-pantalons')::uuid, md5('cat-mode')::uuid, 'Pantalons & Jeans', 'سراويل وجينز', 'pantalons-jeans',
   'Jeans en denim et pantalons chino.', 'سراويل جينز وبناطيل كاجوال.', '/demo/sweat-capuche.jpg', 4, true),
  (md5('cat-chaussures')::uuid, md5('cat-mode')::uuid, 'Chaussures & Baskets', 'أحذية وأحذية رياضية', 'chaussures',
   'Sneakers et chaussures en cuir.', 'أحذية رياضية وأحذية كلاسيكية.', '/demo/tshirt-coton-bio.jpg', 5, true),
  (md5('cat-maroquinerie')::uuid, md5('cat-mode')::uuid, 'Sacs & Maroquinerie', 'حقائب ومصنوعات جلدية', 'sacs-maroquinerie',
   'Sacs à main et maroquinerie en cuir véritable.', 'حقائب يد ومحافظ جلدية أصلية.', '/demo/robe-ete-fleurie.jpg', 6, true),

  -- Électronique
  (md5('cat-audio')::uuid, md5('cat-electronique')::uuid, 'Audio & Écouteurs', 'صوتيات وسماعات', 'audio',
   'Écouteurs sans fil et enceintes Bluetooth.', 'سماعات أذن لاسلكية ومكبرات صوت.', '/demo/ecouteurs-sans-fil.jpg', 1, true),
  (md5('cat-montres-accessoires')::uuid, md5('cat-electronique')::uuid, 'Montres Connectées', 'ساعات ذكية', 'montres-accessoires',
   'Montres connectées étanches et bracelets sport.', 'ساعات ذكية مقاومة للماء وأساور لياقة.', '/demo/montre-connectee.jpg', 2, true),
  (md5('cat-telephones-tablettes')::uuid, md5('cat-electronique')::uuid, 'Smartphones & Tablettes', 'هواتف وأجهزة لوحية', 'smartphones-tablettes',
   'Smartphones et tablettes multimédias.', 'هواتف ذكية وأجهزة لوحية.', '/demo/chargeur-rapide.jpg', 3, true),
  (md5('cat-accessoires-charge')::uuid, md5('cat-electronique')::uuid, 'Chargeurs & Câbles', 'شواحن وكابلات', 'chargeurs-cables',
   'Chargeurs ultra-rapides 30W et câbles renforcés.', 'شواحن سريعة وكابلات متينة.', '/demo/chargeur-rapide.jpg', 4, true),
  (md5('cat-gaming')::uuid, md5('cat-electronique')::uuid, 'Gaming & Jeux vidéo', 'ألعاب الفيديو وملحقاتها', 'gaming',
   'Accessoires gaming, manettes et claviers mécaniques.', 'إكسسوارات ألعاب ولوحات مفاتيح ميكانيكية.', '/demo/enceinte-bluetooth.jpg', 5, true),

  -- Maison & Cuisine
  (md5('cat-cuisine')::uuid, md5('cat-maison-cuisine')::uuid, 'Cuisine & Arts de la table', 'أدوات المطبخ ومائدة الطعام', 'cuisine',
   'Ustensiles de chef, théières et vaisselle.', 'أواني طبخ وأباريق شاي فاخرة.', '/demo/theiere-ceramique.jpg', 1, true),
  (md5('cat-rangement')::uuid, md5('cat-maison-cuisine')::uuid, 'Rangement & Organisation', 'تنظيم وترتيب المنزل', 'rangement',
   'Bocaux hermétiques et boîtes de rangement.', 'برطمانات زجاجية ومنظمات للمطبخ.', '/demo/bocaux-verre.jpg', 2, true),
  (md5('cat-decoration')::uuid, md5('cat-maison-cuisine')::uuid, 'Décoration d''intérieur', 'ديكور المنزل والتحف', 'decoration-interieur',
   'Vases, tableaux et bougies parfumées.', 'تحف زينة، لوحات وشموع معطرة.', '/demo/theiere-ceramique.jpg', 3, true),
  (md5('cat-linge-maison')::uuid, md5('cat-maison-cuisine')::uuid, 'Linge de lit & Bain', 'مفروشات ومناشف', 'linge-maison',
   'Parures de lit en coton et serviettes de bain.', 'مفروشات قطنية ومناشف فاخرة.', '/demo/chemise-lin.jpg', 4, true),

  -- Beauté
  (md5('cat-soins-visage')::uuid, md5('cat-beaute')::uuid, 'Soins du Visage', 'العناية بالوجه', 'soins-visage',
   'Sérums hydratants et nettoyants naturels.', 'سيرومات ترطيب ومستحضرات تنظيف الوجه.', '/demo/huile-argan.jpg', 1, true),
  (md5('cat-soins')::uuid, md5('cat-beaute')::uuid, 'Soins du Corps & Bain', 'العناية بالجسم والاستحمام', 'soins-corps',
   'Savons noirs, gommages et huiles nourrissantes.', 'صابون أسود تقليدي ومقشرات طبيعية للجسم.', '/demo/savon-naturel.jpg', 2, true),
  (md5('cat-cheveux')::uuid, md5('cat-beaute')::uuid, 'Soins Capillaires', 'العناية بالشعر', 'soins-capillaires',
   'Shampoings doux et huiles végétales pures.', 'شامبو طبيعي وزيوت لتغذية الشعر.', '/demo/huile-argan.jpg', 3, true),
  (md5('cat-parfums')::uuid, md5('cat-beaute')::uuid, 'Parfums & Brumes', 'عطور ومعطرات', 'parfums',
   'Eaux de parfum et brumes corporelles.', 'عطور فواحة ومعطرات جسم خفيفة.', '/demo/savon-naturel.jpg', 4, true),

  -- Artisanat & Terroir
  (md5('cat-poterie-nabeul')::uuid, md5('cat-artisanat-terroir')::uuid, 'Poterie & Céramique de Nabeul', 'خزف وفخار نابل', 'poterie-ceramique',
   'Plats en terre cuite et céramiques peintes à la main.', 'فخار أصيل وأواني خزفية مرسومة يدوياً.', '/demo/theiere-ceramique.jpg', 1, true),
  (md5('cat-bois-olivier')::uuid, md5('cat-artisanat-terroir')::uuid, 'Bois d''Olivier sculpté', 'خشب الزيتون المنحوت', 'bois-olivier',
   'Ustensiles artisanaux en bois d''olivier tunisien.', 'تحف وأواني منحوتة من خشب الزيتون.', '/demo/bocaux-verre.jpg', 2, true),
  (md5('cat-tapis-margoum')::uuid, md5('cat-artisanat-terroir')::uuid, 'Tapis & Margoum de Kairouan', 'زرابي ومرقوم القيروان', 'tapis-margoum',
   'Tapis berbères et margoums traditionnels.', 'زرابي من الصوف الطبيعي ومرقوم يدوي.', '/demo/chemise-lin.jpg', 3, true),
  (md5('cat-terroir-tunisien')::uuid, md5('cat-artisanat-terroir')::uuid, 'Produits du Terroir & Huile d''Olive', 'زيت زيتون ومؤونة تونسية', 'produits-terroir',
   'Huile d''olive extra vierge et miel naturel.', 'زيت زيتون بكر ممتاز وعسل طبيعي.', '/demo/huile-argan.jpg', 4, true),

  -- Sport
  (md5('cat-fitness-equipement')::uuid, md5('cat-sport')::uuid, 'Équipements de Musculation', 'معدات وأوزان رياضية', 'musculation-fitness',
   'Haltères, élastiques et tapis de sol.', 'أثقال وأحبال مقاومة للتمارين الرياضية.', '/demo/montre-connectee.jpg', 1, true),
  (md5('cat-sport-textile')::uuid, md5('cat-sport')::uuid, 'Vêtements & Baskets de Sport', 'أزياء رياضية وأحذية تمرين', 'textile-sport',
   'Tenues respirantes et baskets de fitness.', 'ملابس رياضية خفيفة وأحذية تدريب مريحة.', '/demo/tshirt-coton-bio.jpg', 2, true),
  (md5('cat-camping-outdoor')::uuid, md5('cat-sport')::uuid, 'Camping & Randonnée', 'تخييم ورحلات برية', 'camping-randonnee',
   'Sacs de couchage, tentes et gourdes isothermes.', 'معدات تخييم، خيام وقوارير حافظة للحرارة.', '/demo/enceinte-bluetooth.jpg', 3, true),

  -- Bébés & Enfants
  (md5('cat-mode-bebe')::uuid, md5('cat-bebe-enfants')::uuid, 'Vêtements Bébé & Enfant', 'ملابس الرضع والأطفال', 'mode-bebe-enfant',
   'Bodys en coton doux et pyjamas confortables.', 'ملابس قطنية مريحة للمواليد والأطفال.', '/demo/tshirt-coton-bio.jpg', 1, true),
  (md5('cat-jouets-eveil')::uuid, md5('cat-bebe-enfants')::uuid, 'Jeux & Jouets d''éveil', 'ألعاب تعليمية وترفيهية', 'jouets-eveil',
   'Jeux éducatifs, peluches et puzzles en bois.', 'ألعاب مونتيسوري تنمي مهارات الطفل.', '/demo/bocaux-verre.jpg', 2, true),

  -- Livres & Culture
  (md5('cat-litterature')::uuid, md5('cat-livres-culture')::uuid, 'Romans & Littérature', 'روايات وأدب', 'romans-litterature',
   'Romans contemporains et classiques littéraires.', 'أشهر الروايات والكتب الأدبية العربية والعالمية.', '/demo/theiere-ceramique.jpg', 1, true),
  (md5('cat-papeterie')::uuid, md5('cat-livres-culture')::uuid, 'Carnets & Fournitures de Bureau', 'أجندات ومستلزمات مكتبية', 'papeterie-bureau',
   'Agendas annuels, carnets et stylos de calligraphie.', 'أجندات سنوية راقية ودفاتر ملاحظات ممتازة.', '/demo/bocaux-verre.jpg', 2, true)
on conflict (id) do update set
  name_fr = excluded.name_fr,
  name_ar = excluded.name_ar,
  description_fr = excluded.description_fr,
  description_ar = excluded.description_ar,
  display_order = excluded.display_order;

-- ===== 0017_clothing_storefront.sql =====
-- Narrow the public storefront to its clothing collection.
update public.categories
set is_active = slug in ('mode', 't-shirts-sweats', 'chemises', 'robes')
where is_active is distinct from (slug in ('mode', 't-shirts-sweats', 'chemises', 'robes'));

update public.categories
set
  name_fr = 'Mode & Vêtements',
  name_ar = 'الملابس والأزياء',
  description_fr = 'Des essentiels bien coupés et des pièces faciles à porter, sélectionnés pour votre quotidien.',
  description_ar = 'قطع أساسية بتصاميم أنيقة وملابس مريحة تناسب يومك.',
  image_url = '/demo/robe-ete-fleurie.jpg'
where slug = 'mode';

update public.categories
set
  name_fr = 'T-shirts & Sweats',
  name_ar = 'تي شيرت وسويت شيرت',
  description_fr = 'Des essentiels en coton doux et des sweats confortables.',
  description_ar = 'قطع قطنية أساسية وسويت شيرت مريح.'
where slug = 't-shirts-sweats';

update public.categories
set
  name_fr = 'Chemises',
  name_ar = 'قمصان',
  description_fr = 'Chemises légères et hauts faciles à associer.',
  description_ar = 'قمصان خفيفة وقطع علوية سهلة التنسيق.',
  image_url = '/demo/chemise-lin.jpg'
where slug = 'chemises';

update public.categories
set
  name_fr = 'Robes & Jupes',
  name_ar = 'فساتين وتنانير',
  description_fr = 'Des silhouettes fluides pour les beaux jours et les sorties.',
  description_ar = 'إطلالات مريحة وأنيقة للأيام الجميلة والمناسبات.',
  image_url = '/demo/robe-ete-fleurie.jpg'
where slug = 'robes';

update public.products
set status = 'archived', updated_at = now()
where status = 'published'
  and category_id not in (
    select id
    from public.categories
    where slug in ('mode', 't-shirts-sweats', 'chemises', 'robes')
  );

-- ===== 0018_maison_noura_catalog.sql =====
-- Replace legacy marketplace demo content with the Maison Noura clothing catalog.

create or replace function public.reset_storefront_for_clothing()
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  delete from public.cash_collections;
  delete from public.return_items;
  delete from public.return_status_history;
  delete from public.seller_return_notes;
  delete from public.returns;
  delete from public.seller_settlement_items;
  delete from public.seller_settlement_payments;
  delete from public.seller_settlements;
  delete from public.seller_order_status_history;
  delete from public.seller_order_groups;
  delete from public.finance_entries;
  delete from public.order_items;
  delete from public.order_status_history;
  delete from public.order_notes;
  delete from public.orders;
  delete from public.reviews;
  delete from public.notifications;
  delete from public.addresses;
  delete from public.inventory_movements;
  delete from public.listing_moderation_history;
  delete from public.token_transactions;
  delete from public.token_balances;
  delete from public.seller_applications;
  delete from public.seller_status_history;
  delete from public.seller_application_fields;
  delete from public.seller_commission_settings where seller_id is not null;
  delete from public.product_attribute_values;
  delete from public.variant_attribute_values;
  delete from public.product_private;
  delete from public.product_images;
  delete from public.products;
  delete from public.seller_profiles;
  delete from public.promotions;
  delete from public.description_templates;
  update public.categories set parent_id = null where parent_id is not null;
  delete from public.categories;
  delete from public.profiles p
  where not exists (
    select 1
    from public.user_roles r
    where r.user_id = p.id and r.role in ('admin', 'staff')
  );
  delete from auth.users u
  where not exists (
    select 1
    from public.user_roles r
    where r.user_id = u.id and r.role in ('admin', 'staff')
  );
  delete from public.audit_logs;

  insert into public.store_settings (
    id, store_name, currency, delivery_fee, free_delivery_threshold,
    support_phone, support_email, default_low_stock_threshold, return_window_days,
    delivery_cities, announcement_fr, announcement_ar,
    default_commission_pct, commission_fixed_fee, reapprove_seller_edits,
    condition_options, seller_terms_fr, seller_terms_ar
  ) values (
    true, 'Maison Noura', 'TND', 8, 220,
    '+216 70 000 021', 'bonjour@maisonnoura.tn', 5, 14,
    array['Tunis','Ariana','Ben Arous','Manouba','Nabeul','Zaghouan','Bizerte','Béja','Jendouba','Le Kef','Siliana','Sousse','Monastir','Mahdia','Sfax','Kairouan','Kasserine','Sidi Bouzid','Gabès','Médenine','Tataouine','Gafsa','Tozeur','Kébili'],
    'Livraison offerte dès 220 DT — paiement à la livraison',
    'توصيل مجاني ابتداءً من 220 د.ت — الدفع عند الاستلام',
    0, 0, true, array['new'],
    'Une sélection de vêtements neufs, pensés pour durer.',
    'ملابس جديدة مختارة بعناية لتدوم طويلاً.'
  )
  on conflict (id) do update set
    store_name = excluded.store_name,
    currency = excluded.currency,
    delivery_fee = excluded.delivery_fee,
    free_delivery_threshold = excluded.free_delivery_threshold,
    support_phone = excluded.support_phone,
    support_email = excluded.support_email,
    default_low_stock_threshold = excluded.default_low_stock_threshold,
    return_window_days = excluded.return_window_days,
    delivery_cities = excluded.delivery_cities,
    announcement_fr = excluded.announcement_fr,
    announcement_ar = excluded.announcement_ar,
    default_commission_pct = excluded.default_commission_pct,
    commission_fixed_fee = excluded.commission_fixed_fee,
    reapprove_seller_edits = excluded.reapprove_seller_edits,
    condition_options = excluded.condition_options,
    seller_terms_fr = excluded.seller_terms_fr,
    seller_terms_ar = excluded.seller_terms_ar;

  update public.seller_commission_settings
  set commission_pct = 0, fixed_fee = 0, note = 'Configuration Maison Noura', created_by = null
  where seller_id is null;
  insert into public.seller_commission_settings (seller_id, commission_pct, fixed_fee, note)
  select null, 0, 0, 'Configuration Maison Noura'
  where not exists (
    select 1 from public.seller_commission_settings where seller_id is null
  );
end
$$;

revoke all on function public.reset_storefront_for_clothing() from public, anon, authenticated;
select public.reset_storefront_for_clothing();
drop function public.reset_storefront_for_clothing();
alter sequence public.order_ref_seq restart with 1001;
alter sequence public.return_ref_seq restart with 101;

insert into public.categories (
  id, parent_id, name_fr, name_ar, slug, description_fr, description_ar,
  image_url, display_order, is_active, allows_condition
) values
  (md5('cat-femme')::uuid, null, 'Femme', 'المرأة', 'femme',
   'Des silhouettes lumineuses, des matières naturelles et des coupes faciles à vivre.',
   'إطلالات مشرقة وخامات طبيعية وقصات مريحة لكل يوم.',
   '/demo/robe-ete-fleurie.jpg', 1, true, false),
  (md5('cat-homme')::uuid, null, 'Homme', 'الرجل', 'homme',
   'Des essentiels bien coupés pour une allure simple et affirmée.',
   'قطع أساسية بقصات متقنة وأناقة بسيطة وواثقة.',
   '/demo/chemise-lin.jpg', 2, true, false),
  (md5('cat-essentiels')::uuid, null, 'Essentiels', 'الأساسيات', 'essentiels',
   'Les pièces indispensables du vestiaire, choisies pour leur confort et leur tenue.',
   'قطع لا غنى عنها في خزانة الملابس، مختارة لراحتها وجودتها.',
   '/demo/tshirt-coton-bio.jpg', 3, true, false),
  (md5('cat-robes')::uuid, md5('cat-femme')::uuid, 'Robes', 'فساتين', 'robes',
   'Robes fluides et féminines, pensées pour les journées ensoleillées.',
   'فساتين انسيابية وأنثوية لأيام مشمسة.',
   '/demo/robe-ete-fleurie.jpg', 1, true, false),
  (md5('cat-chemises-femme')::uuid, md5('cat-femme')::uuid, 'Chemises & blouses', 'قمصان وبلوزات', 'chemises-femme',
   'Des chemises légères et des blouses aux détails délicats.',
   'قمصان خفيفة وبلوزات بتفاصيل أنيقة.',
   '/demo/chemise-lin.jpg', 2, true, false),
  (md5('cat-manteaux-femme')::uuid, md5('cat-femme')::uuid, 'Vestes & superpositions', 'سترات وقطع متعددة الطبقات', 'vestes-femme',
   'Des couches faciles à porter du matin au soir.',
   'قطع عملية يمكن ارتداؤها طوال اليوم.',
   '/demo/sweat-capuche.jpg', 3, true, false),
  (md5('cat-chemises-homme')::uuid, md5('cat-homme')::uuid, 'Chemises', 'قمصان', 'chemises-homme',
   'Des chemises respirantes aux lignes épurées.',
   'قمصان خفيفة بتصاميم أنيقة.',
   '/demo/chemise-lin.jpg', 1, true, false),
  (md5('cat-manteaux-homme')::uuid, md5('cat-homme')::uuid, 'Vestes & molleton', 'سترات وملابس قطنية', 'vestes-homme',
   'Des pièces confortables pour les journées plus fraîches.',
   'قطع مريحة للأيام الباردة.',
   '/demo/sweat-capuche.jpg', 2, true, false),
  (md5('cat-t-shirts-sweats')::uuid, md5('cat-essentiels')::uuid, 'T-shirts & sweats', 'تي شيرت وسويت شيرت', 't-shirts-sweats',
   'Des essentiels en coton doux et des sweats confortables.',
   'قطع قطنية أساسية وسويت شيرت مريح.',
   '/demo/tshirt-coton-bio.jpg', 1, true, false)
on conflict (id) do update set
  parent_id = excluded.parent_id,
  name_fr = excluded.name_fr,
  name_ar = excluded.name_ar,
  slug = excluded.slug,
  description_fr = excluded.description_fr,
  description_ar = excluded.description_ar,
  image_url = excluded.image_url,
  display_order = excluded.display_order,
  is_active = excluded.is_active,
  allows_condition = excluded.allows_condition;

insert into public.category_attributes (
  id, category_id, code, name_fr, name_ar, type, unit, is_required,
  is_filterable, is_searchable, is_variant, display_order
) values
  (md5('att-femme-taille')::uuid, md5('cat-femme')::uuid, 'taille', 'Taille', 'المقاس', 'dropdown', null, false, true, false, true, 1),
  (md5('att-femme-couleur')::uuid, md5('cat-femme')::uuid, 'couleur', 'Couleur', 'اللون', 'color', null, false, true, true, true, 2),
  (md5('att-femme-matiere')::uuid, md5('cat-femme')::uuid, 'matiere', 'Matière', 'الخامة', 'text', null, false, false, true, false, 3),
  (md5('att-femme-entretien')::uuid, md5('cat-femme')::uuid, 'entretien', 'Entretien', 'العناية', 'text', null, false, false, false, false, 4),
  (md5('att-homme-taille')::uuid, md5('cat-homme')::uuid, 'taille', 'Taille', 'المقاس', 'dropdown', null, false, true, false, true, 1),
  (md5('att-homme-couleur')::uuid, md5('cat-homme')::uuid, 'couleur', 'Couleur', 'اللون', 'color', null, false, true, true, true, 2),
  (md5('att-homme-matiere')::uuid, md5('cat-homme')::uuid, 'matiere', 'Matière', 'الخامة', 'text', null, false, false, true, false, 3),
  (md5('att-homme-entretien')::uuid, md5('cat-homme')::uuid, 'entretien', 'Entretien', 'العناية', 'text', null, false, false, false, false, 4),
  (md5('att-essentiels-taille')::uuid, md5('cat-essentiels')::uuid, 'taille', 'Taille', 'المقاس', 'dropdown', null, false, true, false, true, 1),
  (md5('att-essentiels-couleur')::uuid, md5('cat-essentiels')::uuid, 'couleur', 'Couleur', 'اللون', 'color', null, false, true, true, true, 2),
  (md5('att-essentiels-matiere')::uuid, md5('cat-essentiels')::uuid, 'matiere', 'Matière', 'الخامة', 'text', null, false, false, true, false, 3),
  (md5('att-essentiels-entretien')::uuid, md5('cat-essentiels')::uuid, 'entretien', 'Entretien', 'العناية', 'text', null, false, false, false, false, 4);

insert into public.category_attribute_options (
  id, attribute_id, value, label_fr, label_ar, color_hex, display_order
)
select
  md5('opt-' || roots.slug || '-taille-' || sizes.value)::uuid,
  md5('att-' || roots.slug || '-taille')::uuid,
  sizes.value, sizes.value, sizes.value, null, sizes.position
from (values ('femme'), ('homme'), ('essentiels')) as roots(slug)
cross join (values ('XS', 1), ('S', 2), ('M', 3), ('L', 4), ('XL', 5)) as sizes(value, position)
union all
select
  md5('opt-' || roots.slug || '-couleur-' || colors.value)::uuid,
  md5('att-' || roots.slug || '-couleur')::uuid,
  colors.value, colors.label_fr, colors.label_ar, colors.color_hex, colors.position
from (values ('femme'), ('homme'), ('essentiels')) as roots(slug)
cross join (values
  ('ecru', 'Écru', 'عاجي', '#E9E0D2', 1),
  ('noir', 'Noir', 'أسود', '#252321', 2),
  ('sauge', 'Vert sauge', 'أخضر مريمي', '#9BA58D', 3),
  ('sable', 'Sable', 'رملي', '#C9B89F', 4),
  ('bleu-ciel', 'Bleu ciel', 'أزرق سماوي', '#A9C6D8', 5),
  ('terracotta', 'Terracotta', 'طوبي', '#B66B54', 6),
  ('olive', 'Olive', 'زيتوني', '#737A55', 7)
) as colors(value, label_fr, label_ar, color_hex, position);

insert into public.products (
  id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
  brand, model, price, promo_price, status, has_variants, is_featured, published_at
) values
  (
    md5('product-tshirt-coton-bio')::uuid, md5('cat-t-shirts-sweats')::uuid,
    'T-shirt signature en coton peigné', 'تي شيرت أساسي من القطن الممشط',
    'tshirt-coton-bio', 'MN-TEE-001',
    'La pièce essentielle du quotidien. Une coupe nette, un coton peigné doux et une tenue pensée pour durer.\n\n• 100 % coton peigné\n• Jersey doux de 180 g/m²\n• Fabriqué en Tunisie',
    'قطعة أساسية لكل يوم. قصة أنيقة وقطن ممشط ناعم وجودة تدوم طويلاً.\n\n• قطن ممشط 100٪\n• جيرسي ناعم بوزن 180 غ/م²\n• صنع في تونس',
    'Maison Noura', 'Essentiel 01', 49.900, null, 'published', true, true, now()
  ),
  (
    md5('product-sweat-capuche-molleton')::uuid, md5('cat-manteaux-homme')::uuid,
    'Sweat à capuche en molleton', 'سويت شيرت بقبعة من القطن المبطن',
    'sweat-capuche-molleton', 'MN-SWT-002',
    'Un molleton dense et doux pour les matins frais. Sa coupe légèrement ample se porte facilement en superposition.\n\n• 80 % coton, 20 % polyester recyclé\n• Intérieur brossé\n• Poche kangourou et capuche doublée',
    'قطن مبطن ناعم للأيام الباردة. قصة مريحة يسهل تنسيقها مع طبقات أخرى.\n\n• 80٪ قطن و20٪ بوليستر معاد تدويره\n• بطانة داخلية ناعمة\n• جيب أمامي وقبعة مبطنة',
    'Maison Noura', 'Molleton 02', 98.000, null, 'published', true, true, now()
  ),
  (
    md5('product-chemise-lin')::uuid, md5('cat-chemises-homme')::uuid,
    'Chemise droite en lin lavé', 'قميص بقصة مستقيمة من الكتان المغسول',
    'chemise-lin', 'MN-LIN-003',
    'Une chemise aérée au tombé naturel, confectionnée dans un lin lavé agréable sur la peau.\n\n• 100 % lin\n• Coupe droite et poche poitrine\n• Boutons effet nacre',
    'قميص خفيف بانسدال طبيعي، مصنوع من كتان مغسول ومريح على البشرة.\n\n• كتان 100٪\n• قصة مستقيمة وجيب على الصدر\n• أزرار بلمعة لؤلؤية',
    'Maison Noura', 'Lin 03', 129.000, null, 'published', true, true, now()
  ),
  (
    md5('product-robe-ete-fleurie')::uuid, md5('cat-robes')::uuid,
    'Robe midi Jardin d’été', 'فستان جاردان ميدي للصيف',
    'robe-ete-fleurie', 'MN-ROB-004',
    'Une robe midi fluide aux notes végétales, avec une taille souple et une jupe qui accompagne le mouvement.\n\n• Viscose légère certifiée\n• Manches courtes et taille ajustable\n• Longueur midi',
    'فستان ميدي انسيابي بنقوش نباتية، خصر مريح وتنورة تتحرك بنعومة.\n\n• فسكوز خفيف معتمد\n• أكمام قصيرة وخصر قابل للتعديل\n• طول ميدي',
    'Maison Noura', 'Jardin 04', 149.000, 129.000, 'published', true, true, now()
  );

insert into public.product_private (product_id, purchase_price, internal_notes)
values
  (md5('product-tshirt-coton-bio')::uuid, 18.000, 'Coût de production Maison Noura'),
  (md5('product-sweat-capuche-molleton')::uuid, 42.000, 'Coût de production Maison Noura'),
  (md5('product-chemise-lin')::uuid, 55.000, 'Coût de production Maison Noura'),
  (md5('product-robe-ete-fleurie')::uuid, 64.000, 'Coût de production Maison Noura');

insert into public.product_images (product_id, url, alt, position)
values
  (md5('product-tshirt-coton-bio')::uuid, '/demo/tshirt-coton-bio.jpg', 'T-shirt signature Maison Noura', 0),
  (md5('product-sweat-capuche-molleton')::uuid, '/demo/sweat-capuche.jpg', 'Sweat à capuche Maison Noura', 0),
  (md5('product-chemise-lin')::uuid, '/demo/chemise-lin.jpg', 'Chemise en lin Maison Noura', 0),
  (md5('product-robe-ete-fleurie')::uuid, '/demo/robe-ete-fleurie.jpg', 'Robe midi Maison Noura', 0);

insert into public.product_attribute_values (product_id, attribute_id, value_text)
values
  (md5('product-tshirt-coton-bio')::uuid, md5('att-essentiels-matiere')::uuid, '100 % coton peigné'),
  (md5('product-tshirt-coton-bio')::uuid, md5('att-essentiels-entretien')::uuid, 'Lavage en machine à 30 °C'),
  (md5('product-sweat-capuche-molleton')::uuid, md5('att-homme-matiere')::uuid, '80 % coton, 20 % polyester recyclé'),
  (md5('product-sweat-capuche-molleton')::uuid, md5('att-homme-entretien')::uuid, 'Lavage en machine à 30 °C, sur l’envers'),
  (md5('product-chemise-lin')::uuid, md5('att-homme-matiere')::uuid, '100 % lin lavé'),
  (md5('product-chemise-lin')::uuid, md5('att-homme-entretien')::uuid, 'Lavage délicat à 30 °C'),
  (md5('product-robe-ete-fleurie')::uuid, md5('att-femme-matiere')::uuid, '100 % viscose'),
  (md5('product-robe-ete-fleurie')::uuid, md5('att-femme-entretien')::uuid, 'Lavage délicat à 30 °C');

do $seed$
declare
  p record;
  v_size text;
  v_color text;
  v_size_attribute uuid;
  v_color_attribute uuid;
  v_size_option uuid;
  v_color_option uuid;
  v_variant_id uuid;
  v_sku text;
  v_default boolean;
  v_position int;
begin
  for p in
    select * from (values
      ('tshirt-coton-bio', 'essentiels', array['S','M','L','XL']::text[], array['ecru','noir']::text[], 14),
      ('sweat-capuche-molleton', 'homme', array['M','L','XL']::text[], array['sauge','noir']::text[], 8),
      ('chemise-lin', 'homme', array['S','M','L','XL']::text[], array['sable','bleu-ciel']::text[], 10),
      ('robe-ete-fleurie', 'femme', array['XS','S','M','L']::text[], array['terracotta','olive']::text[], 7)
    ) as specs(slug, root_slug, sizes, colors, stock)
  loop
    v_size_attribute := md5('att-' || p.root_slug || '-taille')::uuid;
    v_color_attribute := md5('att-' || p.root_slug || '-couleur')::uuid;
    v_default := true;
    v_position := 1;

    foreach v_size in array p.sizes loop
      select id into v_size_option
      from public.category_attribute_options
      where attribute_id = v_size_attribute and value = v_size;

      foreach v_color in array p.colors loop
        select id into v_color_option
        from public.category_attribute_options
        where attribute_id = v_color_attribute and value = v_color;

        v_variant_id := md5('variant-' || p.slug || '-' || v_size || '-' || v_color)::uuid;
        v_sku := 'MN-' || upper(regexp_replace(p.slug, '-', '', 'g')) || '-' || v_size || '-' || upper(v_color);

        insert into public.product_variants (
          id, product_id, sku, price, promo_price, is_active, is_default, position
        )
        select
          v_variant_id, id, v_sku, price, promo_price, true, v_default, v_position
        from public.products
        where slug = p.slug;

        insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
        values
          (v_variant_id, v_size_attribute, v_size_option),
          (v_variant_id, v_color_attribute, v_color_option);

        perform public._move_stock(
          v_variant_id, null, 'available', p.stock, 'initial',
          'Stock initial — Maison Noura', null, null, null
        );
        v_default := false;
        v_position := v_position + 1;
      end loop;
    end loop;
  end loop;
end
$seed$;

insert into public.description_templates (id, name, summary, instructions, target_length, display_order)
values
  (
    md5('template-maison-noura-fiche')::uuid,
    'Fiche mode Maison Noura',
    'Une présentation élégante, précise et bilingue des pièces du vestiaire.',
    'Rédige une fiche produit mode élégante et factuelle. Décris uniquement la matière, la coupe, les détails et l’entretien fournis. N’invente aucune certification ni promesse. Termine par une phrase concise sur la livraison en Tunisie.',
    'medium', 1
  ),
  (
    md5('template-maison-noura-courte')::uuid,
    'Description courte',
    'Deux phrases utiles pour les cartes et petits écrans.',
    'Rédige deux phrases courtes en français, avec le nom du vêtement, sa matière et son usage. Garde un ton éditorial sobre et n’ajoute aucune caractéristique qui ne figure pas dans les données.',
    'short', 2
  );

-- ===== 0019_fix_description_newlines.sql =====
-- 0018 stored descriptions with literal backslash-n sequences; turn them into real newlines.
update public.products
set description_fr = replace(description_fr, '\n', E'\n'),
    description_ar = replace(description_ar, '\n', E'\n')
where description_fr like '%\n%' or description_ar like '%\n%';

-- ===== 0020_expand_catalog_categories.sql =====
-- =========================================================
-- Expand Maison Noura beyond clothing:
--   Audio & Son, Électroménager, Maison & Déco
-- Idempotent: safe to run on top of an existing DB or in bootstrap.sql.
-- =========================================================

-- ---------- 1. NEW CATEGORIES & SUBCATEGORIES ----------
insert into public.categories (
  id, parent_id, name_fr, name_ar, slug, description_fr, description_ar,
  image_url, display_order, is_active, allows_condition
) values
  -- Root categories (display_order 4..6 after Femme, Homme, Essentiels)
  (md5('cat-audio-son')::uuid, null, 'Audio & Son', 'الصوت والسماعات', 'audio-son',
   'Casques sans fil, écouteurs et enceintes nomades au son pur et au design épuré.',
   'سماعات رأس وأذن ومكبرات صوت لاسلكية بصوت نقي وتصميم أنيق.',
   '/demo/casque-audio.jpg', 4, true, false),
  (md5('cat-electromenager')::uuid, null, 'Électroménager', 'الأجهزة المنزلية', 'electromenager',
   'Petit électroménager de cuisine et café, pensé pour allier performance et esthétique.',
   'أجهزة مطبخ وقهوة صغيرة تجمع بين الأداء العالي والتصميم الهادئ.',
   '/demo/machine-espresso.jpg', 5, true, false),
  (md5('cat-maison-deco')::uuid, null, 'Maison & Déco', 'المنزل والديكور', 'maison-deco',
   'Luminaires sans fil et arts de la table aux teintes douces pour un intérieur apaisant.',
   'إضاءة لاسلكية وأدوات مائدة بألوان هادئة لمنزل مريح وأنيق.',
   '/demo/lampe-table.jpg', 6, true, false),

  -- Audio & Son subcategories
  (md5('cat-casques-ecouteurs')::uuid, md5('cat-audio-son')::uuid, 'Casques & Écouteurs', 'سماعات الرأس والأذن', 'casques-ecouteurs',
   'Réduction de bruit active, confort longue durée et autonomie étendue.',
   'عزل نشط للضوضاء وراحة طوال اليوم وبطارية تدوم طويلاً.',
   '/demo/casque-audio.jpg', 1, true, false),
  (md5('cat-enceintes-sans-fil')::uuid, md5('cat-audio-son')::uuid, 'Enceintes sans fil', 'مكبرات صوت لاسلكية', 'enceintes-sans-fil',
   'Enceintes compactes en tissu acoustique pour la maison et vos déplacements.',
   'مكبرات صوت مدمجة بقماش صوتي أنيق للمنزل والتنقل.',
   '/demo/enceinte-bluetooth.jpg', 2, true, false),

  -- Électroménager subcategories
  (md5('cat-cafe-petit-dejeuner')::uuid, md5('cat-electromenager')::uuid, 'Café & Petit-déjeuner', 'القهوة والفطور', 'cafe-petit-dejeuner',
   'Machines espresso compactes et bouilloires de précision pour vos matins.',
   'آلات إسبريسو مدمجة وغلايات دقيقة لصباح مثالي.',
   '/demo/machine-espresso.jpg', 1, true, false),
  (md5('cat-cuisine-preparation')::uuid, md5('cat-electromenager')::uuid, 'Cuisine & Préparation', 'المطبخ والتحضير', 'cuisine-preparation',
   'Appareils malins et cuisson saine au quotidien.',
   'أجهزة ذكية لطهي صحي وسريع كل يوم.',
   '/demo/air-fryer.jpg', 2, true, false),

  -- Maison & Déco subcategories
  (md5('cat-luminaire-ambiance')::uuid, md5('cat-maison-deco')::uuid, 'Luminaire & Ambiance', 'الإضاءة والأجواء', 'luminaire-ambiance',
   'Lampes rechargeables à lumière chaude pour le salon ou la table de chevet.',
   'مصابيح قابلة للشحن بإضاءة دافئة لغرفة الجلوس أو النوم.',
   '/demo/lampe-table.jpg', 1, true, false),
  (md5('cat-arts-de-la-table')::uuid, md5('cat-maison-deco')::uuid, 'Arts de la table', 'أدوات المائدة', 'arts-de-la-table',
   'Céramiques et grès émaillés façonnés dans des teintes naturelles.',
   'أكواب وخزف بألوان طبيعية وملمس أنيق.',
   '/demo/mugs-ceramique.jpg', 2, true, false)
on conflict (id) do update set
  parent_id = excluded.parent_id,
  name_fr = excluded.name_fr,
  name_ar = excluded.name_ar,
  slug = excluded.slug,
  description_fr = excluded.description_fr,
  description_ar = excluded.description_ar,
  image_url = excluded.image_url,
  display_order = excluded.display_order,
  is_active = excluded.is_active,
  allows_condition = excluded.allows_condition;

-- ---------- 2. CATEGORY ATTRIBUTES ----------
insert into public.category_attributes (
  id, category_id, code, name_fr, name_ar, type, unit, is_required,
  is_filterable, is_searchable, is_variant, display_order
) values
  -- Audio & Son
  (md5('att-audio-son-couleur')::uuid, md5('cat-audio-son')::uuid, 'couleur', 'Couleur', 'اللون', 'color', null, false, true, true, true, 1),
  (md5('att-audio-son-autonomie')::uuid, md5('cat-audio-son')::uuid, 'autonomie', 'Autonomie', 'عمر البطارية', 'text', null, false, false, true, false, 2),
  (md5('att-audio-son-connectivite')::uuid, md5('cat-audio-son')::uuid, 'connectivite', 'Connectivité', 'الاتصال', 'text', null, false, false, true, false, 3),
  (md5('att-audio-son-garantie')::uuid, md5('cat-audio-son')::uuid, 'garantie', 'Garantie', 'الضمان', 'text', null, false, false, false, false, 4),

  -- Électroménager
  (md5('att-electromenager-couleur')::uuid, md5('cat-electromenager')::uuid, 'couleur', 'Couleur', 'اللون', 'color', null, false, true, true, true, 1),
  (md5('att-electromenager-puissance')::uuid, md5('cat-electromenager')::uuid, 'puissance', 'Puissance', 'القدرة', 'text', null, false, false, true, false, 2),
  (md5('att-electromenager-capacite')::uuid, md5('cat-electromenager')::uuid, 'capacite', 'Capacité', 'السعة', 'text', null, false, false, true, false, 3),
  (md5('att-electromenager-garantie')::uuid, md5('cat-electromenager')::uuid, 'garantie', 'Garantie', 'الضمان', 'text', null, false, false, false, false, 4),

  -- Maison & Déco
  (md5('att-maison-deco-couleur')::uuid, md5('cat-maison-deco')::uuid, 'couleur', 'Couleur', 'اللون', 'color', null, false, true, true, true, 1),
  (md5('att-maison-deco-matiere')::uuid, md5('cat-maison-deco')::uuid, 'matiere', 'Matière', 'الخامة', 'text', null, false, false, true, false, 2),
  (md5('att-maison-deco-dimensions')::uuid, md5('cat-maison-deco')::uuid, 'dimensions', 'Dimensions', 'الأبعاد', 'text', null, false, false, false, false, 3)
on conflict (id) do update set
  name_fr = excluded.name_fr,
  name_ar = excluded.name_ar,
  type = excluded.type,
  is_filterable = excluded.is_filterable,
  is_searchable = excluded.is_searchable,
  is_variant = excluded.is_variant,
  display_order = excluded.display_order;

-- ---------- 3. COLOR OPTIONS FOR NEW CATEGORIES ----------
insert into public.category_attribute_options (
  id, attribute_id, value, label_fr, label_ar, color_hex, display_order
)
select
  md5('opt-' || roots.slug || '-couleur-' || colors.value)::uuid,
  md5('att-' || roots.slug || '-couleur')::uuid,
  colors.value, colors.label_fr, colors.label_ar, colors.color_hex, colors.position
from (values ('audio-son'), ('electromenager'), ('maison-deco')) as roots(slug)
cross join (values
  ('sauge', 'Vert sauge', 'أخضر مريمي', '#9BA58D', 1),
  ('ecru', 'Écru', 'عاجي', '#E9E0D2', 2),
  ('noir', 'Noir mat', 'أسود مطفي', '#252321', 3),
  ('sable', 'Sable', 'رملي', '#C9B89F', 4),
  ('terracotta', 'Terracotta', 'طوبي', '#B66B54', 5)
) as colors(value, label_fr, label_ar, color_hex, position)
on conflict (id) do update set
  label_fr = excluded.label_fr,
  label_ar = excluded.label_ar,
  color_hex = excluded.color_hex,
  display_order = excluded.display_order;

-- ---------- 4. PRODUCTS ----------
insert into public.products (
  id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
  brand, model, price, promo_price, warranty, status, has_variants, is_featured, published_at
) values
  -- Audio & Son
  (
    md5('product-casque-aura-anc')::uuid, md5('cat-casques-ecouteurs')::uuid,
    'Casque sans fil Aura ANC', 'سماعة رأس لاسلكية أورا ANC',
    'casque-aura-anc', 'MN-AUD-001',
    E'Un casque circum-auriculaire à réduction de bruit active, habillé d’une finition mate douce et de coussinets mémoire de forme.\n\n• Réduction de bruit active (ANC) hybride\n• Autonomie jusqu’à 40 heures + charge rapide USB-C\n• Bluetooth 5.3 multipoint et mode filaire jack 3,5 mm',
    E'سماعة رأس لاسلكية بعزل نشط للضوضاء وتصميم مطفي أنيق مع وسائد مريحة للأذنين.\n\n• عزل نشط وهجين للضوضاء\n• بطارية تدوم حتى 40 ساعة مع شحن سريع USB-C\n• بلوتوث 5.3 مع دعم الاتصال بأكثر من جهاز',
    'Maison Noura Audio', 'Aura ANC', 249.000, 219.000, '2 ans', 'published', true, true, now()
  ),
  (
    md5('product-ecouteurs-nuage-buds')::uuid, md5('cat-casques-ecouteurs')::uuid,
    'Écouteurs sans fil Nuage Buds', 'سماعات أذن لاسلكية نواج بودز',
    'ecouteurs-nuage-buds', 'MN-AUD-002',
    E'Des écouteurs intra-auriculaires légers dans un boîtier galet au toucher doux, pensés pour la musique et les appels clairs au quotidien.\n\n• 30 heures d’autonomie totale avec boîtier USB-C\n• Micros antibruit ENC pour des appels nets\n• Résistance aux éclaboussures IPX4',
    E'سماعات أذن خفيفة بعلبة شحن مدمجة وملمس ناعم، مثالية للموسيقى والمكالمات اليومية.\n\n• حتى 30 ساعة تشغيل مع علبة الشحن USB-C\n• ميكروفونات واضحة لعزل الضجيج أثناء المكالمات\n• مقاومة لرذاذ الماء IPX4',
    'Maison Noura Audio', 'Nuage Buds', 139.000, null, '2 ans', 'published', true, true, now()
  ),
  (
    md5('product-enceinte-brise-mini')::uuid, md5('cat-enceintes-sans-fil')::uuid,
    'Enceinte nomade Brise Mini', 'مكبر صوت لاسلكي بريز ميني',
    'enceinte-brise-mini', 'MN-AUD-003',
    E'Une enceinte Bluetooth 360° habillée de tissu acoustique tressé et munie d’une dragonne en cuir souple pour vous accompagner partout.\n\n• Son équilibré 15 W à diffusion 360°\n• Autonomie de 18 heures sur une seule charge\n• Résistance eau et poussière IP67',
    E'مكبر صوت بلوتوث بزاوية 360 درجة مغلف بقماش صوتي أنيق وحزام حمل جلدي.\n\n• صوت متوازن بقوة 15 واط بزاوية 360 درجة\n• بطارية تدوم حتى 18 ساعة\n• مقاوم للماء والغبار بمعيار IP67',
    'Maison Noura Audio', 'Brise Mini', 169.000, null, '2 ans', 'published', true, false, now()
  ),

  -- Électroménager
  (
    md5('product-machine-espresso-barista')::uuid, md5('cat-cafe-petit-dejeuner')::uuid,
    'Machine espresso Barista Compact', 'آلة قهوة إسبريسو باريستا المدمجة',
    'machine-espresso-barista', 'MN-ELM-001',
    E'Une machine espresso 15 bars au format compact, mêlant acier brossé, finition mate écru et porte-filtre à manche en bois de chêne.\n\n• Pression 15 bars avec manomètre intégré\n• Buse vapeur orientable pour cappuccino et latte\n• Réservoir d’eau amovible 1,5 L et chauffe rapide Thermoblock',
    E'آلة إسبريسو مدمجة بقوة ضغط 15 بار، تجمع بين الفولاذ المصقول واللمسة العاجية ومقبض خشبي أنيق.\n\n• ضغط 15 بار مع مقياس حرارة وضغط مدمج\n• فوهة بخار لتحضير الكابتشينو واللاتيه\n• خزان ماء قابل للإزالة بسعة 1.5 لتر وتسخين سريع',
    'Maison Noura Cuisine', 'Barista 15', 489.000, 449.000, '2 ans', 'published', true, true, now()
  ),
  (
    md5('product-bouilloire-atelier')::uuid, md5('cat-cafe-petit-dejeuner')::uuid,
    'Bouilloire col de cygne Atelier', 'غلاية كهربائية بعنق منحني أتيليه',
    'bouilloire-atelier', 'MN-ELM-002',
    E'Une bouilloire électrique en acier inoxydable mat avec bec col de cygne pour un versement précis du café filtre et des infusions.\n\n• Puissance 1200 W à ébullition rapide\n• Poignée ergonomique en bois clair et base pivotante 360°\n• Arrêt automatique et protection anti-chauffe à sec',
    E'غلاية كهربائية من الفولاذ المطفي بفوهة دقيقة مثالية للقهوة المختصة والشاي.\n\n• قدرة 1200 واط للغليان السريع\n• مقبض خشبي مريح وقاعدة دوارة 360 درجة\n• إيقاف تلقائي وحماية من التشغيل الجاف',
    'Maison Noura Cuisine', 'Atelier 0.9L', 145.000, null, '2 ans', 'published', true, false, now()
  ),
  (
    md5('product-friteuse-airpure')::uuid, md5('cat-cuisine-preparation')::uuid,
    'Friteuse sans huile AirPure 4,5 L', 'قلاية هوائية بدون زيت إير بيور 4.5 لتر',
    'friteuse-airpure', 'MN-ELM-003',
    E'Une friteuse à air chaud silencieuse et minimaliste pour cuisiner croustillant avec jusqu’à 85 % de matières grasses en moins.\n\n• Cuve familiale 4,5 L antiadhésive compatible lave-vaisselle\n• Thermostat réglable de 80 °C à 200 °C et minuterie 60 min\n• Puissance 1500 W à circulation d’air rapide',
    E'قلاية هوائية بتصميم هادئ لطهي مقرمش وصحي بدهون أقل حتى 85٪.\n\n• سلة عائلية بسعة 4.5 لتر مانعة للالتصاق وسهلة التنظيف\n• تحكم بالحرارة من 80 إلى 200 درجة ومؤقت 60 دقيقة\n• قدرة 1500 واط لتوزيع سريع ومتساوٍ للحرارة',
    'Maison Noura Cuisine', 'AirPure 4.5', 299.000, 269.000, '2 ans', 'published', true, true, now()
  ),

  -- Maison & Déco
  (
    md5('product-lampe-table-halo')::uuid, md5('cat-luminaire-ambiance')::uuid,
    'Lampe de table Halo sans fil', 'مصباح طاولة لاسلكي هالو',
    'lampe-table-halo', 'MN-DEC-001',
    E'Une lampe dôme rechargeable en métal mat qui diffuse une lumière chaude tamisée sur trois niveaux d’intensité.\n\n• Variateur tactile 3 intensités (lumière chaude 2700 K)\n• Jusqu’à 24 heures d’éclairage sans fil — recharge USB-C\n• Corps en aluminium thermolaqué vert sauge ou écru',
    E'مصباح طاولة لاسلكي قابل للشحن من المعدن المطفي بإضاءة دافئة ومريحة بثلاث درجات.\n\n• تحكم باللمس بـ3 مستويات إضاءة دافئة\n• حتى 24 ساعة إضاءة لاسلكية وشحن USB-C\n• هيكل ألمنيوم مطلي بألوان هادئة',
    'Maison Noura Maison', 'Halo LED', 119.000, null, '1 an', 'published', true, true, now()
  ),
  (
    md5('product-duo-mugs-gres')::uuid, md5('cat-arts-de-la-table')::uuid,
    'Duo de mugs en grès mat', 'طقم كوبين من الخزف المطفي',
    'duo-mugs-gres', 'MN-DEC-002',
    E'Un duo de tasses en grès épais à base brute non émaillée, pensé pour le café du matin comme pour les thés d’après-midi.\n\n• Contenance 320 ml par mug (lot de 2)\n• Grès haute température résistant au lave-vaisselle et micro-ondes\n• Émail mat moucheté ou uni aux teintes douces',
    E'طقم من كوبين مصنوعين من الخزف المتين بقاعدة طينية طبيعية، مثالي للقهوة والشاي.\n\n• سعة 320 مل لكل كوب (طقم من قطعتين)\n• آمن لغسالة الصحون والميكروويف\n• طلاء مطفي بألوان طبيعية دافئة',
    'Maison Noura Maison', 'Grès Duo', 54.000, null, null, 'published', true, false, now()
  )
on conflict (id) do update set
  category_id = excluded.category_id,
  name_fr = excluded.name_fr,
  name_ar = excluded.name_ar,
  slug = excluded.slug,
  sku = excluded.sku,
  description_fr = excluded.description_fr,
  description_ar = excluded.description_ar,
  brand = excluded.brand,
  model = excluded.model,
  price = excluded.price,
  promo_price = excluded.promo_price,
  warranty = excluded.warranty,
  status = excluded.status,
  has_variants = excluded.has_variants,
  is_featured = excluded.is_featured;

-- ---------- 5. PURCHASE COSTS (ADMIN-ONLY) ----------
insert into public.product_private (product_id, purchase_price, internal_notes)
values
  (md5('product-casque-aura-anc')::uuid, 125.000, 'Approvisionnement Maison Noura Audio'),
  (md5('product-ecouteurs-nuage-buds')::uuid, 62.000, 'Approvisionnement Maison Noura Audio'),
  (md5('product-enceinte-brise-mini')::uuid, 78.000, 'Approvisionnement Maison Noura Audio'),
  (md5('product-machine-espresso-barista')::uuid, 265.000, 'Approvisionnement Maison Noura Cuisine'),
  (md5('product-bouilloire-atelier')::uuid, 68.000, 'Approvisionnement Maison Noura Cuisine'),
  (md5('product-friteuse-airpure')::uuid, 152.000, 'Approvisionnement Maison Noura Cuisine'),
  (md5('product-lampe-table-halo')::uuid, 52.000, 'Approvisionnement Maison Noura Maison'),
  (md5('product-duo-mugs-gres')::uuid, 22.000, 'Approvisionnement Maison Noura Maison')
on conflict (product_id) do update set
  purchase_price = excluded.purchase_price,
  internal_notes = excluded.internal_notes;

-- ---------- 6. PRODUCT IMAGES ----------
insert into public.product_images (id, product_id, url, alt, position)
values
  (md5('img-casque-aura-anc')::uuid, md5('product-casque-aura-anc')::uuid, '/demo/casque-audio.jpg', 'Casque sans fil Aura ANC Maison Noura', 0),
  (md5('img-ecouteurs-nuage-buds')::uuid, md5('product-ecouteurs-nuage-buds')::uuid, '/demo/ecouteurs-sans-fil.jpg', 'Écouteurs sans fil Nuage Buds Maison Noura', 0),
  (md5('img-enceinte-brise-mini')::uuid, md5('product-enceinte-brise-mini')::uuid, '/demo/enceinte-bluetooth.jpg', 'Enceinte nomade Brise Mini Maison Noura', 0),
  (md5('img-machine-espresso-barista')::uuid, md5('product-machine-espresso-barista')::uuid, '/demo/machine-espresso.jpg', 'Machine espresso Barista Compact Maison Noura', 0),
  (md5('img-bouilloire-atelier')::uuid, md5('product-bouilloire-atelier')::uuid, '/demo/bouilloire-electrique.jpg', 'Bouilloire col de cygne Atelier Maison Noura', 0),
  (md5('img-friteuse-airpure')::uuid, md5('product-friteuse-airpure')::uuid, '/demo/air-fryer.jpg', 'Friteuse sans huile AirPure Maison Noura', 0),
  (md5('img-lampe-table-halo')::uuid, md5('product-lampe-table-halo')::uuid, '/demo/lampe-table.jpg', 'Lampe de table Halo sans fil Maison Noura', 0),
  (md5('img-duo-mugs-gres')::uuid, md5('product-duo-mugs-gres')::uuid, '/demo/mugs-ceramique.jpg', 'Duo de mugs en grès mat Maison Noura', 0)
on conflict (id) do update set
  url = excluded.url,
  alt = excluded.alt,
  position = excluded.position;

-- ---------- 7. PRODUCT ATTRIBUTE VALUES (SPECS) ----------
insert into public.product_attribute_values (id, product_id, attribute_id, value_text)
values
  -- Audio & Son
  (md5('pav-casque-aura-anc-autonomie')::uuid, md5('product-casque-aura-anc')::uuid, md5('att-audio-son-autonomie')::uuid, 'Jusqu’à 40 h (ANC actif : 30 h)'),
  (md5('pav-casque-aura-anc-connectivite')::uuid, md5('product-casque-aura-anc')::uuid, md5('att-audio-son-connectivite')::uuid, 'Bluetooth 5.3, USB-C, Jack 3,5 mm'),
  (md5('pav-casque-aura-anc-garantie')::uuid, md5('product-casque-aura-anc')::uuid, md5('att-audio-son-garantie')::uuid, '2 ans'),

  (md5('pav-ecouteurs-nuage-buds-autonomie')::uuid, md5('product-ecouteurs-nuage-buds')::uuid, md5('att-audio-son-autonomie')::uuid, '7 h + 23 h via boîtier (30 h total)'),
  (md5('pav-ecouteurs-nuage-buds-connectivite')::uuid, md5('product-ecouteurs-nuage-buds')::uuid, md5('att-audio-son-connectivite')::uuid, 'Bluetooth 5.3 & USB-C'),
  (md5('pav-ecouteurs-nuage-buds-garantie')::uuid, md5('product-ecouteurs-nuage-buds')::uuid, md5('att-audio-son-garantie')::uuid, '2 ans'),

  (md5('pav-enceinte-brise-mini-autonomie')::uuid, md5('product-enceinte-brise-mini')::uuid, md5('att-audio-son-autonomie')::uuid, '18 heures'),
  (md5('pav-enceinte-brise-mini-connectivite')::uuid, md5('product-enceinte-brise-mini')::uuid, md5('att-audio-son-connectivite')::uuid, 'Bluetooth 5.3, appairage stéréo TWS'),
  (md5('pav-enceinte-brise-mini-garantie')::uuid, md5('product-enceinte-brise-mini')::uuid, md5('att-audio-son-garantie')::uuid, '2 ans'),

  -- Électroménager
  (md5('pav-machine-espresso-barista-puissance')::uuid, md5('product-machine-espresso-barista')::uuid, md5('att-electromenager-puissance')::uuid, '1350 W — Pression 15 bars'),
  (md5('pav-machine-espresso-barista-capacite')::uuid, md5('product-machine-espresso-barista')::uuid, md5('att-electromenager-capacite')::uuid, 'Réservoir amovible 1,5 L'),
  (md5('pav-machine-espresso-barista-garantie')::uuid, md5('product-machine-espresso-barista')::uuid, md5('att-electromenager-garantie')::uuid, '2 ans'),

  (md5('pav-bouilloire-atelier-puissance')::uuid, md5('product-bouilloire-atelier')::uuid, md5('att-electromenager-puissance')::uuid, '1200 W'),
  (md5('pav-bouilloire-atelier-capacite')::uuid, md5('product-bouilloire-atelier')::uuid, md5('att-electromenager-capacite')::uuid, '0,9 L — Bec col de cygne'),
  (md5('pav-bouilloire-atelier-garantie')::uuid, md5('product-bouilloire-atelier')::uuid, md5('att-electromenager-garantie')::uuid, '2 ans'),

  (md5('pav-friteuse-airpure-puissance')::uuid, md5('product-friteuse-airpure')::uuid, md5('att-electromenager-puissance')::uuid, '1500 W (80 °C à 200 °C)'),
  (md5('pav-friteuse-airpure-capacite')::uuid, md5('product-friteuse-airpure')::uuid, md5('att-electromenager-capacite')::uuid, '4,5 L (3 à 5 personnes)'),
  (md5('pav-friteuse-airpure-garantie')::uuid, md5('product-friteuse-airpure')::uuid, md5('att-electromenager-garantie')::uuid, '2 ans'),

  -- Maison & Déco
  (md5('pav-lampe-table-halo-matiere')::uuid, md5('product-lampe-table-halo')::uuid, md5('att-maison-deco-matiere')::uuid, 'Aluminium thermolaqué mat'),
  (md5('pav-lampe-table-halo-dimensions')::uuid, md5('product-lampe-table-halo')::uuid, md5('att-maison-deco-dimensions')::uuid, 'Ø 16 × H 28 cm — Autonomie 24 h'),

  (md5('pav-duo-mugs-gres-matiere')::uuid, md5('product-duo-mugs-gres')::uuid, md5('att-maison-deco-matiere')::uuid, 'Grès émaillé mat, base argile brute'),
  (md5('pav-duo-mugs-gres-dimensions')::uuid, md5('product-duo-mugs-gres')::uuid, md5('att-maison-deco-dimensions')::uuid, 'Lot de 2 × 320 ml (Ø 8,5 × H 9 cm)')
on conflict (id) do update set
  value_text = excluded.value_text;

-- ---------- 8. VARIANTS & INITIAL STOCK ----------
do $seed_new$
declare
  p record;
  v_color text;
  v_color_attribute uuid;
  v_color_option uuid;
  v_variant_id uuid;
  v_sku text;
  v_default boolean;
  v_position int;
begin
  for p in
    select * from (values
      ('casque-aura-anc', 'audio-son', array['sauge','ecru','noir']::text[], 12),
      ('ecouteurs-nuage-buds', 'audio-son', array['ecru','sauge','noir']::text[], 18),
      ('enceinte-brise-mini', 'audio-son', array['sauge','sable']::text[], 10),
      ('machine-espresso-barista', 'electromenager', array['ecru','sauge','noir']::text[], 6),
      ('bouilloire-atelier', 'electromenager', array['ecru','noir','sauge']::text[], 11),
      ('friteuse-airpure', 'electromenager', array['sauge','ecru','noir']::text[], 9),
      ('lampe-table-halo', 'maison-deco', array['sauge','ecru','sable']::text[], 14),
      ('duo-mugs-gres', 'maison-deco', array['sauge','ecru','terracotta']::text[], 20)
    ) as specs(slug, root_slug, colors, stock)
  loop
    v_color_attribute := md5('att-' || p.root_slug || '-couleur')::uuid;
    v_default := true;
    v_position := 1;

    foreach v_color in array p.colors loop
      select id into v_color_option
      from public.category_attribute_options
      where attribute_id = v_color_attribute and value = v_color;

      v_variant_id := md5('variant-' || p.slug || '-' || v_color)::uuid;
      v_sku := 'MN-' || upper(regexp_replace(p.slug, '-', '', 'g')) || '-' || upper(v_color);

      insert into public.product_variants (
        id, product_id, sku, price, promo_price, is_active, is_default, position
      )
      select
        v_variant_id, id, v_sku, price, promo_price, true, v_default, v_position
      from public.products
      where slug = p.slug
      on conflict (id) do update set
        price = excluded.price,
        promo_price = excluded.promo_price,
        is_active = excluded.is_active,
        is_default = excluded.is_default,
        position = excluded.position;

      insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
      values (v_variant_id, v_color_attribute, v_color_option)
      on conflict (variant_id, attribute_id) do update set
        option_id = excluded.option_id;

      if not exists (
        select 1 from public.inventory_movements
        where variant_id = v_variant_id and movement_type = 'initial'
      ) then
        perform public._move_stock(
          v_variant_id, null, 'available', p.stock, 'initial',
          'Stock initial — Maison Noura', null, null, null
        );
      end if;

      v_default := false;
      v_position := v_position + 1;
    end loop;
  end loop;
end
$seed_new$;

-- ---------- 9. STORE SETTINGS & AI TEMPLATE ----------
update public.store_settings
set
  seller_terms_fr = 'Mode, audio, petit électroménager et maison — une sélection choisie pour durer.',
  seller_terms_ar = 'أزياء، صوتيات، أجهزة منزلية صغيرة وديكور — تشكيلة مختارة بعناية لتدوم.'
where id = true;

insert into public.description_templates (id, name, summary, instructions, target_length, display_order)
values (
  md5('template-maison-noura-tech-maison')::uuid,
  'Fiche Audio, Électroménager & Maison',
  'Présentation claire, rassurante et structurée pour les appareils et objets du quotidien.',
  'Rédige une fiche produit claire et élégante en français. Mets en valeur l’usage quotidien, le design épuré et uniquement les caractéristiques techniques fournies (puissance, autonomie, capacité, matériaux, garantie). N’invente aucune donnée technique. Termine par une phrase concise sur la livraison en Tunisie avec paiement à la réception.',
  'medium', 3
)
on conflict (id) do update set
  name = excluded.name,
  summary = excluded.summary,
  instructions = excluded.instructions,
  target_length = excluded.target_length,
  display_order = excluded.display_order;

-- ===== 0021_fix_returns_rls_recursion.sql =====
-- =========================================================
-- Fix infinite RLS recursion (42P17) between public.returns
-- and public.return_items, and fix return_status_history
-- self-comparison typo (ri.return_id = ri.return_id).
-- =========================================================

create or replace function public.seller_owns_return(_return_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.return_items ri
    join public.order_items oi on oi.id = ri.order_item_id
    where ri.return_id = _return_id
      and oi.seller_id = public.current_seller_id()
  )
$$;

revoke all on function public.seller_owns_return(uuid) from public;
grant execute on function public.seller_owns_return(uuid) to authenticated;

drop policy if exists "Sellers read returns with own items" on public.returns;
create policy "Sellers read returns with own items" on public.returns
  for select to authenticated
  using (public.seller_owns_return(id));

drop policy if exists "Sellers read own return history" on public.return_status_history;
create policy "Sellers read own return history" on public.return_status_history
  for select to authenticated
  using (public.seller_owns_return(return_id));

-- ===== 0022_ai_provider_settings.sql =====
-- Configurable AI provider settings (OpenAI, Fal, Replicate) stored securely
-- in a singleton table inaccessible directly from anon/authenticated clients.

create table if not exists public.ai_provider_settings (
  id boolean primary key default true check (id),
  openai_api_key text,
  ai_model text not null default 'gpt-4o-mini',
  image_model text not null default 'gpt-image-1',
  fal_api_key text,
  replicate_api_token text,
  assistant_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.ai_provider_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.ai_provider_settings enable row level security;

-- Lock down direct PostgREST access: only service_role and controlled SECURITY DEFINER RPCs access secrets.
revoke all on table public.ai_provider_settings from anon, authenticated;

create or replace function public.mask_secret_hint(_val text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := nullif(btrim(coalesce(_val, '')), '');
begin
  if v is null then
    return null;
  end if;
  if length(v) <= 8 then
    return '••••' || right(v, 2);
  end if;
  return left(v, 4) || '••••' || right(v, 4);
end;
$$;

revoke all on function public.mask_secret_hint(text) from public;

-- Admin-only masked status view (never returns raw API keys to the browser).
create or replace function public.admin_get_ai_settings_status()
returns table (
  has_openai_key boolean,
  openai_key_hint text,
  ai_model text,
  image_model text,
  has_fal_key boolean,
  fal_key_hint text,
  has_replicate_token boolean,
  replicate_token_hint text,
  assistant_enabled boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return query
  select
    nullif(btrim(coalesce(s.openai_api_key, '')), '') is not null,
    public.mask_secret_hint(s.openai_api_key),
    s.ai_model,
    s.image_model,
    nullif(btrim(coalesce(s.fal_api_key, '')), '') is not null,
    public.mask_secret_hint(s.fal_api_key),
    nullif(btrim(coalesce(s.replicate_api_token, '')), '') is not null,
    public.mask_secret_hint(s.replicate_api_token),
    s.assistant_enabled,
    s.updated_at
  from public.ai_provider_settings s
  where s.id = true;
end;
$$;

revoke all on function public.admin_get_ai_settings_status() from public;
grant execute on function public.admin_get_ai_settings_status() to authenticated;

-- Admin-only save function: keeps existing secrets untouched if blank unless explicitly cleared.
create or replace function public.admin_save_ai_settings(
  _openai_api_key text default null,
  _clear_openai_key boolean default false,
  _ai_model text default null,
  _image_model text default null,
  _fal_api_key text default null,
  _clear_fal_key boolean default false,
  _replicate_api_token text default null,
  _clear_replicate_token boolean default false,
  _assistant_enabled boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  insert into public.ai_provider_settings (id)
  values (true)
  on conflict (id) do nothing;

  update public.ai_provider_settings
  set
    openai_api_key = case
      when coalesce(_clear_openai_key, false) then null
      when nullif(btrim(coalesce(_openai_api_key, '')), '') is not null then btrim(_openai_api_key)
      else openai_api_key
    end,
    ai_model = coalesce(nullif(btrim(coalesce(_ai_model, '')), ''), ai_model),
    image_model = coalesce(nullif(btrim(coalesce(_image_model, '')), ''), image_model),
    fal_api_key = case
      when coalesce(_clear_fal_key, false) then null
      when nullif(btrim(coalesce(_fal_api_key, '')), '') is not null then btrim(_fal_api_key)
      else fal_api_key
    end,
    replicate_api_token = case
      when coalesce(_clear_replicate_token, false) then null
      when nullif(btrim(coalesce(_replicate_api_token, '')), '') is not null then btrim(_replicate_api_token)
      else replicate_api_token
    end,
    assistant_enabled = coalesce(_assistant_enabled, assistant_enabled),
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;
end;
$$;

revoke all on function public.admin_save_ai_settings(text, boolean, text, text, text, boolean, text, boolean, boolean) from public;
grant execute on function public.admin_save_ai_settings(text, boolean, text, text, text, boolean, text, boolean, boolean) to authenticated;

-- Server-side runtime config lookup for authenticated staff/admin server functions.
create or replace function public.staff_get_ai_runtime_config()
returns table (
  openai_api_key text,
  ai_model text,
  image_model text,
  fal_api_key text,
  replicate_api_token text,
  assistant_enabled boolean
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  return query
  select
    s.openai_api_key,
    s.ai_model,
    s.image_model,
    s.fal_api_key,
    s.replicate_api_token,
    s.assistant_enabled
  from public.ai_provider_settings s
  where s.id = true;
end;
$$;

revoke all on function public.staff_get_ai_runtime_config() from public;
grant execute on function public.staff_get_ai_runtime_config() to authenticated;

-- Public safe flag: tells storefront whether the AI shopping assistant widget is enabled (no secrets).
create or replace function public.get_assistant_public_status()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((select assistant_enabled from public.ai_provider_settings where id = true), true);
$$;

revoke all on function public.get_assistant_public_status() from public;
grant execute on function public.get_assistant_public_status() to anon, authenticated;

-- ===== 0023_rbac_audit_and_storefront_plus.sql =====
-- Lot 1: 10-role RBAC, enhanced immutable Audit Logs, Brands, Wishlist, Newsletter,
-- configurable Homepage CMS sections, and extended Product ERP/SEO fields.

-- =====================================================================
-- 1. RBAC: 10 Roles + Granular Permissions + Role-Permission Matrix
-- =====================================================================
create table if not exists public.rbac_roles (
  code text primary key,
  name_fr text not null,
  name_ar text not null,
  description_fr text not null,
  description_ar text not null,
  is_system boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.rbac_permissions (
  code text primary key,
  module text not null,
  label_fr text not null,
  label_ar text not null,
  display_order integer not null default 0
);

create table if not exists public.rbac_role_permissions (
  role_code text not null references public.rbac_roles(code) on delete cascade,
  permission_code text not null references public.rbac_permissions(code) on delete cascade,
  primary key (role_code, permission_code)
);

create table if not exists public.user_rbac_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_code text not null references public.rbac_roles(code) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role_code)
);

create index if not exists idx_user_rbac_roles_user on public.user_rbac_roles(user_id);

-- Seed 10 PRD roles
insert into public.rbac_roles (code, name_fr, name_ar, description_fr, description_ar, display_order) values
  ('super_admin', 'Super Administrateur', 'المشرف العام', 'Accès complet au système, rôles et sécurité', 'صلاحية كاملة للنظام والأدوار والأمان', 1),
  ('admin', 'Administrateur', 'مسؤول', 'Gestion générale de l''entreprise', 'الإدارة العامة للشركة', 2),
  ('product_manager', 'Responsable Produits', 'مسؤول المنتجات', 'Produits, catégories, marques et prix', 'المنتجات والأقسام والعلامات والأسعار', 3),
  ('purchasing_manager', 'Responsable Achats & Import', 'مسؤول المشتريات والاستيراد', 'Fournisseurs, achats Chine, imports et coût de revient', 'الموردون وطلبات الشراء والاستيراد وتكلفة الهبوط', 4),
  ('warehouse_manager', 'Responsable Entrepôt', 'مسؤول المستودع', 'Stock, mouvements, transferts et inventaires', 'المخزون والحركات والتحويلات والجرد', 5),
  ('order_manager', 'Responsable Commandes', 'مسؤول الطلبات', 'Commandes, confirmations, préparation et livraison', 'الطلبات والتأكيد والتجهيز والتوصيل', 6),
  ('accountant', 'Comptable', 'محاسب', 'Transactions financières, COD, P&L et rapports', 'المعاملات المالية والتحصيل والأرباح والتقارير', 7),
  ('marketing_manager', 'Responsable Marketing', 'مسؤول التسويق', 'Campagnes, CRM, Meta et automatisations', 'الحملات وإدارة الحرفاء وMeta والأتمتة', 8),
  ('customer_support', 'Service Client', 'خدمة الحرفاء', 'Clients, réclamations, avis et retours', 'الحرفاء والشكاوى والتقييمات والإرجاع', 9),
  ('analyst', 'Analyste BI', 'محلل بيانات', 'Lecture seule sur les tableaux de bord et rapports', 'قراءة فقط للوحات القيادة والتقارير', 10)
on conflict (code) do nothing;

-- Seed granular permissions across modules
insert into public.rbac_permissions (code, module, label_fr, label_ar, display_order) values
  ('dashboard.view', 'dashboard', 'Voir le tableau de bord', 'عرض لوحة القيادة', 1),
  ('products.view', 'products', 'Voir les produits', 'عرض المنتجات', 10),
  ('products.manage', 'products', 'Créer / modifier les produits & prix', 'إنشاء وتعديل المنتجات والأسعار', 11),
  ('categories.manage', 'categories', 'Gérer catégories & marques', 'إدارة الأقسام والعلامات', 12),
  ('suppliers.manage', 'erp', 'Gérer les fournisseurs', 'إدارة الموردين', 20),
  ('purchases.manage', 'erp', 'Gérer les bons de commande (PO)', 'إدارة أوامر الشراء', 21),
  ('imports.manage', 'erp', 'Gérer les imports & coût de revient', 'إدارة الشحنات وتكلفة الهبوط', 22),
  ('inventory.view', 'inventory', 'Consulter le stock', 'عرض المخزون', 30),
  ('inventory.manage', 'inventory', 'Mouvements & ajustements de stock', 'حركات وتعديلات المخزون', 31),
  ('orders.view', 'orders', 'Consulter les commandes', 'عرض الطلبات', 40),
  ('orders.manage', 'orders', 'Confirmer, préparer & expédier les commandes', 'تأكيد وتجهيز وشحن الطلبات', 41),
  ('delivery.manage', 'delivery', 'Gérer les transporteurs & expéditions', 'إدارة شركات التوصيل والشحنات', 42),
  ('customers.view', 'crm', 'Consulter les clients & CRM', 'عرض الحرفاء وCRM', 50),
  ('customers.manage', 'crm', 'Gérer segments & notes clients', 'إدارة الشرائح وملاحظات الحرفاء', 51),
  ('returns.manage', 'returns', 'Traiter les retours & avis', 'معالجة الإرجاع والتقييمات', 52),
  ('marketing.manage', 'marketing', 'Campagnes, Meta & studio social', 'الحملات وMeta واستوديو الإعلانات', 60),
  ('ai.use', 'ai', 'Utiliser les outils IA', 'استخدام أدوات الذكاء الاصطناعي', 70),
  ('ai.approve', 'ai', 'Valider les propositions IA sensibles', 'اعتماد مقترحات الذكاء الاصطناعي', 71),
  ('automations.manage', 'automations', 'Créer / gérer les automatisations', 'إدارة الأتمتة وسير العمل', 80),
  ('finances.view', 'finances', 'Consulter les finances & marges', 'عرض المالية والهوامش', 90),
  ('finances.manage', 'finances', 'Encaissements COD, charges & comptabilité', 'التحصيل والمصاريف والمحاسبة', 91),
  ('analytics.view', 'analytics', 'Tableaux de bord BI & exports', 'لوحات التحليل والتقارير', 100),
  ('settings.manage', 'settings', 'Paramètres boutique & CMS', 'إعدادات المتجر والواجهة', 110),
  ('rbac.manage', 'security', 'Gérer les rôles et permissions', 'إدارة الأدوار والصلاحيات', 111),
  ('audit.view', 'security', 'Consulter le journal d''audit', 'عرض سجل التدقيق', 112)
on conflict (code) do nothing;

insert into public.rbac_role_permissions (role_code, permission_code)
select 'super_admin', code from public.rbac_permissions
on conflict do nothing;

insert into public.rbac_role_permissions (role_code, permission_code)
select 'admin', code from public.rbac_permissions
on conflict do nothing;

insert into public.rbac_role_permissions (role_code, permission_code) values
  ('product_manager', 'dashboard.view'),
  ('product_manager', 'products.view'),
  ('product_manager', 'products.manage'),
  ('product_manager', 'categories.manage'),
  ('product_manager', 'inventory.view'),
  ('product_manager', 'ai.use'),
  ('purchasing_manager', 'dashboard.view'),
  ('purchasing_manager', 'products.view'),
  ('purchasing_manager', 'suppliers.manage'),
  ('purchasing_manager', 'purchases.manage'),
  ('purchasing_manager', 'imports.manage'),
  ('purchasing_manager', 'inventory.view'),
  ('purchasing_manager', 'analytics.view'),
  ('warehouse_manager', 'dashboard.view'),
  ('warehouse_manager', 'products.view'),
  ('warehouse_manager', 'inventory.view'),
  ('warehouse_manager', 'inventory.manage'),
  ('warehouse_manager', 'orders.view'),
  ('warehouse_manager', 'delivery.manage'),
  ('order_manager', 'dashboard.view'),
  ('order_manager', 'orders.view'),
  ('order_manager', 'orders.manage'),
  ('order_manager', 'delivery.manage'),
  ('order_manager', 'customers.view'),
  ('order_manager', 'returns.manage'),
  ('order_manager', 'inventory.view'),
  ('accountant', 'dashboard.view'),
  ('accountant', 'orders.view'),
  ('accountant', 'finances.view'),
  ('accountant', 'finances.manage'),
  ('accountant', 'analytics.view'),
  ('accountant', 'audit.view'),
  ('marketing_manager', 'dashboard.view'),
  ('marketing_manager', 'products.view'),
  ('marketing_manager', 'customers.view'),
  ('marketing_manager', 'customers.manage'),
  ('marketing_manager', 'marketing.manage'),
  ('marketing_manager', 'ai.use'),
  ('marketing_manager', 'automations.manage'),
  ('marketing_manager', 'analytics.view'),
  ('customer_support', 'dashboard.view'),
  ('customer_support', 'orders.view'),
  ('customer_support', 'customers.view'),
  ('customer_support', 'customers.manage'),
  ('customer_support', 'returns.manage'),
  ('analyst', 'dashboard.view'),
  ('analyst', 'products.view'),
  ('analyst', 'inventory.view'),
  ('analyst', 'orders.view'),
  ('analyst', 'customers.view'),
  ('analyst', 'finances.view'),
  ('analyst', 'analytics.view')
on conflict do nothing;

insert into public.user_rbac_roles (user_id, role_code)
select user_id, 'super_admin' from public.user_roles where role = 'admin'
on conflict do nothing;

insert into public.user_rbac_roles (user_id, role_code)
select user_id, 'order_manager' from public.user_roles where role = 'staff'
on conflict do nothing;

insert into public.user_rbac_roles (user_id, role_code)
select user_id, 'warehouse_manager' from public.user_roles where role = 'staff'
on conflict do nothing;

-- =====================================================================
-- 2. Enhance existing Audit Logs table (preserving original columns)
-- =====================================================================
alter table public.audit_logs
  add column if not exists actor_email text,
  add column if not exists module text,
  add column if not exists summary text;

create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_module on public.audit_logs(module);

-- =====================================================================
-- 3. Permission & Audit RPCs
-- =====================================================================
create or replace function public.has_permission(_perm text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.is_admin()
    or exists (
      select 1
      from public.user_rbac_roles ur
      join public.rbac_role_permissions rp on rp.role_code = ur.role_code
      where ur.user_id = auth.uid()
        and (ur.role_code = 'super_admin' or rp.permission_code = _perm)
    );
$$;

revoke all on function public.has_permission(text) from public;
grant execute on function public.has_permission(text) to authenticated;

create or replace function public.log_audit_event(
  _module text,
  _action text,
  _summary text,
  _entity_type text default null,
  _entity_id text default null,
  _metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'unauthenticated';
  end if;
  select email into v_email from public.profiles where id = auth.uid();
  insert into public.audit_logs (
    actor_id,
    actor_email,
    module,
    action,
    entity,
    entity_id,
    summary,
    details
  )
  values (
    auth.uid(),
    v_email,
    _module,
    _action,
    coalesce(_entity_type, _module),
    _entity_id,
    _summary,
    coalesce(_metadata, '{}'::jsonb)
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.log_audit_event(text, text, text, text, text, jsonb) from public;
grant execute on function public.log_audit_event(text, text, text, text, text, jsonb) to authenticated;

create or replace function public.get_my_rbac_profile()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_roles text[];
  v_perms text[];
begin
  if auth.uid() is null then
    return jsonb_build_object('roles', '[]'::jsonb, 'permissions', '[]'::jsonb);
  end if;

  select coalesce(array_agg(distinct role_code), array[]::text[])
  into v_roles
  from public.user_rbac_roles
  where user_id = auth.uid();

  if array_length(v_roles, 1) is null and public.is_admin() then
    v_roles := array['super_admin'];
  end if;

  if 'super_admin' = any(v_roles) or public.is_admin() then
    select coalesce(array_agg(code order by display_order), array[]::text[])
    into v_perms
    from public.rbac_permissions;
  else
    select coalesce(array_agg(distinct rp.permission_code), array[]::text[])
    into v_perms
    from public.user_rbac_roles ur
    join public.rbac_role_permissions rp on rp.role_code = ur.role_code
    where ur.user_id = auth.uid();
  end if;

  return jsonb_build_object(
    'roles', to_jsonb(coalesce(v_roles, array[]::text[])),
    'permissions', to_jsonb(coalesce(v_perms, array[]::text[]))
  );
end;
$$;

revoke all on function public.get_my_rbac_profile() from public;
grant execute on function public.get_my_rbac_profile() to authenticated;

create or replace function public.admin_assign_rbac_role(
  _user_id uuid,
  _role_code text,
  _grant boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_any_role boolean;
  v_is_admin_role boolean;
begin
  if not public.has_permission('rbac.manage') then
    raise exception 'forbidden';
  end if;

  if _user_id = auth.uid() and _role_code in ('super_admin', 'admin') and not _grant then
    raise exception 'Vous ne pouvez pas retirer votre propre rôle administrateur.';
  end if;

  if _grant then
    insert into public.user_rbac_roles (user_id, role_code, assigned_by)
    values (_user_id, _role_code, auth.uid())
    on conflict (user_id, role_code) do nothing;
  else
    delete from public.user_rbac_roles
    where user_id = _user_id and role_code = _role_code;
  end if;

  select exists(select 1 from public.user_rbac_roles where user_id = _user_id and role_code in ('super_admin', 'admin'))
  into v_is_admin_role;
  select exists(select 1 from public.user_rbac_roles where user_id = _user_id)
  into v_has_any_role;

  if v_is_admin_role then
    insert into public.user_roles (user_id, role) values (_user_id, 'admin') on conflict do nothing;
  else
    delete from public.user_roles where user_id = _user_id and role = 'admin';
  end if;

  if v_has_any_role and not v_is_admin_role then
    insert into public.user_roles (user_id, role) values (_user_id, 'staff') on conflict do nothing;
  elsif not v_has_any_role then
    delete from public.user_roles where user_id = _user_id and role = 'staff';
  end if;

  perform public.log_audit_event(
    'security',
    case when _grant then 'rbac.role_granted' else 'rbac.role_revoked' end,
    case when _grant then 'Rôle ' || _role_code || ' attribué' else 'Rôle ' || _role_code || ' retiré' end,
    'user',
    _user_id::text,
    jsonb_build_object('role_code', _role_code, 'grant', _grant)
  );
end;
$$;

revoke all on function public.admin_assign_rbac_role(uuid, text, boolean) from public;
grant execute on function public.admin_assign_rbac_role(uuid, text, boolean) to authenticated;

create or replace function public.admin_set_role_permission(
  _role_code text,
  _permission_code text,
  _grant boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_permission('rbac.manage') then
    raise exception 'forbidden';
  end if;

  if _role_code = 'super_admin' and not _grant then
    raise exception 'Les permissions du Super Administrateur ne peuvent pas être révoquées.';
  end if;

  if _grant then
    insert into public.rbac_role_permissions (role_code, permission_code)
    values (_role_code, _permission_code)
    on conflict do nothing;
  else
    delete from public.rbac_role_permissions
    where role_code = _role_code and permission_code = _permission_code;
  end if;

  perform public.log_audit_event(
    'security',
    case when _grant then 'rbac.permission_granted' else 'rbac.permission_revoked' end,
    'Permission ' || _permission_code || ' ' || case when _grant then 'activée' else 'désactivée' end || ' pour ' || _role_code,
    'role',
    _role_code,
    jsonb_build_object('permission_code', _permission_code, 'grant', _grant)
  );
end;
$$;

revoke all on function public.admin_set_role_permission(text, text, boolean) from public;
grant execute on function public.admin_set_role_permission(text, text, boolean) to authenticated;

-- RLS policies (idempotent creation without destructive DROP)
alter table public.rbac_roles enable row level security;
alter table public.rbac_permissions enable row level security;
alter table public.rbac_role_permissions enable row level security;
alter table public.user_rbac_roles enable row level security;
alter table public.audit_logs enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rbac_roles' and policyname = 'rbac_roles_read') then
    create policy "rbac_roles_read" on public.rbac_roles for select to authenticated using (public.is_staff() or public.has_permission('rbac.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rbac_permissions' and policyname = 'rbac_permissions_read') then
    create policy "rbac_permissions_read" on public.rbac_permissions for select to authenticated using (public.is_staff() or public.has_permission('rbac.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rbac_role_permissions' and policyname = 'rbac_role_permissions_read') then
    create policy "rbac_role_permissions_read" on public.rbac_role_permissions for select to authenticated using (public.is_staff() or public.has_permission('rbac.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_rbac_roles' and policyname = 'user_rbac_roles_read') then
    create policy "user_rbac_roles_read" on public.user_rbac_roles for select to authenticated using (user_id = auth.uid() or public.has_permission('rbac.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'audit_logs' and policyname = 'audit_logs_rbac_read') then
    create policy "audit_logs_rbac_read" on public.audit_logs for select to authenticated using (public.has_permission('audit.view') or public.is_admin());
  end if;
end $$;

-- =====================================================================
-- 4. Storefront Plus: Brands, Wishlists, Newsletter, Homepage CMS
-- =====================================================================
create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  logo_url text,
  description_fr text,
  description_ar text,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.brands (name, slug, description_fr, description_ar, display_order) values
  ('Maison Noura', 'maison-noura', 'Sélection signature de la maison', 'التشكيلة المميزة لدار نورة', 1),
  ('Aura Audio', 'aura-audio', 'Audio sans fil et acoustique nomade', 'صوتيات لاسلكية وعالية الجودة', 2),
  ('Atelier Home', 'atelier-home', 'Petit électroménager et arts de la table', 'أجهزة منزلية وفنون المائدة', 3)
on conflict (slug) do nothing;

alter table public.brands enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'brands' and policyname = 'brands_public_read') then
    create policy "brands_public_read" on public.brands for select using (is_active = true or public.has_permission('categories.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'brands' and policyname = 'brands_admin_write') then
    create policy "brands_admin_write" on public.brands for all to authenticated using (public.has_permission('categories.manage')) with check (public.has_permission('categories.manage'));
  end if;
end $$;

alter table public.products
  add column if not exists brand_id uuid references public.brands(id) on delete set null,
  add column if not exists barcode text,
  add column if not exists weight_grams integer,
  add column if not exists dimensions_cm text,
  add column if not exists video_url text,
  add column if not exists seo_title_fr text,
  add column if not exists seo_title_ar text,
  add column if not exists seo_description_fr text,
  add column if not exists seo_description_ar text,
  add column if not exists landed_cost numeric(12,3);

create index if not exists idx_products_brand_id on public.products(brand_id);
create index if not exists idx_products_barcode on public.products(barcode) where barcode is not null;

create table if not exists public.wishlists (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create index if not exists idx_wishlists_user on public.wishlists(user_id);
alter table public.wishlists enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'wishlists' and policyname = 'wishlists_own_all') then
    create policy "wishlists_own_all" on public.wishlists
      for all to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  locale text not null default 'fr' check (locale in ('fr', 'ar')),
  is_subscribed boolean not null default true,
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);

alter table public.newsletter_subscribers enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'newsletter_subscribers' and policyname = 'newsletter_staff_read') then
    create policy "newsletter_staff_read" on public.newsletter_subscribers
      for select to authenticated
      using (public.has_permission('marketing.manage') or public.is_admin());
  end if;
end $$;

create or replace function public.subscribe_newsletter(_email text, _locale text default 'fr')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := lower(btrim(coalesce(_email, '')));
  v_loc text := case when _locale = 'ar' then 'ar' else 'fr' end;
begin
  if v_clean = '' or v_clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;
  insert into public.newsletter_subscribers (email, locale, is_subscribed, subscribed_at, unsubscribed_at)
  values (v_clean, v_loc, true, now(), null)
  on conflict (email) do update
    set is_subscribed = true, locale = excluded.locale, unsubscribed_at = null;
  return true;
end;
$$;

revoke all on function public.subscribe_newsletter(text, text) from public;
grant execute on function public.subscribe_newsletter(text, text) to anon, authenticated;

create table if not exists public.homepage_sections (
  id uuid primary key default gen_random_uuid(),
  section_key text not null unique,
  title_fr text not null,
  title_ar text not null,
  subtitle_fr text,
  subtitle_ar text,
  is_enabled boolean not null default true,
  display_order integer not null default 0,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.homepage_sections (section_key, title_fr, title_ar, subtitle_fr, subtitle_ar, is_enabled, display_order) values
  ('hero_banner', 'L''essentiel pour la maison et le quotidien', 'أساسيات الأناقة والمنزل لكل يوم', 'Mode, audio, électroménager et déco livrés dans les 24 gouvernorats', 'أزياء، صوتيات، أجهزة منزلية وديكور بتوصيل إلى 24 ولاية', true, 1),
  ('featured_categories', 'Nos catégories', 'أقسامنا', 'Explorez nos univers sélectionnés', 'اكتشف عالم منتجاتنا المختارة', true, 2),
  ('best_sellers', 'Sélection phare', 'الأكثر مبيعاً', 'Les pièces préférées de nos clients', 'المنتجات المفضلة لدى حرفائنا', true, 3),
  ('special_offers', 'Offres spéciales', 'عروض خاصة', 'Profitez de nos remises du moment', 'استفد من تخفيضاتنا الحالية', true, 4),
  ('new_arrivals', 'Nouveautés', 'وصل حديثاً', 'Derniers arrivages prêts à expédier', 'أحدث المنتجات الجاهزة للشحن', true, 5),
  ('recently_viewed', 'Récemment consultés', 'شاهدتها مؤخراً', 'Reprenez là où vous vous êtes arrêté', 'تابع التصفح من حيث توقفت', true, 6),
  ('testimonials', 'Avis de nos clients', 'آراء حرفائنا', 'Paiement à la livraison dans toute la Tunisie', 'الدفع عند الاستلام في كافة أنحاء تونس', true, 7),
  ('newsletter', 'Restez informé de nos arrivages', 'اشترك في نشرتنا البريدية', 'Recevez nos offres privées et nouveaux produits en avant-première', 'احصل على عروضنا الخاصة وأحدث المنتجات أولاً', true, 8)
on conflict (section_key) do nothing;

alter table public.homepage_sections enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'homepage_sections' and policyname = 'homepage_sections_public_read') then
    create policy "homepage_sections_public_read" on public.homepage_sections for select using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'homepage_sections' and policyname = 'homepage_sections_admin_write') then
    create policy "homepage_sections_admin_write" on public.homepage_sections
      for all to authenticated
      using (public.has_permission('settings.manage') or public.is_admin())
      with check (public.has_permission('settings.manage') or public.is_admin());
  end if;
end $$;

create or replace function public.admin_bulk_adjust_product_prices(
  _product_ids uuid[],
  _mode text,
  _delta numeric
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if not public.has_permission('products.manage') then
    raise exception 'forbidden';
  end if;
  if _mode not in ('percent', 'fixed') then
    raise exception 'Mode invalide (percent ou fixed)';
  end if;
  if _product_ids is null or array_length(_product_ids, 1) is null then
    return 0;
  end if;

  if _mode = 'percent' then
    update public.products
    set price = greatest(1, round(price * (1 + _delta / 100.0), 3)),
        updated_at = now()
    where id = any(_product_ids);
    get diagnostics v_count = row_count;

    update public.product_variants
    set price = greatest(1, round(price * (1 + _delta / 100.0), 3)),
        updated_at = now()
    where product_id = any(_product_ids);
  else
    update public.products
    set price = greatest(1, round(price + _delta, 3)),
        updated_at = now()
    where id = any(_product_ids);
    get diagnostics v_count = row_count;

    update public.product_variants
    set price = greatest(1, round(price + _delta, 3)),
        updated_at = now()
    where product_id = any(_product_ids);
  end if;

  perform public.log_audit_event(
    'products',
    'products.bulk_price_update',
    'Mise à jour prix en masse sur ' || v_count || ' produit(s) (' || _mode || ': ' || _delta || ')',
    'products',
    null,
    jsonb_build_object('count', v_count, 'mode', _mode, 'delta', _delta)
  );

  return v_count;
end;
$$;

revoke all on function public.admin_bulk_adjust_product_prices(uuid[], text, numeric) from public;
grant execute on function public.admin_bulk_adjust_product_prices(uuid[], text, numeric) to authenticated;

-- Direct RLS write policies for RBAC management + atomic product duplication RPC
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rbac_role_permissions' and policyname = 'rbac_role_permissions_admin_write') then
    create policy "rbac_role_permissions_admin_write" on public.rbac_role_permissions
      for all to authenticated
      using (public.has_permission('rbac.manage'))
      with check (public.has_permission('rbac.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_rbac_roles' and policyname = 'user_rbac_roles_admin_write') then
    create policy "user_rbac_roles_admin_write" on public.user_rbac_roles
      for all to authenticated
      using (public.has_permission('rbac.manage'))
      with check (public.has_permission('rbac.manage'));
  end if;
end $$;

create or replace function public.admin_duplicate_product(_source_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_src public.products%rowtype;
  v_new_id uuid;
  v_suffix text := substr(md5(random()::text || clock_timestamp()::text), 1, 5);
  v_var record;
  v_new_var_id uuid;
begin
  if not public.has_permission('products.manage') then
    raise exception 'forbidden';
  end if;

  select * into v_src from public.products where id = _source_id;
  if not found then
    raise exception 'Produit source introuvable.';
  end if;

  insert into public.products (
    category_id, name_fr, name_ar, slug, sku, brand, brand_id, model, warranty,
    description_fr, description_ar, price, promo_price, status, is_featured,
    has_variants, barcode, weight_grams, dimensions_cm, video_url,
    seo_title_fr, seo_title_ar, seo_description_fr, seo_description_ar, landed_cost
  )
  values (
    v_src.category_id,
    v_src.name_fr || ' (Copie)',
    case when v_src.name_ar is not null then v_src.name_ar || ' (نسخة)' else null end,
    left(v_src.slug, 90) || '-' || v_suffix,
    left(v_src.sku, 48) || '-' || upper(v_suffix),
    v_src.brand,
    v_src.brand_id,
    v_src.model,
    v_src.warranty,
    v_src.description_fr,
    v_src.description_ar,
    v_src.price,
    v_src.promo_price,
    'draft',
    false,
    false,
    null,
    v_src.weight_grams,
    v_src.dimensions_cm,
    v_src.video_url,
    v_src.seo_title_fr,
    v_src.seo_title_ar,
    v_src.seo_description_fr,
    v_src.seo_description_ar,
    v_src.landed_cost
  )
  returning id into v_new_id;

  insert into public.product_images (product_id, url, storage_path, position)
  select v_new_id, url, storage_path, position
  from public.product_images
  where product_id = _source_id;

  select * into v_var
  from public.product_variants
  where product_id = _source_id and is_active = true
  order by created_at asc
  limit 1;

  insert into public.product_variants (product_id, sku, price, promo_price, is_active)
  values (
    v_new_id,
    left(v_src.sku, 48) || '-' || upper(v_suffix),
    coalesce(v_var.price, v_src.price),
    coalesce(v_var.promo_price, v_src.promo_price),
    true
  )
  returning id into v_new_var_id;

  insert into public.inventory (variant_id, available, reserved, low_stock_threshold)
  values (v_new_var_id, 0, 0, 5)
  on conflict (variant_id) do nothing;

  perform public.log_audit_event(
    'products',
    'products.duplicated',
    'Produit dupliqué : ' || v_src.name_fr,
    'product',
    v_new_id::text,
    jsonb_build_object('source_id', _source_id)
  );

  return v_new_id;
end;
$$;

revoke all on function public.admin_duplicate_product(uuid) from public;
grant execute on function public.admin_duplicate_product(uuid) to authenticated;

-- ===== 0024_lot1_table_grants.sql =====
-- Grant explicit table-level privileges required alongside RLS policies for Lot 1 tables.

grant select on table public.rbac_roles to authenticated;
grant select on table public.rbac_permissions to authenticated;
grant select, insert, update, delete on table public.rbac_role_permissions to authenticated;
grant select, insert, update, delete on table public.user_rbac_roles to authenticated;

grant select on table public.brands to anon, authenticated;
grant insert, update, delete on table public.brands to authenticated;

grant select, insert, delete on table public.wishlists to authenticated;

grant select on table public.newsletter_subscribers to authenticated;

grant select on table public.homepage_sections to anon, authenticated;
grant insert, update, delete on table public.homepage_sections to authenticated;

-- ===== 0025_wishlist_update_grant.sql =====
-- PostgREST upsert(..., { onConflict }) requires UPDATE privilege alongside INSERT/SELECT/DELETE.
grant update on table public.wishlists to authenticated;

-- ===== 0026_erp_suppliers_purchases_imports.sql =====
-- Lot 2: Enterprise ERP — Warehouses, Historical Exchange Rates, China/Local Suppliers,
-- Multi-Currency Purchase Orders, Import Shipments, Import Expenses, Landed Cost Allocations,
-- Stock Batches, and Transactional Receiving / Landed Cost RPCs.

-- =====================================================================
-- 1. Warehouses (single central warehouse by default, multi-warehouse ready)
-- =====================================================================
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_fr text not null,
  name_ar text not null,
  city text not null default 'Tunis',
  address text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.warehouses (code, name_fr, name_ar, city, address, is_default, is_active)
values ('CENTRAL', 'Entrepôt Central Tunis', 'المستودع المركزي تونس', 'Tunis', 'Zone Industrielle Charguia II', true, true)
on conflict (code) do nothing;

-- =====================================================================
-- 2. Historical Multi-Currency Exchange Rates (never overwrite past rows)
-- =====================================================================
create table if not exists public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  currency_code text not null check (currency_code in ('TND', 'CNY', 'USD', 'EUR')),
  rate_to_tnd numeric(14,4) not null check (rate_to_tnd > 0),
  effective_date date not null default current_date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_exchange_rates_curr_date on public.exchange_rates(currency_code, effective_date desc, created_at desc);

insert into public.exchange_rates (currency_code, rate_to_tnd, effective_date, notes)
select v.code, v.rate, current_date, v.note
from (values
  ('TND', 1.0000::numeric, 'Devise de référence'),
  ('CNY', 0.4350::numeric, 'Yuan chinois (Import Chine)'),
  ('USD', 3.1200::numeric, 'Dollar américain'),
  ('EUR', 3.3600::numeric, 'Euro')
) as v(code, rate, note)
where not exists (select 1 from public.exchange_rates er where er.currency_code = v.code);

-- =====================================================================
-- 3. Suppliers (China & Local) + Supplier Payments
-- =====================================================================
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  company_name text,
  country text not null default 'China',
  contact_person text,
  email text,
  phone text,
  address text,
  website text,
  payment_terms text default '30% acompte / 70% avant expédition',
  currency text not null default 'CNY' check (currency in ('TND', 'CNY', 'USD', 'EUR')),
  lead_time_days integer not null default 25 check (lead_time_days >= 0),
  rating numeric(2,1) not null default 4.5 check (rating >= 0 and rating <= 5),
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.suppliers (name, company_name, country, contact_person, email, phone, payment_terms, currency, lead_time_days, rating, notes)
select v.name, v.company, v.country, v.contact, v.email, v.phone, v.terms, v.curr, v.lead, v.rating, v.notes
from (values
  ('Shenzhen Aura Acoustics', 'Shenzhen Aura Acoustics Co., Ltd.', 'China', 'Li Wei', 'export@aura-sz.cn', '+86 755 8801 4420', '30% TT / 70% avant B/L', 'CNY', 22, 4.8::numeric, 'Fournisseur principal audio & accessoires électroniques'),
  ('Guangzhou Noura Home', 'Guangzhou Home & Textile Imp/Exp Ltd.', 'China', 'Chen Mei', 'sales@gz-nourahome.cn', '+86 20 8321 9012', 'T/T 30/70', 'USD', 30, 4.6::numeric, 'Petit électroménager, céramique et textile')
) as v(name, company, country, contact, email, phone, terms, curr, lead, rating, notes)
where not exists (select 1 from public.suppliers s where s.name = v.name);

-- =====================================================================
-- 4. Multi-Currency Purchase Orders & Line Items
-- =====================================================================
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SENT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED')),
  currency text not null default 'CNY' check (currency in ('TND', 'CNY', 'USD', 'EUR')),
  exchange_rate numeric(14,4) not null check (exchange_rate > 0),
  discount_foreign numeric(14,4) not null default 0,
  subtotal_foreign numeric(14,4) not null default 0,
  total_foreign numeric(14,4) not null default 0,
  total_tnd numeric(12,3) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid')),
  expected_at date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_po_supplier on public.purchase_orders(supplier_id);
create index if not exists idx_po_status on public.purchase_orders(status);

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  sku text not null,
  product_name text not null,
  quantity_ordered integer not null check (quantity_ordered > 0),
  quantity_received integer not null default 0 check (quantity_received >= 0),
  unit_cost_foreign numeric(14,4) not null check (unit_cost_foreign >= 0),
  unit_weight_grams integer not null default 0 check (unit_weight_grams >= 0),
  unit_volume_cm3 numeric(12,2) not null default 0 check (unit_volume_cm3 >= 0),
  landed_unit_cost_tnd numeric(12,3),
  created_at timestamptz not null default now()
);

create index if not exists idx_po_items_po on public.purchase_order_items(purchase_order_id);
create index if not exists idx_po_items_variant on public.purchase_order_items(variant_id);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  amount_foreign numeric(14,4) not null check (amount_foreign > 0),
  currency text not null default 'CNY' check (currency in ('TND', 'CNY', 'USD', 'EUR')),
  exchange_rate numeric(14,4) not null check (exchange_rate > 0),
  amount_tnd numeric(12,3) not null check (amount_tnd > 0),
  payment_method text not null default 'wire_transfer',
  reference text,
  paid_at timestamptz not null default now(),
  notes text,
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists idx_supplier_payments_supplier on public.supplier_payments(supplier_id);

-- =====================================================================
-- 5. Import Shipments, Import Expenses & Landed Cost Allocations
-- =====================================================================
create table if not exists public.import_shipments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  supplier_id uuid references public.suppliers(id) on delete set null,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  shipping_company text,
  origin_country text not null default 'China',
  destination_city text not null default 'Tunis',
  transport_method text not null default 'sea' check (transport_method in ('sea', 'air', 'express', 'land')),
  tracking_number text,
  status text not null default 'PREPARING' check (status in ('PREPARING', 'SHIPPED', 'IN_TRANSIT', 'CUSTOMS_CLEARANCE', 'ARRIVED', 'COMPLETED')),
  shipped_at date,
  estimated_arrival date,
  actual_arrival date,
  allocation_method text not null default 'value' check (allocation_method in ('quantity', 'weight', 'volume', 'value', 'manual')),
  total_expenses_tnd numeric(12,3) not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_import_shipments_po on public.import_shipments(purchase_order_id);

create table if not exists public.import_expenses (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.import_shipments(id) on delete cascade,
  expense_type text not null check (expense_type in ('shipping', 'customs', 'insurance', 'taxes', 'handling', 'other')),
  label text not null,
  amount_foreign numeric(14,4) not null check (amount_foreign >= 0),
  currency text not null default 'TND' check (currency in ('TND', 'CNY', 'USD', 'EUR')),
  exchange_rate numeric(14,4) not null default 1 check (exchange_rate > 0),
  amount_tnd numeric(12,3) not null check (amount_tnd >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_import_expenses_shipment on public.import_expenses(shipment_id);

create table if not exists public.landed_cost_allocations (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.import_shipments(id) on delete cascade,
  purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  allocation_method text not null,
  quantity integer not null check (quantity > 0),
  base_purchase_tnd numeric(12,3) not null,
  allocated_expenses_tnd numeric(12,3) not null,
  total_landed_tnd numeric(12,3) not null,
  unit_landed_cost_tnd numeric(12,3) not null,
  calculated_at timestamptz not null default now()
);

create index if not exists idx_landed_alloc_shipment on public.landed_cost_allocations(shipment_id);

-- =====================================================================
-- 6. Stock Batches (traceability per import/PO lot)
-- =====================================================================
create table if not exists public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  batch_code text not null,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  shipment_id uuid references public.import_shipments(id) on delete set null,
  quantity_initial integer not null check (quantity_initial > 0),
  quantity_remaining integer not null check (quantity_remaining >= 0),
  unit_landed_cost_tnd numeric(12,3) not null check (unit_landed_cost_tnd >= 0),
  received_at timestamptz not null default now()
);

create index if not exists idx_stock_batches_variant on public.stock_batches(variant_id);

-- =====================================================================
-- 7. Transactional RPCs: Apply Landed Cost & Receive PO Into Stock
-- =====================================================================
create or replace function public.apply_shipment_landed_cost(
  _shipment_id uuid,
  _allocation_method text,
  _allocations jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_item_id uuid;
  v_prod_id uuid;
  v_var_id uuid;
  v_qty integer;
  v_base numeric(12,3);
  v_exp numeric(12,3);
  v_total numeric(12,3);
  v_unit numeric(12,3);
  v_count integer := 0;
  v_exp_sum numeric(12,3) := 0;
begin
  if not public.has_permission('imports.manage') then
    raise exception 'forbidden';
  end if;

  select coalesce(sum(amount_tnd), 0) into v_exp_sum
  from public.import_expenses
  where shipment_id = _shipment_id;

  update public.import_shipments
  set allocation_method = _allocation_method,
      total_expenses_tnd = v_exp_sum,
      updated_at = now()
  where id = _shipment_id;

  for v_row in select * from jsonb_array_elements(_allocations)
  loop
    v_item_id := (v_row->>'purchase_order_item_id')::uuid;
    v_prod_id := (v_row->>'product_id')::uuid;
    v_var_id := (v_row->>'variant_id')::uuid;
    v_qty := greatest(1, (v_row->>'quantity')::integer);
    v_base := round((v_row->>'base_purchase_tnd')::numeric, 3);
    v_exp := round((v_row->>'allocated_expenses_tnd')::numeric, 3);
    v_total := round((v_row->>'total_landed_tnd')::numeric, 3);
    v_unit := round((v_row->>'unit_landed_cost_tnd')::numeric, 3);

    insert into public.landed_cost_allocations (
      shipment_id, purchase_order_item_id, product_id, variant_id,
      allocation_method, quantity, base_purchase_tnd, allocated_expenses_tnd,
      total_landed_tnd, unit_landed_cost_tnd
    )
    values (
      _shipment_id, v_item_id, v_prod_id, v_var_id,
      _allocation_method, v_qty, v_base, v_exp, v_total, v_unit
    );

    update public.purchase_order_items
    set landed_unit_cost_tnd = v_unit
    where id = v_item_id;

    update public.products
    set landed_cost = v_unit, updated_at = now()
    where id = v_prod_id;

    insert into public.variant_costs (variant_id, cost_price)
    values (v_var_id, v_unit)
    on conflict (variant_id) do update
      set cost_price = excluded.cost_price, updated_at = now();

    v_count := v_count + 1;
  end loop;

  perform public.log_audit_event(
    'erp',
    'imports.landed_cost_applied',
    'Coût de revient (Landed Cost) calculé et appliqué sur ' || v_count || ' ligne(s) (' || _allocation_method || ')',
    'import_shipment',
    _shipment_id::text,
    jsonb_build_object('count', v_count, 'method', _allocation_method, 'total_expenses_tnd', v_exp_sum)
  );

  return v_count;
end;
$$;

revoke all on function public.apply_shipment_landed_cost(uuid, text, jsonb) from public;
grant execute on function public.apply_shipment_landed_cost(uuid, text, jsonb) to authenticated;

create or replace function public.receive_purchase_order_item(
  _po_item_id uuid,
  _qty integer,
  _shipment_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.purchase_order_items%rowtype;
  v_po public.purchase_orders%rowtype;
  v_remaining integer;
  v_unit_tnd numeric(12,3);
  v_batch_code text;
  v_all_received boolean;
  v_new_status text;
  v_wh_id uuid;
begin
  if not (public.has_permission('purchases.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  if _qty is null or _qty <= 0 then
    raise exception 'La quantité reçue doit être supérieure à 0.';
  end if;

  select * into v_item from public.purchase_order_items where id = _po_item_id for update;
  if not found then
    raise exception 'Ligne de commande fournisseur introuvable.';
  end if;

  select * into v_po from public.purchase_orders where id = v_item.purchase_order_id for update;
  if v_po.status in ('CANCELLED', 'CLOSED') then
    raise exception 'Impossible de réceptionner un bon de commande annulé ou clôturé.';
  end if;

  v_remaining := v_item.quantity_ordered - v_item.quantity_received;
  if _qty > v_remaining then
    raise exception 'Quantité reçue (%) supérieure au reliquat (%).', _qty, v_remaining;
  end if;

  v_unit_tnd := coalesce(v_item.landed_unit_cost_tnd, round(v_item.unit_cost_foreign * v_po.exchange_rate, 3));
  v_batch_code := v_po.po_number || '-' || to_char(now(), 'YYMMDD-HH24MI');

  select coalesce(v_po.warehouse_id, (select id from public.warehouses where is_default = true limit 1))
  into v_wh_id;

  -- Update PO line received quantity
  update public.purchase_order_items
  set quantity_received = quantity_received + _qty
  where id = _po_item_id;

  -- Record traceable stock batch
  insert into public.stock_batches (
    batch_code, variant_id, product_id, warehouse_id,
    purchase_order_id, shipment_id, quantity_initial, quantity_remaining, unit_landed_cost_tnd
  )
  values (
    v_batch_code, v_item.variant_id, v_item.product_id, v_wh_id,
    v_po.id, _shipment_id, _qty, _qty, v_unit_tnd
  );

  -- Increment physical/available inventory atomically
  insert into public.inventory (variant_id, available, reserved, low_stock_threshold)
  values (v_item.variant_id, _qty, 0, 5)
  on conflict (variant_id) do update
    set available = public.inventory.available + _qty,
        updated_at = now();

  -- Record stock movement for full traceability
  insert into public.stock_movements (
    variant_id, movement_type, quantity_delta, bucket, reason, created_by
  )
  values (
    v_item.variant_id, 'incoming_received', _qty, 'available',
    'Réception ' || v_po.po_number || ' (lot ' || v_batch_code || ' · ' || v_unit_tnd || ' DT)',
    auth.uid()
  );

  -- Update landed cost snapshot on product & variant
  update public.products set landed_cost = v_unit_tnd, updated_at = now() where id = v_item.product_id;
  insert into public.variant_costs (variant_id, cost_price)
  values (v_item.variant_id, v_unit_tnd)
  on conflict (variant_id) do update
    set cost_price = excluded.cost_price, updated_at = now();

  -- Transition PO status cleanly
  select not exists (
    select 1 from public.purchase_order_items
    where purchase_order_id = v_po.id and quantity_received < quantity_ordered
  ) into v_all_received;

  v_new_status := case when v_all_received then 'RECEIVED' else 'PARTIALLY_RECEIVED' end;
  update public.purchase_orders set status = v_new_status, updated_at = now() where id = v_po.id;

  perform public.log_audit_event(
    'erp',
    'purchases.item_received',
    'Réception stock +' || _qty || ' × ' || v_item.sku || ' (' || v_po.po_number || ')',
    'purchase_order',
    v_po.id::text,
    jsonb_build_object('po_item_id', _po_item_id, 'qty', _qty, 'batch_code', v_batch_code, 'unit_landed_cost_tnd', v_unit_tnd)
  );

  return jsonb_build_object('status', v_new_status, 'batch_code', v_batch_code, 'unit_landed_cost_tnd', v_unit_tnd);
end;
$$;

revoke all on function public.receive_purchase_order_item(uuid, integer, uuid) from public;
grant execute on function public.receive_purchase_order_item(uuid, integer, uuid) to authenticated;

-- =====================================================================
-- 8. RLS + Explicit Table GRANTs (zero 403s!)
-- =====================================================================
alter table public.warehouses enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.import_shipments enable row level security;
alter table public.import_expenses enable row level security;
alter table public.landed_cost_allocations enable row level security;
alter table public.stock_batches enable row level security;

grant select, insert, update, delete on table public.warehouses to authenticated;
grant select, insert, update, delete on table public.exchange_rates to authenticated;
grant select, insert, update, delete on table public.suppliers to authenticated;
grant select, insert, update, delete on table public.supplier_payments to authenticated;
grant select, insert, update, delete on table public.purchase_orders to authenticated;
grant select, insert, update, delete on table public.purchase_order_items to authenticated;
grant select, insert, update, delete on table public.import_shipments to authenticated;
grant select, insert, update, delete on table public.import_expenses to authenticated;
grant select, insert, update, delete on table public.landed_cost_allocations to authenticated;
grant select, insert, update, delete on table public.stock_batches to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouses' and policyname='warehouses_staff_all') then
    create policy "warehouses_staff_all" on public.warehouses for all to authenticated using (public.is_staff()) with check (public.has_permission('inventory.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='exchange_rates' and policyname='exchange_rates_staff_all') then
    create policy "exchange_rates_staff_all" on public.exchange_rates for all to authenticated using (public.is_staff()) with check (public.has_permission('imports.manage') or public.has_permission('purchases.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='suppliers' and policyname='suppliers_staff_all') then
    create policy "suppliers_staff_all" on public.suppliers for all to authenticated using (public.is_staff()) with check (public.has_permission('suppliers.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='supplier_payments' and policyname='supplier_payments_staff_all') then
    create policy "supplier_payments_staff_all" on public.supplier_payments for all to authenticated using (public.has_permission('suppliers.manage') or public.has_permission('finances.view') or public.is_admin()) with check (public.has_permission('suppliers.manage') or public.has_permission('finances.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='purchase_orders' and policyname='purchase_orders_staff_all') then
    create policy "purchase_orders_staff_all" on public.purchase_orders for all to authenticated using (public.is_staff()) with check (public.has_permission('purchases.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='purchase_order_items' and policyname='purchase_order_items_staff_all') then
    create policy "purchase_order_items_staff_all" on public.purchase_order_items for all to authenticated using (public.is_staff()) with check (public.has_permission('purchases.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='import_shipments' and policyname='import_shipments_staff_all') then
    create policy "import_shipments_staff_all" on public.import_shipments for all to authenticated using (public.is_staff()) with check (public.has_permission('imports.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='import_expenses' and policyname='import_expenses_staff_all') then
    create policy "import_expenses_staff_all" on public.import_expenses for all to authenticated using (public.is_staff()) with check (public.has_permission('imports.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='landed_cost_allocations' and policyname='landed_cost_allocations_staff_all') then
    create policy "landed_cost_allocations_staff_all" on public.landed_cost_allocations for all to authenticated using (public.is_staff()) with check (public.has_permission('imports.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='stock_batches' and policyname='stock_batches_staff_all') then
    create policy "stock_batches_staff_all" on public.stock_batches for all to authenticated using (public.is_staff()) with check (public.has_permission('inventory.manage') or public.has_permission('purchases.manage') or public.is_admin());
  end if;
end $$;

-- ===== 0027_fix_erp_rpc_columns.sql =====
-- Fix ERP RPCs to match exact column names: variant_costs(cost) and inventory_movements(variant_id, sku, movement_type, quantity, to_bucket, reason, created_by).

create or replace function public.apply_shipment_landed_cost(
  _shipment_id uuid,
  _allocation_method text,
  _allocations jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_item_id uuid;
  v_prod_id uuid;
  v_var_id uuid;
  v_qty integer;
  v_base numeric(12,3);
  v_exp numeric(12,3);
  v_total numeric(12,3);
  v_unit numeric(12,3);
  v_count integer := 0;
  v_exp_sum numeric(12,3) := 0;
begin
  if not public.has_permission('imports.manage') then
    raise exception 'forbidden';
  end if;

  select coalesce(sum(amount_tnd), 0) into v_exp_sum
  from public.import_expenses
  where shipment_id = _shipment_id;

  update public.import_shipments
  set allocation_method = _allocation_method,
      total_expenses_tnd = v_exp_sum,
      updated_at = now()
  where id = _shipment_id;

  for v_row in select * from jsonb_array_elements(_allocations)
  loop
    v_item_id := (v_row->>'purchase_order_item_id')::uuid;
    v_prod_id := (v_row->>'product_id')::uuid;
    v_var_id := (v_row->>'variant_id')::uuid;
    v_qty := greatest(1, (v_row->>'quantity')::integer);
    v_base := round((v_row->>'base_purchase_tnd')::numeric, 3);
    v_exp := round((v_row->>'allocated_expenses_tnd')::numeric, 3);
    v_total := round((v_row->>'total_landed_tnd')::numeric, 3);
    v_unit := round((v_row->>'unit_landed_cost_tnd')::numeric, 3);

    insert into public.landed_cost_allocations (
      shipment_id, purchase_order_item_id, product_id, variant_id,
      allocation_method, quantity, base_purchase_tnd, allocated_expenses_tnd,
      total_landed_tnd, unit_landed_cost_tnd
    )
    values (
      _shipment_id, v_item_id, v_prod_id, v_var_id,
      _allocation_method, v_qty, v_base, v_exp, v_total, v_unit
    );

    update public.purchase_order_items
    set landed_unit_cost_tnd = v_unit
    where id = v_item_id;

    update public.products
    set landed_cost = v_unit, updated_at = now()
    where id = v_prod_id;

    insert into public.variant_costs (variant_id, cost)
    values (v_var_id, v_unit)
    on conflict (variant_id) do update
      set cost = excluded.cost, updated_at = now();

    v_count := v_count + 1;
  end loop;

  perform public.log_audit_event(
    'erp',
    'imports.landed_cost_applied',
    'Coût de revient (Landed Cost) calculé et appliqué sur ' || v_count || ' ligne(s) (' || _allocation_method || ')',
    'import_shipment',
    _shipment_id::text,
    jsonb_build_object('count', v_count, 'method', _allocation_method, 'total_expenses_tnd', v_exp_sum)
  );

  return v_count;
end;
$$;

create or replace function public.receive_purchase_order_item(
  _po_item_id uuid,
  _qty integer,
  _shipment_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.purchase_order_items%rowtype;
  v_po public.purchase_orders%rowtype;
  v_remaining integer;
  v_unit_tnd numeric(12,3);
  v_batch_code text;
  v_all_received boolean;
  v_new_status text;
  v_wh_id uuid;
begin
  if not (public.has_permission('purchases.manage') or public.has_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  if _qty is null or _qty <= 0 then
    raise exception 'La quantité reçue doit être supérieure à 0.';
  end if;

  select * into v_item from public.purchase_order_items where id = _po_item_id for update;
  if not found then
    raise exception 'Ligne de commande fournisseur introuvable.';
  end if;

  select * into v_po from public.purchase_orders where id = v_item.purchase_order_id for update;
  if v_po.status in ('CANCELLED', 'CLOSED') then
    raise exception 'Impossible de réceptionner un bon de commande annulé ou clôturé.';
  end if;

  v_remaining := v_item.quantity_ordered - v_item.quantity_received;
  if _qty > v_remaining then
    raise exception 'Quantité reçue (%) supérieure au reliquat (%).', _qty, v_remaining;
  end if;

  v_unit_tnd := coalesce(v_item.landed_unit_cost_tnd, round(v_item.unit_cost_foreign * v_po.exchange_rate, 3));
  v_batch_code := v_po.po_number || '-' || to_char(now(), 'YYMMDD-HH24MI');

  select coalesce(v_po.warehouse_id, (select id from public.warehouses where is_default = true limit 1))
  into v_wh_id;

  update public.purchase_order_items
  set quantity_received = quantity_received + _qty
  where id = _po_item_id;

  insert into public.stock_batches (
    batch_code, variant_id, product_id, warehouse_id,
    purchase_order_id, shipment_id, quantity_initial, quantity_remaining, unit_landed_cost_tnd
  )
  values (
    v_batch_code, v_item.variant_id, v_item.product_id, v_wh_id,
    v_po.id, _shipment_id, _qty, _qty, v_unit_tnd
  );

  insert into public.inventory (variant_id, available, reserved, low_stock_threshold)
  values (v_item.variant_id, _qty, 0, 5)
  on conflict (variant_id) do update
    set available = public.inventory.available + _qty,
        updated_at = now();

  insert into public.inventory_movements (
    variant_id, sku, movement_type, quantity, to_bucket, reason, created_by
  )
  values (
    v_item.variant_id, v_item.sku, 'incoming_received', _qty, 'available',
    'Réception ' || v_po.po_number || ' (lot ' || v_batch_code || ' · ' || v_unit_tnd || ' DT)',
    auth.uid()
  );

  update public.products set landed_cost = v_unit_tnd, updated_at = now() where id = v_item.product_id;
  insert into public.variant_costs (variant_id, cost)
  values (v_item.variant_id, v_unit_tnd)
  on conflict (variant_id) do update
    set cost = excluded.cost, updated_at = now();

  select not exists (
    select 1 from public.purchase_order_items
    where purchase_order_id = v_po.id and quantity_received < quantity_ordered
  ) into v_all_received;

  v_new_status := case when v_all_received then 'RECEIVED' else 'PARTIALLY_RECEIVED' end;
  update public.purchase_orders set status = v_new_status, updated_at = now() where id = v_po.id;

  perform public.log_audit_event(
    'erp',
    'purchases.item_received',
    'Réception stock +' || _qty || ' × ' || v_item.sku || ' (' || v_po.po_number || ')',
    'purchase_order',
    v_po.id::text,
    jsonb_build_object('po_item_id', _po_item_id, 'qty', _qty, 'batch_code', v_batch_code, 'unit_landed_cost_tnd', v_unit_tnd)
  );

  return jsonb_build_object('status', v_new_status, 'batch_code', v_batch_code, 'unit_landed_cost_tnd', v_unit_tnd);
end;
$$;

-- ===== 0028_delivery_crm_notifications.sql =====
-- Lot 3: Delivery Adapters, COD Reconciliation, CRM Segmentation / Notes / Consents,
-- and Bilingual FR/AR Notification Templates & Center.

-- =====================================================================
-- 1. Delivery Providers (Configurable Tunisian Carrier Adapters)
-- =====================================================================
create table if not exists public.delivery_providers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  adapter_type text not null default 'csv' check (adapter_type in ('api', 'csv', 'manual')),
  api_base_url text,
  default_fee_tnd numeric(12,3) not null default 7.000,
  cod_commission_pct numeric(5,2) not null default 0.00,
  return_fee_tnd numeric(12,3) not null default 5.000,
  is_active boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.delivery_providers (code, name, adapter_type, default_fee_tnd, cod_commission_pct, return_fee_tnd) values
  ('first_delivery', 'First Delivery Tunisie', 'csv', 7.000, 1.00, 5.000),
  ('aramex_tn', 'Aramex Tunisie', 'api', 8.000, 1.50, 6.000),
  ('navex', 'Navex Express', 'csv', 7.000, 0.50, 5.000),
  ('internal_fleet', 'Livraison Interne Maison Noura', 'manual', 6.000, 0.00, 0.000)
on conflict (code) do nothing;

-- =====================================================================
-- 2. Delivery Shipments & COD Reconciliation
-- =====================================================================
create table if not exists public.delivery_shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_reference text not null,
  customer_name text not null,
  customer_phone text not null,
  city text not null,
  address text not null,
  provider_id uuid references public.delivery_providers(id) on delete set null,
  tracking_number text,
  status text not null default 'created' check (
    status in ('created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'failed_delivery', 'returned_to_origin')
  ),
  cod_amount_tnd numeric(12,3) not null default 0,
  carrier_fee_tnd numeric(12,3) not null default 0,
  carrier_commission_tnd numeric(12,3) not null default 0,
  net_payable_tnd numeric(12,3) not null default 0,
  reconciliation_status text not null default 'unreconciled' check (reconciliation_status in ('unreconciled', 'reconciled')),
  reconciled_at timestamptz,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_shipments_order on public.delivery_shipments(order_id);
create index if not exists idx_delivery_shipments_status on public.delivery_shipments(status, reconciliation_status);

create or replace function public.reconcile_cod_shipment(_shipment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.delivery_shipments%rowtype;
  v_net numeric(12,3);
begin
  if not (public.has_permission('delivery.manage') or public.has_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_ship from public.delivery_shipments where id = _shipment_id for update;
  if not found then
    raise exception 'Expédition introuvable.';
  end if;

  v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));

  update public.delivery_shipments
  set reconciliation_status = 'reconciled',
      net_payable_tnd = v_net,
      reconciled_at = now(),
      updated_at = now()
  where id = _shipment_id;

  perform public.log_audit_event(
    'delivery',
    'delivery.cod_reconciled',
    'COD réconcilié pour ' || v_ship.order_reference || ' (net à recevoir : ' || v_net || ' DT)',
    'delivery_shipment',
    _shipment_id::text,
    jsonb_build_object('order_reference', v_ship.order_reference, 'cod_amount_tnd', v_ship.cod_amount_tnd, 'net_payable_tnd', v_net)
  );

  return jsonb_build_object('reconciled', true, 'net_payable_tnd', v_net);
end;
$$;

revoke all on function public.reconcile_cod_shipment(uuid) from public;
grant execute on function public.reconcile_cod_shipment(uuid) to authenticated;

-- =====================================================================
-- 3. CRM: Segments, Customer Notes & Communication Consents
-- =====================================================================
create table if not exists public.crm_segments (
  code text primary key,
  name_fr text not null,
  name_ar text not null,
  description_fr text not null,
  description_ar text not null,
  segment_type text not null default 'auto' check (segment_type in ('auto', 'manual')),
  display_order integer not null default 0
);

insert into public.crm_segments (code, name_fr, name_ar, description_fr, description_ar, display_order) values
  ('vip', 'Clients VIP', 'حرفاء VIP', 'Clients avec 3+ commandes ou 500+ DT dépensés', 'حرفاء لديهم 3+ طلبات أو أكثر من 500 د.ت', 1),
  ('high_value', 'Gros paniers', 'قيمة عالية', 'Panier moyen supérieur à 200 DT', 'متوسط سلة يفوق 200 د.ت', 2),
  ('returning', 'Clients fidèles', 'حرفاء متكررون', '2 commandes ou plus', 'طلبان أو أكثر', 3),
  ('new', 'Nouveaux clients', 'حرفاء جدد', 'Première commande récente', 'أول طلبية حديثة', 4),
  ('inactive', 'Inactifs (+60j)', 'غير نشطين (+60ي)', 'Aucune commande depuis 60 jours', 'بدون طلبية منذ 60 يوماً', 5),
  ('frequent_returns', 'Retours / Annulations', 'إرجاع / إلغاء', 'Au moins une commande annulée ou retournée', 'طلبية ملغاة أو مُرجعة على الأقل', 6)
on conflict (code) do nothing;

create table if not exists public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_key text not null,
  author_id uuid references auth.users(id) on delete set null,
  author_email text,
  channel text not null default 'internal' check (channel in ('internal', 'phone', 'whatsapp', 'email', 'sms')),
  note text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_notes_key on public.customer_notes(customer_key, created_at desc);

create table if not exists public.customer_consents (
  customer_key text primary key,
  email_opt_in boolean not null default true,
  sms_opt_in boolean not null default true,
  whatsapp_opt_in boolean not null default true,
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- 4. Centralized Bilingual FR/AR Notifications & Templates
-- =====================================================================
create table if not exists public.notification_templates (
  event_key text primary key,
  name_fr text not null,
  name_ar text not null,
  channel text not null default 'whatsapp' check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  subject_fr text not null,
  subject_ar text not null,
  body_fr text not null,
  body_ar text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.notification_templates (event_key, name_fr, name_ar, channel, subject_fr, subject_ar, body_fr, body_ar) values
  ('order_created', 'Nouvelle commande reçue', 'طلبية جديدة', 'whatsapp', 'Confirmation commande {{ref}}', 'تأكيد الطلبية {{ref}}', 'Bonjour {{name}}, votre commande {{ref}} ({{total}} DT — paiement à la livraison) est bien enregistrée chez Maison Noura.', 'مرحباً {{name}}، تم تسجيل طلبيتك {{ref}} بقيمة {{total}} د.ت (الدفع عند الاستلام) لدى دار نورة.'),
  ('order_confirmed', 'Commande confirmée', 'تم تأكيد الطلبية', 'sms', 'Commande {{ref}} confirmée', 'تم تأكيد {{ref}}', 'Votre commande {{ref}} est confirmée et en cours de préparation. Livraison prévue sous 24-48h.', 'تم تأكيد طلبيتك {{ref}} وهي قيد التجهيز. التوصيل خلال 24-48 ساعة.'),
  ('order_shipped', 'Colis expédié', 'تم شحن الطرد', 'whatsapp', 'Colis en route — {{ref}}', 'طردك في الطريق — {{ref}}', 'Bonne nouvelle {{name}} ! Votre colis {{ref}} a été remis au transporteur ({{tracking}}).', 'خبر سار {{name}}! تم تسليم طردك {{ref}} لشركة التوصيل ({{tracking}}).'),
  ('order_delivered', 'Commande livrée & avis', 'تم التوصيل وطلب تقييم', 'email', 'Merci pour votre commande {{ref}}', 'شكراً لطلبك {{ref}}', 'Merci {{name}} pour votre confiance ! Partagez votre avis sur Maison Noura.', 'شكراً {{name}} لثقتك بنا! شاركنا تقييمك على دار نورة.'),
  ('low_stock', 'Alerte stock faible', 'تنبيه انخفاض المخزون', 'in_app', 'Stock critique : {{sku}}', 'مخزون منخفض: {{sku}}', 'Le produit {{product}} ({{sku}}) passe sous le seuil critique ({{available}} restants).', 'المنتج {{product}} ({{sku}}) أقل من الحد الأدنى ({{available}} متبقية).'),
  ('import_arrived', 'Arrivage import Chine', 'وصول شحنة الاستيراد', 'in_app', 'Import {{ref}} arrivé', 'وصول شحنة {{ref}}', 'L''expédition {{ref}} est arrivée à Tunis et prête pour le calcul du Landed Cost et la réception.', 'وصلت الشحنة {{ref}} إلى تونس وهي جاهزة لحساب تكلفة الهبوط والاستلام.'),
  ('abandoned_cart', 'Relance panier abandonné', 'تذكير بالسلة المتروكة', 'whatsapp', 'Votre panier vous attend', 'سلتك في انتظارك', 'Bonjour {{name}}, vos articles Maison Noura sont toujours disponibles. Paiement à la livraison sans risque !', 'مرحباً {{name}}، منتجاتك في دار نورة لا تزال متوفرة مع الدفع عند الاستلام!')
on conflict (event_key) do nothing;

alter table public.notifications
  add column if not exists event_key text,
  add column if not exists channel text not null default 'in_app',
  add column if not exists title_ar text,
  add column if not exists body_ar text,
  add column if not exists status text not null default 'sent';

create index if not exists idx_notifications_created on public.notifications(created_at desc);

-- =====================================================================
-- 5. RLS + Explicit Table GRANTs (zero 403s!)
-- =====================================================================
alter table public.delivery_providers enable row level security;
alter table public.delivery_shipments enable row level security;
alter table public.crm_segments enable row level security;
alter table public.customer_notes enable row level security;
alter table public.customer_consents enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notifications enable row level security;

grant select, insert, update, delete on table public.delivery_providers to authenticated;
grant select, insert, update, delete on table public.delivery_shipments to authenticated;
grant select, insert, update, delete on table public.crm_segments to authenticated;
grant select, insert, update, delete on table public.customer_notes to authenticated;
grant select, insert, update, delete on table public.customer_consents to authenticated;
grant select, insert, update, delete on table public.notification_templates to authenticated;
grant select, insert, update, delete on table public.notifications to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='delivery_providers' and policyname='delivery_providers_staff_all') then
    create policy "delivery_providers_staff_all" on public.delivery_providers for all to authenticated using (public.is_staff()) with check (public.has_permission('delivery.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='delivery_shipments' and policyname='delivery_shipments_staff_all') then
    create policy "delivery_shipments_staff_all" on public.delivery_shipments for all to authenticated using (public.is_staff()) with check (public.has_permission('delivery.manage') or public.has_permission('orders.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='crm_segments' and policyname='crm_segments_staff_all') then
    create policy "crm_segments_staff_all" on public.crm_segments for all to authenticated using (public.is_staff()) with check (public.has_permission('customers.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='customer_notes' and policyname='customer_notes_staff_all') then
    create policy "customer_notes_staff_all" on public.customer_notes for all to authenticated using (public.is_staff()) with check (public.has_permission('customers.manage') or public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='customer_consents' and policyname='customer_consents_staff_all') then
    create policy "customer_consents_staff_all" on public.customer_consents for all to authenticated using (public.is_staff()) with check (public.has_permission('customers.manage') or public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notification_templates' and policyname='notification_templates_staff_all') then
    create policy "notification_templates_staff_all" on public.notification_templates for all to authenticated using (public.is_staff()) with check (public.has_permission('settings.manage') or public.has_permission('marketing.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname='notifications_staff_all') then
    create policy "notifications_staff_all" on public.notifications for all to authenticated using (user_id = auth.uid() or public.is_staff()) with check (public.is_staff() or user_id = auth.uid());
  end if;
end $$;

-- ===== 0029_marketing_meta_abandoned_carts.sql =====
-- Lot 4: Marketing Center, Official Meta Business Integration (Pixel, CAPI, Catalog),
-- Marketing Campaigns, and Abandoned Cart Recovery.

-- =====================================================================
-- 1. Meta Business Configuration (Secrets locked server-side)
-- =====================================================================
create table if not exists public.meta_integration_settings (
  id boolean primary key default true check (id),
  pixel_id text,
  ad_account_id text,
  catalog_id text,
  capi_access_token text,
  test_event_code text,
  pixel_enabled boolean not null default false,
  capi_enabled boolean not null default false,
  connection_status text not null default 'not_configured' check (connection_status in ('not_configured', 'connected', 'error')),
  last_error text,
  last_sync_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.meta_integration_settings (id) values (true) on conflict (id) do nothing;

alter table public.meta_integration_settings enable row level security;
revoke all on table public.meta_integration_settings from anon, authenticated;

-- Public safe Pixel ID check (NO secrets returned)
create or replace function public.get_meta_pixel_public_config()
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'pixel_id', case when pixel_enabled then nullif(btrim(coalesce(pixel_id, '')), '') else null end,
        'pixel_enabled', pixel_enabled,
        'capi_enabled', capi_enabled
      )
      from public.meta_integration_settings
      where id = true
    ),
    jsonb_build_object('pixel_id', null, 'pixel_enabled', false, 'capi_enabled', false)
  );
$$;

revoke all on function public.get_meta_pixel_public_config() from public;
grant execute on function public.get_meta_pixel_public_config() to anon, authenticated;

-- Admin masked status
create or replace function public.admin_get_meta_settings_status()
returns table (
  pixel_id text,
  ad_account_id text,
  catalog_id text,
  has_access_token boolean,
  access_token_hint text,
  test_event_code text,
  pixel_enabled boolean,
  capi_enabled boolean,
  connection_status text,
  last_error text,
  last_sync_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  return query
  select
    s.pixel_id,
    s.ad_account_id,
    s.catalog_id,
    nullif(btrim(coalesce(s.capi_access_token, '')), '') is not null,
    public.mask_secret_hint(s.capi_access_token),
    s.test_event_code,
    s.pixel_enabled,
    s.capi_enabled,
    s.connection_status,
    s.last_error,
    s.last_sync_at
  from public.meta_integration_settings s
  where s.id = true;
end;
$$;

revoke all on function public.admin_get_meta_settings_status() from public;
grant execute on function public.admin_get_meta_settings_status() to authenticated;

create or replace function public.admin_save_meta_settings(
  _pixel_id text default null,
  _ad_account_id text default null,
  _catalog_id text default null,
  _capi_access_token text default null,
  _clear_token boolean default false,
  _test_event_code text default null,
  _pixel_enabled boolean default null,
  _capi_enabled boolean default null,
  _connection_status text default null,
  _last_error text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  insert into public.meta_integration_settings (id) values (true) on conflict (id) do nothing;

  update public.meta_integration_settings
  set
    pixel_id = case when _pixel_id is not null then nullif(btrim(_pixel_id), '') else pixel_id end,
    ad_account_id = case when _ad_account_id is not null then nullif(btrim(_ad_account_id), '') else ad_account_id end,
    catalog_id = case when _catalog_id is not null then nullif(btrim(_catalog_id), '') else catalog_id end,
    capi_access_token = case
      when coalesce(_clear_token, false) then null
      when nullif(btrim(coalesce(_capi_access_token, '')), '') is not null then btrim(_capi_access_token)
      else capi_access_token
    end,
    test_event_code = case when _test_event_code is not null then nullif(btrim(_test_event_code), '') else test_event_code end,
    pixel_enabled = coalesce(_pixel_enabled, pixel_enabled),
    capi_enabled = coalesce(_capi_enabled, capi_enabled),
    connection_status = coalesce(_connection_status, connection_status),
    last_error = case when _connection_status = 'connected' then null else coalesce(_last_error, last_error) end,
    last_sync_at = case when _connection_status = 'connected' then now() else last_sync_at end,
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;

  perform public.log_audit_event(
    'marketing',
    'meta.settings_updated',
    'Paramètres Meta Business (Pixel/CAPI/Catalogue) mis à jour',
    'meta_integration',
    'singleton',
    jsonb_build_object('pixel_enabled', _pixel_enabled, 'capi_enabled', _capi_enabled)
  );
end;
$$;

revoke all on function public.admin_save_meta_settings(text, text, text, text, boolean, text, boolean, boolean, text, text) from public;
grant execute on function public.admin_save_meta_settings(text, text, text, text, boolean, text, boolean, boolean, text, text) to authenticated;

create or replace function public.staff_get_meta_runtime_secrets()
returns table (
  pixel_id text,
  ad_account_id text,
  catalog_id text,
  capi_access_token text,
  test_event_code text,
  capi_enabled boolean
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_staff()) then
    raise exception 'forbidden';
  end if;
  return query
  select s.pixel_id, s.ad_account_id, s.catalog_id, s.capi_access_token, s.test_event_code, s.capi_enabled
  from public.meta_integration_settings s
  where s.id = true;
end;
$$;

revoke all on function public.staff_get_meta_runtime_secrets() from public;
grant execute on function public.staff_get_meta_runtime_secrets() to authenticated;

-- =====================================================================
-- 2. Meta Events Log (Pixel / CAPI Deduplication & Diagnostics)
-- =====================================================================
create table if not exists public.meta_events_log (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  event_name text not null check (event_name in ('PageView', 'ViewContent', 'Search', 'AddToCart', 'InitiateCheckout', 'Purchase')),
  source text not null default 'server_capi' check (source in ('browser', 'server_capi')),
  value_tnd numeric(12,3),
  currency text not null default 'TND',
  status text not null default 'skipped_unconfigured' check (status in ('sent', 'skipped_unconfigured', 'failed')),
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_meta_events_created on public.meta_events_log(created_at desc);

-- =====================================================================
-- 3. Marketing Campaigns
-- =====================================================================
create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  campaign_type text not null default 'promo' check (campaign_type in ('launch', 'promo', 'seasonal', 'flash_sale', 'retargeting', 'reactivation', 'cross_sell')),
  channel text not null default 'meta_ads' check (channel in ('meta_ads', 'facebook', 'instagram', 'whatsapp', 'email', 'sms')),
  target_segment text default 'all',
  budget_tnd numeric(12,3) not null default 0,
  spend_tnd numeric(12,3) not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  conversions integer not null default 0,
  revenue_tnd numeric(12,3) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'active', 'paused', 'completed')),
  starts_at date,
  ends_at date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_marketing_campaigns_status on public.marketing_campaigns(status, created_at desc);

-- =====================================================================
-- 4. Abandoned Carts & Public Safe Capture RPC
-- =====================================================================
create table if not exists public.abandoned_carts (
  id uuid primary key default gen_random_uuid(),
  session_key text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text,
  customer_phone text,
  customer_email text,
  items jsonb not null default '[]'::jsonb,
  subtotal_tnd numeric(12,3) not null default 0,
  status text not null default 'abandoned' check (status in ('abandoned', 'reminded', 'recovered', 'expired')),
  reminder_count integer not null default 0,
  last_reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_abandoned_carts_status on public.abandoned_carts(status, updated_at desc);

create or replace function public.upsert_abandoned_cart(
  _session_key text,
  _customer_name text,
  _customer_phone text,
  _customer_email text,
  _items jsonb,
  _subtotal_tnd numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if nullif(btrim(coalesce(_session_key, '')), '') is null then
    return;
  end if;
  insert into public.abandoned_carts (
    session_key, user_id, customer_name, customer_phone, customer_email, items, subtotal_tnd, status, updated_at
  )
  values (
    btrim(_session_key), auth.uid(), nullif(btrim(coalesce(_customer_name, '')), ''),
    nullif(btrim(coalesce(_customer_phone, '')), ''), nullif(btrim(coalesce(_customer_email, '')), ''),
    coalesce(_items, '[]'::jsonb), greatest(0, round(coalesce(_subtotal_tnd, 0), 3)), 'abandoned', now()
  )
  on conflict (session_key) do update
    set customer_name = coalesce(excluded.customer_name, public.abandoned_carts.customer_name),
        customer_phone = coalesce(excluded.customer_phone, public.abandoned_carts.customer_phone),
        customer_email = coalesce(excluded.customer_email, public.abandoned_carts.customer_email),
        items = excluded.items,
        subtotal_tnd = excluded.subtotal_tnd,
        updated_at = now();
end;
$$;

revoke all on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric) from public;
grant execute on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric) to anon, authenticated;

-- =====================================================================
-- 5. RLS + Explicit Table GRANTs
-- =====================================================================
alter table public.meta_events_log enable row level security;
alter table public.marketing_campaigns enable row level security;
alter table public.abandoned_carts enable row level security;

grant select, insert, update, delete on table public.meta_events_log to authenticated;
grant select, insert, update, delete on table public.marketing_campaigns to authenticated;
grant select, insert, update, delete on table public.abandoned_carts to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='meta_events_log' and policyname='meta_events_staff_all') then
    create policy "meta_events_staff_all" on public.meta_events_log for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='marketing_campaigns' and policyname='marketing_campaigns_staff_all') then
    create policy "marketing_campaigns_staff_all" on public.marketing_campaigns for all to authenticated using (public.is_staff()) with check (public.has_permission('marketing.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='abandoned_carts' and policyname='abandoned_carts_staff_all') then
    create policy "abandoned_carts_staff_all" on public.abandoned_carts for all to authenticated using (public.is_staff()) with check (public.has_permission('marketing.manage') or public.is_staff());
  end if;
end $$;

-- ===== 0030_ai_center_and_approvals.sql =====
-- Lot 5: Dedicated AI Center — AI Usage Logs, Human Approval Queue, and Atomic Execution RPC.

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  feature text not null,
  provider text not null default 'local_sql_engine',
  model text,
  prompt_summary text,
  tokens_used integer not null default 0,
  estimated_cost_usd numeric(10,4) not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_created on public.ai_usage_logs(created_at desc);

create table if not exists public.ai_approvals (
  id uuid primary key default gen_random_uuid(),
  action_type text not null check (action_type in ('price_update', 'po_draft', 'stock_adjustment', 'campaign_budget', 'refund')),
  title text not null,
  rationale text not null,
  entity_type text,
  entity_id text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'executed')),
  requested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_ai_approvals_status on public.ai_approvals(status, created_at desc);

create or replace function public.resolve_ai_approval(
  _approval_id uuid,
  _decision text,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.ai_approvals%rowtype;
  v_prod_id uuid;
  v_new_price numeric(12,3);
  v_final_status text;
begin
  if not (public.has_permission('ai.approve') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  if _decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide (approved ou rejected).';
  end if;

  select * into v_row from public.ai_approvals where id = _approval_id for update;
  if not found then
    raise exception 'Demande d''approbation introuvable.';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'Cette proposition a déjà été traitée (%).', v_row.status;
  end if;

  v_final_status := _decision;

  if _decision = 'approved' and v_row.action_type = 'price_update' then
    v_prod_id := (v_row.payload->>'product_id')::uuid;
    v_new_price := greatest(1, round((v_row.payload->>'suggested_price_tnd')::numeric, 3));

    update public.products
    set price = v_new_price, updated_at = now()
    where id = v_prod_id;

    update public.product_variants
    set price = v_new_price, updated_at = now()
    where product_id = v_prod_id;

    v_final_status := 'executed';
  end if;

  update public.ai_approvals
  set status = v_final_status,
      reviewed_by = auth.uid(),
      review_note = nullif(btrim(coalesce(_note, '')), ''),
      reviewed_at = now()
  where id = _approval_id;

  perform public.log_audit_event(
    'ai',
    'ai.approval_' || v_final_status,
    'Proposition IA « ' || v_row.title || ' » : ' || v_final_status,
    'ai_approval',
    _approval_id::text,
    jsonb_build_object('action_type', v_row.action_type, 'decision', v_final_status, 'payload', v_row.payload)
  );

  return jsonb_build_object('id', _approval_id, 'status', v_final_status);
end;
$$;

revoke all on function public.resolve_ai_approval(uuid, text, text) from public;
grant execute on function public.resolve_ai_approval(uuid, text, text) to authenticated;

alter table public.ai_usage_logs enable row level security;
alter table public.ai_approvals enable row level security;

grant select, insert, update, delete on table public.ai_usage_logs to authenticated;
grant select, insert, update, delete on table public.ai_approvals to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='ai_usage_logs' and policyname='ai_usage_logs_staff_all') then
    create policy "ai_usage_logs_staff_all" on public.ai_usage_logs for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='ai_approvals' and policyname='ai_approvals_staff_all') then
    create policy "ai_approvals_staff_all" on public.ai_approvals for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
end $$;

-- ===== 0031_automation_pnl_bi.sql =====
-- Lot 6: Visual Automation Engine, Operating Expenses, Tunisian Tax Settings, and BI Analytics support.

create table if not exists public.automation_workflows (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_fr text not null,
  name_ar text not null,
  description_fr text,
  trigger_event text not null check (trigger_event in ('order_created', 'low_stock', 'order_delivered', 'abandoned_cart', 'cod_collected')),
  conditions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  delay_minutes integer not null default 0 check (delay_minutes >= 0),
  is_active boolean not null default true,
  run_count integer not null default 0,
  last_run_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_executions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid references public.automation_workflows(id) on delete cascade,
  workflow_name text not null,
  trigger_event text not null,
  trigger_payload jsonb not null default '{}'::jsonb,
  status text not null check (status in ('completed', 'skipped', 'failed')),
  steps_executed jsonb not null default '[]'::jsonb,
  error_message text,
  executed_by uuid references auth.users(id) on delete set null,
  executed_at timestamptz not null default now()
);

create index if not exists idx_automation_exec_at on public.automation_executions(executed_at desc);

create table if not exists public.operating_expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('rent', 'salaries', 'marketing', 'shipping', 'software', 'customs_misc', 'other')),
  label text not null,
  amount_tnd numeric(12,3) not null check (amount_tnd >= 0),
  expense_date date not null default current_date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_operating_expenses_date on public.operating_expenses(expense_date desc);

create table if not exists public.tax_settings (
  id integer primary key default 1 check (id = 1),
  vat_rate_pct numeric(5,2) not null default 19.00 check (vat_rate_pct >= 0 and vat_rate_pct <= 50),
  stamp_duty_tnd numeric(10,3) not null default 1.000 check (stamp_duty_tnd >= 0),
  fiscal_id text not null default '',
  vat_included_in_prices boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.tax_settings (id, vat_rate_pct, stamp_duty_tnd, vat_included_in_prices)
values (1, 19.00, 1.000, true)
on conflict (id) do nothing;

-- Seed the 4 core PRD §13.4 workflows idempotently
insert into public.automation_workflows (slug, name_fr, name_ar, description_fr, trigger_event, conditions, actions, delay_minutes, is_active)
values
  (
    'new-order-confirmation',
    'Nouvelle commande COD → Confirmation & Alerte Équipe',
    'طلب جديد ← تأكيد وتنبيه الفريق',
    'Envoie la confirmation client FR/AR et notifie le responsable commandes dès réception.',
    'order_created',
    '[{"field":"total","op":"gte","value":1}]'::jsonb,
    '[{"type":"notify_admin","target":"order_manager","label":"Notifier équipe commandes"},{"type":"queue_notification","template":"order_confirmed","label":"Préparer confirmation client"}]'::jsonb,
    0,
    true
  ),
  (
    'low-stock-replenishment',
    'Stock faible → Alerte Achats & Brouillon Réappro',
    'مخزون منخفض ← تنبيه المشتريات',
    'Déclenche une alerte interne dès qu''une variante passe sous son seuil minimum.',
    'low_stock',
    '[{"field":"available","op":"lte","value":5}]'::jsonb,
    '[{"type":"notify_admin","target":"purchasing_manager","label":"Alerter responsable achats"},{"type":"create_ai_task","label":"Suggérer commande fournisseur Chine"}]'::jsonb,
    0,
    true
  ),
  (
    'delivered-order-review',
    'Commande livrée (+48h) → Demande d''avis client',
    'طلب مسلّم (+48 ساعة) ← طلب تقييم',
    'Sollicite un avis vérifié 48 heures après la livraison confirmée.',
    'order_delivered',
    '[{"field":"status","op":"eq","value":"delivered"}]'::jsonb,
    '[{"type":"queue_notification","template":"review_request","label":"Envoyer invitation avis FR/AR"}]'::jsonb,
    2880,
    true
  ),
  (
    'abandoned-cart-recovery',
    'Panier abandonné (+60 min) → Relance WhatsApp / Email',
    'سلة متروكة (+60 دقيقة) ← تذكير',
    'Relance automatiquement les paniers de plus de 50 DT abandonnés depuis 1 heure.',
    'abandoned_cart',
    '[{"field":"subtotal_tnd","op":"gte","value":50}]'::jsonb,
    '[{"type":"queue_notification","template":"abandoned_cart","label":"Préparer relance panier abandonné"}]'::jsonb,
    60,
    true
  )
on conflict (slug) do nothing;

alter table public.automation_workflows enable row level security;
alter table public.automation_executions enable row level security;
alter table public.operating_expenses enable row level security;
alter table public.tax_settings enable row level security;

grant select, insert, update, delete on table public.automation_workflows to authenticated;
grant select, insert, update, delete on table public.automation_executions to authenticated;
grant select, insert, update, delete on table public.operating_expenses to authenticated;
grant select, insert, update, delete on table public.tax_settings to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='automation_workflows' and policyname='automation_workflows_staff_all') then
    create policy "automation_workflows_staff_all" on public.automation_workflows for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='automation_executions' and policyname='automation_executions_staff_all') then
    create policy "automation_executions_staff_all" on public.automation_executions for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='operating_expenses' and policyname='operating_expenses_finance_all') then
    create policy "operating_expenses_finance_all" on public.operating_expenses for all to authenticated using (public.is_admin() or public.has_permission('finances.read')) with check (public.is_admin() or public.has_permission('finances.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='tax_settings' and policyname='tax_settings_finance_all') then
    create policy "tax_settings_finance_all" on public.tax_settings for all to authenticated using (public.is_admin() or public.has_permission('finances.read')) with check (public.is_admin() or public.has_permission('finances.manage'));
  end if;
end $$;

-- ===== 0032_security_hardening_audit.sql =====
-- Lot 7: Production Security Hardening — fix Security Definer views and tighten anon RPC execute grants.

do $$
begin
  if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'public_seller_shops') then
    execute 'alter view public.public_seller_shops set (security_invoker = true)';
  end if;
  if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'seller_orders_view') then
    execute 'alter view public.seller_orders_view set (security_invoker = true)';
  end if;
  if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'seller_returns_view') then
    execute 'alter view public.seller_returns_view set (security_invoker = true)';
  end if;
end $$;

-- Revoke anon EXECUTE on admin/internal/trigger functions that unauthenticated users must never call
do $$
begin
  if to_regprocedure('public.admin_manage_tokens(uuid,integer,text)') is not null then
    revoke execute on function public.admin_manage_tokens(uuid, integer, text) from anon;
  end if;
  if to_regprocedure('public.boost_product(uuid,text,integer)') is not null then
    revoke execute on function public.boost_product(uuid, text, integer) from anon;
  end if;
  if to_regprocedure('public.get_or_create_token_balance(uuid)') is not null then
    revoke execute on function public.get_or_create_token_balance(uuid) from anon;
  end if;
  if to_regprocedure('public.refresh_seller_rating()') is not null then
    revoke execute on function public.refresh_seller_rating() from anon;
  end if;
  if to_regprocedure('public.set_review_seller()') is not null then
    revoke execute on function public.set_review_seller() from anon;
  end if;
  if to_regprocedure('public.has_role(uuid,public.app_role)') is not null then
    revoke execute on function public.has_role(uuid, public.app_role) from anon;
  end if;
end $$;

-- ===== 0033_crm_contacts_and_crud.sql =====
-- Full Admin CRUD support: CRM Contacts table, Admin customer profile edit RPC, and explicit CRUD grants.

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  customer_key text not null unique,
  full_name text not null,
  phone text,
  email text,
  city text,
  address text,
  notes text,
  is_archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_contacts_archived on public.crm_contacts(is_archived, created_at desc);

alter table public.crm_contacts enable row level security;
grant select, insert, update, delete on table public.crm_contacts to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'crm_contacts' and policyname = 'crm_contacts_staff_all'
  ) then
    create policy "crm_contacts_staff_all" on public.crm_contacts
      for all to authenticated
      using (public.is_staff())
      with check (public.is_staff());
  end if;
end $$;

-- Allow staff/admin to update registered customer profile metadata (name/phone) safely
create or replace function public.admin_update_customer_profile(
  _user_id uuid,
  _full_name text,
  _phone text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  update public.profiles
  set full_name = nullif(btrim(coalesce(_full_name, '')), ''),
      phone = nullif(btrim(coalesce(_phone, '')), ''),
      updated_at = now()
  where id = _user_id;
end;
$$;

revoke all on function public.admin_update_customer_profile(uuid, text, text) from public;
grant execute on function public.admin_update_customer_profile(uuid, text, text) to authenticated;

-- Ensure staff can delete newsletter subscribers as well
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'newsletter_subscribers' and policyname = 'newsletter_staff_delete'
  ) then
    create policy "newsletter_staff_delete" on public.newsletter_subscribers
      for delete to authenticated
      using (public.is_staff());
  end if;
end $$;
grant delete on table public.newsletter_subscribers to authenticated;

-- ===== 0034_conversion_loyalty_payments.sql =====
-- Pack A: Online Payment Gateways (Tunisia: Konnect, Flouci, Paymee, ClicToPay),
-- Gift Cards, Flash Sales, Product Bundles, Loyalty & Referral Program.

-- 1) Locked payment gateway settings (server-only via SECURITY DEFINER RPCs)
create table if not exists public.payment_gateway_settings (
  provider_code text primary key check (provider_code in ('konnect', 'flouci', 'paymee', 'clictopay')),
  display_name text not null,
  is_enabled boolean not null default false,
  mode text not null default 'sandbox' check (mode in ('sandbox', 'live')),
  api_key text,
  merchant_or_wallet_id text,
  webhook_secret text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.payment_gateway_settings enable row level security;

insert into public.payment_gateway_settings (provider_code, display_name, is_enabled, mode)
values
  ('konnect', 'Konnect (Carte CIB / e-Dinar / Visa)', false, 'sandbox'),
  ('flouci', 'Flouci (Paiement mobile Tunisie)', false, 'sandbox'),
  ('paymee', 'Paymee (Carte bancaire Tunisie)', false, 'sandbox'),
  ('clictopay', 'ClicToPay (SMT Tunisie)', false, 'sandbox')
on conflict (provider_code) do nothing;

create or replace function public.get_public_payment_methods()
returns table(provider_code text, display_name text, mode text)
language sql
security definer
set search_path = public
as $$
  select provider_code, display_name, mode
  from public.payment_gateway_settings
  where is_enabled = true
  order by provider_code;
$$;

revoke all on function public.get_public_payment_methods() from public;
grant execute on function public.get_public_payment_methods() to anon, authenticated;

create or replace function public.admin_get_payment_gateways_status()
returns table(
  provider_code text,
  display_name text,
  is_enabled boolean,
  mode text,
  merchant_or_wallet_id text,
  has_api_key boolean,
  api_key_hint text,
  has_webhook_secret boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  return query
  select
    p.provider_code,
    p.display_name,
    p.is_enabled,
    p.mode,
    coalesce(p.merchant_or_wallet_id, ''),
    (p.api_key is not null and length(btrim(p.api_key)) > 0),
    case
      when p.api_key is not null and length(btrim(p.api_key)) >= 6
        then left(btrim(p.api_key), 3) || '…' || right(btrim(p.api_key), 3)
      else ''
    end,
    (p.webhook_secret is not null and length(btrim(p.webhook_secret)) > 0),
    p.updated_at
  from public.payment_gateway_settings p
  order by p.provider_code;
end;
$$;

revoke all on function public.admin_get_payment_gateways_status() from public;
grant execute on function public.admin_get_payment_gateways_status() to authenticated;

create or replace function public.admin_save_payment_gateway(
  _provider_code text,
  _is_enabled boolean,
  _mode text,
  _merchant_or_wallet_id text default null,
  _api_key text default null,
  _clear_api_key boolean default false,
  _webhook_secret text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  update public.payment_gateway_settings
  set is_enabled = _is_enabled,
      mode = case when _mode in ('sandbox', 'live') then _mode else mode end,
      merchant_or_wallet_id = coalesce(nullif(btrim(coalesce(_merchant_or_wallet_id, '')), ''), merchant_or_wallet_id),
      api_key = case
        when _clear_api_key then null
        when _api_key is not null and length(btrim(_api_key)) > 0 then btrim(_api_key)
        else api_key
      end,
      webhook_secret = case
        when _webhook_secret is not null and length(btrim(_webhook_secret)) > 0 then btrim(_webhook_secret)
        else webhook_secret
      end,
      updated_by = auth.uid(),
      updated_at = now()
  where provider_code = _provider_code;

  perform public.log_audit_event(
    'settings',
    'payments.gateway_updated',
    'Passerelle paiement ' || _provider_code || ' mise à jour',
    'payment_gateway',
    _provider_code,
    jsonb_build_object('is_enabled', _is_enabled, 'mode', _mode)
  );
end;
$$;

revoke all on function public.admin_save_payment_gateway(text, boolean, text, text, text, boolean, text) from public;
grant execute on function public.admin_save_payment_gateway(text, boolean, text, text, text, boolean, text) to authenticated;

-- 2) Gift Cards
create table if not exists public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  initial_balance_tnd numeric(12,3) not null check (initial_balance_tnd > 0),
  remaining_balance_tnd numeric(12,3) not null check (remaining_balance_tnd >= 0),
  recipient_name text,
  recipient_email text,
  expires_at date,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 3) Flash Sales
create table if not exists public.flash_sales (
  id uuid primary key default gen_random_uuid(),
  title_fr text not null,
  title_ar text not null,
  subtitle_fr text,
  subtitle_ar text,
  discount_pct integer not null default 15 check (discount_pct >= 1 and discount_pct <= 90),
  promo_code text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '72 hours'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.flash_sales (title_fr, title_ar, subtitle_fr, subtitle_ar, discount_pct, promo_code, starts_at, ends_at, is_active)
select
  'Vente Flash Tunisie — Jusqu''à -20 %',
  'تخفيضات سريعة تونس — حتى 20%-',
  'Livraison 24–48h partout en Tunisie · Paiement à la livraison',
  'توصيل سريع في كامل تونس · الدفع عند الاستلام',
  20,
  'BIENVENUE10',
  now(),
  now() + interval '5 days',
  true
where not exists (select 1 from public.flash_sales);

-- 4) Product Bundles / Packs
create table if not exists public.product_bundles (
  id uuid primary key default gen_random_uuid(),
  name_fr text not null,
  name_ar text not null,
  description_fr text,
  product_ids uuid[] not null default '{}',
  bundle_price_tnd numeric(12,3) not null check (bundle_price_tnd > 0),
  compare_price_tnd numeric(12,3) not null check (compare_price_tnd >= bundle_price_tnd),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5) Loyalty & Referral Program
create table if not exists public.loyalty_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  referral_code text not null unique,
  referred_by_user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points_delta integer not null,
  reason text not null,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_loyalty_tx_user on public.loyalty_transactions(user_id, created_at desc);

create or replace function public.get_my_loyalty_summary()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_delivered_pts integer;
  v_ref text;
  v_tx jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_acc from public.loyalty_accounts where user_id = v_uid;
  if not found then
    select coalesce(floor(sum(total))::integer, 0)
    into v_delivered_pts
    from public.orders
    where user_id = v_uid and status = 'delivered';

    v_ref := 'NOURA-' || upper(substr(replace(v_uid::text, '-', ''), 1, 6));
    insert into public.loyalty_accounts (user_id, points_balance, lifetime_points, referral_code)
    values (v_uid, v_delivered_pts + 50, v_delivered_pts + 50, v_ref)
    returning * into v_acc;

    insert into public.loyalty_transactions (user_id, points_delta, reason)
    values (v_uid, 50, 'Bonus de bienvenue fidélité Maison Noura');

    if v_delivered_pts > 0 then
      insert into public.loyalty_transactions (user_id, points_delta, reason)
      values (v_uid, v_delivered_pts, 'Points acquis sur commandes livrées');
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
  into v_tx
  from (
    select id, points_delta, reason, created_at
    from public.loyalty_transactions
    where user_id = v_uid
    order by created_at desc
    limit 20
  ) t;

  return jsonb_build_object(
    'points_balance', v_acc.points_balance,
    'lifetime_points', v_acc.lifetime_points,
    'referral_code', v_acc.referral_code,
    'transactions', v_tx
  );
end;
$$;

revoke all on function public.get_my_loyalty_summary() from public;
grant execute on function public.get_my_loyalty_summary() to authenticated;

create or replace function public.redeem_loyalty_points(_points integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_blocks integer;
  v_deduct integer;
  v_value_tnd numeric(12,3);
  v_code text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  v_blocks := floor(coalesce(_points, 0) / 100);
  if v_blocks < 1 then
    raise exception 'Minimum 100 points requis pour générer un bon de 10,000 DT.';
  end if;
  v_deduct := v_blocks * 100;
  v_value_tnd := v_blocks * 10.000;

  select * into v_acc from public.loyalty_accounts where user_id = v_uid for update;
  if not found or v_acc.points_balance < v_deduct then
    raise exception 'Solde de points insuffisant.';
  end if;

  v_code := 'FID' || upper(substr(md5(v_uid::text || clock_timestamp()::text), 1, 6));

  insert into public.promotions (code, description, type, value, min_order_amount, max_uses, is_active, ends_at)
  values (
    v_code,
    'Bon fidélité (' || v_deduct || ' pts)',
    'fixed',
    v_value_tnd,
    v_value_tnd,
    1,
    true,
    now() + interval '60 days'
  );

  update public.loyalty_accounts
  set points_balance = points_balance - v_deduct,
      updated_at = now()
  where user_id = v_uid;

  insert into public.loyalty_transactions (user_id, points_delta, reason)
  values (v_uid, -v_deduct, 'Conversion en bon d''achat ' || v_code || ' (' || v_value_tnd || ' DT)');

  return jsonb_build_object('code', v_code, 'value_tnd', v_value_tnd, 'points_used', v_deduct);
end;
$$;

revoke all on function public.redeem_loyalty_points(integer) from public;
grant execute on function public.redeem_loyalty_points(integer) to authenticated;

-- RLS & explicit grants for all Pack A tables + promotions
alter table public.gift_cards enable row level security;
alter table public.flash_sales enable row level security;
alter table public.product_bundles enable row level security;
alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;

grant select, insert, update, delete on table public.promotions to authenticated;
grant select, insert, update, delete on table public.gift_cards to authenticated;
grant select, insert, update, delete on table public.flash_sales to authenticated;
grant select on table public.flash_sales to anon;
grant select, insert, update, delete on table public.product_bundles to authenticated;
grant select on table public.product_bundles to anon;
grant select, insert, update, delete on table public.loyalty_accounts to authenticated;
grant select, insert, update, delete on table public.loyalty_transactions to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='promotions' and policyname='promotions_staff_all') then
    create policy "promotions_staff_all" on public.promotions for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='gift_cards' and policyname='gift_cards_staff_all') then
    create policy "gift_cards_staff_all" on public.gift_cards for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='flash_sales' and policyname='flash_sales_public_read') then
    create policy "flash_sales_public_read" on public.flash_sales for select to anon, authenticated using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='flash_sales' and policyname='flash_sales_staff_all') then
    create policy "flash_sales_staff_all" on public.flash_sales for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='product_bundles' and policyname='product_bundles_public_read') then
    create policy "product_bundles_public_read" on public.product_bundles for select to anon, authenticated using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='product_bundles' and policyname='product_bundles_staff_all') then
    create policy "product_bundles_staff_all" on public.product_bundles for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='loyalty_accounts' and policyname='loyalty_accounts_own_or_staff') then
    create policy "loyalty_accounts_own_or_staff" on public.loyalty_accounts for select to authenticated using (user_id = auth.uid() or public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='loyalty_transactions' and policyname='loyalty_transactions_own_or_staff') then
    create policy "loyalty_transactions_own_or_staff" on public.loyalty_transactions for select to authenticated using (user_id = auth.uid() or public.is_staff());
  end if;
end $$;

-- ===== 0035_anticod_and_carrier_webhooks.sql =====
-- Pack B: Anti-Fake COD Phone Blacklist & Tunisian Carrier Webhook Logs

create table if not exists public.cod_phone_blacklist (
  id uuid primary key default gen_random_uuid(),
  phone_normalized text not null unique,
  phone_display text not null,
  risk_level text not null default 'blocked' check (risk_level in ('blocked', 'caution')),
  reason text not null default 'Refus répétés COD',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.carrier_webhook_logs (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null,
  tracking_number text,
  order_reference text,
  reported_status text not null,
  payload jsonb not null default '{}'::jsonb,
  accepted boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_carrier_webhook_logs_at on public.carrier_webhook_logs(created_at desc);

alter table public.delivery_providers add column if not exists webhook_secret text;

alter table public.cod_phone_blacklist enable row level security;
alter table public.carrier_webhook_logs enable row level security;

grant select, insert, update, delete on table public.cod_phone_blacklist to authenticated;
grant select, insert, update, delete on table public.carrier_webhook_logs to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='cod_phone_blacklist' and policyname='cod_blacklist_staff_all') then
    create policy "cod_blacklist_staff_all" on public.cod_phone_blacklist for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_webhook_logs' and policyname='carrier_webhook_logs_staff_all') then
    create policy "carrier_webhook_logs_staff_all" on public.carrier_webhook_logs for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
end $$;

-- ===== 0036_messaging_warehouses_pos.sql =====
-- Pack C: WhatsApp Business Cloud API & Tunisia SMS Settings, Multi-Warehouses / Click & Collect, and Atomic POS Sale RPC.

-- 1) Locked Messaging Provider Settings (WhatsApp Cloud API + WinSMS / Tunisie SMS)
create table if not exists public.messaging_provider_settings (
  id integer primary key default 1 check (id = 1),
  whatsapp_enabled boolean not null default false,
  whatsapp_phone_number_id text,
  whatsapp_business_account_id text,
  whatsapp_access_token text,
  sms_enabled boolean not null default false,
  sms_provider text not null default 'winsms' check (sms_provider in ('winsms', 'tunisie_sms')),
  sms_sender_id text,
  sms_api_key text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.messaging_provider_settings enable row level security;

insert into public.messaging_provider_settings (id) values (1) on conflict (id) do nothing;

create or replace function public.admin_get_messaging_settings()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.messaging_provider_settings%rowtype;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  select * into v_row from public.messaging_provider_settings where id = 1;
  return jsonb_build_object(
    'whatsapp_enabled', coalesce(v_row.whatsapp_enabled, false),
    'whatsapp_phone_number_id', coalesce(v_row.whatsapp_phone_number_id, ''),
    'whatsapp_business_account_id', coalesce(v_row.whatsapp_business_account_id, ''),
    'has_whatsapp_token', (v_row.whatsapp_access_token is not null and length(btrim(v_row.whatsapp_access_token)) > 0),
    'sms_enabled', coalesce(v_row.sms_enabled, false),
    'sms_provider', coalesce(v_row.sms_provider, 'winsms'),
    'sms_sender_id', coalesce(v_row.sms_sender_id, ''),
    'has_sms_api_key', (v_row.sms_api_key is not null and length(btrim(v_row.sms_api_key)) > 0)
  );
end;
$$;

revoke all on function public.admin_get_messaging_settings() from public;
grant execute on function public.admin_get_messaging_settings() to authenticated;

create or replace function public.admin_save_messaging_settings(
  _whatsapp_enabled boolean,
  _whatsapp_phone_number_id text default null,
  _whatsapp_business_account_id text default null,
  _whatsapp_access_token text default null,
  _sms_enabled boolean default false,
  _sms_provider text default 'winsms',
  _sms_sender_id text default null,
  _sms_api_key text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  update public.messaging_provider_settings
  set whatsapp_enabled = _whatsapp_enabled,
      whatsapp_phone_number_id = nullif(btrim(coalesce(_whatsapp_phone_number_id, '')), ''),
      whatsapp_business_account_id = nullif(btrim(coalesce(_whatsapp_business_account_id, '')), ''),
      whatsapp_access_token = case
        when _whatsapp_access_token is not null and length(btrim(_whatsapp_access_token)) > 0
          then btrim(_whatsapp_access_token)
        else whatsapp_access_token
      end,
      sms_enabled = _sms_enabled,
      sms_provider = case when _sms_provider in ('winsms', 'tunisie_sms') then _sms_provider else sms_provider end,
      sms_sender_id = nullif(btrim(coalesce(_sms_sender_id, '')), ''),
      sms_api_key = case
        when _sms_api_key is not null and length(btrim(_sms_api_key)) > 0
          then btrim(_sms_api_key)
        else sms_api_key
      end,
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1;
end;
$$;

revoke all on function public.admin_save_messaging_settings(boolean, text, text, text, boolean, text, text, text) from public;
grant execute on function public.admin_save_messaging_settings(boolean, text, text, text, boolean, text, text, text) to authenticated;

-- 2) Multi-Warehouses & Click & Collect Pickup Points (extend existing bilingual warehouses table)
alter table public.warehouses
  add column if not exists phone text,
  add column if not exists allow_click_collect boolean not null default true;

insert into public.warehouses (code, name_fr, name_ar, city, address, phone, allow_click_collect, is_default)
values
  ('WH-TUNIS', 'Entrepôt Principal Tunis (Charguia)', 'المستودع الرئيسي تونس', 'Tunis', 'Zone Industrielle Charguia II, Tunis', '+216 71 000 001', true, true),
  ('SH-SOUSSE', 'Showroom & Retrait Sousse', 'نقطة سحب سوسة', 'Sousse', 'Avenue Habib Bourguiba, Sousse', '+216 73 000 002', true, false)
on conflict (code) do nothing;

create table if not exists public.warehouse_transfers (
  id uuid primary key default gen_random_uuid(),
  from_warehouse_id uuid references public.warehouses(id) on delete set null,
  to_warehouse_id uuid references public.warehouses(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  sku text not null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  status text not null default 'completed' check (status in ('pending', 'completed')),
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wh_transfers_at on public.warehouse_transfers(created_at desc);

alter table public.warehouses enable row level security;
alter table public.warehouse_transfers enable row level security;

grant select, insert, update, delete on table public.warehouses to authenticated;
grant select on table public.warehouses to anon;
grant select, insert, update, delete on table public.warehouse_transfers to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouses' and policyname='warehouses_public_pickup') then
    create policy "warehouses_public_pickup" on public.warehouses for select to anon, authenticated using (is_active = true and allow_click_collect = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouses' and policyname='warehouses_staff_all') then
    create policy "warehouses_staff_all" on public.warehouses for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='warehouse_transfers' and policyname='wh_transfers_staff_all') then
    create policy "wh_transfers_staff_all" on public.warehouse_transfers for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
end $$;

-- 3) Atomic POS Sale RPC — creates instant delivered+paid order, deducts stock, and posts finance ledger entries
create or replace function public.create_pos_sale(
  _customer_name text default 'Client Comptoir',
  _phone text default '00000000',
  _city text default 'Tunis',
  _payment_method text default 'pos_cash',
  _items jsonb default '[]'::jsonb,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_ref text;
  v_item jsonb;
  v_vid uuid;
  v_qty integer;
  v_var record;
  v_avail integer;
  v_unit_cost numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_total_cogs numeric(12,3) := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'invalid_items';
  end if;

  v_ref := 'POS-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random()*9000 + 1000))::int::text, 4, '0');

  insert into public.orders (
    reference, customer_name, phone, city, address, instructions,
    status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total,
    stock_state, confirmed_at, shipped_at, delivered_at
  )
  values (
    v_ref,
    coalesce(nullif(btrim(_customer_name), ''), 'Client Comptoir'),
    coalesce(nullif(btrim(_phone), ''), '00000000'),
    coalesce(nullif(btrim(_city), ''), 'Tunis'),
    'Vente Point de Vente (POS)',
    nullif(btrim(coalesce(_note, '')), ''),
    'delivered',
    'paid',
    coalesce(nullif(btrim(_payment_method), ''), 'pos_cash'),
    0, 0, 0, 0,
    'shipped',
    now(), now(), now()
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_vid := (v_item->>'variant_id')::uuid;
    v_qty := greatest(1, (v_item->>'quantity')::integer);

    select pv.id, pv.product_id, pv.sku, pv.price, pv.promo_price, p.name_fr
    into v_var
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = v_vid;

    if not found then
      raise exception 'variant_unavailable';
    end if;

    select available into v_avail from public.inventory where variant_id = v_vid for update;
    if coalesce(v_avail, 0) < v_qty then
      raise exception 'insufficient_stock';
    end if;

    select coalesce(vc.cost, 0) into v_unit_cost
    from public.variant_costs vc where vc.variant_id = v_vid;
    v_unit_cost := coalesce(v_unit_cost, 0);

    update public.inventory
    set available = available - v_qty, updated_at = now()
    where variant_id = v_vid;

    insert into public.inventory_movements (variant_id, sku, movement_type, quantity, from_bucket, reason, created_by)
    values (v_vid, v_var.sku, 'shipment', v_qty, 'available', 'Vente POS ' || v_ref, auth.uid());

    insert into public.order_items (
      order_id, product_id, variant_id, product_name, sku, quantity,
      unit_price, unit_cost, line_total
    )
    values (
      v_order_id, v_var.product_id, v_vid, v_var.name_fr, v_var.sku, v_qty,
      coalesce(v_var.promo_price, v_var.price),
      v_unit_cost,
      round((coalesce(v_var.promo_price, v_var.price) * v_qty)::numeric, 3)
    );

    v_subtotal := v_subtotal + round((coalesce(v_var.promo_price, v_var.price) * v_qty)::numeric, 3);
    v_total_cogs := v_total_cogs + round((v_unit_cost * v_qty)::numeric, 3);
  end loop;

  update public.orders
  set subtotal = v_subtotal, total = v_subtotal, updated_at = now()
  where id = v_order_id;

  insert into public.finance_entries (order_id, entry_type, amount, note)
  values
    (v_order_id, 'revenue', v_subtotal, 'Vente POS ' || v_ref),
    (v_order_id, 'cash_collected', v_subtotal, 'Encaissement POS ' || v_ref);

  if v_total_cogs > 0 then
    insert into public.finance_entries (order_id, entry_type, amount, note)
    values (v_order_id, 'cogs', v_total_cogs, 'COGS POS ' || v_ref);
  end if;

  return jsonb_build_object('order_id', v_order_id, 'reference', v_ref, 'total', v_subtotal);
end;
$$;

revoke all on function public.create_pos_sale(text, text, text, text, jsonb, text) from public;
grant execute on function public.create_pos_sale(text, text, text, text, jsonb, text) to authenticated;

-- ===== 0037_performance_indexes_and_rls_initplan.sql =====
-- ============================================================================
-- 0037_performance_indexes_and_rls_initplan.sql
-- High-impact storefront/admin indexes + PostgreSQL RLS InitPlan optimization
-- ============================================================================

-- 1) Hot storefront & catalog partial/composite indexes
CREATE INDEX IF NOT EXISTS idx_products_published_featured
  ON public.products (is_featured DESC, published_at DESC)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_products_published_category_pub
  ON public.products (category_id, published_at DESC)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_products_published_promo
  ON public.products (published_at DESC)
  WHERE status = 'published' AND promo_price IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_product_variants_product_active_pos
  ON public.product_variants (product_id, position)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_reviews_product_published_created
  ON public.reviews (product_id, created_at DESC)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_categories_active_order
  ON public.categories (display_order, name_fr)
  WHERE is_active = true;

-- 2) High-impact foreign key covering indexes (flagged by Supabase Advisor)
CREATE INDEX IF NOT EXISTS idx_product_attr_values_option
  ON public.product_attribute_values (option_id)
  WHERE option_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_variant_attr_values_attr
  ON public.variant_attribute_values (attribute_id);

CREATE INDEX IF NOT EXISTS idx_orders_promotion
  ON public.orders (promotion_id)
  WHERE promotion_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_finance_entries_order
  ON public.finance_entries (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_shipments_provider
  ON public.delivery_shipments (provider_id);

CREATE INDEX IF NOT EXISTS idx_wishlists_product
  ON public.wishlists (product_id);

CREATE INDEX IF NOT EXISTS idx_loyalty_tx_order
  ON public.loyalty_transactions (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_po_items_product
  ON public.purchase_order_items (product_id);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_from
  ON public.warehouse_transfers (from_warehouse_id);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_to
  ON public.warehouse_transfers (to_warehouse_id);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_variant
  ON public.warehouse_transfers (variant_id);

CREATE INDEX IF NOT EXISTS idx_abandoned_carts_user
  ON public.abandoned_carts (user_id)
  WHERE user_id IS NOT NULL;

-- 3) RLS InitPlan optimization: wrap auth.uid() in (select auth.uid()) so Postgres
-- evaluates the user ID ONCE per statement instead of once per scanned row.

DROP POLICY IF EXISTS "Customers read own orders; staff read all" ON public.orders;
CREATE POLICY "Customers read own orders; staff read all"
  ON public.orders FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())) OR is_staff());

DROP POLICY IF EXISTS "Read items of own orders; staff all" ON public.order_items;
CREATE POLICY "Read items of own orders; staff all"
  ON public.order_items FOR SELECT TO authenticated
  USING (
    is_staff()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND o.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Read own profile; staff read all" ON public.profiles;
CREATE POLICY "Read own profile; staff read all"
  ON public.profiles FOR SELECT TO authenticated
  USING ((id = (select auth.uid())) OR is_staff());

DROP POLICY IF EXISTS "Insert own profile" ON public.profiles;
CREATE POLICY "Insert own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = (select auth.uid()));

DROP POLICY IF EXISTS "Update own profile" ON public.profiles;
CREATE POLICY "Update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()));

DROP POLICY IF EXISTS "Users read own roles; admins read all" ON public.user_roles;
CREATE POLICY "Users read own roles; admins read all"
  ON public.user_roles FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())) OR is_admin());

DROP POLICY IF EXISTS "Admins revoke roles" ON public.user_roles;
CREATE POLICY "Admins revoke roles"
  ON public.user_roles FOR DELETE TO authenticated
  USING (is_admin() AND (user_id <> (select auth.uid())));

DROP POLICY IF EXISTS "user_rbac_roles_read" ON public.user_rbac_roles;
CREATE POLICY "user_rbac_roles_read"
  ON public.user_rbac_roles FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())) OR has_permission('rbac.manage'::text) OR is_admin());

DROP POLICY IF EXISTS "Public reads published reviews" ON public.reviews;
CREATE POLICY "Public reads published reviews"
  ON public.reviews FOR SELECT TO anon, authenticated
  USING ((status = 'published'::public.review_status) OR (user_id = (select auth.uid())) OR is_staff());

DROP POLICY IF EXISTS "Purchasers write reviews" ON public.reviews;
CREATE POLICY "Purchasers write reviews"
  ON public.reviews FOR INSERT TO authenticated
  WITH CHECK ((user_id = (select auth.uid())) AND has_purchased(product_id));

DROP POLICY IF EXISTS "Authors edit own reviews; staff moderate" ON public.reviews;
CREATE POLICY "Authors edit own reviews; staff moderate"
  ON public.reviews FOR UPDATE TO authenticated
  USING ((user_id = (select auth.uid())) OR is_staff())
  WITH CHECK ((user_id = (select auth.uid())) OR is_staff());

DROP POLICY IF EXISTS "Authors or admins delete reviews" ON public.reviews;
CREATE POLICY "Authors or admins delete reviews"
  ON public.reviews FOR DELETE TO authenticated
  USING ((user_id = (select auth.uid())) OR is_admin());

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Users mark own notifications" ON public.notifications;
CREATE POLICY "Users mark own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "notifications_staff_all" ON public.notifications;
CREATE POLICY "notifications_staff_all"
  ON public.notifications FOR ALL TO authenticated
  USING ((user_id = (select auth.uid())) OR is_staff())
  WITH CHECK (is_staff() OR (user_id = (select auth.uid())));

DROP POLICY IF EXISTS "wishlists_own_all" ON public.wishlists;
CREATE POLICY "wishlists_own_all"
  ON public.wishlists FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "loyalty_accounts_own_or_staff" ON public.loyalty_accounts;
CREATE POLICY "loyalty_accounts_own_or_staff"
  ON public.loyalty_accounts FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())) OR is_staff());

DROP POLICY IF EXISTS "loyalty_transactions_own_or_staff" ON public.loyalty_transactions;
CREATE POLICY "loyalty_transactions_own_or_staff"
  ON public.loyalty_transactions FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())) OR is_staff());

-- ===== 0038_growth_blog_cms_influencers_email.sql =====
-- ============================================================================
-- 0038_growth_blog_cms_influencers_email.sql
-- Blog SEO, Free CMS Pages, Influencer Commissions (IG/TikTok TN) & Email Config
-- ============================================================================

-- 1) Blog Posts (Bilingual FR/AR + SEO metadata)
CREATE TABLE IF NOT EXISTS public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'guides',
  title_fr text NOT NULL,
  title_ar text,
  excerpt_fr text NOT NULL DEFAULT '',
  excerpt_ar text,
  content_fr text NOT NULL DEFAULT '',
  content_ar text,
  cover_image text,
  author_name text NOT NULL DEFAULT 'Équipe Maison Noura',
  seo_title_fr text,
  seo_title_ar text,
  seo_description_fr text,
  seo_description_ar text,
  seo_keywords text[] NOT NULL DEFAULT '{}',
  is_published boolean NOT NULL DEFAULT true,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_published
  ON public.blog_posts (published_at DESC)
  WHERE is_published = true;

ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blog_posts_public_read" ON public.blog_posts;
CREATE POLICY "blog_posts_public_read"
  ON public.blog_posts FOR SELECT TO anon, authenticated
  USING (is_published = true OR is_staff());

DROP POLICY IF EXISTS "blog_posts_staff_all" ON public.blog_posts;
CREATE POLICY "blog_posts_staff_all"
  ON public.blog_posts FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT ON TABLE public.blog_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.blog_posts TO authenticated;

-- 2) Free CMS Pages (Bilingual FR/AR + SEO metadata)
CREATE TABLE IF NOT EXISTS public.cms_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_fr text NOT NULL,
  title_ar text,
  content_fr text NOT NULL DEFAULT '',
  content_ar text,
  seo_title_fr text,
  seo_description_fr text,
  show_in_footer boolean NOT NULL DEFAULT true,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cms_pages_public_read" ON public.cms_pages;
CREATE POLICY "cms_pages_public_read"
  ON public.cms_pages FOR SELECT TO anon, authenticated
  USING (is_published = true OR is_staff());

DROP POLICY IF EXISTS "cms_pages_staff_all" ON public.cms_pages;
CREATE POLICY "cms_pages_staff_all"
  ON public.cms_pages FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT ON TABLE public.cms_pages TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.cms_pages TO authenticated;

-- 3) Influencer & Affiliate Partners (Instagram / TikTok / YouTube Tunisie)
CREATE TABLE IF NOT EXISTS public.influencer_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  handle text NOT NULL,
  platform text NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'tiktok', 'youtube', 'facebook')),
  promo_code text NOT NULL UNIQUE,
  commission_pct numeric(5,2) NOT NULL DEFAULT 10 CHECK (commission_pct >= 0 AND commission_pct <= 50),
  fixed_fee_tnd numeric(12,3) NOT NULL DEFAULT 0,
  paid_commission_tnd numeric(12,3) NOT NULL DEFAULT 0,
  phone text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_influencer_promo_code ON public.influencer_partners (promo_code);

ALTER TABLE public.influencer_partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "influencer_partners_staff_all" ON public.influencer_partners;
CREATE POLICY "influencer_partners_staff_all"
  ON public.influencer_partners FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.influencer_partners TO authenticated;

-- 4) Transactional Email Provider Settings (Resend / Brevo)
CREATE TABLE IF NOT EXISTS public.email_provider_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider text NOT NULL DEFAULT 'resend' CHECK (provider IN ('resend', 'brevo', 'none')),
  api_key text,
  from_email text NOT NULL DEFAULT 'commandes@maisonnoura.tn',
  from_name text NOT NULL DEFAULT 'Maison Noura',
  auto_order_confirmation boolean NOT NULL DEFAULT true,
  auto_invoice_on_ship boolean NOT NULL DEFAULT true,
  auto_abandoned_cart boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_provider_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_provider_settings_staff_all" ON public.email_provider_settings;
CREATE POLICY "email_provider_settings_staff_all"
  ON public.email_provider_settings FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT, INSERT, UPDATE ON TABLE public.email_provider_settings TO authenticated;

INSERT INTO public.email_provider_settings (id, provider, from_email, from_name)
VALUES (1, 'resend', 'commandes@maisonnoura.tn', 'Maison Noura')
ON CONFLICT (id) DO NOTHING;

-- Seed initial SEO blog articles & CMS pages
INSERT INTO public.blog_posts (
  slug, category, title_fr, title_ar, excerpt_fr, excerpt_ar, content_fr, content_ar,
  cover_image, seo_title_fr, seo_description_fr, seo_keywords, is_published
) VALUES
(
  'guide-friteuse-sans-huile-air-fryer-tunisie',
  'electromenager',
  'Comment choisir sa friteuse sans huile (Air Fryer) en Tunisie en 2026 ?',
  'كيف تختار القلاية الهوائية (Air Fryer) المناسبة في تونس؟',
  'Capacité, puissance, consommation électrique et prix en TND : notre guide complet pour bien choisir votre Air Fryer en Tunisie.',
  'السعة، القدرة، استهلاك الكهرباء والسعر بالدينار التونسي: دليلك الشامل لاختيار القلاية الهوائية.',
  E'## Pourquoi l''Air Fryer est devenu indispensable dans les cuisines tunisiennes\n\nLa friteuse sans huile permet de préparer des plats croustillants (frites, bricks légers, poulet rôti, légumes grillés) avec jusqu''à 85 % d''huile en moins. En plus du gain santé, la cuisson est 2 fois plus rapide qu''un four classique.\n\n## Les 4 critères clés avant d''acheter en Tunisie\n\n1. **La capacité (Litres)** : Pour 1 à 2 personnes, 3,5 L suffisent. Pour une famille tunisienne de 3 à 5 personnes, choisissez **4,5 L à 6 L** comme notre AirPure 4,5 L.\n2. **La puissance (Watts)** : Privilégiez au moins **1400 W à 1500 W** pour obtenir un vrai dorage uniforme sans dessécher les aliments.\n3. **Le revêtement antiadhésif** : Un panier amovible facile à nettoyer au quotidien est essentiel.\n4. **La garantie locale & SAV en Tunisie** : Achetez toujours auprès d''une boutique offrant une garantie claire et un paiement sécurisé à la livraison (COD).\n\n## Quel budget prévoir en Dinar Tunisien (TND) ?\n\nComptez entre **250 DT et 350 DT** pour un modèle fiable 4,5 L garanti 2 ans avec livraison sur les 24 gouvernorats.',
  E'## لماذا أصبحت القلاية الهوائية أساسية في المطبخ التونسي؟\n\nتسمح القلاية الهوائية بطهي الأطعمة المقرمشة بنسبة زيت أقل تصل إلى 85٪ وبسرعة مضاعفة مقارنة بالفرن التقليدي.\n\n## أهم 4 معايير قبل الشراء في تونس\n\n1. **السعة باللتر**: لعائلة من 3 إلى 5 أفراد يُنصح بسعة **4.5 إلى 6 لتر**.\n2. **القدرة الكهربائية**: اختر 1400 إلى 1500 واط لطهي متوازن وسريع.\n3. **سهولة التنظيف**: سلة قابلة للإزالة بطبقة مانعة للالتصاق.\n4. **الضمان والتوصيل**: اختر متجراً موثوقاً يوفر الدفع عند الاستلام وضماناً محلياً.',
  '/demo/air-fryer.jpg',
  'Guide Air Fryer Tunisie 2026 : Prix TND & Conseils — Maison Noura',
  'Comment choisir sa friteuse sans huile (Air Fryer) en Tunisie : capacité 4,5L, puissance 1500W, prix en TND et livraison 24 gouvernorats.',
  ARRAY['air fryer tunisie', 'friteuse sans huile prix tunisie', 'electromenager tunisie', 'paiement a la livraison'],
  true
),
(
  'choisir-casque-bluetooth-anc-tunisie',
  'audio',
  'Casque Bluetooth ANC : comment choisir le meilleur son pour le travail et les voyages ?',
  'سماعات البلوتوث بعزل الضوضاء ANC: دليلك للاختيار الأمثل',
  'Réduction de bruit active, autonomie 40h, confort des coussinets et connexion Bluetooth 5.3 : tout savoir avant d''acheter.',
  'عزل الضوضاء النشط، عمر البطارية 40 ساعة، الراحة والاتصال عبر بلوتوث 5.3.',
  E'## Comprendre la réduction de bruit active (ANC)\n\nQue vous travailliez en open-space à Tunis, dans un café ou dans les transports, la technologie ANC filtre les bruits ambiants graves pour vous permettre de rester concentré sans monter le volume.\n\n## Autonomie & confort longue durée\n\nUn bon casque sans fil doit offrir **au moins 30 à 40 heures d''autonomie** avec charge rapide USB-C et des coussinets souples qui ne chauffent pas les oreilles.\n\n## Pourquoi acheter sur Maison Noura ?\n\nTous nos équipements audio (Casque Aura ANC, Nuage Buds, Brise Mini) sont couverts par une **garantie 2 ans** et livrés en 24 à 72h partout en Tunisie.',
  E'## ما هي ميزة عزل الضوضاء النشط ANC؟\n\nتساعد تقنية عزل الضوضاء على تقليل الأصوات المحيطة أثناء العمل أو الدراسة أو السفر للاستمتاع بصوت نقي دون الحاجة لرفع الصوت.\n\n## عمر البطارية والراحة\n\nاختر سماعة توفر بطارية تدوم من 30 إلى 40 ساعة مع شحن سريع USB-C وضمان لمدة سنتين في تونس.',
  '/demo/casque-audio.jpg',
  'Meilleur Casque Bluetooth ANC en Tunisie — Guide Audio Maison Noura',
  'Comparatif et guide d''achat casque sans fil Bluetooth ANC en Tunisie : autonomie 40h, garantie 2 ans, prix en TND et livraison rapide.',
  ARRAY['casque bluetooth tunisie', 'casque anc tunisie', 'audio sans fil tunisie'],
  true
),
(
  'reussir-son-espresso-maison-tunisie',
  'electromenager',
  'Réussir un vrai espresso crémeux à la maison : 5 astuces de barista',
  '5 أسرار لتحضير قهوة إسبريسو مثالية في المنزل',
  'Pression 15 bars, mouture, température de l''eau et entretien : transformez votre cuisine en coffee shop à Tunis, Sousse ou Sfax.',
  'ضغط 15 بار، درجة الطحن وحرارة الماء: استمتع بقهوة إسبريسو احترافية في منزلك.',
  E'## 1. La pression idéale : 15 bars\n\nUne extraction riche en crema dorée demande une pression stable de 15 bars et une montée en température rapide (1350 W).\n\n## 2. Une eau filtrée et une tasse préchauffée\n\nEn Tunisie, l''eau du robinet peut être calcaire : utilisez de l''eau filtrée ou minérale peu calcaire pour préserver votre machine et révéler les arômes du café.\n\n## 3. Le tassage régulier\n\nTassez la mouture de façon droite et uniforme sans forcer excessivement pour que l''extraction dure environ 25 secondes.',
  E'## 1. الضغط المثالي 15 بار\n\nللحصول على كريمة غنية وذهبية، تحتاج آلة القهوة إلى ضغط مستقر بقوة 15 بار.\n\n## 2. جودة الماء وتسخين الفنجان\n\nاستخدم ماءً مفلترًا للحفاظ على الآلة وإبراز نكهة القهوة الأصلية.',
  '/demo/machine-espresso.jpg',
  'Réussir son Espresso à la Maison en Tunisie — Guide Barista',
  '5 conseils pratiques pour réussir votre espresso maison en Tunisie avec une machine 15 bars. Livraison 24 gouvernorats et garantie 2 ans.',
  ARRAY['machine espresso tunisie', 'café maison tunisie', 'machine a cafe prix tnd'],
  true
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cms_pages (
  slug, title_fr, title_ar, content_fr, content_ar, seo_title_fr, seo_description_fr, show_in_footer, is_published
) VALUES
(
  'a-propos',
  'À propos de Maison Noura',
  'من نحن — دار نورة',
  E'## Une maison tunisienne dédiée à l''essentiel du quotidien\n\n**Maison Noura** sélectionne avec exigence des pièces de mode, d''audio, de petit électroménager et d''art de la table pensées pour durer.\n\n## Nos engagements en Tunisie\n\n- **Qualité vérifiée** avant chaque expédition depuis nos entrepôts.\n- **Livraison rapide 24–72h** dans les 24 gouvernorats de Tunisie.\n- **Paiement en toute sérénité** : en espèces à la livraison (COD) ou en ligne en Dinar Tunisien (TND).\n- **Service client humain** joignable 6j/7 par téléphone et WhatsApp.',
  E'## دار نورة: أناقة وجودة لكل يوم في تونس\n\nتختار **دار نورة** بعناية منتجات الأزياء، الصوتيات، الأجهزة المنزلية والديكور لتجمع بين الجودة العالية والتصميم الأنيق.\n\n## التزاماتنا\n\n- توصيل سريع خلال 24 إلى 72 ساعة إلى 24 ولاية.\n- دفع آمن عند الاستلام أو إلكترونياً بالدينار التونسي.\n- خدمة حرفاء متوفرة 6 أيام في الأسبوع عبر الهاتف وواتساب.',
  'À propos de Maison Noura — Boutique en ligne Tunisie',
  'Découvrez l''histoire et les engagements de Maison Noura : mode, audio, électroménager et déco livrés partout en Tunisie avec paiement à la livraison.',
  true,
  true
),
(
  'guide-tailles',
  'Guide des tailles (Mode Femme & Homme)',
  'دليل المقاسات (أزياء النساء والرجال)',
  E'## Comment bien prendre vos mesures\n\nUtilisez un mètre ruban souple sans serrer autour du tour de poitrine, du tour de taille et du tour de hanches.\n\n## Correspondance des tailles standards\n\n- **XS** : Poitrine 82–86 cm · Taille 64–68 cm\n- **S** : Poitrine 86–90 cm · Taille 68–72 cm\n- **M** : Poitrine 90–96 cm · Taille 72–78 cm\n- **L** : Poitrine 96–102 cm · Taille 78–84 cm\n- **XL** : Poitrine 102–110 cm · Taille 84–92 cm\n\n## Un doute entre deux tailles ?\n\nÉcrivez-nous directement sur WhatsApp : notre équipe vous conseille en 2 minutes, et **l''échange de taille est accepté sous 14 jours**.',
  E'## كيف تختار مقاسك الصحيح؟\n\n- **XS**: الصدر 82–86 سم · الخصر 64–68 سم\n- **S**: الصدر 86–90 سم · الخصر 68–72 سم\n- **M**: الصدر 90–96 سم · الخصر 72–78 سم\n- **L**: الصدر 96–102 سم · الخصر 78–84 سم\n- **XL**: الصدر 102–110 سم · الخصر 84–92 سم\n\nفي حالة التردد بين مقاسين، تواصل معنا على واتساب مع إمكانية الاستبدال خلال 14 يوماً.',
  'Guide des tailles Femme & Homme — Maison Noura Tunisie',
  'Consultez notre guide des tailles XS à XL pour bien choisir vos vêtements Maison Noura en Tunisie. Échange facile sous 14 jours.',
  true,
  true
)
ON CONFLICT (slug) DO NOTHING;

-- ===== 0039_r5_pos_returns_loyalty_checkout_contact.sql =====
-- ============================================================================
-- 0039_r5_pos_returns_loyalty_checkout_contact.sql
-- R5 Root-Cause Fixes:
--   A) Schema constraints & RBAC RLS alignment (payment_method, pickup_warehouse_id, returns.user_id nullable, finances.view)
--   B) POS create_pos_sale (stock_state='consumed', payment_method check, dedupe_key, _move_stock, status history)
--   C) Returns (admin_create_return, staff request_return, process_return net reversal, direct delivered->returned restock & backfill)
--   D) Loyalty (collision-free referral code, order delivery accrual & return reversal trigger + backfill)
--   E) Contact inquiry SECURITY DEFINER RPC (submit_contact_inquiry)
--   F) create_order extension (_pickup_warehouse_id 0 DT delivery, _payment_method, authoritative items/totals return)
-- ============================================================================

-- ============================================================================
-- A) Schema, Constraints & RBAC RLS Fixes
-- ============================================================================
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('cod', 'pos_cash', 'pos_card', 'konnect', 'flouci', 'paymee', 'clictopay'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_pickup_warehouse
  ON public.orders (pickup_warehouse_id)
  WHERE pickup_warehouse_id IS NOT NULL;

ALTER TABLE public.returns ALTER COLUMN user_id DROP NOT NULL;

DROP POLICY IF EXISTS "operating_expenses_finance_all" ON public.operating_expenses;
CREATE POLICY "operating_expenses_finance_all"
  ON public.operating_expenses FOR ALL TO authenticated
  USING (public.is_admin() OR public.has_permission('finances.view'))
  WITH CHECK (public.is_admin() OR public.has_permission('finances.manage'));

DROP POLICY IF EXISTS "tax_settings_finance_all" ON public.tax_settings;
CREATE POLICY "tax_settings_finance_all"
  ON public.tax_settings FOR ALL TO authenticated
  USING (public.is_admin() OR public.has_permission('finances.view'))
  WITH CHECK (public.is_admin() OR public.has_permission('finances.manage'));

DROP POLICY IF EXISTS "Admins read finance" ON public.finance_entries;
CREATE POLICY "Admins read finance"
  ON public.finance_entries FOR SELECT TO authenticated
  USING (public.is_admin() OR public.has_permission('finances.view'));

-- ============================================================================
-- B) Item #1: Atomic POS Sale RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_pos_sale(
  _customer_name text default 'Client Comptoir',
  _phone text default '00000000',
  _city text default 'Tunis',
  _payment_method text default 'pos_cash',
  _items jsonb default '[]'::jsonb,
  _note text default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid;
  v_ref text;
  v_pay_method text;
  r record;
  v_var record;
  v_unit_price numeric(12,3);
  v_unit_cost numeric(12,3);
  v_line_total numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_total_cogs numeric(12,3) := 0;
  v_lines int := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_pay_method := coalesce(nullif(btrim(_payment_method), ''), 'pos_cash');
  IF v_pay_method NOT IN ('pos_cash', 'pos_card') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  LOOP
    v_ref := 'POS-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 9000 + 1000))::int::text, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orders WHERE reference = v_ref);
  END LOOP;

  INSERT INTO public.orders (
    reference, customer_name, phone, city, address, instructions,
    status, payment_status, payment_method, subtotal, discount_total, delivery_fee, total,
    stock_state, confirmed_at, shipped_at, delivered_at
  )
  VALUES (
    v_ref,
    coalesce(nullif(btrim(_customer_name), ''), 'Client Comptoir'),
    coalesce(nullif(btrim(_phone), ''), '00000000'),
    coalesce(nullif(btrim(_city), ''), 'Tunis'),
    'Vente Point de Vente (POS)',
    nullif(btrim(coalesce(_note, '')), ''),
    'delivered',
    'paid',
    v_pay_method,
    0, 0, 0, 0,
    'consumed',
    now(), now(), now()
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int)::int AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
    ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty <= 0 OR r.qty > 100 THEN
      RAISE EXCEPTION 'invalid_quantity';
    END IF;

    SELECT pv.id, pv.product_id, pv.sku, pv.price, pv.promo_price, pv.is_active, p.name_fr
    INTO v_var
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = r.variant_id;

    IF NOT FOUND OR NOT v_var.is_active THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    PERFORM public._move_stock(
      r.variant_id,
      'available',
      null,
      r.qty,
      'shipment',
      'Vente POS ' || v_ref,
      v_order_id,
      null,
      auth.uid()
    );

    SELECT coalesce(vc.cost, 0) INTO v_unit_cost
    FROM public.variant_costs vc
    WHERE vc.variant_id = r.variant_id;
    v_unit_cost := coalesce(v_unit_cost, 0);

    v_unit_price := coalesce(v_var.promo_price, v_var.price);
    v_line_total := round((v_unit_price * r.qty)::numeric, 3);

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, sku, quantity,
      unit_price, unit_cost, line_total
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.sku, r.qty,
      v_unit_price, v_unit_cost, v_line_total
    );

    v_subtotal := v_subtotal + v_line_total;
    v_total_cogs := v_total_cogs + round((v_unit_cost * r.qty)::numeric, 3);
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  UPDATE public.orders
  SET subtotal = v_subtotal, total = v_subtotal, updated_at = now()
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (v_order_id, null, 'delivered', 'Vente POS ' || v_ref || ' (' || v_pay_method || ')', auth.uid());

  INSERT INTO public.finance_entries (order_id, entry_type, amount, dedupe_key, note, created_by)
  VALUES
    (v_order_id, 'revenue', v_subtotal, 'revenue:' || v_order_id, 'Vente POS ' || v_ref, auth.uid()),
    (v_order_id, 'cash_collected', v_subtotal, 'cash:' || v_order_id, 'Encaissement POS ' || v_ref, auth.uid()),
    (v_order_id, 'cogs', v_total_cogs, 'cogs:' || v_order_id, 'COGS POS ' || v_ref, auth.uid())
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'reference', v_ref,
    'total', v_subtotal,
    'payment_method', v_pay_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_pos_sale(text, text, text, text, jsonb, text) FROM public;
GRANT EXECUTE ON FUNCTION public.create_pos_sale(text, text, text, text, jsonb, text) TO authenticated;

-- ============================================================================
-- C) Item #2: Returns SQL, Reversals & Direct Order Return Reconciliation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_create_return(
  _order_id uuid,
  _items jsonb,
  _reason text,
  _description text default null,
  _initial_status public.return_status default 'approved'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_return_id uuid;
  v_ref text;
  r record;
  v_oi public.order_items;
  v_already int;
  v_count int := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _initial_status NOT IN ('approved', 'received') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;
  IF coalesce(length(trim(_reason)), 0) < 2 OR length(_reason) > 200 THEN
    RAISE EXCEPTION 'invalid_reason';
  END IF;
  IF length(coalesce(_description, '')) > 2000 THEN
    RAISE EXCEPTION 'invalid_description';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'order_not_delivered';
  END IF;

  v_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
  INSERT INTO public.returns (reference, order_id, user_id, status, reason, description)
  VALUES (
    v_ref,
    _order_id,
    v_order.user_id,
    _initial_status,
    trim(_reason),
    nullif(trim(coalesce(_description, '')), '')
  )
  RETURNING id INTO v_return_id;

  FOR r IN
    SELECT (e->>'order_item_id')::uuid AS oid, sum((e->>'quantity')::int)::int AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  LOOP
    IF r.qty IS NULL OR r.qty <= 0 THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_oi FROM public.order_items WHERE id = r.oid AND order_id = _order_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_item';
    END IF;
    SELECT coalesce(sum(ri.quantity), 0) INTO v_already
    FROM public.return_items ri
    JOIN public.returns rt ON rt.id = ri.return_id
    WHERE ri.order_item_id = r.oid AND rt.status <> 'rejected';

    IF v_already + r.qty > v_oi.quantity THEN
      RAISE EXCEPTION 'quantity_exceeds_order';
    END IF;

    INSERT INTO public.return_items (return_id, order_item_id, variant_id, quantity)
    VALUES (v_return_id, r.oid, v_oi.variant_id, r.qty);
    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (v_return_id, null, _initial_status, 'Retour créé par l''équipe', auth.uid());

  IF v_order.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_order.user_id, 'Retour ' || v_ref, 'Statut : ' || _initial_status::text, '/my-returns');
  END IF;

  RETURN jsonb_build_object('return_id', v_return_id, 'reference', v_ref, 'status', _initial_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_return(uuid, jsonb, text, text, public.return_status) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_create_return(uuid, jsonb, text, text, public.return_status) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_return(
  _order_id uuid,
  _items jsonb,
  _reason text,
  _description text default null,
  _photos text[] default array[]::text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_window int;
  v_return_id uuid;
  v_ref text;
  r record;
  v_oi public.order_items;
  v_already int;
  v_count int := 0;
  v_is_staff boolean := public.is_staff();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF coalesce(length(trim(_reason)), 0) < 2 OR length(_reason) > 200 THEN
    RAISE EXCEPTION 'invalid_reason';
  END IF;
  IF length(coalesce(_description, '')) > 2000 THEN
    RAISE EXCEPTION 'invalid_description';
  END IF;
  IF coalesce(array_length(_photos, 1), 0) > 6 THEN
    RAISE EXCEPTION 'too_many_photos';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR (NOT v_is_staff AND v_order.user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'order_not_delivered';
  END IF;

  IF NOT v_is_staff THEN
    SELECT return_window_days INTO v_window FROM public.store_settings WHERE id;
    IF v_order.delivered_at < now() - make_interval(days => v_window) THEN
      RAISE EXCEPTION 'return_window_expired';
    END IF;
  END IF;

  v_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
  INSERT INTO public.returns (reference, order_id, user_id, reason, description, photos)
  VALUES (
    v_ref,
    _order_id,
    v_order.user_id,
    trim(_reason),
    nullif(trim(coalesce(_description, '')), ''),
    coalesce(_photos, array[]::text[])
  )
  RETURNING id INTO v_return_id;

  FOR r IN
    SELECT (e->>'order_item_id')::uuid AS oid, sum((e->>'quantity')::int)::int AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  LOOP
    IF r.qty IS NULL OR r.qty <= 0 THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_oi FROM public.order_items WHERE id = r.oid AND order_id = _order_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_item';
    END IF;
    SELECT coalesce(sum(ri.quantity), 0) INTO v_already
    FROM public.return_items ri
    JOIN public.returns rt ON rt.id = ri.return_id
    WHERE ri.order_item_id = r.oid AND rt.status <> 'rejected';
    IF v_already + r.qty > v_oi.quantity THEN
      RAISE EXCEPTION 'quantity_exceeds_order';
    END IF;
    INSERT INTO public.return_items (return_id, order_item_id, variant_id, quantity)
    VALUES (v_return_id, r.oid, v_oi.variant_id, r.qty);
    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (v_return_id, null, 'requested', 'Demande de retour', auth.uid());

  RETURN jsonb_build_object('return_id', v_return_id, 'reference', v_ref);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_return(uuid, jsonb, text, text, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.request_return(uuid, jsonb, text, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_return_status(
  _return_id uuid,
  _status public.return_status,
  _note text default null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v public.returns;
  v_ok boolean;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  SELECT * INTO v FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;
  v_ok := CASE v.status
    WHEN 'requested' THEN _status IN ('approved', 'rejected')
    WHEN 'approved' THEN _status IN ('received', 'rejected')
    ELSE false
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'invalid_transition';
  END IF;

  UPDATE public.returns
  SET status = _status,
      admin_note = coalesce(nullif(trim(coalesce(_note, '')), ''), admin_note)
  WHERE id = _return_id;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (_return_id, v.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  IF v.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v.user_id, 'Retour ' || v.reference, 'Statut : ' || _status::text, '/my-returns');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_return_status(uuid, public.return_status, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_return_status(uuid, public.return_status, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.seller_update_return_status(
  _return_id uuid,
  _status public.return_status,
  _note text default null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := public.current_seller_id();
  v_ret public.returns;
  v_ok boolean;
  v_bad int;
BEGIN
  IF v_seller_id IS NULL THEN
    RAISE EXCEPTION 'not_a_seller';
  END IF;
  SELECT * INTO v_ret FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  SELECT count(*) INTO v_bad
  FROM public.return_items ri
  JOIN public.order_items oi ON oi.id = ri.order_item_id
  WHERE ri.return_id = _return_id AND oi.seller_id IS DISTINCT FROM v_seller_id;
  IF v_bad > 0 OR NOT EXISTS (SELECT 1 FROM public.return_items ri WHERE ri.return_id = _return_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_ok := CASE v_ret.status
    WHEN 'requested' THEN _status IN ('approved', 'rejected')
    WHEN 'approved' THEN _status IN ('received', 'rejected')
    ELSE false
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'invalid_transition';
  END IF;

  UPDATE public.returns
  SET status = _status,
      admin_note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), admin_note)
  WHERE id = _return_id;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (_return_id, v_ret.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  IF v_ret.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_ret.user_id, 'Retour ' || v_ret.reference, 'Statut : ' || _status::text, '/my-returns');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seller_update_return_status(uuid, public.return_status, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.seller_update_return_status(uuid, public.return_status, text) TO authenticated;

CREATE OR REPLACE FUNCTION public._finalize_direct_order_return(
  _order_id uuid,
  _group_id uuid default null,
  _note text default null,
  _actor uuid default null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_group public.seller_order_groups;
  v_stock_state public.stock_state;
  v_ret_id uuid;
  v_ret_ref text;
  v_ri_id uuid;
  v_rem_qty int;
  v_rem_rev numeric(12,3);
  v_rem_cogs numeric(12,3);
  v_comm_rev numeric(12,3);
  v_total_refund numeric(12,3) := 0;
  r record;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF _group_id IS NOT NULL THEN
    SELECT * INTO v_group FROM public.seller_order_groups WHERE id = _group_id FOR UPDATE;
    v_stock_state := v_group.stock_state;
  ELSE
    v_stock_state := v_order.stock_state;
  END IF;

  FOR r IN
    SELECT oi.*,
           oi.quantity - coalesce((
             SELECT sum(ri.quantity)
             FROM public.return_items ri
             JOIN public.returns rt ON rt.id = ri.return_id
             WHERE ri.order_item_id = oi.id AND rt.status = 'processed'
           ), 0) AS rem_qty
    FROM public.order_items oi
    WHERE oi.order_id = _order_id
      AND (_group_id IS NULL OR oi.seller_group_id = _group_id)
    ORDER BY oi.variant_id, oi.id
  LOOP
    v_rem_qty := coalesce(r.rem_qty, 0);
    IF v_rem_qty <= 0 THEN
      CONTINUE;
    END IF;

    IF v_ret_id IS NULL THEN
      v_ret_ref := 'RT' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.return_ref_seq')::text, 5, '0');
      INSERT INTO public.returns (
        reference, order_id, user_id, status, reason, admin_note,
        refund_amount, processed_at, processed_by
      )
      VALUES (
        v_ret_ref,
        _order_id,
        v_order.user_id,
        'processed',
        coalesce(nullif(left(trim(coalesce(_note, '')), 200), ''), 'Retour commande'),
        nullif(left(trim(coalesce(_note, '')), 2000), ''),
        0,
        now(),
        _actor
      )
      RETURNING id INTO v_ret_id;
    END IF;

    v_rem_rev := round(((r.line_total - r.discount_amount) * v_rem_qty / r.quantity)::numeric, 3);
    v_rem_cogs := round((r.unit_cost * v_rem_qty)::numeric, 3);

    INSERT INTO public.return_items (
      return_id, order_item_id, variant_id, quantity, condition, processed_at, loss_amount
    )
    VALUES (
      v_ret_id, r.id, r.variant_id, v_rem_qty, 'resalable', now(), 0
    )
    RETURNING id INTO v_ri_id;

    IF v_stock_state = 'consumed' THEN
      PERFORM public._move_stock(
        r.variant_id,
        null,
        'available',
        v_rem_qty,
        'return_restock',
        'Retour ' || v_ret_ref,
        _order_id,
        v_ret_id,
        _actor
      );
    END IF;

    IF r.seller_id IS NULL THEN
      INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
      VALUES
        ('return_revenue_reversal', v_rem_rev, _order_id, v_ret_id, r.variant_id, 'return_rev:' || v_ri_id, _actor),
        ('return_cogs_reversal', v_rem_cogs, _order_id, v_ret_id, r.variant_id, 'return_cogs:' || v_ri_id, _actor)
      ON CONFLICT (dedupe_key) DO NOTHING;
    ELSE
      v_comm_rev := round((r.commission_amount * v_rem_qty / r.quantity)::numeric, 3);
      IF v_comm_rev > 0 THEN
        INSERT INTO public.finance_entries (
          entry_type, amount, order_id, return_id, seller_id, seller_group_id, dedupe_key, created_by
        )
        VALUES (
          'commission_reversal', v_comm_rev, _order_id, v_ret_id, r.seller_id, r.seller_group_id,
          'commission_rev:' || v_ri_id, _actor
        )
        ON CONFLICT (dedupe_key) DO NOTHING;

        UPDATE public.seller_order_groups
        SET commission_reversed = commission_reversed + v_comm_rev
        WHERE id = r.seller_group_id;
      END IF;
    END IF;

    IF r.seller_group_id IS NOT NULL THEN
      UPDATE public.seller_order_groups
      SET refund_total = refund_total + v_rem_rev,
          net_amount = subtotal - discount_total - (refund_total + v_rem_rev)
                      - (commission_total - commission_reversed)
                      - CASE WHEN seller_id IS NULL THEN 0 ELSE commission_fixed END
      WHERE id = r.seller_group_id;
    END IF;

    v_total_refund := v_total_refund + v_rem_rev;
  END LOOP;

  IF v_ret_id IS NOT NULL THEN
    UPDATE public.returns
    SET refund_amount = v_total_refund
    WHERE id = v_ret_id;

    INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
    VALUES (
      v_ret_id,
      null,
      'processed',
      coalesce(nullif(left(trim(coalesce(_note, '')), 500), ''), 'Retour complet commande ' || v_order.reference),
      _actor
    );

    IF v_order.payment_status = 'paid' AND v_total_refund > 0 THEN
      INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, dedupe_key, created_by)
      VALUES ('refund', v_total_refund, _order_id, v_ret_id, 'refund:' || v_ret_id, _actor)
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._finalize_direct_order_return(uuid, uuid, text, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._apply_group_status(
  _group_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group public.seller_order_groups;
  v_order public.orders;
  r record;
  v_rev numeric(12,3);
  v_cogs numeric(12,3);
  v_disc numeric(12,3);
BEGIN
  SELECT * INTO v_group FROM public.seller_order_groups WHERE id = _group_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'seller_group_not_found'; END IF;
  IF v_group.status = _status THEN RAISE EXCEPTION 'same_status'; END IF;
  IF v_group.status IN ('cancelled', 'returned') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF v_group.status = 'delivered' AND _status <> 'returned' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF _status = 'returned' AND v_group.status <> 'delivered' THEN RAISE EXCEPTION 'invalid_transition'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_group.order_id;

  IF _status IN ('shipped', 'out_for_delivery', 'delivered') AND v_group.stock_state = 'reserved' THEN
    FOR r IN
      SELECT variant_id, sum(quantity)::int q
      FROM public.order_items
      WHERE seller_group_id = _group_id
      GROUP BY variant_id
      ORDER BY variant_id
    LOOP
      PERFORM public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, v_order.id, null, _actor);
    END LOOP;
    UPDATE public.seller_order_groups SET stock_state = 'consumed' WHERE id = _group_id;
    v_group.stock_state := 'consumed';
  END IF;

  IF _status = 'cancelled' THEN
    IF v_group.stock_state = 'reserved' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE seller_group_id = _group_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, v_order.id, null, _actor);
      END LOOP;
    ELSIF v_group.stock_state = 'consumed' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE seller_group_id = _group_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, v_order.id, null, _actor);
      END LOOP;
    END IF;
    UPDATE public.seller_order_groups SET stock_state = 'released' WHERE id = _group_id;
    v_group.stock_state := 'released';
  END IF;

  IF _status = 'returned' THEN
    PERFORM public._finalize_direct_order_return(v_order.id, _group_id, _note, _actor);
    UPDATE public.seller_order_groups SET stock_state = 'released' WHERE id = _group_id;
    v_group.stock_state := 'released';
  END IF;

  UPDATE public.seller_order_groups
  SET status = _status,
      delivered_at = CASE WHEN _status = 'delivered' THEN now() ELSE delivered_at END
  WHERE id = _group_id;

  INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
  VALUES (_group_id, v_group.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  IF _status = 'delivered' THEN
    IF v_group.seller_id IS NULL THEN
      SELECT coalesce(sum(line_total - discount_amount), 0),
             coalesce(sum(unit_cost * quantity), 0),
             coalesce(sum(discount_amount), 0)
      INTO v_rev, v_cogs, v_disc
      FROM public.order_items
      WHERE seller_group_id = _group_id;

      INSERT INTO public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
      VALUES
        ('revenue', v_rev, v_order.id, 'revenue:' || v_order.id, _actor),
        ('cogs', v_cogs, v_order.id, 'cogs:' || v_order.id, _actor),
        ('discount', v_disc, v_order.id, 'discount:' || v_order.id, _actor)
      ON CONFLICT (dedupe_key) DO NOTHING;
    ELSE
      INSERT INTO public.finance_entries (entry_type, amount, order_id, seller_id, seller_group_id, dedupe_key, created_by, note)
      VALUES (
        'commission', v_group.commission_total + v_group.commission_fixed, v_order.id, v_group.seller_id, _group_id,
        'commission:' || _group_id, _actor, 'Commission ' || v_group.commission_rate::text || '%'
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._apply_group_status(uuid, public.order_status, text, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._refresh_order_status_from_groups(_order_id uuid, _actor uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_total int;
  v_cancelled int;
  v_delivered int;
  v_returned int;
  v_min int;
  v_target public.order_status;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT count(*),
         count(*) FILTER (WHERE status = 'cancelled'),
         count(*) FILTER (WHERE status = 'delivered'),
         count(*) FILTER (WHERE status = 'returned')
  INTO v_total, v_cancelled, v_delivered, v_returned
  FROM public.seller_order_groups
  WHERE order_id = _order_id;

  IF v_total = 0 THEN RETURN; END IF;

  IF v_cancelled = v_total THEN
    v_target := 'cancelled';
  ELSIF v_returned = v_total THEN
    v_target := 'returned';
  ELSIF v_delivered + v_returned + v_cancelled = v_total AND v_delivered > 0 THEN
    v_target := 'delivered';
  ELSE
    SELECT min(public._order_status_rank(status))
    INTO v_min
    FROM public.seller_order_groups
    WHERE order_id = _order_id AND status NOT IN ('cancelled', 'returned');

    IF v_min IS NULL THEN
      v_target := CASE WHEN v_returned > 0 THEN 'returned'::public.order_status ELSE 'cancelled'::public.order_status END;
    ELSE
      v_target := public._order_status_from_rank(v_min);
    END IF;
  END IF;

  IF v_order.status = v_target THEN RETURN; END IF;

  UPDATE public.orders
  SET status = v_target,
      stock_state = CASE
        WHEN v_target IN ('cancelled', 'returned') THEN 'released'::public.stock_state
        WHEN v_target IN ('shipped', 'out_for_delivery', 'delivered') THEN 'consumed'::public.stock_state
        ELSE stock_state
      END,
      confirmed_at = CASE WHEN v_target = 'confirmed' THEN coalesce(confirmed_at, now()) ELSE confirmed_at END,
      shipped_at   = CASE WHEN v_target = 'shipped' THEN coalesce(shipped_at, now()) ELSE shipped_at END,
      delivered_at = CASE WHEN v_target = 'delivered' THEN coalesce(delivered_at, now()) ELSE delivered_at END,
      cancelled_at = CASE WHEN v_target = 'cancelled' THEN coalesce(cancelled_at, now()) ELSE cancelled_at END
  WHERE id = _order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (_order_id, v_order.status, v_target, 'Mise à jour du statut', _actor);

  IF v_target = 'delivered' THEN
    INSERT INTO public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
    VALUES ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  IF v_order.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || v_target::text, '/my-orders');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._refresh_order_status_from_groups(uuid, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._apply_order_status(
  _order_id uuid,
  _status public.order_status,
  _note text,
  _actor uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_allowed boolean;
  v_group public.seller_order_groups;
  r record;
  v_cogs numeric(12,3);
  v_has_groups boolean;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF v_order.status = _status THEN RAISE EXCEPTION 'same_status'; END IF;

  v_allowed := CASE v_order.status
    WHEN 'pending' THEN _status IN ('confirmed', 'cancelled')
    WHEN 'confirmed' THEN _status IN ('preparing', 'cancelled')
    WHEN 'preparing' THEN _status IN ('shipped', 'cancelled')
    WHEN 'shipped' THEN _status IN ('out_for_delivery', 'delivered', 'cancelled')
    WHEN 'out_for_delivery' THEN _status IN ('delivered', 'cancelled')
    WHEN 'delivered' THEN _status IN ('returned')
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'invalid_transition'; END IF;

  SELECT EXISTS (SELECT 1 FROM public.seller_order_groups WHERE order_id = _order_id) INTO v_has_groups;

  IF v_has_groups THEN
    IF _status = 'returned' THEN
      FOR v_group IN SELECT * FROM public.seller_order_groups WHERE order_id = _order_id LOOP
        IF v_group.status = 'delivered' THEN
          PERFORM public._apply_group_status(v_group.id, 'returned', _note, _actor);
        ELSIF v_group.status NOT IN ('returned', 'cancelled') THEN
          RAISE EXCEPTION 'invalid_transition';
        END IF;
      END LOOP;
    ELSIF _status = 'cancelled' THEN
      FOR v_group IN
        SELECT * FROM public.seller_order_groups
        WHERE order_id = _order_id AND status NOT IN ('cancelled', 'returned')
      LOOP
        IF v_group.status = 'delivered' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
        PERFORM public._apply_group_status(v_group.id, 'cancelled', _note, _actor);
      END LOOP;
    ELSE
      FOR v_group IN SELECT * FROM public.seller_order_groups WHERE order_id = _order_id LOOP
        IF v_group.status IN ('cancelled', 'returned') THEN CONTINUE; END IF;
        IF public._order_status_rank(v_group.status) >= public._order_status_rank(_status) THEN CONTINUE; END IF;
        PERFORM public._apply_group_status(v_group.id, _status, _note, _actor);
      END LOOP;
    END IF;

    PERFORM public._refresh_order_status_from_groups(_order_id, _actor);

    IF _status = 'returned' AND v_order.payment_status = 'paid' THEN
      UPDATE public.orders
      SET payment_status = 'refunded'
      WHERE id = _order_id AND status = 'returned' AND payment_status = 'paid';
    END IF;

    RETURN;
  END IF;

  -- Legacy / POS orders without seller_order_groups
  IF _status IN ('shipped', 'delivered') AND v_order.stock_state = 'reserved' THEN
    FOR r IN
      SELECT variant_id, sum(quantity)::int q
      FROM public.order_items
      WHERE order_id = _order_id
      GROUP BY variant_id
      ORDER BY variant_id
    LOOP
      PERFORM public._move_stock(r.variant_id, 'reserved', null, r.q, 'shipment', 'Expédition ' || v_order.reference, _order_id, null, _actor);
    END LOOP;
    UPDATE public.orders SET stock_state = 'consumed' WHERE id = _order_id;
    v_order.stock_state := 'consumed';
  END IF;

  IF _status = 'cancelled' THEN
    IF v_order.stock_state = 'reserved' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE order_id = _order_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, 'reserved', 'available', r.q, 'reservation_release', 'Annulation ' || v_order.reference, _order_id, null, _actor);
      END LOOP;
    ELSIF v_order.stock_state = 'consumed' THEN
      FOR r IN
        SELECT variant_id, sum(quantity)::int q
        FROM public.order_items
        WHERE order_id = _order_id
        GROUP BY variant_id
        ORDER BY variant_id
      LOOP
        PERFORM public._move_stock(r.variant_id, null, 'available', r.q, 'delivery_return', 'Retour livreur ' || v_order.reference, _order_id, null, _actor);
      END LOOP;
    END IF;
    UPDATE public.orders SET stock_state = 'released' WHERE id = _order_id;
  END IF;

  IF _status = 'returned' THEN
    PERFORM public._finalize_direct_order_return(_order_id, null, _note, _actor);
    UPDATE public.orders
    SET stock_state = 'released',
        payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded'::public.payment_status ELSE payment_status END
    WHERE id = _order_id;
  END IF;

  IF _status = 'delivered' THEN
    SELECT coalesce(sum(unit_cost * quantity), 0) INTO v_cogs FROM public.order_items WHERE order_id = _order_id;
    INSERT INTO public.finance_entries (entry_type, amount, order_id, dedupe_key, created_by)
    VALUES
      ('revenue', v_order.subtotal - v_order.discount_total, _order_id, 'revenue:' || _order_id, _actor),
      ('cogs', v_cogs, _order_id, 'cogs:' || _order_id, _actor),
      ('discount', v_order.discount_total, _order_id, 'discount:' || _order_id, _actor),
      ('delivery_income', v_order.delivery_fee, _order_id, 'delivery:' || _order_id, _actor)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  UPDATE public.orders
  SET status = _status,
      confirmed_at = CASE WHEN _status = 'confirmed' THEN now() ELSE confirmed_at END,
      shipped_at   = CASE WHEN _status = 'shipped' THEN now() ELSE shipped_at END,
      delivered_at = CASE WHEN _status = 'delivered' THEN now() ELSE delivered_at END,
      cancelled_at = CASE WHEN _status = 'cancelled' THEN now() ELSE cancelled_at END
  WHERE id = _order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (_order_id, v_order.status, _status, nullif(left(trim(coalesce(_note, '')), 500), ''), _actor);

  IF v_order.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_order.user_id, 'Commande ' || v_order.reference, 'Statut : ' || _status::text, '/my-orders');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._apply_order_status(uuid, public.order_status, text, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.process_return(_return_id uuid, _items jsonb, _note text default null)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ret public.returns;
  v_order public.orders;
  r record;
  v_ri public.return_items;
  v_oi public.order_items;
  v_cond public.return_condition;
  v_refund numeric(12,3) := 0;
  v_loss numeric(12,3) := 0;
  v_ordered int;
  v_returned int;
  v_line_refund numeric(12,3);
  v_comm_rev numeric(12,3);
  v_group_ids uuid[] := '{}';
  v_gid uuid;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_ret FROM public.returns WHERE id = _return_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_not_found'; END IF;
  IF v_ret.status NOT IN ('approved', 'received') THEN RAISE EXCEPTION 'return_not_ready'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = v_ret.order_id FOR UPDATE;

  FOR r IN SELECT (e->>'return_item_id')::uuid AS rid, (e->>'condition') AS cond FROM jsonb_array_elements(_items) e LOOP
    SELECT * INTO v_ri FROM public.return_items WHERE id = r.rid AND return_id = _return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_item'; END IF;
    IF v_ri.processed_at IS NOT NULL THEN RAISE EXCEPTION 'already_processed'; END IF;
    v_cond := r.cond::public.return_condition;
    SELECT * INTO v_oi FROM public.order_items WHERE id = v_ri.order_item_id;

    IF v_cond = 'resalable' THEN
      PERFORM public._move_stock(v_ri.variant_id, null, 'available', v_ri.quantity, 'return_restock', 'Retour ' || v_ret.reference, v_ret.order_id, _return_id, auth.uid());
      UPDATE public.return_items SET condition = v_cond, processed_at = now(), loss_amount = 0 WHERE id = v_ri.id;
    ELSE
      PERFORM public._move_stock(v_ri.variant_id, null, 'damaged', v_ri.quantity, 'return_damaged', 'Retour ' || v_ret.reference || ' (' || v_cond::text || ')', v_ret.order_id, _return_id, auth.uid());
      UPDATE public.return_items SET condition = v_cond, processed_at = now(), loss_amount = v_oi.unit_cost * v_ri.quantity WHERE id = v_ri.id;
      IF v_oi.seller_id IS NULL THEN
        INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
        VALUES ('return_loss', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_loss:' || v_ri.id, auth.uid())
        ON CONFLICT (dedupe_key) DO NOTHING;
        v_loss := v_loss + v_oi.unit_cost * v_ri.quantity;
      END IF;
    END IF;

    v_line_refund := round(((v_oi.line_total - v_oi.discount_amount) * v_ri.quantity / v_oi.quantity)::numeric, 3);

    IF v_oi.seller_id IS NULL THEN
      INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, variant_id, dedupe_key, created_by)
      VALUES
        ('return_revenue_reversal', v_line_refund, v_ret.order_id, _return_id, v_ri.variant_id, 'return_rev:' || v_ri.id, auth.uid()),
        ('return_cogs_reversal', v_oi.unit_cost * v_ri.quantity, v_ret.order_id, _return_id, v_ri.variant_id, 'return_cogs:' || v_ri.id, auth.uid())
      ON CONFLICT (dedupe_key) DO NOTHING;
    ELSE
      v_comm_rev := round((v_oi.commission_amount * v_ri.quantity / v_oi.quantity)::numeric, 3);
      IF v_comm_rev > 0 THEN
        INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, seller_id, seller_group_id, dedupe_key, created_by)
        VALUES ('commission_reversal', v_comm_rev, v_ret.order_id, _return_id, v_oi.seller_id, v_oi.seller_group_id, 'commission_rev:' || v_ri.id, auth.uid())
        ON CONFLICT (dedupe_key) DO NOTHING;

        UPDATE public.seller_order_groups
        SET commission_reversed = commission_reversed + v_comm_rev,
            net_amount = subtotal - discount_total - refund_total - (commission_total - (commission_reversed + v_comm_rev)) - commission_fixed
        WHERE id = v_oi.seller_group_id;
      END IF;
    END IF;

    IF v_oi.seller_group_id IS NOT NULL THEN
      UPDATE public.seller_order_groups
      SET refund_total = refund_total + v_line_refund,
          net_amount = subtotal - discount_total - (refund_total + v_line_refund)
                      - (commission_total - commission_reversed)
                      - CASE WHEN seller_id IS NULL THEN 0 ELSE commission_fixed END
      WHERE id = v_oi.seller_group_id;
      IF v_oi.seller_group_id <> ALL (v_group_ids) THEN
        v_group_ids := array_append(v_group_ids, v_oi.seller_group_id);
      END IF;
    END IF;

    v_refund := v_refund + v_line_refund;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.return_items WHERE return_id = _return_id AND processed_at IS NULL) THEN
    RAISE EXCEPTION 'all_items_required';
  END IF;

  UPDATE public.returns
  SET status = 'processed',
      refund_amount = v_refund,
      processed_at = now(),
      processed_by = auth.uid(),
      admin_note = coalesce(nullif(left(trim(coalesce(_note, '')), 2000), ''), admin_note)
  WHERE id = _return_id;

  INSERT INTO public.return_status_history (return_id, from_status, to_status, note, changed_by)
  VALUES (_return_id, v_ret.status, 'processed', nullif(left(trim(coalesce(_note, '')), 500), ''), auth.uid());

  IF v_order.payment_status = 'paid' AND v_refund > 0 THEN
    INSERT INTO public.finance_entries (entry_type, amount, order_id, return_id, dedupe_key, created_by)
    VALUES ('refund', v_refund, v_order.id, _return_id, 'refund:' || _return_id, auth.uid())
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  FOREACH v_gid IN ARRAY v_group_ids LOOP
    IF public._seller_group_fully_returned(v_gid) THEN
      IF EXISTS (SELECT 1 FROM public.seller_order_groups WHERE id = v_gid AND status = 'delivered') THEN
        PERFORM public._apply_group_status(v_gid, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
      END IF;
    END IF;
  END LOOP;

  SELECT coalesce(sum(quantity), 0) INTO v_ordered FROM public.order_items WHERE order_id = v_order.id;
  SELECT coalesce(sum(ri.quantity), 0) INTO v_returned
  FROM public.return_items ri
  JOIN public.returns rt ON rt.id = ri.return_id
  WHERE rt.order_id = v_order.id AND rt.status = 'processed';

  IF v_returned >= v_ordered AND v_order.status = 'delivered' THEN
    PERFORM public._apply_order_status(v_order.id, 'returned', 'Retour complet ' || v_ret.reference, auth.uid());
    IF v_order.payment_status = 'paid' THEN
      UPDATE public.orders SET payment_status = 'refunded' WHERE id = v_order.id;
    END IF;
  ELSE
    PERFORM public._refresh_order_status_from_groups(v_order.id, auth.uid());
  END IF;

  IF v_ret.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (v_ret.user_id, 'Retour ' || v_ret.reference, 'Votre retour a été traité', '/my-returns');
  END IF;

  RETURN jsonb_build_object('refund', v_refund, 'loss', v_loss);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_return(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.process_return(uuid, jsonb, text) TO authenticated;

-- Idempotent backfill for existing returned orders whose stock remained consumed (e.g., WS2611-001022)
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT id FROM public.orders
    WHERE status = 'returned' AND stock_state = 'consumed'
  LOOP
    PERFORM public._finalize_direct_order_return(r.id, null, 'Régularisation retour historique', null);
    UPDATE public.seller_order_groups
    SET stock_state = 'released'
    WHERE order_id = r.id AND status = 'returned' AND stock_state = 'consumed';
    UPDATE public.orders
    SET stock_state = 'released'
    WHERE id = r.id;
  END LOOP;
END $$;

-- ============================================================================
-- D) Item #3: Loyalty Collision-Free Referral Codes & Delivery Accrual Trigger
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_loyalty_tx_order_earn
  ON public.loyalty_transactions (order_id)
  WHERE order_id IS NOT NULL AND points_delta > 0;

CREATE UNIQUE INDEX IF NOT EXISTS uq_loyalty_tx_order_rev
  ON public.loyalty_transactions (order_id)
  WHERE order_id IS NOT NULL AND points_delta < 0;

CREATE OR REPLACE FUNCTION public._ensure_loyalty_account(_user_id uuid)
RETURNS public.loyalty_accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acc public.loyalty_accounts%rowtype;
  v_ref text;
  v_try int := 0;
BEGIN
  SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = _user_id;
  IF FOUND THEN
    RETURN v_acc;
  END IF;

  v_ref := 'NOURA-' || upper(substr(md5(_user_id::text), 1, 6));
  WHILE EXISTS (SELECT 1 FROM public.loyalty_accounts WHERE referral_code = v_ref) AND v_try < 20 LOOP
    v_try := v_try + 1;
    v_ref := 'NOURA-' || upper(substr(md5(_user_id::text || ':' || clock_timestamp()::text || ':' || v_try::text), 1, 6));
  END LOOP;

  INSERT INTO public.loyalty_accounts (user_id, points_balance, lifetime_points, referral_code)
  VALUES (_user_id, 50, 50, v_ref)
  ON CONFLICT (user_id) DO NOTHING;

  IF FOUND THEN
    INSERT INTO public.loyalty_transactions (user_id, points_delta, reason)
    VALUES (_user_id, 50, 'Bonus de bienvenue fidélité Maison Noura');
  END IF;

  SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = _user_id;
  RETURN v_acc;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._ensure_loyalty_account(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._sync_loyalty_for_order(_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_acc public.loyalty_accounts%rowtype;
  v_pts int;
  v_earned int;
  v_rev_pts int;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND OR v_order.user_id IS NULL THEN
    RETURN;
  END IF;

  v_acc := public._ensure_loyalty_account(v_order.user_id);

  IF v_order.status = 'delivered' THEN
    v_pts := greatest(0, floor(v_order.total)::int);
    IF v_pts > 0 THEN
      INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
      VALUES (v_order.user_id, v_pts, 'Points acquis — commande ' || v_order.reference, v_order.id)
      ON CONFLICT (order_id) WHERE (order_id IS NOT NULL AND points_delta > 0) DO NOTHING;

      IF FOUND THEN
        UPDATE public.loyalty_accounts
        SET points_balance = points_balance + v_pts,
            lifetime_points = lifetime_points + v_pts,
            updated_at = now()
        WHERE user_id = v_order.user_id;
      END IF;
    END IF;
  ELSIF v_order.status = 'returned' THEN
    SELECT points_delta INTO v_earned
    FROM public.loyalty_transactions
    WHERE order_id = v_order.id AND points_delta > 0
    LIMIT 1;

    IF FOUND AND v_earned > 0 THEN
      SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_order.user_id FOR UPDATE;
      v_rev_pts := least(v_acc.points_balance, v_earned);
      IF v_rev_pts > 0 THEN
        INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
        VALUES (v_order.user_id, -v_rev_pts, 'Annulation points — retour ' || v_order.reference, v_order.id)
        ON CONFLICT (order_id) WHERE (order_id IS NOT NULL AND points_delta < 0) DO NOTHING;

        IF FOUND THEN
          UPDATE public.loyalty_accounts
          SET points_balance = points_balance - v_rev_pts,
              updated_at = now()
          WHERE user_id = v_order.user_id;
        END IF;
      END IF;
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._sync_loyalty_for_order(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_orders_sync_loyalty()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.status IN ('delivered', 'returned') THEN
    PERFORM public._sync_loyalty_for_order(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.trg_orders_sync_loyalty() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_loyalty ON public.orders;
CREATE TRIGGER trg_orders_loyalty
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  WHEN (NEW.user_id IS NOT NULL AND NEW.status IN ('delivered', 'returned'))
  EXECUTE FUNCTION public.trg_orders_sync_loyalty();

CREATE OR REPLACE FUNCTION public.get_my_loyalty_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_oid uuid;
  v_tx jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  v_acc := public._ensure_loyalty_account(v_uid);

  FOR v_oid IN
    SELECT o.id
    FROM public.orders o
    WHERE o.user_id = v_uid
      AND o.status = 'delivered'
      AND NOT EXISTS (
        SELECT 1 FROM public.loyalty_transactions lt
        WHERE lt.order_id = o.id AND lt.points_delta > 0
      )
  LOOP
    PERFORM public._sync_loyalty_for_order(v_oid);
  END LOOP;

  SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_uid;

  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_tx
  FROM (
    SELECT id, points_delta, reason, created_at
    FROM public.loyalty_transactions
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 20
  ) t;

  RETURN jsonb_build_object(
    'points_balance', v_acc.points_balance,
    'lifetime_points', v_acc.lifetime_points,
    'referral_code', v_acc.referral_code,
    'transactions', v_tx
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_loyalty_summary() FROM public;
GRANT EXECUTE ON FUNCTION public.get_my_loyalty_summary() TO authenticated;

-- Idempotent backfill of loyalty points for existing delivered orders
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT o.id
    FROM public.orders o
    WHERE o.user_id IS NOT NULL
      AND o.status = 'delivered'
      AND NOT EXISTS (
        SELECT 1 FROM public.loyalty_transactions lt
        WHERE lt.order_id = o.id AND lt.points_delta > 0
      )
  LOOP
    PERFORM public._sync_loyalty_for_order(r.id);
  END LOOP;
END $$;

-- ============================================================================
-- E) Item #5: Contact Inquiry SECURITY DEFINER RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.submit_contact_inquiry(
  _full_name text,
  _phone text,
  _email text default null,
  _subject text default 'Demande client',
  _order_ref text default null,
  _message text default ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := nullif(btrim(coalesce(_full_name, '')), '');
  v_phone text := nullif(btrim(coalesce(_phone, '')), '');
  v_email text := nullif(btrim(coalesce(_email, '')), '');
  v_subject text := coalesce(nullif(btrim(coalesce(_subject, '')), ''), 'Demande client');
  v_order_ref text := nullif(btrim(coalesce(_order_ref, '')), '');
  v_message text := btrim(coalesce(_message, ''));
  v_ref text;
  v_note text;
BEGIN
  IF v_name IS NULL OR length(v_name) < 2 OR length(v_name) > 120 THEN
    RAISE EXCEPTION 'invalid_name';
  END IF;
  IF v_phone IS NULL OR length(v_phone) < 8 OR length(v_phone) > 30 THEN
    RAISE EXCEPTION 'invalid_phone';
  END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'invalid_email';
  END IF;
  IF length(v_message) < 5 OR length(v_message) > 2000 THEN
    RAISE EXCEPTION 'invalid_message';
  END IF;

  v_ref := 'MSG-' || upper(substr(md5(clock_timestamp()::text || random()::text || v_phone), 1, 6));
  v_note := '[' || v_ref || '] ' || v_subject
    || CASE WHEN v_order_ref IS NOT NULL THEN ' (Cmd: ' || v_order_ref || ')' ELSE '' END
    || ' — ' || v_message;

  INSERT INTO public.crm_contacts (customer_key, full_name, phone, email, notes, is_archived)
  VALUES ('contact:' || v_ref, v_name, v_phone, v_email, v_note, false);

  RETURN jsonb_build_object('ok', true, 'reference', v_ref, 'persisted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_contact_inquiry(text, text, text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.submit_contact_inquiry(text, text, text, text, text, text) TO anon, authenticated;

-- ============================================================================
-- F) Item #6 & #12: create_order Extension (Click & Collect + Payment + Items)
-- ============================================================================
DROP FUNCTION IF EXISTS public.create_order(text, text, text, text, text, text, jsonb, text, boolean);

CREATE OR REPLACE FUNCTION public.create_order(
  _customer_name text,
  _phone text,
  _city text,
  _address text,
  _instructions text,
  _email text,
  _items jsonb,
  _promo_code text default null,
  _save_address boolean default false,
  _pickup_warehouse_id uuid default null,
  _payment_method text default 'cod'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_pay_method text := coalesce(nullif(lower(btrim(_payment_method)), ''), 'cod');
  v_wh public.warehouses;
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
  v_settings public.store_settings;
  v_promo public.promotions;
  v_lines int := 0;
  v_group_id uuid;
  v_rate numeric(5,2);
  v_fixed numeric(12,3);
  v_group_commission numeric(12,3);
  v_group_subtotal numeric(12,3);
  v_group_discount numeric(12,3);
  v_has_seller boolean := false;
BEGIN
  IF coalesce(length(trim(_customer_name)), 0) < 2 OR length(_customer_name) > 120 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF v_phone IS NULL THEN RAISE EXCEPTION 'invalid_phone'; END IF;
  IF coalesce(length(trim(_city)), 0) < 2 OR length(_city) > 80 THEN RAISE EXCEPTION 'invalid_city'; END IF;
  IF coalesce(length(trim(_address)), 0) < 5 OR length(_address) > 500 THEN RAISE EXCEPTION 'invalid_address'; END IF;
  IF length(coalesce(_instructions, '')) > 500 THEN RAISE EXCEPTION 'invalid_instructions'; END IF;
  IF _email IS NOT NULL AND length(trim(_email)) > 0 AND _email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  IF v_pay_method NOT IN ('cod', 'konnect', 'flouci', 'paymee', 'clictopay') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;
  IF v_pay_method <> 'cod' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.payment_gateway_settings
      WHERE provider_code = v_pay_method AND is_enabled = true
    ) THEN
      RAISE EXCEPTION 'payment_method_disabled';
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    SELECT * INTO v_wh
    FROM public.warehouses
    WHERE id = _pickup_warehouse_id AND is_active = true AND allow_click_collect = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_pickup_warehouse';
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.store_settings WHERE id;

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  INSERT INTO public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, pickup_warehouse_id, stock_state
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, 'reserved'
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1 ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty < 1 OR r.qty > 100 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

    SELECT v.id, v.sku, v.price, v.promo_price, v.is_active, p.id AS product_id, p.name_fr, p.status,
           p.seller_id,
           coalesce(c.cost, 0) AS cost,
           (SELECT string_agg(coalesce(o.label_fr, o.value), ' / ' ORDER BY a.display_order, a.name_fr)
              FROM public.variant_attribute_values vav
              JOIN public.category_attribute_options o ON o.id = vav.option_id
              JOIN public.category_attributes a ON a.id = vav.attribute_id
             WHERE vav.variant_id = v.id) AS label,
           (SELECT pi.url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image
      INTO v_var
      FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id
      LEFT JOIN public.variant_costs c ON c.variant_id = v.id
     WHERE v.id = r.variant_id;

    IF NOT FOUND OR NOT v_var.is_active OR v_var.status <> 'published' THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    IF v_var.seller_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.seller_profiles sp WHERE sp.id = v_var.seller_id AND sp.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id AND available >= r.qty FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'insufficient_stock:%', v_var.sku; END IF;

    PERFORM public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);
    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, variant_label, sku, image_url,
      unit_price, unit_cost, quantity, line_total, seller_id
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image,
      v_unit, v_var.cost, r.qty, v_unit * r.qty, v_var.seller_id
    );

    IF v_var.seller_id IS NOT NULL THEN v_has_seller := true; END IF;
    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN RAISE EXCEPTION 'invalid_items'; END IF;

  IF _promo_code IS NOT NULL AND length(trim(_promo_code)) > 0 THEN
    SELECT * INTO v_promo FROM public.promotions
     WHERE code = upper(trim(_promo_code)) AND is_active
       AND (starts_at IS NULL OR starts_at <= now())
       AND (ends_at IS NULL OR ends_at >= now())
       AND (max_uses IS NULL OR used_count < max_uses)
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_promo'; END IF;
    IF v_subtotal < v_promo.min_order_amount THEN RAISE EXCEPTION 'promo_min_not_met'; END IF;
    v_discount := CASE WHEN v_promo.type = 'percent' THEN round(v_subtotal * v_promo.value / 100, 3)
                       ELSE least(v_promo.value, v_subtotal) END;
    UPDATE public.promotions SET used_count = used_count + 1 WHERE id = v_promo.id;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    v_fee := 0;
  ELSE
    v_fee := CASE WHEN v_settings.free_delivery_threshold IS NOT NULL AND (v_subtotal - v_discount) >= v_settings.free_delivery_threshold
                  THEN 0 ELSE coalesce(v_settings.delivery_fee, 0) END;
  END IF;

  IF v_discount > 0 THEN
    WITH base AS (
      SELECT oi.id,
             round(v_discount * oi.line_total / nullif(v_subtotal, 0), 3) AS d,
             row_number() OVER (ORDER BY oi.id) AS rn,
             count(*) OVER () AS cnt
      FROM public.order_items oi
      WHERE oi.order_id = v_order_id
    ), calc AS (
      SELECT b.id,
             CASE WHEN b.rn = b.cnt
                  THEN v_discount - coalesce(sum(b.d) OVER (ORDER BY b.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)
                  ELSE b.d END AS d
      FROM base b
    )
    UPDATE public.order_items oi
    SET discount_amount = greatest(calc.d, 0)
    FROM calc
    WHERE oi.id = calc.id;
  END IF;

  FOR r IN
    SELECT oi.seller_id,
           sum(oi.line_total) AS subtotal,
           sum(oi.discount_amount) AS discount
    FROM public.order_items oi
    WHERE oi.order_id = v_order_id AND oi.seller_id IS NOT NULL
    GROUP BY oi.seller_id
    ORDER BY oi.seller_id
  LOOP
    SELECT coalesce((SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.default_commission_pct, 0)
      INTO v_rate;
    SELECT coalesce((SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.commission_fixed_fee, 0)
      INTO v_fixed;

    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, r.seller_id, 'pending', r.subtotal, r.discount,
      v_rate, v_fixed, 0, 0, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET
      seller_group_id = v_group_id,
      commission_rate = v_rate,
      commission_amount = round((line_total - discount_amount) * v_rate / 100, 3)
    WHERE order_id = v_order_id AND seller_id = r.seller_id;

    SELECT coalesce(sum(commission_amount), 0) INTO v_group_commission
    FROM public.order_items WHERE seller_group_id = v_group_id;

    UPDATE public.seller_order_groups SET
      commission_total = v_group_commission,
      net_amount = r.subtotal - r.discount - v_group_commission - v_fixed
    WHERE id = v_group_id;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END LOOP;

  SELECT sum(oi.line_total), sum(oi.discount_amount)
    INTO v_group_subtotal, v_group_discount
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id AND oi.seller_id IS NULL;

  IF v_group_subtotal IS NOT NULL THEN
    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, null, 'pending', v_group_subtotal, v_group_discount,
      0, 0, 0, v_group_subtotal - v_group_discount, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET seller_group_id = v_group_id
    WHERE order_id = v_order_id AND seller_id IS NULL;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END IF;

  UPDATE public.orders SET
    subtotal = v_subtotal, discount_total = v_discount, delivery_fee = v_fee,
    total = v_subtotal - v_discount + v_fee,
    promotion_id = v_promo.id, promo_code = v_promo.code,
    has_seller_items = v_has_seller
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (v_order_id, null, 'pending', 'Commande passée', v_uid);

  IF v_uid IS NOT NULL AND _save_address THEN
    IF NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid AND address_line = trim(_address) AND city = trim(_city)) THEN
      INSERT INTO public.addresses (user_id, full_name, phone, city, address_line, instructions, is_default)
      VALUES (
        v_uid, trim(_customer_name), v_phone, trim(_city), trim(_address),
        nullif(trim(coalesce(_instructions, '')), ''),
        NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid)
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'reference', v_ref,
    'subtotal', v_subtotal,
    'discount_total', v_discount,
    'delivery_fee', v_fee,
    'total', v_subtotal - v_discount + v_fee,
    'has_seller_items', v_has_seller,
    'pickup_warehouse_id', _pickup_warehouse_id,
    'payment_method', v_pay_method,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', oi.product_name,
        'variant_label', oi.variant_label,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'line_total', oi.line_total
      ))
      FROM public.order_items oi
      WHERE oi.order_id = v_order_id
    ), '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text) TO anon, authenticated;

-- ===== 0040_rate_limits.sql =====
-- Fixed-window rate limiter for public endpoints (AI assistant, visual search, newsletter, contact).
-- Callers pass a key such as 'ai:<ip>'; the function returns false once the window quota is spent.

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);

alter table public.rate_limits enable row level security;
-- No policies and no grants: only the SECURITY DEFINER function below touches the table.
revoke all on table public.rate_limits from anon, authenticated;

create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|form):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

  -- Opportunistic cleanup of stale windows.
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limits as r (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update
    set hits = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then 1
          else r.hits + 1
        end,
        window_start = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then now()
          else r.window_start
        end
  returning hits into v_hits;

  return v_hits <= _max;
end;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated;

-- ===== 0041_carrier_order_status_rpc.sql =====
-- Carrier webhooks must move orders through the same state machine as staff
-- (stock consumption, revenue booking, history) instead of updating orders.status directly.
-- service_role only: the webhook authenticates the carrier, then calls this.

create or replace function public.carrier_apply_order_status(_order_id uuid, _status public.order_status)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.order_status;
begin
  if _status not in ('shipped', 'out_for_delivery', 'delivered') then
    return false;
  end if;

  select status into v_status from public.orders where id = _order_id;
  if not found then
    return false;
  end if;

  -- A carrier cannot pick up an order the shop has not prepared yet.
  if v_status not in ('preparing', 'shipped', 'out_for_delivery') then
    return false;
  end if;

  -- Walk forward one valid step at a time (preparing -> shipped -> out_for_delivery -> delivered).
  if v_status = 'preparing' then
    perform public._apply_order_status(_order_id, 'shipped', 'Prise en charge transporteur', null);
    v_status := 'shipped';
  end if;
  if v_status = _status then
    return true;
  end if;
  if _status = 'out_for_delivery' and v_status = 'shipped' then
    perform public._apply_order_status(_order_id, 'out_for_delivery', 'Transporteur : en livraison', null);
    return true;
  end if;
  if _status = 'delivered' then
    perform public._apply_order_status(_order_id, 'delivered', 'Transporteur : livré', null);
    return true;
  end if;
  return false;
end;
$$;

revoke all on function public.carrier_apply_order_status(uuid, public.order_status) from public, anon, authenticated;
grant execute on function public.carrier_apply_order_status(uuid, public.order_status) to service_role;

-- ===== 0042_track_order_carrier_shipment.sql =====
-- Include latest Tunisian carrier shipment tracking details in public.track_order
-- so /track-order displays live carrier status and barcode for anonymous shoppers
-- in a single round-trip without requiring SUPABASE_SERVICE_ROLE_KEY.

create index if not exists idx_delivery_shipments_order_created
  on public.delivery_shipments (order_id, created_at desc);

create or replace function public.track_order(_reference text, _phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.orders;
  v_phone text := public.normalize_phone(_phone);
  v_shipment jsonb;
begin
  if v_phone is null or coalesce(length(trim(_reference)), 0) < 4 then
    return null;
  end if;

  select * into v
  from public.orders
  where reference = upper(trim(_reference))
    and phone = v_phone;

  if not found then
    return null;
  end if;

  select jsonb_build_object(
    'carrier_name', coalesce(dp.name, 'Transporteur Tunisie'),
    'carrier_code', coalesce(dp.code, ''),
    'tracking_number', ds.tracking_number,
    'status', coalesce(ds.status, 'created'),
    'notes', ds.notes,
    'updated_at', coalesce(ds.updated_at, ds.created_at),
    'tracking_url_template', dp.config ->> 'tracking_url_template'
  )
  into v_shipment
  from public.delivery_shipments ds
  left join public.delivery_providers dp on dp.id = ds.provider_id
  where ds.order_id = v.id
     or (ds.order_id is null and upper(trim(coalesce(ds.order_reference, ''))) = v.reference)
  order by ds.created_at desc
  limit 1;

  return jsonb_build_object(
    'id', v.id,
    'reference', v.reference,
    'status', v.status,
    'payment_status', v.payment_status,
    'created_at', v.created_at,
    'customer_name', v.customer_name,
    'city', v.city,
    'address', v.address,
    'subtotal', v.subtotal,
    'discount_total', v.discount_total,
    'delivery_fee', v.delivery_fee,
    'total', v.total,
    'items', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'product_name', product_name,
        'variant_label', variant_label,
        'quantity', quantity,
        'unit_price', unit_price,
        'line_total', line_total,
        'image_url', image_url
      )) from public.order_items where order_id = v.id),
      '[]'::jsonb
    ),
    'history', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'to_status', to_status,
        'created_at', created_at
      ) order by created_at)
       from public.order_status_history
       where order_id = v.id and from_status is distinct from to_status),
      '[]'::jsonb
    ),
    'shipment', v_shipment
  );
end;
$$;

grant execute on function public.track_order(text, text) to anon, authenticated;

-- ===== 0043_tighten_staff_rls_permissions.sql =====
-- Tighten staff RLS policies in-place so operational staff (e.g. order_manager / warehouse_manager)
-- cannot read or mutate marketing, ERP purchasing, automation, AI, or email provider secrets
-- directly via PostgREST without the matching RBAC permission.

alter policy email_provider_settings_staff_all on public.email_provider_settings
  using (public.is_admin() or public.has_permission('settings.manage'))
  with check (public.is_admin() or public.has_permission('settings.manage'));

alter policy blog_posts_public_read on public.blog_posts
  using (
    is_published = true
    or public.is_admin()
    or public.has_permission('marketing.manage')
    or public.has_permission('settings.manage')
  );

alter policy blog_posts_staff_all on public.blog_posts
  using (
    public.is_admin()
    or public.has_permission('marketing.manage')
    or public.has_permission('settings.manage')
  )
  with check (
    public.is_admin()
    or public.has_permission('marketing.manage')
    or public.has_permission('settings.manage')
  );

alter policy cms_pages_public_read on public.cms_pages
  using (
    is_published = true
    or public.is_admin()
    or public.has_permission('marketing.manage')
    or public.has_permission('settings.manage')
  );

alter policy cms_pages_staff_all on public.cms_pages
  using (
    public.is_admin()
    or public.has_permission('marketing.manage')
    or public.has_permission('settings.manage')
  )
  with check (
    public.is_admin()
    or public.has_permission('marketing.manage')
    or public.has_permission('settings.manage')
  );

alter policy promotions_staff_all on public.promotions
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

alter policy flash_sales_staff_all on public.flash_sales
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

alter policy influencer_partners_staff_all on public.influencer_partners
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

alter policy marketing_campaigns_staff_all on public.marketing_campaigns
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

alter policy automation_workflows_staff_all on public.automation_workflows
  using (public.is_admin() or public.has_permission('automations.manage'))
  with check (public.is_admin() or public.has_permission('automations.manage'));

alter policy ai_approvals_staff_all on public.ai_approvals
  using (public.is_admin() or public.has_permission('ai.use') or public.has_permission('ai.approve'))
  with check (public.is_admin() or public.has_permission('ai.approve'));

alter policy ai_usage_logs_staff_all on public.ai_usage_logs
  using (public.is_admin() or public.has_permission('ai.use') or public.has_permission('ai.approve'))
  with check (public.is_admin() or public.has_permission('ai.use') or public.has_permission('ai.approve'));

alter policy suppliers_staff_all on public.suppliers
  using (public.is_admin() or public.has_permission('suppliers.manage'))
  with check (public.is_admin() or public.has_permission('suppliers.manage'));

alter policy purchase_orders_staff_all on public.purchase_orders
  using (public.is_admin() or public.has_permission('purchases.manage'))
  with check (public.is_admin() or public.has_permission('purchases.manage'));

alter policy import_shipments_staff_all on public.import_shipments
  using (public.is_admin() or public.has_permission('imports.manage'))
  with check (public.is_admin() or public.has_permission('imports.manage'));

-- ===== 0044_archive_test_orders.sql =====
-- Accounting-safe archival of test orders and linked financial ledger entries.
-- Excludes archived test orders from P&L, BI analytics, and dashboard KPIs while
-- preserving the full audit trail and restoring any net stock deducted by test orders.

alter table public.orders
  add column if not exists archived_at timestamptz;

alter table public.finance_entries
  add column if not exists archived_at timestamptz;

create index if not exists idx_orders_active_created
  on public.orders (created_at desc)
  where archived_at is null;

create index if not exists idx_finance_entries_active_created
  on public.finance_entries (created_at desc)
  where archived_at is null;

-- Ensure default Tunisian fiscal settings row exists so single-row lookups never 406
insert into public.tax_settings (id, vat_rate_pct, stamp_duty_tnd, fiscal_id, vat_included_in_prices)
values (1, 19.00, 1.000, '', true)
on conflict (id) do nothing;

create or replace function public.admin_archive_test_order(
  _reference text,
  _reason text default 'Commande de test archivée'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_now timestamptz := now();
  v_archived_entries integer := 0;
  v_restored_total integer := 0;
  v_rec record;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_order
  from public.orders
  where reference = upper(trim(_reference))
    and archived_at is null
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'not_found_or_already_archived',
      'reference', upper(trim(_reference))
    );
  end if;

  -- Restore any net available stock deducted by this test order
  for v_rec in
    select
      im.variant_id,
      max(im.sku) as sku,
      (
        sum(case when im.from_bucket = 'available' then im.quantity else 0 end)
        - sum(case when im.to_bucket = 'available' then im.quantity else 0 end)
      )::integer as restore_qty
    from public.inventory_movements im
    where im.order_id = v_order.id
    group by im.variant_id
    having (
      sum(case when im.from_bucket = 'available' then im.quantity else 0 end)
      - sum(case when im.to_bucket = 'available' then im.quantity else 0 end)
    ) > 0
  loop
    update public.inventory
    set available = available + v_rec.restore_qty,
        updated_at = v_now
    where variant_id = v_rec.variant_id;

    insert into public.inventory_movements (
      variant_id, sku, movement_type, quantity, from_bucket, to_bucket,
      order_id, reason, created_by
    ) values (
      v_rec.variant_id,
      coalesce(v_rec.sku, ''),
      'restock',
      v_rec.restore_qty,
      null,
      'available',
      v_order.id,
      left(coalesce(nullif(trim(_reason), ''), 'Archivage test') || ' (' || v_order.reference || ')', 200),
      auth.uid()
    );

    v_restored_total := v_restored_total + v_rec.restore_qty;
  end loop;

  -- Archive linked financial ledger entries (both order-level and return-level)
  update public.finance_entries
  set archived_at = v_now
  where archived_at is null
    and (
      order_id = v_order.id
      or return_id in (select id from public.returns where order_id = v_order.id)
    );
  get diagnostics v_archived_entries = row_count;

  -- Archive the order itself
  update public.orders
  set archived_at = v_now,
      updated_at = v_now
  where id = v_order.id;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'reference', v_order.reference,
    'archived_finance_entries', v_archived_entries,
    'restored_units', v_restored_total
  );
end;
$$;

revoke all on function public.admin_archive_test_order(text, text) from public, anon;
grant execute on function public.admin_archive_test_order(text, text) to authenticated;

-- ===== 0045_google_tracking_and_exchanges.sql =====
-- Google Analytics 4 (GA4), Google Tag Manager (GTM), Google Search Console settings
-- + First-class Exchange support on returns (resolution_type, exchange_note, exchange_order_id)
-- and SECURITY DEFINER RPCs for client exchange requests and 1-click admin exchange orders.

create table if not exists public.google_integration_settings (
  id boolean primary key default true check (id),
  ga4_measurement_id text,
  gtm_container_id text,
  google_site_verification text,
  google_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.google_integration_settings enable row level security;

insert into public.google_integration_settings (id)
values (true)
on conflict (id) do nothing;

create policy google_integration_settings_manage_all on public.google_integration_settings
  for all to authenticated
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

create or replace function public.get_google_tracking_public_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'ga4_measurement_id', case when google_enabled then nullif(btrim(coalesce(ga4_measurement_id, '')), '') else null end,
        'gtm_container_id', case when google_enabled then nullif(btrim(coalesce(gtm_container_id, '')), '') else null end,
        'google_site_verification', nullif(btrim(coalesce(google_site_verification, '')), ''),
        'google_enabled', google_enabled
      )
      from public.google_integration_settings
      where id = true
    ),
    jsonb_build_object(
      'ga4_measurement_id', null,
      'gtm_container_id', null,
      'google_site_verification', null,
      'google_enabled', false
    )
  );
$$;

grant execute on function public.get_google_tracking_public_config() to anon, authenticated;

create or replace function public.admin_get_google_settings()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  insert into public.google_integration_settings (id) values (true) on conflict (id) do nothing;

  return (
    select jsonb_build_object(
      'ga4_measurement_id', coalesce(ga4_measurement_id, ''),
      'gtm_container_id', coalesce(gtm_container_id, ''),
      'google_site_verification', coalesce(google_site_verification, ''),
      'google_enabled', google_enabled,
      'updated_at', updated_at
    )
    from public.google_integration_settings
    where id = true
  );
end;
$$;

revoke all on function public.admin_get_google_settings() from public, anon;
grant execute on function public.admin_get_google_settings() to authenticated;

create or replace function public.admin_save_google_settings(
  _ga4_measurement_id text default null,
  _gtm_container_id text default null,
  _google_site_verification text default null,
  _google_enabled boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ga4 text := nullif(btrim(coalesce(_ga4_measurement_id, '')), '');
  v_gtm text := nullif(btrim(coalesce(_gtm_container_id, '')), '');
  v_gsc text := nullif(btrim(coalesce(_google_site_verification, '')), '');
begin
  if not (public.has_permission('marketing.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if v_ga4 is not null and v_ga4 !~ '^G-[A-Za-z0-9]{4,20}$' then
    raise exception 'invalid_ga4_measurement_id';
  end if;
  if v_gtm is not null and v_gtm !~ '^GTM-[A-Za-z0-9]{4,20}$' then
    raise exception 'invalid_gtm_container_id';
  end if;
  if v_gsc is not null and (length(v_gsc) > 128 or v_gsc !~ '^[A-Za-z0-9_.-]+$') then
    raise exception 'invalid_google_site_verification';
  end if;

  insert into public.google_integration_settings (id) values (true) on conflict (id) do nothing;

  update public.google_integration_settings
  set
    ga4_measurement_id = case when _ga4_measurement_id is not null then upper(v_ga4) else ga4_measurement_id end,
    gtm_container_id = case when _gtm_container_id is not null then upper(v_gtm) else gtm_container_id end,
    google_site_verification = case when _google_site_verification is not null then v_gsc else google_site_verification end,
    google_enabled = coalesce(_google_enabled, google_enabled),
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;
end;
$$;

revoke all on function public.admin_save_google_settings(text, text, text, boolean) from public, anon;
grant execute on function public.admin_save_google_settings(text, text, text, boolean) to authenticated;

-- 2. First-class Exchange support on returns
alter table public.returns
  add column if not exists resolution_type text not null default 'refund'
    check (resolution_type in ('refund', 'exchange'));

alter table public.returns
  add column if not exists exchange_note text;

alter table public.returns
  add column if not exists exchange_order_id uuid references public.orders(id) on delete set null;

create index if not exists idx_returns_exchange_order
  on public.returns (exchange_order_id)
  where exchange_order_id is not null;

-- Client/Staff return or exchange request RPC (preserves backward compatibility of request_return)
create or replace function public.request_return_with_resolution(
  _order_id uuid,
  _items jsonb,
  _reason text,
  _description text default null,
  _resolution_type text default 'refund',
  _exchange_note text default null,
  _photos text[] default array[]::text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
  v_return_id uuid;
  v_type text := case when lower(btrim(coalesce(_resolution_type, 'refund'))) = 'exchange' then 'exchange' else 'refund' end;
  v_note text := nullif(btrim(coalesce(_exchange_note, '')), '');
begin
  if length(coalesce(v_note, '')) > 500 then
    raise exception 'invalid_exchange_note';
  end if;

  v_res := public.request_return(_order_id, _items, _reason, _description, _photos);
  v_return_id := (v_res ->> 'return_id')::uuid;

  update public.returns
  set
    resolution_type = v_type,
    exchange_note = v_note,
    updated_at = now()
  where id = v_return_id;

  return v_res || jsonb_build_object('resolution_type', v_type);
end;
$$;

revoke all on function public.request_return_with_resolution(uuid, jsonb, text, text, text, text, text[]) from public, anon;
grant execute on function public.request_return_with_resolution(uuid, jsonb, text, text, text, text, text[]) to authenticated;

-- Staff/Admin 1-click exchange replacement order creation (reserves replacement stock atomically)
create or replace function public.admin_create_exchange_order(
  _return_id uuid,
  _replacement_variant_id uuid,
  _quantity integer default 1,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ret public.returns;
  v_orig public.orders;
  v_var record;
  v_inv public.inventory;
  v_qty integer := coalesce(_quantity, 1);
  v_new_order_id uuid;
  v_new_ref text;
  v_note text;
  v_img text;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if v_qty <= 0 or v_qty > 20 then
    raise exception 'invalid_quantity';
  end if;

  select * into v_ret from public.returns where id = _return_id for update;
  if not found then
    raise exception 'return_not_found';
  end if;
  if v_ret.status = 'rejected' then
    raise exception 'return_rejected';
  end if;
  if v_ret.exchange_order_id is not null then
    raise exception 'exchange_order_already_exists';
  end if;

  select * into v_orig from public.orders where id = v_ret.order_id;
  if not found then
    raise exception 'order_not_found';
  end if;

  select
    pv.id as variant_id,
    pv.product_id,
    pv.sku,
    coalesce(pv.price, p.price) as unit_price,
    p.name_fr as product_name,
    coalesce(
      (select string_agg(av.value_fr, ' / ' order by a.display_order)
       from public.variant_attribute_values vav
       join public.attribute_values av on av.id = vav.attribute_value_id
       join public.attributes a on a.id = av.attribute_id
       where vav.variant_id = pv.id),
      null
    ) as variant_label
  into v_var
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  where pv.id = _replacement_variant_id
    and pv.is_active = true;

  if not found then
    raise exception 'variant_not_found';
  end if;

  select * into v_inv
  from public.inventory
  where variant_id = _replacement_variant_id
  for update;

  if not found or v_inv.available < v_qty then
    raise exception 'insufficient_stock';
  end if;

  select url into v_img
  from public.product_images
  where product_id = v_var.product_id
  order by position asc
  limit 1;

  v_new_ref := 'EX' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');
  v_note := left(
    'Échange ' || v_ret.reference || ' (cmd ' || v_orig.reference || ')' ||
    case when nullif(btrim(coalesce(_note, '')), '') is not null then ' — ' || btrim(_note) else '' end,
    500
  );

  insert into public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, payment_status, subtotal, discount_total, delivery_fee, total,
    stock_state
  ) values (
    v_new_ref,
    v_orig.user_id,
    v_orig.customer_name,
    v_orig.phone,
    v_orig.email,
    v_orig.city,
    v_orig.address,
    v_note,
    'confirmed',
    'cod',
    'paid',
    0,
    0,
    0,
    0,
    'reserved'
  ) returning id into v_new_order_id;

  insert into public.order_items (
    order_id, product_id, variant_id, sku, product_name, variant_label,
    quantity, unit_price, unit_cost, line_total, image_url
  ) values (
    v_new_order_id,
    v_var.product_id,
    v_var.variant_id,
    v_var.sku,
    v_var.product_name,
    v_var.variant_label,
    v_qty,
    0,
    coalesce((select cost from public.variant_costs where variant_id = v_var.variant_id), 0),
    0,
    v_img
  );

  update public.inventory
  set available = available - v_qty,
      reserved = reserved + v_qty,
      updated_at = now()
  where variant_id = v_var.variant_id;

  insert into public.inventory_movements (
    variant_id, sku, movement_type, quantity, from_bucket, to_bucket,
    order_id, return_id, reason, created_by
  ) values (
    v_var.variant_id,
    v_var.sku,
    'reservation',
    v_qty,
    'available',
    'reserved',
    v_new_order_id,
    v_ret.id,
    'Échange ' || v_ret.reference || ' → ' || v_new_ref,
    auth.uid()
  );

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (v_new_order_id, null, 'confirmed', v_note, auth.uid());

  update public.returns
  set
    resolution_type = 'exchange',
    exchange_order_id = v_new_order_id,
    updated_at = now()
  where id = v_ret.id;

  insert into public.return_status_history (return_id, from_status, to_status, note, changed_by)
  values (v_ret.id, v_ret.status, v_ret.status, 'Commande d''échange créée : ' || v_new_ref, auth.uid());

  if v_orig.user_id is not null then
    insert into public.notifications (user_id, title, body, link)
    values (
      v_orig.user_id,
      'Échange confirmé · ' || v_new_ref,
      'Votre commande d''échange ' || v_new_ref || ' pour le retour ' || v_ret.reference || ' est confirmée.',
      '/my-orders'
    );
  end if;

  return jsonb_build_object(
    'order_id', v_new_order_id,
    'reference', v_new_ref,
    'return_id', v_ret.id
  );
end;
$$;

revoke all on function public.admin_create_exchange_order(uuid, uuid, integer, text) from public, anon;
grant execute on function public.admin_create_exchange_order(uuid, uuid, integer, text) to authenticated;

-- ===== 0046_fix_exchange_order_variant_label.sql =====
-- Fix variant_label lookup in admin_create_exchange_order to use the real
-- category_attribute_options / category_attributes tables (matching create_order).

create or replace function public.admin_create_exchange_order(
  _return_id uuid,
  _replacement_variant_id uuid,
  _quantity integer default 1,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ret public.returns;
  v_orig public.orders;
  v_var record;
  v_inv public.inventory;
  v_qty integer := coalesce(_quantity, 1);
  v_new_order_id uuid;
  v_new_ref text;
  v_note text;
  v_img text;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if v_qty <= 0 or v_qty > 20 then
    raise exception 'invalid_quantity';
  end if;

  select * into v_ret from public.returns where id = _return_id for update;
  if not found then
    raise exception 'return_not_found';
  end if;
  if v_ret.status = 'rejected' then
    raise exception 'return_rejected';
  end if;
  if v_ret.exchange_order_id is not null then
    raise exception 'exchange_order_already_exists';
  end if;

  select * into v_orig from public.orders where id = v_ret.order_id;
  if not found then
    raise exception 'order_not_found';
  end if;

  select
    pv.id as variant_id,
    pv.product_id,
    pv.sku,
    coalesce(pv.price, p.price) as unit_price,
    p.name_fr as product_name,
    (select string_agg(coalesce(o.label_fr, o.value), ' / ' order by a.display_order, a.name_fr)
     from public.variant_attribute_values vav
     join public.category_attribute_options o on o.id = vav.option_id
     join public.category_attributes a on a.id = vav.attribute_id
     where vav.variant_id = pv.id) as variant_label
  into v_var
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  where pv.id = _replacement_variant_id
    and pv.is_active = true;

  if not found then
    raise exception 'variant_not_found';
  end if;

  select * into v_inv
  from public.inventory
  where variant_id = _replacement_variant_id
  for update;

  if not found or v_inv.available < v_qty then
    raise exception 'insufficient_stock';
  end if;

  select url into v_img
  from public.product_images
  where product_id = v_var.product_id
  order by position asc
  limit 1;

  v_new_ref := 'EX' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');
  v_note := left(
    'Échange ' || v_ret.reference || ' (cmd ' || v_orig.reference || ')' ||
    case when nullif(btrim(coalesce(_note, '')), '') is not null then ' — ' || btrim(_note) else '' end,
    500
  );

  insert into public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, payment_status, subtotal, discount_total, delivery_fee, total,
    stock_state
  ) values (
    v_new_ref,
    v_orig.user_id,
    v_orig.customer_name,
    v_orig.phone,
    v_orig.email,
    v_orig.city,
    v_orig.address,
    v_note,
    'confirmed',
    'cod',
    'paid',
    0,
    0,
    0,
    0,
    'reserved'
  ) returning id into v_new_order_id;

  insert into public.order_items (
    order_id, product_id, variant_id, sku, product_name, variant_label,
    quantity, unit_price, unit_cost, line_total, image_url
  ) values (
    v_new_order_id,
    v_var.product_id,
    v_var.variant_id,
    v_var.sku,
    v_var.product_name,
    v_var.variant_label,
    v_qty,
    0,
    coalesce((select cost from public.variant_costs where variant_id = v_var.variant_id), 0),
    0,
    v_img
  );

  perform public._move_stock(
    v_var.variant_id,
    'available',
    'reserved',
    v_qty,
    'reservation',
    'Échange ' || v_ret.reference || ' → ' || v_new_ref,
    v_new_order_id,
    v_ret.id,
    auth.uid()
  );

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (v_new_order_id, null, 'confirmed', v_note, auth.uid());

  update public.returns
  set
    resolution_type = 'exchange',
    exchange_order_id = v_new_order_id,
    updated_at = now()
  where id = v_ret.id;

  insert into public.return_status_history (return_id, from_status, to_status, note, changed_by)
  values (v_ret.id, v_ret.status, v_ret.status, 'Commande d''échange créée : ' || v_new_ref, auth.uid());

  if v_orig.user_id is not null then
    insert into public.notifications (user_id, title, body, link)
    values (
      v_orig.user_id,
      'Échange confirmé · ' || v_new_ref,
      'Votre commande d''échange ' || v_new_ref || ' pour le retour ' || v_ret.reference || ' est confirmée.',
      '/my-orders'
    );
  end if;

  return jsonb_build_object(
    'order_id', v_new_order_id,
    'reference', v_new_ref,
    'return_id', v_ret.id
  );
end;
$$;

-- ===== 0047_drest_style_categories.sql =====
-- Top-level categories in the Femme / Homme / Enfants / Beauté / Maison layout.
-- Additive only: existing categories and their products are untouched.
insert into public.categories (parent_id, name_fr, name_ar, slug, display_order, is_active)
values
  (null, 'Femme',   'نساء',    'femme',   1, true),
  (null, 'Homme',   'رجال',    'homme',   2, true),
  (null, 'Enfants', 'أطفال',   'enfants', 3, true),
  (null, 'Beauté',  'جمال',    'beaute',  4, true),
  (null, 'Maison',  'المنزل',  'maison',  5, true)
on conflict (slug) do nothing;

-- ===== 0048_delivery_zones.sql =====
-- Plan 2 / Lot 1.1 — Delivery fees per governorate (and optional delegation).
-- Fee, ETA and free-shipping threshold are computed on the server only (quote_delivery);
-- the client never supplies a price. store_settings stays the fallback for unknown cities.

create table if not exists public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  governorate text not null check (length(btrim(governorate)) between 2 and 80),
  delegation text check (delegation is null or length(btrim(delegation)) between 2 and 80),
  fee numeric(12,3) not null check (fee >= 0),
  eta_min_days int check (eta_min_days is null or eta_min_days between 0 and 60),
  eta_max_days int check (eta_max_days is null or eta_max_days between 0 and 60),
  free_threshold numeric(12,3) check (free_threshold is null or free_threshold >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (eta_min_days is null or eta_max_days is null or eta_min_days <= eta_max_days)
);
create unique index if not exists uq_delivery_zones_place
  on public.delivery_zones (lower(btrim(governorate)), lower(btrim(coalesce(delegation, ''))));

alter table public.delivery_zones enable row level security;
grant select on public.delivery_zones to anon, authenticated;
grant insert, update, delete on public.delivery_zones to authenticated;
grant all on public.delivery_zones to service_role;
create policy "Public reads active delivery zones" on public.delivery_zones
  for select to anon, authenticated using (is_active or public.is_staff());
create policy "Admins insert delivery zones" on public.delivery_zones
  for insert to authenticated with check (public.is_admin());
create policy "Admins update delivery zones" on public.delivery_zones
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete delivery zones" on public.delivery_zones
  for delete to authenticated using (public.is_admin());
create trigger trg_delivery_zones_updated before update on public.delivery_zones
  for each row execute function public.set_updated_at();
create trigger trg_audit_delivery_zones after insert or update or delete on public.delivery_zones
  for each row execute function public.audit_row();

-- Seed one row per governorate of store_settings.delivery_cities, priced like today's flat fee
-- (no invented tariff: the admin adjusts them in /admin/delivery).
insert into public.delivery_zones (governorate, fee, free_threshold)
select btrim(c), s.delivery_fee, s.free_delivery_threshold
from public.store_settings s, unnest(s.delivery_cities) c
where btrim(c) <> ''
on conflict do nothing;

-- Authoritative quote used by the cart (display) and by create_order (charge).
create or replace function public.quote_delivery(
  _city text,
  _subtotal numeric,
  _delegation text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  z public.delivery_zones;
  s public.store_settings;
  v_fee numeric(12,3);
  v_threshold numeric(12,3);
  v_free boolean;
begin
  select * into s from public.store_settings where id;

  select * into z from public.delivery_zones
   where is_active
     and lower(btrim(governorate)) = lower(btrim(coalesce(_city, '')))
     and (
       (_delegation is not null and lower(btrim(coalesce(delegation, ''))) = lower(btrim(_delegation)))
       or delegation is null
     )
   order by (delegation is not null) desc
   limit 1;

  if found then
    v_fee := z.fee;
    v_threshold := z.free_threshold;
  else
    v_fee := coalesce(s.delivery_fee, 0);
    v_threshold := s.free_delivery_threshold;
  end if;

  v_free := v_threshold is not null and coalesce(_subtotal, 0) >= v_threshold;

  return jsonb_build_object(
    'zone_id', z.id,
    'fee', case when v_free then 0 else v_fee end,
    'base_fee', v_fee,
    'free_threshold', v_threshold,
    'is_free', v_free,
    'eta_min_days', z.eta_min_days,
    'eta_max_days', z.eta_max_days
  );
end;
$$;
revoke all on function public.quote_delivery(text, numeric, text) from public;
grant execute on function public.quote_delivery(text, numeric, text) to anon, authenticated;

-- Allow the order limiter scope in the shared rate limiter (ai|form|order).
create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|form|order|otp):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limits as r (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update
    set hits = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then 1
          else r.hits + 1
        end,
        window_start = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then now()
          else r.window_start
        end
  returning hits into v_hits;

  return v_hits <= _max;
end;
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated;

-- ===== 0049_checkout_idempotency_loyalty_giftcard.sql =====
-- Plan 2 / Lot 1.1-1.2 — authoritative delivery fee, idempotency, duplicate guard,
-- loyalty points and gift cards applied at checkout (all inside create_order).

alter table public.orders
  add column if not exists idempotency_key uuid,
  add column if not exists items_signature text,
  add column if not exists delivery_zone_id uuid references public.delivery_zones(id) on delete set null,
  add column if not exists loyalty_points_used integer not null default 0 check (loyalty_points_used >= 0),
  add column if not exists loyalty_discount numeric(12,3) not null default 0 check (loyalty_discount >= 0),
  add column if not exists gift_card_id uuid references public.gift_cards(id) on delete set null,
  add column if not exists gift_card_amount numeric(12,3) not null default 0 check (gift_card_amount >= 0);

create unique index if not exists uq_orders_idempotency_key on public.orders (idempotency_key) where idempotency_key is not null;
create index if not exists idx_orders_dup_guard on public.orders (phone, items_signature, created_at desc);

-- Same payload as before, built from the stored order (also used for idempotent replays).
create or replace function public._order_result(_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order_id', o.id,
    'reference', o.reference,
    'subtotal', o.subtotal,
    'discount_total', o.discount_total,
    'delivery_fee', o.delivery_fee,
    'total', o.total,
    'gift_card_amount', o.gift_card_amount,
    'loyalty_points_used', o.loyalty_points_used,
    'has_seller_items', o.has_seller_items,
    'pickup_warehouse_id', o.pickup_warehouse_id,
    'payment_method', o.payment_method,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', oi.product_name,
        'variant_label', oi.variant_label,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'line_total', oi.line_total
      ))
      from public.order_items oi where oi.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o where o.id = _order_id
$$;
revoke all on function public._order_result(uuid) from public, anon, authenticated;

drop function if exists public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text);

CREATE OR REPLACE FUNCTION public.create_order(
  _customer_name text,
  _phone text,
  _city text,
  _address text,
  _instructions text,
  _email text,
  _items jsonb,
  _promo_code text default null,
  _save_address boolean default false,
  _pickup_warehouse_id uuid default null,
  _payment_method text default 'cod',
  _delegation text default null,
  _idempotency_key uuid default null,
  _loyalty_points integer default 0,
  _gift_card_code text default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_pay_method text := coalesce(nullif(lower(btrim(_payment_method)), ''), 'cod');
  v_wh public.warehouses;
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
  v_settings public.store_settings;
  v_promo public.promotions;
  v_lines int := 0;
  v_group_id uuid;
  v_rate numeric(5,2);
  v_fixed numeric(12,3);
  v_group_commission numeric(12,3);
  v_group_subtotal numeric(12,3);
  v_group_discount numeric(12,3);
  v_has_seller boolean := false;
  v_sig text;
  v_existing uuid;
  v_quote jsonb;
  v_zone uuid;
  v_acc public.loyalty_accounts%rowtype;
  v_blocks integer;
  v_pts integer := 0;
  v_loy numeric(12,3) := 0;
  v_gift_card public.gift_cards;
  v_gift numeric(12,3) := 0;
  v_pre_gift numeric(12,3);
BEGIN
  IF coalesce(length(trim(_customer_name)), 0) < 2 OR length(_customer_name) > 120 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF v_phone IS NULL THEN RAISE EXCEPTION 'invalid_phone'; END IF;
  IF coalesce(length(trim(_city)), 0) < 2 OR length(_city) > 80 THEN RAISE EXCEPTION 'invalid_city'; END IF;
  IF coalesce(length(trim(_address)), 0) < 5 OR length(_address) > 500 THEN RAISE EXCEPTION 'invalid_address'; END IF;
  IF length(coalesce(_instructions, '')) > 500 THEN RAISE EXCEPTION 'invalid_instructions'; END IF;
  IF _email IS NOT NULL AND length(trim(_email)) > 0 AND _email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  IF v_pay_method NOT IN ('cod', 'konnect', 'flouci', 'paymee', 'clictopay') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;
  IF v_pay_method <> 'cod' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.payment_gateway_settings
      WHERE provider_code = v_pay_method AND is_enabled = true
    ) THEN
      RAISE EXCEPTION 'payment_method_disabled';
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    SELECT * INTO v_wh
    FROM public.warehouses
    WHERE id = _pickup_warehouse_id AND is_active = true AND allow_click_collect = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_pickup_warehouse';
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.store_settings WHERE id;

  -- Idempotency: the same checkout attempt (same key) always returns the same order.
  IF _idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('order-key:' || _idempotency_key::text));
    SELECT id INTO v_existing FROM public.orders WHERE idempotency_key = _idempotency_key;
    IF FOUND THEN
      RETURN public._order_result(v_existing);
    END IF;
  END IF;

  -- Duplicate guard: same phone + same lines within 10 minutes is refused.
  SELECT md5(string_agg(variant_id || ':' || qty, ',' ORDER BY variant_id))
    INTO v_sig
  FROM (
    SELECT (e->>'variant_id') AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  ) s;
  PERFORM pg_advisory_xact_lock(hashtext('order-dup:' || v_phone || ':' || coalesce(v_sig, '')));
  IF EXISTS (
    SELECT 1 FROM public.orders
     WHERE phone = v_phone AND items_signature = v_sig
       AND created_at > now() - interval '10 minutes'
       AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'duplicate_order';
  END IF;

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  INSERT INTO public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, pickup_warehouse_id, stock_state, idempotency_key, items_signature
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, 'reserved', _idempotency_key, v_sig
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1 ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty < 1 OR r.qty > 100 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

    SELECT v.id, v.sku, v.price, v.promo_price, v.is_active, p.id AS product_id, p.name_fr, p.status,
           p.seller_id,
           coalesce(c.cost, 0) AS cost,
           (SELECT string_agg(coalesce(o.label_fr, o.value), ' / ' ORDER BY a.display_order, a.name_fr)
              FROM public.variant_attribute_values vav
              JOIN public.category_attribute_options o ON o.id = vav.option_id
              JOIN public.category_attributes a ON a.id = vav.attribute_id
             WHERE vav.variant_id = v.id) AS label,
           (SELECT pi.url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image
      INTO v_var
      FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id
      LEFT JOIN public.variant_costs c ON c.variant_id = v.id
     WHERE v.id = r.variant_id;

    IF NOT FOUND OR NOT v_var.is_active OR v_var.status <> 'published' THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    IF v_var.seller_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.seller_profiles sp WHERE sp.id = v_var.seller_id AND sp.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id AND available >= r.qty FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'insufficient_stock:%', v_var.sku; END IF;

    PERFORM public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);
    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, variant_label, sku, image_url,
      unit_price, unit_cost, quantity, line_total, seller_id
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image,
      v_unit, v_var.cost, r.qty, v_unit * r.qty, v_var.seller_id
    );

    IF v_var.seller_id IS NOT NULL THEN v_has_seller := true; END IF;
    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN RAISE EXCEPTION 'invalid_items'; END IF;

  IF _promo_code IS NOT NULL AND length(trim(_promo_code)) > 0 THEN
    SELECT * INTO v_promo FROM public.promotions
     WHERE code = upper(trim(_promo_code)) AND is_active
       AND (starts_at IS NULL OR starts_at <= now())
       AND (ends_at IS NULL OR ends_at >= now())
       AND (max_uses IS NULL OR used_count < max_uses)
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_promo'; END IF;
    IF v_subtotal < v_promo.min_order_amount THEN RAISE EXCEPTION 'promo_min_not_met'; END IF;
    v_discount := CASE WHEN v_promo.type = 'percent' THEN round(v_subtotal * v_promo.value / 100, 3)
                       ELSE least(v_promo.value, v_subtotal) END;
    UPDATE public.promotions SET used_count = used_count + 1 WHERE id = v_promo.id;
  END IF;

  -- Loyalty points: 100 points = 10 DT, capped to what is left to pay on the goods.
  IF coalesce(_loyalty_points, 0) > 0 THEN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'loyalty_login_required'; END IF;
    v_blocks := floor(_loyalty_points / 100.0);
    IF v_blocks < 1 THEN RAISE EXCEPTION 'loyalty_min_points'; END IF;
    SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_uid FOR UPDATE;
    IF NOT FOUND OR v_acc.points_balance < v_blocks * 100 THEN RAISE EXCEPTION 'loyalty_insufficient'; END IF;
    v_loy := least(v_blocks * 10.000, v_subtotal - v_discount);
    v_pts := ceil(v_loy * 10)::int;
    IF v_loy > 0 THEN
      UPDATE public.loyalty_accounts
         SET points_balance = points_balance - v_pts, updated_at = now()
       WHERE user_id = v_uid;
      INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
      VALUES (v_uid, -v_pts, 'Points utilisés sur la commande ' || v_ref, v_order_id);
      v_discount := v_discount + v_loy;
    ELSE
      v_pts := 0;
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    v_fee := 0;
  ELSE
    v_quote := public.quote_delivery(trim(_city), v_subtotal - v_discount, _delegation);
    v_fee := (v_quote->>'fee')::numeric;
    v_zone := nullif(v_quote->>'zone_id', '')::uuid;
  END IF;

  -- Gift card: settles part (or all) of what remains to pay, never more.
  v_pre_gift := v_subtotal - v_discount + v_fee;
  IF _gift_card_code IS NOT NULL AND length(trim(_gift_card_code)) > 0 THEN
    SELECT * INTO v_gift_card FROM public.gift_cards
     WHERE upper(code) = upper(trim(_gift_card_code)) AND is_active
       AND (expires_at IS NULL OR expires_at >= current_date)
     FOR UPDATE;
    IF NOT FOUND OR v_gift_card.remaining_balance_tnd <= 0 THEN RAISE EXCEPTION 'invalid_gift_card'; END IF;
    v_gift := least(v_gift_card.remaining_balance_tnd, v_pre_gift);
    UPDATE public.gift_cards SET remaining_balance_tnd = remaining_balance_tnd - v_gift WHERE id = v_gift_card.id;
  END IF;

  IF v_discount > 0 THEN
    WITH base AS (
      SELECT oi.id,
             round(v_discount * oi.line_total / nullif(v_subtotal, 0), 3) AS d,
             row_number() OVER (ORDER BY oi.id) AS rn,
             count(*) OVER () AS cnt
      FROM public.order_items oi
      WHERE oi.order_id = v_order_id
    ), calc AS (
      SELECT b.id,
             CASE WHEN b.rn = b.cnt
                  THEN v_discount - coalesce(sum(b.d) OVER (ORDER BY b.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)
                  ELSE b.d END AS d
      FROM base b
    )
    UPDATE public.order_items oi
    SET discount_amount = greatest(calc.d, 0)
    FROM calc
    WHERE oi.id = calc.id;
  END IF;

  FOR r IN
    SELECT oi.seller_id,
           sum(oi.line_total) AS subtotal,
           sum(oi.discount_amount) AS discount
    FROM public.order_items oi
    WHERE oi.order_id = v_order_id AND oi.seller_id IS NOT NULL
    GROUP BY oi.seller_id
    ORDER BY oi.seller_id
  LOOP
    SELECT coalesce((SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.default_commission_pct, 0)
      INTO v_rate;
    SELECT coalesce((SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.commission_fixed_fee, 0)
      INTO v_fixed;

    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, r.seller_id, 'pending', r.subtotal, r.discount,
      v_rate, v_fixed, 0, 0, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET
      seller_group_id = v_group_id,
      commission_rate = v_rate,
      commission_amount = round((line_total - discount_amount) * v_rate / 100, 3)
    WHERE order_id = v_order_id AND seller_id = r.seller_id;

    SELECT coalesce(sum(commission_amount), 0) INTO v_group_commission
    FROM public.order_items WHERE seller_group_id = v_group_id;

    UPDATE public.seller_order_groups SET
      commission_total = v_group_commission,
      net_amount = r.subtotal - r.discount - v_group_commission - v_fixed
    WHERE id = v_group_id;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END LOOP;

  SELECT sum(oi.line_total), sum(oi.discount_amount)
    INTO v_group_subtotal, v_group_discount
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id AND oi.seller_id IS NULL;

  IF v_group_subtotal IS NOT NULL THEN
    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, null, 'pending', v_group_subtotal, v_group_discount,
      0, 0, 0, v_group_subtotal - v_group_discount, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET seller_group_id = v_group_id
    WHERE order_id = v_order_id AND seller_id IS NULL;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END IF;

  UPDATE public.orders SET
    subtotal = v_subtotal, discount_total = v_discount, delivery_fee = v_fee,
    total = v_subtotal - v_discount + v_fee - v_gift,
    promotion_id = v_promo.id, promo_code = v_promo.code,
    has_seller_items = v_has_seller,
    delivery_zone_id = v_zone, loyalty_points_used = v_pts, loyalty_discount = v_loy,
    gift_card_id = v_gift_card.id, gift_card_amount = v_gift
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (v_order_id, null, 'pending', 'Commande passée', v_uid);

  IF v_uid IS NOT NULL AND _save_address THEN
    IF NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid AND address_line = trim(_address) AND city = trim(_city)) THEN
      INSERT INTO public.addresses (user_id, full_name, phone, city, address_line, instructions, is_default)
      VALUES (
        v_uid, trim(_customer_name), v_phone, trim(_city), trim(_address),
        nullif(trim(coalesce(_instructions, '')), ''),
        NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid)
      );
    END IF;
  END IF;

  RETURN public._order_result(v_order_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text) TO anon, authenticated;

-- ===== 0050_phone_otp.sql =====
-- Plan 2 / Lot 1.3 — phone verification by SMS OTP (optional, toggled in store settings).
-- The 6-digit code is generated server-side, only a salted SHA-256 is stored, it expires after
-- 5 minutes and allows 5 attempts. A successful check yields a single-use proof token that
-- create_order consumes when store_settings.require_phone_otp is on.

alter table public.store_settings
  add column if not exists require_phone_otp boolean not null default false,
  add column if not exists sms_provider text not null default 'log'
    check (sms_provider in ('log', 'twilio', 'generic'));

create table if not exists public.phone_otps (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  salt text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  proof_token uuid,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_phone_otps_phone on public.phone_otps (phone, created_at desc);
alter table public.phone_otps enable row level security;
revoke all on table public.phone_otps from anon, authenticated;
grant all on table public.phone_otps to service_role;

-- Called by the server only (service role): stores the hashed code, voids earlier pending codes.
create or replace function public.otp_issue(_phone text, _code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.normalize_phone(_phone);
  v_salt text := replace(gen_random_uuid()::text, '-', '');
  v_id uuid;
begin
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if _code !~ '^[0-9]{6}$' then raise exception 'invalid_code_format'; end if;
  update public.phone_otps set expires_at = now()
   where phone = v_phone and verified_at is null and expires_at > now();
  insert into public.phone_otps (phone, salt, code_hash, expires_at)
  values (v_phone, v_salt, encode(sha256(convert_to(v_salt || ':' || v_phone || ':' || _code, 'utf8')), 'hex'),
          now() + interval '5 minutes')
  returning id into v_id;
  delete from public.phone_otps where created_at < now() - interval '2 days';
  return v_id;
end;
$$;
revoke all on function public.otp_issue(text, text) from public, anon, authenticated;
grant execute on function public.otp_issue(text, text) to service_role;

-- Public check: 5 attempts max per code, 5 minutes, constant message on failure.
create or replace function public.otp_verify(_phone text, _code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.normalize_phone(_phone);
  r public.phone_otps;
  v_token uuid;
begin
  if v_phone is null or _code is null or _code !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;
  select * into r from public.phone_otps
   where phone = v_phone and verified_at is null and expires_at > now()
   order by created_at desc limit 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'expired_or_missing');
  end if;
  if r.attempts >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  end if;
  update public.phone_otps set attempts = attempts + 1 where id = r.id;
  if r.code_hash <> encode(sha256(convert_to(r.salt || ':' || v_phone || ':' || _code, 'utf8')), 'hex') then
    return jsonb_build_object('ok', false, 'error', 'invalid_code', 'attempts_left', 4 - r.attempts);
  end if;
  v_token := gen_random_uuid();
  update public.phone_otps set verified_at = now(), proof_token = v_token where id = r.id;
  return jsonb_build_object('ok', true, 'token', v_token);
end;
$$;
revoke all on function public.otp_verify(text, text) from public;
grant execute on function public.otp_verify(text, text) to anon, authenticated;

drop function if exists public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text);

CREATE OR REPLACE FUNCTION public.create_order(
  _customer_name text,
  _phone text,
  _city text,
  _address text,
  _instructions text,
  _email text,
  _items jsonb,
  _promo_code text default null,
  _save_address boolean default false,
  _pickup_warehouse_id uuid default null,
  _payment_method text default 'cod',
  _delegation text default null,
  _idempotency_key uuid default null,
  _loyalty_points integer default 0,
  _gift_card_code text default null,
  _otp_token uuid default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_phone text := public.normalize_phone(_phone);
  v_pay_method text := coalesce(nullif(lower(btrim(_payment_method)), ''), 'cod');
  v_wh public.warehouses;
  v_order_id uuid;
  v_ref text;
  r record;
  v_var record;
  v_unit numeric(12,3);
  v_subtotal numeric(12,3) := 0;
  v_discount numeric(12,3) := 0;
  v_fee numeric(12,3) := 0;
  v_settings public.store_settings;
  v_promo public.promotions;
  v_lines int := 0;
  v_group_id uuid;
  v_rate numeric(5,2);
  v_fixed numeric(12,3);
  v_group_commission numeric(12,3);
  v_group_subtotal numeric(12,3);
  v_group_discount numeric(12,3);
  v_has_seller boolean := false;
  v_sig text;
  v_existing uuid;
  v_quote jsonb;
  v_zone uuid;
  v_acc public.loyalty_accounts%rowtype;
  v_blocks integer;
  v_pts integer := 0;
  v_loy numeric(12,3) := 0;
  v_gift_card public.gift_cards;
  v_gift numeric(12,3) := 0;
  v_pre_gift numeric(12,3);
  v_otp_id uuid;
BEGIN
  IF coalesce(length(trim(_customer_name)), 0) < 2 OR length(_customer_name) > 120 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF v_phone IS NULL THEN RAISE EXCEPTION 'invalid_phone'; END IF;
  IF coalesce(length(trim(_city)), 0) < 2 OR length(_city) > 80 THEN RAISE EXCEPTION 'invalid_city'; END IF;
  IF coalesce(length(trim(_address)), 0) < 5 OR length(_address) > 500 THEN RAISE EXCEPTION 'invalid_address'; END IF;
  IF length(coalesce(_instructions, '')) > 500 THEN RAISE EXCEPTION 'invalid_instructions'; END IF;
  IF _email IS NOT NULL AND length(trim(_email)) > 0 AND _email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  IF v_pay_method NOT IN ('cod', 'konnect', 'flouci', 'paymee', 'clictopay') THEN
    RAISE EXCEPTION 'invalid_payment_method';
  END IF;
  IF v_pay_method <> 'cod' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.payment_gateway_settings
      WHERE provider_code = v_pay_method AND is_enabled = true
    ) THEN
      RAISE EXCEPTION 'payment_method_disabled';
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    SELECT * INTO v_wh
    FROM public.warehouses
    WHERE id = _pickup_warehouse_id AND is_active = true AND allow_click_collect = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_pickup_warehouse';
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.store_settings WHERE id;

  -- Idempotency: the same checkout attempt (same key) always returns the same order.
  IF _idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('order-key:' || _idempotency_key::text));
    SELECT id INTO v_existing FROM public.orders WHERE idempotency_key = _idempotency_key;
    IF FOUND THEN
      RETURN public._order_result(v_existing);
    END IF;
  END IF;

  -- Phone verification (optional, store setting): a verified, unused proof for this exact phone is required.
  IF coalesce(v_settings.require_phone_otp, false) THEN
    SELECT id INTO v_otp_id FROM public.phone_otps
     WHERE phone = v_phone AND proof_token IS NOT NULL AND proof_token = _otp_token
       AND verified_at IS NOT NULL AND consumed_at IS NULL
       AND verified_at > now() - interval '15 minutes'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'phone_not_verified'; END IF;
    UPDATE public.phone_otps SET consumed_at = now() WHERE id = v_otp_id;
  END IF;

  -- Duplicate guard: same phone + same lines within 10 minutes is refused.
  SELECT md5(string_agg(variant_id || ':' || qty, ',' ORDER BY variant_id))
    INTO v_sig
  FROM (
    SELECT (e->>'variant_id') AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1
  ) s;
  PERFORM pg_advisory_xact_lock(hashtext('order-dup:' || v_phone || ':' || coalesce(v_sig, '')));
  IF EXISTS (
    SELECT 1 FROM public.orders
     WHERE phone = v_phone AND items_signature = v_sig
       AND created_at > now() - interval '10 minutes'
       AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'duplicate_order';
  END IF;

  v_ref := 'WS' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.order_ref_seq')::text, 6, '0');

  INSERT INTO public.orders (
    reference, user_id, customer_name, phone, email, city, address, instructions,
    status, payment_method, pickup_warehouse_id, stock_state, idempotency_key, items_signature
  )
  VALUES (
    v_ref, v_uid, trim(_customer_name), v_phone, nullif(trim(coalesce(_email, '')), ''),
    trim(_city), trim(_address), nullif(trim(coalesce(_instructions, '')), ''),
    'pending', v_pay_method, _pickup_warehouse_id, 'reserved', _idempotency_key, v_sig
  )
  RETURNING id INTO v_order_id;

  FOR r IN
    SELECT (e->>'variant_id')::uuid AS variant_id, sum((e->>'quantity')::int) AS qty
    FROM jsonb_array_elements(_items) e
    GROUP BY 1 ORDER BY 1
  LOOP
    IF r.variant_id IS NULL OR r.qty IS NULL OR r.qty < 1 OR r.qty > 100 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

    SELECT v.id, v.sku, v.price, v.promo_price, v.is_active, p.id AS product_id, p.name_fr, p.status,
           p.seller_id,
           coalesce(c.cost, 0) AS cost,
           (SELECT string_agg(coalesce(o.label_fr, o.value), ' / ' ORDER BY a.display_order, a.name_fr)
              FROM public.variant_attribute_values vav
              JOIN public.category_attribute_options o ON o.id = vav.option_id
              JOIN public.category_attributes a ON a.id = vav.attribute_id
             WHERE vav.variant_id = v.id) AS label,
           (SELECT pi.url FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image
      INTO v_var
      FROM public.product_variants v
      JOIN public.products p ON p.id = v.product_id
      LEFT JOIN public.variant_costs c ON c.variant_id = v.id
     WHERE v.id = r.variant_id;

    IF NOT FOUND OR NOT v_var.is_active OR v_var.status <> 'published' THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    IF v_var.seller_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.seller_profiles sp WHERE sp.id = v_var.seller_id AND sp.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'variant_unavailable';
    END IF;

    PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id AND available >= r.qty FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'insufficient_stock:%', v_var.sku; END IF;

    PERFORM public._move_stock(r.variant_id, 'available', 'reserved', r.qty::int, 'reservation', 'Commande ' || v_ref, v_order_id, null, v_uid);

    v_unit := coalesce(v_var.promo_price, v_var.price);
    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, variant_label, sku, image_url,
      unit_price, unit_cost, quantity, line_total, seller_id
    )
    VALUES (
      v_order_id, v_var.product_id, r.variant_id, v_var.name_fr, v_var.label, v_var.sku, v_var.image,
      v_unit, v_var.cost, r.qty, v_unit * r.qty, v_var.seller_id
    );

    IF v_var.seller_id IS NOT NULL THEN v_has_seller := true; END IF;
    v_subtotal := v_subtotal + v_unit * r.qty;
    v_lines := v_lines + 1;
  END LOOP;

  IF v_lines = 0 THEN RAISE EXCEPTION 'invalid_items'; END IF;

  IF _promo_code IS NOT NULL AND length(trim(_promo_code)) > 0 THEN
    SELECT * INTO v_promo FROM public.promotions
     WHERE code = upper(trim(_promo_code)) AND is_active
       AND (starts_at IS NULL OR starts_at <= now())
       AND (ends_at IS NULL OR ends_at >= now())
       AND (max_uses IS NULL OR used_count < max_uses)
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_promo'; END IF;
    IF v_subtotal < v_promo.min_order_amount THEN RAISE EXCEPTION 'promo_min_not_met'; END IF;
    v_discount := CASE WHEN v_promo.type = 'percent' THEN round(v_subtotal * v_promo.value / 100, 3)
                       ELSE least(v_promo.value, v_subtotal) END;
    UPDATE public.promotions SET used_count = used_count + 1 WHERE id = v_promo.id;
  END IF;

  -- Loyalty points: 100 points = 10 DT, capped to what is left to pay on the goods.
  IF coalesce(_loyalty_points, 0) > 0 THEN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'loyalty_login_required'; END IF;
    v_blocks := floor(_loyalty_points / 100.0);
    IF v_blocks < 1 THEN RAISE EXCEPTION 'loyalty_min_points'; END IF;
    SELECT * INTO v_acc FROM public.loyalty_accounts WHERE user_id = v_uid FOR UPDATE;
    IF NOT FOUND OR v_acc.points_balance < v_blocks * 100 THEN RAISE EXCEPTION 'loyalty_insufficient'; END IF;
    v_loy := least(v_blocks * 10.000, v_subtotal - v_discount);
    v_pts := ceil(v_loy * 10)::int;
    IF v_loy > 0 THEN
      UPDATE public.loyalty_accounts
         SET points_balance = points_balance - v_pts, updated_at = now()
       WHERE user_id = v_uid;
      INSERT INTO public.loyalty_transactions (user_id, points_delta, reason, order_id)
      VALUES (v_uid, -v_pts, 'Points utilisés sur la commande ' || v_ref, v_order_id);
      v_discount := v_discount + v_loy;
    ELSE
      v_pts := 0;
    END IF;
  END IF;

  IF _pickup_warehouse_id IS NOT NULL THEN
    v_fee := 0;
  ELSE
    v_quote := public.quote_delivery(trim(_city), v_subtotal - v_discount, _delegation);
    v_fee := (v_quote->>'fee')::numeric;
    v_zone := nullif(v_quote->>'zone_id', '')::uuid;
  END IF;

  -- Gift card: settles part (or all) of what remains to pay, never more.
  v_pre_gift := v_subtotal - v_discount + v_fee;
  IF _gift_card_code IS NOT NULL AND length(trim(_gift_card_code)) > 0 THEN
    SELECT * INTO v_gift_card FROM public.gift_cards
     WHERE upper(code) = upper(trim(_gift_card_code)) AND is_active
       AND (expires_at IS NULL OR expires_at >= current_date)
     FOR UPDATE;
    IF NOT FOUND OR v_gift_card.remaining_balance_tnd <= 0 THEN RAISE EXCEPTION 'invalid_gift_card'; END IF;
    v_gift := least(v_gift_card.remaining_balance_tnd, v_pre_gift);
    UPDATE public.gift_cards SET remaining_balance_tnd = remaining_balance_tnd - v_gift WHERE id = v_gift_card.id;
  END IF;

  IF v_discount > 0 THEN
    WITH base AS (
      SELECT oi.id,
             round(v_discount * oi.line_total / nullif(v_subtotal, 0), 3) AS d,
             row_number() OVER (ORDER BY oi.id) AS rn,
             count(*) OVER () AS cnt
      FROM public.order_items oi
      WHERE oi.order_id = v_order_id
    ), calc AS (
      SELECT b.id,
             CASE WHEN b.rn = b.cnt
                  THEN v_discount - coalesce(sum(b.d) OVER (ORDER BY b.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)
                  ELSE b.d END AS d
      FROM base b
    )
    UPDATE public.order_items oi
    SET discount_amount = greatest(calc.d, 0)
    FROM calc
    WHERE oi.id = calc.id;
  END IF;

  FOR r IN
    SELECT oi.seller_id,
           sum(oi.line_total) AS subtotal,
           sum(oi.discount_amount) AS discount
    FROM public.order_items oi
    WHERE oi.order_id = v_order_id AND oi.seller_id IS NOT NULL
    GROUP BY oi.seller_id
    ORDER BY oi.seller_id
  LOOP
    SELECT coalesce((SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.commission_pct FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.default_commission_pct, 0)
      INTO v_rate;
    SELECT coalesce((SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id = r.seller_id),
                    (SELECT scs.fixed_fee FROM public.seller_commission_settings scs WHERE scs.seller_id IS NULL),
                    v_settings.commission_fixed_fee, 0)
      INTO v_fixed;

    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, r.seller_id, 'pending', r.subtotal, r.discount,
      v_rate, v_fixed, 0, 0, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET
      seller_group_id = v_group_id,
      commission_rate = v_rate,
      commission_amount = round((line_total - discount_amount) * v_rate / 100, 3)
    WHERE order_id = v_order_id AND seller_id = r.seller_id;

    SELECT coalesce(sum(commission_amount), 0) INTO v_group_commission
    FROM public.order_items WHERE seller_group_id = v_group_id;

    UPDATE public.seller_order_groups SET
      commission_total = v_group_commission,
      net_amount = r.subtotal - r.discount - v_group_commission - v_fixed
    WHERE id = v_group_id;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END LOOP;

  SELECT sum(oi.line_total), sum(oi.discount_amount)
    INTO v_group_subtotal, v_group_discount
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id AND oi.seller_id IS NULL;

  IF v_group_subtotal IS NOT NULL THEN
    INSERT INTO public.seller_order_groups (
      order_id, seller_id, status, subtotal, discount_total,
      commission_rate, commission_fixed, commission_total, net_amount, stock_state
    ) VALUES (
      v_order_id, null, 'pending', v_group_subtotal, v_group_discount,
      0, 0, 0, v_group_subtotal - v_group_discount, 'reserved'
    ) RETURNING id INTO v_group_id;

    UPDATE public.order_items SET seller_group_id = v_group_id
    WHERE order_id = v_order_id AND seller_id IS NULL;

    INSERT INTO public.seller_order_status_history (seller_group_id, from_status, to_status, note, changed_by)
    VALUES (v_group_id, null, 'pending', 'Commande passée', v_uid);
  END IF;

  UPDATE public.orders SET
    subtotal = v_subtotal, discount_total = v_discount, delivery_fee = v_fee,
    total = v_subtotal - v_discount + v_fee - v_gift,
    promotion_id = v_promo.id, promo_code = v_promo.code,
    has_seller_items = v_has_seller,
    delivery_zone_id = v_zone, loyalty_points_used = v_pts, loyalty_discount = v_loy,
    gift_card_id = v_gift_card.id, gift_card_amount = v_gift
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
  VALUES (v_order_id, null, 'pending', 'Commande passée', v_uid);

  IF v_uid IS NOT NULL AND _save_address THEN
    IF NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid AND address_line = trim(_address) AND city = trim(_city)) THEN
      INSERT INTO public.addresses (user_id, full_name, phone, city, address_line, instructions, is_default)
      VALUES (
        v_uid, trim(_customer_name), v_phone, trim(_city), trim(_address),
        nullif(trim(coalesce(_instructions, '')), ''),
        NOT EXISTS (SELECT 1 FROM public.addresses WHERE user_id = v_uid)
      );
    END IF;
  END IF;

  RETURN public._order_result(v_order_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order(text, text, text, text, text, text, jsonb, text, boolean, uuid, text, text, uuid, integer, text, uuid) TO anon, authenticated;

-- ===== 0051_notification_outbox.sql =====
-- Plan 2 / Lot 1.5 — transactional notifications through an outbox.
-- Order creation and important status changes enqueue one row per channel (email / sms / whatsapp).
-- A worker (cron) claims rows with SKIP LOCKED, retries with backoff, and the unique dedupe_key
-- guarantees the same event is never queued (so never sent) twice.

alter table public.store_settings
  add column if not exists notify_channels text[] not null default array['email', 'sms']::text[];

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  event text not null,
  recipient text not null,
  order_id uuid references public.orders(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed', 'dead')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_outbox_due on public.notification_outbox (status, next_attempt_at);
create index if not exists idx_outbox_order on public.notification_outbox (order_id);

alter table public.notification_outbox enable row level security;
revoke all on table public.notification_outbox from anon, authenticated;
grant select on table public.notification_outbox to authenticated;
grant all on table public.notification_outbox to service_role;
create policy "Staff read notification outbox" on public.notification_outbox
  for select to authenticated using (public.is_staff());

-- Internal: queue an event on every enabled channel that has a recipient. Idempotent per (event, order, channel).
create or replace function public._enqueue_order_notification(_order_id uuid, _event text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders;
  s public.store_settings;
  ch text;
  v_recipient text;
begin
  select * into o from public.orders where id = _order_id;
  if not found then return; end if;
  select * into s from public.store_settings where id;
  foreach ch in array coalesce(s.notify_channels, array['email']::text[]) loop
    v_recipient := case ch when 'email' then nullif(btrim(coalesce(o.email, '')), '') else o.phone end;
    continue when v_recipient is null;
    insert into public.notification_outbox (channel, event, recipient, order_id, payload, dedupe_key)
    values (
      ch, _event, v_recipient, o.id,
      jsonb_build_object(
        'reference', o.reference, 'customer_name', o.customer_name, 'total', o.total,
        'status', o.status, 'payment_method', o.payment_method
      ),
      _event || ':' || o.id::text || ':' || ch
    )
    on conflict (dedupe_key) do nothing;
  end loop;
end;
$$;
revoke all on function public._enqueue_order_notification(uuid, text) from public, anon, authenticated;

create or replace function public._trg_order_created_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only online orders (stock reserved at creation); POS sales are consumed immediately and not notified.
  -- Totals are written just after the insert, so the worker re-reads the order when it sends.
  if new.stock_state = 'reserved' then
    perform public._enqueue_order_notification(new.id, 'order_created');
  end if;
  return new;
end;
$$;

create or replace function public._trg_order_status_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status and new.status::text in ('confirmed', 'shipped', 'delivered', 'cancelled') then
    perform public._enqueue_order_notification(new.id, 'status_' || new.status::text);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_created_notify on public.orders;
create trigger trg_order_created_notify after insert on public.orders
  for each row execute function public._trg_order_created_notify();
drop trigger if exists trg_order_status_notify on public.orders;
create trigger trg_order_status_notify after update of status on public.orders
  for each row execute function public._trg_order_status_notify();

-- Worker API (service role only).
create or replace function public.claim_notifications(_limit integer default 20)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select id from public.notification_outbox
     where (status in ('pending', 'failed') and next_attempt_at <= now())
        or (status = 'processing' and locked_at < now() - interval '10 minutes')
     order by next_attempt_at
     limit greatest(1, least(_limit, 100))
     for update skip locked
  )
  update public.notification_outbox n
     set status = 'processing', locked_at = now(), attempts = n.attempts + 1
    from due
   where n.id = due.id
  returning n.*;
end;
$$;
revoke all on function public.claim_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_notifications(integer) to service_role;

create or replace function public.complete_notification(_id uuid, _ok boolean, _error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notification_outbox;
begin
  select * into n from public.notification_outbox where id = _id for update;
  if not found or n.status = 'sent' then return; end if;
  if _ok then
    update public.notification_outbox
       set status = 'sent', sent_at = now(), locked_at = null, last_error = null where id = _id;
  elsif n.attempts >= 5 then
    update public.notification_outbox
       set status = 'dead', locked_at = null, last_error = left(coalesce(_error, 'error'), 500) where id = _id;
  else
    -- 2, 4, 8, 16 minutes
    update public.notification_outbox
       set status = 'failed', locked_at = null, last_error = left(coalesce(_error, 'error'), 500),
           next_attempt_at = now() + make_interval(mins => power(2, n.attempts)::int)
     where id = _id;
  end if;
end;
$$;
revoke all on function public.complete_notification(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.complete_notification(uuid, boolean, text) to service_role;

-- ===== 0052_demo_articles_drest_layout.sql =====
-- Demo articles for the Femme / Homme / Enfants / Beauté / Maison root categories (see 0047).
-- Additive and idempotent: one default variant per product, stock via _move_stock.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      -- slug, root category slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock
      ('robe-longue-fluide-sable','femme','Robe longue fluide - Sable','فستان طويل انسيابي - رملي','Atelier Soleil',129.000,99.000,52.000,'/demo/robe-ete-fleurie.jpg',true,24),
      ('chemise-lin-femme-ecru','femme','Chemise en lin - Écru','قميص كتان - عاجي','Atelier Soleil',89.000,null,36.000,'/demo/chemise-lin.jpg',false,30),
      ('sweat-capuche-femme-gris','femme','Sweat à capuche oversize - Gris','سويت بقبعة واسعة - رمادي','Urban Lab',79.000,59.000,31.000,'/demo/sweat-capuche.jpg',true,40),
      ('tshirt-coton-bio-femme','femme','T-shirt en coton bio - Blanc','تيشرت قطن عضوي - أبيض','Urban Lab',39.000,null,14.000,'/demo/tshirt-coton-bio.jpg',false,60),
      ('sweat-capuche-homme-noir','homme','Sweat à capuche essentiel - Noir','سويت بقبعة أساسي - أسود','Urban Lab',89.000,69.000,34.000,'/demo/sweat-capuche.jpg',true,35),
      ('tshirt-coton-bio-homme','homme','T-shirt en coton bio - Gris chiné','تيشرت قطن عضوي - رمادي','Urban Lab',45.000,35.000,16.000,'/demo/tshirt-coton-bio.jpg',false,50),
      ('chemise-lin-homme-sauge','homme','Chemise en lin - Sauge','قميص كتان - أخضر مريمية','Atelier Soleil',99.000,null,40.000,'/demo/chemise-lin.jpg',false,28),
      ('tshirt-enfant-coton-bio','enfants','T-shirt enfant coton bio','تيشرت أطفال قطن عضوي','Petit Nuage',29.000,24.000,10.000,'/demo/tshirt-coton-bio.jpg',false,45),
      ('sweat-enfant-capuche','enfants','Sweat enfant à capuche','سويت أطفال بقبعة','Petit Nuage',55.000,null,21.000,'/demo/sweat-capuche.jpg',true,32),
      ('coffret-soin-eclat','beaute','Coffret soin éclat - 3 pièces','طقم عناية بالإشراق - 3 قطع','Maison Noura Beauté',119.000,89.000,45.000,'/demo/ecouteurs-sans-fil.jpg',true,25),
      ('lampe-table-douce-lumiere','maison','Lampe de table lumière douce','مصباح طاولة بإضاءة هادئة','Maison Noura Maison',119.000,95.000,52.000,'/demo/lampe-table.jpg',true,18),
      ('mugs-gres-duo-naturel','maison','Duo de mugs en grès - Naturel','طقم كوبين من الخزف - طبيعي','Maison Noura Maison',54.000,44.000,22.000,'/demo/mugs-ceramique.jpg',false,40)
    ) as t(slug, root_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.root_slug;
    continue when v_cat is null;

    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, promo_price, status, has_variants, is_featured, published_at
    ) values (
      v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now()
    ) on conflict (id) do nothing;

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, r.cost, 'Article de démonstration')
    on conflict (product_id) do nothing;

    insert into public.product_images (id, product_id, url, alt, position)
    values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0)
    on conflict (id) do nothing;

    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1)
    on conflict (id) do nothing;

    if not exists (
      select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial'
    ) then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;

-- ===== 0053_more_demo_articles.sql =====
-- More demo articles (own SVG artwork in public/demo/products). Same shape as 0052.
-- Demo articles for the Femme / Homme / Enfants / Beauté / Maison root categories (see 0047).
-- Additive and idempotent: one default variant per product, stock via _move_stock.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      ('robe-rouge-soiree','femme','Robe de soirée - Rouge','فستان سهرة - أحمر','Atelier Soleil',159.000,119.000,60.000,'/demo/products/robe-rouge.svg',true,20),
      ('sneakers-blanches-femme','femme','Sneakers blanches - Femme','حذاء رياضي أبيض - نسائي','Urban Lab',139.000,99.000,55.000,'/demo/products/sneakers-blanches.svg',true,35),
      ('sac-cuir-bandouliere','femme','Sac bandoulière en cuir','حقيبة جلدية بحمالة كتف','Atelier Soleil',189.000,149.000,80.000,'/demo/products/sac-cuir.svg',true,15),
      ('jean-slim-homme-bleu','homme','Jean slim - Bleu délavé','جينز سليم - أزرق','Urban Lab',99.000,79.000,38.000,'/demo/products/jean-slim.svg',false,40),
      ('montre-acier-homme','homme','Montre en acier - Argent','ساعة فولاذية - فضي','Chrono Tunis',249.000,199.000,110.000,'/demo/products/montre-acier.svg',true,12),
      ('baskets-sport-homme','homme','Baskets de sport - Rouge','حذاء رياضي - أحمر','Urban Lab',169.000,129.000,70.000,'/demo/products/baskets-sport.svg',false,30),
      ('combinaison-enfant-bleue','enfants','Combinaison enfant - Bleu','بذلة أطفال - أزرق','Petit Nuage',49.000,39.000,18.000,'/demo/products/combinaison-enfant.svg',false,36),
      ('parfum-ambre-50ml','beaute','Eau de parfum Ambre - 50 ml','عطر العنبر - 50 مل','Maison Noura Beauté',189.000,149.000,75.000,'/demo/products/parfum-ambre.svg',true,22),
      ('palette-maquillage-nude','beaute','Palette maquillage - Nude','باليت مكياج - نيود','Maison Noura Beauté',69.000,49.000,22.000,'/demo/products/palette-maquillage.svg',false,45),
      ('batterie-cuisine-11p','maison','Batterie de cuisine 11 pièces','طقم أواني طبخ 11 قطعة','Maison Noura Maison',245.000,189.000,110.000,'/demo/products/batterie-cuisine.svg',true,10),
      ('drap-housse-gaufre','maison','Drap-housse gaufré - Beige','ملاءة مطاطية بملمس مضلع - بيج','Maison Noura Maison',89.000,69.000,32.000,'/demo/products/drap-housse.svg',false,28),
      ('lot-coussins-deco','maison','Lot de 2 coussins déco - Sauge','طقم وسادتين ديكور - أخضر','Maison Noura Maison',59.000,45.000,20.000,'/demo/products/coussins-deco.svg',false,33)
    ) as t(slug, root_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.root_slug;
    continue when v_cat is null;

    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, promo_price, status, has_variants, is_featured, published_at
    ) values (
      v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now()
    ) on conflict (id) do nothing;

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, r.cost, 'Article de démonstration')
    on conflict (product_id) do nothing;

    insert into public.product_images (id, product_id, url, alt, position)
    values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0)
    on conflict (id) do nothing;

    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1)
    on conflict (id) do nothing;

    if not exists (
      select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial'
    ) then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;

-- ===== 0054_drest_subcategories_demo.sql =====
-- Drest-style sub-categories (Femme / Homme / Enfants / Beauté / Maison) with demo articles.
-- Additive and idempotent. Images: local /demo files or Pexels URLs (demo data only).
insert into public.categories (id, parent_id, name_fr, name_ar, slug, image_url, display_order, is_active)
select md5('cat-' || v.slug)::uuid, p.id, v.name_fr, v.name_ar, v.slug, v.image, v.ord, true
from (values
  ('femme','vetements-femme','Vêtements','ملابس','/demo/robe-ete-fleurie.jpg',1),
  ('femme','pantalons-jeans-femme','Pantalons & Jeans','بناطيل وجينز','https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('femme','chaussures-femme','Chaussures','أحذية','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('femme','montres-femme','Montres','ساعات','https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('femme','sport-femme','Sport','رياضة','https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',5),
  ('femme','lingerie','Lingerie','ملابس داخلية','https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',6),
  ('femme','parfums-femme','Parfums','عطور','https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',7),
  ('femme','accessoires-femme','Accessoires','إكسسوارات','https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',8),
  ('homme','vetements-homme','Vêtements','ملابس','/demo/sweat-capuche.jpg',1),
  ('homme','pantalons-jeans-homme','Pantalons & Jeans','بناطيل وجينز','https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('homme','chaussures-homme','Chaussures','أحذية','https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('homme','montres-homme','Montres','ساعات','https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('homme','sport-homme','Sport','رياضة','https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',5),
  ('homme','parfums-homme','Parfums','عطور','https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',6),
  ('homme','accessoires-homme','Accessoires','إكسسوارات','https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',7),
  ('enfants','vetements-enfants','Vêtements','ملابس','https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('enfants','chaussures-enfants','Chaussures','أحذية','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('enfants','jouets','Jouets','ألعاب','https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('beaute','maquillage','Maquillage','مكياج','https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('beaute','soins-visage','Soins du visage','العناية بالوجه','https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('beaute','parfums-beaute','Parfums','عطور','https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('beaute','cheveux','Cheveux','الشعر','https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('maison','cuisine','Cuisine','المطبخ','https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('maison','linge-de-lit','Linge de lit','مفروشات','https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('maison','decoration','Décoration','ديكور','https://images.pexels.com/photos/14715785/pexels-photo-14715785.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('maison','salle-de-bain','Salle de bain','الحمام','https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',4)
) as v(root_slug, slug, name_fr, name_ar, image, ord)
join public.categories p on p.slug = v.root_slug
on conflict (slug) do nothing;

do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      ('vetements-femme-1','vetements-femme','Robe fleurie d''été','فستان صيفي مزهر','Atelier Soleil',119.000,89.000,53.550,'/demo/robe-ete-fleurie.jpg',true,24),
      ('vetements-femme-2','vetements-femme','Blouse en lin - Écru','بلوزة كتان - عاجي','Atelier Soleil',79.000,null,35.550,'/demo/robe-ete-fleurie.jpg',false,25),
      ('pantalons-jeans-femme-1','pantalons-jeans-femme','Jean mom taille haute','جينز مرتفع الخصر','Urban Lab',109.000,85.000,49.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('pantalons-jeans-femme-2','pantalons-jeans-femme','Pantalon large fluide','بنطلون واسع انسيابي','Urban Lab',95.000,null,42.750,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-femme-1','chaussures-femme','Baskets blanches classiques','حذاء رياضي أبيض كلاسيكي','Urban Lab',139.000,109.000,62.550,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('chaussures-femme-2','chaussures-femme','Baskets plateforme','حذاء رياضي بنعل مرتفع','Urban Lab',149.000,null,67.050,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('montres-femme-1','montres-femme','Montre bracelet acier - Argent','ساعة بسوار فولاذي - فضي','Chrono Tunis',229.000,179.000,103.050,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('montres-femme-2','montres-femme','Montre élégante - Doré','ساعة أنيقة - ذهبي','Chrono Tunis',249.000,null,112.050,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('sport-femme-1','sport-femme','Legging sport taille haute','ليجين رياضي مرتفع الخصر','Active Lab',69.000,49.000,31.050,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',true,36),
      ('sport-femme-2','sport-femme','Brassière de sport','صدرية رياضية','Active Lab',45.000,null,20.250,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('lingerie-1','lingerie','Ensemble dentelle - Blanc','طقم دانتيل - أبيض','Douceur',89.000,69.000,40.050,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',true,39),
      ('lingerie-2','lingerie','Nuisette satin','قميص نوم ساتان','Douceur',79.000,null,35.550,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('parfums-femme-1','parfums-femme','Eau de parfum Rose - 50 ml','عطر الورد - 50 مل','Maison Noura Beauté',169.000,129.000,76.050,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',true,42),
      ('parfums-femme-2','parfums-femme','Eau de parfum Vanille - 100 ml','عطر الفانيلا - 100 مل','Maison Noura Beauté',219.000,null,98.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('accessoires-femme-1','accessoires-femme','Lunettes de soleil papillon','نظارات شمسية فراشة','Atelier Soleil',59.000,45.000,26.550,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',true,45),
      ('accessoires-femme-2','accessoires-femme','Foulard en soie - Imprimé','وشاح حرير مطبوع','Atelier Soleil',49.000,null,22.050,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',false,46),
      ('vetements-homme-1','vetements-homme','Sweat à capuche - Gris','سويت بقبعة - رمادي','Urban Lab',89.000,69.000,40.050,'/demo/sweat-capuche.jpg',true,24),
      ('vetements-homme-2','vetements-homme','T-shirt coton - Blanc','تيشرت قطن - أبيض','Urban Lab',39.000,null,17.550,'/demo/sweat-capuche.jpg',false,25),
      ('pantalons-jeans-homme-1','pantalons-jeans-homme','Jean droit - Bleu brut','جينز مستقيم - أزرق','Urban Lab',109.000,85.000,49.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('pantalons-jeans-homme-2','pantalons-jeans-homme','Chino - Beige','بنطلون شينو - بيج','Urban Lab',89.000,null,40.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-homme-1','chaussures-homme','Chaussures cuir - Marron','حذاء جلد - بني','Chrono Tunis',189.000,149.000,85.050,'https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('chaussures-homme-2','chaussures-homme','Baskets urbaines - Blanc','حذاء رياضي - أبيض','Urban Lab',139.000,null,62.550,'https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('montres-homme-1','montres-homme','Chronographe acier - Argent','كرونوغراف فولاذي - فضي','Chrono Tunis',289.000,229.000,130.050,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('montres-homme-2','montres-homme','Montre classique - Noir','ساعة كلاسيكية - أسود','Chrono Tunis',199.000,null,89.550,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('sport-homme-1','sport-homme','Baskets running','حذاء جري','Active Lab',159.000,119.000,71.550,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',true,36),
      ('sport-homme-2','sport-homme','Short de sport','شورت رياضي','Active Lab',45.000,null,20.250,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('parfums-homme-1','parfums-homme','Eau de parfum Bois - 100 ml','عطر الخشب - 100 مل','Maison Noura Beauté',199.000,159.000,89.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',true,39),
      ('parfums-homme-2','parfums-homme','Eau de toilette Frais - 50 ml','ماء تواليت منعش - 50 مل','Maison Noura Beauté',119.000,null,53.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('accessoires-homme-1','accessoires-homme','Ceinture cuir - Noir','حزام جلد - أسود','Chrono Tunis',59.000,45.000,26.550,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',true,42),
      ('accessoires-homme-2','accessoires-homme','Lunettes de soleil aviateur','نظارات شمسية طيار','Chrono Tunis',69.000,null,31.050,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('vetements-enfants-1','vetements-enfants','Ensemble jogging enfant - Bleu','طقم رياضي للأطفال - أزرق','Petit Nuage',59.000,45.000,26.550,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',true,24),
      ('vetements-enfants-2','vetements-enfants','Robe fillette - Bleu','فستان بنات - أزرق','Petit Nuage',49.000,null,22.050,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
      ('chaussures-enfants-1','chaussures-enfants','Baskets enfant - Blanc','حذاء رياضي للأطفال - أبيض','Petit Nuage',69.000,55.000,31.050,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('chaussures-enfants-2','chaussures-enfants','Sandales enfant','صندل للأطفال','Petit Nuage',39.000,null,17.550,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('jouets-1','jouets','Animaux en bois - Set de 12','حيوانات خشبية - 12 قطعة','Petit Nuage',49.000,39.000,22.050,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('jouets-2','jouets','Cubes de construction en bois','مكعبات بناء خشبية','Petit Nuage',59.000,null,26.550,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('maquillage-1','maquillage','Palette de fards - Terre','باليت ظلال - ترابي','Maison Noura Beauté',69.000,49.000,31.050,'https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',true,24),
      ('maquillage-2','maquillage','Rouge à lèvres mat - Rose','أحمر شفاه مطفي - وردي','Maison Noura Beauté',29.000,null,13.050,'https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
      ('soins-visage-1','soins-visage','Crème hydratante - 50 ml','كريم مرطب - 50 مل','Maison Noura Beauté',59.000,45.000,26.550,'https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('soins-visage-2','soins-visage','Sérum éclat vitamine C','سيروم الإشراق فيتامين C','Maison Noura Beauté',79.000,null,35.550,'https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('parfums-beaute-1','parfums-beaute','Coffret parfum - 3 miniatures','علبة عطور - 3 عبوات صغيرة','Maison Noura Beauté',149.000,119.000,67.050,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('parfums-beaute-2','parfums-beaute','Brume parfumée Fleurs','بخاخ معطر بالأزهار','Maison Noura Beauté',39.000,null,17.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('cheveux-1','cheveux','Shampoing & après-shampoing','شامبو وبلسم','Maison Noura Beauté',49.000,39.000,22.050,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('cheveux-2','cheveux','Masque capillaire nourrissant','ماسك مغذي للشعر','Maison Noura Beauté',35.000,null,15.750,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('cuisine-1','cuisine','Batterie de cuisine inox - 8 pièces','طقم أواني ستانلس - 8 قطع','Maison Noura Maison',289.000,229.000,130.050,'https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',true,24),
      ('cuisine-2','cuisine','Set de poêles antiadhésives','طقم مقالي غير لاصقة','Maison Noura Maison',129.000,null,58.050,'https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
      ('linge-de-lit-1','linge-de-lit','Parure de lit coton - Beige','طقم سرير قطن - بيج','Maison Noura Maison',149.000,119.000,67.050,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('linge-de-lit-2','linge-de-lit','Housse de couette - Blanc','غطاء لحاف - أبيض','Maison Noura Maison',99.000,null,44.550,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('decoration-1','decoration','Vase céramique - Blanc','مزهرية خزف - أبيض','Maison Noura Maison',59.000,45.000,26.550,'https://images.pexels.com/photos/14715785/pexels-photo-14715785.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('decoration-2','decoration','Coussins déco - Lot de 2','وسادات ديكور - 2 قطع','Maison Noura Maison',55.000,null,24.750,'https://images.pexels.com/photos/14715785/pexels-photo-14715785.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('salle-de-bain-1','salle-de-bain','Serviettes de bain - Lot de 3','مناشف حمام - 3 قطع','Maison Noura Maison',79.000,59.000,35.550,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('salle-de-bain-2','salle-de-bain','Tapis de bain antidérapant','سجادة حمام مانعة للانزلاق','Maison Noura Maison',35.000,null,15.750,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',false,34)
    ) as t(slug, cat_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.cat_slug;
    continue when v_cat is null;

    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, promo_price, status, has_variants, is_featured, published_at
    ) values (
      v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now()
    ) on conflict (id) do nothing;

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, r.cost, 'Article de démonstration')
    on conflict (product_id) do nothing;

    insert into public.product_images (id, product_id, url, alt, position)
    values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0)
    on conflict (id) do nothing;

    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1)
    on conflict (id) do nothing;

    if not exists (
      select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial'
    ) then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;

-- ===== 0055_more_demo_articles_per_category.sql =====
-- 2 more demo articles per sub-category (see 0054). Additive and idempotent.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      ('vetements-femme-3','vetements-femme','Robe longue satinée - Rouge','فستان ساتان طويل - أحمر','Atelier Soleil',159.000,119.000,71.550,'https://images.pexels.com/photos/38962062/pexels-photo-38962062.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
      ('vetements-femme-4','vetements-femme','Ensemble soirée - Noir','طقم سهرة - أسود','Atelier Soleil',189.000,null,85.050,'https://images.pexels.com/photos/19152363/pexels-photo-19152363.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
      ('pantalons-jeans-femme-3','pantalons-jeans-femme','Jean taille haute - Bleu clair','جينز مرتفع الخصر - أزرق فاتح','Urban Lab',115.000,89.000,51.750,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
      ('pantalons-jeans-femme-4','pantalons-jeans-femme','Jean droit - Noir','جينز مستقيم - أسود','Urban Lab',105.000,null,47.250,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-femme-3','chaussures-femme','Baskets montantes - Blanc','حذاء رياضي عالي - أبيض','Urban Lab',155.000,119.000,69.750,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-femme-4','chaussures-femme','Baskets confort - Beige','حذاء رياضي مريح - بيج','Urban Lab',129.000,null,58.050,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
      ('montres-femme-3','montres-femme','Montre minimaliste - Argent','ساعة بسيطة - فضي','Chrono Tunis',169.000,129.000,76.050,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
      ('montres-femme-4','montres-femme','Montre cadran bleu','ساعة بميناء أزرق','Chrono Tunis',199.000,null,89.550,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
      ('sport-femme-3','sport-femme','Ensemble sport - Bleu','طقم رياضي - أزرق','Active Lab',119.000,89.000,53.550,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
      ('sport-femme-4','sport-femme','Legging seamless - Noir','ليجين بدون خياطة - أسود','Active Lab',59.000,null,26.550,'https://images.pexels.com/photos/8483347/pexels-photo-8483347.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('lingerie-3','lingerie','Soutien-gorge dentelle - Noir','صدرية دانتيل - أسود','Douceur',55.000,45.000,24.750,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('lingerie-4','lingerie','Ensemble lingerie - Blanc','طقم ملابس داخلية - أبيض','Douceur',95.000,null,42.750,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
      ('parfums-femme-3','parfums-femme','Eau de parfum Fleur - 30 ml','عطر الزهور - 30 مل','Maison Noura Beauté',99.000,79.000,44.550,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
      ('parfums-femme-4','parfums-femme','Eau de parfum Ambre - 75 ml','عطر العنبر - 75 مل','Maison Noura Beauté',179.000,null,80.550,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
      ('accessoires-femme-3','accessoires-femme','Sac bandoulière cuir - Marron','حقيبة جلد بحمالة - بني','Atelier Soleil',189.000,149.000,85.050,'https://images.pexels.com/photos/31450726/pexels-photo-31450726.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
      ('accessoires-femme-4','accessoires-femme','Sac à main structuré','حقيبة يد مهيكلة','Atelier Soleil',169.000,null,76.050,'https://images.pexels.com/photos/6650009/pexels-photo-6650009.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('vetements-homme-3','vetements-homme','Chemise lin - Écru','قميص كتان - عاجي','Urban Lab',99.000,79.000,44.550,'/demo/chemise-lin.jpg',false,34),
      ('vetements-homme-4','vetements-homme','Polo piqué - Blanc','بولو قطن - أبيض','Urban Lab',59.000,null,26.550,'/demo/tshirt-coton-bio.jpg',false,35),
      ('pantalons-jeans-homme-3','pantalons-jeans-homme','Jean slim - Noir','جينز سليم - أسود','Urban Lab',115.000,89.000,51.750,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
      ('pantalons-jeans-homme-4','pantalons-jeans-homme','Jean regular - Bleu','جينز عادي - أزرق','Urban Lab',99.000,null,44.550,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
      ('chaussures-homme-3','chaussures-homme','Mocassins cuir - Marron','موكاسان جلد - بني','Chrono Tunis',179.000,139.000,80.550,'https://images.pexels.com/photos/186035/pexels-photo-186035.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
      ('chaussures-homme-4','chaussures-homme','Chaussures de ville - Noir','حذاء رسمي - أسود','Chrono Tunis',199.000,null,89.550,'https://images.pexels.com/photos/7034913/pexels-photo-7034913.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('montres-homme-3','montres-homme','Montre automatique - Acier','ساعة أوتوماتيك - فولاذ','Chrono Tunis',329.000,259.000,148.050,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('montres-homme-4','montres-homme','Montre cadran bleu - Homme','ساعة بميناء أزرق - رجالي','Chrono Tunis',219.000,null,98.550,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
      ('sport-homme-3','sport-homme','Baskets training - Blanc','حذاء تدريب - أبيض','Active Lab',149.000,115.000,67.050,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
      ('sport-homme-4','sport-homme','Sweat sport zippé','سويت رياضي بسحاب','Active Lab',89.000,null,40.050,'/demo/sweat-capuche.jpg',false,39),
      ('parfums-homme-3','parfums-homme','Eau de parfum Cuir - 100 ml','عطر الجلد - 100 مل','Maison Noura Beauté',209.000,169.000,94.050,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
      ('parfums-homme-4','parfums-homme','Coffret parfum homme','علبة عطر رجالي','Maison Noura Beauté',159.000,null,71.550,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('accessoires-homme-3','accessoires-homme','Sac bandoulière homme','حقيبة كتف رجالية','Chrono Tunis',129.000,99.000,58.050,'https://images.pexels.com/photos/19354496/pexels-photo-19354496.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('accessoires-homme-4','accessoires-homme','Portefeuille cuir - Marron','محفظة جلد - بني','Chrono Tunis',69.000,null,31.050,'https://images.pexels.com/photos/34479698/pexels-photo-34479698.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
      ('vetements-enfants-3','vetements-enfants','Sweat enfant - Gris','سويت أطفال - رمادي','Petit Nuage',49.000,39.000,22.050,'https://images.pexels.com/photos/34043981/pexels-photo-34043981.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
      ('vetements-enfants-4','vetements-enfants','Tenue enfant - Denim','طقم أطفال - جينز','Petit Nuage',59.000,null,26.550,'https://images.pexels.com/photos/11764577/pexels-photo-11764577.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
      ('chaussures-enfants-3','chaussures-enfants','Baskets enfant - Bleu','حذاء رياضي للأطفال - أزرق','Petit Nuage',65.000,49.000,29.250,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
      ('chaussures-enfants-4','chaussures-enfants','Chaussures premiers pas','حذاء للخطوات الأولى','Petit Nuage',45.000,null,20.250,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('jouets-3','jouets','Jeu de blocs en bois','لعبة مكعبات خشبية','Petit Nuage',45.000,35.000,20.250,'https://images.pexels.com/photos/3662649/pexels-photo-3662649.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('jouets-4','jouets','Dinosaures en bois - Set','ديناصورات خشبية - مجموعة','Petit Nuage',39.000,null,17.550,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
      ('maquillage-3','maquillage','Palette neutre - 12 teintes','باليت ألوان محايدة - 12 لون','Maison Noura Beauté',59.000,45.000,26.550,'https://images.pexels.com/photos/4702570/pexels-photo-4702570.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
      ('maquillage-4','maquillage','Palette yeux - Rose','باليت عيون - وردي','Maison Noura Beauté',65.000,null,29.250,'https://images.pexels.com/photos/5403545/pexels-photo-5403545.jpeg?auto=compress&cs=tinysrgb&w=900',false,45),
      ('soins-visage-3','soins-visage','Crème de nuit - 50 ml','كريم ليلي - 50 مل','Maison Noura Beauté',69.000,55.000,31.050,'https://images.pexels.com/photos/5911992/pexels-photo-5911992.jpeg?auto=compress&cs=tinysrgb&w=900',false,45),
      ('soins-visage-4','soins-visage','Crème éclat - 30 ml','كريم الإشراق - 30 مل','Maison Noura Beauté',49.000,null,22.050,'https://images.pexels.com/photos/11423198/pexels-photo-11423198.jpeg?auto=compress&cs=tinysrgb&w=900',false,46),
      ('parfums-beaute-3','parfums-beaute','Eau de parfum Rose - 30 ml','عطر الورد - 30 مل','Maison Noura Beauté',99.000,79.000,44.550,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,46),
      ('parfums-beaute-4','parfums-beaute','Coffret cadeau parfum','علبة هدية عطر','Maison Noura Beauté',189.000,null,85.050,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,47),
      ('cheveux-3','cheveux','Shampoing réparateur','شامبو مصلح','Maison Noura Beauté',39.000,29.000,17.550,'https://images.pexels.com/photos/29611521/pexels-photo-29611521.jpeg?auto=compress&cs=tinysrgb&w=900',false,47),
      ('cheveux-4','cheveux','Soin cheveux - Coffret 3','عناية بالشعر - علبة 3','Maison Noura Beauté',89.000,null,40.050,'https://images.pexels.com/photos/17576517/pexels-photo-17576517.jpeg?auto=compress&cs=tinysrgb&w=900',false,48),
      ('cuisine-3','cuisine','Casseroles inox - Lot de 4','قدور ستانلس - 4 قطع','Maison Noura Maison',189.000,149.000,85.050,'https://images.pexels.com/photos/28726706/pexels-photo-28726706.jpeg?auto=compress&cs=tinysrgb&w=900',false,48),
      ('cuisine-4','cuisine','Set ustensiles de cuisine','طقم أدوات مطبخ','Maison Noura Maison',69.000,null,31.050,'https://images.pexels.com/photos/187083/pexels-photo-187083.jpeg?auto=compress&cs=tinysrgb&w=900',false,49),
      ('linge-de-lit-3','linge-de-lit','Parure de lit - Beige','طقم سرير - بيج','Maison Noura Maison',159.000,129.000,71.550,'https://images.pexels.com/photos/35747339/pexels-photo-35747339.jpeg?auto=compress&cs=tinysrgb&w=900',false,49),
      ('linge-de-lit-4','linge-de-lit','Drap-housse coton','ملاءة مطاطية قطن','Maison Noura Maison',79.000,null,35.550,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,50),
      ('decoration-3','decoration','Vases décoratifs - Lot de 3','مزهريات ديكور - 3 قطع','Maison Noura Maison',89.000,69.000,40.050,'https://images.pexels.com/photos/6580571/pexels-photo-6580571.jpeg?auto=compress&cs=tinysrgb&w=900',false,50),
      ('decoration-4','decoration','Étagère déco - Vase & plante','رف ديكور - مزهرية ونبتة','Maison Noura Maison',75.000,null,33.750,'https://images.pexels.com/photos/5598427/pexels-photo-5598427.jpeg?auto=compress&cs=tinysrgb&w=900',false,51),
      ('salle-de-bain-3','salle-de-bain','Serviettes éponge - Blanc','مناشف قطنية - أبيض','Maison Noura Maison',69.000,55.000,31.050,'https://images.pexels.com/photos/3610006/pexels-photo-3610006.jpeg?auto=compress&cs=tinysrgb&w=900',false,51),
      ('salle-de-bain-4','salle-de-bain','Linge de bain - Lot de 4','مناشف حمام - 4 قطع','Maison Noura Maison',99.000,null,44.550,'https://images.pexels.com/photos/4404973/pexels-photo-4404973.jpeg?auto=compress&cs=tinysrgb&w=900',false,52)
    ) as t(slug, cat_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.cat_slug;
    continue when v_cat is null;
    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar, brand, price, promo_price, status, has_variants, is_featured, published_at)
    values (v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now() - ((random() * 90)::int || ' days')::interval)
    on conflict (id) do nothing;
    insert into public.product_private (product_id, purchase_price, internal_notes) values (v_pid, r.cost, 'Article de démonstration') on conflict (product_id) do nothing;
    insert into public.product_images (id, product_id, url, alt, position) values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0) on conflict (id) do nothing;
    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1) on conflict (id) do nothing;
    if not exists (select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial') then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;

-- ===== 0056_five_more_demo_articles_per_category.sql =====
-- 5 more demo articles per sub-category (see 0054/0055). Additive and idempotent.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
('vetements-femme-5','vetements-femme','Robe d''été - Blanc','فستان صيفي - أبيض','Atelier Soleil',82.000,66.000,36.900,'https://images.pexels.com/photos/30381007/pexels-photo-30381007.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('vetements-femme-6','vetements-femme','Blouse fluide - Rouge','بلوزة انسيابية - أحمر','Atelier Soleil',89.000,null,40.050,'https://images.pexels.com/photos/9837257/pexels-photo-9837257.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('vetements-femme-7','vetements-femme','Ensemble chic - Rose','طقم أنيق - وردي','Atelier Soleil',96.000,77.000,43.200,'https://images.pexels.com/photos/8593796/pexels-photo-8593796.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('vetements-femme-8','vetements-femme','Robe d''été - Beige','فستان صيفي - بيج','Atelier Soleil',103.000,null,46.350,'https://images.pexels.com/photos/17384016/pexels-photo-17384016.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('vetements-femme-9','vetements-femme','Blouse fluide - Vert','بلوزة انسيابية - أخضر','Atelier Soleil',110.000,88.000,49.500,'https://images.pexels.com/photos/18583742/pexels-photo-18583742.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('pantalons-jeans-femme-5','pantalons-jeans-femme','Pantalon tailleur - Beige','بنطلون رسمي - بيج','Urban Lab',95.000,76.000,42.750,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('pantalons-jeans-femme-6','pantalons-jeans-femme','Jean évasé - Vert','جينز واسع - أخضر','Urban Lab',102.000,null,45.900,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('pantalons-jeans-femme-7','pantalons-jeans-femme','Pantalon cargo - Noir','بنطلون كارغو - أسود','Urban Lab',109.000,87.000,49.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('pantalons-jeans-femme-8','pantalons-jeans-femme','Pantalon tailleur - Bleu','بنطلون رسمي - أزرق','Urban Lab',116.000,null,52.200,'https://images.pexels.com/photos/11992684/pexels-photo-11992684.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('pantalons-jeans-femme-9','pantalons-jeans-femme','Jean évasé - Gris','جينز واسع - رمادي','Urban Lab',123.000,98.000,55.350,'https://images.pexels.com/photos/1980103/pexels-photo-1980103.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('chaussures-femme-5','chaussures-femme','Escarpins - Bleu','حذاء بكعب - أزرق','Urban Lab',108.000,86.000,48.600,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('chaussures-femme-6','chaussures-femme','Baskets - Gris','حذاء رياضي - رمادي','Urban Lab',115.000,null,51.750,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('chaussures-femme-7','chaussures-femme','Sandales - Blanc','صندل - أبيض','Urban Lab',122.000,98.000,54.900,'https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('chaussures-femme-8','chaussures-femme','Escarpins - Rouge','حذاء بكعب - أحمر','Urban Lab',129.000,null,58.050,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('chaussures-femme-9','chaussures-femme','Baskets - Rose','حذاء رياضي - وردي','Urban Lab',101.000,81.000,45.450,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('montres-femme-5','montres-femme','Montre élégante - Rouge','ساعة أنيقة - أحمر','Chrono Tunis',161.000,129.000,72.450,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('montres-femme-6','montres-femme','Montre bracelet - Rose','ساعة بسوار - وردي','Chrono Tunis',168.000,null,75.600,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('montres-femme-7','montres-femme','Montre cadran rond - Beige','ساعة بميناء دائري - بيج','Chrono Tunis',175.000,140.000,78.750,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('montres-femme-8','montres-femme','Montre élégante - Vert','ساعة أنيقة - أخضر','Chrono Tunis',182.000,null,81.900,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('montres-femme-9','montres-femme','Montre bracelet - Noir','ساعة بسوار - أسود','Chrono Tunis',154.000,123.000,69.300,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('sport-femme-5','sport-femme','Legging - Vert','ليجين - أخضر','Active Lab',64.000,51.000,28.800,'https://images.pexels.com/photos/8483347/pexels-photo-8483347.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('sport-femme-6','sport-femme','Brassière - Noir','صدرية رياضية - أسود','Active Lab',71.000,null,31.950,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('sport-femme-7','sport-femme','Ensemble yoga - Bleu','طقم يوغا - أزرق','Active Lab',78.000,62.000,35.100,'https://images.pexels.com/photos/8483347/pexels-photo-8483347.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('sport-femme-8','sport-femme','Legging - Gris','ليجين - رمادي','Active Lab',50.000,null,22.500,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('sport-femme-9','sport-femme','Brassière - Blanc','صدرية رياضية - أبيض','Active Lab',57.000,46.000,25.650,'https://images.pexels.com/photos/8483347/pexels-photo-8483347.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('lingerie-5','lingerie','Ensemble dentelle - Gris','طقم دانتيل - رمادي','Douceur',77.000,62.000,34.650,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('lingerie-6','lingerie','Soutien-gorge - Blanc','صدرية - أبيض','Douceur',84.000,null,37.800,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('lingerie-7','lingerie','Nuisette - Rouge','قميص نوم - أحمر','Douceur',91.000,73.000,40.950,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('lingerie-8','lingerie','Ensemble dentelle - Rose','طقم دانتيل - وردي','Douceur',63.000,null,28.350,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('lingerie-9','lingerie','Soutien-gorge - Beige','صدرية - بيج','Douceur',70.000,56.000,31.500,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('parfums-femme-5','parfums-femme','Eau de parfum - Édition 1','عطر - إصدار 1','Maison Noura Beauté',110.000,88.000,49.500,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('parfums-femme-6','parfums-femme','Brume parfumée - Édition 2','بخاخ معطر - إصدار 2','Maison Noura Beauté',117.000,null,52.650,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('parfums-femme-7','parfums-femme','Coffret parfum - Édition 3','علبة عطر - إصدار 3','Maison Noura Beauté',89.000,71.000,40.050,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('parfums-femme-8','parfums-femme','Eau de parfum - Édition 4','عطر - إصدار 4','Maison Noura Beauté',96.000,null,43.200,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('parfums-femme-9','parfums-femme','Brume parfumée - Édition 5','بخاخ معطر - إصدار 5','Maison Noura Beauté',103.000,82.000,46.350,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('accessoires-femme-5','accessoires-femme','Sac à main - Noir','حقيبة يد - أسود','Atelier Soleil',73.000,58.000,32.850,'https://images.pexels.com/photos/6650009/pexels-photo-6650009.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('accessoires-femme-6','accessoires-femme','Écharpe - Bleu','وشاح - أزرق','Atelier Soleil',80.000,null,36.000,'https://images.pexels.com/photos/4339598/pexels-photo-4339598.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('accessoires-femme-7','accessoires-femme','Lunettes de soleil - Gris','نظارات شمسية - رمادي','Atelier Soleil',52.000,42.000,23.400,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('accessoires-femme-8','accessoires-femme','Sac à main - Blanc','حقيبة يد - أبيض','Atelier Soleil',59.000,null,26.550,'https://images.pexels.com/photos/167703/pexels-photo-167703.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('accessoires-femme-9','accessoires-femme','Écharpe - Rouge','وشاح - أحمر','Atelier Soleil',66.000,53.000,29.700,'https://images.pexels.com/photos/31450726/pexels-photo-31450726.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('vetements-homme-5','vetements-homme','Chemise - Blanc','قميص - أبيض','Urban Lab',96.000,77.000,43.200,'https://images.pexels.com/photos/8576082/pexels-photo-8576082.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('vetements-homme-6','vetements-homme','Veste - Rouge','جاكيت - أحمر','Urban Lab',103.000,null,46.350,'https://images.pexels.com/photos/34966923/pexels-photo-34966923.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('vetements-homme-7','vetements-homme','Hoodie - Rose','هودي - وردي','Urban Lab',75.000,60.000,33.750,'https://images.pexels.com/photos/19220632/pexels-photo-19220632.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('vetements-homme-8','vetements-homme','Chemise - Beige','قميص - بيج','Urban Lab',82.000,null,36.900,'https://images.pexels.com/photos/7741187/pexels-photo-7741187.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('vetements-homme-9','vetements-homme','Veste - Vert','جاكيت - أخضر','Urban Lab',89.000,71.000,40.050,'https://images.pexels.com/photos/7026775/pexels-photo-7026775.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('pantalons-jeans-homme-5','pantalons-jeans-homme','Jean slim - Beige','جينز سليم - بيج','Urban Lab',119.000,95.000,53.550,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('pantalons-jeans-homme-6','pantalons-jeans-homme','Pantalon chino - Vert','بنطلون شينو - أخضر','Urban Lab',91.000,null,40.950,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('pantalons-jeans-homme-7','pantalons-jeans-homme','Jogging - Noir','بنطلون رياضي - أسود','Urban Lab',98.000,78.000,44.100,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('pantalons-jeans-homme-8','pantalons-jeans-homme','Jean slim - Bleu','جينز سليم - أزرق','Urban Lab',105.000,null,47.250,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('pantalons-jeans-homme-9','pantalons-jeans-homme','Pantalon chino - Gris','بنطلون شينو - رمادي','Urban Lab',112.000,90.000,50.400,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('chaussures-homme-5','chaussures-homme','Mocassins - Bleu','موكاسان - أزرق','Chrono Tunis',152.000,122.000,68.400,'https://images.pexels.com/photos/186035/pexels-photo-186035.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('chaussures-homme-6','chaussures-homme','Baskets - Gris','حذاء رياضي - رمادي','Chrono Tunis',124.000,null,55.800,'https://images.pexels.com/photos/7034913/pexels-photo-7034913.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('chaussures-homme-7','chaussures-homme','Chaussures de ville - Blanc','حذاء رسمي - أبيض','Chrono Tunis',131.000,105.000,58.950,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('chaussures-homme-8','chaussures-homme','Mocassins - Rouge','موكاسان - أحمر','Chrono Tunis',138.000,null,62.100,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('chaussures-homme-9','chaussures-homme','Baskets - Rose','حذاء رياضي - وردي','Chrono Tunis',145.000,116.000,65.250,'https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('montres-homme-5','montres-homme','Chronographe - Rouge','كرونوغراف - أحمر','Chrono Tunis',180.000,144.000,81.000,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('montres-homme-6','montres-homme','Montre sport - Rose','ساعة رياضية - وردي','Chrono Tunis',187.000,null,84.150,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('montres-homme-7','montres-homme','Montre classique - Beige','ساعة كلاسيكية - بيج','Chrono Tunis',194.000,155.000,87.300,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('montres-homme-8','montres-homme','Chronographe - Vert','كرونوغراف - أخضر','Chrono Tunis',201.000,null,90.450,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('montres-homme-9','montres-homme','Montre sport - Noir','ساعة رياضية - أسود','Chrono Tunis',208.000,166.000,93.600,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('sport-homme-5','sport-homme','Baskets running - Vert','حذاء جري - أخضر','Active Lab',53.000,42.000,23.850,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('sport-homme-6','sport-homme','T-shirt training - Noir','تيشرت تدريب - أسود','Active Lab',60.000,null,27.000,'https://images.pexels.com/photos/19220632/pexels-photo-19220632.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('sport-homme-7','sport-homme','Short sport - Bleu','شورت رياضي - أزرق','Active Lab',67.000,54.000,30.150,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('sport-homme-8','sport-homme','Baskets running - Gris','حذاء جري - رمادي','Active Lab',74.000,null,33.300,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('sport-homme-9','sport-homme','T-shirt training - Blanc','تيشرت تدريب - أبيض','Active Lab',81.000,65.000,36.450,'https://images.pexels.com/photos/19220632/pexels-photo-19220632.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('parfums-homme-5','parfums-homme','Eau de parfum Bois - Édition 1','عطر الخشب - إصدار 1','Maison Noura Beauté',106.000,85.000,47.700,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('parfums-homme-6','parfums-homme','Eau de toilette - Édition 2','ماء تواليت - إصدار 2','Maison Noura Beauté',113.000,null,50.850,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('parfums-homme-7','parfums-homme','Coffret parfum - Édition 3','علبة عطر - إصدار 3','Maison Noura Beauté',120.000,96.000,54.000,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('parfums-homme-8','parfums-homme','Eau de parfum Bois - Édition 4','عطر الخشب - إصدار 4','Maison Noura Beauté',127.000,null,57.150,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('parfums-homme-9','parfums-homme','Eau de toilette - Édition 5','ماء تواليت - إصدار 5','Maison Noura Beauté',99.000,79.000,44.550,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('accessoires-homme-5','accessoires-homme','Ceinture - Rose','حزام - وردي','Chrono Tunis',59.000,47.000,26.550,'https://images.pexels.com/photos/167703/pexels-photo-167703.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('accessoires-homme-6','accessoires-homme','Portefeuille - Beige','محفظة - بيج','Chrono Tunis',66.000,null,29.700,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('accessoires-homme-7','accessoires-homme','Sac bandoulière - Vert','حقيبة كتف - أخضر','Chrono Tunis',73.000,58.000,32.850,'https://images.pexels.com/photos/34479698/pexels-photo-34479698.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('accessoires-homme-8','accessoires-homme','Ceinture - Noir','حزام - أسود','Chrono Tunis',80.000,null,36.000,'https://images.pexels.com/photos/19354496/pexels-photo-19354496.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('accessoires-homme-9','accessoires-homme','Portefeuille - Bleu','محفظة - أزرق','Chrono Tunis',52.000,42.000,23.400,'https://images.pexels.com/photos/167703/pexels-photo-167703.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('vetements-enfants-5','vetements-enfants','Ensemble enfant - Noir','طقم أطفال - أسود','Petit Nuage',52.000,42.000,23.400,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('vetements-enfants-6','vetements-enfants','T-shirt enfant - Bleu','تيشرت أطفال - أزرق','Petit Nuage',59.000,null,26.550,'https://images.pexels.com/photos/34043981/pexels-photo-34043981.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('vetements-enfants-7','vetements-enfants','Robe fillette - Gris','فستان بنات - رمادي','Petit Nuage',66.000,53.000,29.700,'https://images.pexels.com/photos/11764577/pexels-photo-11764577.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('vetements-enfants-8','vetements-enfants','Ensemble enfant - Blanc','طقم أطفال - أبيض','Petit Nuage',73.000,null,32.850,'https://images.pexels.com/photos/20842700/pexels-photo-20842700.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('vetements-enfants-9','vetements-enfants','T-shirt enfant - Rouge','تيشرت أطفال - أحمر','Petit Nuage',45.000,36.000,20.250,'https://images.pexels.com/photos/6261877/pexels-photo-6261877.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('chaussures-enfants-5','chaussures-enfants','Baskets enfant - Blanc','حذاء رياضي للأطفال - أبيض','Petit Nuage',65.000,52.000,29.250,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('chaussures-enfants-6','chaussures-enfants','Sandales enfant - Rouge','صندل للأطفال - أحمر','Petit Nuage',72.000,null,32.400,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('chaussures-enfants-7','chaussures-enfants','Bottines enfant - Rose','بوط للأطفال - وردي','Petit Nuage',79.000,63.000,35.550,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('chaussures-enfants-8','chaussures-enfants','Baskets enfant - Beige','حذاء رياضي للأطفال - بيج','Petit Nuage',51.000,null,22.950,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('chaussures-enfants-9','chaussures-enfants','Sandales enfant - Vert','صندل للأطفال - أخضر','Petit Nuage',58.000,46.000,26.100,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('jouets-5','jouets','Jeu en bois - Édition 1','لعبة خشبية - إصدار 1','Petit Nuage',48.000,38.000,21.600,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('jouets-6','jouets','Blocs de construction - Édition 2','مكعبات بناء - إصدار 2','Petit Nuage',55.000,null,24.750,'https://images.pexels.com/photos/3662667/pexels-photo-3662667.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('jouets-7','jouets','Puzzle - Édition 3','أحجية - إصدار 3','Petit Nuage',62.000,50.000,27.900,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('jouets-8','jouets','Jeu en bois - Édition 4','لعبة خشبية - إصدار 4','Petit Nuage',34.000,null,15.300,'https://images.pexels.com/photos/3662649/pexels-photo-3662649.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('jouets-9','jouets','Blocs de construction - Édition 5','مكعبات بناء - إصدار 5','Petit Nuage',41.000,33.000,18.450,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('maquillage-5','maquillage','Palette - Édition 1','باليت ألوان - إصدار 1','Maison Noura Beauté',57.000,46.000,25.650,'https://images.pexels.com/photos/1339340/pexels-photo-1339340.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('maquillage-6','maquillage','Rouge à lèvres - Édition 2','أحمر شفاه - إصدار 2','Maison Noura Beauté',64.000,null,28.800,'https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('maquillage-7','maquillage','Fond de teint - Édition 3','كريم أساس - إصدار 3','Maison Noura Beauté',36.000,29.000,16.200,'https://images.pexels.com/photos/4702570/pexels-photo-4702570.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('maquillage-8','maquillage','Palette - Édition 4','باليت ألوان - إصدار 4','Maison Noura Beauté',43.000,null,19.350,'https://images.pexels.com/photos/5403545/pexels-photo-5403545.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('maquillage-9','maquillage','Rouge à lèvres - Édition 5','أحمر شفاه - إصدار 5','Maison Noura Beauté',50.000,40.000,22.500,'https://images.pexels.com/photos/1339340/pexels-photo-1339340.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('soins-visage-5','soins-visage','Sérum - Édition 1','سيروم - إصدار 1','Maison Noura Beauté',70.000,56.000,31.500,'https://images.pexels.com/photos/35274769/pexels-photo-35274769.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('soins-visage-6','soins-visage','Crème - Édition 2','كريم - إصدار 2','Maison Noura Beauté',77.000,null,34.650,'https://images.pexels.com/photos/4841335/pexels-photo-4841335.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('soins-visage-7','soins-visage','Masque - Édition 3','ماسك - إصدار 3','Maison Noura Beauté',49.000,39.000,22.050,'https://images.pexels.com/photos/36105957/pexels-photo-36105957.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('soins-visage-8','soins-visage','Sérum - Édition 4','سيروم - إصدار 4','Maison Noura Beauté',56.000,null,25.200,'https://images.pexels.com/photos/27349054/pexels-photo-27349054.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('soins-visage-9','soins-visage','Crème - Édition 5','كريم - إصدار 5','Maison Noura Beauté',63.000,50.000,28.350,'https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('parfums-beaute-5','parfums-beaute','Coffret parfum - Édition 1','علبة عطر - إصدار 1','Maison Noura Beauté',107.000,86.000,48.150,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('parfums-beaute-6','parfums-beaute','Brume - Édition 2','بخاخ معطر - إصدار 2','Maison Noura Beauté',79.000,null,35.550,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('parfums-beaute-7','parfums-beaute','Eau de parfum - Édition 3','عطر - إصدار 3','Maison Noura Beauté',86.000,69.000,38.700,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('parfums-beaute-8','parfums-beaute','Coffret parfum - Édition 4','علبة عطر - إصدار 4','Maison Noura Beauté',93.000,null,41.850,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('parfums-beaute-9','parfums-beaute','Brume - Édition 5','بخاخ معطر - إصدار 5','Maison Noura Beauté',100.000,80.000,45.000,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('cheveux-5','cheveux','Shampoing - Édition 1','شامبو - إصدار 1','Maison Noura Beauté',60.000,48.000,27.000,'https://images.pexels.com/photos/29611521/pexels-photo-29611521.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('cheveux-6','cheveux','Après-shampoing - Édition 2','بلسم - إصدار 2','Maison Noura Beauté',32.000,null,14.400,'https://images.pexels.com/photos/17576517/pexels-photo-17576517.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('cheveux-7','cheveux','Masque capillaire - Édition 3','ماسك شعر - إصدار 3','Maison Noura Beauté',39.000,31.000,17.550,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('cheveux-8','cheveux','Shampoing - Édition 4','شامبو - إصدار 4','Maison Noura Beauté',46.000,null,20.700,'https://images.pexels.com/photos/29611521/pexels-photo-29611521.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('cheveux-9','cheveux','Après-shampoing - Édition 5','بلسم - إصدار 5','Maison Noura Beauté',53.000,42.000,23.850,'https://images.pexels.com/photos/17576517/pexels-photo-17576517.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('cuisine-5','cuisine','Casserole - Édition 1','قدر - إصدار 1','Maison Noura Maison',103.000,82.000,46.350,'https://images.pexels.com/photos/5782042/pexels-photo-5782042.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('cuisine-6','cuisine','Poêle - Édition 2','مقلاة - إصدار 2','Maison Noura Maison',75.000,null,33.750,'https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('cuisine-7','cuisine','Set ustensiles - Édition 3','طقم أدوات - إصدار 3','Maison Noura Maison',82.000,66.000,36.900,'https://images.pexels.com/photos/28726706/pexels-photo-28726706.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('cuisine-8','cuisine','Casserole - Édition 4','قدر - إصدار 4','Maison Noura Maison',89.000,null,40.050,'https://images.pexels.com/photos/187083/pexels-photo-187083.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('cuisine-9','cuisine','Poêle - Édition 5','مقلاة - إصدار 5','Maison Noura Maison',96.000,77.000,43.200,'https://images.pexels.com/photos/5782042/pexels-photo-5782042.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('linge-de-lit-5','linge-de-lit','Parure de lit - Noir','طقم سرير - أسود','Maison Noura Maison',101.000,81.000,45.450,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('linge-de-lit-6','linge-de-lit','Housse de couette - Bleu','غطاء لحاف - أزرق','Maison Noura Maison',108.000,null,48.600,'https://images.pexels.com/photos/35747339/pexels-photo-35747339.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('linge-de-lit-7','linge-de-lit','Drap - Gris','ملاءة - رمادي','Maison Noura Maison',115.000,92.000,51.750,'https://images.pexels.com/photos/6636262/pexels-photo-6636262.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('linge-de-lit-8','linge-de-lit','Parure de lit - Blanc','طقم سرير - أبيض','Maison Noura Maison',122.000,null,54.900,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('linge-de-lit-9','linge-de-lit','Housse de couette - Rouge','غطاء لحاف - أحمر','Maison Noura Maison',129.000,103.000,58.050,'https://images.pexels.com/photos/35747339/pexels-photo-35747339.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('decoration-5','decoration','Vase - Édition 1','مزهرية - إصدار 1','Maison Noura Maison',44.000,35.000,19.800,'https://images.pexels.com/photos/6580571/pexels-photo-6580571.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('decoration-6','decoration','Coussin - Édition 2','وسادة - إصدار 2','Maison Noura Maison',51.000,null,22.950,'https://images.pexels.com/photos/5598427/pexels-photo-5598427.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('decoration-7','decoration','Décoration murale - Édition 3','ديكور جداري - إصدار 3','Maison Noura Maison',58.000,46.000,26.100,'https://images.pexels.com/photos/20152643/pexels-photo-20152643.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('decoration-8','decoration','Vase - Édition 4','مزهرية - إصدار 4','Maison Noura Maison',65.000,null,29.250,'https://images.pexels.com/photos/39590354/pexels-photo-39590354.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('decoration-9','decoration','Coussin - Édition 5','وسادة - إصدار 5','Maison Noura Maison',72.000,58.000,32.400,'https://images.pexels.com/photos/38800611/pexels-photo-38800611.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('salle-de-bain-5','salle-de-bain','Serviettes - Édition 1','مناشف - إصدار 1','Maison Noura Maison',57.000,46.000,25.650,'https://images.pexels.com/photos/4404973/pexels-photo-4404973.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('salle-de-bain-6','salle-de-bain','Tapis de bain - Édition 2','سجادة حمام - إصدار 2','Maison Noura Maison',64.000,null,28.800,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('salle-de-bain-7','salle-de-bain','Peignoir - Édition 3','روب حمام - إصدار 3','Maison Noura Maison',71.000,57.000,31.950,'https://images.pexels.com/photos/3610006/pexels-photo-3610006.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('salle-de-bain-8','salle-de-bain','Serviettes - Édition 4','مناشف - إصدار 4','Maison Noura Maison',78.000,null,35.100,'https://images.pexels.com/photos/4404973/pexels-photo-4404973.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('salle-de-bain-9','salle-de-bain','Tapis de bain - Édition 5','سجادة حمام - إصدار 5','Maison Noura Maison',50.000,40.000,22.500,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',false,41)
    ) as t(slug, cat_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.cat_slug;
    continue when v_cat is null;
    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar, brand, price, promo_price, status, has_variants, is_featured, published_at)
    values (v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now() - ((random() * 90)::int || ' days')::interval)
    on conflict (id) do nothing;
    insert into public.product_private (product_id, purchase_price, internal_notes) values (v_pid, r.cost, 'Article de démonstration') on conflict (product_id) do nothing;
    insert into public.product_images (id, product_id, url, alt, position) values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0) on conflict (id) do nothing;
    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1) on conflict (id) do nothing;
    if not exists (select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial') then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;

-- ===== 0057_search_products_brand_sale_filters.sql =====
-- Brand and on-sale filters for the storefront listing (category page filter modal).
-- Adds two optional parameters; existing callers keep working through the defaults.
drop function if exists public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric);

create or replace function public.search_products(
  _q text default null,
  _category_id uuid default null,
  _filters jsonb default '{}'::jsonb,
  _sort text default 'relevance',
  _limit int default 24,
  _offset int default 0,
  _min_price numeric default null,
  _max_price numeric default null,
  _brands text[] default null,
  _on_sale boolean default false
) returns table (product_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  with recursive category_tree as (
    select c.id
    from public.categories c
    where c.id = _category_id
    union all
    select c.id
    from public.categories c
    join category_tree t on c.parent_id = t.id
  ),
  base as (
    select
      p.id,
      p.category_id,
      p.name_fr,
      p.name_ar,
      p.sku,
      p.brand,
      p.price,
      p.promo_price,
      p.is_featured,
      p.rating_avg,
      p.rating_count,
      p.created_at,
      coalesce(p.published_at, p.created_at) as listed_at,
      coalesce(vp.min_variant_price, coalesce(p.promo_price, p.price)) as effective_price,
      coalesce(sold.total, 0)::bigint as sold,
      lower(btrim(coalesce(_q, ''))) as q_key,
      case
        when coalesce(nullif(btrim(_sort), ''), 'relevance') in
             ('relevance', 'new', 'price_asc', 'price_desc', 'popular', 'rating')
          then coalesce(nullif(btrim(_sort), ''), 'relevance')
        else 'relevance'
      end as sort_key
    from public.products p
    left join lateral (
      select min(coalesce(v.promo_price, v.price)) as min_variant_price
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ) vp on true
    left join lateral (
      select sum(oi.quantity) as total
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p.id
        and o.status not in ('cancelled', 'returned')
    ) sold on true
    where p.status = 'published'
      and (p.seller_id is null or exists (
        select 1 from public.seller_profiles sp
        where sp.id = p.seller_id and sp.status = 'approved'
      ))
  ),
  matched as (
    select b.*
    from base b
    where (_category_id is null or b.category_id in (select id from category_tree))
      and (
        b.q_key = ''
        or position(b.q_key in lower(b.name_fr)) > 0
        or position(b.q_key in lower(coalesce(b.name_ar, ''))) > 0
        or position(b.q_key in lower(b.sku)) > 0
        or position(b.q_key in lower(coalesce(b.brand, ''))) > 0
      )
      and (_min_price is null or b.effective_price >= _min_price)
      and (_max_price is null or b.effective_price <= _max_price)
      and (_brands is null or cardinality(_brands) = 0 or b.brand = any(_brands))
      and (not coalesce(_on_sale, false) or (b.promo_price is not null and b.promo_price < b.price))
      and not exists (
        select 1
        from jsonb_each(
          case
            when jsonb_typeof(coalesce(_filters, '{}'::jsonb)) = 'object'
              then coalesce(_filters, '{}'::jsonb)
            else '{}'::jsonb
          end
        ) f
        where jsonb_typeof(f.value) = 'array'
          and jsonb_array_length(f.value) > 0
          and not exists (
            select 1
            from public.product_attribute_values pav
            where pav.product_id = b.id
              and pav.attribute_id::text = f.key
              and pav.option_id::text in (select jsonb_array_elements_text(f.value))
            union all
            select 1
            from public.variant_attribute_values vav
            join public.product_variants pv on pv.id = vav.variant_id
            where pv.product_id = b.id
              and pv.is_active
              and vav.attribute_id::text = f.key
              and vav.option_id::text in (select jsonb_array_elements_text(f.value))
          )
      )
  ),
  ranked as (
    select
      m.*,
      count(*) over () as total,
      case
        when m.q_key = '' then 0
        when lower(m.name_fr) = m.q_key
          or lower(coalesce(m.name_ar, '')) = m.q_key
          or lower(m.sku) = m.q_key then 0
        when starts_with(lower(m.name_fr), m.q_key)
          or starts_with(lower(coalesce(m.name_ar, '')), m.q_key) then 1
        when starts_with(lower(coalesce(m.brand, '')), m.q_key) then 2
        else 3
      end as match_rank
    from matched m
  )
  select r.id as product_id, r.total
  from ranked r
  order by
    case when r.sort_key = 'relevance' then r.match_rank end asc nulls last,
    case when r.sort_key = 'new' then r.listed_at end desc nulls last,
    case when r.sort_key = 'price_asc' then r.effective_price end asc nulls last,
    case when r.sort_key = 'price_desc' then r.effective_price end desc nulls last,
    case when r.sort_key = 'popular' then r.sold end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_avg end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_count end desc nulls last,
    r.is_featured desc,
    r.listed_at desc nulls last,
    r.created_at desc,
    r.id asc
  limit least(greatest(coalesce(_limit, 24), 0), 500)
  offset greatest(coalesce(_offset, 0), 0)
$$;
revoke all on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean) from public, anon;
grant execute on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean) to anon, authenticated;

-- ===== 0058_six_more_demo_articles_per_category.sql =====
-- 6 more demo articles per sub-category (see 0054-0056). Additive and idempotent.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
('vetements-femme-10','vetements-femme','Robe midi - Bleu','فستان ميدي - أزرق','Atelier Soleil',84.000,null,37.800,'https://images.pexels.com/photos/30381007/pexels-photo-30381007.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('vetements-femme-11','vetements-femme','Chemisier - Noir','بلوزة - أسود','Atelier Soleil',93.000,null,41.850,'https://images.pexels.com/photos/8593796/pexels-photo-8593796.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('vetements-femme-12','vetements-femme','Cardigan - Vert','كارديغان - أخضر','Atelier Soleil',102.000,82.000,45.900,'https://images.pexels.com/photos/18583742/pexels-photo-18583742.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('vetements-femme-13','vetements-femme','Veste tailleur - Beige','جاكيت رسمي - بيج','Atelier Soleil',111.000,null,49.950,'https://images.pexels.com/photos/26934505/pexels-photo-26934505.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('vetements-femme-14','vetements-femme','Manteau - Rose','معطف - وردي','Atelier Soleil',80.000,null,36.000,'https://images.pexels.com/photos/1980103/pexels-photo-1980103.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('vetements-femme-15','vetements-femme','Robe midi - Rouge','فستان ميدي - أحمر','Atelier Soleil',89.000,71.000,40.050,'https://images.pexels.com/photos/16654251/pexels-photo-16654251.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('pantalons-jeans-femme-10','pantalons-jeans-femme','Jean skinny - Gris','جينز ضيق - رمادي','Urban Lab',99.000,null,44.550,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('pantalons-jeans-femme-11','pantalons-jeans-femme','Pantalon palazzo - Bleu','بنطلون بالازو - أزرق','Urban Lab',108.000,86.000,48.600,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('pantalons-jeans-femme-12','pantalons-jeans-femme','Short en jean - Noir','شورت جينز - أسود','Urban Lab',117.000,null,52.650,'https://images.pexels.com/photos/11992684/pexels-photo-11992684.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('pantalons-jeans-femme-13','pantalons-jeans-femme','Pantalon simili cuir - Vert','بنطلون جلد - أخضر','Urban Lab',126.000,null,56.700,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('pantalons-jeans-femme-14','pantalons-jeans-femme','Jupe en jean - Beige','تنورة جينز - بيج','Urban Lab',95.000,76.000,42.750,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('pantalons-jeans-femme-15','pantalons-jeans-femme','Jean skinny - Rose','جينز ضيق - وردي','Urban Lab',104.000,null,46.800,'https://images.pexels.com/photos/11992684/pexels-photo-11992684.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('chaussures-femme-10','chaussures-femme','Sandales - Blanc','صندل - أبيض','Urban Lab',114.000,91.000,51.300,'https://images.pexels.com/photos/26925256/pexels-photo-26925256.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('chaussures-femme-11','chaussures-femme','Bottines - Gris','بوت - رمادي','Urban Lab',123.000,null,55.350,'https://images.pexels.com/photos/8528926/pexels-photo-8528926.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('chaussures-femme-12','chaussures-femme','Ballerines - Bleu','حذاء باليرين - أزرق','Urban Lab',132.000,null,59.400,'https://images.pexels.com/photos/27608947/pexels-photo-27608947.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('chaussures-femme-13','chaussures-femme','Escarpins - Noir','حذاء بكعب - أسود','Urban Lab',101.000,81.000,45.450,'https://images.pexels.com/photos/27274312/pexels-photo-27274312.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('chaussures-femme-14','chaussures-femme','Mules - Vert','ميول - أخضر','Urban Lab',110.000,null,49.500,'https://images.pexels.com/photos/5255006/pexels-photo-5255006.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('chaussures-femme-15','chaussures-femme','Sandales - Beige','صندل - بيج','Urban Lab',119.000,null,53.550,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('montres-femme-10','montres-femme','Montre dorée - Rouge','ساعة ذهبية - أحمر','Chrono Tunis',169.000,null,76.050,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('montres-femme-11','montres-femme','Montre bracelet fin - Blanc','ساعة بسوار رفيع - أبيض','Chrono Tunis',178.000,null,80.100,'https://images.pexels.com/photos/12194316/pexels-photo-12194316.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('montres-femme-12','montres-femme','Montre fashion - Gris','ساعة عصرية - رمادي','Chrono Tunis',187.000,150.000,84.150,'https://images.pexels.com/photos/8183950/pexels-photo-8183950.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('montres-femme-13','montres-femme','Coffret montre - Bleu','علبة ساعة - أزرق','Chrono Tunis',156.000,null,70.200,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('montres-femme-14','montres-femme','Montre mini - Noir','ساعة صغيرة - أسود','Chrono Tunis',165.000,null,74.250,'https://images.pexels.com/photos/12194316/pexels-photo-12194316.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('montres-femme-15','montres-femme','Montre dorée - Vert','ساعة ذهبية - أخضر','Chrono Tunis',174.000,139.000,78.300,'https://images.pexels.com/photos/8183950/pexels-photo-8183950.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('sport-femme-10','sport-femme','Legging - Rose','ليجين - وردي','Active Lab',74.000,null,33.300,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('sport-femme-11','sport-femme','Brassière - Rouge','صدرية رياضية - أحمر','Active Lab',83.000,66.000,37.350,'https://images.pexels.com/photos/1456705/pexels-photo-1456705.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('sport-femme-12','sport-femme','Veste de sport - Blanc','جاكيت رياضي - أبيض','Active Lab',52.000,null,23.400,'https://images.pexels.com/photos/1027130/pexels-photo-1027130.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('sport-femme-13','sport-femme','Baskets training - Gris','حذاء تدريب - رمادي','Active Lab',61.000,null,27.450,'https://images.pexels.com/photos/8483347/pexels-photo-8483347.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('sport-femme-14','sport-femme','Short de sport - Bleu','شورت رياضي - أزرق','Active Lab',70.000,56.000,31.500,'https://images.pexels.com/photos/10257963/pexels-photo-10257963.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('sport-femme-15','sport-femme','Legging - Noir','ليجين - أسود','Active Lab',79.000,null,35.550,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('lingerie-10','lingerie','Culotte dentelle - Beige','كيلوت دانتيل - بيج','Douceur',89.000,71.000,40.050,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('lingerie-11','lingerie','Body - Rose','بودي - وردي','Douceur',98.000,null,44.100,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('lingerie-12','lingerie','Pyjama satin - Rouge','بيجامة ساتان - أحمر','Douceur',67.000,null,30.150,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('lingerie-13','lingerie','Soutien-gorge push-up - Blanc','صدرية بوش آب - أبيض','Douceur',76.000,61.000,34.200,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('lingerie-14','lingerie','Chemise de nuit - Gris','قميص نوم - رمادي','Douceur',85.000,null,38.250,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('lingerie-15','lingerie','Culotte dentelle - Bleu','كيلوت دانتيل - أزرق','Douceur',94.000,null,42.300,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('parfums-femme-10','parfums-femme','Eau de parfum Floral - Édition 7','عطر زهري - إصدار 7','Maison Noura Beauté',124.000,null,55.800,'https://images.pexels.com/photos/19105468/pexels-photo-19105468.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('parfums-femme-11','parfums-femme','Eau de parfum Vanille - Édition 8','عطر الفانيلا - إصدار 8','Maison Noura Beauté',93.000,null,41.850,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('parfums-femme-12','parfums-femme','Brume parfumée - Édition 9','بخاخ معطر - إصدار 9','Maison Noura Beauté',102.000,82.000,45.900,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('parfums-femme-13','parfums-femme','Coffret parfum - Édition 10','علبة عطر - إصدار 10','Maison Noura Beauté',111.000,null,49.950,'https://images.pexels.com/photos/1961792/pexels-photo-1961792.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('parfums-femme-14','parfums-femme','Eau de toilette - Édition 11','ماء تواليت - إصدار 11','Maison Noura Beauté',120.000,null,54.000,'https://images.pexels.com/photos/965990/pexels-photo-965990.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('parfums-femme-15','parfums-femme','Eau de parfum Floral - Édition 12','عطر زهري - إصدار 12','Maison Noura Beauté',89.000,71.000,40.050,'https://images.pexels.com/photos/36779953/pexels-photo-36779953.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('accessoires-femme-10','accessoires-femme','Sac cabas - Noir','حقيبة كبيرة - أسود','Atelier Soleil',49.000,null,22.050,'https://images.pexels.com/photos/31450726/pexels-photo-31450726.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('accessoires-femme-11','accessoires-femme','Pochette - Vert','حقيبة صغيرة - أخضر','Atelier Soleil',58.000,46.000,26.100,'https://images.pexels.com/photos/4339598/pexels-photo-4339598.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('accessoires-femme-12','accessoires-femme','Lunettes de soleil - Beige','نظارات شمسية - بيج','Atelier Soleil',67.000,null,30.150,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('accessoires-femme-13','accessoires-femme','Écharpe - Rose','وشاح - وردي','Atelier Soleil',76.000,null,34.200,'https://images.pexels.com/photos/31450726/pexels-photo-31450726.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('accessoires-femme-14','accessoires-femme','Ceinture - Rouge','حزام - أحمر','Atelier Soleil',85.000,68.000,38.250,'https://images.pexels.com/photos/4339598/pexels-photo-4339598.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('accessoires-femme-15','accessoires-femme','Sac cabas - Blanc','حقيبة كبيرة - أبيض','Atelier Soleil',54.000,null,24.300,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('vetements-homme-10','vetements-homme','T-shirt - Bleu','تيشرت - أزرق','Urban Lab',74.000,59.000,33.300,'https://images.pexels.com/photos/9558898/pexels-photo-9558898.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('vetements-homme-11','vetements-homme','Chemise - Noir','قميص - أسود','Urban Lab',83.000,null,37.350,'https://images.pexels.com/photos/8576082/pexels-photo-8576082.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('vetements-homme-12','vetements-homme','Hoodie - Vert','هودي - أخضر','Urban Lab',92.000,null,41.400,'https://images.pexels.com/photos/19220632/pexels-photo-19220632.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('vetements-homme-13','vetements-homme','Veste - Beige','جاكيت - بيج','Urban Lab',101.000,81.000,45.450,'https://images.pexels.com/photos/7026775/pexels-photo-7026775.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('vetements-homme-14','vetements-homme','Polo - Rose','بولو - وردي','Urban Lab',70.000,null,31.500,'https://images.pexels.com/photos/17806646/pexels-photo-17806646.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('vetements-homme-15','vetements-homme','T-shirt - Rouge','تيشرت - أحمر','Urban Lab',79.000,null,35.550,'https://images.pexels.com/photos/1816869/pexels-photo-1816869.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('pantalons-jeans-homme-10','pantalons-jeans-homme','Jean slim - Gris','جينز سليم - رمادي','Urban Lab',99.000,null,44.550,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('pantalons-jeans-homme-11','pantalons-jeans-homme','Jean droit - Bleu','جينز مستقيم - أزرق','Urban Lab',108.000,null,48.600,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('pantalons-jeans-homme-12','pantalons-jeans-homme','Chino - Noir','شينو - أسود','Urban Lab',117.000,94.000,52.650,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('pantalons-jeans-homme-13','pantalons-jeans-homme','Jogging - Vert','بنطلون رياضي - أخضر','Urban Lab',126.000,null,56.700,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('pantalons-jeans-homme-14','pantalons-jeans-homme','Pantalon cargo - Beige','بنطلون كارغو - بيج','Urban Lab',95.000,null,42.750,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('pantalons-jeans-homme-15','pantalons-jeans-homme','Jean slim - Rose','جينز سليم - وردي','Urban Lab',104.000,83.000,46.800,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('chaussures-homme-10','chaussures-homme','Mocassins - Blanc','موكاسان - أبيض','Chrono Tunis',134.000,null,60.300,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('chaussures-homme-11','chaussures-homme','Baskets - Gris','حذاء رياضي - رمادي','Chrono Tunis',143.000,114.000,64.350,'https://images.pexels.com/photos/1456705/pexels-photo-1456705.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('chaussures-homme-12','chaussures-homme','Chaussures de ville - Bleu','حذاء رسمي - أزرق','Chrono Tunis',152.000,null,68.400,'https://images.pexels.com/photos/1027130/pexels-photo-1027130.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('chaussures-homme-13','chaussures-homme','Chaussures running - Noir','حذاء جري - أسود','Chrono Tunis',121.000,null,54.450,'https://images.pexels.com/photos/186035/pexels-photo-186035.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('chaussures-homme-14','chaussures-homme','Bottines - Vert','بوت - أخضر','Chrono Tunis',130.000,104.000,58.500,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('chaussures-homme-15','chaussures-homme','Mocassins - Beige','موكاسان - بيج','Chrono Tunis',139.000,null,62.550,'https://images.pexels.com/photos/1456705/pexels-photo-1456705.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('montres-homme-10','montres-homme','Chronographe - Rouge','كرونوغراف - أحمر','Chrono Tunis',199.000,159.000,89.550,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('montres-homme-11','montres-homme','Montre bracelet cuir - Blanc','ساعة بسوار جلد - أبيض','Chrono Tunis',208.000,null,93.600,'https://images.pexels.com/photos/17734749/pexels-photo-17734749.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('montres-homme-12','montres-homme','Montre acier - Gris','ساعة فولاذ - رمادي','Chrono Tunis',217.000,null,97.650,'https://images.pexels.com/photos/18023772/pexels-photo-18023772.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('montres-homme-13','montres-homme','Montre sport - Bleu','ساعة رياضية - أزرق','Chrono Tunis',186.000,149.000,83.700,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('montres-homme-14','montres-homme','Montre automatique - Noir','ساعة أوتوماتيك - أسود','Chrono Tunis',195.000,null,87.750,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('montres-homme-15','montres-homme','Chronographe - Vert','كرونوغراف - أخضر','Chrono Tunis',204.000,null,91.800,'https://images.pexels.com/photos/6328840/pexels-photo-6328840.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('sport-homme-10','sport-homme','Baskets running - Rose','حذاء جري - وردي','Active Lab',74.000,null,33.300,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('sport-homme-11','sport-homme','T-shirt sport - Rouge','تيشرت رياضي - أحمر','Active Lab',83.000,null,37.350,'https://images.pexels.com/photos/10257963/pexels-photo-10257963.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('sport-homme-12','sport-homme','Short - Blanc','شورت - أبيض','Active Lab',52.000,42.000,23.400,'https://images.pexels.com/photos/19220632/pexels-photo-19220632.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('sport-homme-13','sport-homme','Jogging - Gris','بنطلون رياضي - رمادي','Active Lab',61.000,null,27.450,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('sport-homme-14','sport-homme','Sweat zippé - Bleu','سويت بسحاب - أزرق','Active Lab',70.000,null,31.500,'https://images.pexels.com/photos/10257963/pexels-photo-10257963.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('sport-homme-15','sport-homme','Baskets running - Noir','حذاء جري - أسود','Active Lab',79.000,63.000,35.550,'https://images.pexels.com/photos/19220632/pexels-photo-19220632.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('parfums-homme-10','parfums-homme','Eau de parfum Bois - Édition 7','عطر الخشب - إصدار 7','Maison Noura Beauté',129.000,null,58.050,'https://images.pexels.com/photos/32816849/pexels-photo-32816849.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('parfums-homme-11','parfums-homme','Eau de toilette Frais - Édition 8','ماء تواليت منعش - إصدار 8','Maison Noura Beauté',138.000,110.000,62.100,'https://images.pexels.com/photos/19105468/pexels-photo-19105468.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('parfums-homme-12','parfums-homme','Coffret parfum - Édition 9','علبة عطر - إصدار 9','Maison Noura Beauté',107.000,null,48.150,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('parfums-homme-13','parfums-homme','Eau de parfum Cuir - Édition 10','عطر الجلد - إصدار 10','Maison Noura Beauté',116.000,null,52.200,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('parfums-homme-14','parfums-homme','Déodorant parfumé - Édition 11','مزيل عرق معطر - إصدار 11','Maison Noura Beauté',125.000,100.000,56.250,'https://images.pexels.com/photos/1961792/pexels-photo-1961792.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('parfums-homme-15','parfums-homme','Eau de parfum Bois - Édition 12','عطر الخشب - إصدار 12','Maison Noura Beauté',134.000,null,60.300,'https://images.pexels.com/photos/965990/pexels-photo-965990.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('accessoires-homme-10','accessoires-homme','Ceinture - Vert','حزام - أخضر','Chrono Tunis',84.000,67.000,37.800,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('accessoires-homme-11','accessoires-homme','Portefeuille - Beige','محفظة - بيج','Chrono Tunis',53.000,null,23.850,'https://images.pexels.com/photos/19354496/pexels-photo-19354496.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('accessoires-homme-12','accessoires-homme','Sac bandoulière - Rose','حقيبة كتف - وردي','Chrono Tunis',62.000,null,27.900,'https://images.pexels.com/photos/17734749/pexels-photo-17734749.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('accessoires-homme-13','accessoires-homme','Lunettes de soleil - Rouge','نظارات شمسية - أحمر','Chrono Tunis',71.000,57.000,31.950,'https://images.pexels.com/photos/34479698/pexels-photo-34479698.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('accessoires-homme-14','accessoires-homme','Bracelet - Blanc','سوار - أبيض','Chrono Tunis',80.000,null,36.000,'https://images.pexels.com/photos/167703/pexels-photo-167703.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('accessoires-homme-15','accessoires-homme','Ceinture - Gris','حزام - رمادي','Chrono Tunis',49.000,null,22.050,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('vetements-enfants-10','vetements-enfants','Ensemble enfant - Noir','طقم أطفال - أسود','Petit Nuage',39.000,null,17.550,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('vetements-enfants-11','vetements-enfants','T-shirt enfant - Vert','تيشرت أطفال - أخضر','Petit Nuage',48.000,null,21.600,'https://images.pexels.com/photos/11764577/pexels-photo-11764577.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('vetements-enfants-12','vetements-enfants','Robe fillette - Beige','فستان بنات - بيج','Petit Nuage',57.000,46.000,25.650,'https://images.pexels.com/photos/6261877/pexels-photo-6261877.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('vetements-enfants-13','vetements-enfants','Pull enfant - Rose','بلوفر أطفال - وردي','Petit Nuage',66.000,null,29.700,'https://images.pexels.com/photos/34043981/pexels-photo-34043981.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('vetements-enfants-14','vetements-enfants','Pantalon enfant - Rouge','بنطلون أطفال - أحمر','Petit Nuage',75.000,null,33.750,'https://images.pexels.com/photos/20842700/pexels-photo-20842700.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('vetements-enfants-15','vetements-enfants','Ensemble enfant - Blanc','طقم أطفال - أبيض','Petit Nuage',44.000,35.000,19.800,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('chaussures-enfants-10','chaussures-enfants','Baskets enfant - Bleu','حذاء رياضي للأطفال - أزرق','Petit Nuage',54.000,null,24.300,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('chaussures-enfants-11','chaussures-enfants','Sandales enfant - Noir','صندل للأطفال - أسود','Petit Nuage',63.000,50.000,28.350,'https://images.pexels.com/photos/1456705/pexels-photo-1456705.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('chaussures-enfants-12','chaussures-enfants','Bottines enfant - Vert','بوط للأطفال - أخضر','Petit Nuage',72.000,null,32.400,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('chaussures-enfants-13','chaussures-enfants','Chaussons - Beige','شبشب - بيج','Petit Nuage',81.000,null,36.450,'https://images.pexels.com/photos/1456705/pexels-photo-1456705.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('chaussures-enfants-14','chaussures-enfants','Chaussures à scratch - Rose','حذاء بسكرات - وردي','Petit Nuage',50.000,40.000,22.500,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('chaussures-enfants-15','chaussures-enfants','Baskets enfant - Rouge','حذاء رياضي للأطفال - أحمر','Petit Nuage',59.000,null,26.550,'https://images.pexels.com/photos/1456705/pexels-photo-1456705.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('jouets-10','jouets','Jeu en bois - Édition 7','لعبة خشبية - إصدار 7','Petit Nuage',39.000,31.000,17.550,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('jouets-11','jouets','Blocs de construction - Édition 8','مكعبات بناء - إصدار 8','Petit Nuage',48.000,null,21.600,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('jouets-12','jouets','Puzzle - Édition 9','أحجية - إصدار 9','Petit Nuage',57.000,null,25.650,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('jouets-13','jouets','Jeu d''éveil - Édition 10','لعبة تعليمية - إصدار 10','Petit Nuage',66.000,53.000,29.700,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('jouets-14','jouets','Coffret créatif - Édition 11','علبة إبداعية - إصدار 11','Petit Nuage',35.000,null,15.750,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('jouets-15','jouets','Jeu en bois - Édition 12','لعبة خشبية - إصدار 12','Petit Nuage',44.000,null,19.800,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('maquillage-10','maquillage','Palette - Édition 7','باليت ألوان - إصدار 7','Maison Noura Beauté',50.000,null,22.500,'https://images.pexels.com/photos/1339340/pexels-photo-1339340.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('maquillage-11','maquillage','Rouge à lèvres - Édition 8','أحمر شفاه - إصدار 8','Maison Noura Beauté',59.000,null,26.550,'https://images.pexels.com/photos/4702570/pexels-photo-4702570.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('maquillage-12','maquillage','Mascara - Édition 9','ماسكارا - إصدار 9','Maison Noura Beauté',68.000,54.000,30.600,'https://images.pexels.com/photos/1339340/pexels-photo-1339340.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('maquillage-13','maquillage','Fond de teint - Édition 10','كريم أساس - إصدار 10','Maison Noura Beauté',37.000,null,16.650,'https://images.pexels.com/photos/4702570/pexels-photo-4702570.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('maquillage-14','maquillage','Coffret maquillage - Édition 11','علبة مكياج - إصدار 11','Maison Noura Beauté',46.000,null,20.700,'https://images.pexels.com/photos/1339340/pexels-photo-1339340.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('maquillage-15','maquillage','Palette - Édition 12','باليت ألوان - إصدار 12','Maison Noura Beauté',55.000,44.000,24.750,'https://images.pexels.com/photos/4702570/pexels-photo-4702570.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('soins-visage-10','soins-visage','Sérum - Édition 7','سيروم - إصدار 7','Maison Noura Beauté',65.000,null,29.250,'https://images.pexels.com/photos/35274769/pexels-photo-35274769.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('soins-visage-11','soins-visage','Crème de jour - Édition 8','كريم نهاري - إصدار 8','Maison Noura Beauté',74.000,59.000,33.300,'https://images.pexels.com/photos/36105957/pexels-photo-36105957.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('soins-visage-12','soins-visage','Crème de nuit - Édition 9','كريم ليلي - إصدار 9','Maison Noura Beauté',83.000,null,37.350,'https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('soins-visage-13','soins-visage','Masque visage - Édition 10','ماسك للوجه - إصدار 10','Maison Noura Beauté',52.000,null,23.400,'https://images.pexels.com/photos/11423198/pexels-photo-11423198.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
('soins-visage-14','soins-visage','Nettoyant visage - Édition 11','غسول الوجه - إصدار 11','Maison Noura Beauté',61.000,49.000,27.450,'https://images.pexels.com/photos/13946076/pexels-photo-13946076.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('soins-visage-15','soins-visage','Sérum - Édition 12','سيروم - إصدار 12','Maison Noura Beauté',70.000,null,31.500,'https://images.pexels.com/photos/29675498/pexels-photo-29675498.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('parfums-beaute-10','parfums-beaute','Coffret parfum - Édition 7','علبة عطر - إصدار 7','Maison Noura Beauté',104.000,83.000,46.800,'https://images.pexels.com/photos/965989/pexels-photo-965989.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('parfums-beaute-11','parfums-beaute','Brume - Édition 8','بخاخ معطر - إصدار 8','Maison Noura Beauté',113.000,null,50.850,'https://images.pexels.com/photos/32816849/pexels-photo-32816849.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('parfums-beaute-12','parfums-beaute','Eau de parfum - Édition 9','عطر - إصدار 9','Maison Noura Beauté',82.000,null,36.900,'https://images.pexels.com/photos/19105468/pexels-photo-19105468.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('parfums-beaute-13','parfums-beaute','Eau de toilette - Édition 10','ماء تواليت - إصدار 10','Maison Noura Beauté',91.000,73.000,40.950,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
('parfums-beaute-14','parfums-beaute','Parfum miniature - Édition 11','عطر صغير - إصدار 11','Maison Noura Beauté',100.000,null,45.000,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('parfums-beaute-15','parfums-beaute','Coffret parfum - Édition 12','علبة عطر - إصدار 12','Maison Noura Beauté',109.000,null,49.050,'https://images.pexels.com/photos/1961792/pexels-photo-1961792.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('cheveux-10','cheveux','Shampoing - Édition 7','شامبو - إصدار 7','Maison Noura Beauté',59.000,null,26.550,'https://images.pexels.com/photos/29611521/pexels-photo-29611521.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('cheveux-11','cheveux','Après-shampoing - Édition 8','بلسم - إصدار 8','Maison Noura Beauté',68.000,null,30.600,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('cheveux-12','cheveux','Masque capillaire - Édition 9','ماسك شعر - إصدار 9','Maison Noura Beauté',37.000,30.000,16.650,'https://images.pexels.com/photos/17576517/pexels-photo-17576517.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
('cheveux-13','cheveux','Sérum cheveux - Édition 10','سيروم شعر - إصدار 10','Maison Noura Beauté',46.000,null,20.700,'https://images.pexels.com/photos/29611521/pexels-photo-29611521.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
('cheveux-14','cheveux','Huile cheveux - Édition 11','زيت شعر - إصدار 11','Maison Noura Beauté',55.000,null,24.750,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('cheveux-15','cheveux','Shampoing - Édition 12','شامبو - إصدار 12','Maison Noura Beauté',64.000,51.000,28.800,'https://images.pexels.com/photos/17576517/pexels-photo-17576517.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('cuisine-10','cuisine','Casserole - Édition 7','قدر - إصدار 7','Maison Noura Maison',104.000,null,46.800,'https://images.pexels.com/photos/7460165/pexels-photo-7460165.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
('cuisine-11','cuisine','Poêle - Édition 8','مقلاة - إصدار 8','Maison Noura Maison',73.000,58.000,32.850,'https://images.pexels.com/photos/17890637/pexels-photo-17890637.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
('cuisine-12','cuisine','Blender - Édition 9','خلاط - إصدار 9','Maison Noura Maison',82.000,null,36.900,'https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
('cuisine-13','cuisine','Set ustensiles - Édition 10','طقم أدوات - إصدار 10','Maison Noura Maison',91.000,null,40.950,'https://images.pexels.com/photos/187083/pexels-photo-187083.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
('cuisine-14','cuisine','Autocuiseur - Édition 11','قدر ضغط - إصدار 11','Maison Noura Maison',100.000,80.000,45.000,'https://images.pexels.com/photos/12689255/pexels-photo-12689255.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('cuisine-15','cuisine','Casserole - Édition 12','قدر - إصدار 12','Maison Noura Maison',69.000,null,31.050,'https://images.pexels.com/photos/6824660/pexels-photo-6824660.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('linge-de-lit-10','linge-de-lit','Parure de lit - Noir','طقم سرير - أسود','Maison Noura Maison',99.000,79.000,44.550,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
('linge-de-lit-11','linge-de-lit','Housse de couette - Vert','غطاء لحاف - أخضر','Maison Noura Maison',108.000,null,48.600,'https://images.pexels.com/photos/6636262/pexels-photo-6636262.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
('linge-de-lit-12','linge-de-lit','Drap-housse - Beige','ملاءة مطاطية - بيج','Maison Noura Maison',117.000,null,52.650,'https://images.pexels.com/photos/35747339/pexels-photo-35747339.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
('linge-de-lit-13','linge-de-lit','Taie d''oreiller - Rose','غطاء وسادة - وردي','Maison Noura Maison',126.000,101.000,56.700,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
('linge-de-lit-14','linge-de-lit','Couvre-lit - Rouge','غطاء سرير - أحمر','Maison Noura Maison',135.000,null,60.750,'https://images.pexels.com/photos/6636262/pexels-photo-6636262.jpeg?auto=compress&cs=tinysrgb&w=900',false,22),
('linge-de-lit-15','linge-de-lit','Parure de lit - Blanc','طقم سرير - أبيض','Maison Noura Maison',104.000,null,46.800,'https://images.pexels.com/photos/35747339/pexels-photo-35747339.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
('decoration-10','decoration','Vase - Édition 7','مزهرية - إصدار 7','Maison Noura Maison',44.000,null,19.800,'https://images.pexels.com/photos/6580571/pexels-photo-6580571.jpeg?auto=compress&cs=tinysrgb&w=900',false,20),
('decoration-11','decoration','Cadre déco - Édition 8','إطار ديكور - إصدار 8','Maison Noura Maison',53.000,null,23.850,'https://images.pexels.com/photos/20152643/pexels-photo-20152643.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
('decoration-12','decoration','Coussin - Édition 9','وسادة - إصدار 9','Maison Noura Maison',62.000,50.000,27.900,'https://images.pexels.com/photos/38800611/pexels-photo-38800611.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
('decoration-13','decoration','Bougie parfumée - Édition 10','شمعة معطرة - إصدار 10','Maison Noura Maison',71.000,null,31.950,'https://images.pexels.com/photos/32791637/pexels-photo-32791637.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
('decoration-14','decoration','Miroir - Édition 11','مرآة - إصدار 11','Maison Noura Maison',40.000,null,18.000,'https://images.pexels.com/photos/28991200/pexels-photo-28991200.jpeg?auto=compress&cs=tinysrgb&w=900',false,23),
('decoration-15','decoration','Vase - Édition 12','مزهرية - إصدار 12','Maison Noura Maison',49.000,39.000,22.050,'https://images.pexels.com/photos/11673765/pexels-photo-11673765.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
('salle-de-bain-10','salle-de-bain','Serviettes - Édition 7','مناشف - إصدار 7','Maison Noura Maison',59.000,null,26.550,'https://images.pexels.com/photos/4404973/pexels-photo-4404973.jpeg?auto=compress&cs=tinysrgb&w=900',false,21),
('salle-de-bain-11','salle-de-bain','Tapis de bain - Édition 8','سجادة حمام - إصدار 8','Maison Noura Maison',68.000,54.000,30.600,'https://images.pexels.com/photos/3610006/pexels-photo-3610006.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
('salle-de-bain-12','salle-de-bain','Peignoir - Édition 9','روب حمام - إصدار 9','Maison Noura Maison',77.000,null,34.650,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
('salle-de-bain-13','salle-de-bain','Panier à linge - Édition 10','سلة غسيل - إصدار 10','Maison Noura Maison',86.000,null,38.700,'https://images.pexels.com/photos/4404973/pexels-photo-4404973.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
('salle-de-bain-14','salle-de-bain','Set accessoires - Édition 11','طقم إكسسوارات - إصدار 11','Maison Noura Maison',55.000,44.000,24.750,'https://images.pexels.com/photos/3610006/pexels-photo-3610006.jpeg?auto=compress&cs=tinysrgb&w=900',false,24),
('salle-de-bain-15','salle-de-bain','Serviettes - Édition 12','مناشف - إصدار 12','Maison Noura Maison',64.000,null,28.800,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',false,31)
    ) as t(slug, cat_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.cat_slug;
    continue when v_cat is null;
    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar, brand, price, promo_price, status, has_variants, is_featured, published_at)
    values (v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now() - ((random() * 90)::int || ' days')::interval)
    on conflict (id) do nothing;
    insert into public.product_private (product_id, purchase_price, internal_notes) values (v_pid, r.cost, 'Article de démonstration') on conflict (product_id) do nothing;
    insert into public.product_images (id, product_id, url, alt, position) values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0) on conflict (id) do nothing;
    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1) on conflict (id) do nothing;
    if not exists (select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial') then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;

-- ===== 0059_replace_green_demo_images.sql =====
-- Replace the original local green-background demo photos (/demo/*.jpg) with type-matched
-- Pexels photos so old and new articles look consistent. Idempotent: only rows still on /demo/ change.
begin;

with src as (
  select pi.id as image_id, p.slug,
         regexp_replace(pi.url, '^/demo/(lifestyle/)?|\.jpg$', '', 'g') as key,
         row_number() over (partition by pi.url order by p.slug) as rn
  from public.product_images pi
  join public.products p on p.id = pi.product_id
  where pi.url like '/demo/%'
), pool(key, ids) as (values
  ('mugs-ceramique', array[4466240,8425188,6312177,1405761,593332]),
  ('casque-audio', array[3394651,3394650,3394653,3394666]),
  ('ecouteurs-sans-fil', array[17810098,7417547,14401717,16872630,33298188]),
  ('enceinte-bluetooth', array[31683433,374606,374067]),
  ('enceinte-brise-mini', array[31683433,374606,374067]),
  ('machine-espresso', array[30153455,8429813,36040629,20123607]),
  ('bouilloire-electrique', array[885452,15206538]),
  ('air-fryer', array[35285814,29461935]),
  ('friteuse-airpure', array[35285814,29461935]),
  ('lampe-table', array[1643280,6943990,8692912,4577650]),
  ('chemise-lin', array[10512915,17822242,26934505,1980103]),
  ('robe-ete-fleurie', array[15910518,30381007,9837257,8593796,17384016,18583742]),
  ('tshirt-coton-bio', array[9558898,806626]),
  ('sweat-capuche', array[10358665,7741187,7026775]),
  ('sweat-capuche-molleton', array[10358665,7741187,7026775])
), pick as (
  select s.image_id,
         coalesce(
           case s.slug
             when 'ceinture-cuir-tresse-nabeul' then 28719728
             when 'lunettes-soleil-sidi-bou' then 19269891
             when 'echarpe-cachemire-doux' then 17446261
             when 'coffret-soin-eclat' then 7795687
             when 'carafe-verres-artisanaux' then 8183769
             when 'blender-chauffant-pro-17l' then 12689255
             when 'parka-urbaine-tunis' then 7026775
             when 'sac-cabas-cuir-carthage' then 4339598
           end,
           p.ids[((s.rn - 1) % cardinality(p.ids))::int + 1]
         ) as pid
  from src s join pool p on p.key = s.key
)
update public.product_images pi
set url = 'https://images.pexels.com/photos/' || pick.pid || '/pexels-photo-' || pick.pid || '.jpeg?auto=compress&cs=tinysrgb&w=900'
from pick
where pi.id = pick.image_id and pick.pid is not null;

update public.categories c
set image_url = 'https://images.pexels.com/photos/' || m.pid || '/pexels-photo-' || m.pid || '.jpeg?auto=compress&cs=tinysrgb&w=900'
from (values
  ('robe-ete-fleurie', 15910518), ('chemise-lin', 10512915), ('sweat-capuche', 10358665),
  ('tshirt-coton-bio', 9558898), ('casque-audio', 3394651), ('enceinte-bluetooth', 31683433),
  ('machine-espresso', 30153455), ('air-fryer', 35285814), ('lampe-table', 1643280),
  ('mugs-ceramique', 4466240), ('ecouteurs-sans-fil', 17810098), ('bouilloire-electrique', 885452)
) as m(key, pid)
where c.image_url like '/demo/%'
  and regexp_replace(c.image_url, '^/demo/(lifestyle/)?|\.jpg$', '', 'g') = m.key;

commit;

-- ===== 0060_drest_catalog_and_stock_filter.sql =====
-- 0058: In-stock filter in search_products + drest.tn footwear subcategories, attributes & baskets-femme articles.
-- Additive and idempotent.

drop function if exists public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean);

create or replace function public.search_products(
  _q text default null,
  _category_id uuid default null,
  _filters jsonb default '{}'::jsonb,
  _sort text default 'relevance',
  _limit int default 24,
  _offset int default 0,
  _min_price numeric default null,
  _max_price numeric default null,
  _brands text[] default null,
  _on_sale boolean default false,
  _in_stock boolean default false
) returns table (product_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  with recursive category_tree as (
    select c.id
    from public.categories c
    where c.id = _category_id
    union all
    select c.id
    from public.categories c
    join category_tree t on c.parent_id = t.id
  ),
  base as (
    select
      p.id,
      p.category_id,
      p.name_fr,
      p.name_ar,
      p.sku,
      p.brand,
      p.price,
      p.promo_price,
      p.is_featured,
      p.rating_avg,
      p.rating_count,
      p.created_at,
      coalesce(p.published_at, p.created_at) as listed_at,
      coalesce(vp.min_variant_price, coalesce(p.promo_price, p.price)) as effective_price,
      coalesce(sold.total, 0)::bigint as sold,
      lower(btrim(coalesce(_q, ''))) as q_key,
      case
        when coalesce(nullif(btrim(_sort), ''), 'relevance') in
             ('relevance', 'new', 'price_asc', 'price_desc', 'popular', 'rating')
          then coalesce(nullif(btrim(_sort), ''), 'relevance')
        else 'relevance'
      end as sort_key
    from public.products p
    left join lateral (
      select min(coalesce(v.promo_price, v.price)) as min_variant_price
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ) vp on true
    left join lateral (
      select sum(oi.quantity) as total
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p.id
        and o.status not in ('cancelled', 'returned')
    ) sold on true
    where p.status = 'published'
      and (p.seller_id is null or exists (
        select 1 from public.seller_profiles sp
        where sp.id = p.seller_id and sp.status = 'approved'
      ))
  ),
  matched as (
    select b.*
    from base b
    where (_category_id is null or b.category_id in (select id from category_tree))
      and (
        b.q_key = ''
        or position(b.q_key in lower(b.name_fr)) > 0
        or position(b.q_key in lower(coalesce(b.name_ar, ''))) > 0
        or position(b.q_key in lower(b.sku)) > 0
        or position(b.q_key in lower(coalesce(b.brand, ''))) > 0
      )
      and (_min_price is null or b.effective_price >= _min_price)
      and (_max_price is null or b.effective_price <= _max_price)
      and (_brands is null or cardinality(_brands) = 0 or b.brand = any(_brands))
      and (not coalesce(_on_sale, false) or (b.promo_price is not null and b.promo_price < b.price))
      and (not coalesce(_in_stock, false) or exists (
        select 1
        from public.product_variants pv
        join public.inventory inv on inv.variant_id = pv.id
        where pv.product_id = b.id
          and pv.is_active
          and inv.available > 0
      ))
      and not exists (
        select 1
        from jsonb_each(
          case
            when jsonb_typeof(coalesce(_filters, '{}'::jsonb)) = 'object'
              then coalesce(_filters, '{}'::jsonb)
            else '{}'::jsonb
          end
        ) f
        where jsonb_typeof(f.value) = 'array'
          and jsonb_array_length(f.value) > 0
          and not exists (
            select 1
            from public.product_attribute_values pav
            where pav.product_id = b.id
              and pav.attribute_id::text = f.key
              and pav.option_id::text in (select jsonb_array_elements_text(f.value))
            union all
            select 1
            from public.variant_attribute_values vav
            join public.product_variants pv on pv.id = vav.variant_id
            where pv.product_id = b.id
              and pv.is_active
              and vav.attribute_id::text = f.key
              and vav.option_id::text in (select jsonb_array_elements_text(f.value))
          )
      )
  ),
  ranked as (
    select
      m.*,
      count(*) over () as total,
      case
        when m.q_key = '' then 0
        when lower(m.name_fr) = m.q_key
          or lower(coalesce(m.name_ar, '')) = m.q_key
          or lower(m.sku) = m.q_key then 0
        when starts_with(lower(m.name_fr), m.q_key)
          or starts_with(lower(coalesce(m.name_ar, '')), m.q_key) then 1
        when starts_with(lower(coalesce(m.brand, '')), m.q_key) then 2
        else 3
      end as match_rank
    from matched m
  )
  select r.id as product_id, r.total
  from ranked r
  order by
    case when r.sort_key = 'relevance' then r.match_rank end asc nulls last,
    case when r.sort_key = 'new' then r.listed_at end desc nulls last,
    case when r.sort_key = 'price_asc' then r.effective_price end asc nulls last,
    case when r.sort_key = 'price_desc' then r.effective_price end desc nulls last,
    case when r.sort_key = 'popular' then r.sold end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_avg end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_count end desc nulls last,
    r.is_featured desc,
    r.listed_at desc nulls last,
    r.created_at desc,
    r.id asc
  limit least(greatest(coalesce(_limit, 24), 0), 500)
  offset greatest(coalesce(_offset, 0), 0)
$$;
revoke all on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean, boolean) from public, anon;
grant execute on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean, boolean) to anon, authenticated;

-- Footwear subcategories under chaussures-femme matching drest.tn
insert into public.categories (id, parent_id, name_fr, name_ar, slug, image_url, display_order, is_active)
select md5('cat-' || v.slug)::uuid, p.id, v.name_fr, v.name_ar, v.slug, v.image, v.ord, true
from (values
  ('ballerines-femme','Ballerines Femme','باليرينا نسائية','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('baskets-femme','Baskets Femme','أحذية رياضية نسائية','https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('bottes-et-bottines-femme','Bottes & Bottines Femme','أحذية طويلة وكاحل نسائية','https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('bottines-femme','Bottines Femme','أحذية كاحل نسائية','https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('claquettes-et-tongs-femme','Claquettes & Tongs Femme','شباشب نسائية','https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',5),
  ('escarpins-femme','Escarpins Femme','أحذية بكعب عالي نسائية','https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',6),
  ('espadrilles-femme','Espadrilles Femme','إسبادريل نسائية','https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',7),
  ('mocassins-femme','Mocassins Femme','موكاسان نسائية','https://images.pexels.com/photos/186035/pexels-photo-186035.jpeg?auto=compress&cs=tinysrgb&w=900',8),
  ('mules-et-sabots-femme','Mules & Sabots Femme','ميول نسائية','https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',9),
  ('sandales-femme','Sandales Femme','صنادل نسائية','https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',10)
) as v(slug, name_fr, name_ar, image, ord)
join public.categories p on p.slug = 'chaussures-femme'
on conflict (slug) do nothing;

-- Filterable & variant attributes on chaussures-femme (inherited by all subcategories)
do $attrs$
declare
  v_cat uuid;
  v_size_attr uuid;
  v_color_attr uuid;
  v_opt uuid;
  v_pid uuid;
  v_vid uuid;
  v_sz text;
  v_col_id uuid;
  r record;
  sz record;
begin
  select id into v_cat from public.categories where slug = 'chaussures-femme';
  if v_cat is null then return; end if;

  insert into public.category_attributes (id, category_id, code, name_fr, name_ar, type, is_filterable, is_variant, display_order)
  values
    (md5('attr-chaussures-pointure')::uuid, v_cat, 'pointure', 'Taille / Pointure', 'المقاس', 'dropdown', true, true, 1),
    (md5('attr-chaussures-couleur')::uuid, v_cat, 'couleur', 'Couleur', 'اللون', 'color', true, true, 2)
  on conflict (category_id, code) do nothing;

  select id into v_size_attr from public.category_attributes where category_id = v_cat and code = 'pointure';
  select id into v_color_attr from public.category_attributes where category_id = v_cat and code = 'couleur';

  for sz in
    select * from (values
      ('36','36','36',1),('37','37','37',2),('38','38','38',3),('39','39','39',4),('40','40','40',5),('41','41','41',6)
    ) as t(val, fr, ar, ord)
  loop
    insert into public.category_attribute_options (id, attribute_id, value, label_fr, label_ar, display_order)
    values (md5('opt-pointure-' || sz.val)::uuid, v_size_attr, sz.val, sz.fr, sz.ar, sz.ord)
    on conflict (attribute_id, value) do nothing;
  end loop;

  for sz in
    select * from (values
      ('noir','Noir','أسود','#111111',1),
      ('blanc','Blanc','أبيض','#ffffff',2),
      ('ivoire','Ivoire','عاجي','#f3efe6',3),
      ('beige','Beige','بيج','#d6c2a8',4),
      ('rose','Rose','وردي','#e598a6',5)
    ) as t(val, fr, ar, hex, ord)
  loop
    insert into public.category_attribute_options (id, attribute_id, value, label_fr, label_ar, color_hex, display_order)
    values (md5('opt-couleur-' || sz.val)::uuid, v_color_attr, sz.val, sz.fr, sz.ar, sz.hex, sz.ord)
    on conflict (attribute_id, value) do nothing;
  end loop;

  select id into v_cat from public.categories where slug = 'baskets-femme';
  if v_cat is null then return; end if;

  for r in
    select * from (values
      ('baskets-femme-strass-noir','Baskets femme à strass P26-G1256 - Noir','حذاء رياضي نسائي مرصع - أسود','Seaside',109.900,54.950,42.000,'noir','https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Ces baskets femme à strass apportent une touche glamour à toutes vos tenues. Leur finition scintillante capte la lumière à chaque pas, tandis que leur semelle épaisse assure un confort optimal au quotidien. Parfaites pour dynamiser un look casual chic avec élégance.',
       'يضفي هذا الحذاء الرياضي النسائي المرصع لمسة أناقة على جميع إطلالاتك، مع نعل سميك مريح للارتداء اليومي طوال اليوم.',true),
      ('baskets-daim-monogram-ivoire','Baskets en daim monogramme - Ivoire','حذاء رياضي من الشمواه - عاجي','Urban Lab',249.000,219.000,115.000,'ivoire','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Confectionnées en daim souple avec empiècements contrastants, ces baskets femme associent allure sportive et finitions soignées. Doublure respirante et semelle extérieure en caoutchouc adhérent pour un confort durable.',
       'مصنوع من الشمواه الناعم بتفاصيل متناسقة ونعل مطاطي مريح وثابت للاستخدام اليومي.',true),
      ('baskets-course-cuir-noir-rose','Baskets de course décontractées en cuir - Noir/Rose','حذاء جري جلد كاجوال - أسود ووردي','Active Lab',229.000,199.000,104.000,'rose','https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Alliez maintien et légèreté avec ces baskets de course en cuir souple rehaussées de touches pastel. Semelle intermédiaire amortissante conçue pour vous accompagner toute la journée en ville.',
       'يجمع بين الخفة والثبات بجلد ناعم ولمسات عصرية مع نعل مبطن يمتص الصدمات.',false),
      ('baskets-plateforme-beige','Baskets plateforme minimalistes - Beige','حذاء رياضي بنعل مرتفع - بيج','Atelier Soleil',169.000,139.000,74.000,'beige','https://images.pexels.com/photos/7034913/pexels-photo-7034913.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Ligne épurée et semelle plateforme discrète pour allonger la silhouette sans compromis sur le confort. S''associe facilement avec un jean droit, un pantalon fluide ou une robe midi.',
       'تصميم أنيق بنعل مرتفع يمنحك طولاً وراحة مثالية مع الجينز أو الفساتين.',true),
      ('baskets-urbaines-blanches','Baskets urbaines intemporelles - Blanc','حذاء رياضي كلاسيكي - أبيض','Urban Lab',149.000,null,64.000,'blanc','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Un essentiel du vestiaire féminin en similicuir lisse blanc facile d''entretien. Semelle cousue résistante et col rembourré pour un maintien parfait de la cheville.',
       'قطعة أساسية بتصميم كلاسيكي باللون الأبيض السهل التنسيق مع بطانة مريحة للكاحل.',false)
    ) as t(slug, name_fr, name_ar, brand, price, promo, cost, col_val, image, desc_fr, desc_ar, featured)
  loop
    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, promo_price, status, has_variants, is_featured, published_at
    ) values (
      v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.desc_fr, r.desc_ar, r.brand, r.price, r.promo, 'published', true, r.featured, now()
    ) on conflict (id) do nothing;

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, r.cost, 'Catalogue Baskets Femme')
    on conflict (product_id) do nothing;

    insert into public.product_images (id, product_id, url, alt, position)
    values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0)
    on conflict (id) do nothing;

    select id into v_col_id from public.category_attribute_options where attribute_id = v_color_attr and value = r.col_val;

    foreach v_sz in array array['37','38','39','40']
    loop
      v_vid := md5('variant-' || r.slug || '-' || v_sz)::uuid;
      insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
      values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 6)) || '-' || v_sz, r.price, r.promo, true, v_sz = '38', v_sz::int - 36)
      on conflict (id) do nothing;

      select id into v_opt from public.category_attribute_options where attribute_id = v_size_attr and value = v_sz;
      if v_opt is not null then
        insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
        values (v_vid, v_size_attr, v_opt)
        on conflict (variant_id, attribute_id) do nothing;
      end if;
      if v_col_id is not null then
        insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
        values (v_vid, v_color_attr, v_col_id)
        on conflict (variant_id, attribute_id) do nothing;
      end if;

      if not exists (
        select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial'
      ) then
        perform public._move_stock(v_vid, null, 'available', 8, 'initial', 'Stock initial — démo', null, null, null);
      end if;
    end loop;
  end loop;
end
$attrs$;

-- ===== 0061_p0_audit_total_and_import_local.sql =====
-- 0061: P0 Module AUDIT TOTAL + Import/Local separation + FIFO/CMP batch allocation + COD aging.
-- Additive and idempotent.

-- =====================================================================
-- 1. Import vs Local origin separation & valuation settings
-- =====================================================================
alter table public.suppliers
  add column if not exists origin_type text not null default 'LOCAL'
  check (origin_type in ('IMPORT', 'LOCAL'));

update public.suppliers
set origin_type = 'IMPORT'
where lower(coalesce(country, '')) not in ('tunisie', 'tunisia', 'tn');

alter table public.purchase_orders
  add column if not exists origin_type text not null default 'LOCAL'
  check (origin_type in ('IMPORT', 'LOCAL'));

alter table public.purchase_orders
  add column if not exists due_date date;

update public.purchase_orders po
set origin_type = s.origin_type
from public.suppliers s
where po.supplier_id = s.id;

alter table public.import_shipments
  add column if not exists estimated_expenses_tnd numeric(12,3) not null default 0;

alter table public.stock_batches
  add column if not exists origin_type text not null default 'LOCAL'
  check (origin_type in ('IMPORT', 'LOCAL'));

update public.stock_batches sb
set origin_type = 'IMPORT'
where sb.shipment_id is not null
   or exists (
     select 1 from public.purchase_orders po
     where po.id = sb.purchase_order_id and po.origin_type = 'IMPORT'
   );

alter table public.store_settings
  add column if not exists stock_valuation_method text not null default 'FIFO'
  check (stock_valuation_method in ('FIFO', 'CMP'));

alter table public.store_settings
  add column if not exists cod_reconcile_alert_days integer not null default 7
  check (cod_reconcile_alert_days >= 1);

-- Track which batch (IMPORT vs LOCAL) fulfilled each order line
create table if not exists public.order_batch_allocations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  batch_id uuid references public.stock_batches(id) on delete set null,
  origin_type text not null default 'LOCAL' check (origin_type in ('IMPORT', 'LOCAL')),
  quantity integer not null check (quantity > 0),
  unit_cost_tnd numeric(12,3) not null default 0 check (unit_cost_tnd >= 0),
  valuation_method text not null default 'FIFO' check (valuation_method in ('FIFO', 'CMP')),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_batch_alloc_order on public.order_batch_allocations(order_id);
create index if not exists idx_order_batch_alloc_batch on public.order_batch_allocations(batch_id);
create index if not exists idx_order_batch_alloc_origin on public.order_batch_allocations(origin_type);

alter table public.order_batch_allocations enable row level security;
grant select, insert on table public.order_batch_allocations to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'order_batch_allocations' and policyname = 'order_batch_alloc_staff_read'
  ) then
    create policy "order_batch_alloc_staff_read"
      on public.order_batch_allocations for select to authenticated
      using (public.is_staff());
  end if;
end $$;

create or replace function public.allocate_order_batches(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text;
  v_item record;
  v_batch record;
  v_needed integer;
  v_take integer;
  v_cmp_cost numeric(12,3);
  v_count integer := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(stock_valuation_method, 'FIFO')
  into v_method
  from public.store_settings
  limit 1;
  v_method := coalesce(v_method, 'FIFO');

  for v_item in
    select oi.id, oi.variant_id, oi.quantity, oi.unit_cost
    from public.order_items oi
    where oi.order_id = _order_id
      and not exists (
        select 1 from public.order_batch_allocations oba where oba.order_item_id = oi.id
      )
  loop
    v_needed := v_item.quantity;

    if v_method = 'CMP' then
      select coalesce(
        sum(sb.quantity_remaining * sb.unit_landed_cost_tnd) / nullif(sum(sb.quantity_remaining), 0),
        coalesce(v_item.unit_cost, 0)
      )::numeric(12,3)
      into v_cmp_cost
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0;
    end if;

    for v_batch in
      select sb.id, sb.origin_type, sb.quantity_remaining, sb.unit_landed_cost_tnd
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0
      order by sb.received_at asc
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_batch.quantity_remaining);

      update public.stock_batches
      set quantity_remaining = quantity_remaining - v_take
      where id = v_batch.id;

      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id,
        v_item.id,
        v_batch.id,
        v_batch.origin_type,
        v_take,
        case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end,
        v_method
      );

      v_needed := v_needed - v_take;
      v_count := v_count + 1;
    end loop;

    if v_needed > 0 then
      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id, v_item.id, null, 'LOCAL', v_needed, coalesce(v_item.unit_cost, 0), v_method
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;
revoke all on function public.allocate_order_batches(uuid) from public;
grant execute on function public.allocate_order_batches(uuid) to authenticated;

create or replace function public.get_origin_financial_summary(
  _from timestamptz default null,
  _to timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_method text;
  v_imp_po numeric(12,3) := 0;
  v_loc_po numeric(12,3) := 0;
  v_imp_paid numeric(12,3) := 0;
  v_loc_paid numeric(12,3) := 0;
  v_imp_stock numeric(12,3) := 0;
  v_loc_stock numeric(12,3) := 0;
  v_imp_cogs numeric(12,3) := 0;
  v_loc_cogs numeric(12,3) := 0;
  v_imp_rev numeric(12,3) := 0;
  v_loc_rev numeric(12,3) := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(stock_valuation_method, 'FIFO') into v_method from public.store_settings limit 1;

  select
    coalesce(sum(case when origin_type = 'IMPORT' then total_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then total_tnd else 0 end), 0)
  into v_imp_po, v_loc_po
  from public.purchase_orders
  where status != 'CANCELLED'
    and (_from is null or created_at >= _from)
    and (_to is null or created_at <= _to);

  select
    coalesce(sum(case when s.origin_type = 'IMPORT' then sp.amount_tnd else 0 end), 0),
    coalesce(sum(case when s.origin_type = 'LOCAL' then sp.amount_tnd else 0 end), 0)
  into v_imp_paid, v_loc_paid
  from public.supplier_payments sp
  join public.suppliers s on s.id = sp.supplier_id
  where (_from is null or sp.paid_at >= _from)
    and (_to is null or sp.paid_at <= _to);

  select
    coalesce(sum(case when origin_type = 'IMPORT' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0)
  into v_imp_stock, v_loc_stock
  from public.stock_batches
  where quantity_remaining > 0;

  select
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oi.unit_price else 0 end), 0)
  into v_imp_cogs, v_loc_cogs, v_imp_rev, v_loc_rev
  from public.order_batch_allocations oba
  join public.order_items oi on oi.id = oba.order_item_id
  join public.orders o on o.id = oba.order_id
  where o.status not in ('cancelled', 'returned')
    and (_from is null or o.created_at >= _from)
    and (_to is null or o.created_at <= _to);

  return jsonb_build_object(
    'valuation_method', coalesce(v_method, 'FIFO'),
    'import', jsonb_build_object(
      'purchases_tnd', v_imp_po,
      'paid_tnd', v_imp_paid,
      'payable_tnd', greatest(v_imp_po - v_imp_paid, 0),
      'stock_value_tnd', v_imp_stock,
      'cogs_tnd', v_imp_cogs,
      'revenue_tnd', v_imp_rev,
      'gross_margin_tnd', v_imp_rev - v_imp_cogs
    ),
    'local', jsonb_build_object(
      'purchases_tnd', v_loc_po,
      'paid_tnd', v_loc_paid,
      'payable_tnd', greatest(v_loc_po - v_loc_paid, 0),
      'stock_value_tnd', v_loc_stock,
      'cogs_tnd', v_loc_cogs,
      'revenue_tnd', v_loc_rev,
      'gross_margin_tnd', v_loc_rev - v_loc_cogs
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', v_imp_po + v_loc_po,
      'paid_tnd', v_imp_paid + v_loc_paid,
      'payable_tnd', greatest((v_imp_po + v_loc_po) - (v_imp_paid + v_loc_paid), 0),
      'stock_value_tnd', v_imp_stock + v_loc_stock,
      'cogs_tnd', v_imp_cogs + v_loc_cogs,
      'revenue_tnd', v_imp_rev + v_loc_rev,
      'gross_margin_tnd', (v_imp_rev + v_loc_rev) - (v_imp_cogs + v_loc_cogs)
    )
  );
end;
$$;
revoke all on function public.get_origin_financial_summary(timestamptz, timestamptz) from public;
grant execute on function public.get_origin_financial_summary(timestamptz, timestamptz) to authenticated;

-- =====================================================================
-- 2. Module AUDIT TOTAL (Section 16 P0)
-- =====================================================================
create table if not exists public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  run_by uuid references auth.users(id) on delete set null,
  actor_email text,
  scope text not null default 'full',
  app_version text not null default '1.0.0',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer not null default 0,
  score_100 integer not null default 0 check (score_100 >= 0 and score_100 <= 100),
  methodology text not null default 'Score pondéré sur les contrôles automatisés exécutés (Critique=-20, Majeur=-8, Mineur=-3). Les contrôles NON_TESTE et NON_CONFIGURE sont exclus du dénominateur OK.',
  summary jsonb not null default '{}'::jsonb
);

create index if not exists idx_audit_runs_started on public.audit_runs(started_at desc);

create table if not exists public.audit_findings (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id) on delete cascade,
  domain text not null,
  check_key text not null,
  title_fr text not null,
  title_ar text not null,
  status text not null check (status in ('OK', 'A_SURVEILLER', 'ERREUR', 'NON_TESTE', 'NON_CONFIGURE')),
  severity text not null check (severity in ('critique', 'majeur', 'mineur', 'information')),
  description_fr text not null,
  description_ar text not null,
  impact_fr text,
  probable_cause text,
  recommended_action text,
  entity_type text,
  entity_id text,
  evidence jsonb not null default '{}'::jsonb,
  assigned_to text,
  due_date date,
  resolution_status text not null default 'open' check (resolution_status in ('open', 'in_progress', 'resolved', 'accepted')),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_findings_run on public.audit_findings(run_id);
create index if not exists idx_audit_findings_domain on public.audit_findings(domain);

alter table public.audit_runs enable row level security;
alter table public.audit_findings enable row level security;
grant select, insert, update on table public.audit_runs to authenticated;
grant select, insert, update on table public.audit_findings to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='audit_runs' and policyname='audit_runs_staff_read') then
    create policy "audit_runs_staff_read" on public.audit_runs for select to authenticated
      using (public.has_permission('audit.view') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='audit_findings' and policyname='audit_findings_staff_all') then
    create policy "audit_findings_staff_all" on public.audit_findings for all to authenticated
      using (public.has_permission('audit.view') or public.is_admin())
      with check (public.has_permission('audit.view') or public.is_admin());
  end if;
end $$;

create or replace function public.run_audit_total(
  _scope text default 'full',
  _app_version text default '1.0.0'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_started timestamptz := clock_timestamp();
  v_email text;
  v_cnt integer;
  v_alert_days integer := 7;
  v_crit integer := 0;
  v_maj integer := 0;
  v_min integer := 0;
  v_ok integer := 0;
  v_untested integer := 0;
  v_score integer := 100;
begin
  if not (public.has_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  select email into v_email from auth.users where id = auth.uid();
  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  insert into public.audit_runs (run_by, actor_email, scope, app_version, started_at)
  values (auth.uid(), v_email, coalesce(nullif(btrim(_scope), ''), 'full'), coalesce(nullif(btrim(_app_version), ''), '1.0.0'), v_started)
  returning id into v_run_id;

  -- 1. Catalogue: produits publiés sans image
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and not exists (select 1 from public.product_images pi where pi.product_id = p.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_missing_images',
    'Produits publiés sans image', 'منتجات منشورة بدون صور',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) publié(s) sans visuel.', v_cnt),
    format('%s منتج منشور بدون صور.', v_cnt),
    'Perte de conversion et fiches incomplètes.',
    'Ajouter au moins une image produit dans Catalogue > Produits.',
    jsonb_build_object('count', v_cnt)
  );

  -- 2. Catalogue: promo_price >= price
  select count(*) into v_cnt
  from public.products p
  where p.promo_price is not null and p.promo_price >= p.price;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_invalid_promo',
    'Prix promotionnels incohérents', 'أسعار ترويجية غير متناسقة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) avec prix promo >= prix normal.', v_cnt),
    format('%s منتج بسعر ترويجي أعلى أو يساوي السعر الأصلي.', v_cnt),
    'Affichage trompeur de remise sur le front-office.',
    'Corriger promo_price < price ou supprimer la promotion.',
    jsonb_build_object('count', v_cnt)
  );

  -- 3. Stock: stock négatif
  select count(*) into v_cnt from public.inventory where available < 0 or reserved < 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_negative',
    'Niveaux de stock négatifs', 'كميات مخزون سالبة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s variante(s) avec stock disponible ou réservé négatif.', v_cnt),
    format('%s متغير بمخزون متاح أو محجوز سالب.', v_cnt),
    'Risque de survendre un article indisponible.',
    'Effectuer un inventaire et un ajustement de stock autorisé.',
    jsonb_build_object('count', v_cnt)
  );

  -- 4. Commandes: incohérence de total
  select count(*) into v_cnt
  from public.orders o
  where abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total)) > 0.05;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Commandes', 'orders_total_mismatch',
    'Cohérence des totaux commandes', 'تطابق مجاميع الطلبات',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s commande(s) avec écart entre total et sous-total + livraison - remise.', v_cnt),
    format('%s طلب بفرق في الحساب الإجمالي.', v_cnt),
    'Écart comptable et risque d''erreur d''encaissement COD.',
    'Vérifier les lignes et remises des commandes concernées.',
    jsonb_build_object('count', v_cnt)
  );

  -- 5. COD & Paiements: commandes livrées COD non rapprochées
  select count(*) into v_cnt
  from public.orders o
  where o.status = 'delivered'
    and o.payment_method = 'cod'
    and o.payment_status != 'paid'
    and o.delivered_at < now() - make_interval(days => v_alert_days)
    and not exists (
      select 1 from public.cash_collections cc
      where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected
    );
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'COD & paiements', 'cod_overdue_reconcile',
    'Colis livrés COD non rapprochés', 'طرود مسلمة لم تتم تسويتها مالياً',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s commande(s) COD livrée(s) depuis > %s j sans rapprochement.', v_cnt, v_alert_days),
    format('%s طلب دفع عند الاستلام مسلم منذ أكثر من %s أيام بدون تسوية.', v_cnt, v_alert_days),
    'Retard de trésorerie et risque de perte COD transporteur.',
    'Rapprocher les bordereaux dans Livraison & COD.',
    jsonb_build_object('count', v_cnt, 'threshold_days', v_alert_days)
  );

  -- 6. Importations: dépenses saisies sans allocation de coût rendu
  select count(*) into v_cnt
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Importations', 'import_unallocated_costs',
    'Frais d''import non répartis', 'مصاريف استيراد غير موزعة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s dossier(s) d''import avec frais saisis sans calcul de coût rendu.', v_cnt),
    format('%s ملف استيراد بمصاريف غير موزعة على المنتجات.', v_cnt),
    'Coûts unitaires et marges import incomplets.',
    'Ouvrir Imports & Landed Cost et appliquer la clé de répartition.',
    jsonb_build_object('count', v_cnt)
  );

  -- 7. Achats locaux: commandes en retard de paiement
  select count(*) into v_cnt
  from public.purchase_orders po
  where po.origin_type = 'LOCAL'
    and po.payment_status != 'paid'
    and po.due_date is not null
    and po.due_date < current_date;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Achats locaux', 'local_overdue_payables',
    'Échéances fournisseurs locaux dépassées', 'فواتير موردين محليين متأخرة الدفع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s bon(s) de commande locaux non réglé(s) à échéance dépassée.', v_cnt),
    format('%s أمر شراء محلي متأخر عن تاريخ الاستحقاق.', v_cnt),
    'Risque de blocage d''approvisionnement local.',
    'Planifier le règlement dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 8. Finance: détection potentielle de paiement fournisseur en double
  select count(*) into v_cnt
  from (
    select supplier_id, amount_tnd, date_trunc('day', paid_at)
    from public.supplier_payments
    group by supplier_id, amount_tnd, date_trunc('day', paid_at)
    having count(*) > 1
  ) dup;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Finance', 'finance_duplicate_supplier_payments',
    'Doublons potentiels paiements fournisseurs', 'احتمال تكرار دفعات الموردين',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s groupe(s) de paiements identiques (même fournisseur/montant/jour).', v_cnt),
    format('%s مجموعة دفعات متطابقة لنفس المورد واليوم.', v_cnt),
    'Risque de double décaissement.',
    'Vérifier les références bancaires dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 9. Marketing & SEO: produits publiés sans description FR ou AR
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and (coalesce(btrim(p.description_fr), '') = '' or coalesce(btrim(p.description_ar), '') = '');
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Marketing & SEO', 'seo_missing_bilingual_desc',
    'Descriptions FR/AR incomplètes', 'أوصاف المنتجات بالفرنسية/العربية غير مكتملة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s produit(s) publié(s) sans description complète FR + AR.', v_cnt),
    format('%s منتج منشور بوصف ناقص بالفرنسية أو العربية.', v_cnt),
    'Impact SEO et compréhension client en RTL.',
    'Compléter via Rédaction IA ou fiche produit.',
    jsonb_build_object('count', v_cnt)
  );

  -- 10. Contrôles transparents NON_TESTE / NON_CONFIGURE (Section 16.5 : ne jamais simuler "Tout est OK")
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
  values
    (v_run_id, 'Sécurité', 'sec_mfa_enforcement', 'Vérification MFA administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'A_SURVEILLER', 'information', 'Vérifier que chaque compte administrateur dispose d''un facteur TOTP actif dans Paramètres > Sécurité.', 'تأكد من تفعيل المصادقة الثنائية لكل مسؤول.', 'Activer TOTP sur chaque compte admin/direction.'),
    (v_run_id, 'Sauvegardes', 'backup_restore_drill', 'Test de restauration sauvegarde chiffrée', 'اختبار استعادة النسخة الاحتياطية', 'NON_TESTE', 'information', 'La restauration réelle d''un dump chiffré (db-backup.yml) requiert une validation humaine périodique sur environnement isolé.', 'يتطلب اختبار الاستعادة تحققاً يدوياً دورياً.', 'Exécuter un test de restauration et consigner la date.'),
    (v_run_id, 'Performance', 'perf_load_test_500', 'Test de montée en charge 300–500 cmd/j', 'اختبار التحمل 300-500 طلب/يوم', 'NON_TESTE', 'information', 'Les tests de charge ne s''exécutent pas automatiquement en production.', 'اختبارات التحمل لا تُنفذ تلقائياً في بيئة الإنتاج.', 'Lancer un test de charge sur staging avant pic commercial.');

  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = v_run_id;

  v_score := greatest(0, least(100, 100 - (v_crit * 20) - (v_maj * 8) - (v_min * 3)));

  update public.audit_runs
  set
    finished_at = clock_timestamp(),
    duration_ms = greatest(1, extract(milliseconds from (clock_timestamp() - v_started))::integer),
    score_100 = v_score,
    summary = jsonb_build_object(
      'critique', v_crit,
      'majeur', v_maj,
      'mineur', v_min,
      'ok', v_ok,
      'untested', v_untested
    )
  where id = v_run_id;

  perform public.log_audit_event('audit_total', 'run', 'audit_run', v_run_id::text, format('Audit Total exécuté — Score %s/100', v_score));
  return v_run_id;
end;
$$;
revoke all on function public.run_audit_total(text, text) from public;
grant execute on function public.run_audit_total(text, text) to authenticated;

notify pgrst, 'reload schema';

-- ===== 0062_p0_completion.sql =====
-- 0062: P0 completion — Batch allocation triggers, physical inventory counts,
-- order contact attempts, expanded AUDIT TOTAL checks, and AI monthly budget cap.
-- Additive and idempotent.

-- =====================================================================
-- 1. Automatic batch allocation (FIFO / CMP) & release on cancel/return
-- =====================================================================
alter table public.order_batch_allocations
  add column if not exists released_at timestamptz;

create or replace function public._allocate_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text;
  v_item record;
  v_batch record;
  v_needed integer;
  v_take integer;
  v_cmp_cost numeric(12,3);
  v_count integer := 0;
begin
  select coalesce(stock_valuation_method, 'FIFO')
  into v_method
  from public.store_settings
  limit 1;
  v_method := coalesce(v_method, 'FIFO');

  for v_item in
    select oi.id, oi.variant_id, oi.quantity, oi.unit_cost
    from public.order_items oi
    where oi.order_id = _order_id
      and not exists (
        select 1 from public.order_batch_allocations oba
        where oba.order_item_id = oi.id and oba.released_at is null
      )
  loop
    v_needed := v_item.quantity;

    if v_method = 'CMP' then
      select coalesce(
        sum(sb.quantity_remaining * sb.unit_landed_cost_tnd) / nullif(sum(sb.quantity_remaining), 0),
        coalesce(v_item.unit_cost, 0)
      )::numeric(12,3)
      into v_cmp_cost
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0;
    end if;

    for v_batch in
      select sb.id, sb.origin_type, sb.quantity_remaining, sb.unit_landed_cost_tnd
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0
      order by sb.received_at asc
      for update
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_batch.quantity_remaining);

      update public.stock_batches
      set quantity_remaining = quantity_remaining - v_take
      where id = v_batch.id;

      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id,
        v_item.id,
        v_batch.id,
        v_batch.origin_type,
        v_take,
        case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end,
        v_method
      );

      v_needed := v_needed - v_take;
      v_count := v_count + 1;
    end loop;

    if v_needed > 0 then
      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id, v_item.id, null, 'LOCAL', v_needed, coalesce(v_item.unit_cost, 0), v_method
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._allocate_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public.allocate_order_batches(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  return public._allocate_order_batches_internal(_order_id);
end;
$$;
revoke all on function public.allocate_order_batches(uuid) from public;
grant execute on function public.allocate_order_batches(uuid) to authenticated;

create or replace function public._release_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alloc record;
  v_count integer := 0;
begin
  for v_alloc in
    select id, batch_id, quantity
    from public.order_batch_allocations
    where order_id = _order_id and released_at is null
    for update
  loop
    if v_alloc.batch_id is not null then
      update public.stock_batches
      set quantity_remaining = quantity_remaining + v_alloc.quantity
      where id = v_alloc.batch_id;
    end if;

    update public.order_batch_allocations
    set released_at = now()
    where id = v_alloc.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._release_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public._trg_orders_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered')
     and old.status is distinct from new.status then
    perform public._allocate_order_batches_internal(new.id);
  elsif new.status in ('cancelled', 'returned')
     and old.status is distinct from new.status then
    perform public._release_order_batches_internal(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_batch_allocation on public.orders;
create trigger trg_orders_batch_allocation
  after update of status on public.orders
  for each row
  execute function public._trg_orders_batch_allocation();

-- Update get_origin_financial_summary to exclude released allocations
create or replace function public.get_origin_financial_summary(
  _from timestamptz default null,
  _to timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_method text;
  v_imp_po numeric(12,3) := 0;
  v_loc_po numeric(12,3) := 0;
  v_imp_paid numeric(12,3) := 0;
  v_loc_paid numeric(12,3) := 0;
  v_imp_stock numeric(12,3) := 0;
  v_loc_stock numeric(12,3) := 0;
  v_imp_cogs numeric(12,3) := 0;
  v_loc_cogs numeric(12,3) := 0;
  v_imp_rev numeric(12,3) := 0;
  v_loc_rev numeric(12,3) := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(stock_valuation_method, 'FIFO') into v_method from public.store_settings limit 1;

  select
    coalesce(sum(case when origin_type = 'IMPORT' then total_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then total_tnd else 0 end), 0)
  into v_imp_po, v_loc_po
  from public.purchase_orders
  where status != 'CANCELLED'
    and (_from is null or created_at >= _from)
    and (_to is null or created_at <= _to);

  select
    coalesce(sum(case when s.origin_type = 'IMPORT' then sp.amount_tnd else 0 end), 0),
    coalesce(sum(case when s.origin_type = 'LOCAL' then sp.amount_tnd else 0 end), 0)
  into v_imp_paid, v_loc_paid
  from public.supplier_payments sp
  join public.suppliers s on s.id = sp.supplier_id
  where (_from is null or sp.paid_at >= _from)
    and (_to is null or sp.paid_at <= _to);

  select
    coalesce(sum(case when origin_type = 'IMPORT' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0)
  into v_imp_stock, v_loc_stock
  from public.stock_batches
  where quantity_remaining > 0;

  select
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oi.unit_price else 0 end), 0)
  into v_imp_cogs, v_loc_cogs, v_imp_rev, v_loc_rev
  from public.order_batch_allocations oba
  join public.order_items oi on oi.id = oba.order_item_id
  join public.orders o on o.id = oba.order_id
  where oba.released_at is null
    and o.archived_at is null
    and o.status not in ('cancelled', 'returned')
    and (_from is null or o.created_at >= _from)
    and (_to is null or o.created_at <= _to);

  return jsonb_build_object(
    'valuation_method', coalesce(v_method, 'FIFO'),
    'import', jsonb_build_object(
      'purchases_tnd', v_imp_po,
      'paid_tnd', v_imp_paid,
      'payable_tnd', greatest(v_imp_po - v_imp_paid, 0),
      'stock_value_tnd', v_imp_stock,
      'cogs_tnd', v_imp_cogs,
      'revenue_tnd', v_imp_rev,
      'gross_margin_tnd', v_imp_rev - v_imp_cogs
    ),
    'local', jsonb_build_object(
      'purchases_tnd', v_loc_po,
      'paid_tnd', v_loc_paid,
      'payable_tnd', greatest(v_loc_po - v_loc_paid, 0),
      'stock_value_tnd', v_loc_stock,
      'cogs_tnd', v_loc_cogs,
      'revenue_tnd', v_loc_rev,
      'gross_margin_tnd', v_loc_rev - v_loc_cogs
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', v_imp_po + v_loc_po,
      'paid_tnd', v_imp_paid + v_loc_paid,
      'payable_tnd', greatest((v_imp_po + v_loc_po) - (v_imp_paid + v_loc_paid), 0),
      'stock_value_tnd', v_imp_stock + v_loc_stock,
      'cogs_tnd', v_imp_cogs + v_loc_cogs,
      'revenue_tnd', v_imp_rev + v_loc_rev,
      'gross_margin_tnd', (v_imp_rev + v_loc_rev) - (v_imp_cogs + v_loc_cogs)
    )
  );
end;
$$;

-- Backfill active confirmed+ orders that were created before trigger existed
do $$
declare
  v_oid uuid;
begin
  for v_oid in
    select id from public.orders
    where archived_at is null
      and status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered')
  loop
    perform public._allocate_order_batches_internal(v_oid);
  end loop;
end $$;

-- =====================================================================
-- 2. Physical inventory counts (Section 6)
-- =====================================================================
create table if not exists public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  count_type text not null default 'cycle' check (count_type in ('full', 'cycle')),
  status text not null default 'draft' check (status in ('draft', 'validated')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  validated_by uuid references auth.users(id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.inventory_counts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  expected_qty integer not null default 0,
  counted_qty integer not null default 0,
  variance_qty integer generated always as (counted_qty - expected_qty) stored,
  reason text,
  applied boolean not null default false
);

create index if not exists idx_inventory_count_lines_count on public.inventory_count_lines(count_id);

alter table public.inventory_counts enable row level security;
alter table public.inventory_count_lines enable row level security;
grant select, insert, update on table public.inventory_counts to authenticated;
grant select, insert, update on table public.inventory_count_lines to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='inventory_counts' and policyname='inventory_counts_staff') then
    create policy "inventory_counts_staff" on public.inventory_counts for all to authenticated
      using (public.has_permission('inventory.manage') or public.is_admin())
      with check (public.has_permission('inventory.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='inventory_count_lines' and policyname='inventory_count_lines_staff') then
    create policy "inventory_count_lines_staff" on public.inventory_count_lines for all to authenticated
      using (public.has_permission('inventory.manage') or public.is_admin())
      with check (public.has_permission('inventory.manage') or public.is_admin());
  end if;
end $$;

create or replace function public.validate_inventory_count(_count_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cnt public.inventory_counts;
  v_line record;
  v_applied integer := 0;
begin
  if not (public.has_permission('inventory.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  select * into v_cnt from public.inventory_counts where id = _count_id for update;
  if not found then raise exception 'count_not_found'; end if;
  if v_cnt.status = 'validated' then raise exception 'already_validated'; end if;

  for v_line in
    select * from public.inventory_count_lines where count_id = _count_id and not applied
  loop
    if v_line.variance_qty <> 0 then
      if coalesce(length(btrim(v_line.reason)), 0) < 2 then
        raise exception 'reason_required_for_variance';
      end if;
      if v_line.variance_qty > 0 then
        perform public.adjust_inventory(v_line.variant_id, 'restock', v_line.variance_qty, 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason);
      else
        perform public.adjust_inventory(v_line.variant_id, 'remove', abs(v_line.variance_qty), 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason);
      end if;
      v_applied := v_applied + 1;
    end if;

    update public.inventory_count_lines set applied = true where id = v_line.id;
  end loop;

  update public.inventory_counts
  set status = 'validated', validated_by = auth.uid(), validated_at = now()
  where id = _count_id;

  perform public.log_audit_event('inventory', 'validate_count', 'inventory_count', _count_id::text, format('Inventaire %s validé (%s écart(s))', v_cnt.reference, v_applied));
  return v_applied;
end;
$$;
revoke all on function public.validate_inventory_count(uuid) from public;
grant execute on function public.validate_inventory_count(uuid) to authenticated;

-- =====================================================================
-- 3. Order contact attempts (Section 4.2)
-- =====================================================================
create table if not exists public.order_contact_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  channel text not null default 'phone' check (channel in ('phone', 'whatsapp', 'sms')),
  outcome text not null check (outcome in ('answered', 'no_answer', 'unreachable', 'wrong_number', 'callback_requested')),
  reason_code text,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_contact_attempts_order on public.order_contact_attempts(order_id, created_at desc);

alter table public.order_contact_attempts enable row level security;
grant select, insert on table public.order_contact_attempts to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='order_contact_attempts' and policyname='order_contact_attempts_staff') then
    create policy "order_contact_attempts_staff" on public.order_contact_attempts for all to authenticated
      using (public.is_staff())
      with check (public.is_staff());
  end if;
end $$;

-- =====================================================================
-- 4. AI monthly budget cap & global kill switch (Section 14)
-- =====================================================================
alter table public.ai_provider_settings
  add column if not exists ai_enabled boolean not null default true,
  add column if not exists monthly_budget_usd numeric(10,2);

-- =====================================================================
-- 5. Expanded run_audit_total covering Delivery, CRM, Outbox & Batches
-- =====================================================================
create or replace function public.run_audit_total(
  _scope text default 'full',
  _app_version text default '1.0.0'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_started timestamptz := clock_timestamp();
  v_email text;
  v_cnt integer;
  v_alert_days integer := 7;
  v_crit integer := 0;
  v_maj integer := 0;
  v_min integer := 0;
  v_ok integer := 0;
  v_untested integer := 0;
  v_score integer := 100;
begin
  if auth.uid() is not null and not (public.has_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if auth.uid() is not null then
    select email into v_email from auth.users where id = auth.uid();
  else
    v_email := 'system-cron';
  end if;
  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  insert into public.audit_runs (run_by, actor_email, scope, app_version, started_at)
  values (auth.uid(), v_email, coalesce(nullif(btrim(_scope), ''), 'full'), coalesce(nullif(btrim(_app_version), ''), '1.0.0'), v_started)
  returning id into v_run_id;

  -- 1. Catalogue: produits publiés sans image
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and not exists (select 1 from public.product_images pi where pi.product_id = p.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_missing_images',
    'Produits publiés sans image', 'منتجات منشورة بدون صور',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) publié(s) sans visuel.', v_cnt),
    format('%s منتج منشور بدون صور.', v_cnt),
    'Perte de conversion et fiches incomplètes.',
    'Ajouter au moins une image produit dans Catalogue > Produits.',
    jsonb_build_object('count', v_cnt)
  );

  -- 2. Catalogue: promo_price >= price
  select count(*) into v_cnt
  from public.products p
  where p.promo_price is not null and p.promo_price >= p.price;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_invalid_promo',
    'Prix promotionnels incohérents', 'أسعار ترويجية غير متناسقة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) avec prix promo >= prix normal.', v_cnt),
    format('%s منتج بسعر ترويجي أعلى أو يساوي السعر الأصلي.', v_cnt),
    'Affichage trompeur de remise sur le front-office.',
    'Corriger promo_price < price ou supprimer la promotion.',
    jsonb_build_object('count', v_cnt)
  );

  -- 3. Stock: stock négatif
  select count(*) into v_cnt from public.inventory where available < 0 or reserved < 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_negative',
    'Niveaux de stock négatifs', 'كميات مخزون سالبة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s variante(s) avec stock disponible ou réservé négatif.', v_cnt),
    format('%s متغير بمخزون متاح أو محجوز سالب.', v_cnt),
    'Risque de survendre un article indisponible.',
    'Effectuer un inventaire et un ajustement de stock autorisé.',
    jsonb_build_object('count', v_cnt)
  );

  -- 4. Stock & Lots: lots sans coût unitaire
  select count(*) into v_cnt from public.stock_batches where quantity_remaining > 0 and unit_landed_cost_tnd <= 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_batches_missing_cost',
    'Lots en stock sans coût unitaire', 'دفعات مخزون بدون تكلفة وحدة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s lot(s) actif(s) avec coût rendu <= 0 TND.', v_cnt),
    format('%s دفعة نشطة بتكلفة تساوي أو تقل عن 0 د.ت.', v_cnt),
    'Marges brutes surestimées.',
    'Vérifier les coûts d''achat ou la répartition du coût rendu.',
    jsonb_build_object('count', v_cnt)
  );

  -- 5. Commandes: incohérence de total
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total)) > 0.05;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Commandes', 'orders_total_mismatch',
    'Cohérence des totaux commandes', 'تطابق مجاميع الطلبات',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s commande(s) avec écart entre total et sous-total + livraison - remise.', v_cnt),
    format('%s طلب بفرق في الحساب الإجمالي.', v_cnt),
    'Écart comptable et risque d''erreur d''encaissement COD.',
    'Vérifier les lignes et remises des commandes concernées.',
    jsonb_build_object('count', v_cnt)
  );

  -- 6. COD & Paiements: commandes livrées COD non rapprochées
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and o.status = 'delivered'
    and o.payment_method = 'cod'
    and o.payment_status != 'paid'
    and o.delivered_at < now() - make_interval(days => v_alert_days)
    and not exists (
      select 1 from public.cash_collections cc
      where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected
    );
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'COD & paiements', 'cod_overdue_reconcile',
    'Colis livrés COD non rapprochés', 'طرود مسلمة لم تتم تسويتها مالياً',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s commande(s) COD livrée(s) depuis > %s j sans rapprochement.', v_cnt, v_alert_days),
    format('%s طلب دفع عند الاستلام مسلم منذ أكثر من %s أيام بدون تسوية.', v_cnt, v_alert_days),
    'Retard de trésorerie et risque de perte COD transporteur.',
    'Rapprocher les bordereaux dans Livraison & COD.',
    jsonb_build_object('count', v_cnt, 'threshold_days', v_alert_days)
  );

  -- 7. Livraison: expéditions sans numéro de suivi
  select count(*) into v_cnt
  from public.delivery_shipments ds
  where ds.status in ('picked_up', 'in_transit', 'out_for_delivery')
    and coalesce(btrim(ds.tracking_number), '') = '';
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Livraison', 'delivery_missing_tracking',
    'Expéditions en cours sans numéro de suivi', 'شحنات جارية بدون رقم تتبع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s expédition(s) en transit sans numéro de suivi.', v_cnt),
    format('%s شحنة في الطريق بدون رقم تتبع.', v_cnt),
    'Impossibilité de tracer le colis côté client et SAV.',
    'Compléter le numéro de bordereau dans Livraison & COD.',
    jsonb_build_object('count', v_cnt)
  );

  -- 8. Importations: dépenses saisies sans allocation de coût rendu
  select count(*) into v_cnt
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Importations', 'import_unallocated_costs',
    'Frais d''import non répartis', 'مصاريف استيراد غير موزعة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s dossier(s) d''import avec frais saisis sans calcul de coût rendu.', v_cnt),
    format('%s ملف استيراد بمصاريف غير موزعة على المنتجات.', v_cnt),
    'Coûts unitaires et marges import incomplets.',
    'Ouvrir Imports & Landed Cost et appliquer la clé de répartition.',
    jsonb_build_object('count', v_cnt)
  );

  -- 9. Achats locaux: commandes en retard de paiement
  select count(*) into v_cnt
  from public.purchase_orders po
  where po.origin_type = 'LOCAL'
    and po.payment_status != 'paid'
    and po.due_date is not null
    and po.due_date < current_date;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Achats locaux', 'local_overdue_payables',
    'Échéances fournisseurs locaux dépassées', 'فواتير موردين محليين متأخرة الدفع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s bon(s) de commande locaux non réglé(s) à échéance dépassée.', v_cnt),
    format('%s أمر شراء محلي متأخر عن تاريخ الاستحقاق.', v_cnt),
    'Risque de blocage d''approvisionnement local.',
    'Planifier le règlement dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 10. Finance: détection potentielle de paiement fournisseur en double
  select count(*) into v_cnt
  from (
    select supplier_id, amount_tnd, date_trunc('day', paid_at)
    from public.supplier_payments
    group by supplier_id, amount_tnd, date_trunc('day', paid_at)
    having count(*) > 1
  ) dup;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Finance', 'finance_duplicate_supplier_payments',
    'Doublons potentiels paiements fournisseurs', 'احتمال تكرار دفعات الموردين',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s groupe(s) de paiements identiques (même fournisseur/montant/jour).', v_cnt),
    format('%s مجموعة دفعات متطابقة لنفس المورد واليوم.', v_cnt),
    'Risque de double décaissement.',
    'Vérifier les références bancaires dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 11. CRM: doublons de téléphone dans les contacts actifs
  select count(*) into v_cnt
  from (
    select btrim(phone)
    from public.crm_contacts
    where not is_archived and coalesce(btrim(phone), '') <> ''
    group by btrim(phone)
    having count(*) > 1
  ) dup_phone;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'CRM & service', 'crm_duplicate_phones',
    'Doublons de numéros clients CRM', 'أرقام هواتف مكررة في إدارة العملاء',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s numéro(s) de téléphone présent(s) sur plusieurs fiches CRM actives.', v_cnt),
    format('%s رقم هاتف مكرر في ملفات العملاء.', v_cnt),
    'Historique client fragmenté.',
    'Fusionner ou archiver les fiches en double dans Clients & CRM.',
    jsonb_build_object('count', v_cnt)
  );

  -- 12. Intégrations: notifications en échec définitif
  if to_regclass('public.notification_outbox') is not null then
    execute 'select count(*) from public.notification_outbox where status in (''failed'', ''dead'')' into v_cnt;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'Notifications en échec (Email/SMS/WhatsApp)', 'إشعارات فاشلة في صندوق الإرسال',
      case when v_cnt > 0 then 'ERREUR' else 'OK' end,
      case when v_cnt > 0 then 'majeur' else 'information' end,
      format('%s message(s) en erreur ou abandonné(s) dans notification_outbox.', v_cnt),
      format('%s رسالة فاشلة في صندوق الإشعارات.', v_cnt),
      'Clients non notifiés des confirmations ou expéditions.',
      'Vérifier les clés API Email/SMS/WhatsApp et relancer via Notifications.',
      jsonb_build_object('count', v_cnt)
    );
  else
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'File notifications (outbox)', 'صندوق الإشعارات',
      'NON_CONFIGURE', 'information',
      'La table notification_outbox (migration 0051) n''est pas encore activée.',
      'جدول notification_outbox غير مفعل بعد.',
      'Appliquer la migration 0051_notification_outbox.sql.'
    );
  end if;

  -- 13. Marketing & SEO: produits publiés sans description FR ou AR
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and (coalesce(btrim(p.description_fr), '') = '' or coalesce(btrim(p.description_ar), '') = '');
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Marketing & SEO', 'seo_missing_bilingual_desc',
    'Descriptions FR/AR incomplètes', 'أوصاف المنتجات بالفرنسية/العربية غير مكتملة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s produit(s) publié(s) sans description complète FR + AR.', v_cnt),
    format('%s منتج منشور بوصف ناقص بالفرنسية أو العربية.', v_cnt),
    'Impact SEO et compréhension client en RTL.',
    'Compléter via Rédaction IA ou fiche produit.',
    jsonb_build_object('count', v_cnt)
  );

  -- 14. Contrôles transparents NON_TESTE / NON_CONFIGURE (Section 16.5)
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
  values
    (v_run_id, 'Sécurité', 'sec_mfa_enforcement', 'Vérification MFA administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'A_SURVEILLER', 'information', 'MFA AAL2 requis pour les accès administrateurs ; vérifier que chaque compte admin a un facteur TOTP actif.', 'المصادقة الثنائية مطلوبة للمسؤولين.', 'Activer TOTP sur chaque compte admin/direction dans Paramètres > Sécurité & MFA.'),
    (v_run_id, 'Sauvegardes', 'backup_restore_drill', 'Test de restauration sauvegarde chiffrée', 'اختبار استعادة النسخة الاحتياطية', 'NON_TESTE', 'information', 'La restauration réelle d''un dump chiffré (db-backup.yml) requiert une validation humaine périodique sur environnement isolé.', 'يتطلب اختبار الاستعادة تحققاً يدوياً دورياً.', 'Exécuter un test de restauration et consigner la date.'),
    (v_run_id, 'Performance', 'perf_load_test_500', 'Test de montée en charge 300–500 cmd/j', 'اختبار التحمل 300-500 طلب/يوم', 'NON_TESTE', 'information', 'Les tests de charge ne s''exécutent pas automatiquement en production.', 'اختبارات التحمل لا تُنفذ تلقائياً في بيئة الإنتاج.', 'Lancer un test de charge sur staging avant pic commercial.');

  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = v_run_id;

  v_score := greatest(0, least(100, 100 - (v_crit * 20) - (v_maj * 8) - (v_min * 3)));

  update public.audit_runs
  set
    finished_at = clock_timestamp(),
    duration_ms = greatest(1, extract(milliseconds from (clock_timestamp() - v_started))::integer),
    score_100 = v_score,
    summary = jsonb_build_object(
      'critique', v_crit,
      'majeur', v_maj,
      'mineur', v_min,
      'ok', v_ok,
      'untested', v_untested
    )
  where id = v_run_id;

  perform public.log_audit_event('audit_total', 'run', 'audit_run', v_run_id::text, format('Audit Total exécuté — Score %s/100', v_score));
  return v_run_id;
end;
$$;
revoke all on function public.run_audit_total(text, text) from public;
grant execute on function public.run_audit_total(text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ===== 0063_lot_a_p0_integrity_security.sql =====
-- 0063: Lot A P0 integrity, COD/ERP/batch synchronization & security hardening.
-- Additive and idempotent. Never modifies already-applied migrations.

-- =====================================================================
-- 1. Granular RBAC helper for operational RPCs (Section 17)
--    - Admins / super_admin always allowed.
--    - Staff with assigned RBAC roles MUST hold the exact permission
--      (blocks analyst / marketing_manager from mutating orders/stock/finance).
--    - Legacy staff without RBAC rows falls back to is_staff().
-- =====================================================================
create or replace function public.has_staff_permission(_perm text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.is_admin()
    or (
      case
        when exists (select 1 from public.user_rbac_roles ur where ur.user_id = (select auth.uid()))
          then public.has_permission(_perm)
        else public.is_staff()
      end
    );
$$;

revoke all on function public.has_staff_permission(text) from public;
grant execute on function public.has_staff_permission(text) to authenticated;

-- Tighten core operational RPCs with granular permission checks
create or replace function public.update_order_status(
  _order_id uuid,
  _status public.order_status,
  _note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('orders.manage') or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;
  perform public._apply_order_status(_order_id, _status, _note, auth.uid());
end;
$$;
revoke all on function public.update_order_status(uuid, public.order_status, text) from public;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;

create or replace function public.adjust_inventory(
  _variant_id uuid,
  _action text,
  _quantity int,
  _reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost numeric(12,3);
  v_mid uuid;
begin
  if not public.has_staff_permission('inventory.manage') then
    raise exception 'forbidden';
  end if;
  if coalesce(length(trim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  if _quantity is null or _quantity <= 0 or _quantity > 100000 then raise exception 'invalid_quantity'; end if;

  case _action
    when 'restock'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'restock', _reason, null, null, auth.uid());
    when 'initial'          then perform public._move_stock(_variant_id, null, 'available', _quantity, 'initial', _reason, null, null, auth.uid());
    when 'remove'           then perform public._move_stock(_variant_id, 'available', null, _quantity, 'removal', _reason, null, null, auth.uid());
    when 'damage'           then perform public._move_stock(_variant_id, 'available', 'damaged', _quantity, 'damage', _reason, null, null, auth.uid());
    when 'repair_damaged'   then perform public._move_stock(_variant_id, 'damaged', 'available', _quantity, 'damage_repaired', _reason, null, null, auth.uid());
    when 'writeoff_damaged' then perform public._move_stock(_variant_id, 'damaged', null, _quantity, 'damage_writeoff', _reason, null, null, auth.uid());
    when 'incoming'         then perform public._move_stock(_variant_id, null, 'incoming', _quantity, 'incoming', _reason, null, null, auth.uid());
    when 'receive_incoming' then perform public._move_stock(_variant_id, 'incoming', 'available', _quantity, 'incoming_received', _reason, null, null, auth.uid());
    else raise exception 'invalid_action';
  end case;

  if _action = 'damage' then
    select cost into v_cost from public.variant_costs where variant_id = _variant_id;
    select id into v_mid from public.inventory_movements where variant_id = _variant_id order by created_at desc limit 1;
    insert into public.finance_entries(entry_type, amount, variant_id, dedupe_key, created_by, note)
    values ('damage_loss', coalesce(v_cost, 0) * _quantity, _variant_id, 'damage:' || v_mid, auth.uid(), left(_reason, 300))
    on conflict (dedupe_key) do nothing;
  end if;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'inventory',
      'inventory.adjust_' || _action,
      format('Ajustement stock (%s ×%s) : %s', _action, _quantity, left(trim(_reason), 200)),
      'product_variant',
      _variant_id::text,
      jsonb_build_object('action', _action, 'quantity', _quantity, 'reason', left(trim(_reason), 200))
    );
  end if;
end;
$$;
revoke all on function public.adjust_inventory(uuid, text, int, text) from public;
grant execute on function public.adjust_inventory(uuid, text, int, text) to authenticated;

create or replace function public.set_low_stock_threshold(_variant_id uuid, _threshold int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('inventory.manage') then
    raise exception 'forbidden';
  end if;
  if _threshold is null or _threshold < 0 or _threshold > 100000 then raise exception 'invalid_threshold'; end if;
  update public.inventory set low_stock_threshold = _threshold, updated_at = now() where variant_id = _variant_id;
end;
$$;
revoke all on function public.set_low_stock_threshold(uuid, int) from public;
grant execute on function public.set_low_stock_threshold(uuid, int) to authenticated;

create or replace function public.allocate_order_batches(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('orders.manage') or public.has_staff_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  return public._allocate_order_batches_internal(_order_id);
end;
$$;
revoke all on function public.allocate_order_batches(uuid) from public;
grant execute on function public.allocate_order_batches(uuid) to authenticated;

-- =====================================================================
-- 2. Stock Batches: supplier_id + accurate IMPORT/LOCAL origin on receive
-- =====================================================================
alter table public.stock_batches
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create index if not exists idx_stock_batches_supplier on public.stock_batches(supplier_id);

update public.stock_batches sb
set
  supplier_id = coalesce(sb.supplier_id, po.supplier_id),
  origin_type = case
    when sb.shipment_id is not null or po.origin_type = 'IMPORT' then 'IMPORT'
    else 'LOCAL'
  end
from public.purchase_orders po
where sb.purchase_order_id = po.id;

create or replace function public.receive_purchase_order_item(
  _po_item_id uuid,
  _qty integer,
  _shipment_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.purchase_order_items%rowtype;
  v_po public.purchase_orders%rowtype;
  v_remaining integer;
  v_unit_tnd numeric(12,3);
  v_batch_code text;
  v_all_received boolean;
  v_new_status text;
  v_wh_id uuid;
  v_resolved_shipment_id uuid;
  v_origin text;
begin
  if not (public.has_staff_permission('purchases.manage') or public.has_staff_permission('inventory.manage')) then
    raise exception 'forbidden';
  end if;
  if _qty is null or _qty <= 0 then
    raise exception 'La quantité reçue doit être supérieure à 0.';
  end if;

  select * into v_item from public.purchase_order_items where id = _po_item_id for update;
  if not found then
    raise exception 'Ligne de commande fournisseur introuvable.';
  end if;

  select * into v_po from public.purchase_orders where id = v_item.purchase_order_id for update;
  if v_po.status in ('CANCELLED', 'CLOSED') then
    raise exception 'Impossible de réceptionner un bon de commande annulé ou clôturé.';
  end if;

  v_remaining := v_item.quantity_ordered - v_item.quantity_received;
  if _qty > v_remaining then
    raise exception 'Quantité reçue (%) supérieure au reliquat (%).', _qty, v_remaining;
  end if;

  -- Resolve linked import shipment if omitted by caller
  v_resolved_shipment_id := _shipment_id;
  if v_resolved_shipment_id is null then
    select id into v_resolved_shipment_id
    from public.import_shipments
    where purchase_order_id = v_po.id
    order by created_at desc
    limit 1;
  end if;

  v_origin := case
    when v_resolved_shipment_id is not null or v_po.origin_type = 'IMPORT' then 'IMPORT'
    else 'LOCAL'
  end;

  v_unit_tnd := coalesce(v_item.landed_unit_cost_tnd, round(v_item.unit_cost_foreign * v_po.exchange_rate, 3));
  v_batch_code := v_po.po_number || '-' || to_char(now(), 'YYMMDD-HH24MI');

  select coalesce(v_po.warehouse_id, (select id from public.warehouses where is_default = true limit 1))
  into v_wh_id;

  update public.purchase_order_items
  set quantity_received = quantity_received + _qty
  where id = _po_item_id;

  insert into public.stock_batches (
    batch_code, variant_id, product_id, warehouse_id, supplier_id,
    purchase_order_id, shipment_id, origin_type,
    quantity_initial, quantity_remaining, unit_landed_cost_tnd
  )
  values (
    v_batch_code, v_item.variant_id, v_item.product_id, v_wh_id, v_po.supplier_id,
    v_po.id, v_resolved_shipment_id, v_origin,
    _qty, _qty, v_unit_tnd
  );

  insert into public.inventory (variant_id, available, reserved, low_stock_threshold)
  values (v_item.variant_id, _qty, 0, 5)
  on conflict (variant_id) do update
    set available = public.inventory.available + _qty,
        updated_at = now();

  insert into public.inventory_movements (
    variant_id, sku, movement_type, quantity, to_bucket, reason, created_by
  )
  values (
    v_item.variant_id, v_item.sku, 'incoming_received', _qty, 'available',
    'Réception ' || v_origin || ' ' || v_po.po_number || ' (lot ' || v_batch_code || ' · ' || v_unit_tnd || ' DT)',
    auth.uid()
  );

  update public.products set landed_cost = v_unit_tnd, updated_at = now() where id = v_item.product_id;
  insert into public.variant_costs (variant_id, cost)
  values (v_item.variant_id, v_unit_tnd)
  on conflict (variant_id) do update
    set cost = excluded.cost, updated_at = now();

  select not exists (
    select 1 from public.purchase_order_items
    where purchase_order_id = v_po.id and quantity_received < quantity_ordered
  ) into v_all_received;

  v_new_status := case when v_all_received then 'RECEIVED' else 'PARTIALLY_RECEIVED' end;
  update public.purchase_orders set status = v_new_status, updated_at = now() where id = v_po.id;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'erp',
      'purchases.item_received',
      'Réception stock ' || v_origin || ' +' || _qty || ' × ' || v_item.sku || ' (' || v_po.po_number || ')',
      'purchase_order',
      v_po.id::text,
      jsonb_build_object(
        'po_item_id', _po_item_id,
        'qty', _qty,
        'origin_type', v_origin,
        'batch_code', v_batch_code,
        'unit_landed_cost_tnd', v_unit_tnd
      )
    );
  end if;

  return jsonb_build_object(
    'status', v_new_status,
    'origin_type', v_origin,
    'batch_code', v_batch_code,
    'unit_landed_cost_tnd', v_unit_tnd
  );
end;
$$;
revoke all on function public.receive_purchase_order_item(uuid, integer, uuid) from public;
grant execute on function public.receive_purchase_order_item(uuid, integer, uuid) to authenticated;

-- =====================================================================
-- 3. Automatic purchase_orders.payment_status sync on supplier_payments
-- =====================================================================
create or replace function public._sync_purchase_order_payment_status(_po_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total numeric(12,3);
  v_paid numeric(12,3);
  v_status text;
begin
  if _po_id is null then
    return;
  end if;

  select total_tnd into v_total from public.purchase_orders where id = _po_id;
  if not found then
    return;
  end if;

  select coalesce(sum(amount_tnd), 0) into v_paid
  from public.supplier_payments
  where purchase_order_id = _po_id;

  if v_paid <= 0 then
    v_status := 'unpaid';
  elsif v_total > 0 and v_paid >= (v_total - 0.005) then
    v_status := 'paid';
  else
    v_status := 'partial';
  end if;

  update public.purchase_orders
  set payment_status = v_status, updated_at = now()
  where id = _po_id and payment_status is distinct from v_status;
end;
$$;
revoke all on function public._sync_purchase_order_payment_status(uuid) from public, anon, authenticated;

create or replace function public._trg_supplier_payments_sync_po()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public._sync_purchase_order_payment_status(old.purchase_order_id);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.purchase_order_id is distinct from new.purchase_order_id then
    perform public._sync_purchase_order_payment_status(old.purchase_order_id);
  end if;

  perform public._sync_purchase_order_payment_status(new.purchase_order_id);
  return new;
end;
$$;

drop trigger if exists trg_supplier_payments_sync_po on public.supplier_payments;
create trigger trg_supplier_payments_sync_po
  after insert or update or delete on public.supplier_payments
  for each row
  execute function public._trg_supplier_payments_sync_po();

-- Backfill existing PO payment statuses
do $$
declare
  v_po_id uuid;
begin
  for v_po_id in select distinct purchase_order_id from public.supplier_payments where purchase_order_id is not null loop
    perform public._sync_purchase_order_payment_status(v_po_id);
  end loop;
end $$;

-- =====================================================================
-- 4. FIFO / CMP batch allocation: POS/exchange INSERT + real COGS sync
--    + safe release on damaged returns
-- =====================================================================
create or replace function public._allocate_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text;
  v_item record;
  v_batch record;
  v_needed integer;
  v_take integer;
  v_cmp_cost numeric(12,3);
  v_count integer := 0;
  v_alloc_total_cost numeric(14,3);
  v_alloc_qty integer;
  v_has_real_batch boolean;
begin
  select coalesce(stock_valuation_method, 'FIFO')
  into v_method
  from public.store_settings
  limit 1;
  v_method := coalesce(v_method, 'FIFO');

  for v_item in
    select oi.id, oi.variant_id, oi.quantity, oi.unit_cost
    from public.order_items oi
    where oi.order_id = _order_id
      and not exists (
        select 1 from public.order_batch_allocations oba
        where oba.order_item_id = oi.id and oba.released_at is null
      )
  loop
    v_needed := v_item.quantity;
    v_alloc_total_cost := 0;
    v_alloc_qty := 0;
    v_has_real_batch := false;

    if v_method = 'CMP' then
      select coalesce(
        sum(sb.quantity_remaining * sb.unit_landed_cost_tnd) / nullif(sum(sb.quantity_remaining), 0),
        coalesce(v_item.unit_cost, 0)
      )::numeric(12,3)
      into v_cmp_cost
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0;
    end if;

    for v_batch in
      select sb.id, sb.origin_type, sb.quantity_remaining, sb.unit_landed_cost_tnd
      from public.stock_batches sb
      where sb.variant_id = v_item.variant_id and sb.quantity_remaining > 0
      order by sb.received_at asc
      for update
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_batch.quantity_remaining);

      update public.stock_batches
      set quantity_remaining = quantity_remaining - v_take
      where id = v_batch.id;

      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id,
        v_item.id,
        v_batch.id,
        v_batch.origin_type,
        v_take,
        case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end,
        v_method
      );

      v_alloc_total_cost := v_alloc_total_cost + (v_take * case when v_method = 'CMP' then coalesce(v_cmp_cost, v_batch.unit_landed_cost_tnd) else v_batch.unit_landed_cost_tnd end);
      v_alloc_qty := v_alloc_qty + v_take;
      v_has_real_batch := true;
      v_needed := v_needed - v_take;
      v_count := v_count + 1;
    end loop;

    if v_needed > 0 then
      insert into public.order_batch_allocations (
        order_id, order_item_id, batch_id, origin_type, quantity, unit_cost_tnd, valuation_method
      ) values (
        _order_id, v_item.id, null, 'LOCAL', v_needed, coalesce(v_item.unit_cost, 0), v_method
      );
      v_alloc_total_cost := v_alloc_total_cost + (v_needed * coalesce(v_item.unit_cost, 0));
      v_alloc_qty := v_alloc_qty + v_needed;
      v_count := v_count + 1;
    end if;

    -- Keep order_items.unit_cost aligned with real FIFO/CMP batch cost when real stock batches were allocated
    if v_has_real_batch and v_alloc_qty > 0 then
      update public.order_items
      set unit_cost = round(v_alloc_total_cost / v_alloc_qty, 3)
      where id = v_item.id;
    end if;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._allocate_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public._release_order_batches_internal(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alloc record;
  v_damaged_qty integer;
  v_restore_qty integer;
  v_count integer := 0;
begin
  for v_alloc in
    select id, order_item_id, batch_id, quantity
    from public.order_batch_allocations
    where order_id = _order_id and released_at is null
    for update
  loop
    -- Never return damaged/unsellable returned units back into sellable stock_batches
    select coalesce(sum(ri.quantity), 0)
    into v_damaged_qty
    from public.return_items ri
    join public.returns rt on rt.id = ri.return_id
    where rt.order_id = _order_id
      and ri.order_item_id = v_alloc.order_item_id
      and ri.processed_at is not null
      and ri.condition in ('damaged', 'unsellable');

    v_restore_qty := greatest(0, v_alloc.quantity - coalesce(v_damaged_qty, 0));

    if v_alloc.batch_id is not null and v_restore_qty > 0 then
      update public.stock_batches
      set quantity_remaining = quantity_remaining + v_restore_qty
      where id = v_alloc.batch_id;
    end if;

    update public.order_batch_allocations
    set released_at = now()
    where id = v_alloc.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public._release_order_batches_internal(uuid) from public, anon, authenticated;

create or replace function public._trg_orders_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered') then
      perform public._allocate_order_batches_internal(new.id);
    end if;
    return new;
  end if;

  if new.status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered')
     and old.status is distinct from new.status then
    perform public._allocate_order_batches_internal(new.id);
  elsif new.status in ('cancelled', 'returned')
     and old.status is distinct from new.status then
    perform public._release_order_batches_internal(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_batch_allocation on public.orders;
create trigger trg_orders_batch_allocation
  after insert or update of status on public.orders
  for each row
  execute function public._trg_orders_batch_allocation();

-- Also allocate when order_items are inserted onto an already confirmed/delivered order (e.g. POS & exchanges)
create or replace function public._trg_order_items_batch_allocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.order_status;
begin
  select status into v_status from public.orders where id = new.order_id;
  if v_status in ('confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered') then
    perform public._allocate_order_batches_internal(new.order_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_items_batch_allocation on public.order_items;
create trigger trg_order_items_batch_allocation
  after insert on public.order_items
  for each row
  execute function public._trg_order_items_batch_allocation();

-- Tighten get_origin_financial_summary permission
create or replace function public.get_origin_financial_summary(
  _from timestamptz default null,
  _to timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_method text;
  v_imp_po numeric(12,3) := 0;
  v_loc_po numeric(12,3) := 0;
  v_imp_paid numeric(12,3) := 0;
  v_loc_paid numeric(12,3) := 0;
  v_imp_stock numeric(12,3) := 0;
  v_loc_stock numeric(12,3) := 0;
  v_imp_cogs numeric(12,3) := 0;
  v_loc_cogs numeric(12,3) := 0;
  v_imp_rev numeric(12,3) := 0;
  v_loc_rev numeric(12,3) := 0;
begin
  if not (
    public.has_staff_permission('finances.view')
    or public.has_staff_permission('finances.manage')
    or public.has_staff_permission('analytics.view')
  ) then
    raise exception 'forbidden';
  end if;

  select coalesce(stock_valuation_method, 'FIFO') into v_method from public.store_settings limit 1;

  select
    coalesce(sum(case when origin_type = 'IMPORT' then total_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then total_tnd else 0 end), 0)
  into v_imp_po, v_loc_po
  from public.purchase_orders
  where status != 'CANCELLED'
    and (_from is null or created_at >= _from)
    and (_to is null or created_at <= _to);

  select
    coalesce(sum(case when s.origin_type = 'IMPORT' then sp.amount_tnd else 0 end), 0),
    coalesce(sum(case when s.origin_type = 'LOCAL' then sp.amount_tnd else 0 end), 0)
  into v_imp_paid, v_loc_paid
  from public.supplier_payments sp
  join public.suppliers s on s.id = sp.supplier_id
  where (_from is null or sp.paid_at >= _from)
    and (_to is null or sp.paid_at <= _to);

  select
    coalesce(sum(case when origin_type = 'IMPORT' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0),
    coalesce(sum(case when origin_type = 'LOCAL' then quantity_remaining * unit_landed_cost_tnd else 0 end), 0)
  into v_imp_stock, v_loc_stock
  from public.stock_batches
  where quantity_remaining > 0;

  select
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oba.unit_cost_tnd else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'IMPORT' then oba.quantity * oi.unit_price else 0 end), 0),
    coalesce(sum(case when oba.origin_type = 'LOCAL' then oba.quantity * oi.unit_price else 0 end), 0)
  into v_imp_cogs, v_loc_cogs, v_imp_rev, v_loc_rev
  from public.order_batch_allocations oba
  join public.order_items oi on oi.id = oba.order_item_id
  join public.orders o on o.id = oba.order_id
  where oba.released_at is null
    and o.archived_at is null
    and o.status not in ('cancelled', 'returned')
    and (_from is null or o.created_at >= _from)
    and (_to is null or o.created_at <= _to);

  return jsonb_build_object(
    'valuation_method', coalesce(v_method, 'FIFO'),
    'import', jsonb_build_object(
      'purchases_tnd', v_imp_po,
      'paid_tnd', v_imp_paid,
      'payable_tnd', greatest(v_imp_po - v_imp_paid, 0),
      'stock_value_tnd', v_imp_stock,
      'cogs_tnd', v_imp_cogs,
      'revenue_tnd', v_imp_rev,
      'gross_margin_tnd', v_imp_rev - v_imp_cogs
    ),
    'local', jsonb_build_object(
      'purchases_tnd', v_loc_po,
      'paid_tnd', v_loc_paid,
      'payable_tnd', greatest(v_loc_po - v_loc_paid, 0),
      'stock_value_tnd', v_loc_stock,
      'cogs_tnd', v_loc_cogs,
      'revenue_tnd', v_loc_rev,
      'gross_margin_tnd', v_loc_rev - v_loc_cogs
    ),
    'consolidated', jsonb_build_object(
      'purchases_tnd', v_imp_po + v_loc_po,
      'paid_tnd', v_imp_paid + v_loc_paid,
      'payable_tnd', greatest((v_imp_po + v_loc_po) - (v_imp_paid + v_loc_paid), 0),
      'stock_value_tnd', v_imp_stock + v_loc_stock,
      'cogs_tnd', v_imp_cogs + v_loc_cogs,
      'revenue_tnd', v_imp_rev + v_loc_rev,
      'gross_margin_tnd', (v_imp_rev + v_loc_rev) - (v_imp_cogs + v_loc_cogs)
    )
  );
end;
$$;
revoke all on function public.get_origin_financial_summary(timestamptz, timestamptz) from public;
grant execute on function public.get_origin_financial_summary(timestamptz, timestamptz) to authenticated;

-- =====================================================================
-- 5. COD Synchronization + delivery_shipments.delivered_at (Section 4.3)
-- =====================================================================
alter table public.delivery_shipments
  add column if not exists delivered_at timestamptz;

update public.delivery_shipments ds
set delivered_at = coalesce(o.delivered_at, ds.updated_at, ds.created_at)
from public.orders o
where ds.order_id = o.id
  and ds.status = 'delivered'
  and ds.delivered_at is null;

update public.delivery_shipments
set delivered_at = coalesce(updated_at, created_at)
where status = 'delivered'
  and delivered_at is null;

create or replace function public._trg_delivery_shipments_delivered_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_delivery_shipments_delivered_at on public.delivery_shipments;
create trigger trg_delivery_shipments_delivered_at
  before insert or update of status on public.delivery_shipments
  for each row
  execute function public._trg_delivery_shipments_delivered_at();

create or replace function public.collect_cod_payment(
  _order_id uuid,
  _amount numeric,
  _collected_by text,
  _collected_at timestamptz default now(),
  _note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.orders;
begin
  if not (public.has_staff_permission('finances.manage') or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;
  if _amount is null or _amount < 0 then raise exception 'invalid_amount'; end if;
  if coalesce(length(trim(_collected_by)), 0) < 2 then raise exception 'collector_required'; end if;
  select * into v from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v.status <> 'delivered' then raise exception 'order_not_delivered'; end if;
  if v.payment_status <> 'unpaid' then raise exception 'already_collected'; end if;

  insert into public.cash_collections(order_id, amount_expected, amount_collected, collected_at, collected_by_name, recorded_by, note)
  values (_order_id, v.total, _amount, coalesce(_collected_at, now()), trim(_collected_by), auth.uid(), nullif(trim(coalesce(_note, '')), ''));

  update public.orders set payment_status = 'paid' where id = _order_id;

  insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by, note)
  values ('cash_collected', _amount, _order_id, 'cash:' || _order_id, auth.uid(), 'Encaissé par ' || trim(_collected_by))
  on conflict (dedupe_key) do nothing;

  -- Keep linked delivery_shipments synchronized
  update public.delivery_shipments
  set reconciliation_status = 'reconciled',
      reconciled_at = coalesce(reconciled_at, coalesce(_collected_at, now())),
      updated_at = now()
  where order_id = _order_id
    and reconciliation_status = 'unreconciled';

  insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
  values (_order_id, v.status, v.status, 'Paiement encaissé : ' || _amount::text || ' TND (' || trim(_collected_by) || ')', auth.uid());

  if auth.uid() is not null then
    perform public.log_audit_event(
      'finance',
      'cod.collected',
      format('Encaissement COD %s : %s TND (%s)', v.reference, _amount::text, trim(_collected_by)),
      'order',
      _order_id::text,
      jsonb_build_object('reference', v.reference, 'amount_expected', v.total, 'amount_collected', _amount)
    );
  end if;
end;
$$;
revoke all on function public.collect_cod_payment(uuid, numeric, text, timestamptz, text) from public;
grant execute on function public.collect_cod_payment(uuid, numeric, text, timestamptz, text) to authenticated;

create or replace function public.reconcile_cod_shipment(_shipment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.delivery_shipments%rowtype;
  v_order public.orders%rowtype;
  v_provider_name text;
  v_net numeric(12,3);
begin
  if not (public.has_staff_permission('delivery.manage') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_ship from public.delivery_shipments where id = _shipment_id for update;
  if not found then
    raise exception 'Expédition introuvable.';
  end if;
  if v_ship.status <> 'delivered' then
    raise exception 'Seul un colis livré (delivered) peut être rapproché en COD.';
  end if;

  select name into v_provider_name from public.delivery_providers where id = v_ship.provider_id;
  v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));

  update public.delivery_shipments
  set reconciliation_status = 'reconciled',
      net_payable_tnd = v_net,
      reconciled_at = coalesce(reconciled_at, now()),
      updated_at = now()
  where id = _shipment_id;

  -- Synchronize linked order + cash_collections + finance_entries atomically (idempotent)
  if v_ship.order_id is not null then
    select * into v_order from public.orders where id = v_ship.order_id for update;
    if found and v_order.status = 'delivered' and v_order.payment_status = 'unpaid' then
      insert into public.cash_collections(
        order_id, amount_expected, amount_collected, collected_at, collected_by_name, recorded_by, note
      )
      values (
        v_order.id,
        v_order.total,
        v_ship.cod_amount_tnd,
        now(),
        coalesce(v_provider_name, 'Transporteur'),
        auth.uid(),
        'Rapprochement COD expédition ' || coalesce(v_ship.tracking_number, v_ship.id::text)
      )
      on conflict (order_id) do nothing;

      update public.orders set payment_status = 'paid' where id = v_order.id;

      insert into public.finance_entries(entry_type, amount, order_id, dedupe_key, created_by, note)
      values (
        'cash_collected',
        v_ship.cod_amount_tnd,
        v_order.id,
        'cash:' || v_order.id,
        auth.uid(),
        'Rapprochement COD ' || coalesce(v_provider_name, 'Transporteur')
      )
      on conflict (dedupe_key) do nothing;

      insert into public.order_status_history(order_id, from_status, to_status, note, changed_by)
      values (
        v_order.id,
        v_order.status,
        v_order.status,
        'COD rapproché transporteur (' || coalesce(v_provider_name, 'Transporteur') || ') : ' || v_ship.cod_amount_tnd::text || ' TND (net ' || v_net::text || ' TND)',
        auth.uid()
      );
    end if;
  end if;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'delivery',
      'delivery.cod_reconciled',
      'COD réconcilié pour ' || coalesce(v_ship.order_reference, _shipment_id::text) || ' (net à recevoir : ' || v_net || ' DT)',
      'delivery_shipment',
      _shipment_id::text,
      jsonb_build_object(
        'order_id', v_ship.order_id,
        'order_reference', v_ship.order_reference,
        'cod_amount_tnd', v_ship.cod_amount_tnd,
        'net_payable_tnd', v_net
      )
    );
  end if;

  return jsonb_build_object('reconciled', true, 'net_payable_tnd', v_net);
end;
$$;
revoke all on function public.reconcile_cod_shipment(uuid) from public;
grant execute on function public.reconcile_cod_shipment(uuid) to authenticated;

-- =====================================================================
-- 6. Protect delivered order amounts from retroactive edits (Section 4.3)
-- =====================================================================
create or replace function public._trg_orders_protect_delivered_amounts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'delivered' and old.total > 0 and (
    new.subtotal is distinct from old.subtotal
    or new.discount_total is distinct from old.discount_total
    or new.delivery_fee is distinct from old.delivery_fee
    or new.total is distinct from old.total
  ) then
    raise exception 'cannot_modify_delivered_order_amounts';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_protect_delivered_amounts on public.orders;
create trigger trg_orders_protect_delivered_amounts
  before update on public.orders
  for each row
  execute function public._trg_orders_protect_delivered_amounts();

-- =====================================================================
-- 7. Security: rate_limit_hit 'track' scope + carrier secret protection
-- =====================================================================
create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|form|order|otp|track):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limits as r (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update
    set hits = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then 1
          else r.hits + 1
        end,
        window_start = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then now()
          else r.window_start
        end
  returning hits into v_hits;

  return v_hits <= _max;
end;
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated;

-- Protect delivery_providers secrets (config & webhook_secret) from browser queries.
-- In Postgres, column-level protection requires revoking table-level SELECT first, then granting safe columns only.
revoke select on table public.delivery_providers from anon, authenticated;
grant select (
  id, code, name, adapter_type, is_active,
  default_fee_tnd, cod_commission_pct, return_fee_tnd,
  api_base_url, created_at, updated_at
) on table public.delivery_providers to authenticated;

create or replace function public.staff_get_delivery_providers_runtime(_provider_id uuid default null)
returns table (
  id uuid,
  code text,
  name text,
  adapter_type text,
  is_active boolean,
  default_fee_tnd numeric,
  cod_commission_pct numeric,
  return_fee_tnd numeric,
  api_base_url text,
  webhook_secret text,
  config jsonb
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('delivery.manage') or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;

  return query
  select
    dp.id, dp.code, dp.name, dp.adapter_type, dp.is_active,
    dp.default_fee_tnd, dp.cod_commission_pct, dp.return_fee_tnd,
    dp.api_base_url, dp.webhook_secret, dp.config
  from public.delivery_providers dp
  where _provider_id is null or dp.id = _provider_id
  order by dp.name;
end;
$$;
revoke all on function public.staff_get_delivery_providers_runtime(uuid) from public;
grant execute on function public.staff_get_delivery_providers_runtime(uuid) to authenticated;

create or replace function public.staff_save_delivery_provider_api(
  _id uuid,
  _adapter_type text,
  _api_base_url text,
  _webhook_secret text,
  _config jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_staff_permission('delivery.manage') then
    raise exception 'forbidden';
  end if;

  update public.delivery_providers
  set
    adapter_type = coalesce(nullif(btrim(_adapter_type), ''), adapter_type),
    api_base_url = nullif(btrim(coalesce(_api_base_url, '')), ''),
    webhook_secret = nullif(btrim(coalesce(_webhook_secret, '')), ''),
    config = coalesce(_config, '{}'::jsonb),
    updated_at = now()
  where id = _id;
end;
$$;
revoke all on function public.staff_save_delivery_provider_api(uuid, text, text, text, jsonb) from public;
grant execute on function public.staff_save_delivery_provider_api(uuid, text, text, text, jsonb) to authenticated;

-- =====================================================================
-- 8. Fix run_audit_total log_audit_event argument order + service_role cron
-- =====================================================================
create or replace function public.run_audit_total(
  _scope text default 'full',
  _app_version text default '1.0.0'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_started timestamptz := clock_timestamp();
  v_email text;
  v_cnt integer;
  v_alert_days integer := 7;
  v_crit integer := 0;
  v_maj integer := 0;
  v_min integer := 0;
  v_ok integer := 0;
  v_untested integer := 0;
  v_score integer := 100;
begin
  if auth.uid() is not null and not (public.has_permission('audit.view') or public.is_admin()) then
    raise exception 'forbidden';
  end if;

  if auth.uid() is not null then
    select email into v_email from auth.users where id = auth.uid();
  else
    v_email := 'system-cron';
  end if;
  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  insert into public.audit_runs (run_by, actor_email, scope, app_version, started_at)
  values (auth.uid(), v_email, coalesce(nullif(btrim(_scope), ''), 'full'), coalesce(nullif(btrim(_app_version), ''), '1.0.0'), v_started)
  returning id into v_run_id;

  -- 1. Catalogue: produits publiés sans image
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and not exists (select 1 from public.product_images pi where pi.product_id = p.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_missing_images',
    'Produits publiés sans image', 'منتجات منشورة بدون صور',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) publié(s) sans visuel.', v_cnt),
    format('%s منتج منشور بدون صور.', v_cnt),
    'Perte de conversion et fiches incomplètes.',
    'Ajouter au moins une image produit dans Catalogue > Produits.',
    jsonb_build_object('count', v_cnt)
  );

  -- 2. Catalogue: promo_price >= price
  select count(*) into v_cnt
  from public.products p
  where p.promo_price is not null and p.promo_price >= p.price;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Catalogue', 'cat_invalid_promo',
    'Prix promotionnels incohérents', 'أسعار ترويجية غير متناسقة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s produit(s) avec prix promo >= prix normal.', v_cnt),
    format('%s منتج بسعر ترويجي أعلى أو يساوي السعر الأصلي.', v_cnt),
    'Affichage trompeur de remise sur le front-office.',
    'Corriger promo_price < price ou supprimer la promotion.',
    jsonb_build_object('count', v_cnt)
  );

  -- 3. Stock: stock négatif
  select count(*) into v_cnt from public.inventory where available < 0 or reserved < 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_negative',
    'Niveaux de stock négatifs', 'كميات مخزون سالبة',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s variante(s) avec stock disponible ou réservé négatif.', v_cnt),
    format('%s متغير بمخزون متاح أو محجوز سالب.', v_cnt),
    'Risque de survendre un article indisponible.',
    'Effectuer un inventaire et un ajustement de stock autorisé.',
    jsonb_build_object('count', v_cnt)
  );

  -- 4. Stock & Lots: lots sans coût unitaire
  select count(*) into v_cnt from public.stock_batches where quantity_remaining > 0 and unit_landed_cost_tnd <= 0;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Stock', 'stock_batches_missing_cost',
    'Lots en stock sans coût unitaire', 'دفعات مخزون بدون تكلفة وحدة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s lot(s) actif(s) avec coût rendu <= 0 TND.', v_cnt),
    format('%s دفعة نشطة بتكلفة تساوي أو تقل عن 0 د.ت.', v_cnt),
    'Marges brutes surestimées.',
    'Vérifier les coûts d''achat ou la répartition du coût rendu.',
    jsonb_build_object('count', v_cnt)
  );

  -- 5. Commandes: incohérence de total
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and abs(o.total - (o.subtotal + o.delivery_fee - o.discount_total)) > 0.05;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Commandes', 'orders_total_mismatch',
    'Cohérence des totaux commandes', 'تطابق مجاميع الطلبات',
    case when v_cnt > 0 then 'ERREUR' else 'OK' end,
    case when v_cnt > 0 then 'critique' else 'information' end,
    format('%s commande(s) avec écart entre total et sous-total + livraison - remise.', v_cnt),
    format('%s طلب بفرق في الحساب الإجمالي.', v_cnt),
    'Écart comptable et risque d''erreur d''encaissement COD.',
    'Vérifier les lignes et remises des commandes concernées.',
    jsonb_build_object('count', v_cnt)
  );

  -- 6. COD & Paiements: commandes livrées COD non rapprochées
  select count(*) into v_cnt
  from public.orders o
  where o.archived_at is null
    and o.status = 'delivered'
    and o.payment_method = 'cod'
    and o.payment_status != 'paid'
    and o.delivered_at < now() - make_interval(days => v_alert_days)
    and not exists (
      select 1 from public.cash_collections cc
      where cc.order_id = o.id and cc.amount_collected >= cc.amount_expected
    );
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'COD & paiements', 'cod_overdue_reconcile',
    'Colis livrés COD non rapprochés', 'طرود مسلمة لم تتم تسويتها مالياً',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s commande(s) COD livrée(s) depuis > %s j sans rapprochement.', v_cnt, v_alert_days),
    format('%s طلب دفع عند الاستلام مسلم منذ أكثر من %s أيام بدون تسوية.', v_cnt, v_alert_days),
    'Retard de trésorerie et risque de perte COD transporteur.',
    'Rapprocher les bordereaux dans Livraison & COD.',
    jsonb_build_object('count', v_cnt, 'threshold_days', v_alert_days)
  );

  -- 7. Livraison: expéditions sans numéro de suivi
  select count(*) into v_cnt
  from public.delivery_shipments ds
  where ds.status in ('picked_up', 'in_transit', 'out_for_delivery')
    and coalesce(btrim(ds.tracking_number), '') = '';
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Livraison', 'delivery_missing_tracking',
    'Expéditions en cours sans numéro de suivi', 'شحنات جارية بدون رقم تتبع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s expédition(s) en transit sans numéro de suivi.', v_cnt),
    format('%s شحنة في الطريق بدون رقم تتبع.', v_cnt),
    'Impossibilité de tracer le colis côté client et SAV.',
    'Compléter le numéro de bordereau dans Livraison & COD.',
    jsonb_build_object('count', v_cnt)
  );

  -- 8. Importations: dépenses saisies sans allocation de coût rendu
  select count(*) into v_cnt
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Importations', 'import_unallocated_costs',
    'Frais d''import non répartis', 'مصاريف استيراد غير موزعة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s dossier(s) d''import avec frais saisis sans calcul de coût rendu.', v_cnt),
    format('%s ملف استيراد بمصاريف غير موزعة على المنتجات.', v_cnt),
    'Coûts unitaires et marges import incomplets.',
    'Ouvrir Imports & Landed Cost et appliquer la clé de répartition.',
    jsonb_build_object('count', v_cnt)
  );

  -- 9. Achats locaux: commandes en retard de paiement
  select count(*) into v_cnt
  from public.purchase_orders po
  where po.origin_type = 'LOCAL'
    and po.payment_status != 'paid'
    and po.due_date is not null
    and po.due_date < current_date;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Achats locaux', 'local_overdue_payables',
    'Échéances fournisseurs locaux dépassées', 'فواتير موردين محليين متأخرة الدفع',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s bon(s) de commande locaux non réglé(s) à échéance dépassée.', v_cnt),
    format('%s أمر شراء محلي متأخر عن تاريخ الاستحقاق.', v_cnt),
    'Risque de blocage d''approvisionnement local.',
    'Planifier le règlement dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 10. Finance: détection potentielle de paiement fournisseur en double
  select count(*) into v_cnt
  from (
    select supplier_id, amount_tnd, date_trunc('day', paid_at)
    from public.supplier_payments
    group by supplier_id, amount_tnd, date_trunc('day', paid_at)
    having count(*) > 1
  ) dup;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Finance', 'finance_duplicate_supplier_payments',
    'Doublons potentiels paiements fournisseurs', 'احتمال تكرار دفعات الموردين',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'majeur' else 'information' end,
    format('%s groupe(s) de paiements identiques (même fournisseur/montant/jour).', v_cnt),
    format('%s مجموعة دفعات متطابقة لنفس المورد واليوم.', v_cnt),
    'Risque de double décaissement.',
    'Vérifier les références bancaires dans Fournisseurs & Paiements.',
    jsonb_build_object('count', v_cnt)
  );

  -- 11. CRM: doublons de téléphone dans les contacts actifs
  select count(*) into v_cnt
  from (
    select btrim(phone)
    from public.crm_contacts
    where not is_archived and coalesce(btrim(phone), '') <> ''
    group by btrim(phone)
    having count(*) > 1
  ) dup_phone;
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'CRM & service', 'crm_duplicate_phones',
    'Doublons de numéros clients CRM', 'أرقام هواتف مكررة في إدارة العملاء',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s numéro(s) de téléphone présent(s) sur plusieurs fiches CRM actives.', v_cnt),
    format('%s رقم هاتف مكرر في ملفات العملاء.', v_cnt),
    'Historique client fragmenté.',
    'Fusionner ou archiver les fiches en double dans Clients & CRM.',
    jsonb_build_object('count', v_cnt)
  );

  -- 12. Intégrations: notifications en échec définitif
  if to_regclass('public.notification_outbox') is not null then
    execute 'select count(*) from public.notification_outbox where status in (''failed'', ''dead'')' into v_cnt;
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'Notifications en échec (Email/SMS/WhatsApp)', 'إشعارات فاشلة في صندوق الإرسال',
      case when v_cnt > 0 then 'ERREUR' else 'OK' end,
      case when v_cnt > 0 then 'majeur' else 'information' end,
      format('%s message(s) en erreur ou abandonné(s) dans notification_outbox.', v_cnt),
      format('%s رسالة فاشلة في صندوق الإشعارات.', v_cnt),
      'Clients non notifiés des confirmations ou expéditions.',
      'Vérifier les clés API Email/SMS/WhatsApp et relancer via Notifications.',
      jsonb_build_object('count', v_cnt)
    );
  else
    insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
    values (
      v_run_id, 'Intégrations', 'integrations_outbox_failures',
      'File notifications (outbox)', 'صندوق الإشعارات',
      'NON_CONFIGURE', 'information',
      'La table notification_outbox (migration 0051) n''est pas encore activée.',
      'جدول notification_outbox غير مفعل بعد.',
      'Appliquer la migration 0051_notification_outbox.sql.'
    );
  end if;

  -- 13. Marketing & SEO: produits publiés sans description FR ou AR
  select count(*) into v_cnt
  from public.products p
  where p.status = 'published'
    and (coalesce(btrim(p.description_fr), '') = '' or coalesce(btrim(p.description_ar), '') = '');
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, impact_fr, recommended_action, evidence)
  values (
    v_run_id, 'Marketing & SEO', 'seo_missing_bilingual_desc',
    'Descriptions FR/AR incomplètes', 'أوصاف المنتجات بالفرنسية/العربية غير مكتملة',
    case when v_cnt > 0 then 'A_SURVEILLER' else 'OK' end,
    case when v_cnt > 0 then 'mineur' else 'information' end,
    format('%s produit(s) publié(s) sans description complète FR + AR.', v_cnt),
    format('%s منتج منشور بوصف ناقص بالفرنسية أو العربية.', v_cnt),
    'Impact SEO et compréhension client en RTL.',
    'Compléter via Rédaction IA ou fiche produit.',
    jsonb_build_object('count', v_cnt)
  );

  -- 14. Contrôles transparents NON_TESTE / NON_CONFIGURE (Section 16.5)
  insert into public.audit_findings (run_id, domain, check_key, title_fr, title_ar, status, severity, description_fr, description_ar, recommended_action)
  values
    (v_run_id, 'Sécurité', 'sec_mfa_enforcement', 'Vérification MFA administrateurs', 'التحقق من المصادقة الثنائية للمسؤولين', 'A_SURVEILLER', 'information', 'MFA AAL2 requis pour les accès administrateurs ; vérifier que chaque compte admin a un facteur TOTP actif.', 'المصادقة الثنائية مطلوبة للمسؤولين.', 'Activer TOTP sur chaque compte admin/direction dans Paramètres > Sécurité & MFA.'),
    (v_run_id, 'Sauvegardes', 'backup_restore_drill', 'Test de restauration sauvegarde chiffrée', 'اختبار استعادة النسخة الاحتياطية', 'NON_TESTE', 'information', 'La restauration réelle d''un dump chiffré (db-backup.yml) requiert une validation humaine périodique sur environnement isolé.', 'يتطلب اختبار الاستعادة تحققاً يدوياً دورياً.', 'Exécuter un test de restauration et consigner la date.'),
    (v_run_id, 'Performance', 'perf_load_test_500', 'Test de montée en charge 300–500 cmd/j', 'اختبار التحمل 300-500 طلب/يوم', 'NON_TESTE', 'information', 'Les tests de charge ne s''exécutent pas automatiquement en production.', 'اختبارات التحمل لا تُنفذ تلقائياً في بيئة الإنتاج.', 'Lancer un test de charge sur staging avant pic commercial.');

  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = v_run_id;

  v_score := greatest(0, least(100, 100 - (v_crit * 20) - (v_maj * 8) - (v_min * 3)));

  update public.audit_runs
  set
    finished_at = clock_timestamp(),
    duration_ms = greatest(1, extract(milliseconds from (clock_timestamp() - v_started))::integer),
    score_100 = v_score,
    summary = jsonb_build_object(
      'critique', v_crit,
      'majeur', v_maj,
      'mineur', v_min,
      'ok', v_ok,
      'untested', v_untested
    )
  where id = v_run_id;

  if auth.uid() is not null then
    perform public.log_audit_event(
      'audit_total',
      'run',
      format('Audit Total exécuté — Score %s/100', v_score),
      'audit_run',
      v_run_id::text,
      jsonb_build_object('score_100', v_score, 'critique', v_crit, 'majeur', v_maj, 'mineur', v_min)
    );
  else
    insert into public.audit_logs (actor_email, module, action, entity, entity_id, summary, details)
    values (
      'system-cron',
      'audit_total',
      'run',
      'audit_run',
      v_run_id::text,
      format('Audit Total planifié exécuté — Score %s/100', v_score),
      jsonb_build_object('score_100', v_score, 'critique', v_crit, 'majeur', v_maj, 'mineur', v_min)
    );
  end if;

  return v_run_id;
end;
$$;
revoke all on function public.run_audit_total(text, text) from public;
grant execute on function public.run_audit_total(text, text) to authenticated, service_role;

-- Revoke direct RPC execute from trigger functions (triggers still fire automatically; closes Supabase security advisor 0028/0029)
revoke all on function public._trg_supplier_payments_sync_po() from public, anon, authenticated;
revoke all on function public._trg_orders_batch_allocation() from public, anon, authenticated;
revoke all on function public._trg_order_items_batch_allocation() from public, anon, authenticated;
revoke all on function public._trg_delivery_shipments_delivered_at() from public, anon, authenticated;
revoke all on function public._trg_orders_protect_delivered_amounts() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ===== 0064_ai_fabric_foundation.sql =====
-- 0064: AI Fabric Foundation (Wave 1)
-- - Granular AI feature flags, Derja tone preference & budget/enablement RPC exposure
-- - Exact AI usage metering columns (input/output tokens, latency_ms, cache_hit, outcome, surface)
-- - Proactive reactive insights table (ai_insights) & feedback loop (ai_feedback)
-- - Hybrid search & embeddings index table (product_search_index, PGlite + Supabase compatible)
-- - Atomic SECURITY DEFINER execution for all 5 ai_approvals action types

-- =====================================================================
-- 1. AI Provider Settings: feature flags, Derja tone & complete RPCs
-- =====================================================================
alter table public.ai_provider_settings
  add column if not exists ai_enabled boolean not null default true,
  add column if not exists monthly_budget_usd numeric(10,2),
  add column if not exists feature_flags jsonb not null default '{
    "assistant": true,
    "search_semantic": true,
    "reactive_storefront": true,
    "ops_copilot": true,
    "creative_studio": true
  }'::jsonb,
  add column if not exists derja_tone text not null default 'match_user';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_provider_settings_derja_tone_check'
      and conrelid = 'public.ai_provider_settings'::regclass
  ) then
    alter table public.ai_provider_settings
      add constraint ai_provider_settings_derja_tone_check
      check (derja_tone in ('match_user', 'standard_ar', 'french'));
  end if;
end $$;

create or replace function public.admin_get_ai_settings_status_v2()
returns table (
  has_openai_key boolean,
  openai_key_hint text,
  ai_model text,
  image_model text,
  has_fal_key boolean,
  fal_key_hint text,
  has_replicate_token boolean,
  replicate_token_hint text,
  assistant_enabled boolean,
  ai_enabled boolean,
  monthly_budget_usd numeric(10,2),
  feature_flags jsonb,
  derja_tone text,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return query
  select
    nullif(btrim(coalesce(s.openai_api_key, '')), '') is not null,
    public.mask_secret_hint(s.openai_api_key),
    s.ai_model,
    s.image_model,
    nullif(btrim(coalesce(s.fal_api_key, '')), '') is not null,
    public.mask_secret_hint(s.fal_api_key),
    nullif(btrim(coalesce(s.replicate_api_token, '')), '') is not null,
    public.mask_secret_hint(s.replicate_api_token),
    s.assistant_enabled,
    s.ai_enabled,
    s.monthly_budget_usd,
    s.feature_flags,
    s.derja_tone,
    s.updated_at
  from public.ai_provider_settings s
  where s.id = true;
end;
$$;

revoke all on function public.admin_get_ai_settings_status_v2() from public;
grant execute on function public.admin_get_ai_settings_status_v2() to authenticated;

create or replace function public.admin_save_ai_settings_v2(
  _openai_api_key text default null,
  _clear_openai_key boolean default false,
  _ai_model text default null,
  _image_model text default null,
  _fal_api_key text default null,
  _clear_fal_key boolean default false,
  _replicate_api_token text default null,
  _clear_replicate_token boolean default false,
  _assistant_enabled boolean default null,
  _ai_enabled boolean default null,
  _monthly_budget_usd numeric default null,
  _clear_monthly_budget boolean default false,
  _feature_flags jsonb default null,
  _derja_tone text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if _derja_tone is not null and _derja_tone not in ('match_user', 'standard_ar', 'french') then
    raise exception 'invalid_derja_tone';
  end if;

  if _monthly_budget_usd is not null and _monthly_budget_usd < 0 then
    raise exception 'invalid_monthly_budget';
  end if;

  insert into public.ai_provider_settings (id)
  values (true)
  on conflict (id) do nothing;

  update public.ai_provider_settings
  set
    openai_api_key = case
      when coalesce(_clear_openai_key, false) then null
      when nullif(btrim(coalesce(_openai_api_key, '')), '') is not null then btrim(_openai_api_key)
      else openai_api_key
    end,
    ai_model = coalesce(nullif(btrim(coalesce(_ai_model, '')), ''), ai_model),
    image_model = coalesce(nullif(btrim(coalesce(_image_model, '')), ''), image_model),
    fal_api_key = case
      when coalesce(_clear_fal_key, false) then null
      when nullif(btrim(coalesce(_fal_api_key, '')), '') is not null then btrim(_fal_api_key)
      else fal_api_key
    end,
    replicate_api_token = case
      when coalesce(_clear_replicate_token, false) then null
      when nullif(btrim(coalesce(_replicate_api_token, '')), '') is not null then btrim(_replicate_api_token)
      else replicate_api_token
    end,
    assistant_enabled = coalesce(_assistant_enabled, assistant_enabled),
    ai_enabled = coalesce(_ai_enabled, ai_enabled),
    monthly_budget_usd = case
      when coalesce(_clear_monthly_budget, false) then null
      when _monthly_budget_usd is not null then round(_monthly_budget_usd, 2)
      else monthly_budget_usd
    end,
    feature_flags = case
      when _feature_flags is not null and jsonb_typeof(_feature_flags) = 'object'
        then feature_flags || _feature_flags
      else feature_flags
    end,
    derja_tone = coalesce(_derja_tone, derja_tone),
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;
end;
$$;

revoke all on function public.admin_save_ai_settings_v2(text, boolean, text, text, text, boolean, text, boolean, boolean, boolean, numeric, boolean, jsonb, text) from public;
grant execute on function public.admin_save_ai_settings_v2(text, boolean, text, text, text, boolean, text, boolean, boolean, boolean, numeric, boolean, jsonb, text) to authenticated;

create or replace function public.staff_get_ai_runtime_config_v2()
returns table (
  openai_api_key text,
  ai_model text,
  image_model text,
  fal_api_key text,
  replicate_api_token text,
  assistant_enabled boolean,
  ai_enabled boolean,
  monthly_budget_usd numeric(10,2),
  feature_flags jsonb,
  derja_tone text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  return query
  select
    s.openai_api_key,
    s.ai_model,
    s.image_model,
    s.fal_api_key,
    s.replicate_api_token,
    s.assistant_enabled,
    s.ai_enabled,
    s.monthly_budget_usd,
    s.feature_flags,
    s.derja_tone
  from public.ai_provider_settings s
  where s.id = true;
end;
$$;

revoke all on function public.staff_get_ai_runtime_config_v2() from public;
grant execute on function public.staff_get_ai_runtime_config_v2() to authenticated;

create or replace function public.get_assistant_public_status()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (
      select s.ai_enabled
        and s.assistant_enabled
        and coalesce((s.feature_flags->>'assistant')::boolean, true)
      from public.ai_provider_settings s
      where s.id = true
    ),
    true
  );
$$;

revoke all on function public.get_assistant_public_status() from public;
grant execute on function public.get_assistant_public_status() to anon, authenticated;

create or replace function public.get_ai_public_flags()
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'ai_enabled', s.ai_enabled,
        'assistant', s.ai_enabled and s.assistant_enabled and coalesce((s.feature_flags->>'assistant')::boolean, true),
        'search_semantic', s.ai_enabled and coalesce((s.feature_flags->>'search_semantic')::boolean, true),
        'reactive_storefront', s.ai_enabled and coalesce((s.feature_flags->>'reactive_storefront')::boolean, true)
      )
      from public.ai_provider_settings s
      where s.id = true
    ),
    '{"ai_enabled":true,"assistant":true,"search_semantic":true,"reactive_storefront":true}'::jsonb
  );
$$;

revoke all on function public.get_ai_public_flags() from public;
grant execute on function public.get_ai_public_flags() to anon, authenticated;

-- =====================================================================
-- 2. Exact AI Usage Metering & Monthly Spend Helper
-- =====================================================================
alter table public.ai_usage_logs
  add column if not exists input_tokens integer not null default 0,
  add column if not exists output_tokens integer not null default 0,
  add column if not exists latency_ms integer not null default 0,
  add column if not exists cache_hit boolean not null default false,
  add column if not exists outcome text not null default 'success',
  add column if not exists surface text not null default 'admin';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_usage_logs_outcome_check'
      and conrelid = 'public.ai_usage_logs'::regclass
  ) then
    alter table public.ai_usage_logs
      add constraint ai_usage_logs_outcome_check
      check (outcome in ('success', 'fallback', 'blocked', 'error'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_usage_logs_surface_check'
      and conrelid = 'public.ai_usage_logs'::regclass
  ) then
    alter table public.ai_usage_logs
      add constraint ai_usage_logs_surface_check
      check (surface in ('storefront', 'admin', 'cron'));
  end if;
end $$;

create index if not exists idx_ai_usage_feature_created
  on public.ai_usage_logs(feature, created_at desc);

create or replace function public.get_ai_monthly_spend_usd()
returns numeric(10,4)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_spend numeric(10,4);
begin
  if auth.uid() is not null and not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(sum(estimated_cost_usd), 0)::numeric(10,4)
  into v_spend
  from public.ai_usage_logs
  where created_at >= date_trunc('month', now());

  return coalesce(v_spend, 0);
end;
$$;

revoke all on function public.get_ai_monthly_spend_usd() from public;
grant execute on function public.get_ai_monthly_spend_usd() to authenticated, service_role;

create or replace function public.log_ai_usage(
  _feature text,
  _provider text default 'local_engine',
  _model text default null,
  _prompt_summary text default null,
  _input_tokens integer default 0,
  _output_tokens integer default 0,
  _estimated_cost_usd numeric default 0,
  _latency_ms integer default 0,
  _cache_hit boolean default false,
  _outcome text default 'success',
  _surface text default 'admin'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_in integer := greatest(0, coalesce(_input_tokens, 0));
  v_out integer := greatest(0, coalesce(_output_tokens, 0));
  v_outcome text := case when _outcome in ('success', 'fallback', 'blocked', 'error') then _outcome else 'success' end;
  v_surface text := case when _surface in ('storefront', 'admin', 'cron') then _surface else 'admin' end;
begin
  if auth.uid() is not null and v_surface = 'admin' and not public.is_staff() then
    raise exception 'forbidden';
  end if;

  insert into public.ai_usage_logs (
    feature,
    provider,
    model,
    prompt_summary,
    input_tokens,
    output_tokens,
    tokens_used,
    estimated_cost_usd,
    latency_ms,
    cache_hit,
    outcome,
    surface,
    created_by
  ) values (
    left(coalesce(nullif(btrim(_feature), ''), 'unknown'), 80),
    left(coalesce(nullif(btrim(_provider), ''), 'local_engine'), 60),
    nullif(left(btrim(coalesce(_model, '')), 80), ''),
    nullif(left(btrim(coalesce(_prompt_summary, '')), 180), ''),
    v_in,
    v_out,
    v_in + v_out,
    greatest(0, round(coalesce(_estimated_cost_usd, 0), 4)),
    greatest(0, coalesce(_latency_ms, 0)),
    coalesce(_cache_hit, false),
    v_outcome,
    v_surface,
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.log_ai_usage(text, text, text, text, integer, integer, numeric, integer, boolean, text, text) from public;
grant execute on function public.log_ai_usage(text, text, text, text, integer, integer, numeric, integer, boolean, text, text) to authenticated, service_role;

-- =====================================================================
-- 3. Reactive Proactive Insights (ai_insights)
-- =====================================================================
create table if not exists public.ai_insights (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text unique,
  domain text not null check (
    domain in ('orders', 'inventory', 'imports', 'pricing', 'delivery', 'returns', 'marketing', 'finance', 'catalog', 'crm')
  ),
  severity text not null default 'info' check (severity in ('critical', 'warning', 'opportunity', 'info')),
  target_permission text not null default 'dashboard.view',
  title_fr text not null,
  title_ar text not null,
  summary_fr text not null,
  summary_ar text not null,
  entity_type text,
  entity_id text,
  impact_tnd numeric(12,3),
  suggested_action jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'snoozed', 'dismissed', 'acted')),
  snoozed_until timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_insights_status_sev
  on public.ai_insights(status, severity, created_at desc);
create index if not exists idx_ai_insights_domain_status
  on public.ai_insights(domain, status);

alter table public.ai_insights enable row level security;
grant select, insert, update, delete on table public.ai_insights to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ai_insights' and policyname = 'ai_insights_staff_all'
  ) then
    create policy "ai_insights_staff_all" on public.ai_insights
      for all to authenticated
      using ((select public.is_staff()))
      with check ((select public.is_staff()));
  end if;
end $$;

-- =====================================================================
-- 4. AI Feedback Loop (ai_feedback) — Storefront & Admin 👍/👎
-- =====================================================================
create table if not exists public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  feature text not null,
  surface text not null default 'admin' check (surface in ('storefront', 'admin')),
  reference_id text,
  rating text not null check (rating in ('up', 'down')),
  edited_before_apply boolean not null default false,
  reason text check (reason is null or length(reason) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_feedback_feature_created
  on public.ai_feedback(feature, created_at desc);

alter table public.ai_feedback enable row level security;
grant select on table public.ai_feedback to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ai_feedback' and policyname = 'ai_feedback_staff_select'
  ) then
    create policy "ai_feedback_staff_select" on public.ai_feedback
      for select to authenticated
      using ((select public.is_staff()));
  end if;
end $$;

create or replace function public.record_ai_feedback(
  _feature text,
  _surface text,
  _rating text,
  _reference_id text default null,
  _edited_before_apply boolean default false,
  _reason text default null,
  _metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if _rating not in ('up', 'down') then
    raise exception 'invalid_rating';
  end if;
  if _surface not in ('storefront', 'admin') then
    raise exception 'invalid_surface';
  end if;
  if _surface = 'admin' and not public.is_staff() then
    raise exception 'forbidden';
  end if;

  insert into public.ai_feedback (
    feature,
    surface,
    reference_id,
    rating,
    edited_before_apply,
    reason,
    metadata,
    user_id
  ) values (
    left(coalesce(nullif(btrim(_feature), ''), 'unknown'), 80),
    _surface,
    nullif(left(btrim(coalesce(_reference_id, '')), 120), ''),
    _rating,
    coalesce(_edited_before_apply, false),
    nullif(left(btrim(coalesce(_reason, '')), 500), ''),
    case when jsonb_typeof(coalesce(_metadata, '{}'::jsonb)) = 'object' then coalesce(_metadata, '{}'::jsonb) else '{}'::jsonb end,
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.record_ai_feedback(text, text, text, text, boolean, text, jsonb) from public;
grant execute on function public.record_ai_feedback(text, text, text, text, boolean, text, jsonb) to anon, authenticated;

-- =====================================================================
-- 5. Hybrid Product Search Index (Derja/FR/AR synonyms + optional vector)
-- =====================================================================
create table if not exists public.product_search_index (
  product_id uuid primary key references public.products(id) on delete cascade,
  search_text text not null default '',
  synonyms text[] not null default array[]::text[],
  embedding double precision[],
  model text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_search_synonyms
  on public.product_search_index using gin (synonyms);

create index if not exists idx_product_search_fts
  on public.product_search_index using gin (to_tsvector('simple', search_text));

alter table public.product_search_index enable row level security;
grant select on table public.product_search_index to anon, authenticated;
grant insert, update, delete on table public.product_search_index to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_search_index' and policyname = 'product_search_index_public_read'
  ) then
    create policy "product_search_index_public_read" on public.product_search_index
      for select to anon, authenticated
      using (
        exists (
          select 1 from public.products p
          where p.id = product_search_index.product_id
            and p.status = 'published'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_search_index' and policyname = 'product_search_index_staff_write'
  ) then
    create policy "product_search_index_staff_write" on public.product_search_index
      for all to authenticated
      using ((select public.is_staff()))
      with check ((select public.is_staff()));
  end if;
end $$;

-- =====================================================================
-- 6. Complete Atomic Execution for All 5 ai_approvals Action Types
-- =====================================================================
create or replace function public.resolve_ai_approval(
  _approval_id uuid,
  _decision text,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.ai_approvals%rowtype;
  v_prod_id uuid;
  v_variant_id uuid;
  v_new_price numeric(12,3);
  v_supplier_id uuid;
  v_currency text;
  v_rate numeric(14,4);
  v_po_id uuid;
  v_po_number text;
  v_po_sub numeric(14,4) := 0;
  v_line jsonb;
  v_line_qty integer;
  v_line_cost numeric(14,4);
  v_line_prod uuid;
  v_line_var uuid;
  v_line_sku text;
  v_line_name text;
  v_stock_action text;
  v_stock_qty integer;
  v_stock_reason text;
  v_camp_id uuid;
  v_camp_budget numeric(12,3);
  v_return_id uuid;
  v_ret_status public.return_status;
  v_result_meta jsonb := '{}'::jsonb;
  v_final_status text;
begin
  if not (public.has_permission('ai.approve') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  if _decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide (approved ou rejected).';
  end if;

  select * into v_row from public.ai_approvals where id = _approval_id for update;
  if not found then
    raise exception 'Demande d''approbation introuvable.';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'Cette proposition a déjà été traitée (%).', v_row.status;
  end if;

  v_final_status := _decision;

  if _decision = 'approved' then
    case v_row.action_type
      when 'price_update' then
        v_prod_id := (v_row.payload->>'product_id')::uuid;
        v_variant_id := nullif(v_row.payload->>'variant_id', '')::uuid;
        v_new_price := greatest(0.100, round((v_row.payload->>'suggested_price_tnd')::numeric, 3));

        if v_variant_id is not null then
          update public.product_variants
          set price = v_new_price, updated_at = now()
          where id = v_variant_id;
          if v_prod_id is not null then
            update public.products
            set price = (select min(pv.price) from public.product_variants pv where pv.product_id = v_prod_id and pv.is_active),
                updated_at = now()
            where id = v_prod_id;
          end if;
        else
          update public.products
          set price = v_new_price, updated_at = now()
          where id = v_prod_id;
          update public.product_variants
          set price = v_new_price, updated_at = now()
          where product_id = v_prod_id;
        end if;
        v_result_meta := jsonb_build_object('product_id', v_prod_id, 'variant_id', v_variant_id, 'applied_price_tnd', v_new_price);
        v_final_status := 'executed';

      when 'po_draft' then
        v_supplier_id := nullif(v_row.payload->>'supplier_id', '')::uuid;
        if v_supplier_id is null then
          select id into v_supplier_id from public.suppliers order by created_at asc limit 1;
        end if;
        if v_supplier_id is null then
          raise exception 'supplier_required_for_po_draft';
        end if;
        v_currency := coalesce(nullif(v_row.payload->>'currency', ''), 'TND');
        if v_currency not in ('TND', 'CNY', 'USD', 'EUR') then
          v_currency := 'TND';
        end if;
        v_rate := coalesce(nullif((v_row.payload->>'exchange_rate')::numeric, 0), 1.0000);
        v_po_number := 'PO-AI-' || to_char(now(), 'YYYYMMDD') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 5));

        insert into public.purchase_orders (
          po_number, supplier_id, status, currency, exchange_rate, notes, created_by
        ) values (
          v_po_number,
          v_supplier_id,
          'DRAFT',
          v_currency,
          v_rate,
          coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Généré via approbation IA : ' || v_row.title),
          auth.uid()
        )
        returning id into v_po_id;

        if jsonb_typeof(v_row.payload->'lines') = 'array' then
          for v_line in select * from jsonb_array_elements(v_row.payload->'lines')
          loop
            v_line_var := nullif(v_line->>'variant_id', '')::uuid;
            v_line_qty := greatest(1, coalesce((v_line->>'quantity')::integer, 1));
            v_line_cost := greatest(0, coalesce((v_line->>'unit_cost_foreign')::numeric, 0));

            if v_line_var is not null then
              select pv.product_id, pv.sku, coalesce(p.name_fr, pv.sku)
              into v_line_prod, v_line_sku, v_line_name
              from public.product_variants pv
              join public.products p on p.id = pv.product_id
              where pv.id = v_line_var;

              if v_line_prod is not null then
                insert into public.purchase_order_items (
                  purchase_order_id, product_id, variant_id, sku, product_name,
                  quantity_ordered, unit_cost_foreign
                ) values (
                  v_po_id, v_line_prod, v_line_var, v_line_sku, v_line_name,
                  v_line_qty, v_line_cost
                );
                v_po_sub := v_po_sub + (v_line_qty * v_line_cost);
              end if;
            end if;
          end loop;
        end if;

        update public.purchase_orders
        set subtotal_foreign = v_po_sub,
            total_foreign = v_po_sub,
            total_tnd = round(v_po_sub * v_rate, 3),
            updated_at = now()
        where id = v_po_id;

        v_result_meta := jsonb_build_object('purchase_order_id', v_po_id, 'po_number', v_po_number, 'total_tnd', round(v_po_sub * v_rate, 3));
        v_final_status := 'executed';

      when 'stock_adjustment' then
        v_variant_id := (v_row.payload->>'variant_id')::uuid;
        v_stock_action := coalesce(nullif(v_row.payload->>'action', ''), 'restock');
        v_stock_qty := coalesce((v_row.payload->>'quantity')::integer, 0);
        v_stock_reason := coalesce(nullif(btrim(coalesce(v_row.payload->>'reason', '')), ''), 'Approbation IA : ' || v_row.title);

        if v_variant_id is null or v_stock_qty <= 0 then
          raise exception 'invalid_stock_adjustment_payload';
        end if;
        perform public.adjust_inventory(v_variant_id, v_stock_action, v_stock_qty, v_stock_reason);
        v_result_meta := jsonb_build_object('variant_id', v_variant_id, 'action', v_stock_action, 'quantity', v_stock_qty);
        v_final_status := 'executed';

      when 'campaign_budget' then
        v_camp_id := nullif(v_row.payload->>'campaign_id', '')::uuid;
        v_camp_budget := greatest(0, round(coalesce((v_row.payload->>'suggested_budget_tnd')::numeric, 0), 3));

        if v_camp_id is not null then
          update public.marketing_campaigns
          set budget_tnd = v_camp_budget,
              updated_at = now()
          where id = v_camp_id;
          if not found then
            raise exception 'campaign_not_found';
          end if;
        else
          insert into public.marketing_campaigns (
            name, campaign_type, channel, budget_tnd, status, notes, created_by
          ) values (
            coalesce(nullif(btrim(v_row.payload->>'name'), ''), v_row.title),
            case when (v_row.payload->>'campaign_type') in ('launch','promo','seasonal','flash_sale','retargeting','reactivation','cross_sell')
              then v_row.payload->>'campaign_type' else 'promo' end,
            case when (v_row.payload->>'channel') in ('meta_ads','facebook','instagram','whatsapp','email','sms')
              then v_row.payload->>'channel' else 'meta_ads' end,
            v_camp_budget,
            'draft',
            v_row.rationale,
            auth.uid()
          )
          returning id into v_camp_id;
        end if;
        v_result_meta := jsonb_build_object('campaign_id', v_camp_id, 'budget_tnd', v_camp_budget);
        v_final_status := 'executed';

      when 'refund' then
        v_return_id := (v_row.payload->>'return_id')::uuid;
        if v_return_id is null then
          raise exception 'return_id_required';
        end if;
        select status into v_ret_status from public.returns where id = v_return_id;
        if not found then
          raise exception 'return_not_found';
        end if;

        if v_ret_status = 'requested' then
          perform public.update_return_status(
            v_return_id,
            'approved'::public.return_status,
            coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Approuvé via Centre IA')
          );
          v_result_meta := jsonb_build_object('return_id', v_return_id, 'new_return_status', 'approved');
          v_final_status := 'executed';
        elsif v_ret_status = 'received' and jsonb_typeof(v_row.payload->'items') = 'array' then
          v_result_meta := public.process_return(
            v_return_id,
            v_row.payload->'items',
            coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Traité via Centre IA')
          );
          v_final_status := 'executed';
        else
          v_final_status := 'approved';
        end if;

      else
        v_final_status := 'approved';
    end case;
  end if;

  update public.ai_approvals
  set status = v_final_status,
      reviewed_by = auth.uid(),
      review_note = nullif(btrim(coalesce(_note, '')), ''),
      reviewed_at = now()
  where id = _approval_id;

  perform public.log_audit_event(
    'ai',
    'ai.approval_' || v_final_status,
    'Proposition IA « ' || v_row.title || ' » : ' || v_final_status,
    'ai_approval',
    _approval_id::text,
    jsonb_build_object(
      'action_type', v_row.action_type,
      'decision', v_final_status,
      'payload', v_row.payload,
      'execution', v_result_meta
    )
  );

  return jsonb_build_object('id', _approval_id, 'status', v_final_status, 'execution', v_result_meta);
end;
$$;

revoke all on function public.resolve_ai_approval(uuid, text, text) from public;
grant execute on function public.resolve_ai_approval(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Refresh PostgREST schema cache so the Data API picks up all new tables/RPCs immediately.
notify pgrst, 'reload schema';
