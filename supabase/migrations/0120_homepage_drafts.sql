-- 0120: drafts of home page blocks (cahier des charges V2 §5.3). Kept apart from
-- homepage_sections, which anonymous shoppers can read.
create table if not exists public.homepage_drafts (
  section_id uuid primary key references public.homepage_sections(id) on delete cascade,
  patch jsonb not null check (jsonb_typeof(patch) = 'object'),
  updated_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.homepage_drafts enable row level security;
revoke all on public.homepage_drafts from anon, authenticated;
grant select, insert, update, delete on public.homepage_drafts to authenticated;
grant all on public.homepage_drafts to service_role;
drop policy if exists homepage_drafts_editors on public.homepage_drafts;
create policy homepage_drafts_editors on public.homepage_drafts for all to authenticated
  using (public.has_permission('settings.manage') or public.is_admin())
  with check (public.has_permission('settings.manage') or public.is_admin());
