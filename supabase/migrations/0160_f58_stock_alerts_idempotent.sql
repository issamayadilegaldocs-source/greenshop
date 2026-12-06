-- =====================================================================
-- 0160: F-58 Back-in-stock alerts idempotent dispatch & per-product settings
--   - products.allow_stock_alert, products.supplier_lead_days
--   - back_in_stock_dispatches (unique per alert_id + channel)
--   - trigger on inventory restock (0 -> >0) dispatching pending alerts once
-- =====================================================================

alter table public.products
  add column if not exists allow_stock_alert boolean not null default true,
  add column if not exists supplier_lead_days integer check (supplier_lead_days is null or supplier_lead_days >= 0);

create table if not exists public.back_in_stock_dispatches (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.back_in_stock_alerts(id) on delete cascade,
  channel text not null check (channel in ('email', 'sms')),
  recipient text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  unique (alert_id, channel)
);

alter table public.back_in_stock_dispatches enable row level security;
revoke all on table public.back_in_stock_dispatches from anon, authenticated;
grant select on table public.back_in_stock_dispatches to authenticated;
grant all on table public.back_in_stock_dispatches to service_role;

drop policy if exists "Staff read back_in_stock_dispatches" on public.back_in_stock_dispatches;
create policy "Staff read back_in_stock_dispatches" on public.back_in_stock_dispatches
  for select to authenticated
  using (public.is_staff());

create or replace function public.dispatch_back_in_stock_for_variant(_variant_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_channel text := 'email';
  v_product_id uuid;
  v_allow boolean := true;
  v_count int := 0;
  r record;
begin
  select value into v_cfg from public.app_settings where key = 'features.stock_alerts_preorder';
  if v_cfg is not null and coalesce((v_cfg->>'enabled')::boolean, true) = false then
    return 0;
  end if;
  if v_cfg is not null and (v_cfg->>'channel') in ('email', 'sms', 'both') then
    v_channel := v_cfg->>'channel';
  end if;

  select pv.product_id, coalesce(p.allow_stock_alert, true)
    into v_product_id, v_allow
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
   where pv.id = _variant_id;
  if not found or not v_allow then
    return 0;
  end if;

  for r in
    select b.id, b.email, b.phone
      from public.back_in_stock_alerts b
     where b.status = 'pending'
       and b.product_id = v_product_id
       and (b.variant_id is null or b.variant_id = _variant_id)
     for update skip locked
  loop
    if v_channel in ('email', 'both') and nullif(trim(coalesce(r.email, '')), '') is not null then
      insert into public.back_in_stock_dispatches(alert_id, channel, recipient)
      values (r.id, 'email', trim(r.email))
      on conflict (alert_id, channel) do nothing;
    end if;
    if v_channel in ('sms', 'both') and nullif(trim(coalesce(r.phone, '')), '') is not null then
      insert into public.back_in_stock_dispatches(alert_id, channel, recipient)
      values (r.id, 'sms', trim(r.phone))
      on conflict (alert_id, channel) do nothing;
    end if;

    update public.back_in_stock_alerts
       set status = 'notified',
           notified_at = now()
     where id = r.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public.dispatch_back_in_stock_for_variant(uuid) from public;
grant execute on function public.dispatch_back_in_stock_for_variant(uuid) to authenticated;

create or replace function public._trg_inventory_restock_alerts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(old.available, 0) <= 0 and coalesce(new.available, 0) > 0 then
    perform public.dispatch_back_in_stock_for_variant(new.variant_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_inventory_restock_alerts on public.inventory;
create trigger trg_inventory_restock_alerts
  after update of available
  on public.inventory
  for each row
  execute function public._trg_inventory_restock_alerts();
