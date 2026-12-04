-- 0116: after N years without an order a customer is proposed for anonymisation (cahier des charges
-- §16). Nothing happens on its own: an administrator confirms each one. Orders, invoices and finance
-- entries are kept unchanged for legal retention, as in 0081.
alter table public.store_settings
  add column if not exists customer_retention_years integer not null default 3
    check (customer_retention_years between 1 and 20);

create table if not exists public.customer_anonymisations (
  customer_key text primary key,
  anonymised_at timestamptz not null default now(),
  anonymised_by uuid references auth.users(id) on delete set null
);
alter table public.customer_anonymisations enable row level security;
revoke all on public.customer_anonymisations from anon, authenticated;
grant select on public.customer_anonymisations to authenticated;
grant all on public.customer_anonymisations to service_role;
drop policy if exists customer_anonymisations_read on public.customer_anonymisations;
create policy customer_anonymisations_read on public.customer_anonymisations for select to authenticated
  using (public.is_admin());

-- Every customer key with the record it was merged into.
create or replace function public._customer_keys()
returns table (member_key text, root_key text, last_seen timestamptz, full_name text)
language sql stable security definer set search_path = public as $$
  with recursive seen as (
    select coalesce(o.user_id::text, 'phone:' || regexp_replace(o.phone, '\D', '', 'g')) as k,
           max(o.created_at) as at, max(o.customer_name) as name
    from public.orders o group by 1
    union all
    select p.id::text, p.created_at, p.full_name from public.profiles p
    where not exists (select 1 from public.orders o where o.user_id = p.id)
  ), chain as (
    select s.k as member, s.k as current, 0 as depth from seen s
    union all
    select c.member, m.target_key, c.depth + 1 from chain c
    join public.customer_merges m on m.source_key = c.current and m.undone_at is null
    where c.depth < 20
  ), root as (
    select distinct on (member) member, current from chain order by member, depth desc
  )
  select s.k, r.current, s.at, s.name from seen s join root r on r.member = s.k
$$;
revoke all on function public._customer_keys() from public, anon, authenticated;

create or replace function public.retention_candidates()
returns table (customer_key text, full_name text, last_activity timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
    select k.root_key,
           coalesce(max(k.full_name) filter (where k.member_key = k.root_key), max(k.full_name)),
           max(k.last_seen)
    from public._customer_keys() k
    where not exists (select 1 from public.customer_anonymisations a where a.customer_key = k.root_key)
      and not exists (select 1 from public.user_roles u where u.user_id::text = k.root_key and u.role::text in ('admin', 'staff'))
      and not exists (select 1 from public.user_rbac_roles u where u.user_id::text = k.root_key)
    group by k.root_key
    having max(k.last_seen) < now() - make_interval(years =>
      coalesce((select s.customer_retention_years from public.store_settings s limit 1), 3))
    order by 3
    limit 500;
end $$;

create or replace function public.anonymise_inactive_customer(_key text)
returns void language plpgsql security definer set search_path = public as $$
declare v_member text; v_request uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.retention_candidates() c where c.customer_key = _key) then
    raise exception 'not_inactive';
  end if;
  for v_member in select k.member_key from public._customer_keys() k where k.root_key = _key loop
    delete from public.crm_contacts where customer_key = v_member;
    delete from public.customer_notes where customer_key = v_member;
    update public.customer_consents set email_opt_in = false, sms_opt_in = false, whatsapp_opt_in = false, updated_at = now()
    where customer_key = v_member;
    if v_member like 'phone:%' then
      delete from public.abandoned_carts
      where 'phone:' || regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g') = v_member;
    elsif exists (select 1 from public.profiles where id::text = v_member) then
      -- Accounts follow the same path as a deletion request, with its checks.
      insert into public.data_requests (user_id, kind, note)
      values (v_member::uuid, 'deletion', 'Conservation dépassée')
      on conflict (user_id) where kind = 'deletion' and status = 'pending' do nothing;
      select id into v_request from public.data_requests
      where user_id = v_member::uuid and kind = 'deletion' and status = 'pending';
      perform public.process_deletion_request(v_request, true);
    end if;
    insert into public.customer_anonymisations (customer_key, anonymised_by)
    values (v_member, auth.uid()) on conflict (customer_key) do nothing;
  end loop;
  perform public.log_audit_event('privacy', 'retention.anonymised', 'Client inactif anonymisé', 'customer', null);
end $$;
revoke all on function public.retention_candidates(), public.anonymise_inactive_customer(text) from public, anon;
grant execute on function public.retention_candidates(), public.anonymise_inactive_customer(text) to authenticated;
