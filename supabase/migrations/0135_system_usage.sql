-- 0135: database and file volume, to watch the hosting plan's quotas (cahier des charges V2 §17).
create or replace function public.system_usage()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_bytes bigint; v_files bigint;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select coalesce(sum((to_jsonb(o) -> 'metadata' ->> 'size')::bigint), 0), count(*)
    into v_bytes, v_files from storage.objects o;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'storage_bytes', v_bytes, 'files', v_files);
end $$;
revoke all on function public.system_usage() from public, anon;
grant execute on function public.system_usage() to authenticated;
