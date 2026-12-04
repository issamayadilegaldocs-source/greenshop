-- 0118: stock held for quality control (cahier des charges V2 §10). Quarantined units leave the
-- sellable stock and their lots; the decision either puts them back or books them as damaged.
alter type public.movement_type add value if not exists 'quarantine';
alter type public.movement_type add value if not exists 'quarantine_release';

create table if not exists public.stock_quarantines (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  sku text not null,
  quantity integer not null check (quantity > 0),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'released', 'rejected')),
  decision_note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz
);
alter table public.stock_quarantines enable row level security;
revoke all on public.stock_quarantines from anon, authenticated;
grant select on public.stock_quarantines to authenticated;
grant all on public.stock_quarantines to service_role;
drop policy if exists stock_quarantines_read on public.stock_quarantines;
create policy stock_quarantines_read on public.stock_quarantines for select to authenticated
  using (public.has_permission('inventory.view') or public.has_permission('inventory.manage'));

create or replace function public.quarantine_stock(_sku text, _quantity integer, _reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_variant uuid; v_sku text; v_id uuid;
begin
  if not public.has_permission('inventory.manage') then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_reason)), 0) < 2 then raise exception 'reason_required'; end if;
  select id, sku into v_variant, v_sku from public.product_variants where upper(sku) = upper(btrim(_sku));
  if v_variant is null then raise exception 'variant_not_found'; end if;
  perform public._move_stock(v_variant, 'available', null, _quantity, 'quarantine', _reason, null, null, auth.uid());
  perform public._consume_batches_fifo(v_variant, _quantity);
  insert into public.stock_quarantines (variant_id, sku, quantity, reason, created_by)
  values (v_variant, v_sku, _quantity, left(btrim(_reason), 500), auth.uid()) returning id into v_id;
  perform public.log_audit_event('inventory', 'quarantine.opened', format('Quarantaine %s ×%s', v_sku, _quantity), 'stock_quarantine', v_id::text);
  return v_id;
end $$;

create or replace function public.decide_quarantine(_id uuid, _release boolean, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.stock_quarantines; v_cost numeric(12,3);
begin
  if not public.has_permission('inventory.manage') then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_note)), 0) < 2 then raise exception 'reason_required'; end if;
  select * into v from public.stock_quarantines where id = _id for update;
  if not found or v.status <> 'open' then raise exception 'invalid_transition'; end if;
  perform public._move_stock(v.variant_id, null, case when _release then 'available' else 'damaged' end,
    v.quantity, 'quarantine_release', _note, null, null, auth.uid());
  if _release then
    perform public._recredit_batches(v.variant_id, v.quantity);
  else
    select cost into v_cost from public.variant_costs where variant_id = v.variant_id;
    insert into public.finance_entries(entry_type, amount, variant_id, dedupe_key, created_by, note)
    values ('damage_loss', coalesce(v_cost, 0) * v.quantity, v.variant_id, 'quarantine:' || v.id, auth.uid(), left(_note, 300))
    on conflict (dedupe_key) do nothing;
  end if;
  update public.stock_quarantines
  set status = case when _release then 'released' else 'rejected' end,
      decision_note = left(btrim(_note), 500), decided_by = auth.uid(), decided_at = now()
  where id = _id;
  perform public.log_audit_event('inventory', 'quarantine.decided',
    format('Quarantaine %s : %s', v.sku, case when _release then 'remise en vente' else 'rejetée' end),
    'stock_quarantine', _id::text);
end $$;
revoke all on function public.quarantine_stock(text, integer, text), public.decide_quarantine(uuid, boolean, text) from public, anon;
grant execute on function public.quarantine_stock(text, integer, text), public.decide_quarantine(uuid, boolean, text) to authenticated;
