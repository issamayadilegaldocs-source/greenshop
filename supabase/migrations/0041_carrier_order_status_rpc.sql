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
