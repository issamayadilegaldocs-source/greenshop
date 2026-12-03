-- 0081: customer data rights (cahier des charges §16.2 "demandes de suppression/export", §17).
-- * export_my_data(): a signed-in customer downloads their own data (never costs, internal
--   notes or risk data; guest orders matched only by phone are not included).
-- * request_account_deletion() records a request; an administrator approves it.
-- * Approval anonymizes marketing and account data. Orders, invoices, returns and finance
--   entries are kept unchanged for legal retention. The auth account is not deleted.

create table if not exists public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  user_email text,
  kind text not null check (kind in ('export', 'deletion')),
  status text not null default 'pending' check (status in ('pending', 'done', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid
);
create unique index if not exists uq_data_requests_pending_deletion
  on public.data_requests(user_id) where kind = 'deletion' and status = 'pending';

alter table public.data_requests enable row level security;
revoke all on public.data_requests from anon;
drop policy if exists data_requests_read on public.data_requests;
create policy data_requests_read on public.data_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
grant select on public.data_requests to authenticated;

create or replace function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v jsonb;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  v := jsonb_build_object(
    'exported_at', now(),
    'profile', (select jsonb_build_object('email', email, 'full_name', full_name, 'phone', phone, 'locale', preferred_locale, 'created_at', created_at)
                from public.profiles where id = v_uid),
    'addresses', (select coalesce(jsonb_agg(to_jsonb(a) - 'user_id'), '[]') from public.addresses a where a.user_id = v_uid),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object(
        'reference', o.reference, 'created_at', o.created_at, 'status', o.status, 'payment_status', o.payment_status,
        'customer_name', o.customer_name, 'phone', o.phone, 'email', o.email, 'city', o.city, 'address', o.address,
        'instructions', o.instructions, 'subtotal', o.subtotal, 'discount', o.discount_total,
        'delivery_fee', o.delivery_fee, 'total', o.total,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('product', i.product_name, 'variant', i.variant_label,
                    'quantity', i.quantity, 'unit_price', i.unit_price, 'line_total', i.line_total)), '[]')
                  from public.order_items i where i.order_id = o.id)
      ) order by o.created_at), '[]') from public.orders o where o.user_id = v_uid),
    'returns', (select coalesce(jsonb_agg(jsonb_build_object('reference', r.reference, 'status', r.status, 'reason', r.reason,
        'description', r.description, 'refund_amount', r.refund_amount, 'created_at', r.created_at)), '[]')
      from public.returns r where r.user_id = v_uid),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('rating', r.rating, 'title', r.title, 'comment', r.comment, 'created_at', r.created_at)), '[]')
      from public.reviews r where r.user_id = v_uid),
    'wishlist', (select coalesce(jsonb_agg(jsonb_build_object('product', p.name_fr, 'added_at', w.created_at)), '[]')
      from public.wishlists w join public.products p on p.id = w.product_id where w.user_id = v_uid),
    'support', (select coalesce(jsonb_agg(jsonb_build_object('reference', t.reference, 'subject', t.subject, 'status', t.status,
        'created_at', t.created_at,
        'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', m.author_type, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]')
                     from public.support_ticket_messages m where m.ticket_id = t.id and m.author_type <> 'internal'))), '[]')
      from public.support_tickets t where t.customer_key = v_uid::text),
    'consents', (select to_jsonb(c) - 'customer_key' from public.customer_consents c where c.customer_key = v_uid::text),
    'saved_carts', (select coalesce(jsonb_agg(jsonb_build_object('items', c.items, 'subtotal', c.subtotal_tnd, 'consent', c.marketing_consent, 'updated_at', c.updated_at)), '[]')
      from public.abandoned_carts c where c.user_id = v_uid),
    'loyalty', (select coalesce(jsonb_agg(jsonb_build_object('points', l.points_delta, 'reason', l.reason, 'at', l.created_at)), '[]')
      from public.loyalty_transactions l where l.user_id = v_uid)
  );
  insert into public.data_requests (user_id, user_email, kind, status, processed_at)
  values (v_uid, (select email from public.profiles where id = v_uid), 'export', 'done', now());
  return v;
