-- 0126: support quality (cahier des charges V2 §12.2): category, reopenings and customer
-- satisfaction. Response deadlines, priority and assignment already exist (0073).
alter table public.support_tickets
  add column if not exists category text
    check (category in ('order', 'delivery', 'return', 'product', 'payment', 'other')),
  add column if not exists reopened_count integer not null default 0,
  add column if not exists satisfaction smallint check (satisfaction between 1 and 5),
  add column if not exists satisfaction_at timestamptz;

create or replace function public.trg_support_reopen()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status in ('resolved', 'closed') and new.status in ('open', 'pending_customer') then
    new.reopened_count := old.reopened_count + 1;
  end if;
  return new;
end $$;
drop trigger if exists trg_support_reopen on public.support_tickets;
create trigger trg_support_reopen before update of status on public.support_tickets
  for each row execute function public.trg_support_reopen();

create or replace function public.set_ticket_category(_ticket_id uuid, _category text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('customers.manage') then raise exception 'forbidden'; end if;
  update public.support_tickets set category = nullif(_category, ''), updated_at = now() where id = _ticket_id;
end $$;
revoke all on function public.set_ticket_category(uuid, text) from public, anon;
grant execute on function public.set_ticket_category(uuid, text) to authenticated;

-- The customer proves ownership with the ticket reference and the phone number; one rating only.
create or replace function public.rate_support_ticket(_reference text, _phone text, _rating integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
begin
  if _rating is null or _rating < 1 or _rating > 5 then raise exception 'invalid_rating'; end if;
  if length(v_digits) < 8 then return false; end if;
  update public.support_tickets set satisfaction = _rating, satisfaction_at = now()
  where reference = upper(btrim(coalesce(_reference, '')))
    and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 8) = right(v_digits, 8)
    and status in ('resolved', 'closed') and satisfaction is null;
  return found;
end $$;
revoke all on function public.rate_support_ticket(text, text, integer) from public;
grant execute on function public.rate_support_ticket(text, text, integer) to anon, authenticated;

insert into public.support_reply_templates (code, title_fr, title_ar, body_fr, body_ar, display_order) values
  ('satisfaction', 'Demande de satisfaction', 'طلب تقييم',
   'Bonjour {name}, votre demande {reference} est résolue. Donnez-nous votre avis sur notre site, page /avis-service, avec cette référence et votre téléphone.',
   'مرحباً {name}، تمت معالجة طلبك {reference}. قيّم خدمتنا على موقعنا في الصفحة /avis-service بهذا المرجع ورقم هاتفك.', 6)
on conflict (code) do nothing;
