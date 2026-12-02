-- 0064: AI Fabric Foundation (Wave 1)
-- - Granular AI feature flags, Derja tone preference & budget/enablement RPC exposure
-- - Exact AI usage metering columns (input/output tokens, latency_ms, cache_hit, outcome, surface)
-- - Proactive reactive insights table (ai_insights) & feedback loop (ai_feedback)
-- - Hybrid search & embeddings index table (product_search_index, PGlite + Supabase compatible)
-- - Atomic SECURITY DEFINER execution for all 5 ai_approvals action types

-- =====================================================================
-- 1. AI Provider Settings: feature flags, Derja tone & complete RPCs
-- =====================================================================
alter table public.ai_provider_settings
  add column if not exists ai_enabled boolean not null default true,
  add column if not exists monthly_budget_usd numeric(10,2),
  add column if not exists feature_flags jsonb not null default '{
    "assistant": true,
    "search_semantic": true,
    "reactive_storefront": true,
    "ops_copilot": true,
    "creative_studio": true
  }'::jsonb,
  add column if not exists derja_tone text not null default 'match_user';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_provider_settings_derja_tone_check'
      and conrelid = 'public.ai_provider_settings'::regclass
  ) then
    alter table public.ai_provider_settings
      add constraint ai_provider_settings_derja_tone_check
      check (derja_tone in ('match_user', 'standard_ar', 'french'));
  end if;
end $$;

