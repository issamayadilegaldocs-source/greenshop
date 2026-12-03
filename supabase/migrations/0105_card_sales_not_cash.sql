-- 0105: counter card sales are not cash (cahier des charges §8.3). New card sales are booked as
-- card_collected, and their refunds as card_refund. Existing entries are left unchanged, so a refund of
-- a card sale booked before this file stays a plain refund.
alter type public.finance_entry_type add value if not exists 'card_collected';
alter type public.finance_entry_type add value if not exists 'card_refund';

create or replace function public._finance_card_entries()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.entry_type::text = 'cash_collected' and exists (
    select 1 from public.orders where id = new.order_id and payment_method = 'pos_card'
  ) then
    new.entry_type := 'card_collected';
  elsif new.entry_type::text = 'refund' and exists (
    select 1 from public.finance_entries where order_id = new.order_id and entry_type::text = 'card_collected'
  ) then
    new.entry_type := 'card_refund';
  end if;
  return new;
end $$;
revoke all on function public._finance_card_entries() from public, anon, authenticated;
drop trigger if exists trg_finance_card_entries on public.finance_entries;
create trigger trg_finance_card_entries before insert on public.finance_entries
  for each row execute function public._finance_card_entries();
