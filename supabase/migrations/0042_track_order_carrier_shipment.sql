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