create or replace function public.admin_get_ai_settings_status_v2()
returns table (
  has_openai_key boolean,
  openai_key_hint text,
  ai_model text,
  image_model text,
  has_fal_key boolean,
  fal_key_hint text,
  has_replicate_token boolean,
  replicate_token_hint text,
  assistant_enabled boolean,
  ai_enabled boolean,
  monthly_budget_usd numeric(10,2),
  feature_flags jsonb,
  derja_tone text,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return query
  select
    nullif(btrim(coalesce(s.openai_api_key, '')), '') is not null,
    public.mask_secret_hint(s.openai_api_key),
    s.ai_model,
    s.image_model,
    nullif(btrim(coalesce(s.fal_api_key, '')), '') is not null,
    public.mask_secret_hint(s.fal_api_key),
    nullif(btrim(coalesce(s.replicate_api_token, '')), '') is not null,
    public.mask_secret_hint(s.replicate_api_token),
    s.assistant_enabled,
    s.ai_enabled,
    s.monthly_budget_usd,
    s.feature_flags,
    s.derja_tone,
    s.updated_at
  from public.ai_provider_settings s
  where s.id = true;
end;
$$;

revoke all on function public.admin_get_ai_settings_status_v2() from public;
grant execute on function public.admin_get_ai_settings_status_v2() to authenticated;

create or replace function public.admin_save_ai_settings_v2(
  _openai_api_key text default null,
  _clear_openai_key boolean default false,
  _ai_model text default null,
  _image_model text default null,
  _fal_api_key text default null,
  _clear_fal_key boolean default false,
  _replicate_api_token text default null,
  _clear_replicate_token boolean default false,
  _assistant_enabled boolean default null,
  _ai_enabled boolean default null,
  _monthly_budget_usd numeric default null,
  _clear_monthly_budget boolean default false,
  _feature_flags jsonb default null,
  _derja_tone text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if _derja_tone is not null and _derja_tone not in ('match_user', 'standard_ar', 'french') then
    raise exception 'invalid_derja_tone';
  end if;

  if _monthly_budget_usd is not null and _monthly_budget_usd < 0 then
    raise exception 'invalid_monthly_budget';
  end if;

  insert into public.ai_provider_settings (id)
  values (true)
  on conflict (id) do nothing;

  update public.ai_provider_settings
  set
    openai_api_key = case
      when coalesce(_clear_openai_key, false) then null
      when nullif(btrim(coalesce(_openai_api_key, '')), '') is not null then btrim(_openai_api_key)
      else openai_api_key
    end,
    ai_model = coalesce(nullif(btrim(coalesce(_ai_model, '')), ''), ai_model),
    image_model = coalesce(nullif(btrim(coalesce(_image_model, '')), ''), image_model),
    fal_api_key = case
      when coalesce(_clear_fal_key, false) then null
      when nullif(btrim(coalesce(_fal_api_key, '')), '') is not null then btrim(_fal_api_key)
      else fal_api_key
    end,
    replicate_api_token = case
      when coalesce(_clear_replicate_token, false) then null
      when nullif(btrim(coalesce(_replicate_api_token, '')), '') is not null then btrim(_replicate_api_token)
      else replicate_api_token
    end,
    assistant_enabled = coalesce(_assistant_enabled, assistant_enabled),
    ai_enabled = coalesce(_ai_enabled, ai_enabled),
    monthly_budget_usd = case
      when coalesce(_clear_monthly_budget, false) then null
      when _monthly_budget_usd is not null then round(_monthly_budget_usd, 2)
      else monthly_budget_usd
    end,
    feature_flags = case
      when _feature_flags is not null and jsonb_typeof(_feature_flags) = 'object'
        then feature_flags || _feature_flags
      else feature_flags
    end,
    derja_tone = coalesce(_derja_tone, derja_tone),
    updated_at = now(),
    updated_by = auth.uid()
  where id = true;
end;
$$;

revoke all on function public.admin_save_ai_settings_v2(text, boolean, text, text, text, boolean, text, boolean, boolean, boolean, numeric, boolean, jsonb, text) from public;
grant execute on function public.admin_save_ai_settings_v2(text, boolean, text, text, text, boolean, text, boolean, boolean, boolean, numeric, boolean, jsonb, text) to authenticated;

create or replace function public.staff_get_ai_runtime_config_v2()
returns table (
  openai_api_key text,
  ai_model text,
  image_model text,
  fal_api_key text,
  replicate_api_token text,
  assistant_enabled boolean,
  ai_enabled boolean,
  monthly_budget_usd numeric(10,2),
  feature_flags jsonb,
  derja_tone text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  return query
  select
    s.openai_api_key,
    s.ai_model,
    s.image_model,
    s.fal_api_key,
    s.replicate_api_token,
    s.assistant_enabled,
    s.ai_enabled,
    s.monthly_budget_usd,
    s.feature_flags,
    s.derja_tone
  from public.ai_provider_settings s
  where s.id = true;
end;
$$;

revoke all on function public.staff_get_ai_runtime_config_v2() from public;
grant execute on function public.staff_get_ai_runtime_config_v2() to authenticated;

create or replace function public.get_assistant_public_status()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (
      select s.ai_enabled
        and s.assistant_enabled
        and coalesce((s.feature_flags->>'assistant')::boolean, true)
      from public.ai_provider_settings s
      where s.id = true
    ),
    true
  );
$$;

revoke all on function public.get_assistant_public_status() from public;
grant execute on function public.get_assistant_public_status() to anon, authenticated;

create or replace function public.get_ai_public_flags()
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'ai_enabled', s.ai_enabled,
        'assistant', s.ai_enabled and s.assistant_enabled and coalesce((s.feature_flags->>'assistant')::boolean, true),
        'search_semantic', s.ai_enabled and coalesce((s.feature_flags->>'search_semantic')::boolean, true),
        'reactive_storefront', s.ai_enabled and coalesce((s.feature_flags->>'reactive_storefront')::boolean, true)
      )
      from public.ai_provider_settings s
      where s.id = true
    ),
    '{"ai_enabled":true,"assistant":true,"search_semantic":true,"reactive_storefront":true}'::jsonb
  );
$$;

revoke all on function public.get_ai_public_flags() from public;
grant execute on function public.get_ai_public_flags() to anon, authenticated;

