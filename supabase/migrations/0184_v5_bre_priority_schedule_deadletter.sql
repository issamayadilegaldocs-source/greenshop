-- 0184: GreenShop V5 §20 — Business Rules Engine (BRE) Governance:
-- Priority & Conflict Detection, Schedule Windows, Versioning/Rollback,
-- Dead-Letter Queue with Exponential Backoff, and Safety Guardrails.

-- 1. Extend automation_workflows with V5 §20.1 fields
alter table public.automation_workflows
  add column if not exists priority integer not null default 100 check (priority between 1 and 1000),
  add column if not exists schedule_window jsonb,
  add column if not exists version integer not null default 1 check (version >= 1),
  add column if not exists max_actions_per_event integer not null default 5 check (max_actions_per_event between 1 and 20);

create index if not exists idx_automation_workflows_trigger_priority
  on public.automation_workflows (trigger_event, priority)
  where is_active = true;

-- 2. Safety guardrail: a rule can NEVER modify RBAC/roles or disable audit (V5 §20.4)
create or replace function public._guard_automation_workflow_safety()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actions_text text := lower(coalesce(new.actions::text, ''));
begin
  if v_actions_text ~ '(disable_audit|drop_audit|grant_role|modify_rbac|bypass_rls)' then
    raise exception 'forbidden_bre_action_security_violation';
  end if;
  if jsonb_typeof(new.actions) = 'array' and jsonb_array_length(new.actions) > new.max_actions_per_event then
    raise exception 'bre_max_actions_per_event_exceeded';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_automation_workflow_safety on public.automation_workflows;
create trigger trg_guard_automation_workflow_safety
  before insert or update on public.automation_workflows
  for each row
  execute function public._guard_automation_workflow_safety();

-- 3. Immutable rule version history & rollback (V5 §20.1)
create table if not exists public.automation_workflow_versions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.automation_workflows(id) on delete cascade,
  version integer not null,
  trigger_event text not null,
  conditions jsonb not null,
  actions jsonb not null,
  priority integer not null,
  schedule_window jsonb,
  saved_by uuid references auth.users(id),
  saved_at timestamptz not null default now(),
  constraint uq_automation_workflow_version unique (workflow_id, version)
);

alter table public.automation_workflow_versions enable row level security;

drop policy if exists "staff read automation_workflow_versions" on public.automation_workflow_versions;
create policy "staff read automation_workflow_versions"
  on public.automation_workflow_versions for select to authenticated
  using (public.is_admin() or public.has_permission('automations.manage') or public.has_permission('audit.view'));

revoke insert, update, delete on public.automation_workflow_versions from anon, authenticated;

create or replace function public._snapshot_automation_workflow_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.automation_workflow_versions (
      workflow_id, version, trigger_event, conditions, actions, priority, schedule_window, saved_by
    ) values (
      new.id, new.version, new.trigger_event, new.conditions, new.actions, new.priority, new.schedule_window, auth.uid()
    )
    on conflict (workflow_id, version) do nothing;
  elsif tg_op = 'UPDATE' and (
    new.conditions is distinct from old.conditions
    or new.actions is distinct from old.actions
    or new.priority is distinct from old.priority
    or new.schedule_window is distinct from old.schedule_window
  ) then
    insert into public.automation_workflow_versions (
      workflow_id, version, trigger_event, conditions, actions, priority, schedule_window, saved_by
    ) values (
      new.id, new.version, new.trigger_event, new.conditions, new.actions, new.priority, new.schedule_window, auth.uid()
    )
    on conflict (workflow_id, version) do update
      set conditions = excluded.conditions,
          actions = excluded.actions,
          priority = excluded.priority,
          schedule_window = excluded.schedule_window,
          saved_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_snapshot_automation_workflow_version on public.automation_workflows;
create trigger trg_snapshot_automation_workflow_version
  after insert or update on public.automation_workflows
  for each row
  execute function public._snapshot_automation_workflow_version();

