-- 0144: Claude (Anthropic) key and text-provider choice, set from the admin AI settings screen.
-- The key is stored like the OpenAI key: admin-only table, read through security definer functions only.
alter table public.ai_provider_settings
  add column if not exists anthropic_api_key text,
  add column if not exists anthropic_model text not null default 'claude-haiku-5-5',
  add column if not exists text_provider text not null default 'openai'
    check (text_provider in ('openai', 'anthropic'));

create or replace function public.admin_get_anthropic_settings()
returns table (has_key boolean, key_hint text, model text, text_provider text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
  select nullif(btrim(coalesce(s.anthropic_api_key, '')), '') is not null,
         public.mask_secret_hint(s.anthropic_api_key),
         s.anthropic_model, s.text_provider
  from public.ai_provider_settings s where s.id = true;
end $$;
revoke all on function public.admin_get_anthropic_settings() from public, anon;
grant execute on function public.admin_get_anthropic_settings() to authenticated;

create or replace function public.admin_save_anthropic_settings(
  _api_key text default null,
  _clear_key boolean default false,
  _model text default null,
  _text_provider text default null
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _text_provider is not null and _text_provider not in ('openai', 'anthropic') then
    raise exception 'invalid_text_provider';
  end if;
  if _model is not null and length(btrim(_model)) not between 2 and 80 then
    raise exception 'invalid_model';
  end if;
  update public.ai_provider_settings set
    anthropic_api_key = case
      when _clear_key then null
      when nullif(btrim(coalesce(_api_key, '')), '') is not null then btrim(_api_key)
      else anthropic_api_key end,
    anthropic_model = coalesce(nullif(btrim(coalesce(_model, '')), ''), anthropic_model),
    text_provider = coalesce(_text_provider, text_provider),
    updated_at = now()
  where id = true;
  if not found then raise exception 'ai_settings_missing'; end if;
end $$;
revoke all on function public.admin_save_anthropic_settings(text, boolean, text, text) from public, anon;
grant execute on function public.admin_save_anthropic_settings(text, boolean, text, text) to authenticated;

-- Server-side runtime read for staff clients (no service role key): same rule as staff_get_ai_runtime_config_v2.
create or replace function public.staff_get_anthropic_runtime()
returns table (anthropic_api_key text, anthropic_model text, text_provider text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return query
  select s.anthropic_api_key, s.anthropic_model, s.text_provider
  from public.ai_provider_settings s where s.id = true;
end $$;
revoke all on function public.staff_get_anthropic_runtime() from public, anon;
grant execute on function public.staff_get_anthropic_runtime() to authenticated;
