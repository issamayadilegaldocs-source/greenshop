-- 0147: configurable storefront themes (cahier des charges V2 §5.6). One theme is active at a time.
-- The four presets are placeholders to be validated by the owner; the admin edits them without code.
create table if not exists public.site_themes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name_fr text not null check (length(btrim(name_fr)) between 1 and 60),
  name_ar text not null check (length(btrim(name_ar)) between 1 and 60),
  tokens jsonb not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists uq_site_themes_one_active on public.site_themes(is_active) where is_active;
alter table public.site_themes enable row level security;
revoke all on public.site_themes from anon, authenticated;
grant select on public.site_themes to anon, authenticated;
grant insert, update, delete on public.site_themes to authenticated;
grant all on public.site_themes to service_role;
create policy "Active theme is public" on public.site_themes for select to anon, authenticated using (is_active);
create policy "Admins manage themes" on public.site_themes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

insert into public.site_themes (slug, name_fr, name_ar, tokens, is_active) values
  ('classique', 'Classique noir et blanc', 'كلاسيكي أبيض وأسود',
   '{"primary":"#000000","primary_foreground":"#ffffff","background":"#ffffff","foreground":"#222222","highlight":"#c42020","highlight_foreground":"#ffffff","font":"montserrat"}', true),
  ('premium-minimal', 'Premium minimal (à valider)', 'مينيمال فاخر (للمراجعة)',
   '{"primary":"#1c1c1c","primary_foreground":"#ffffff","background":"#fbfaf7","foreground":"#1c1c1c","highlight":"#8a7452","highlight_foreground":"#ffffff","font":"georgia"}', false),
  ('saisonniere', 'Campagne saisonnière (à valider)', 'موسمي (للمراجعة)',
   '{"primary":"#1f4d3a","primary_foreground":"#ffffff","background":"#fffdf7","foreground":"#1f2a24","highlight":"#d08c2c","highlight_foreground":"#ffffff","font":"montserrat"}', false),
  ('promotion', 'Promotion (à valider)', 'ترويج (للمراجعة)',
   '{"primary":"#000000","primary_foreground":"#ffffff","background":"#ffffff","foreground":"#111111","highlight":"#e0301e","highlight_foreground":"#ffffff","font":"montserrat"}', false),
  ('editorial', 'Éditorial (à valider)', 'تحريري (للمراجعة)',
   '{"primary":"#2b2b2b","primary_foreground":"#ffffff","background":"#f7f3ee","foreground":"#222222","highlight":"#6b2d3c","highlight_foreground":"#ffffff","font":"georgia"}', false)
on conflict (slug) do nothing;

create or replace function public.admin_set_active_theme(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.site_themes where id = _id) then raise exception 'theme_not_found'; end if;
  update public.site_themes set is_active = false where is_active and id <> _id;
  update public.site_themes set is_active = true where id = _id;
end $$;
revoke all on function public.admin_set_active_theme(uuid) from public, anon;
grant execute on function public.admin_set_active_theme(uuid) to authenticated;
