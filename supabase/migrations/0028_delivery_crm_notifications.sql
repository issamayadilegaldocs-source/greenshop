-- Lot 3: Delivery Adapters, COD Reconciliation, CRM Segmentation / Notes / Consents,
-- and Bilingual FR/AR Notification Templates & Center.

-- =====================================================================
-- 1. Delivery Providers (Configurable Tunisian Carrier Adapters)
-- =====================================================================
create table if not exists public.delivery_providers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  adapter_type text not null default 'csv' check (adapter_type in ('api', 'csv', 'manual')),
  api_base_url text,
  default_fee_tnd numeric(12,3) not null default 7.000,
  cod_commission_pct numeric(5,2) not null default 0.00,
  return_fee_tnd numeric(12,3) not null default 5.000,
  is_active boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.delivery_providers (code, name, adapter_type, default_fee_tnd, cod_commission_pct, return_fee_tnd) values
  ('first_delivery', 'First Delivery Tunisie', 'csv', 7.000, 1.00, 5.000),
  ('aramex_tn', 'Aramex Tunisie', 'api', 8.000, 1.50, 6.000),
  ('navex', 'Navex Express', 'csv', 7.000, 0.50, 5.000),
  ('internal_fleet', 'Livraison Interne Maison Noura', 'manual', 6.000, 0.00, 0.000)
on conflict (code) do nothing;

