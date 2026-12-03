-- 0084: cash forecast from known due dates (cahier des charges §7), kept apart from actuals.
-- Purchase orders are counted once: remaining = order total - recorded supplier payments; a linked
-- invoice only brings its due date. Invoices without a purchase order are added on their own.

create or replace function public.cash_forecast()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v jsonb;
begin
  if not (public.has_staff_permission('finances.view') or public.has_staff_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;

  with debts as (
    select p.total_tnd - coalesce((select sum(sp.amount_tnd) from public.supplier_payments sp where sp.purchase_order_id = p.id), 0) as amount,
           coalesce((select min(i.due_date) from public.supplier_invoices i
                     where i.purchase_order_id = p.id and i.status in ('unpaid', 'partial', 'disputed')),
                    p.due_date, p.expected_at) as due,
           p.status <> 'SENT' and p.currency = 'TND' as confirmed
    from public.purchase_orders p
    where p.status not in ('DRAFT', 'CANCELLED') and p.payment_status <> 'paid'
    union all
    select i.amount_tnd - i.paid_tnd, i.due_date, i.currency = 'TND' and i.status <> 'disputed'
    from public.supplier_invoices i
    where i.purchase_order_id is null and i.status in ('unpaid', 'partial', 'disputed')
  ),
  lines as (
    select 'out' as direction,
           case when due is null then 'none' when due < current_date then 'overdue'
                when due <= current_date + 7 then 'd7' when due <= current_date + 30 then 'd30' else 'later' end as bucket,
           confirmed, amount
    from debts where amount > 0
    union all
    select 'in', 'cod', o.status = 'delivered', o.total
    from public.orders o
    where o.archived_at is null and o.payment_status = 'unpaid' and o.status in ('delivered', 'shipped', 'out_for_delivery')
  )
  select jsonb_build_object(
    'lines', coalesce((select jsonb_agg(g) from (
        select direction, bucket, confirmed, count(*) as count, sum(amount) as amount
        from lines group by direction, bucket, confirmed) g), '[]'),
    'actual_30d', jsonb_build_object(
      'paid_suppliers', (select coalesce(sum(amount_tnd), 0) from public.supplier_payments where paid_at >= now() - interval '30 days'),
      'collected', (select coalesce(sum(amount_collected), 0) from public.cash_collections where collected_at >= now() - interval '30 days')
    )
  ) into v;
  return v;
end;
$$;
revoke all on function public.cash_forecast() from public, anon;
grant execute on function public.cash_forecast() to authenticated;
