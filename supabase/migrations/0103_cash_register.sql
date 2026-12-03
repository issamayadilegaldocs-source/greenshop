-- 0103: shop cash register (cahier des charges §8.3). One open register at a time, opening float,
-- manual cash in/out, blind closing, variance validated with a reason.
-- Cash sales and refunds of cash sales are read from finance_entries by a trigger, so every path
-- (counter refund, returns screen, order status change) is counted exactly once. Card sales are not
-- cash. Nothing is blocked yet: 0104 requires an open register once the screen is deployed.

create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'open' check (status in ('open', 'closed', 'validated')),
  opening_float numeric(12,3) not null check (opening_float >= 0),
  opened_by uuid references auth.users(id) on delete set null,
  opened_at timestamptz not null default now(),
  counted_amount numeric(12,3) check (counted_amount >= 0),
  expected_amount numeric(12,3),
  variance numeric(12,3) generated always as (counted_amount - expected_amount) stored,
  closed_by uuid references auth.users(id) on delete set null,
  closed_at timestamptz,
  validated_by uuid references auth.users(id) on delete set null,
  validated_at timestamptz,
  variance_reason text
);
create unique index if not exists uq_cash_sessions_one_open on public.cash_sessions ((true)) where status = 'open';

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.cash_sessions(id) on delete restrict,
  kind text not null check (kind in ('sale', 'refund', 'in', 'out')),
  amount numeric(12,3) not null check (case when kind in ('sale', 'in') then amount > 0 else amount < 0 end),
  reason text,
  order_id uuid references public.orders(id) on delete restrict,
  return_id uuid references public.returns(id) on delete restrict,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_cash_movements_session on public.cash_movements(session_id, created_at);
create unique index if not exists uq_cash_movements_sale on public.cash_movements(order_id) where kind = 'sale';
create unique index if not exists uq_cash_movements_refund on public.cash_movements(return_id) where kind = 'refund';

alter table public.cash_sessions enable row level security;
alter table public.cash_movements enable row level security;
revoke all on public.cash_sessions, public.cash_movements from anon, authenticated;
grant select on public.cash_sessions, public.cash_movements to authenticated;
grant all on public.cash_sessions, public.cash_movements to service_role;
drop policy if exists cash_sessions_staff_read on public.cash_sessions;
create policy cash_sessions_staff_read on public.cash_sessions for select to authenticated using (public.is_staff());
drop policy if exists cash_movements_staff_read on public.cash_movements;
create policy cash_movements_staff_read on public.cash_movements for select to authenticated using (public.is_staff());

-- Open register, share-locked so that a closing cannot compute its total while a movement is written.
create or replace function public._pos_cash_session()
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.cash_sessions where status = 'open' for share;
  return v_id;
end $$;
revoke all on function public._pos_cash_session() from public, anon, authenticated;

create or replace function public._cash_from_finance()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_session uuid; v_ref text;
begin
  if new.entry_type::text not in ('cash_collected', 'refund') or new.amount <= 0 then
    return new;
  end if;
  select reference into v_ref from public.orders where id = new.order_id and payment_method = 'pos_cash';
  if not found then return new; end if;
  v_session := public._pos_cash_session();
  if v_session is null then return new; end if;
  insert into public.cash_movements (session_id, kind, amount, reason, order_id, return_id, created_by)
  values (
    v_session,
    case when new.entry_type::text = 'refund' then 'refund' else 'sale' end,
    case when new.entry_type::text = 'refund' then -new.amount else new.amount end,
    v_ref, new.order_id, new.return_id, auth.uid()
  )
  on conflict do nothing;
  return new;
end $$;
revoke all on function public._cash_from_finance() from public, anon, authenticated;
drop trigger if exists trg_cash_from_finance on public.finance_entries;
create trigger trg_cash_from_finance after insert on public.finance_entries
  for each row execute function public._cash_from_finance();

