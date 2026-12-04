-- 0131: journaled merchandising rules (cahier des charges V2 §6.2): pin a product on the home
-- selection for a campaign, or exclude it from the home blocks for a while. Reasons stay private.
create table if not exists public.merchandising_rules (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  action text not null check (action in ('pin', 'exclude')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  reason text not null check (length(btrim(reason)) between 3 and 200),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
alter table public.merchandising_rules enable row level security;
revoke all on public.merchandising_rules from anon, authenticated;
grant select, insert, delete on public.merchandising_rules to authenticated;
grant all on public.merchandising_rules to service_role;
create policy "Marketing manages merchandising" on public.merchandising_rules for all to authenticated
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));

create or replace function public.trg_merchandising_journal()
returns trigger language plpgsql security definer set search_path = public as $$
declare r public.merchandising_rules := case when tg_op = 'DELETE' then old else new end;
begin
  perform public.log_audit_event('marketing', 'merchandising.' || lower(tg_op),
    r.action || ' : ' || r.reason, 'product', r.product_id::text);
  return r;
end $$;
revoke all on function public.trg_merchandising_journal() from public, anon, authenticated;
create trigger trg_merchandising_journal after insert or delete on public.merchandising_rules
  for each row execute function public.trg_merchandising_journal();

create or replace function public.active_merchandising()
returns table (product_id uuid, action text)
language sql stable security definer set search_path = public as $$
  select product_id, action from public.merchandising_rules
   where starts_at <= now() and (ends_at is null or ends_at > now())
   order by created_at desc limit 100;
$$;
revoke all on function public.active_merchandising() from public;
grant execute on function public.active_merchandising() to anon, authenticated;
