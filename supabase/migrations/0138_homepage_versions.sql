-- 0138: previous versions of the home page blocks, so a publication can be rolled back
-- (cahier des charges V2 §5.3). The last 20 states of each block are kept.
create table if not exists public.homepage_section_versions (
  id bigint generated always as identity primary key,
  section_id uuid not null references public.homepage_sections(id) on delete cascade,
  snapshot jsonb not null,
  saved_by uuid references auth.users(id) on delete set null,
  saved_at timestamptz not null default now()
);
create index if not exists idx_homepage_versions on public.homepage_section_versions(section_id, id desc);
alter table public.homepage_section_versions enable row level security;
revoke all on public.homepage_section_versions from anon, authenticated;
grant select on public.homepage_section_versions to authenticated;
grant all on public.homepage_section_versions to service_role;
create policy "Admins read home page versions" on public.homepage_section_versions
  for select to authenticated using (public.is_admin());

create or replace function public.trg_homepage_version()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then return new; end if;
  insert into public.homepage_section_versions(section_id, snapshot, saved_by)
  values (old.id, to_jsonb(old), auth.uid());
  delete from public.homepage_section_versions v
   where v.section_id = old.id and v.id <= (
     select x.id from public.homepage_section_versions x
      where x.section_id = old.id order by x.id desc offset 20 limit 1);
  return new;
end $$;
revoke all on function public.trg_homepage_version() from public, anon, authenticated;
drop trigger if exists trg_homepage_version on public.homepage_sections;
create trigger trg_homepage_version before update on public.homepage_sections
  for each row execute function public.trg_homepage_version();
