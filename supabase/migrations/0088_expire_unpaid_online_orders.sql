-- 0088: an online order that is never paid must not keep its stock reserved. Only orders still
-- 'pending' expire: once staff have confirmed one (e.g. switched to cash by phone) it is theirs.
-- Cancellation goes through _apply_order_status, which releases the reservation exactly once.

create or replace function public.expire_unpaid_online_orders(_minutes integer default 120)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.orders
    where payment_method in ('konnect', 'flouci', 'paymee', 'clictopay')
      and payment_status = 'unpaid'
      and status = 'pending'
      and archived_at is null
      and created_at < now() - make_interval(mins => greatest(coalesce(_minutes, 120), 60))
    for update skip locked
  loop
    perform public._apply_order_status(v_id, 'cancelled', 'Paiement en ligne non reçu', null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.expire_unpaid_online_orders(integer) from public, anon, authenticated;
grant execute on function public.expire_unpaid_online_orders(integer) to service_role;
