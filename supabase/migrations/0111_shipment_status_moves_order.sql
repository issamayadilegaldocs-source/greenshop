-- 0111: a parcel status set by hand or from a carrier file moves its order too, through the normal
-- transitions (cahier des charges §4.3). If the order refuses, the parcel is still updated, the order
-- steps are all rolled back and the reason is returned.
create or replace function public.set_shipment_status(_shipment_id uuid, _status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ship public.delivery_shipments;
  v_current text;
  v_target text;
  v_next text;
  v_refused text;
begin
  if not (public.is_admin() or public.has_permission('delivery.manage') or public.has_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;
  update public.delivery_shipments set status = _status, updated_at = now()
  where id = _shipment_id returning * into v_ship;
  if not found then raise exception 'shipment_not_found'; end if;

  v_target := case
    when _status in ('picked_up', 'in_transit', 'out_for_delivery') then 'shipped'
    when _status = 'delivered' then 'delivered'
    when _status = 'returned_to_origin' then 'return_in_progress'
  end;
  if v_target is null then return jsonb_build_object('refused', null); end if;

  begin
    loop
      select status::text into v_current from public.orders where id = v_ship.order_id;
      exit when v_current = v_target
        or (v_target = 'shipped' and v_current in ('out_for_delivery', 'delivered'))
        or (v_target = 'return_in_progress' and v_current = 'returned');
      v_next := case
        when v_target in ('shipped', 'delivered') then case v_current
          when 'pending' then 'confirmed'
          when 'confirmed' then 'preparing'
          when 'preparing' then 'shipped'
          when 'ready_to_ship' then 'shipped'
          when 'shipped' then 'delivered'
          when 'out_for_delivery' then 'delivered'
        end
        else case v_current
          when 'shipped' then 'refused'
          when 'out_for_delivery' then 'refused'
          when 'refused' then 'return_in_progress'
        end
      end;
      if v_next is null then raise exception 'invalid_transition'; end if;
      perform public.update_order_status(v_ship.order_id, v_next::public.order_status,
        'Suivi colis ' || coalesce(v_ship.tracking_number, v_ship.order_reference));
    end loop;
  exception when others then
    v_refused := sqlerrm;
  end;
  return jsonb_build_object('refused', v_refused);
end $$;
revoke all on function public.set_shipment_status(uuid, text) from public, anon;
grant execute on function public.set_shipment_status(uuid, text) to authenticated;
