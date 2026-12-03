-- 0078: fixes found when reviewing 0072, 0073 and 0075.

-- 1. Reminders: skip shoppers who ordered since the cart, and send at most one reminder per
--    address per 7 days (upsert_abandoned_cart is callable by anyone with any address).
create or replace function public.abandoned_carts_due_for_reminder(_limit integer default 20)
returns setof public.abandoned_carts
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.abandoned_carts c
  where c.id in (
    select distinct on (lower(a.customer_email)) a.id
    from public.abandoned_carts a
    where a.status = 'abandoned'
      and a.marketing_consent
      and a.customer_email is not null
      and a.reminder_count = 0
      and a.updated_at < now() - interval '24 hours'
      and not exists (
        select 1 from public.customer_consents cc
        where cc.email_opt_in = false
          and cc.customer_key in (
            a.user_id::text,
            'phone:' || regexp_replace(coalesce(a.customer_phone, ''), '\D', '', 'g')
          )
      )
      and not exists (
        select 1 from public.orders o
        where o.created_at >= a.created_at
          and (
            lower(o.email) = lower(a.customer_email)
            or (length(regexp_replace(coalesce(a.customer_phone, ''), '\D', '', 'g')) >= 8
                and right(regexp_replace(o.phone, '\D', '', 'g'), 8)
                  = right(regexp_replace(a.customer_phone, '\D', '', 'g'), 8))
          )
      )
      and not exists (
        select 1 from public.abandoned_carts r
        where lower(r.customer_email) = lower(a.customer_email)
          and r.last_reminded_at > now() - interval '7 days'
      )
    order by lower(a.customer_email), a.updated_at desc
  )
  order by c.updated_at
  limit greatest(1, least(coalesce(_limit, 20), 200));
$$;
revoke all on function public.abandoned_carts_due_for_reminder(integer) from public, anon, authenticated;
grant execute on function public.abandoned_carts_due_for_reminder(integer) to service_role;

-- 2. Contact form is public: at most 5 tickets per phone per hour for non-staff.
create or replace function public._trg_support_ticket_flood()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() and (
    select count(*) from public.support_tickets
    where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(coalesce(new.phone, ''), '\D', '', 'g')
      and created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'too_many_requests';
  end if;
  return new;
end;
$$;
revoke all on function public._trg_support_ticket_flood() from public, anon, authenticated;
drop trigger if exists trg_support_ticket_flood on public.support_tickets;
create trigger trg_support_ticket_flood
  before insert on public.support_tickets
  for each row execute function public._trg_support_ticket_flood();

-- 3. Circuit separation also covers purchase lines, supplier payments and supplier invoices.
create or replace function public._trg_purchase_child_circuit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_import boolean;
  v_local boolean;
  v_row jsonb;
  v_origin text;
begin
  if auth.uid() is not null then
    v_import := public.has_permission('imports.manage');
    v_local := public.has_permission('purchases.local');
    if v_import <> v_local then
      foreach v_row in array array[
        case when tg_op <> 'INSERT' then to_jsonb(old) end,
        case when tg_op <> 'DELETE' then to_jsonb(new) end
      ] loop
        continue when v_row is null;
        v_origin := coalesce(
          (select origin_type::text from public.purchase_orders where id = (v_row->>'purchase_order_id')::uuid),
          v_row->>'origin_type',
          (select origin_type::text from public.suppliers where id = (v_row->>'supplier_id')::uuid)
        );
        if (v_import and v_origin = 'LOCAL') or (v_local and v_origin = 'IMPORT') then
          raise exception 'wrong_purchase_circuit';
        end if;
      end loop;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public._trg_purchase_child_circuit() from public, anon, authenticated;

drop trigger if exists trg_purchase_order_items_circuit on public.purchase_order_items;
create trigger trg_purchase_order_items_circuit
  before insert or update or delete on public.purchase_order_items
  for each row execute function public._trg_purchase_child_circuit();
drop trigger if exists trg_supplier_payments_circuit on public.supplier_payments;
create trigger trg_supplier_payments_circuit
  before insert or update or delete on public.supplier_payments
  for each row execute function public._trg_purchase_child_circuit();
drop trigger if exists trg_supplier_invoices_circuit on public.supplier_invoices;
create trigger trg_supplier_invoices_circuit
  before insert or update or delete on public.supplier_invoices
  for each row execute function public._trg_purchase_child_circuit();
