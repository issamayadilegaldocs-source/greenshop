-- 0117: customer notices for preparation and return (cahier des charges §17), a count sheet that
-- moves through the whole stock (§5.3) and an alert on unusual refusals and returns (§10.2).
create or replace function public._trg_order_status_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status
     and new.status::text in ('confirmed', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned') then
    perform public._enqueue_order_notification(new.id, 'status_' || new.status::text);
  end if;
  return new;
end $$;

-- Never counted first, then the oldest count. Rights are those of the caller.
create or replace function public.next_cycle_count_variants(_limit integer default 40)
returns table (variant_id uuid, available integer)
language sql stable security invoker set search_path = public as $$
  select i.variant_id, i.available
  from public.inventory i
  left join lateral (
    select max(c.created_at) as counted_at
    from public.inventory_count_lines l
    join public.inventory_counts c on c.id = l.count_id
    where l.variant_id = i.variant_id
  ) last on true
  order by last.counted_at nulls first, i.variant_id
  limit greatest(1, least(_limit, 500))
$$;
revoke all on function public.next_cycle_count_variants(integer) from public, anon;
grant execute on function public.next_cycle_count_variants(integer) to authenticated;

-- Share of refused or returned parcels among those that ended, last 7 days against the 28 before.
create or replace function public._trg_audit_runs_returns()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_bad integer; v_all integer; v_old_bad integer; v_old_all integer; v_flag integer := 0;
begin
  if new.scope like 'domain:%' and btrim(substring(new.scope from 8)) <> 'Commandes' then
    return new;
  end if;
  select count(*) filter (where h.to_status::text in ('refused', 'returned') and h.created_at >= now() - interval '7 days'),
         count(*) filter (where h.created_at >= now() - interval '7 days'),
         count(*) filter (where h.to_status::text in ('refused', 'returned') and h.created_at < now() - interval '7 days'),
         count(*) filter (where h.created_at < now() - interval '7 days')
  into v_bad, v_all, v_old_bad, v_old_all
  from public.order_status_history h
  join public.orders o on o.id = h.order_id and o.archived_at is null
  where h.to_status::text in ('delivered', 'refused', 'returned') and h.created_at >= now() - interval '35 days';
  -- At least five cases, twice the usual share and ten points above it.
  if v_bad >= 5 and v_old_all > 0
     and v_bad::numeric / v_all >= greatest(2 * v_old_bad::numeric / v_old_all, v_old_bad::numeric / v_old_all + 0.1) then
    v_flag := v_bad;
  end if;
  perform public._audit_add(new.id, 'Commandes', 'orders_return_spike',
    'Hausse anormale des refus et retours', 'ارتفاع غير عادي في الرفض والإرجاع', v_flag, 'ERREUR', 'majeur',
    '%s refus ou retours sur 7 jours, au moins le double du rythme habituel.',
    'Marge et frais de livraison en danger.', 'Examiner les commandes refusées et retournées dans Analytics.');
  return new;
end $$;
revoke all on function public._trg_audit_runs_returns() from public, anon, authenticated;
drop trigger if exists trg_audit_runs_y_returns on public.audit_runs;
create trigger trg_audit_runs_y_returns after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_returns();
