-- 0127: popular searches and their click rate (cahier des charges V2 §6.1). Like search_misses,
-- only the term and counts are kept, and terms that look like an e-mail or a phone are dropped.
create table if not exists public.search_terms (
  term text primary key,
  searches integer not null default 0,
  clicks integer not null default 0,
  last_seen timestamptz not null default now()
);
alter table public.search_terms enable row level security;
revoke all on public.search_terms from anon, authenticated;
grant select on public.search_terms to authenticated;
grant all on public.search_terms to service_role;
drop policy if exists search_terms_staff_read on public.search_terms;
create policy search_terms_staff_read on public.search_terms for select to authenticated using (public.is_staff());

create or replace function public.log_search_term(_q text, _click boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_term text := lower(btrim(regexp_replace(coalesce(_q, ''), '\s+', ' ', 'g')));
begin
  if length(v_term) < 2 or length(v_term) > 80 or v_term ~ '@' or v_term ~ '(\d[\s.-]?){6,}' then
    return;
  end if;
  update public.search_terms
  set searches = searches + case when _click then 0 else 1 end,
      -- A click rate above 100 % would mean nothing.
      clicks = least(clicks + case when _click then 1 else 0 end, searches),
      last_seen = now()
  where term = v_term;
  -- Anonymous callers can reach this: the table cannot grow without bound.
  if not found and not _click and (select count(*) from public.search_terms) < 5000 then
    insert into public.search_terms (term, searches) values (v_term, 1) on conflict (term) do nothing;
  end if;
end $$;
revoke all on function public.log_search_term(text, boolean) from public;
grant execute on function public.log_search_term(text, boolean) to anon, authenticated;
