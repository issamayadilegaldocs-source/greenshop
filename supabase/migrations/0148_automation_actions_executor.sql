-- 0148: the automation sweep really runs its actions and records what happened.
-- Before: run_automation_sweep copied the configured actions into steps_executed and stamped every
-- run 'completed', so the history claimed work that never ran. Triggers were mislabeled
-- (order_created fired on orders older than 24 h, cod_collected on overdue COD, order_delivered never).
-- Now: each trigger counts what its name says; notify_admin creates in-app notifications (once per
-- workflow per day); other actions are recorded as not executed; the run status tells the truth.
-- Ceilings: conditions and delay_minutes are not evaluated by the sweep (it runs once a day from
-- daily-ops); cod_collected has no matching event yet and never fires.

-- 1. Trigger events: keep the five existing values, add the ones the sweep already counts.
alter table public.automation_workflows drop constraint if exists automation_workflows_trigger_event_check;
alter table public.automation_workflows add constraint automation_workflows_trigger_event_check
  check (trigger_event in (
    'order_created', 'late_order', 'order_delivered', 'low_stock', 'product_unavailable',
    'abandoned_cart', 'cod_overdue', 'audit_critical', 'cod_collected'
  ));

-- 2. Run status: 'partial' when some actions ran and others did not.
alter table public.automation_executions drop constraint if exists automation_executions_status_check;
alter table public.automation_executions add constraint automation_executions_status_check
  check (status in ('completed', 'partial', 'skipped', 'failed'));

-- 3. Recipients of admin notifications: holders of automations.manage and admins.
create or replace function public._automation_recipients()
returns table (user_id uuid)
language sql stable security definer set search_path = public as $$
  select ur.user_id
  from public.user_rbac_roles ur
  join public.rbac_role_permissions rp on rp.role_code = ur.role_code
  where rp.permission_code = 'automations.manage'
  union
  select ur.user_id from public.user_roles ur where ur.role = 'admin';
$$;
revoke all on function public._automation_recipients() from public, anon, authenticated;

