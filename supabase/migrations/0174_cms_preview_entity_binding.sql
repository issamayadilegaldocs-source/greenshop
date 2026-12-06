-- =====================================================================
-- 0174: Point 5 — Entity-bound CMS preview tokens & server-side resolver
--   Supports page ($slug), blog ($slug), campaign ($slug), and home.
--   - A token only unlocks the exact entity it was created for.
--   - Expired / invalid / wrong-entity tokens return null (fallback to
--     published version or 404).
-- =====================================================================

alter table public.cms_preview_tokens
  add column if not exists entity_type text,
  add column if not exists entity_id text;

drop function if exists public.create_cms_preview_token(text, jsonb);

create or replace function public.create_cms_preview_token(
  _target_path text,
  _draft_payload jsonb default '{}'::jsonb,
  _entity_type text default null,
  _entity_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ttl_hours int := 24;
  v_val jsonb;
  v_row public.cms_preview_tokens%rowtype;
begin
  if not (public.is_admin() or public.has_staff_permission('content.manage')) then
    raise exception 'forbidden';
  end if;
  select value into v_val from public.app_settings where key = 'cms.preview_ttl_hours';
  if v_val is not null then
    v_ttl_hours := greatest(1, least(168, (v_val #>> '{}')::int));
  end if;

  insert into public.cms_preview_tokens(
    target_path, draft_payload, entity_type, entity_id, expires_at, created_by
  )
  values (
    coalesce(nullif(btrim(_target_path), ''), '/'),
    coalesce(_draft_payload, '{}'::jsonb),
    nullif(btrim(coalesce(_entity_type, '')), ''),
    nullif(btrim(coalesce(_entity_id, '')), ''),
    now() + make_interval(hours => v_ttl_hours),
    auth.uid()
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'token', v_row.token,
    'target_path', v_row.target_path,
    'entity_type', v_row.entity_type,
    'entity_id', v_row.entity_id,
    'expires_at', v_row.expires_at
  );
end;
$$;
revoke all on function public.create_cms_preview_token(text, jsonb, text, text) from public;
grant execute on function public.create_cms_preview_token(text, jsonb, text, text) to authenticated;

-- Server-side preview resolver strictly scoped to (_entity_type, _slug)
create or replace function public.resolve_cms_preview_entity(
  _token text,
  _entity_type text,
  _slug text
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tok public.cms_preview_tokens%rowtype;
  v_page public.cms_pages%rowtype;
  v_post public.blog_posts%rowtype;
  v_camp public.marketing_campaigns%rowtype;
  v_payload jsonb;
begin
  if nullif(btrim(coalesce(_token, '')), '') is null then
    return null;
  end if;

  select * into v_tok
    from public.cms_preview_tokens
   where token = btrim(_token)
     and expires_at > now()
   limit 1;

  if not found then
    return null;
  end if;

  -- Strictly verify entity_type binding
  if v_tok.entity_type is not null and v_tok.entity_type <> _entity_type then
    return null;
  end if;

  v_payload := coalesce(v_tok.draft_payload, '{}'::jsonb);

  if _entity_type = 'page' then
    select * into v_page from public.cms_pages where slug = _slug limit 1;
    if not found then
      return null;
    end if;
    -- Token must match this exact page (by entity_id = id/slug or exact target_path)
    if not (
      (v_tok.entity_id is not null and (v_tok.entity_id = v_page.id::text or v_tok.entity_id = v_page.slug))
      or (v_tok.entity_id is null and v_tok.target_path = '/page/' || v_page.slug)
    ) then
      return null;
    end if;
    return to_jsonb(v_page) || v_payload;

  elsif _entity_type = 'blog' then
    select * into v_post from public.blog_posts where slug = _slug limit 1;
    if not found then
      return null;
    end if;
    if not (
      (v_tok.entity_id is not null and (v_tok.entity_id = v_post.id::text or v_tok.entity_id = v_post.slug))
      or (v_tok.entity_id is null and v_tok.target_path = '/blog/' || v_post.slug)
    ) then
      return null;
    end if;
    return to_jsonb(v_post) || v_payload;

  elsif _entity_type = 'campaign' then
    select * into v_camp from public.marketing_campaigns where landing_slug = _slug limit 1;
    if not found then
      return null;
    end if;
    if not (
      (v_tok.entity_id is not null and (v_tok.entity_id = v_camp.id::text or v_tok.entity_id = v_camp.landing_slug))
      or (v_tok.entity_id is null and v_tok.target_path = '/campagne/' || v_camp.landing_slug)
    ) then
      return null;
    end if;
    return jsonb_build_object(
      'slug', v_camp.landing_slug,
      'title_fr', coalesce(v_payload->>'title_fr', v_camp.landing_title_fr, v_camp.name),
      'title_ar', coalesce(v_payload->>'title_ar', v_camp.landing_title_ar, v_camp.landing_title_fr, v_camp.name),
      'text_fr', coalesce(v_payload->>'text_fr', v_camp.landing_text_fr),
      'text_ar', coalesce(v_payload->>'text_ar', v_camp.landing_text_ar, v_camp.landing_text_fr),
      'product_ids', coalesce(v_camp.landing_product_ids, '{}'::uuid[]),
      'image_url', coalesce(v_payload->>'image_url', v_camp.landing_image_url),
      'accent', coalesce(v_payload->>'accent', v_camp.accent_color)
    );
  end if;

  return null;
end;
$$;
revoke all on function public.resolve_cms_preview_entity(text, text, text) from public;
grant execute on function public.resolve_cms_preview_entity(text, text, text) to anon, authenticated, service_role;
