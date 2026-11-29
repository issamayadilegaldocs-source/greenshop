-- Accounting-safe archival of test orders and linked financial ledger entries.
-- Excludes archived test orders from P&L, BI analytics, and dashboard KPIs while
-- preserving the full audit trail and restoring any net stock deducted by test orders.

alter table public.orders
  add column if not exists archived_at timestamptz;

alter table public.finance_entries
  add column if not exists archived_at timestamptz;

create index if not exists idx_orders_active_created
  on public.orders (created_at desc)
  where archived_at is null;

create index if not exists idx_finance_entries_active_created
  on public.finance_entries (created_at desc)
  where archived_at is null;

-- Ensure default Tunisian fiscal settings row exists so single-row lookups never 406
insert into public.tax_settings (id, vat_rate_pct, stamp_duty_tnd, fiscal_id, vat_included_in_prices)
values (1, 19.00, 1.000, '', true)
on conflict (id) do nothing;

create or replace function public.admin_archive_test_order(
  _reference text,
  _reason text default 'Commande de test archivée'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_now timestamptz := now();
  v_archived_entries integer := 0;
  v_restored_total integer := 0;
  v_rec record;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_order
  from public.orders
  where reference = upper(trim(_reference))
    and archived_at is null
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'not_found_or_already_archived',
      'reference', upper(trim(_reference))
    );
  end if;

  -- Restore any net available stock deducted by this test order
  for v_rec in
    select
      im.variant_id,
      max(im.sku) as sku,
      (
        sum(case when im.from_bucket = 'available' then im.quantity else 0 end)
        - sum(case when im.to_bucket = 'available' then im.quantity else 0 end)
      )::integer as restore_qty
    from public.inventory_movements im
    where im.order_id = v_order.id
    group by im.variant_id
    having (
      sum(case when im.from_bucket = 'available' then im.quantity else 0 end)
      - sum(case when im.to_bucket = 'available' then im.quantity else 0 end)
    ) > 0
  loop
    update public.inventory
    set available = available + v_rec.restore_qty,
        updated_at = v_now
    where variant_id = v_rec.variant_id;

    insert into public.inventory_movements (
      variant_id, sku, movement_type, quantity, from_bucket, to_bucket,
      order_id, reason, created_by
    ) values (
      v_rec.variant_id,
      coalesce(v_rec.sku, ''),
      'restock',
      v_rec.restore_qty,
      null,
      'available',
      v_order.id,
      left(coalesce(nullif(trim(_reason), ''), 'Archivage test') || ' (' || v_order.reference || ')', 200),
      auth.uid()
    );

    v_restored_total := v_restored_total + v_rec.restore_qty;
  end loop;

  -- Archive linked financial ledger entries (both order-level and return-level)
  update public.finance_entries
  set archived_at = v_now
  where archived_at is null
    and (
      order_id = v_order.id
      or return_id in (select id from public.returns where order_id = v_order.id)
    );
  get diagnostics v_archived_entries = row_count;

  -- Archive the order itself
  update public.orders
  set archived_at = v_now,
      updated_at = v_now
  where id = v_order.id;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'reference', v_order.reference,
    'archived_finance_entries', v_archived_entries,
    'restored_units', v_restored_total
  );
end;
$$;

revoke all on function public.admin_archive_test_order(text, text) from public, anon;
grant execute on function public.admin_archive_test_order(text, text) to authenticated;
