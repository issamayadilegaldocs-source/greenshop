-- 0137: how often a recommendation block is shown and clicked (cahier des charges V2 §6.3). Daily
-- totals only, no visitor kept; the fixed block names bound the table.
create table if not exists public.recommendation_stats (
  day date not null default (now() at time zone 'Africa/Tunis')::date,
  block text not null check (block in ('also_like')),
  shown integer not null default 0,
  clicks integer not null default 0 check (clicks <= shown),
  primary key (day, block)
);
alter table public.recommendation_stats enable row level security;
revoke all on public.recommendation_stats from anon, authenticated;
grant select on public.recommendation_stats to authenticated;
grant all on public.recommendation_stats to service_role;
create policy "Staff read recommendation stats" on public.recommendation_stats
  for select to authenticated using (public.is_staff());

create or replace function public.log_recommendation(_block text, _click boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Africa/Tunis')::date;
begin
  if _block is distinct from 'also_like' then return; end if;
  if _click then
    update public.recommendation_stats set clicks = least(clicks + 1, shown)
     where day = v_day and block = _block;
  else
    insert into public.recommendation_stats(day, block, shown) values (v_day, _block, 1)
    on conflict (day, block) do update set shown = public.recommendation_stats.shown + 1;
  end if;
end $$;
revoke all on function public.log_recommendation(text, boolean) from public;
grant execute on function public.log_recommendation(text, boolean) to anon, authenticated;
