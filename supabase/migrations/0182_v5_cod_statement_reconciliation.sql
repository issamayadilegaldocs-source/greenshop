-- 0182: GreenShop V5 §15 — COD Statement CSV/XLSX Import, Duplicate Detection, Partial Remittances & Disputes

-- 1. Track cumulative reconciled and disputed amounts on delivery_shipments
alter table public.delivery_shipments
  add column if not exists cod_reconciled_tnd numeric(12,3) not null default 0,
  add column if not exists cod_dispute_tnd numeric(12,3) not null default 0;

alter table public.delivery_shipments
  drop constraint if exists delivery_shipments_reconciliation_status_check,
  add constraint delivery_shipments_reconciliation_status_check check (
    reconciliation_status in ('unreconciled', 'partial', 'reconciled', 'disputed', 'pending', 'matched')
  );

-- 2. COD Statement Import batches (unique file_hash prevents double import)
create table if not exists public.cod_statement_imports (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references public.delivery_providers(id) on delete set null,
  statement_ref text not null,
  file_name text not null,
  file_hash text not null,
  statement_date date not null default current_date,
  total_rows integer not null default 0,
  matched_rows integer not null default 0,
  partial_rows integer not null default 0,
  unmatched_rows integer not null default 0,
  disputed_rows integer not null default 0,
  duplicate_rows integer not null default 0,
  total_statement_tnd numeric(12,3) not null default 0,
  total_fees_tnd numeric(12,3) not null default 0,
  total_net_received_tnd numeric(12,3) not null default 0,
  status text not null default 'imported' check (status in ('imported', 'reconciled', 'disputed')),
  imported_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  constraint uq_cod_statement_imports_file_hash unique (file_hash)
);

create index if not exists idx_cod_statement_imports_provider_date
  on public.cod_statement_imports (provider_id, statement_date desc);

