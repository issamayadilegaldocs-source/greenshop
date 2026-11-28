-- Lot 5: Dedicated AI Center — AI Usage Logs, Human Approval Queue, and Atomic Execution RPC.

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  feature text not null,
  provider text not null default 'local_sql_engine',
  model text,
  prompt_summary text,
  tokens_used integer not null default 0,
  estimated_cost_usd numeric(10,4) not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_created on public.ai_usage_logs(created_at desc);

create table if not exists public.ai_approvals (
  id uuid primary key default gen_random_uuid(),
  action_type text not null check (action_type in ('price_update', 'po_draft', 'stock_adjustment', 'campaign_budget', 'refund')),
  title text not null,
  rationale text not null,
  entity_type text,
  entity_id text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'executed')),
  requested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_ai_approvals_status on public.ai_approvals(status, created_at desc);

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
  v_new_price numeric(12,3);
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

  if _decision = 'approved' and v_row.action_type = 'price_update' then
    v_prod_id := (v_row.payload->>'product_id')::uuid;
    v_new_price := greatest(1, round((v_row.payload->>'suggested_price_tnd')::numeric, 3));

    update public.products
    set price = v_new_price, updated_at = now()
    where id = v_prod_id;

    update public.product_variants
    set price = v_new_price, updated_at = now()
    where product_id = v_prod_id;

    v_final_status := 'executed';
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
    jsonb_build_object('action_type', v_row.action_type, 'decision', v_final_status, 'payload', v_row.payload)
  );

  return jsonb_build_object('id', _approval_id, 'status', v_final_status);
end;
$$;

revoke all on function public.resolve_ai_approval(uuid, text, text) from public;
grant execute on function public.resolve_ai_approval(uuid, text, text) to authenticated;

alter table public.ai_usage_logs enable row level security;
alter table public.ai_approvals enable row level security;

grant select, insert, update, delete on table public.ai_usage_logs to authenticated;
grant select, insert, update, delete on table public.ai_approvals to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='ai_usage_logs' and policyname='ai_usage_logs_staff_all') then
    create policy "ai_usage_logs_staff_all" on public.ai_usage_logs for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='ai_approvals' and policyname='ai_approvals_staff_all') then
    create policy "ai_approvals_staff_all" on public.ai_approvals for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
end $$;
