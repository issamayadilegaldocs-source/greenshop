-- 0109: accept the 'search' and 'error' rate limit scopes. Unknown scopes are refused, so every search
-- failed after 0108's deployment, and client error reports were always throttled.
create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|error|form|order|otp|search|track):' then
    return false;
  end if;
  if _max < 1 or _window_seconds < 1 then
    return false;
  end if;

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
