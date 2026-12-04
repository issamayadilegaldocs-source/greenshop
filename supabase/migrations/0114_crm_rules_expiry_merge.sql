-- 0114: configurable customer segment rules computed nightly (cahier des charges §6.2), loyalty point
-- expiry, off by default (§6.3), and reversible merging of duplicate customers (§6.1).
alter table public.store_settings
  add column if not exists seg_vip_orders integer not null default 3 check (seg_vip_orders > 0),
  add column if not exists seg_vip_spent_tnd numeric(12,3) not null default 500 check (seg_vip_spent_tnd > 0),
  add column if not exists seg_high_basket_tnd numeric(12,3) not null default 200 check (seg_high_basket_tnd > 0),
  add column if not exists seg_loyal_orders integer not null default 2 check (seg_loyal_orders > 0),
  add column if not exists seg_inactive_days integer not null default 60 check (seg_inactive_days > 0),
  add column if not exists loyalty_expiry_enabled boolean not null default false,
  add column if not exists loyalty_expiry_months integer not null default 12
    check (loyalty_expiry_months between 1 and 120);

create table if not exists public.customer_segments (
  customer_key text primary key,
  segments text[] not null,
  reasons text[] not null,
  computed_at timestamptz not null default now()
);
alter table public.customer_segments enable row level security;
revoke all on public.customer_segments from anon, authenticated;
grant select on public.customer_segments to authenticated;
grant all on public.customer_segments to service_role;
drop policy if exists customer_segments_read on public.customer_segments;
create policy customer_segments_read on public.customer_segments for select to authenticated
  using (public.is_admin() or public.has_permission('customers.view') or public.has_permission('customers.manage'));

-- Oldest points are spent first: what exceeds the points earned during the period has expired.
-- Running it again changes nothing.
create or replace function public.expire_loyalty_points()
returns integer language plpgsql security definer set search_path = public as $$
declare v_months integer; r record; v_count integer := 0;
begin
  select loyalty_expiry_months into v_months from public.store_settings where loyalty_expiry_enabled;
  if v_months is null then return 0; end if;
  for r in
    select a.user_id, a.points_balance - coalesce((
      select sum(t.points_delta) from public.loyalty_transactions t
      where t.user_id = a.user_id and t.points_delta > 0
        and t.created_at > now() - make_interval(months => v_months)), 0)::integer as expired
    from public.loyalty_accounts a
    where a.points_balance > 0
    for update of a
  loop
    continue when r.expired <= 0;
    update public.loyalty_accounts set points_balance = points_balance - r.expired, updated_at = now()
    where user_id = r.user_id;
    insert into public.loyalty_transactions (user_id, points_delta, reason)
    values (r.user_id, -r.expired, format('Expiration des points de plus de %s mois', v_months));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function public.expire_loyalty_points() from public, anon, authenticated;
grant execute on function public.expire_loyalty_points() to service_role;

-- A merge is only a pointer between two customer keys: no order, note or account is rewritten.
create table if not exists public.customer_merges (
  id uuid primary key default gen_random_uuid(),
  source_key text not null,
  target_key text not null check (target_key <> source_key),
  merged_by uuid references auth.users(id) on delete set null,
  merged_at timestamptz not null default now(),
  undone_by uuid references auth.users(id) on delete set null,
  undone_at timestamptz
);
create unique index if not exists uq_customer_merges_active on public.customer_merges(source_key) where undone_at is null;
alter table public.customer_merges enable row level security;
revoke all on public.customer_merges from anon, authenticated;
grant select on public.customer_merges to authenticated;
grant all on public.customer_merges to service_role;
drop policy if exists customer_merges_read on public.customer_merges;
create policy customer_merges_read on public.customer_merges for select to authenticated
  using (public.is_admin() or public.has_permission('customers.view') or public.has_permission('customers.manage'));

create or replace function public.merge_customers(_source text, _target text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_source text := btrim(_source); v_key text := btrim(_target); v_next text; v_id uuid;
begin
  if not (public.is_admin() or public.has_permission('customers.manage')) then raise exception 'forbidden'; end if;
  if coalesce(v_source, '') = '' or coalesce(v_key, '') = '' then raise exception 'invalid_payload'; end if;
  lock table public.customer_merges in share row exclusive mode;
  -- Follow the target to its final record, refusing a loop.
  loop
    if v_key = v_source then raise exception 'merge_loop'; end if;
    select target_key into v_next from public.customer_merges where source_key = v_key and undone_at is null;
    exit when not found;
    v_key := v_next;
  end loop;
  if exists (select 1 from public.customer_merges where source_key = v_source and undone_at is null) then
    raise exception 'already_merged';
  end if;
  insert into public.customer_merges (source_key, target_key, merged_by)
  values (v_source, v_key, auth.uid()) returning id into v_id;
  perform public.log_audit_event('customers', 'customer.merged', 'Fusion de deux fiches clients', 'customer_merge', v_id::text);
  return v_id;
end $$;

create or replace function public.unmerge_customers(_merge_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.has_permission('customers.manage')) then raise exception 'forbidden'; end if;
  update public.customer_merges set undone_at = now(), undone_by = auth.uid()
  where id = _merge_id and undone_at is null;
  if not found then raise exception 'invalid_transition'; end if;
  perform public.log_audit_event('customers', 'customer.unmerged', 'Annulation d''une fusion de fiches', 'customer_merge', _merge_id::text);
end $$;
revoke all on function public.merge_customers(text, text), public.unmerge_customers(uuid) from public, anon;
grant execute on function public.merge_customers(text, text), public.unmerge_customers(uuid) to authenticated;
