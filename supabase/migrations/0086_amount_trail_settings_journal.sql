-- 0086: order amount trail (cahier des charges §4.3), journal of sensitive settings (§17) and a
-- configurable delay before unconfirmed orders are reported (§13).

-- Delivered orders are already locked (0063); every other change of amounts leaves a trace.
create or replace function public._trg_orders_amounts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (actor_id, actor_email, module, action, entity, entity_id, summary, details)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), 'orders', 'order.amounts_changed',
    'orders', new.id::text, format('Montant de la commande %s : %s → %s', new.reference, old.total, new.total),
    jsonb_build_object(
      'before', jsonb_build_object('subtotal', old.subtotal, 'discount', old.discount_total, 'delivery_fee', old.delivery_fee, 'total', old.total),
      'after', jsonb_build_object('subtotal', new.subtotal, 'discount', new.discount_total, 'delivery_fee', new.delivery_fee, 'total', new.total)));
  return new;
end;
$$;
revoke all on function public._trg_orders_amounts() from public, anon, authenticated;

-- An order being created is filled in from zero: that is not a modification.
drop trigger if exists trg_orders_amounts_log on public.orders;
create trigger trg_orders_amounts_log
  after update of subtotal, discount_total, delivery_fee, total on public.orders
  for each row when (old.total <> 0 and (old.subtotal, old.discount_total, old.delivery_fee, old.total)
                     is distinct from (new.subtotal, new.discount_total, new.delivery_fee, new.total))
  execute function public._trg_orders_amounts();

-- Only the names of the changed fields are recorded: these tables hold API keys and secrets.
create or replace function public._trg_settings_journal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  v_fields text[];
begin
  select array_agg(k order by k) into v_fields
  from (select jsonb_object_keys(v_old || v_new) as k) x
  where k <> 'updated_at' and (v_old -> k) is distinct from (v_new -> k);
  if v_fields is not null then
    insert into public.audit_logs (actor_id, actor_email, module, action, entity, entity_id, summary, details)
    values (auth.uid(), (select email from public.profiles where id = auth.uid()), 'settings', 'settings.' || lower(tg_op),
      tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'provider_code', v_old ->> 'provider_code'),
      format('Paramètres modifiés (%s) : %s', tg_table_name, array_to_string(v_fields, ', ')),
      jsonb_build_object('fields', to_jsonb(v_fields)));
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function public._trg_settings_journal() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['tax_settings', 'delivery_providers', 'payment_gateway_settings'] loop
    execute format('drop trigger if exists trg_settings_journal on public.%I', t);
    execute format('create trigger trg_settings_journal after insert or update or delete on public.%I for each row execute function public._trg_settings_journal()', t);
  end loop;
end;
$$;

alter table public.store_settings
  add column if not exists unconfirmed_alert_hours integer not null default 24
  check (unconfirmed_alert_hours between 1 and 720);

create or replace function public.run_automation_sweep()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alert_days integer := 7;
  v_low_stock integer := 0;
  v_back_in_stock integer := 0;
  v_pending_orders integer := 0;
  v_cod_overdue integer := 0;
  v_supplier_due integer := 0;
  v_import_unalloc integer := 0;
  v_abandoned integer := 0;
  v_audit_alerts integer := 0;
  v_bis record;
  v_ch text;
  v_rec text;
  v_wf record;
  v_events jsonb;
