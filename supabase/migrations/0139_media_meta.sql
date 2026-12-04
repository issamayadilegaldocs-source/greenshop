-- 0139: alt text FR/AR, tags and usage rights per catalogue file (cahier des charges V2 §5.5).
-- Keyed by storage path; admins write, staff read.
create table if not exists public.media_meta (
  path text primary key check (length(path) <= 300),
  alt_fr text check (length(alt_fr) <= 200),
  alt_ar text check (length(alt_ar) <= 200),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  rights text check (length(rights) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.media_meta enable row level security;
revoke all on public.media_meta from anon, authenticated;
grant select, insert, update, delete on public.media_meta to authenticated;
grant all on public.media_meta to service_role;
create policy "Staff read media meta" on public.media_meta for select to authenticated using (public.is_staff());
create policy "Admins write media meta" on public.media_meta for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
