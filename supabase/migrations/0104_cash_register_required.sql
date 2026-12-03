-- 0104: cash sales and cash refunds need an open register. Apply only after the POS screen that can
-- open one is deployed.
create or replace function public._pos_cash_session()
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.cash_sessions where status = 'open' for share;
  if v_id is null then raise exception 'no_open_cash_session'; end if;
  return v_id;
end $$;
revoke all on function public._pos_cash_session() from public, anon, authenticated;
