-- 0129: maintenance mode (cahier des charges V2 §18). The catalogue stays visible with a message
-- and new orders are refused in the database; staff can still record orders. Off by default.
alter table public.store_settings
  add column if not exists maintenance_mode boolean not null default false,
  add column if not exists maintenance_message_fr text check (length(maintenance_message_fr) <= 300),
  add column if not exists maintenance_message_ar text check (length(maintenance_message_ar) <= 300);

create or replace function public.trg_orders_maintenance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() and exists (select 1 from public.store_settings where maintenance_mode) then
    raise exception 'maintenance_mode';
  end if;
  return new;
end $$;
revoke all on function public.trg_orders_maintenance() from public, anon, authenticated;
drop trigger if exists trg_orders_maintenance on public.orders;
create trigger trg_orders_maintenance before insert on public.orders
  for each row execute function public.trg_orders_maintenance();
