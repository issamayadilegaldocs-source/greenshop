-- Full Admin CRUD support: CRM Contacts table, Admin customer profile edit RPC, and explicit CRUD grants.

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  customer_key text not null unique,
  full_name text not null,
  phone text,
  email text,
  city text,
  address text,
  notes text,
  is_archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_contacts_archived on public.crm_contacts(is_archived, created_at desc);

alter table public.crm_contacts enable row level security;
grant select, insert, update, delete on table public.crm_contacts to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'crm_contacts' and policyname = 'crm_contacts_staff_all'
  ) then
    create policy "crm_contacts_staff_all" on public.crm_contacts
      for all to authenticated
      using (public.is_staff())
      with check (public.is_staff());
  end if;
end $$;

-- Allow staff/admin to update registered customer profile metadata (name/phone) safely
create or replace function public.admin_update_customer_profile(
  _user_id uuid,
  _full_name text,
  _phone text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  update public.profiles
  set full_name = nullif(btrim(coalesce(_full_name, '')), ''),
      phone = nullif(btrim(coalesce(_phone, '')), ''),
      updated_at = now()
  where id = _user_id;
end;
$$;

revoke all on function public.admin_update_customer_profile(uuid, text, text) from public;
grant execute on function public.admin_update_customer_profile(uuid, text, text) to authenticated;

-- Ensure staff can delete newsletter subscribers as well
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'newsletter_subscribers' and policyname = 'newsletter_staff_delete'
  ) then
    create policy "newsletter_staff_delete" on public.newsletter_subscribers
      for delete to authenticated
      using (public.is_staff());
  end if;
end $$;
grant delete on table public.newsletter_subscribers to authenticated;