-- 3. Individual lines inside an imported carrier COD statement
create table if not exists public.cod_statement_lines (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.cod_statement_imports(id) on delete cascade,
  row_index integer not null,
  tracking_number text,
  order_reference text,
  carrier_reported_collected_tnd numeric(12,3) not null default 0,
  statement_amount_tnd numeric(12,3) not null default 0,
  carrier_fee_tnd numeric(12,3) not null default 0,
  net_remitted_tnd numeric(12,3) not null default 0,
  shipment_id uuid references public.delivery_shipments(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  expected_cod_due_tnd numeric(12,3) not null default 0,
  variance_tnd numeric(12,3) not null default 0,
  match_status text not null check (match_status in ('matched', 'partial', 'disputed', 'unmatched', 'duplicate')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_cod_statement_lines_import on public.cod_statement_lines (import_id, row_index);
create index if not exists idx_cod_statement_lines_status on public.cod_statement_lines (match_status) where match_status in ('unmatched', 'disputed');

alter table public.cod_statement_imports enable row level security;
alter table public.cod_statement_lines enable row level security;

drop policy if exists "staff read cod_statement_imports" on public.cod_statement_imports;
create policy "staff read cod_statement_imports"
  on public.cod_statement_imports for select to authenticated
  using (
    public.is_admin()
    or public.has_permission('finances.view')
    or public.has_permission('finances.manage')
    or public.has_permission('delivery.manage')
    or public.has_permission('audit.view')
  );

drop policy if exists "staff read cod_statement_lines" on public.cod_statement_lines;
create policy "staff read cod_statement_lines"
  on public.cod_statement_lines for select to authenticated
  using (
    public.is_admin()
    or public.has_permission('finances.view')
    or public.has_permission('finances.manage')
    or public.has_permission('delivery.manage')
    or public.has_permission('audit.view')
  );

revoke insert, update, delete on public.cod_statement_imports from anon, authenticated;
revoke insert, update, delete on public.cod_statement_lines from anon, authenticated;

-- 4. Transactional RPC: Import & Reconcile a Carrier COD Statement (V5 §15.2 & §15.3)
create or replace function public.import_cod_statement(
  _provider_id uuid,
  _statement_ref text,
  _file_name text,
  _file_hash text,
  _statement_date date,
  _lines jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_import_id uuid;
  v_line jsonb;
  v_idx integer := 0;
  v_tracking text;
  v_order_ref text;
  v_reported numeric(12,3);
  v_stmt_amt numeric(12,3);
  v_fee numeric(12,3);
  v_net numeric(12,3);
  v_ship public.delivery_shipments;
  v_order public.orders;
  v_expected_due numeric(12,3);
  v_expected_net numeric(12,3);
  v_new_reconciled numeric(12,3);
  v_variance numeric(12,3);
  v_match_status text;
  v_note text;
  v_seen_keys text[] := array[]::text[];
  v_dedup_key text;
  v_matched integer := 0;
  v_partial integer := 0;
  v_unmatched integer := 0;
  v_disputed integer := 0;
  v_duplicates integer := 0;
  v_sum_stmt numeric(12,3) := 0;
  v_sum_fees numeric(12,3) := 0;
  v_sum_net numeric(12,3) := 0;
  v_target_collection text;
begin
  if not (public.is_admin() or public.has_permission('finances.manage') or public.has_permission('delivery.manage')) then
    raise exception 'forbidden';
  end if;

  if _file_hash is null or btrim(_file_hash) = '' then
    raise exception 'missing_file_hash';
  end if;

  if exists (select 1 from public.cod_statement_imports where file_hash = btrim(_file_hash)) then
    raise exception 'duplicate_statement_file';
  end if;

  if _lines is null or jsonb_typeof(_lines) <> 'array' or jsonb_array_length(_lines) = 0 then
    raise exception 'empty_statement_lines';
  end if;

  insert into public.cod_statement_imports (
    provider_id, statement_ref, file_name, file_hash, statement_date, total_rows, imported_by
  ) values (
    _provider_id,
    coalesce(nullif(btrim(_statement_ref), ''), 'STMT-' || to_char(now(), 'YYYYMMDD-HH24MISS')),
    coalesce(nullif(btrim(_file_name), ''), 'statement.csv'),
    btrim(_file_hash),
    coalesce(_statement_date, current_date),
    jsonb_array_length(_lines),
    auth.uid()
  )
  returning id into v_import_id;

  for v_line in select * from jsonb_array_elements(_lines) loop
    v_idx := v_idx + 1;
    v_tracking := nullif(btrim(coalesce(v_line->>'tracking_number', '')), '');
    v_order_ref := nullif(btrim(coalesce(v_line->>'order_reference', '')), '');
    v_reported := round(coalesce((v_line->>'carrier_reported_collected_tnd')::numeric, (v_line->>'statement_amount_tnd')::numeric, 0), 3);
    v_stmt_amt := round(coalesce((v_line->>'statement_amount_tnd')::numeric, v_reported, 0), 3);
    v_fee := round(coalesce((v_line->>'carrier_fee_tnd')::numeric, 0), 3);
    v_net := round(coalesce((v_line->>'net_remitted_tnd')::numeric, greatest(0, v_stmt_amt - v_fee)), 3);
    v_note := nullif(btrim(coalesce(v_line->>'note', '')), '');

    v_sum_stmt := v_sum_stmt + v_stmt_amt;
    v_sum_fees := v_sum_fees + v_fee;
    v_sum_net := v_sum_net + v_net;

    v_dedup_key := lower(coalesce(v_tracking, '') || '|' || coalesce(v_order_ref, ''));

    -- Detect duplicate row within same statement
    if v_dedup_key <> '|' and v_dedup_key = any(v_seen_keys) then
      v_duplicates := v_duplicates + 1;
      insert into public.cod_statement_lines (
        import_id, row_index, tracking_number, order_reference,
        carrier_reported_collected_tnd, statement_amount_tnd, carrier_fee_tnd, net_remitted_tnd,
        match_status, note
      ) values (
        v_import_id, v_idx, v_tracking, v_order_ref,
        v_reported, v_stmt_amt, v_fee, v_net,
        'duplicate', 'Duplicate line inside statement'
      );
      continue;
    end if;
    if v_dedup_key <> '|' then
      v_seen_keys := array_append(v_seen_keys, v_dedup_key);
    end if;

    -- Match shipment by tracking_number first, then order_reference
    v_ship := null;
    if v_tracking is not null then
      select * into v_ship
      from public.delivery_shipments
      where lower(coalesce(tracking_number, '')) = lower(v_tracking)
      limit 1
      for update;
    end if;

    if v_ship.id is null and v_order_ref is not null then
      select * into v_ship
      from public.delivery_shipments
      where lower(coalesce(order_reference, '')) = lower(v_order_ref)
      limit 1
      for update;
    end if;

    if v_ship.id is null then
      v_unmatched := v_unmatched + 1;
      insert into public.cod_statement_lines (
        import_id, row_index, tracking_number, order_reference,
        carrier_reported_collected_tnd, statement_amount_tnd, carrier_fee_tnd, net_remitted_tnd,
        match_status, note
      ) values (
        v_import_id, v_idx, v_tracking, v_order_ref,
        v_reported, v_stmt_amt, v_fee, v_net,
        'unmatched', coalesce(v_note, 'No matching shipment found')
      );
      continue;
    end if;

    -- Already fully reconciled shipment cannot be settled twice (V5 §15.3)
    if v_ship.reconciliation_status = 'reconciled' then
      v_duplicates := v_duplicates + 1;
      insert into public.cod_statement_lines (
        import_id, row_index, tracking_number, order_reference,
        carrier_reported_collected_tnd, statement_amount_tnd, carrier_fee_tnd, net_remitted_tnd,
        shipment_id, order_id, expected_cod_due_tnd, match_status, note
      ) values (
        v_import_id, v_idx, v_tracking, v_order_ref,
        v_reported, v_stmt_amt, v_fee, v_net,
        v_ship.id, v_ship.order_id, coalesce(v_ship.cod_amount_tnd, 0), 'duplicate',
        'Shipment already fully reconciled'
      );
      continue;
    end if;

    v_expected_due := round(coalesce(v_ship.cod_amount_tnd, 0), 3);
    v_expected_net := round(greatest(0, v_expected_due - coalesce(v_ship.carrier_fee_tnd, 0) - coalesce(v_ship.carrier_commission_tnd, 0)), 3);
    v_new_reconciled := round(coalesce(v_ship.cod_reconciled_tnd, 0) + v_net, 3);

    -- Check fee mismatch or overpayment vs expected net
    v_variance := round(v_new_reconciled - v_expected_net, 3);

    if abs(v_variance) <= 0.010 then
      -- Exact full match (within 10 millimes rounding tolerance)
      v_match_status := 'matched';
      v_matched := v_matched + 1;
      v_target_collection := 'RECONCILED';
      update public.delivery_shipments
      set
        cod_reconciled_tnd = v_new_reconciled,
        cod_dispute_tnd = 0,
        reconciliation_status = 'reconciled',
        updated_at = now()
      where id = v_ship.id;
    elsif v_new_reconciled > 0 and v_new_reconciled < v_expected_net and abs(v_fee - coalesce(v_ship.carrier_fee_tnd, 0)) <= 0.010 then
      -- Clean partial remittance
      v_match_status := 'partial';
      v_partial := v_partial + 1;
      v_target_collection := 'PARTIALLY_REMITTED';
      update public.delivery_shipments
      set
        cod_reconciled_tnd = v_new_reconciled,
        reconciliation_status = 'partial',
        updated_at = now()
      where id = v_ship.id;
    else
      -- Discrepancy (unexpected fee deduction or amount variance) -> open dispute
      v_match_status := 'disputed';
      v_disputed := v_disputed + 1;
      v_target_collection := 'DISPUTED';
      v_note := coalesce(v_note, format('Variance %s TND (expected net %s, received cumulative %s, fee %s)', v_variance, v_expected_net, v_new_reconciled, v_fee));
      update public.delivery_shipments
      set
        cod_reconciled_tnd = v_new_reconciled,
        cod_dispute_tnd = abs(v_variance),
        reconciliation_status = 'disputed',
        updated_at = now()
      where id = v_ship.id;
    end if;

    insert into public.cod_statement_lines (
      import_id, row_index, tracking_number, order_reference,
      carrier_reported_collected_tnd, statement_amount_tnd, carrier_fee_tnd, net_remitted_tnd,
      shipment_id, order_id, expected_cod_due_tnd, variance_tnd, match_status, note
    ) values (
      v_import_id, v_idx, v_tracking, v_order_ref,
      v_reported, v_stmt_amt, v_fee, v_net,
      v_ship.id, v_ship.order_id, v_expected_due, v_variance, v_match_status, v_note
    );

    -- Sync V5 Collection State on the parent order via central transition service
    if v_ship.order_id is not null then
      select * into v_order from public.orders where id = v_ship.order_id;
      if found and v_order.collection_state = 'NOT_DUE'
         and v_target_collection in ('PARTIALLY_REMITTED', 'DISPUTED') then
        perform public.transition_order_domain_state(
          v_ship.order_id, 'collection', 'COD_DUE',
          'Auto-due from COD statement import ' || _statement_ref, 'cod_statement_import'
        );
        v_order.collection_state := 'COD_DUE';
      end if;
      if found and v_order.collection_state <> v_target_collection
         and v_order.collection_state not in ('RECONCILED', 'REFUNDED') then
        perform public.transition_order_domain_state(
          v_ship.order_id,
          'collection',
          v_target_collection,
          coalesce(v_note, 'COD statement import ' || _statement_ref),
          'cod_statement_import',
          'cod-stmt:' || v_import_id::text || ':' || v_idx::text,
          false,
          jsonb_build_object('import_id', v_import_id, 'net_remitted_tnd', v_net, 'variance_tnd', v_variance)
        );
      end if;
    end if;
  end loop;

  update public.cod_statement_imports
  set
    matched_rows = v_matched,
    partial_rows = v_partial,
    unmatched_rows = v_unmatched,
    disputed_rows = v_disputed,
    duplicate_rows = v_duplicates,
    total_statement_tnd = v_sum_stmt,
    total_fees_tnd = v_sum_fees,
    total_net_received_tnd = v_sum_net,
    status = case
      when v_disputed > 0 or v_unmatched > 0 then 'disputed'
      else 'reconciled'
    end
  where id = v_import_id;

  return jsonb_build_object(
    'ok', true,
    'import_id', v_import_id,
    'total_rows', v_idx,
    'matched_rows', v_matched,
    'partial_rows', v_partial,
    'unmatched_rows', v_unmatched,
    'disputed_rows', v_disputed,
    'duplicate_rows', v_duplicates,
    'total_net_received_tnd', v_sum_net
  );
end;
$$;

revoke all on function public.import_cod_statement(uuid, text, text, text, date, jsonb) from public, anon;
grant execute on function public.import_cod_statement(uuid, text, text, text, date, jsonb) to authenticated;
