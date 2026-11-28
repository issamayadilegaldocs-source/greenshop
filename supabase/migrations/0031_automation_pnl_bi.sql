-- Lot 6: Visual Automation Engine, Operating Expenses, Tunisian Tax Settings, and BI Analytics support.

create table if not exists public.automation_workflows (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_fr text not null,
  name_ar text not null,
  description_fr text,
  trigger_event text not null check (trigger_event in ('order_created', 'low_stock', 'order_delivered', 'abandoned_cart', 'cod_collected')),
  conditions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  delay_minutes integer not null default 0 check (delay_minutes >= 0),
  is_active boolean not null default true,
  run_count integer not null default 0,
  last_run_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_executions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid references public.automation_workflows(id) on delete cascade,
  workflow_name text not null,
  trigger_event text not null,
  trigger_payload jsonb not null default '{}'::jsonb,
  status text not null check (status in ('completed', 'skipped', 'failed')),
  steps_executed jsonb not null default '[]'::jsonb,
  error_message text,
  executed_by uuid references auth.users(id) on delete set null,
  executed_at timestamptz not null default now()
);

create index if not exists idx_automation_exec_at on public.automation_executions(executed_at desc);

create table if not exists public.operating_expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('rent', 'salaries', 'marketing', 'shipping', 'software', 'customs_misc', 'other')),
  label text not null,
  amount_tnd numeric(12,3) not null check (amount_tnd >= 0),
  expense_date date not null default current_date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_operating_expenses_date on public.operating_expenses(expense_date desc);

create table if not exists public.tax_settings (
  id integer primary key default 1 check (id = 1),
  vat_rate_pct numeric(5,2) not null default 19.00 check (vat_rate_pct >= 0 and vat_rate_pct <= 50),
  stamp_duty_tnd numeric(10,3) not null default 1.000 check (stamp_duty_tnd >= 0),
  fiscal_id text not null default '',
  vat_included_in_prices boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.tax_settings (id, vat_rate_pct, stamp_duty_tnd, vat_included_in_prices)
values (1, 19.00, 1.000, true)
on conflict (id) do nothing;

-- Seed the 4 core PRD §13.4 workflows idempotently
insert into public.automation_workflows (slug, name_fr, name_ar, description_fr, trigger_event, conditions, actions, delay_minutes, is_active)
values
  (
    'new-order-confirmation',
    'Nouvelle commande COD → Confirmation & Alerte Équipe',
    'طلب جديد ← تأكيد وتنبيه الفريق',
    'Envoie la confirmation client FR/AR et notifie le responsable commandes dès réception.',
    'order_created',
    '[{"field":"total","op":"gte","value":1}]'::jsonb,
    '[{"type":"notify_admin","target":"order_manager","label":"Notifier équipe commandes"},{"type":"queue_notification","template":"order_confirmed","label":"Préparer confirmation client"}]'::jsonb,
    0,
    true
  ),
  (
    'low-stock-replenishment',
    'Stock faible → Alerte Achats & Brouillon Réappro',
    'مخزون منخفض ← تنبيه المشتريات',
    'Déclenche une alerte interne dès qu''une variante passe sous son seuil minimum.',
    'low_stock',
    '[{"field":"available","op":"lte","value":5}]'::jsonb,
    '[{"type":"notify_admin","target":"purchasing_manager","label":"Alerter responsable achats"},{"type":"create_ai_task","label":"Suggérer commande fournisseur Chine"}]'::jsonb,
    0,
    true
  ),
  (
    'delivered-order-review',
    'Commande livrée (+48h) → Demande d''avis client',
    'طلب مسلّم (+48 ساعة) ← طلب تقييم',
    'Sollicite un avis vérifié 48 heures après la livraison confirmée.',
    'order_delivered',
    '[{"field":"status","op":"eq","value":"delivered"}]'::jsonb,
    '[{"type":"queue_notification","template":"review_request","label":"Envoyer invitation avis FR/AR"}]'::jsonb,
    2880,
    true
  ),
  (
    'abandoned-cart-recovery',
    'Panier abandonné (+60 min) → Relance WhatsApp / Email',
    'سلة متروكة (+60 دقيقة) ← تذكير',
    'Relance automatiquement les paniers de plus de 50 DT abandonnés depuis 1 heure.',
    'abandoned_cart',
    '[{"field":"subtotal_tnd","op":"gte","value":50}]'::jsonb,
    '[{"type":"queue_notification","template":"abandoned_cart","label":"Préparer relance panier abandonné"}]'::jsonb,
    60,
    true
  )
on conflict (slug) do nothing;

alter table public.automation_workflows enable row level security;
alter table public.automation_executions enable row level security;
alter table public.operating_expenses enable row level security;
alter table public.tax_settings enable row level security;

grant select, insert, update, delete on table public.automation_workflows to authenticated;
grant select, insert, update, delete on table public.automation_executions to authenticated;
grant select, insert, update, delete on table public.operating_expenses to authenticated;
grant select, insert, update, delete on table public.tax_settings to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='automation_workflows' and policyname='automation_workflows_staff_all') then
    create policy "automation_workflows_staff_all" on public.automation_workflows for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='automation_executions' and policyname='automation_executions_staff_all') then
    create policy "automation_executions_staff_all" on public.automation_executions for all to authenticated using (public.is_staff()) with check (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='operating_expenses' and policyname='operating_expenses_finance_all') then
    create policy "operating_expenses_finance_all" on public.operating_expenses for all to authenticated using (public.is_admin() or public.has_permission('finances.read')) with check (public.is_admin() or public.has_permission('finances.manage'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='tax_settings' and policyname='tax_settings_finance_all') then
    create policy "tax_settings_finance_all" on public.tax_settings for all to authenticated using (public.is_admin() or public.has_permission('finances.read')) with check (public.is_admin() or public.has_permission('finances.manage'));
  end if;
end $$;
