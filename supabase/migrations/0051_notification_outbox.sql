-- Plan 2 / Lot 1.5 — transactional notifications through an outbox.
-- Order creation and important status changes enqueue one row per channel (email / sms / whatsapp).
-- A worker (cron) claims rows with SKIP LOCKED, retries with backoff, and the unique dedupe_key
-- guarantees the same event is never queued (so never sent) twice.

alter table public.store_settings
  add column if not exists notify_channels text[] not null default array['email', 'sms']::text[];

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  event text not null,
  recipient text not null,
  order_id uuid references public.orders(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed', 'dead')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_outbox_due on public.notification_outbox (status, next_attempt_at);
create index if not exists idx_outbox_order on public.notification_outbox (order_id);

alter table public.notification_outbox enable row level security;
revoke all on table public.notification_outbox from anon, authenticated;
grant select on table public.notification_outbox to authenticated;
grant all on table public.notification_outbox to service_role;
create policy "Staff read notification outbox" on public.notification_outbox
  for select to authenticated using (public.is_staff());

-- Internal: queue an event on every enabled channel that has a recipient. Idempotent per (event, order, channel).
create or replace function public._enqueue_order_notification(_order_id uuid, _event text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders;
  s public.store_settings;
  ch text;
  v_recipient text;
begin
  select * into o from public.orders where id = _order_id;
  if not found then return; end if;
  select * into s from public.store_settings where id;
  foreach ch in array coalesce(s.notify_channels, array['email']::text[]) loop
    v_recipient := case ch when 'email' then nullif(btrim(coalesce(o.email, '')), '') else o.phone end;
    continue when v_recipient is null;
    insert into public.notification_outbox (channel, event, recipient, order_id, payload, dedupe_key)
    values (
      ch, _event, v_recipient, o.id,
      jsonb_build_object(
        'reference', o.reference, 'customer_name', o.customer_name, 'total', o.total,
        'status', o.status, 'payment_method', o.payment_method
      ),
      _event || ':' || o.id::text || ':' || ch
    )
    on conflict (dedupe_key) do nothing;
  end loop;
end;
$$;
revoke all on function public._enqueue_order_notification(uuid, text) from public, anon, authenticated;

create or replace function public._trg_order_created_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only online orders (stock reserved at creation); POS sales are consumed immediately and not notified.
  -- Totals are written just after the insert, so the worker re-reads the order when it sends.
  if new.stock_state = 'reserved' then
    perform public._enqueue_order_notification(new.id, 'order_created');
  end if;
  return new;
end;
$$;

create or replace function public._trg_order_status_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status and new.status::text in ('confirmed', 'shipped', 'delivered', 'cancelled') then
    perform public._enqueue_order_notification(new.id, 'status_' || new.status::text);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_created_notify on public.orders;
create trigger trg_order_created_notify after insert on public.orders
  for each row execute function public._trg_order_created_notify();
drop trigger if exists trg_order_status_notify on public.orders;
create trigger trg_order_status_notify after update of status on public.orders
  for each row execute function public._trg_order_status_notify();

-- Worker API (service role only).
create or replace function public.claim_notifications(_limit integer default 20)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select id from public.notification_outbox
     where (status in ('pending', 'failed') and next_attempt_at <= now())
        or (status = 'processing' and locked_at < now() - interval '10 minutes')
     order by next_attempt_at
     limit greatest(1, least(_limit, 100))
     for update skip locked
  )
  update public.notification_outbox n
     set status = 'processing', locked_at = now(), attempts = n.attempts + 1
    from due
   where n.id = due.id
  returning n.*;
end;
$$;
revoke all on function public.claim_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_notifications(integer) to service_role;

create or replace function public.complete_notification(_id uuid, _ok boolean, _error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notification_outbox;
begin
  select * into n from public.notification_outbox where id = _id for update;
  if not found or n.status = 'sent' then return; end if;
  if _ok then
    update public.notification_outbox
       set status = 'sent', sent_at = now(), locked_at = null, last_error = null where id = _id;
  elsif n.attempts >= 5 then
    update public.notification_outbox
       set status = 'dead', locked_at = null, last_error = left(coalesce(_error, 'error'), 500) where id = _id;
  else
    -- 2, 4, 8, 16 minutes
    update public.notification_outbox
       set status = 'failed', locked_at = null, last_error = left(coalesce(_error, 'error'), 500),
           next_attempt_at = now() + make_interval(mins => power(2, n.attempts)::int)
     where id = _id;
  end if;
end;
$$;
revoke all on function public.complete_notification(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.complete_notification(uuid, boolean, text) to service_role;
