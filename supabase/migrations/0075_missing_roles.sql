-- 0075: minimum roles of the cahier des charges §17.1 that were missing: Direction,
-- Responsable import, Responsable achats locaux, Préparateur. Roles are data: the settings
-- page lists them from rbac_roles.

insert into public.rbac_permissions (code, module, label_fr, label_ar, display_order) values
  ('orders.prepare', 'orders', 'Préparer et emballer les commandes', 'تجهيز وتغليف الطلبات', 43),
  ('purchases.local', 'erp', 'Circuit achats locaux', 'مسار المشتريات المحلية', 23)
on conflict (code) do nothing;

insert into public.rbac_roles (code, name_fr, name_ar, description_fr, description_ar, display_order) values
  ('direction', 'Direction', 'الإدارة العامة', 'Vue consolidée, validation des opérations sensibles, rapports et audit', 'رؤية موحدة، المصادقة على العمليات الحساسة، التقارير والتدقيق', 11),
  ('import_manager', 'Responsable import', 'مسؤول الاستيراد', 'Fournisseurs étrangers, dossiers import, coûts et réceptions import', 'الموردون الأجانب وملفات الاستيراد وتكاليفها', 12),
  ('local_purchasing_manager', 'Responsable achats locaux', 'مسؤول المشتريات المحلية', 'Fournisseurs tunisiens, commandes locales, réceptions et factures', 'الموردون التونسيون والطلبيات المحلية والفواتير', 13),
  ('picker', 'Préparateur', 'مُجهّز الطلبات', 'Préparation, emballage et statuts autorisés', 'التجهيز والتغليف والحالات المسموح بها', 14)
on conflict (code) do nothing;

insert into public.rbac_role_permissions (role_code, permission_code)
select r.role_code, p.code
from (values
  ('super_admin', array['orders.prepare', 'purchases.local']),
  ('admin', array['orders.prepare', 'purchases.local']),
  ('purchasing_manager', array['purchases.local']),
  ('direction', array['dashboard.view', 'products.view', 'inventory.view', 'orders.view', 'customers.view',
    'finances.view', 'analytics.view', 'audit.view', 'purchases.approve', 'ai.use', 'ai.approve']),
  ('import_manager', array['dashboard.view', 'products.view', 'inventory.view', 'suppliers.manage',
    'purchases.manage', 'imports.manage']),
  ('local_purchasing_manager', array['dashboard.view', 'products.view', 'inventory.view', 'suppliers.manage',
    'purchases.manage', 'purchases.local']),
  ('picker', array['dashboard.view', 'orders.view', 'inventory.view', 'orders.prepare'])
) as r(role_code, perms)
cross join lateral unnest(r.perms) as p(code)
on conflict do nothing;

-- A picker only moves confirmed -> preparing -> ready_to_ship.
create or replace function public.update_order_status(
  _order_id uuid,
  _status public.order_status,
  _note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.has_staff_permission('orders.manage') or public.has_staff_permission('delivery.manage')) then
    if not (
      public.has_staff_permission('orders.prepare')
      and _status in ('preparing', 'ready_to_ship')
      and exists (select 1 from public.orders where id = _order_id and status in ('confirmed', 'preparing'))
    ) then
      raise exception 'forbidden';
    end if;
  end if;
  perform public._apply_order_status(_order_id, _status, _note, auth.uid());
end;
$$;
revoke all on function public.update_order_status(uuid, public.order_status, text) from public, anon;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;

-- Import and local circuits stay separate: someone holding only one circuit cannot write the
-- other one's suppliers or purchase orders. Users holding both, or neither (e.g. stock
-- receiving), keep their existing rights.
create or replace function public._trg_purchase_circuit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_import boolean;
  v_local boolean;
  v_old text;
  v_new text;
begin
  if auth.uid() is not null then
    v_import := public.has_permission('imports.manage');
    v_local := public.has_permission('purchases.local');
    if v_import <> v_local then
      v_old := case when tg_op <> 'INSERT' then old.origin_type::text end;
      v_new := case when tg_op <> 'DELETE' then new.origin_type::text end;
      if (v_import and 'LOCAL' in (v_old, v_new)) or (v_local and 'IMPORT' in (v_old, v_new)) then
        raise exception 'wrong_purchase_circuit';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public._trg_purchase_circuit() from public, anon, authenticated;

drop trigger if exists trg_purchase_orders_circuit on public.purchase_orders;
create trigger trg_purchase_orders_circuit
  before insert or update or delete on public.purchase_orders
  for each row execute function public._trg_purchase_circuit();
drop trigger if exists trg_suppliers_circuit on public.suppliers;
create trigger trg_suppliers_circuit
  before insert or update or delete on public.suppliers
  for each row execute function public._trg_purchase_circuit();
