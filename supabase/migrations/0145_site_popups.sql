-- 0145: pop-ups and announcements for visitors (addendum §2). Admin manages them; visitors read only
-- active pop-ups inside their window. The link follows the same rule as navigation links.
create table if not exists public.site_popups (
  id uuid primary key default gen_random_uuid(),
  title_fr text not null check (length(btrim(title_fr)) between 1 and 120),
  title_ar text not null check (length(btrim(title_ar)) between 1 and 120),
  body_fr text not null default '' check (length(body_fr) <= 600),
  body_ar text not null default '' check (length(body_ar) <= 600),
  cta_label_fr text check (length(cta_label_fr) <= 40),
  cta_label_ar text check (length(cta_label_ar) <= 40),
  cta_href text check (cta_href is null or (length(cta_href) <= 300 and cta_href ~ '^(/($|[^/\])|https://)' and cta_href !~ '\s')),
  devices text[] not null default '{desktop,tablet,mobile}' check (devices <@ array['desktop','tablet','mobile']::text[] and cardinality(devices) >= 1),
  show_once boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
alter table public.site_popups enable row level security;
revoke all on public.site_popups from anon, authenticated;
grant select on public.site_popups to anon, authenticated;
grant insert, update, delete on public.site_popups to authenticated;
grant all on public.site_popups to service_role;
create policy "Live pop-ups are public" on public.site_popups for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy "Admins manage pop-ups" on public.site_popups for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
