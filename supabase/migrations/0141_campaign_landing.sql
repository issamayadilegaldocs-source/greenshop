-- 0141: campaign landing pages (cahier des charges V2 §5.4). A public page shows only the fields below,
-- never spend, budget or revenue: anonymous readers go through the function, not the table.
alter table public.marketing_campaigns
  add column if not exists landing_slug text
    check (landing_slug is null or landing_slug ~ '^[a-z0-9-]{3,60}$'),
  add column if not exists landing_title_fr text check (length(landing_title_fr) <= 120),
  add column if not exists landing_title_ar text check (length(landing_title_ar) <= 120),
  add column if not exists landing_text_fr text check (length(landing_text_fr) <= 1000),
  add column if not exists landing_text_ar text check (length(landing_text_ar) <= 1000),
  add column if not exists landing_product_ids uuid[] not null default '{}' check (cardinality(landing_product_ids) <= 60);
create unique index if not exists uq_marketing_campaigns_landing on public.marketing_campaigns(landing_slug)
  where landing_slug is not null;

create or replace function public.campaign_landing(_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'slug', landing_slug, 'title_fr', landing_title_fr, 'title_ar', landing_title_ar,
    'text_fr', landing_text_fr, 'text_ar', landing_text_ar, 'product_ids', landing_product_ids)
  from public.marketing_campaigns
  where landing_slug = _slug and status = 'active'
    and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
  limit 1;
$$;
revoke all on function public.campaign_landing(text) from public;
grant execute on function public.campaign_landing(text) to anon, authenticated;
