-- =====================================================================
-- 0163: Lot 7 — F-14 (CMS shareable preview tokens), F-15 (Campaign
--       snapshot & auto-restore), F-16 (Media usage delete guard),
--       F-18 (7-day Trending products), F-19 (Recommendation revenue),
--       F-11 (Import batch rollback)
-- =====================================================================

-- 1) F-14: Shareable time-limited CMS draft preview tokens
create table if not exists public.cms_preview_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  target_path text not null default '/',
  draft_payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.cms_preview_tokens enable row level security;
revoke all on table public.cms_preview_tokens from anon, authenticated;
grant select, insert, delete on table public.cms_preview_tokens to authenticated;
grant all on table public.cms_preview_tokens to service_role;

drop policy if exists "Admin manage cms_preview_tokens" on public.cms_preview_tokens;
create policy "Admin manage cms_preview_tokens" on public.cms_preview_tokens
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('content.manage'))
  with check (public.is_admin() or public.has_staff_permission('content.manage'));

create or replace function public.validate_cms_preview_token(_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_row public.cms_preview_tokens%rowtype;
begin
  select * into v_row from public.cms_preview_tokens
   where token = _token and expires_at > now();
  if not found then return null; end if;
  return jsonb_build_object(
    'target_path', v_row.target_path,
    'draft_payload', v_row.draft_payload,
    'expires_at', v_row.expires_at
  );
end;
$$;
revoke all on function public.validate_cms_preview_token(text) from public;
grant execute on function public.validate_cms_preview_token(text) to anon, authenticated;

-- 2) F-15: Campaign theme/home snapshot & auto-restore on campaign end
create table if not exists public.campaign_theme_snapshots (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.marketing_campaigns(id) on delete cascade unique,
  previous_theme_id uuid,
  previous_home_snapshot jsonb not null default '{}'::jsonb,
  restored_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.campaign_theme_snapshots enable row level security;
revoke all on table public.campaign_theme_snapshots from anon, authenticated;
grant select, insert, update on table public.campaign_theme_snapshots to authenticated;
grant all on table public.campaign_theme_snapshots to service_role;

drop policy if exists "Admin manage campaign_theme_snapshots" on public.campaign_theme_snapshots;
create policy "Admin manage campaign_theme_snapshots" on public.campaign_theme_snapshots
  for all to authenticated
  using (public.is_admin() or public.has_staff_permission('content.manage'))
  with check (public.is_admin() or public.has_staff_permission('content.manage'));

create or replace function public.restore_ended_campaign_snapshots()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  r record;
begin
  for r in
    select s.id, s.previous_theme_id
      from public.campaign_theme_snapshots s
      join public.marketing_campaigns c on c.id = s.campaign_id
     where s.restored_at is null
       and (c.status = 'ended' or (c.ends_at is not null and c.ends_at < now()))
     for update skip locked
  loop
    if r.previous_theme_id is not null then
      update public.site_themes set is_active = (id = r.previous_theme_id);
    end if;
    update public.campaign_theme_snapshots set restored_at = now() where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.restore_ended_campaign_snapshots() from public;
grant execute on function public.restore_ended_campaign_snapshots() to authenticated;

-- 3) F-16: Media usage guard before delete
create or replace function public.check_media_usage_before_delete(_url text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_prod_imgs int := 0;
  v_campaigns int := 0;
begin
  if not (public.is_admin() or public.has_staff_permission('content.manage') or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;
  select count(*)::int into v_prod_imgs from public.product_images where url = _url;
  select count(*)::int into v_campaigns from public.categories where image_url = _url;
  return jsonb_build_object(
    'in_use', (v_prod_imgs + v_campaigns) > 0,
    'product_images', v_prod_imgs,
    'campaigns', v_campaigns
  );
end;
$$;
revoke all on function public.check_media_usage_before_delete(text) from public;
grant execute on function public.check_media_usage_before_delete(text) to authenticated;

-- 4) F-18: Public 7-day Trending products block
create or replace function public.get_trending_products(_days int default 7, _limit int default 8)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select
      p.id,
      p.slug,
      p.name_fr,
      p.name_ar,
      p.price,
      p.promo_price,
      coalesce(sum(oi.quantity), 0)::int as recent_units
    from public.products p
    left join public.order_items oi on oi.product_id = p.id
    left join public.orders o on o.id = oi.order_id
      and o.status <> 'cancelled'
      and o.created_at >= now() - make_interval(days => greatest(1, least(coalesce(_days, 7), 90)))
    where p.status = 'published'
    group by p.id
    order by recent_units desc, p.updated_at desc
    limit greatest(1, least(coalesce(_limit, 8), 24))
  )
  select coalesce(jsonb_agg(to_jsonb(ranked)), '[]'::jsonb) from ranked;
$$;
revoke all on function public.get_trending_products(int, int) from public;
grant execute on function public.get_trending_products(int, int) to anon, authenticated;

-- 5) F-19: Recommendation block revenue & engagement tracking (consented only)
create table if not exists public.recommendation_block_events (
  id uuid primary key default gen_random_uuid(),
  block_key text not null,
  event_type text not null check (event_type in ('impression', 'click', 'order')),
  product_id uuid references public.products(id) on delete set null,
  revenue_tnd numeric(12,3) not null default 0 check (revenue_tnd >= 0),
  created_at timestamptz not null default now()
);

alter table public.recommendation_block_events enable row level security;
revoke all on table public.recommendation_block_events from anon, authenticated;
grant select on table public.recommendation_block_events to authenticated;
grant all on table public.recommendation_block_events to service_role;

drop policy if exists "Staff read recommendation_block_events" on public.recommendation_block_events;
create policy "Staff read recommendation_block_events" on public.recommendation_block_events
  for select to authenticated
  using (public.is_staff());

create or replace function public.record_recommendation_event(
  _block_key text,
  _event_type text,
  _consented boolean,
  _product_id uuid default null,
  _revenue_tnd numeric default 0
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(_consented, false) then
    return false;
  end if;
  insert into public.recommendation_block_events(block_key, event_type, product_id, revenue_tnd)
  values (left(trim(_block_key), 60), _event_type, _product_id, greatest(0, coalesce(_revenue_tnd, 0)));
  return true;
end;
$$;
revoke all on function public.record_recommendation_event(text, text, boolean, uuid, numeric) from public;
grant execute on function public.record_recommendation_event(text, text, boolean, uuid, numeric) to anon, authenticated;

-- 6) F-11: Import batch tracking & rollback
alter table public.products
  add column if not exists import_batch_id uuid;

create index if not exists idx_products_import_batch on public.products(import_batch_id) where import_batch_id is not null;

create or replace function public.rollback_product_import_batch(_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int := 0;
  v_archived int := 0;
  r record;
begin
  if not (public.is_admin() or public.has_staff_permission('products.manage')) then
    raise exception 'forbidden';
  end if;

  for r in
    select p.id,
           exists (select 1 from public.order_items oi where oi.product_id = p.id) as has_orders
      from public.products p
     where p.import_batch_id = _batch_id
     for update
  loop
    if r.has_orders then
      update public.products set status = 'archived' where id = r.id;
      v_archived := v_archived + 1;
    else
      delete from public.products where id = r.id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;

  return jsonb_build_object('batch_id', _batch_id, 'deleted', v_deleted, 'archived', v_archived);
end;
$$;
revoke all on function public.rollback_product_import_batch(uuid) from public;
grant execute on function public.rollback_product_import_batch(uuid) to authenticated;
