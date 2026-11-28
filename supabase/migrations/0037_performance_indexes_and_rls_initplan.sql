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
