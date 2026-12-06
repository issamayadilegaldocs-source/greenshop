-- 0152: Lot 2 (F-50) — Centre de configuration unique + journal des modifications + 15 règles configurables.
-- Stores all centralized business settings across the 6 domains (§16.1), with default values,
-- role-based permission checks, public/private visibility, and an immutable change journal.

create table if not exists public.app_settings (
  key text primary key,
  domain text not null check (domain in ('commerce', 'clients', 'croissance', 'intelligence', 'technologie', 'management')),
  value jsonb not null,
  default_value jsonb not null,
  is_public boolean not null default false,
  required_permission text not null default 'settings.manage',
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create index if not exists idx_app_settings_domain on public.app_settings(domain);

create table if not exists public.app_settings_audit (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null,
  domain text not null,
  old_value jsonb,
  new_value jsonb not null,
  changed_by uuid references auth.users(id),
  changed_by_email text,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_app_settings_audit_key_created
  on public.app_settings_audit(setting_key, created_at desc);

alter table public.app_settings enable row level security;
alter table public.app_settings_audit enable row level security;

revoke all on table public.app_settings from anon, authenticated;
grant select on table public.app_settings to anon, authenticated;
grant all on table public.app_settings to service_role;

drop policy if exists "Public read public app_settings" on public.app_settings;
create policy "Public read public app_settings" on public.app_settings
  for select to anon, authenticated
  using (is_public = true or public.is_staff());

revoke all on table public.app_settings_audit from anon, authenticated;
grant select on table public.app_settings_audit to authenticated;
grant all on table public.app_settings_audit to service_role;

drop policy if exists "Staff read app_settings_audit" on public.app_settings_audit;
create policy "Staff read app_settings_audit" on public.app_settings_audit
  for select to authenticated
  using (public.is_staff());

-- Seed all 15 hardcoded business rules from PRD F-50 inventory (pages 12-14)
insert into public.app_settings (key, domain, value, default_value, is_public, required_permission)
values
  -- 01 Commerce
  (
    'cod.trust_score',
    'commerce',
    '{"base":75,"delivered_bonus":10,"failed_penalty":20,"return_multiplier":2,"blacklist_penalty":25,"floor":5,"high_risk_threshold":40,"caution_threshold":70}'::jsonb,
    '{"base":75,"delivered_bonus":10,"failed_penalty":20,"return_multiplier":2,"blacklist_penalty":25,"floor":5,"high_risk_threshold":40,"caution_threshold":70}'::jsonb,
    false,
    'orders.manage'
  ),
  (
    'inventory.low_stock_threshold',
    'commerce',
    '5'::jsonb,
    '5'::jsonb,
    false,
    'inventory.manage'
  ),
  (
    'cart.max_line_qty',
    'commerce',
    '20'::jsonb,
    '20'::jsonb,
    true,
    'settings.manage'
  ),
  (
    'pricing.floor_policy',
    'commerce',
    '{"trigger_amount_tnd":500,"min_margin_pct":15,"mode":"alert"}'::jsonb,
    '{"trigger_amount_tnd":500,"min_margin_pct":15,"mode":"alert"}'::jsonb,
    false,
    'finances.manage'
  ),
  (
    'carriers.default_fees',
    'commerce',
    '{"default_tnd":7,"aramex_tn_tnd":8}'::jsonb,
    '{"default_tnd":7,"aramex_tn_tnd":8}'::jsonb,
    false,
    'delivery.manage'
  ),
  -- 02 Clients
  (
    'loyalty.rules',
    'clients',
    '{"points_per_tnd":1,"redeem_step_points":100,"redeem_value_tnd":10}'::jsonb,
    '{"points_per_tnd":1,"redeem_step_points":100,"redeem_value_tnd":10}'::jsonb,
    true,
    'marketing.manage'
  ),
  -- 03 Croissance
  (
    'marketing.attribution_window_days',
    'croissance',
    '30'::jsonb,
    '30'::jsonb,
    true,
    'marketing.manage'
  ),
  (
    'experiments.min_visitors',
    'croissance',
    '200'::jsonb,
    '200'::jsonb,
    false,
    'marketing.manage'
  ),
  (
    'carousel.interval_sec',
    'croissance',
    '5'::jsonb,
    '5'::jsonb,
    true,
    'settings.manage'
  ),
  (
    'compare.max_items',
    'croissance',
    '4'::jsonb,
    '4'::jsonb,
    true,
    'settings.manage'
  ),
  (
    'shop.page_sizes',
    'croissance',
    '{"shop":64,"brand":48}'::jsonb,
    '{"shop":64,"brand":48}'::jsonb,
    true,
    'settings.manage'
  ),
  (
    'themes.allowed_fonts',
    'croissance',
    '["Montserrat","Georgia","Fraunces","IBM Plex Sans Arabic"]'::jsonb,
    '["Montserrat","Georgia"]'::jsonb,
    true,
    'settings.manage'
  ),
  -- 04 Intelligence
  (
    'ai.budget_alert_pct',
    'intelligence',
    '80'::jsonb,
    '80'::jsonb,
    false,
    'settings.manage'
  ),
  -- 05 Technologie
  (
    'storage.image_limits',
    'technologie',
    '{"max_mb":5,"max_side_px":2000}'::jsonb,
    '{"max_mb":5,"max_side_px":2000}'::jsonb,
    true,
    'settings.manage'
  ),
  -- 06 Management
  (
    'reports.max_rows',
    'management',
    '1000'::jsonb,
    '1000'::jsonb,
    false,
    'analytics.view'
  )
on conflict (key) do nothing;

-- SECURITY DEFINER setter with RBAC + immutable audit journal
create or replace function public.set_app_setting(
  _key text,
  _value jsonb,
  _reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.app_settings%rowtype;
  v_uid uuid := auth.uid();
  v_email text;
begin
  select * into v_row from public.app_settings where key = _key for update;
  if not found then
    raise exception 'setting_not_found:%', _key;
  end if;

  if not (public.is_admin() or public.has_staff_permission(v_row.required_permission)) then
    raise exception 'forbidden';
  end if;

  if _value is null then
    raise exception 'invalid_setting_value';
  end if;

  select email into v_email from auth.users where id = v_uid;

  update public.app_settings
     set value = _value,
         updated_by = v_uid,
         updated_at = now()
   where key = _key;

  insert into public.app_settings_audit (
    setting_key, domain, old_value, new_value, changed_by, changed_by_email, reason
  ) values (
    _key, v_row.domain, v_row.value, _value, v_uid, v_email, nullif(btrim(coalesce(_reason, '')), '')
  );

  -- Mirror to central audit_logs when available
  begin
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (
      v_uid,
      'config.updated',
      'app_settings',
      _key,
      jsonb_build_object(
        'domain', v_row.domain,
        'old_value', v_row.value,
        'new_value', _value,
        'reason', _reason
      )
    );
  exception when others then
    -- Never fail config save if audit_logs schema differs
    null;
  end;

  return jsonb_build_object(
    'key', _key,
    'domain', v_row.domain,
    'old_value', v_row.value,
    'new_value', _value,
    'updated_at', now()
  );
end;
$$;
revoke all on function public.set_app_setting(text, jsonb, text) from public;
grant execute on function public.set_app_setting(text, jsonb, text) to authenticated;

create or replace function public.reset_app_setting(
  _key text,
  _reason text default 'Rétablissement valeur par défaut'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_default jsonb;
begin
  select default_value into v_default from public.app_settings where key = _key;
  if not found then
    raise exception 'setting_not_found:%', _key;
  end if;
  return public.set_app_setting(_key, v_default, _reason);
end;
$$;
revoke all on function public.reset_app_setting(text, text) from public;
grant execute on function public.reset_app_setting(text, text) to authenticated;
