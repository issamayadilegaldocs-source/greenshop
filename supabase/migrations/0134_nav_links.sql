-- 0134: owner-editable header and footer links (cahier des charges V2 §5.2). A link is a path of this
-- site or an https address, so no script or protocol-relative address can be stored.
create table if not exists public.nav_links (
  id uuid primary key default gen_random_uuid(),
  location text not null check (location in ('header', 'footer')),
  label_fr text not null check (length(btrim(label_fr)) between 1 and 60),
  label_ar text not null check (length(btrim(label_ar)) between 1 and 60),
  href text not null check (length(href) <= 300 and href ~ '^(/($|[^/\\])|https://)' and href !~ '\s'),
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.nav_links enable row level security;
revoke all on public.nav_links from anon, authenticated;
grant select on public.nav_links to anon, authenticated;
grant insert, update, delete on public.nav_links to authenticated;
grant all on public.nav_links to service_role;
create policy "Active links are public" on public.nav_links for select to anon, authenticated
  using (is_active);
create policy "Admins manage links" on public.nav_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
