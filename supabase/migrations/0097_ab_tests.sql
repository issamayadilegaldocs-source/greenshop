-- 0097: A/B test of the "buy now" button text (cahier des charges §10, P1). Only visitors who
-- accepted audience measurement take part. Checkout and create_order are not touched.

create table if not exists public.experiments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  label_fr text not null check (length(btrim(label_fr)) between 1 and 60),
  label_ar text not null check (length(btrim(label_ar)) between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- One running test at a time.
create unique index if not exists uq_experiments_active on public.experiments(active) where active;

create table if not exists public.experiment_visits (
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  visitor uuid not null,
  variant text not null check (variant in ('a', 'b')),
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (experiment_id, visitor)
);

alter table public.experiments enable row level security;
alter table public.experiment_visits enable row level security;
revoke all on public.experiments, public.experiment_visits from anon, authenticated;
grant select, insert, update on public.experiments to authenticated;
grant select on public.experiment_visits to authenticated;
grant select, insert, update, delete on public.experiment_visits to service_role;
drop policy if exists experiments_marketing on public.experiments;
create policy experiments_marketing on public.experiments for all to authenticated
  using (public.is_admin() or public.has_permission('marketing.manage'))
  with check (public.is_admin() or public.has_permission('marketing.manage'));
drop policy if exists experiment_visits_read on public.experiment_visits;
create policy experiment_visits_read on public.experiment_visits for select to authenticated
  using (public.is_admin() or public.has_permission('marketing.manage'));

create or replace function public.active_experiment()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', id, 'label_fr', label_fr, 'label_ar', label_ar)
    from public.experiments where active limit 1
$$;
revoke all on function public.active_experiment() from public;
grant execute on function public.active_experiment() to anon, authenticated;

-- Counts a visitor once. A global ceiling bounds invented visitor ids.
create or replace function public.record_experiment_visit(_experiment_id uuid, _visitor uuid, _variant text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _variant not in ('a', 'b') or _visitor is null then return; end if;
  if not exists (select 1 from public.experiments where id = _experiment_id and active) then return; end if;
  if exists (select 1 from public.experiment_visits where experiment_id = _experiment_id and visitor = _visitor) then
    return;
  end if;
  if not public.rate_limit_hit('form:ab:all', 5000, 3600) then return; end if;
  insert into public.experiment_visits(experiment_id, visitor, variant)
  values (_experiment_id, _visitor, _variant)
  on conflict do nothing;
end;
$$;
revoke all on function public.record_experiment_visit(uuid, uuid, text) from public;
grant execute on function public.record_experiment_visit(uuid, uuid, text) to anon, authenticated;

create or replace function public.experiment_results(_experiment_id uuid)
returns table (variant text, visitors bigint, orders bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_admin() or public.has_permission('marketing.manage')) then raise exception 'forbidden'; end if;
  return query
  select v.variant, count(*),
         count(*) filter (where o.id is not null and o.status not in ('cancelled', 'refused', 'returned'))
    from public.experiment_visits v
    left join public.orders o on o.id = v.order_id
   where v.experiment_id = _experiment_id
   group by v.variant
   order by v.variant;
end;
$$;
revoke all on function public.experiment_results(uuid) from public, anon;
grant execute on function public.experiment_results(uuid) to authenticated;
