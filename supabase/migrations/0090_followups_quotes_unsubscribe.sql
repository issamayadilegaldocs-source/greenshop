-- 0090: dated follow-up tasks (cahier des charges §9), supplier price requests and quotes
-- (§5.2) and a simple newsletter unsubscribe (§9).

create table if not exists public.follow_up_tasks (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  due_at timestamptz not null,
  assigned_to text check (length(assigned_to) <= 120),
  done_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_follow_up_tasks_open on public.follow_up_tasks(due_at) where done_at is null;

alter table public.follow_up_tasks enable row level security;
revoke all on public.follow_up_tasks from anon;
revoke delete on public.follow_up_tasks from authenticated;
grant select, insert, update on public.follow_up_tasks to authenticated;
drop policy if exists follow_up_tasks_staff on public.follow_up_tasks;
create policy follow_up_tasks_staff on public.follow_up_tasks for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- A quote is kept apart from purchase orders: it is not a commitment and never counts as debt.
create table if not exists public.supplier_quotes (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  details text check (length(details) <= 4000),
  amount numeric(14,3) check (amount >= 0),
  currency text not null default 'TND' check (currency in ('TND', 'CNY', 'USD', 'EUR')),
  lead_time_days integer check (lead_time_days between 0 and 730),
  valid_until date,
  status text not null default 'requested' check (status in ('requested', 'received', 'accepted', 'rejected')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_supplier_quotes_supplier on public.supplier_quotes(supplier_id, created_at desc);

alter table public.supplier_quotes enable row level security;
revoke all on public.supplier_quotes from anon;
revoke delete on public.supplier_quotes from authenticated;
grant select, insert, update on public.supplier_quotes to authenticated;
drop policy if exists supplier_quotes_staff on public.supplier_quotes;
create policy supplier_quotes_staff on public.supplier_quotes for all to authenticated
  using (public.is_admin() or public.has_permission('suppliers.manage') or public.has_permission('purchases.manage'))
  with check (public.is_admin() or public.has_permission('suppliers.manage') or public.has_permission('purchases.manage'));
drop trigger if exists trg_supplier_quotes_updated on public.supplier_quotes;
create trigger trg_supplier_quotes_updated before update on public.supplier_quotes
  for each row execute function public.set_updated_at();
drop trigger if exists trg_audit_fin_supplier_quotes on public.supplier_quotes;
create trigger trg_audit_fin_supplier_quotes after insert or update or delete on public.supplier_quotes
  for each row execute function public.audit_row();

-- Silent on purpose: the answer never tells whether an address is subscribed.
create or replace function public.unsubscribe_newsletter(_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(_email, '')));
begin
  if v_email = '' or length(v_email) > 100 then return; end if;
  if not public.rate_limit_hit('form:unsub:' || v_email, 5, 3600) then raise exception 'too_many_requests'; end if;
  update public.newsletter_subscribers
  set is_subscribed = false, unsubscribed_at = now()
  where lower(email) = v_email and is_subscribed;
end;
$$;
revoke all on function public.unsubscribe_newsletter(text) from public;
grant execute on function public.unsubscribe_newsletter(text) to anon, authenticated;
