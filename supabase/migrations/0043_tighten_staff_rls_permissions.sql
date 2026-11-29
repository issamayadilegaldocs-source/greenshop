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