-- =====================================================================
-- 2. Exact AI Usage Metering & Monthly Spend Helper
-- =====================================================================
alter table public.ai_usage_logs
  add column if not exists input_tokens integer not null default 0,
  add column if not exists output_tokens integer not null default 0,
  add column if not exists latency_ms integer not null default 0,
  add column if not exists cache_hit boolean not null default false,
  add column if not exists outcome text not null default 'success',
  add column if not exists surface text not null default 'admin';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_usage_logs_outcome_check'
      and conrelid = 'public.ai_usage_logs'::regclass
  ) then
    alter table public.ai_usage_logs
      add constraint ai_usage_logs_outcome_check
      check (outcome in ('success', 'fallback', 'blocked', 'error'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_usage_logs_surface_check'
      and conrelid = 'public.ai_usage_logs'::regclass
  ) then
    alter table public.ai_usage_logs
      add constraint ai_usage_logs_surface_check
      check (surface in ('storefront', 'admin', 'cron'));
  end if;
end $$;

create index if not exists idx_ai_usage_feature_created
  on public.ai_usage_logs(feature, created_at desc);

create or replace function public.get_ai_monthly_spend_usd()
returns numeric(10,4)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_spend numeric(10,4);
begin
  if auth.uid() is not null and not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(sum(estimated_cost_usd), 0)::numeric(10,4)
  into v_spend
  from public.ai_usage_logs
  where created_at >= date_trunc('month', now());

  return coalesce(v_spend, 0);
end;
$$;

revoke all on function public.get_ai_monthly_spend_usd() from public;
grant execute on function public.get_ai_monthly_spend_usd() to authenticated, service_role;

create or replace function public.log_ai_usage(
  _feature text,
  _provider text default 'local_engine',
  _model text default null,
  _prompt_summary text default null,
  _input_tokens integer default 0,
  _output_tokens integer default 0,
  _estimated_cost_usd numeric default 0,
  _latency_ms integer default 0,
  _cache_hit boolean default false,
  _outcome text default 'success',
  _surface text default 'admin'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_in integer := greatest(0, coalesce(_input_tokens, 0));
  v_out integer := greatest(0, coalesce(_output_tokens, 0));
  v_outcome text := case when _outcome in ('success', 'fallback', 'blocked', 'error') then _outcome else 'success' end;
  v_surface text := case when _surface in ('storefront', 'admin', 'cron') then _surface else 'admin' end;
begin
  if auth.uid() is not null and v_surface = 'admin' and not public.is_staff() then
    raise exception 'forbidden';
  end if;

  insert into public.ai_usage_logs (
    feature,
    provider,
    model,
    prompt_summary,
    input_tokens,
    output_tokens,
    tokens_used,
    estimated_cost_usd,
    latency_ms,
    cache_hit,
    outcome,
    surface,
    created_by
  ) values (
    left(coalesce(nullif(btrim(_feature), ''), 'unknown'), 80),
    left(coalesce(nullif(btrim(_provider), ''), 'local_engine'), 60),
    nullif(left(btrim(coalesce(_model, '')), 80), ''),
    nullif(left(btrim(coalesce(_prompt_summary, '')), 180), ''),
    v_in,
    v_out,
    v_in + v_out,
    greatest(0, round(coalesce(_estimated_cost_usd, 0), 4)),
    greatest(0, coalesce(_latency_ms, 0)),
    coalesce(_cache_hit, false),
    v_outcome,
    v_surface,
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.log_ai_usage(text, text, text, text, integer, integer, numeric, integer, boolean, text, text) from public;
grant execute on function public.log_ai_usage(text, text, text, text, integer, integer, numeric, integer, boolean, text, text) to authenticated, service_role;

-- =====================================================================
-- 3. Reactive Proactive Insights (ai_insights)
-- =====================================================================
create table if not exists public.ai_insights (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text unique,
  domain text not null check (
    domain in ('orders', 'inventory', 'imports', 'pricing', 'delivery', 'returns', 'marketing', 'finance', 'catalog', 'crm')
  ),
  severity text not null default 'info' check (severity in ('critical', 'warning', 'opportunity', 'info')),
  target_permission text not null default 'dashboard.view',
  title_fr text not null,
  title_ar text not null,
  summary_fr text not null,
  summary_ar text not null,
  entity_type text,
  entity_id text,
  impact_tnd numeric(12,3),
  suggested_action jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'snoozed', 'dismissed', 'acted')),
  snoozed_until timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_insights_status_sev
  on public.ai_insights(status, severity, created_at desc);
create index if not exists idx_ai_insights_domain_status
  on public.ai_insights(domain, status);

alter table public.ai_insights enable row level security;
grant select, insert, update, delete on table public.ai_insights to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ai_insights' and policyname = 'ai_insights_staff_all'
  ) then
    create policy "ai_insights_staff_all" on public.ai_insights
      for all to authenticated
      using ((select public.is_staff()))
      with check ((select public.is_staff()));
  end if;
end $$;

-- =====================================================================
-- 4. AI Feedback Loop (ai_feedback) — Storefront & Admin 👍/👎
-- =====================================================================
create table if not exists public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  feature text not null,
  surface text not null default 'admin' check (surface in ('storefront', 'admin')),
  reference_id text,
  rating text not null check (rating in ('up', 'down')),
  edited_before_apply boolean not null default false,
  reason text check (reason is null or length(reason) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_feedback_feature_created
  on public.ai_feedback(feature, created_at desc);

alter table public.ai_feedback enable row level security;
grant select on table public.ai_feedback to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ai_feedback' and policyname = 'ai_feedback_staff_select'
  ) then
    create policy "ai_feedback_staff_select" on public.ai_feedback
      for select to authenticated
      using ((select public.is_staff()));
  end if;
end $$;

create or replace function public.record_ai_feedback(
  _feature text,
  _surface text,
  _rating text,
  _reference_id text default null,
  _edited_before_apply boolean default false,
  _reason text default null,
  _metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if _rating not in ('up', 'down') then
    raise exception 'invalid_rating';
  end if;
  if _surface not in ('storefront', 'admin') then
    raise exception 'invalid_surface';
  end if;
  if _surface = 'admin' and not public.is_staff() then
    raise exception 'forbidden';
  end if;

  insert into public.ai_feedback (
    feature,
    surface,
    reference_id,
    rating,
    edited_before_apply,
    reason,
    metadata,
    user_id
  ) values (
    left(coalesce(nullif(btrim(_feature), ''), 'unknown'), 80),
    _surface,
    nullif(left(btrim(coalesce(_reference_id, '')), 120), ''),
    _rating,
    coalesce(_edited_before_apply, false),
    nullif(left(btrim(coalesce(_reason, '')), 500), ''),
    case when jsonb_typeof(coalesce(_metadata, '{}'::jsonb)) = 'object' then coalesce(_metadata, '{}'::jsonb) else '{}'::jsonb end,
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.record_ai_feedback(text, text, text, text, boolean, text, jsonb) from public;
grant execute on function public.record_ai_feedback(text, text, text, text, boolean, text, jsonb) to anon, authenticated;

-- =====================================================================
-- 5. Hybrid Product Search Index (Derja/FR/AR synonyms + optional vector)
-- =====================================================================
create table if not exists public.product_search_index (
  product_id uuid primary key references public.products(id) on delete cascade,
  search_text text not null default '',
  synonyms text[] not null default array[]::text[],
  embedding double precision[],
  model text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_search_synonyms
  on public.product_search_index using gin (synonyms);

create index if not exists idx_product_search_fts
  on public.product_search_index using gin (to_tsvector('simple', search_text));

alter table public.product_search_index enable row level security;
grant select on table public.product_search_index to anon, authenticated;
grant insert, update, delete on table public.product_search_index to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_search_index' and policyname = 'product_search_index_public_read'
  ) then
    create policy "product_search_index_public_read" on public.product_search_index
      for select to anon, authenticated
      using (
        exists (
          select 1 from public.products p
          where p.id = product_search_index.product_id
            and p.status = 'published'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_search_index' and policyname = 'product_search_index_staff_write'
  ) then
    create policy "product_search_index_staff_write" on public.product_search_index
      for all to authenticated
      using ((select public.is_staff()))
      with check ((select public.is_staff()));
  end if;
end $$;

-- =====================================================================
-- 6. Complete Atomic Execution for All 5 ai_approvals Action Types
-- =====================================================================
create or replace function public.resolve_ai_approval(
  _approval_id uuid,
  _decision text,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.ai_approvals%rowtype;
  v_prod_id uuid;
  v_variant_id uuid;
  v_new_price numeric(12,3);
  v_supplier_id uuid;
  v_currency text;
  v_rate numeric(14,4);
  v_po_id uuid;
  v_po_number text;
  v_po_sub numeric(14,4) := 0;
  v_line jsonb;
  v_line_qty integer;
  v_line_cost numeric(14,4);
  v_line_prod uuid;
  v_line_var uuid;
  v_line_sku text;
  v_line_name text;
  v_stock_action text;
  v_stock_qty integer;
  v_stock_reason text;
  v_camp_id uuid;
  v_camp_budget numeric(12,3);
  v_return_id uuid;
  v_ret_status public.return_status;
  v_result_meta jsonb := '{}'::jsonb;
  v_final_status text;
begin
  if not (public.has_permission('ai.approve') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  if _decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide (approved ou rejected).';
  end if;

  select * into v_row from public.ai_approvals where id = _approval_id for update;
  if not found then
    raise exception 'Demande d''approbation introuvable.';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'Cette proposition a déjà été traitée (%).', v_row.status;
  end if;

  v_final_status := _decision;

  if _decision = 'approved' then
    case v_row.action_type
      when 'price_update' then
        v_prod_id := (v_row.payload->>'product_id')::uuid;
        v_variant_id := nullif(v_row.payload->>'variant_id', '')::uuid;
        v_new_price := greatest(0.100, round((v_row.payload->>'suggested_price_tnd')::numeric, 3));

        if v_variant_id is not null then
          update public.product_variants
          set price = v_new_price, updated_at = now()
          where id = v_variant_id;
          if v_prod_id is not null then
            update public.products
            set price = (select min(pv.price) from public.product_variants pv where pv.product_id = v_prod_id and pv.is_active),
                updated_at = now()
            where id = v_prod_id;
          end if;
        else
          update public.products
          set price = v_new_price, updated_at = now()
          where id = v_prod_id;
          update public.product_variants
          set price = v_new_price, updated_at = now()
          where product_id = v_prod_id;
        end if;
        v_result_meta := jsonb_build_object('product_id', v_prod_id, 'variant_id', v_variant_id, 'applied_price_tnd', v_new_price);
        v_final_status := 'executed';

      when 'po_draft' then
        v_supplier_id := nullif(v_row.payload->>'supplier_id', '')::uuid;
        if v_supplier_id is null then
          select id into v_supplier_id from public.suppliers order by created_at asc limit 1;
        end if;
        if v_supplier_id is null then
          raise exception 'supplier_required_for_po_draft';
        end if;
        v_currency := coalesce(nullif(v_row.payload->>'currency', ''), 'TND');
        if v_currency not in ('TND', 'CNY', 'USD', 'EUR') then
          v_currency := 'TND';
        end if;
        v_rate := coalesce(nullif((v_row.payload->>'exchange_rate')::numeric, 0), 1.0000);
        v_po_number := 'PO-AI-' || to_char(now(), 'YYYYMMDD') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 5));

        insert into public.purchase_orders (
          po_number, supplier_id, status, currency, exchange_rate, notes, created_by
        ) values (
          v_po_number,
          v_supplier_id,
          'DRAFT',
          v_currency,
          v_rate,
          coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Généré via approbation IA : ' || v_row.title),
          auth.uid()
        )
        returning id into v_po_id;

        if jsonb_typeof(v_row.payload->'lines') = 'array' then
          for v_line in select * from jsonb_array_elements(v_row.payload->'lines')
          loop
            v_line_var := nullif(v_line->>'variant_id', '')::uuid;
            v_line_qty := greatest(1, coalesce((v_line->>'quantity')::integer, 1));
            v_line_cost := greatest(0, coalesce((v_line->>'unit_cost_foreign')::numeric, 0));

            if v_line_var is not null then
              select pv.product_id, pv.sku, coalesce(p.name_fr, pv.sku)
              into v_line_prod, v_line_sku, v_line_name
              from public.product_variants pv
              join public.products p on p.id = pv.product_id
              where pv.id = v_line_var;

              if v_line_prod is not null then
                insert into public.purchase_order_items (
                  purchase_order_id, product_id, variant_id, sku, product_name,
                  quantity_ordered, unit_cost_foreign
                ) values (
                  v_po_id, v_line_prod, v_line_var, v_line_sku, v_line_name,
                  v_line_qty, v_line_cost
                );
                v_po_sub := v_po_sub + (v_line_qty * v_line_cost);
              end if;
            end if;
          end loop;
        end if;

        update public.purchase_orders
        set subtotal_foreign = v_po_sub,
            total_foreign = v_po_sub,
            total_tnd = round(v_po_sub * v_rate, 3),
            updated_at = now()
        where id = v_po_id;

        v_result_meta := jsonb_build_object('purchase_order_id', v_po_id, 'po_number', v_po_number, 'total_tnd', round(v_po_sub * v_rate, 3));
        v_final_status := 'executed';

      when 'stock_adjustment' then
        v_variant_id := (v_row.payload->>'variant_id')::uuid;
        v_stock_action := coalesce(nullif(v_row.payload->>'action', ''), 'restock');
        v_stock_qty := coalesce((v_row.payload->>'quantity')::integer, 0);
        v_stock_reason := coalesce(nullif(btrim(coalesce(v_row.payload->>'reason', '')), ''), 'Approbation IA : ' || v_row.title);

        if v_variant_id is null or v_stock_qty <= 0 then
          raise exception 'invalid_stock_adjustment_payload';
        end if;
        perform public.adjust_inventory(v_variant_id, v_stock_action, v_stock_qty, v_stock_reason);
        v_result_meta := jsonb_build_object('variant_id', v_variant_id, 'action', v_stock_action, 'quantity', v_stock_qty);
        v_final_status := 'executed';

      when 'campaign_budget' then
        v_camp_id := nullif(v_row.payload->>'campaign_id', '')::uuid;
        v_camp_budget := greatest(0, round(coalesce((v_row.payload->>'suggested_budget_tnd')::numeric, 0), 3));

        if v_camp_id is not null then
          update public.marketing_campaigns
          set budget_tnd = v_camp_budget,
              updated_at = now()
          where id = v_camp_id;
          if not found then
            raise exception 'campaign_not_found';
          end if;
        else
          insert into public.marketing_campaigns (
            name, campaign_type, channel, budget_tnd, status, notes, created_by
          ) values (
            coalesce(nullif(btrim(v_row.payload->>'name'), ''), v_row.title),
            case when (v_row.payload->>'campaign_type') in ('launch','promo','seasonal','flash_sale','retargeting','reactivation','cross_sell')
              then v_row.payload->>'campaign_type' else 'promo' end,
            case when (v_row.payload->>'channel') in ('meta_ads','facebook','instagram','whatsapp','email','sms')
              then v_row.payload->>'channel' else 'meta_ads' end,
            v_camp_budget,
            'draft',
            v_row.rationale,
            auth.uid()
          )
          returning id into v_camp_id;
        end if;
        v_result_meta := jsonb_build_object('campaign_id', v_camp_id, 'budget_tnd', v_camp_budget);
        v_final_status := 'executed';

      when 'refund' then
        v_return_id := (v_row.payload->>'return_id')::uuid;
        if v_return_id is null then
          raise exception 'return_id_required';
        end if;
        select status into v_ret_status from public.returns where id = v_return_id;
        if not found then
          raise exception 'return_not_found';
        end if;

        if v_ret_status = 'requested' then
          perform public.update_return_status(
            v_return_id,
            'approved'::public.return_status,
            coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Approuvé via Centre IA')
          );
          v_result_meta := jsonb_build_object('return_id', v_return_id, 'new_return_status', 'approved');
          v_final_status := 'executed';
        elsif v_ret_status = 'received' and jsonb_typeof(v_row.payload->'items') = 'array' then
          v_result_meta := public.process_return(
            v_return_id,
            v_row.payload->'items',
            coalesce(nullif(btrim(coalesce(_note, '')), ''), 'Traité via Centre IA')
          );
          v_final_status := 'executed';
        else
          v_final_status := 'approved';
        end if;

      else
        v_final_status := 'approved';
    end case;
  end if;

  update public.ai_approvals
  set status = v_final_status,
      reviewed_by = auth.uid(),
      review_note = nullif(btrim(coalesce(_note, '')), ''),
      reviewed_at = now()
  where id = _approval_id;

  perform public.log_audit_event(
    'ai',
    'ai.approval_' || v_final_status,
    'Proposition IA « ' || v_row.title || ' » : ' || v_final_status,
    'ai_approval',
    _approval_id::text,
    jsonb_build_object(
      'action_type', v_row.action_type,
      'decision', v_final_status,
      'payload', v_row.payload,
      'execution', v_result_meta
    )
  );

  return jsonb_build_object('id', _approval_id, 'status', v_final_status, 'execution', v_result_meta);
end;
$$;

revoke all on function public.resolve_ai_approval(uuid, text, text) from public;
grant execute on function public.resolve_ai_approval(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
