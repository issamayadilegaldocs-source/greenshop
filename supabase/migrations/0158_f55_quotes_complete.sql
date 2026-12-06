-- =====================================================================
-- 0158: F-55 Complete customer quotes workflow
--   - Server-enforced trigger recalculating subtotal_tnd / total_tnd on
--     every insert or staff edit (never freely typed)
--   - send_customer_quote RPC (orders.manage / admin) -> status = 'sent'
--   - get_overdue_quotes RPC using features.quotes.sla_hours from app_settings
-- =====================================================================

alter table public.customer_quotes
  add column if not exists sent_at timestamptz;

create or replace function public._trg_recalc_customer_quote_totals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub numeric(12,3) := 0;
  v_disc numeric(12,3) := greatest(0, coalesce(new.discount_tnd, 0));
begin
  if new.items is not null and jsonb_typeof(new.items) = 'array' then
    select coalesce(
      round(sum(
        greatest(0, coalesce((e->>'unit_price_tnd')::numeric, (e->>'unit_price')::numeric, 0))
        * greatest(1, coalesce((e->>'quantity')::int, 1))
      ), 3),
      0
    )
      into v_sub
      from jsonb_array_elements(new.items) e;
  end if;

  new.subtotal_tnd := v_sub;
  new.discount_tnd := least(v_sub, v_disc);
  new.total_tnd := greatest(0, round(v_sub - new.discount_tnd, 3));
  return new;
end;
$$;

drop trigger if exists trg_recalc_customer_quote_totals on public.customer_quotes;
create trigger trg_recalc_customer_quote_totals
  before insert or update of items, discount_tnd
  on public.customer_quotes
  for each row
  execute function public._trg_recalc_customer_quote_totals();

create or replace function public.send_customer_quote(
  _quote_id uuid,
  _items jsonb default null,
  _discount_tnd numeric default null,
  _valid_until date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q public.customer_quotes%rowtype;
  v_cfg jsonb;
  v_validity_days int := 15;
  v_valid date;
begin
  if not (public.is_admin() or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_q from public.customer_quotes where id = _quote_id for update;
  if not found then
    raise exception 'quote_not_found';
  end if;
  if v_q.status = 'converted' then
    raise exception 'quote_already_converted';
  end if;

  select value into v_cfg from public.app_settings where key = 'features.quotes';
  if v_cfg is not null and (v_cfg->>'validity_days') is not null then
    v_validity_days := greatest(1, (v_cfg->>'validity_days')::int);
  end if;

  v_valid := coalesce(_valid_until, greatest(v_q.valid_until, current_date + v_validity_days));

  update public.customer_quotes
     set items = coalesce(_items, items),
         discount_tnd = coalesce(_discount_tnd, discount_tnd),
         valid_until = v_valid,
         status = 'sent',
         sent_at = now(),
         updated_at = now()
   where id = _quote_id
   returning * into v_q;

  return jsonb_build_object(
    'id', v_q.id,
    'quote_number', v_q.quote_number,
    'status', v_q.status,
    'subtotal_tnd', v_q.subtotal_tnd,
    'discount_tnd', v_q.discount_tnd,
    'total_tnd', v_q.total_tnd,
    'valid_until', v_q.valid_until,
    'sent_at', v_q.sent_at
  );
end;
$$;
revoke all on function public.send_customer_quote(uuid, jsonb, numeric, date) from public;
grant execute on function public.send_customer_quote(uuid, jsonb, numeric, date) to authenticated;

create or replace function public.get_overdue_quotes()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_sla_hours int := 24;
  v_res jsonb;
begin
  if not (public.is_admin() or public.has_staff_permission('orders.manage')) then
    raise exception 'forbidden';
  end if;

  select value into v_cfg from public.app_settings where key = 'features.quotes';
  if v_cfg is not null and (v_cfg->>'sla_hours') is not null then
    v_sla_hours := greatest(1, (v_cfg->>'sla_hours')::int);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'quote_number', q.quote_number,
    'customer_name', q.customer_name,
    'company_name', q.company_name,
    'total_tnd', q.total_tnd,
    'created_at', q.created_at,
    'hours_waiting', round(extract(epoch from (now() - q.created_at)) / 3600.0, 1)
  ) order by q.created_at asc), '[]'::jsonb)
    into v_res
    from public.customer_quotes q
   where q.status = 'requested'
     and q.created_at < now() - make_interval(hours => v_sla_hours);

  return v_res;
end;
$$;
revoke all on function public.get_overdue_quotes() from public;
grant execute on function public.get_overdue_quotes() to authenticated;
