-- Fixed-window rate limiter for public endpoints (AI assistant, visual search, newsletter, contact).
-- Callers pass a key such as 'ai:<ip>'; the function returns false once the window quota is spent.

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);

alter table public.rate_limits enable row level security;
-- No policies and no grants: only the SECURITY DEFINER function below touches the table.
revoke all on table public.rate_limits from anon, authenticated;

create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|form):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

  -- Opportunistic cleanup of stale windows.
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limits as r (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update
    set hits = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then 1
          else r.hits + 1
        end,
        window_start = case
          when r.window_start < now() - make_interval(secs => _window_seconds) then now()
          else r.window_start
        end
  returning hits into v_hits;

  return v_hits <= _max;
end;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated;
