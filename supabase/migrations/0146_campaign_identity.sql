-- 0146: visual identity of a campaign landing page (addendum §3): hero image and accent colour.
alter table public.marketing_campaigns
  add column if not exists landing_image_url text
    check (landing_image_url is null or (length(landing_image_url) <= 300 and (landing_image_url ~ '^https://' or landing_image_url ~ '^/[^/\]'))),
  add column if not exists landing_accent text
    check (landing_accent is null or landing_accent ~ '^#[0-9a-fA-F]{6}$');

create or replace function public.campaign_landing(_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'slug', landing_slug, 'title_fr', landing_title_fr, 'title_ar', landing_title_ar,
    'text_fr', landing_text_fr, 'text_ar', landing_text_ar, 'product_ids', landing_product_ids,
    'image_url', landing_image_url, 'accent', landing_accent)
  from public.marketing_campaigns
  where landing_slug = _slug and status = 'active'
    and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
  limit 1;
$$;