-- 4. Shared executor: used by the sweep (_dry = false) and by the dry-run test (_dry = true).
create or replace function public._run_workflow_actions(_wf public.automation_workflows, _dry boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  v_steps jsonb := '[]'::jsonb;
  v_total integer := 0;
  v_ok integer := 0;
  v_n integer;
  v_title text := '[Automatisation] ' || _wf.name_fr;
begin
  for a in select value from jsonb_array_elements(coalesce(_wf.actions, '[]'::jsonb)) loop
    v_total := v_total + 1;
    if a->>'type' = 'notify_admin' then
      if _dry then
        select count(*) into v_n from public._automation_recipients();
        v_steps := v_steps || jsonb_build_array(jsonb_build_object(
          'type', a->>'type', 'label', a->>'label', 'ok', true,
          'detail', format('Notifierait %s destinataire(s)', v_n)));
      else
        insert into public.notifications (user_id, title, body, link)
        select r.user_id, v_title, format('Déclencheur : %s', _wf.trigger_event), '/admin/automations'
        from public._automation_recipients() r
        where not exists (
          select 1 from public.notifications x
          where x.user_id = r.user_id and x.title = v_title and x.created_at >= date_trunc('day', now())
        );
        get diagnostics v_n = row_count;
        v_steps := v_steps || jsonb_build_array(jsonb_build_object(
          'type', a->>'type', 'label', a->>'label', 'ok', true,
          'detail', format('%s notification(s) créée(s)', v_n)));
      end if;
      v_ok := v_ok + 1;
    else
      v_steps := v_steps || jsonb_build_array(jsonb_build_object(
        'type', a->>'type', 'label', a->>'label', 'ok', false,
        'detail', 'Non exécutée : action non branchée côté serveur'));
    end if;
  end loop;

  return jsonb_build_object(
    'steps', v_steps,
    'status', case
      when v_total = 0 or v_ok = 0 then 'skipped'
      when v_ok = v_total then 'completed'
      else 'partial' end
  );
end $$;
revoke all on function public._run_workflow_actions(public.automation_workflows, boolean) from public, anon, authenticated;

-- 5. Dry run for the admin "Tester" button: same executor, writes nothing.
create or replace function public.preview_automation_workflow(_workflow_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare wf public.automation_workflows;
begin
  if not (public.has_staff_permission('automations.manage') or public.is_admin()) then
    raise exception 'forbidden';
  end if;
  select * into wf from public.automation_workflows where id = _workflow_id;
  if not found then raise exception 'not_found'; end if;
  return public._run_workflow_actions(wf, true);
end $$;
revoke all on function public.preview_automation_workflow(uuid) from public, anon;
grant execute on function public.preview_automation_workflow(uuid) to authenticated, service_role;

-- 6. Sweep: real counts per trigger, real execution per matching workflow.
create or replace function public.run_automation_sweep()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_alert_days integer := 7;
  v_low_stock integer := 0;
  v_unavailable integer := 0;
  v_back_in_stock integer := 0;
  v_new_orders integer := 0;
  v_delivered integer := 0;
  v_pending_orders integer := 0;
  v_cod_overdue integer := 0;
  v_supplier_due integer := 0;
  v_import_unalloc integer := 0;
  v_abandoned integer := 0;
  v_audit_alerts integer := 0;
  v_bis record;
  v_ch text;
  v_rec text;
  v_wf public.automation_workflows;
  v_res jsonb;
  v_events jsonb;
  v_fires boolean;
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

  -- 1b. Active variants with nothing available
  select count(*) into v_unavailable
  from public.inventory i
  join public.product_variants pv on pv.id = i.variant_id and pv.is_active
  where i.available <= 0;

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

  -- 3. New orders in the last 24 h
  select count(*) into v_new_orders
  from public.orders
  where archived_at is null and created_at >= now() - interval '24 hours';

  -- 3b. Pending orders older than 24 h
  select count(*) into v_pending_orders
  from public.orders
  where archived_at is null and status = 'pending' and created_at < now() - interval '24 hours';

  -- 3c. Shipments delivered in the last 24 h
  select count(*) into v_delivered
  from public.delivery_shipments
  where status = 'delivered' and coalesce(delivered_at, updated_at) >= now() - interval '24 hours';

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
    'product_unavailable', v_unavailable,
    'back_in_stock_notified', v_back_in_stock,
    'new_orders_24h', v_new_orders,
    'delivered_24h', v_delivered,
    'pending_orders_24h', v_pending_orders,
    'cod_overdue', v_cod_overdue,
    'supplier_due_overdue', v_supplier_due,
    'import_unallocated', v_import_unalloc,
    'abandoned_carts_2h', v_abandoned,
    'audit_critical_alert', v_audit_alerts
  );

  -- Run each active workflow whose trigger event fired in this sweep
  for v_wf in
    select * from public.automation_workflows where is_active = true
  loop
    v_fires := case v_wf.trigger_event
      when 'order_created' then v_new_orders > 0
      when 'late_order' then v_pending_orders > 0
      when 'order_delivered' then v_delivered > 0
      when 'low_stock' then v_low_stock > 0
      when 'product_unavailable' then v_unavailable > 0
      when 'abandoned_cart' then v_abandoned > 0
      when 'cod_overdue' then v_cod_overdue > 0
      when 'audit_critical' then v_audit_alerts > 0
      else false
    end;
    if v_fires then
      v_res := public._run_workflow_actions(v_wf, false);
      insert into public.automation_executions (
        workflow_id, workflow_name, trigger_event, trigger_payload, status, steps_executed, executed_by
      )
      values (
        v_wf.id, v_wf.name_fr, v_wf.trigger_event, v_events,
        v_res->>'status', coalesce(v_res->'steps', '[]'::jsonb), auth.uid()
      );
      update public.automation_workflows
      set run_count = run_count + 1, last_run_at = now(), updated_at = now()
      where id = v_wf.id;
    end if;
  end loop;

  -- One summary line per sweep
  insert into public.automation_executions (
    workflow_id, workflow_name, trigger_event, trigger_payload, status, steps_executed, executed_by
  )
  values (
    null,
    'Balayage automatique',
    'system_sweep',
    v_events,
    'completed',
    jsonb_build_array(
      jsonb_build_object('type', 'sweep', 'label', format(
        'Stock bas: %s · Indisponibles: %s · Retour stock: %s · Nouvelles cmd 24h: %s · Cmd en attente >24h: %s · COD en retard: %s',
        v_low_stock, v_unavailable, v_back_in_stock, v_new_orders, v_pending_orders, v_cod_overdue))
    ),
    auth.uid()
  );

  return v_events;
end;
$$;
revoke all on function public.run_automation_sweep() from public;
grant execute on function public.run_automation_sweep() to authenticated, service_role;

notify pgrst, 'reload schema';
