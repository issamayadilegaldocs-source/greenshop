-- 0113: searches that returned nothing, to improve the catalogue (cahier des charges §3.4). Only the
-- term and a count are kept; terms that look like an e-mail or a phone number are not stored.
create table if not exists public.search_misses (
  term text primary key,
  hits integer not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table public.search_misses enable row level security;
revoke all on public.search_misses from anon, authenticated;
grant select on public.search_misses to authenticated;
grant all on public.search_misses to service_role;
drop policy if exists search_misses_staff_read on public.search_misses;
create policy search_misses_staff_read on public.search_misses for select to authenticated using (public.is_staff());

create or replace function public.log_search_miss(_q text)
returns void language plpgsql security definer set search_path = public as $$
declare v_term text := lower(btrim(regexp_replace(coalesce(_q, ''), '\s+', ' ', 'g')));
begin
  if length(v_term) < 2 or length(v_term) > 80 or v_term ~ '@' or v_term ~ '(\d[\s.-]?){6,}' then
    return;
  end if;
  update public.search_misses set hits = hits + 1, last_seen = now() where term = v_term;
  -- Anonymous callers can reach this: the table cannot grow without bound.
  if not found and (select count(*) from public.search_misses) < 5000 then
    insert into public.search_misses (term) values (v_term) on conflict (term) do nothing;
  end if;
end $$;
revoke all on function public.log_search_miss(text) from public;
grant execute on function public.log_search_miss(text) to anon, authenticated;
