-- 0085: single-seller shop (cahier des charges §1). The marketplace self-service functions have no
-- caller in the application any more, so nobody can execute them through the API. Tables and data
-- are kept (seller_order_groups carries the platform group used by order splitting).
-- Reversible: grant execute again.

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'submit_seller_application', 'update_seller_profile', 'seller_adjust_inventory',
      'seller_listing_detail', 'seller_set_listing_status', 'seller_update_return_status',
      'update_seller_order_status', 'admin_review_seller', 'admin_set_seller_commission',
      'get_seller_shop')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
