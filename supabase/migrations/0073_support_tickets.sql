-- 0073: customer service tickets (cahier des charges §9): one thread per request, status,
-- priority, assignee, SLA, FR/AR reply templates, "ticket sans réponse" audit check.
-- The contact form now opens a ticket instead of a fake crm_contacts row.
-- Writes go through SECURITY DEFINER functions; staff read with customers.view / customers.manage.

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  customer_key text,
  full_name text not null,
  phone text,
  email text,
  subject text not null,
  order_ref text,
  order_id uuid references public.orders(id) on delete set null,
  channel text not null default 'web' check (channel in ('web', 'whatsapp', 'phone', 'email', 'instagram', 'facebook', 'store')),
  status text not null default 'open' check (status in ('open', 'pending_customer', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid references auth.users(id) on delete set null,
  first_response_at timestamptz,
  last_customer_message_at timestamptz not null default now(),
  last_staff_reply_at timestamptz,
  due_at timestamptz not null default now() + interval '24 hours',
  resolved_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_support_tickets_status on public.support_tickets(status, due_at);
create index if not exists idx_support_tickets_customer on public.support_tickets(customer_key);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_type text not null check (author_type in ('customer', 'staff', 'internal')),
  author_id uuid references auth.users(id) on delete set null,
  author_email text,
  channel text not null default 'web',
  body text not null check (length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists idx_support_ticket_messages_ticket on public.support_ticket_messages(ticket_id, created_at);

create table if not exists public.support_reply_templates (
  code text primary key,
  title_fr text not null,
  title_ar text not null,
  body_fr text not null,
  body_ar text not null,
  is_active boolean not null default true,
  display_order integer not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.support_reply_templates (code, title_fr, title_ar, body_fr, body_ar, display_order) values
  ('ack', 'Accusé de réception', 'تأكيد الاستلام',
   'Bonjour {name}, nous avons bien reçu votre demande ({reference}). Un conseiller vous répond dans les plus brefs délais. — Maison Noura',
   'مرحباً {name}، تلقينا طلبك ({reference}). سيرد عليك أحد مستشارينا في أقرب الآجال. — Maison Noura', 1),
  ('order_status', 'Suivi de commande', 'متابعة الطلب',
   'Bonjour {name}, votre commande {order} est en cours de traitement. Vous pouvez la suivre sur notre site, rubrique « Suivre ma commande ».',
   'مرحباً {name}، طلبك {order} قيد المعالجة. يمكنك متابعته على موقعنا في قسم « تتبع طلبي ».', 2),
  ('delivery_delay', 'Retard de livraison', 'تأخر التوصيل',
   'Bonjour {name}, nous sommes désolés pour ce retard. Nous avons relancé le transporteur pour votre commande {order} et revenons vers vous sous 24 h.',
   'مرحباً {name}، نعتذر عن هذا التأخير. اتصلنا بشركة التوصيل بخصوص طلبك {order} وسنعود إليك خلال 24 ساعة.', 3),
  ('return_process', 'Procédure de retour', 'إجراءات الإرجاع',
   'Bonjour {name}, vous pouvez retourner un article sous 7 jours depuis « Mes commandes » ou en nous écrivant. Les articles doivent être neufs, avec leur étiquette.',
   'مرحباً {name}، يمكنك إرجاع منتج خلال 7 أيام من « طلباتي » أو بمراسلتنا. يجب أن تكون المنتجات جديدة مع ملصقها.', 4),
  ('resolved', 'Clôture', 'إغلاق الطلب',
   'Bonjour {name}, votre demande {reference} est résolue. N''hésitez pas à nous recontacter si besoin. Merci pour votre confiance.',
   'مرحباً {name}، تمت معالجة طلبك {reference}. لا تتردد في التواصل معنا عند الحاجة. شكراً لثقتك.', 5)
on conflict (code) do nothing;

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.support_reply_templates enable row level security;

drop policy if exists support_tickets_staff_read on public.support_tickets;
create policy support_tickets_staff_read on public.support_tickets for select to authenticated
  using (public.has_permission('customers.view') or public.has_permission('customers.manage'));
drop policy if exists support_ticket_messages_staff_read on public.support_ticket_messages;
create policy support_ticket_messages_staff_read on public.support_ticket_messages for select to authenticated
  using (public.has_permission('customers.view') or public.has_permission('customers.manage'));
drop policy if exists support_reply_templates_read on public.support_reply_templates;
create policy support_reply_templates_read on public.support_reply_templates for select to authenticated
  using (public.is_staff());
drop policy if exists support_reply_templates_manage on public.support_reply_templates;
create policy support_reply_templates_manage on public.support_reply_templates for all to authenticated
  using (public.has_permission('customers.manage')) with check (public.has_permission('customers.manage'));

grant select on public.support_tickets, public.support_ticket_messages to authenticated;
grant select, insert, update, delete on public.support_reply_templates to authenticated;

create or replace function public._support_open_ticket(
  _full_name text, _phone text, _email text, _subject text, _order_ref text, _message text, _channel text
)
returns public.support_tickets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := nullif(btrim(coalesce(_full_name, '')), '');
  v_phone text := nullif(btrim(coalesce(_phone, '')), '');
  v_email text := nullif(btrim(coalesce(_email, '')), '');
  v_order_ref text := nullif(btrim(coalesce(_order_ref, '')), '');
  v_message text := btrim(coalesce(_message, ''));
  v_order_id uuid;
  v_digits text;
  v_t public.support_tickets;
begin
  if v_name is null or length(v_name) < 2 or length(v_name) > 120 then raise exception 'invalid_name'; end if;
  if v_phone is null or length(v_phone) < 8 or length(v_phone) > 30 then raise exception 'invalid_phone'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if length(v_message) < 5 or length(v_message) > 2000 then raise exception 'invalid_message'; end if;

  v_digits := regexp_replace(v_phone, '\D', '', 'g');
  if v_order_ref is not null then
    select id into v_order_id from public.orders
    where reference = upper(v_order_ref) and regexp_replace(phone, '\D', '', 'g') like '%' || right(v_digits, 8);
  end if;

  insert into public.support_tickets (reference, customer_key, full_name, phone, email, subject, order_ref, order_id, channel, created_by)
  values (
    'TKT-' || upper(substr(md5(clock_timestamp()::text || random()::text || v_digits), 1, 6)),
    coalesce(auth.uid()::text, 'phone:' || v_digits),
    v_name, v_phone, v_email,
    left(coalesce(nullif(btrim(coalesce(_subject, '')), ''), 'Demande client'), 200),
    v_order_ref, v_order_id,
    coalesce(nullif(_channel, ''), 'web'),
    case when public.is_staff() then auth.uid() end
  )
  returning * into v_t;

  insert into public.support_ticket_messages (ticket_id, author_type, channel, body)
  values (v_t.id, 'customer', v_t.channel, v_message);
  return v_t;
end;
$$;
revoke all on function public._support_open_ticket(text, text, text, text, text, text, text) from public, anon, authenticated;

-- Contact form: same signature and answer shape as before (MSG- reference kept as TKT-).
create or replace function public.submit_contact_inquiry(
  _full_name text,
  _phone text,
  _email text default null,
  _subject text default 'Demande client',
  _order_ref text default null,
  _message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.support_tickets;
begin
  v_t := public._support_open_ticket(_full_name, _phone, _email, _subject, _order_ref, _message, 'web');
  return jsonb_build_object('ok', true, 'reference', v_t.reference, 'persisted', true);
end;
$$;
revoke all on function public.submit_contact_inquiry(text, text, text, text, text, text) from public;
grant execute on function public.submit_contact_inquiry(text, text, text, text, text, text) to anon, authenticated;

-- Staff intake from phone / WhatsApp / store.
create or replace function public.support_open_ticket(
  _full_name text, _phone text, _email text, _subject text, _order_ref text, _message text, _channel text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.support_tickets;
begin
  if not public.has_permission('customers.manage') then raise exception 'forbidden'; end if;
  v_t := public._support_open_ticket(_full_name, _phone, _email, _subject, _order_ref, _message, _channel);
  return v_t.id;
end;
$$;
revoke all on function public.support_open_ticket(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.support_open_ticket(text, text, text, text, text, text, text) to authenticated;

-- Staff reply (sent to the customer by the agent on the ticket channel) or internal note.
create or replace function public.support_reply(_ticket_id uuid, _body text, _internal boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.support_tickets;
  v_email text;
begin
  if not public.has_permission('customers.manage') then raise exception 'forbidden'; end if;
  select * into v_t from public.support_tickets where id = _ticket_id for update;
  if not found then raise exception 'ticket_not_found'; end if;
  if v_t.status = 'closed' then raise exception 'ticket_closed'; end if;
  select email into v_email from public.profiles where id = auth.uid();

  insert into public.support_ticket_messages (ticket_id, author_type, author_id, author_email, channel, body)
  values (_ticket_id, case when _internal then 'internal' else 'staff' end, auth.uid(), v_email, v_t.channel, btrim(coalesce(_body, '')));

  if not _internal then
    update public.support_tickets
    set first_response_at = coalesce(first_response_at, now()),
        last_staff_reply_at = now(),
        status = case when status = 'open' then 'pending_customer' else status end,
        assigned_to = coalesce(assigned_to, auth.uid()),
        updated_at = now()
    where id = _ticket_id;
  end if;
end;
$$;
revoke all on function public.support_reply(uuid, text, boolean) from public, anon;
grant execute on function public.support_reply(uuid, text, boolean) to authenticated;

-- Customer answer logged by staff (phone / WhatsApp): reopens the ticket.
create or replace function public.support_log_customer_message(_ticket_id uuid, _body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_permission('customers.manage') then raise exception 'forbidden'; end if;
  insert into public.support_ticket_messages (ticket_id, author_type, author_id, channel, body)
  select id, 'customer', auth.uid(), channel, btrim(coalesce(_body, '')) from public.support_tickets where id = _ticket_id;
  if not found then raise exception 'ticket_not_found'; end if;
  update public.support_tickets
  set last_customer_message_at = now(),
      status = case when status in ('pending_customer', 'resolved') then 'open' else status end,
      due_at = case when status in ('pending_customer', 'resolved') then now() + interval '24 hours' else due_at end,
      updated_at = now()
  where id = _ticket_id;
end;
$$;
revoke all on function public.support_log_customer_message(uuid, text) from public, anon;
grant execute on function public.support_log_customer_message(uuid, text) to authenticated;

create or replace function public.support_update_ticket(
  _ticket_id uuid,
  _status text default null,
  _priority text default null,
  _assigned_to uuid default null,
  _unassign boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_permission('customers.manage') then raise exception 'forbidden'; end if;
  update public.support_tickets
  set status = coalesce(_status, status),
      priority = coalesce(_priority, priority),
      assigned_to = case when _unassign then null else coalesce(_assigned_to, assigned_to) end,
      resolved_at = case
        when coalesce(_status, status) in ('resolved', 'closed') then coalesce(resolved_at, now())
        else null end,
      due_at = case
        when _priority = 'urgent' then least(due_at, created_at + interval '4 hours')
        when _priority = 'high' then least(due_at, created_at + interval '12 hours')
        else due_at end,
      updated_at = now()
  where id = _ticket_id;
  if not found then raise exception 'ticket_not_found'; end if;
end;
$$;
revoke all on function public.support_update_ticket(uuid, text, text, uuid, boolean) from public, anon;
grant execute on function public.support_update_ticket(uuid, text, text, uuid, boolean) to authenticated;

-- AUDIT TOTAL: tickets past their deadline without a staff answer (§16.2 CRM & service).
create or replace function public._trg_audit_runs_support()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_only text := case when new.scope like 'domain:%' then nullif(btrim(substring(new.scope from 8)), '') else null end;
  v_cnt integer;
  v_ent jsonb;
begin
  if v_only is not null and v_only <> 'CRM & service' then return new; end if;
  select count(*), coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'label', t.reference)) filter (where t.rn <= 10), '[]')
  into v_cnt, v_ent
  from (
    select id, reference, row_number() over (order by due_at) rn
    from public.support_tickets
    where status = 'open' and due_at < now()
  ) t;
  perform public._audit_add(new.id, 'CRM & service', 'support_tickets_overdue', 'Tickets sans réponse dans les délais', 'تذاكر بدون رد في الآجال',
    v_cnt, 'A_SURVEILLER', 'majeur', '%s ticket(s) ouvert(s) ont dépassé leur délai de réponse.',
    'Client sans réponse : risque d''annulation, d''avis négatif ou de refus de colis.', 'Répondre depuis Service client > Tickets.', v_ent);
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_support() from public, anon, authenticated;

drop trigger if exists trg_audit_runs_support on public.audit_runs;
create trigger trg_audit_runs_support
  after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_support();

-- Move contact-form messages stored as crm_contacts (0039) into tickets, once.
insert into public.support_tickets (reference, customer_key, full_name, phone, email, subject, channel, status, created_at, last_customer_message_at, due_at)
select
  replace(substring(c.notes from '^\[(MSG-[A-Z0-9]+)\]'), 'MSG-', 'TKT-'),
  'phone:' || regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'),
  c.full_name, c.phone, c.email,
  left(coalesce(substring(c.notes from '^\[MSG-[A-Z0-9]+\] (.*?)( \(Cmd: | — )'), 'Demande client'), 200),
  'web', 'open', c.created_at, c.created_at, c.created_at + interval '24 hours'
from public.crm_contacts c
where c.customer_key like 'contact:MSG-%' and c.notes ~ '^\[MSG-[A-Z0-9]+\]'
on conflict (reference) do nothing;

insert into public.support_ticket_messages (ticket_id, author_type, channel, body, created_at)
select t.id, 'customer', 'web', coalesce(nullif(substring(c.notes from ' — (.*)$'), ''), c.notes), c.created_at
from public.crm_contacts c
join public.support_tickets t on t.reference = replace(substring(c.notes from '^\[(MSG-[A-Z0-9]+)\]'), 'MSG-', 'TKT-')
where c.customer_key like 'contact:MSG-%'
  and not exists (select 1 from public.support_ticket_messages m where m.ticket_id = t.id);

update public.crm_contacts set is_archived = true where customer_key like 'contact:MSG-%' and not is_archived;
