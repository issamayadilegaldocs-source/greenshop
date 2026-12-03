-- 0077: let the call agent leave a note for the courier on the order (Ma file).
-- Appended after the customer's own instructions, never replacing them.

create or replace function public.add_order_delivery_note(_order_id uuid, _note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := left(trim(coalesce(_note, '')), 300);
begin
  if not (public.has_staff_permission('orders.manage') or public.has_staff_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;
  if v_note = '' then
    return;
  end if;
  update public.orders
     set instructions = concat_ws(' · ', nullif(instructions, ''), v_note)
   where id = _order_id
     and position(v_note in coalesce(instructions, '')) = 0;
end;
$$;

revoke all on function public.add_order_delivery_note(uuid, text) from public, anon;
grant execute on function public.add_order_delivery_note(uuid, text) to authenticated;
