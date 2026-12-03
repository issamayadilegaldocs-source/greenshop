-- 0101: count sheets start empty (cahier des charges: counting independent of the theoretical
-- quantity). variance_qty is generated, so it stays null until a line is counted. Validation refuses
-- a sheet with uncounted lines. Existing rows are left as they are.
alter table public.inventory_count_lines alter column counted_qty drop not null;
alter table public.inventory_count_lines alter column counted_qty drop default;

create or replace function public.validate_inventory_count(_count_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cnt public.inventory_counts;
  v_line record;
  v_applied integer := 0;
begin
  if not public.has_permission('inventory.approve') then
    raise exception 'forbidden';
  end if;

  select * into v_cnt from public.inventory_counts where id = _count_id for update;
  if not found then raise exception 'count_not_found'; end if;
  if v_cnt.status = 'validated' then raise exception 'already_validated'; end if;
  if exists (select 1 from public.inventory_count_lines where count_id = _count_id and counted_qty is null) then
    raise exception 'uncounted_lines';
  end if;

  for v_line in
    select * from public.inventory_count_lines where count_id = _count_id and not applied
  loop
    if v_line.variance_qty <> 0 then
      if coalesce(length(btrim(v_line.reason)), 0) < 2 then
        raise exception 'reason_required_for_variance';
      end if;
      if v_line.variance_qty > 0 then
        perform public._apply_inventory_adjustment(v_line.variant_id, 'restock', v_line.variance_qty, 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason, null, null);
      else
        perform public._apply_inventory_adjustment(v_line.variant_id, 'remove', abs(v_line.variance_qty), 'Inventaire ' || v_cnt.reference || ' : ' || v_line.reason, null, null);
      end if;
      v_applied := v_applied + 1;
    end if;

    update public.inventory_count_lines set applied = true where id = v_line.id;
  end loop;

  update public.inventory_counts
  set status = 'validated', validated_by = auth.uid(), validated_at = now()
  where id = _count_id;

  perform public.log_audit_event('inventory', 'validate_count', format('Inventaire %s validé (%s écart(s))', v_cnt.reference, v_applied), 'inventory_count', _count_id::text);
  return v_applied;
end;
$$;
revoke all on function public.validate_inventory_count(uuid) from public, anon;
grant execute on function public.validate_inventory_count(uuid) to authenticated;