create or replace function public.open_cash_session(_opening_float numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if _opening_float is null or _opening_float < 0 then raise exception 'invalid_amount'; end if;
  if exists (select 1 from public.cash_sessions where status = 'open') then
    raise exception 'cash_session_already_open';
  end if;
  insert into public.cash_sessions (opening_float, opened_by) values (_opening_float, auth.uid())
  returning id into v_id;
  perform public.log_audit_event('finances', 'cash.opened',
    format('Caisse ouverte, fond initial %s DT', _opening_float), 'cash_session', v_id::text);
  return v_id;
end $$;

create or replace function public.add_cash_movement(_kind text, _amount numeric, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_session uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if _kind not in ('in', 'out') then raise exception 'invalid_kind'; end if;
  if _amount is null or round(_amount, 3) <= 0 then raise exception 'invalid_amount'; end if;
  if coalesce(length(btrim(_reason)), 0) < 2 then raise exception 'cash_reason_required'; end if;
  v_session := public._pos_cash_session();
  if v_session is null then raise exception 'no_open_cash_session'; end if;
  insert into public.cash_movements (session_id, kind, amount, reason, created_by)
  values (v_session, _kind, case when _kind = 'in' then _amount else -_amount end,
          left(btrim(_reason), 300), auth.uid());
end $$;

-- Closing is blind: the expected amount is computed here, after the count is submitted.
-- Movements of archived (test) orders are left out.
create or replace function public.close_cash_session(_counted numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.cash_sessions; v_expected numeric(12,3); v_variance numeric(12,3);
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if _counted is null or _counted < 0 then raise exception 'invalid_amount'; end if;
  select * into v from public.cash_sessions where status = 'open' for update;
  if not found then raise exception 'no_open_cash_session'; end if;
  select v.opening_float + coalesce(sum(m.amount), 0) into v_expected
  from public.cash_movements m
  left join public.orders o on o.id = m.order_id
  where m.session_id = v.id and o.archived_at is null;
  v_variance := round(_counted, 3) - v_expected;
  update public.cash_sessions
  set status = case when v_variance = 0 then 'validated' else 'closed' end,
      counted_amount = _counted, expected_amount = v_expected,
      closed_by = auth.uid(), closed_at = now()
  where id = v.id;
  perform public.log_audit_event('finances', 'cash.closed',
    format('Caisse fermée, attendu %s DT, compté %s DT, écart %s DT', v_expected, round(_counted, 3), v_variance),
    'cash_session', v.id::text);
  return jsonb_build_object('expected', v_expected, 'variance', v_variance);
end $$;

create or replace function public.validate_cash_session(_session_id uuid, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.cash_sessions;
begin
  if not (public.has_permission('finances.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  select * into v from public.cash_sessions where id = _session_id for update;
  if not found or v.status <> 'closed' then raise exception 'invalid_transition'; end if;
  if v.closed_by = auth.uid() and not public.is_admin() then
    raise exception 'self_validation_forbidden';
  end if;
  if coalesce(length(btrim(_reason)), 0) < 2 then raise exception 'cash_reason_required'; end if;
  update public.cash_sessions
  set status = 'validated', variance_reason = left(btrim(_reason), 500),
      validated_by = auth.uid(), validated_at = now()
  where id = _session_id;
  perform public.log_audit_event('finances', 'cash.validated',
    format('Écart de caisse %s DT validé : %s', v.variance, left(btrim(_reason), 200)),
    'cash_session', _session_id::text);
end $$;

-- Counter refund: the existing return functions do the stock and finance writes.
create or replace function public.pos_refund(_reference text, _items jsonb, _reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_return jsonb; v_lines jsonb; v_result jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into v_order from public.orders
  where reference = upper(btrim(_reference)) and payment_method in ('pos_cash', 'pos_card');
  if not found then raise exception 'order_not_found'; end if;
  v_return := public.admin_create_return(v_order.id, _items, _reason, null, 'received');
  select jsonb_agg(jsonb_build_object('return_item_id', ri.id, 'condition', e->>'condition'))
  into v_lines
  from public.return_items ri
  join jsonb_array_elements(_items) e on (e->>'order_item_id')::uuid = ri.order_item_id
  where ri.return_id = (v_return->>'return_id')::uuid;
  v_result := public.process_return((v_return->>'return_id')::uuid, v_lines, 'Remboursement comptoir');
  return jsonb_build_object('reference', v_return->>'reference', 'refund', v_result->'refund',
                            'payment_method', v_order.payment_method);
end $$;

revoke all on function public.open_cash_session(numeric), public.add_cash_movement(text, numeric, text),
  public.close_cash_session(numeric), public.validate_cash_session(uuid, text),
  public.pos_refund(text, jsonb, text) from public, anon;
grant execute on function public.open_cash_session(numeric), public.add_cash_movement(text, numeric, text),
  public.close_cash_session(numeric), public.validate_cash_session(uuid, text),
  public.pos_refund(text, jsonb, text) to authenticated;