-- =====================================================================
-- 2. Delivery Shipments & COD Reconciliation
-- =====================================================================
create table if not exists public.delivery_shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_reference text not null,
  customer_name text not null,
  customer_phone text not null,
  city text not null,
  address text not null,
  provider_id uuid references public.delivery_providers(id) on delete set null,
  tracking_number text,
  status text not null default 'created' check (
    status in ('created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'failed_delivery', 'returned_to_origin')
  ),
  cod_amount_tnd numeric(12,3) not null default 0,
  carrier_fee_tnd numeric(12,3) not null default 0,
  carrier_commission_tnd numeric(12,3) not null default 0,
  net_payable_tnd numeric(12,3) not null default 0,
  reconciliation_status text not null default 'unreconciled' check (reconciliation_status in ('unreconciled', 'reconciled')),
  reconciled_at timestamptz,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_shipments_order on public.delivery_shipments(order_id);
create index if not exists idx_delivery_shipments_status on public.delivery_shipments(status, reconciliation_status);

create or replace function public.reconcile_cod_shipment(_shipment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.delivery_shipments%rowtype;
  v_net numeric(12,3);
begin
  if not (public.has_permission('delivery.manage') or public.has_permission('finances.manage')) then
    raise exception 'forbidden';
  end if;

  select * into v_ship from public.delivery_shipments where id = _shipment_id for update;
  if not found then
    raise exception 'Expédition introuvable.';
  end if;

  v_net := greatest(0, round(v_ship.cod_amount_tnd - v_ship.carrier_fee_tnd - v_ship.carrier_commission_tnd, 3));

  update public.delivery_shipments
  set reconciliation_status = 'reconciled',
      net_payable_tnd = v_net,
      reconciled_at = now(),
      updated_at = now()
  where id = _shipment_id;

  perform public.log_audit_event(
    'delivery',
    'delivery.cod_reconciled',
    'COD réconcilié pour ' || v_ship.order_reference || ' (net à recevoir : ' || v_net || ' DT)',
    'delivery_shipment',
    _shipment_id::text,
    jsonb_build_object('order_reference', v_ship.order_reference, 'cod_amount_tnd', v_ship.cod_amount_tnd, 'net_payable_tnd', v_net)
  );

  return jsonb_build_object('reconciled', true, 'net_payable_tnd', v_net);
end;
$$;

revoke all on function public.reconcile_cod_shipment(uuid) from public;
grant execute on function public.reconcile_cod_shipment(uuid) to authenticated;

-- =====================================================================
-- 3. CRM: Segments, Customer Notes & Communication Consents
-- =====================================================================
create table if not exists public.crm_segments (
  code text primary key,
  name_fr text not null,
  name_ar text not null,
  description_fr text not null,
  description_ar text not null,
  segment_type text not null default 'auto' check (segment_type in ('auto', 'manual')),
  display_order integer not null default 0
);

insert into public.crm_segments (code, name_fr, name_ar, description_fr, description_ar, display_order) values
  ('vip', 'Clients VIP', 'حرفاء VIP', 'Clients avec 3+ commandes ou 500+ DT dépensés', 'حرفاء لديهم 3+ طلبات أو أكثر من 500 د.ت', 1),
  ('high_value', 'Gros paniers', 'قيمة عالية', 'Panier moyen supérieur à 200 DT', 'متوسط سلة يفوق 200 د.ت', 2),
  ('returning', 'Clients fidèles', 'حرفاء متكررون', '2 commandes ou plus', 'طلبان أو أكثر', 3),
  ('new', 'Nouveaux clients', 'حرفاء جدد', 'Première commande récente', 'أول طلبية حديثة', 4),
  ('inactive', 'Inactifs (+60j)', 'غير نشطين (+60ي)', 'Aucune commande depuis 60 jours', 'بدون طلبية منذ 60 يوماً', 5),
  ('frequent_returns', 'Retours / Annulations', 'إرجاع / إلغاء', 'Au moins une commande annulée ou retournée', 'طلبية ملغاة أو مُرجعة على الأقل', 6)
on conflict (code) do nothing;

create table if not exists public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_key text not null,
  author_id uuid references auth.users(id) on delete set null,
  author_email text,
  channel text not null default 'internal' check (channel in ('internal', 'phone', 'whatsapp', 'email', 'sms')),
  note text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_notes_key on public.customer_notes(customer_key, created_at desc);

create table if not exists public.customer_consents (
  customer_key text primary key,
  email_opt_in boolean not null default true,
  sms_opt_in boolean not null default true,
  whatsapp_opt_in boolean not null default true,
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- 4. Centralized Bilingual FR/AR Notifications & Templates
-- =====================================================================
create table if not exists public.notification_templates (
  event_key text primary key,
  name_fr text not null,
  name_ar text not null,
  channel text not null default 'whatsapp' check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  subject_fr text not null,
  subject_ar text not null,
  body_fr text not null,
  body_ar text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.notification_templates (event_key, name_fr, name_ar, channel, subject_fr, subject_ar, body_fr, body_ar) values
  ('order_created', 'Nouvelle commande reçue', 'طلبية جديدة', 'whatsapp', 'Confirmation commande {{ref}}', 'تأكيد الطلبية {{ref}}', 'Bonjour {{name}}, votre commande {{ref}} ({{total}} DT — paiement à la livraison) est bien enregistrée chez Maison Noura.', 'مرحباً {{name}}، تم تسجيل طلبيتك {{ref}} بقيمة {{total}} د.ت (الدفع عند الاستلام) لدى دار نورة.'),
  ('order_confirmed', 'Commande confirmée', 'تم تأكيد الطلبية', 'sms', 'Commande {{ref}} confirmée', 'تم تأكيد {{ref}}', 'Votre commande {{ref}} est confirmée et en cours de préparation. Livraison prévue sous 24-48h.', 'تم تأكيد طلبيتك {{ref}} وهي قيد التجهيز. التوصيل خلال 24-48 ساعة.'),
  ('order_shipped', 'Colis expédié', 'تم شحن الطرد', 'whatsapp', 'Colis en route — {{ref}}', 'طردك في الطريق — {{ref}}', 'Bonne nouvelle {{name}} ! Votre colis {{ref}} a été remis au transporteur ({{tracking}}).', 'خبر سار {{name}}! تم تسليم طردك {{ref}} لشركة التوصيل ({{tracking}}).'),
  ('order_delivered', 'Commande livrée & avis', 'تم التوصيل وطلب تقييم', 'email', 'Merci pour votre commande {{ref}}', 'شكراً لطلبك {{ref}}', 'Merci {{name}} pour votre confiance ! Partagez votre avis sur Maison Noura.', 'شكراً {{name}} لثقتك بنا! شاركنا تقييمك على دار نورة.'),
  ('low_stock', 'Alerte stock faible', 'تنبيه انخفاض المخزون', 'in_app', 'Stock critique : {{sku}}', 'مخزون منخفض: {{sku}}', 'Le produit {{product}} ({{sku}}) passe sous le seuil critique ({{available}} restants).', 'المنتج {{product}} ({{sku}}) أقل من الحد الأدنى ({{available}} متبقية).'),
  ('import_arrived', 'Arrivage import Chine', 'وصول شحنة الاستيراد', 'in_app', 'Import {{ref}} arrivé', 'وصول شحنة {{ref}}', 'L''expédition {{ref}} est arrivée à Tunis et prête pour le calcul du Landed Cost et la réception.', 'وصلت الشحنة {{ref}} إلى تونس وهي جاهزة لحساب تكلفة الهبوط والاستلام.'),
  ('abandoned_cart', 'Relance panier abandonné', 'تذكير بالسلة المتروكة', 'whatsapp', 'Votre panier vous attend', 'سلتك في انتظارك', 'Bonjour {{name}}, vos articles Maison Noura sont toujours disponibles. Paiement à la livraison sans risque !', 'مرحباً {{name}}، منتجاتك في دار نورة لا تزال متوفرة مع الدفع عند الاستلام!')
on conflict (event_key) do nothing;

alter table public.notifications
  add column if not exists event_key text,
  add column if not exists channel text not null default 'in_app',
  add column if not exists title_ar text,
  add column if not exists body_ar text,
  add column if not exists status text not null default 'sent';

create index if not exists idx_notifications_created on public.notifications(created_at desc);

-- =====================================================================
-- 5. RLS + Explicit Table GRANTs (zero 403s!)
-- =====================================================================
alter table public.delivery_providers enable row level security;
alter table public.delivery_shipments enable row level security;
alter table public.crm_segments enable row level security;
alter table public.customer_notes enable row level security;
alter table public.customer_consents enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notifications enable row level security;

grant select, insert, update, delete on table public.delivery_providers to authenticated;
grant select, insert, update, delete on table public.delivery_shipments to authenticated;
grant select, insert, update, delete on table public.crm_segments to authenticated;
grant select, insert, update, delete on table public.customer_notes to authenticated;
grant select, insert, update, delete on table public.customer_consents to authenticated;
grant select, insert, update, delete on table public.notification_templates to authenticated;
grant select, insert, update, delete on table public.notifications to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='delivery_providers' and policyname='delivery_providers_staff_all') then
    create policy "delivery_providers_staff_all" on public.delivery_providers for all to authenticated using (public.is_staff()) with check (public.has_permission('delivery.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='delivery_shipments' and policyname='delivery_shipments_staff_all') then
    create policy "delivery_shipments_staff_all" on public.delivery_shipments for all to authenticated using (public.is_staff()) with check (public.has_permission('delivery.manage') or public.has_permission('orders.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='crm_segments' and policyname='crm_segments_staff_all') then
    create policy "crm_segments_staff_all" on public.crm_segments for all to authenticated using (public.is_staff()) with check (public.has_permission('customers.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='customer_notes' and policyname='customer_notes_staff_all') then
    create policy "customer_notes_staff_all" on public.customer_notes for all to authenticated using (public.is_staff()) with check (public.has_permission('customers.manage') or public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='customer_consents' and policyname='customer_consents_staff_all') then
    create policy "customer_consents_staff_all" on public.customer_consents for all to authenticated using (public.is_staff()) with check (public.has_permission('customers.manage') or public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notification_templates' and policyname='notification_templates_staff_all') then
    create policy "notification_templates_staff_all" on public.notification_templates for all to authenticated using (public.is_staff()) with check (public.has_permission('settings.manage') or public.has_permission('marketing.manage') or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname='notifications_staff_all') then
    create policy "notifications_staff_all" on public.notifications for all to authenticated using (user_id = auth.uid() or public.is_staff()) with check (public.is_staff() or user_id = auth.uid());
  end if;
end $$;
