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
