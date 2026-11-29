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
