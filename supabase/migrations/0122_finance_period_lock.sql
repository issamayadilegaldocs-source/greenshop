-- 0122: closed accounting periods (cahier des charges V2 §14). Nothing dated on or before the lock
-- can be added, changed or removed; corrections are new entries dated after it.
create table if not exists public.finance_period_lock (
  id boolean primary key default true check (id),
  locked_until date,
  note text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.finance_period_lock enable row level security;
revoke all on public.finance_period_lock from anon, authenticated;
grant select on public.finance_period_lock to authenticated;
grant all on public.finance_period_lock to service_role;
drop policy if exists finance_period_lock_read on public.finance_period_lock;
create policy finance_period_lock_read on public.finance_period_lock for select to authenticated
  using (public.has_permission('finances.view') or public.has_permission('finances.manage'));

create or replace function public.set_finance_period_lock(_until date, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_current date;
begin
  if not public.has_permission('finances.manage') then raise exception 'forbidden'; end if;
  if coalesce(length(btrim(_note)), 0) < 2 then raise exception 'reason_required'; end if;
  if _until >= (now() at time zone 'Africa/Tunis')::date then raise exception 'period_not_finished'; end if;
  select locked_until into v_current from public.finance_period_lock for update;
  -- Closing is the Finance role's job; reopening is not.
  if v_current is not null and (_until is null or _until < v_current) and not public.is_admin() then
    raise exception 'reopen_admin_only';
  end if;
  insert into public.finance_period_lock (id, locked_until, note, updated_by, updated_at)
  values (true, _until, left(btrim(_note), 500), auth.uid(), now())
  on conflict (id) do update set locked_until = excluded.locked_until, note = excluded.note,
    updated_by = excluded.updated_by, updated_at = now();
  perform public.log_audit_event('finance', 'finance.period_lock',
    format('Clôture : %s → %s. %s', coalesce(v_current::text, 'aucune'), coalesce(_until::text, 'aucune'), left(btrim(_note), 200)),
    'finance_period_lock', null);
end $$;
revoke all on function public.set_finance_period_lock(date, text) from public, anon;
grant execute on function public.set_finance_period_lock(date, text) to authenticated;

create or replace function public.trg_finance_period_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_lock date; v_old date; v_new date; v_column text := tg_argv[0];
begin
  select locked_until into v_lock from public.finance_period_lock;
  if v_lock is not null then
    -- "created_at" is an instant read in Tunis time; "expense_date" is already a Tunisian date.
    if tg_op <> 'INSERT' then
      v_old := case when v_column = 'created_at'
        then ((to_jsonb(old) ->> v_column)::timestamptz at time zone 'Africa/Tunis')::date
        else (to_jsonb(old) ->> v_column)::date end;
    end if;
    if tg_op <> 'DELETE' then
      v_new := case when v_column = 'created_at'
        then ((to_jsonb(new) ->> v_column)::timestamptz at time zone 'Africa/Tunis')::date
        else (to_jsonb(new) ->> v_column)::date end;
    end if;
    if v_old <= v_lock or v_new <= v_lock then raise exception 'period_locked'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.trg_finance_period_guard() from public, anon, authenticated;

drop trigger if exists trg_finance_period_guard on public.finance_entries;
create trigger trg_finance_period_guard before insert or update or delete on public.finance_entries
  for each row execute function public.trg_finance_period_guard('created_at');
drop trigger if exists trg_expense_period_guard on public.operating_expenses;
create trigger trg_expense_period_guard before insert or update or delete on public.operating_expenses
  for each row execute function public.trg_finance_period_guard('expense_date');