end;
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

create or replace function public.request_account_deletion(_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'unauthenticated'; end if;
  insert into public.data_requests (user_id, user_email, kind, note)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), 'deletion', left(nullif(btrim(_note), ''), 500))
  on conflict (user_id) where kind = 'deletion' and status = 'pending' do nothing;
end;
$$;
revoke all on function public.request_account_deletion(text) from public, anon;
grant execute on function public.request_account_deletion(text) to authenticated;

create or replace function public.process_deletion_request(_request_id uuid, _approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.data_requests;
  v_email text;
  v_uid uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v_req from public.data_requests where id = _request_id and kind = 'deletion' for update;
  if not found or v_req.status <> 'pending' then raise exception 'request_not_pending'; end if;
  v_uid := v_req.user_id;

  if _approve then
    if exists (select 1 from public.user_roles where user_id = v_uid and role::text in ('admin', 'staff'))
       or exists (select 1 from public.user_rbac_roles where user_id = v_uid) then
      raise exception 'staff_account';
    end if;
    if exists (select 1 from public.orders where user_id = v_uid and archived_at is null
               and status::text not in ('delivered', 'cancelled', 'returned')) then
      raise exception 'customer_has_open_orders';
    end if;
    select email into v_email from public.profiles where id = v_uid;
    delete from public.addresses where user_id = v_uid;
    delete from public.wishlists where user_id = v_uid;
    delete from public.back_in_stock_alerts where user_id = v_uid or lower(email) = lower(v_email);
    delete from public.abandoned_carts where user_id = v_uid or lower(customer_email) = lower(v_email);
    delete from public.newsletter_subscribers where lower(email) = lower(v_email);
    delete from public.crm_contacts where customer_key = v_uid::text;
    delete from public.customer_notes where customer_key = v_uid::text;
    insert into public.customer_consents (customer_key, email_opt_in, sms_opt_in, whatsapp_opt_in)
    values (v_uid::text, false, false, false)
    on conflict (customer_key) do update set email_opt_in = false, sms_opt_in = false, whatsapp_opt_in = false, updated_at = now();
    update public.reviews set author_name = 'Client' where user_id = v_uid;
    update public.profiles set full_name = null, phone = null, email = null where id = v_uid;
    update public.data_requests set user_email = null, note = null where user_id = v_uid;
  end if;

  update public.data_requests
  set status = case when _approve then 'done' else 'rejected' end, processed_at = now(), processed_by = auth.uid()
  where id = _request_id;
  perform public.log_audit_event('privacy', case when _approve then 'deletion.approved' else 'deletion.rejected' end,
    case when _approve then 'Données client anonymisées' else 'Demande de suppression refusée' end,
    'data_request', _request_id::text, '{}'::jsonb);
end;
$$;
revoke all on function public.process_deletion_request(uuid, boolean) from public, anon;
grant execute on function public.process_deletion_request(uuid, boolean) to authenticated;

-- AUDIT TOTAL: deletion requests must be answered within 30 days.
create or replace function public._trg_audit_runs_privacy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cnt integer;
begin
  if new.scope like 'domain:%' and new.scope <> 'domain:Données & conformité' then return new; end if;
  select count(*) into v_cnt from public.data_requests
  where kind = 'deletion' and status = 'pending' and created_at < now() - interval '30 days';
  perform public._audit_add(new.id, 'Données & conformité', 'data_deletion_overdue', 'Demandes de suppression en retard (> 30 j)', 'طلبات حذف متأخرة',
    v_cnt, 'ERREUR', 'majeur', '%s demande(s) de suppression sans réponse depuis plus de 30 jours.',
    'Droits du client non respectés.', 'Traiter les demandes dans Service client.');
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_privacy() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_privacy on public.audit_runs;
create trigger trg_audit_runs_privacy
  after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_privacy();
