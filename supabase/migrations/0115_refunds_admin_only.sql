-- 0115: only an administrator can record a refund (owner decision, cahier des charges §12.2). Every
-- refund path writes a finance entry, so the rule sits there; server jobs without a user are unaffected.
create or replace function public._finance_refund_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.entry_type::text in ('refund', 'card_refund') and auth.uid() is not null and not public.is_admin() then
    raise exception 'refund_admin_only';
  end if;
  return new;
end $$;
revoke all on function public._finance_refund_guard() from public, anon, authenticated;
drop trigger if exists trg_finance_refund_guard on public.finance_entries;
create trigger trg_finance_refund_guard before insert on public.finance_entries
  for each row execute function public._finance_refund_guard();
