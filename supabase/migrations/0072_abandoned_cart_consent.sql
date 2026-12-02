-- 0072: abandoned-cart reminders only with explicit marketing consent (cahier des charges §9, §10, §17).
-- * abandoned_carts.marketing_consent (default false): set only from an unchecked-by-default box.
-- * upsert_abandoned_cart gains _marketing_consent; the old 6-argument call records no consent.
-- * customer_consents defaults to opt-out for new rows (consent must be given, not assumed).
-- * abandoned_carts_due_for_reminder(): the only list the reminder job may email.

alter table public.abandoned_carts
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists consent_at timestamptz;

alter table public.customer_consents
  alter column email_opt_in set default false,
  alter column sms_opt_in set default false,
  alter column whatsapp_opt_in set default false;

create or replace function public.upsert_abandoned_cart(
  _session_key text,
  _customer_name text,
  _customer_phone text,
  _customer_email text,
  _items jsonb,
  _subtotal_tnd numeric,
  _marketing_consent boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if nullif(btrim(coalesce(_session_key, '')), '') is null then
    return;
  end if;
  insert into public.abandoned_carts (
    session_key, user_id, customer_name, customer_phone, customer_email, items, subtotal_tnd, status,
    marketing_consent, consent_at, updated_at
  )
  values (
    btrim(_session_key), auth.uid(), nullif(btrim(coalesce(_customer_name, '')), ''),
    nullif(btrim(coalesce(_customer_phone, '')), ''), nullif(btrim(coalesce(_customer_email, '')), ''),
    coalesce(_items, '[]'::jsonb), greatest(0, round(coalesce(_subtotal_tnd, 0), 3)), 'abandoned',
    coalesce(_marketing_consent, false), case when _marketing_consent then now() end, now()
  )
  on conflict (session_key) do update
    set customer_name = coalesce(excluded.customer_name, public.abandoned_carts.customer_name),
        customer_phone = coalesce(excluded.customer_phone, public.abandoned_carts.customer_phone),
        customer_email = coalesce(excluded.customer_email, public.abandoned_carts.customer_email),
        items = excluded.items,
        subtotal_tnd = excluded.subtotal_tnd,
        -- The latest answer wins: unticking the box withdraws consent.
        marketing_consent = excluded.marketing_consent,
        consent_at = case when excluded.marketing_consent then coalesce(public.abandoned_carts.consent_at, now()) end,
        updated_at = now();
end;
$$;
revoke all on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric, boolean) from public;
grant execute on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric, boolean) to anon, authenticated;

create or replace function public.upsert_abandoned_cart(
  _session_key text,
  _customer_name text,
  _customer_phone text,
  _customer_email text,
  _items jsonb,
  _subtotal_tnd numeric
)
returns void
language sql
security definer
set search_path = public
as $$
  select public.upsert_abandoned_cart(_session_key, _customer_name, _customer_phone, _customer_email, _items, _subtotal_tnd, false);
$$;
revoke all on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric) from public;
grant execute on function public.upsert_abandoned_cart(text, text, text, text, jsonb, numeric) to anon, authenticated;

-- Carts that may receive an e-mail reminder: consent on the cart, no opt-out on the customer
-- record (CRM key = user id or 'phone:<digits>'), one reminder only.
create or replace function public.abandoned_carts_due_for_reminder(_limit integer default 20)
returns setof public.abandoned_carts
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.abandoned_carts c
  where c.status = 'abandoned'
    and c.marketing_consent
    and c.customer_email is not null
    and c.reminder_count = 0
    and c.updated_at < now() - interval '24 hours'
    and not exists (
      select 1 from public.customer_consents cc
      where cc.email_opt_in = false
        and cc.customer_key in (
          c.user_id::text,
          'phone:' || regexp_replace(coalesce(c.customer_phone, ''), '\D', '', 'g')
        )
    )
  order by c.updated_at
  limit greatest(1, least(coalesce(_limit, 20), 200));
$$;
revoke all on function public.abandoned_carts_due_for_reminder(integer) from public, anon, authenticated;
grant execute on function public.abandoned_carts_due_for_reminder(integer) to service_role;