create or replace function public.rollback_automation_workflow(
  _workflow_id uuid,
  _target_version integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snap public.automation_workflow_versions;
  v_wf public.automation_workflows;
begin
  if not (public.is_admin() or public.has_permission('automations.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_snap
  from public.automation_workflow_versions
  where workflow_id = _workflow_id and version = _target_version;
  if not found then
    raise exception 'workflow_version_not_found';
  end if;

  update public.automation_workflows
  set
    conditions = v_snap.conditions,
    actions = v_snap.actions,
    priority = v_snap.priority,
    schedule_window = v_snap.schedule_window,
    version = version + 1,
    updated_at = now()
  where id = _workflow_id
  returning * into v_wf;

  return jsonb_build_object(
    'ok', true,
    'workflow_id', v_wf.id,
    'restored_from_version', _target_version,
    'new_version', v_wf.version
  );
end;
$$;

revoke all on function public.rollback_automation_workflow(uuid, integer) from public, anon;
grant execute on function public.rollback_automation_workflow(uuid, integer) to authenticated;

-- 4. Dead-letter queue with exponential backoff & idempotency (V5 §20.1 & §20.4)
create table if not exists public.automation_dead_letters (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid references public.automation_workflows(id) on delete set null,
  trigger_event text not null,
  correlation_id text not null,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  error_message text not null,
  attempt_count integer not null default 1 check (attempt_count >= 1),
  max_attempts integer not null default 5 check (max_attempts >= 1),
  next_retry_at timestamptz not null default (now() + interval '5 minutes'),
  status text not null default 'pending' check (status in ('pending', 'retrying', 'resolved', 'discarded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_automation_dead_letters_pending
  on public.automation_dead_letters (status, next_retry_at)
  where status in ('pending', 'retrying');

create unique index if not exists uq_automation_dead_letters_idempotency
  on public.automation_dead_letters (idempotency_key)
  where idempotency_key is not null;

alter table public.automation_dead_letters enable row level security;

drop policy if exists "staff read automation_dead_letters" on public.automation_dead_letters;
create policy "staff read automation_dead_letters"
  on public.automation_dead_letters for select to authenticated
  using (public.is_admin() or public.has_permission('automations.manage') or public.has_permission('audit.view'));

revoke insert, update, delete on public.automation_dead_letters from anon, authenticated;

create or replace function public.enqueue_automation_dead_letter(
  _workflow_id uuid,
  _trigger_event text,
  _correlation_id text,
  _payload jsonb,
  _error_message text,
  _idempotency_key text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.automation_dead_letters;
begin
  if not (public.is_admin() or public.has_permission('automations.manage')) then
    raise exception 'forbidden';
  end if;

  if _idempotency_key is not null and btrim(_idempotency_key) <> '' then
    select * into v_row from public.automation_dead_letters where idempotency_key = btrim(_idempotency_key);
    if found then
      return jsonb_build_object('ok', true, 'idempotent_replay', true, 'id', v_row.id, 'attempt_count', v_row.attempt_count);
    end if;
  end if;

  insert into public.automation_dead_letters (
    workflow_id, trigger_event, correlation_id, idempotency_key, payload, error_message
  ) values (
    _workflow_id, _trigger_event, coalesce(nullif(btrim(_correlation_id), ''), gen_random_uuid()::text),
    nullif(btrim(coalesce(_idempotency_key, '')), ''), coalesce(_payload, '{}'::jsonb), _error_message
  )
  returning * into v_row;

  return jsonb_build_object('ok', true, 'idempotent_replay', false, 'id', v_row.id, 'next_retry_at', v_row.next_retry_at);
end;
$$;

revoke all on function public.enqueue_automation_dead_letter(uuid, text, text, jsonb, text, text) from public, anon;
grant execute on function public.enqueue_automation_dead_letter(uuid, text, text, jsonb, text, text) to authenticated;

create or replace function public.retry_automation_dead_letter(
  _dead_letter_id uuid,
  _mark_resolved boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.automation_dead_letters;
  v_backoff_minutes integer;
begin
  if not (public.is_admin() or public.has_permission('automations.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_row from public.automation_dead_letters where id = _dead_letter_id for update;
  if not found then raise exception 'dead_letter_not_found'; end if;

  if _mark_resolved then
    update public.automation_dead_letters
    set status = 'resolved', updated_at = now()
    where id = _dead_letter_id
    returning * into v_row;
  else
    if v_row.attempt_count >= v_row.max_attempts then
      update public.automation_dead_letters
      set status = 'discarded', updated_at = now()
      where id = _dead_letter_id
      returning * into v_row;
    else
      v_backoff_minutes := power(2, v_row.attempt_count)::integer * 5;
      update public.automation_dead_letters
      set
        attempt_count = attempt_count + 1,
        status = 'retrying',
        next_retry_at = now() + make_interval(mins => v_backoff_minutes),
        updated_at = now()
      where id = _dead_letter_id
      returning * into v_row;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'status', v_row.status,
    'attempt_count', v_row.attempt_count,
    'next_retry_at', v_row.next_retry_at
  );
end;
$$;

revoke all on function public.retry_automation_dead_letter(uuid, boolean) from public, anon;
grant execute on function public.retry_automation_dead_letter(uuid, boolean) to authenticated;

-- 5. Priority conflict detection across active rules (V5 §20.4)
create or replace function public.detect_automation_conflicts()
returns table (
  trigger_event text,
  priority integer,
  conflicting_slugs text[]
)
language sql
security definer
set search_path = public
as $$
  select
    w.trigger_event,
    w.priority,
    array_agg(w.slug order by w.slug) as conflicting_slugs
  from public.automation_workflows w
  where w.is_active = true
  group by w.trigger_event, w.priority
  having count(*) > 1;
$$;

revoke all on function public.detect_automation_conflicts() from public, anon;
grant execute on function public.detect_automation_conflicts() to authenticated;