begin
  if auth.uid() is not null and not (
    public.has_staff_permission('automations.manage')
    or public.has_staff_permission('settings.manage')
    or public.is_admin()
  ) then
    raise exception 'forbidden';
  end if;

  select coalesce(cod_reconcile_alert_days, 7) into v_alert_days from public.store_settings limit 1;

  -- 1. Low stock variants
  select count(*) into v_low_stock
  from public.inventory i
  join public.product_variants pv on pv.id = i.variant_id and pv.is_active
  where i.available <= i.low_stock_threshold;

  -- 2. Back-in-stock alerts -> enqueue notification_outbox & mark notified
  for v_bis in
    select b.id, b.product_id, b.variant_id, b.phone, b.email, b.locale, p.name_fr, p.slug
    from public.back_in_stock_alerts b
    join public.products p on p.id = b.product_id
    left join public.inventory i on i.variant_id = b.variant_id
    where b.status = 'pending'
      and (
        (b.variant_id is not null and coalesce(i.available, 0) > 0)
        or (b.variant_id is null and exists (
          select 1 from public.product_variants pv2
          join public.inventory i2 on i2.variant_id = pv2.id
          where pv2.product_id = b.product_id and pv2.is_active and i2.available > 0
        ))
      )
    for update of b skip locked
    limit 50
  loop
    v_ch := case when coalesce(v_bis.email, '') <> '' then 'email' else 'sms' end;
    v_rec := case when v_ch = 'email' then v_bis.email else v_bis.phone end;
    if v_rec is not null then
      insert into public.notification_outbox (channel, event, recipient, payload, dedupe_key)
      values (
        v_ch,
        'back_in_stock',
        v_rec,
        jsonb_build_object('product_name', v_bis.name_fr, 'slug', v_bis.slug, 'locale', v_bis.locale),
        'bis:' || v_bis.id::text
      )
      on conflict (dedupe_key) do nothing;
    end if;
    update public.back_in_stock_alerts
    set status = 'notified', notified_at = now()
    where id = v_bis.id;
    v_back_in_stock := v_back_in_stock + 1;
  end loop;

  -- 3. Pending orders > 24h
  select count(*) into v_pending_orders
  from public.orders
  where archived_at is null and status = 'pending'
    and created_at < now() - make_interval(hours => coalesce((select unconfirmed_alert_hours from public.store_settings limit 1), 24));

  -- 4. COD delivered unreconciled > threshold
  select count(*) into v_cod_overdue
  from public.delivery_shipments
  where status = 'delivered'
    and reconciliation_status = 'unreconciled'
    and coalesce(delivered_at, updated_at) < now() - make_interval(days => v_alert_days);

  -- 5. Supplier overdue payables (PO + supplier_invoices)
  select (
    (select count(*) from public.purchase_orders where payment_status != 'paid' and due_date is not null and due_date < current_date)
    +
    (select count(*) from public.supplier_invoices where status not in ('paid', 'cancelled') and due_date is not null and due_date < current_date)
  ) into v_supplier_due;

  -- 6. Import shipments with expenses not allocated
  select count(*) into v_import_unalloc
  from public.import_shipments s
  where s.total_expenses_tnd > 0
    and not exists (select 1 from public.landed_cost_allocations l where l.shipment_id = s.id);

  -- 7. Abandoned carts > 2h
  select count(*) into v_abandoned
  from public.abandoned_carts
  where status = 'abandoned' and updated_at < now() - interval '2 hours';

  -- 8. Latest audit run score < 80 or critical > 0
  select count(*) into v_audit_alerts
  from (
    select score_100, coalesce((summary->>'critique')::int, 0) as crit
    from public.audit_runs
    order by started_at desc
    limit 1
  ) last_run
  where last_run.score_100 < 80 or last_run.crit > 0;

  v_events := jsonb_build_object(
    'low_stock', v_low_stock,
    'back_in_stock_notified', v_back_in_stock,
    'pending_orders_24h', v_pending_orders,
    'cod_overdue', v_cod_overdue,
    'supplier_due_overdue', v_supplier_due,
    'import_unallocated', v_import_unalloc,
    'abandoned_carts_2h', v_abandoned,
    'audit_critical_alert', v_audit_alerts
  );

  -- Record execution on matching active workflows
  for v_wf in
    select id, name_fr, trigger_event, actions
    from public.automation_workflows
    where is_active = true
  loop
    if (v_wf.trigger_event = 'low_stock' and v_low_stock > 0)
       or (v_wf.trigger_event = 'abandoned_cart' and v_abandoned > 0)
       or (v_wf.trigger_event = 'order_created' and v_pending_orders > 0)
       or (v_wf.trigger_event = 'cod_collected' and v_cod_overdue > 0)
    then
      insert into public.automation_executions (
        workflow_id, workflow_name, trigger_event, trigger_payload, status, steps_executed, executed_by
      )
      values (
        v_wf.id,
        v_wf.name_fr,
        v_wf.trigger_event,
        v_events,
        'completed',
        coalesce(v_wf.actions, '[]'::jsonb),
        auth.uid()
      );
      update public.automation_workflows
      set run_count = run_count + 1, last_run_at = now(), updated_at = now()
      where id = v_wf.id;
    end if;
  end loop;

  -- Also log one summary sweep execution
  insert into public.automation_executions (
    workflow_id, workflow_name, trigger_event, trigger_payload, status, steps_executed, executed_by
  )
  values (
    null,
    'Balayage automatique (8 événements)',
    'system_sweep',
    v_events,
    'completed',
    jsonb_build_array(
      jsonb_build_object('type', 'sweep', 'label', format('Stock bas: %s · Retour stock: %s · Cmd >24h: %s · COD: %s', v_low_stock, v_back_in_stock, v_pending_orders, v_cod_overdue))
    ),
    auth.uid()
  );

  return v_events;
end;
$$;
revoke all on function public.run_automation_sweep() from public;
grant execute on function public.run_automation_sweep() to authenticated, service_role;
