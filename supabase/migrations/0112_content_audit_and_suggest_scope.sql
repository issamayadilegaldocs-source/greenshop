-- 0112: Audit & Santé flags published pages that still hold "À renseigner", and search suggestions get
-- their own rate limit so typing does not consume the search allowance.
create or replace function public._trg_audit_runs_content()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cnt integer; v_ent jsonb;
begin
  if new.scope like 'domain:%' and btrim(substring(new.scope from 8)) <> 'Données & conformité' then
    return new;
  end if;
  select count(*)::int, coalesce(jsonb_agg(jsonb_build_object('id', id::text, 'label', slug)), '[]')
  into v_cnt, v_ent
  from public.cms_pages where is_published and content_fr like '%À renseigner%';
  perform public._audit_add(new.id, 'Données & conformité', 'data_pages_incomplete',
    'Pages publiées à compléter', 'صفحات منشورة غير مكتملة', v_cnt, 'NON_CONFIGURE', 'majeur',
    'Pages publiées à compléter : %s.', 'Mentions légales incomplètes visibles par les clients.',
    'Compléter la page dans Marketing & contenu.', v_ent);
  return new;
end $$;
revoke all on function public._trg_audit_runs_content() from public, anon, authenticated;
drop trigger if exists trg_audit_runs_y_content on public.audit_runs;
create trigger trg_audit_runs_y_content after insert on public.audit_runs
  for each row execute function public._trg_audit_runs_content();

create or replace function public.rate_limit_hit(_key text, _max integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if _key is null or length(_key) > 120 or _key !~ '^(ai|error|form|order|otp|search|suggest|track):' then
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
