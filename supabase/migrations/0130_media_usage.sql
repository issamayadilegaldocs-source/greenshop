-- 0130: where each media file is used (cahier des charges V2 §5.5). Every text and JSON column of
-- the public schema is searched, so a new column holding an image link is covered without a list.
-- Journals are skipped: a past mention is not a use.
-- ponytail: one scan per column, fine for a few thousand rows; index references if the catalogue grows.
create or replace function public.media_usage(_paths text[])
returns table (path text, location text)
language plpgsql stable security definer set search_path = public as $$
declare c record;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(array_length(_paths, 1), 0) > 200 then raise exception 'too_many_paths'; end if;
  for c in
    select col.table_name, col.column_name
      from information_schema.columns col
      join information_schema.tables t using (table_schema, table_name)
     where col.table_schema = 'public' and t.table_type = 'BASE TABLE'
       and col.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')
       and col.table_name !~ '(log|audit|journal|history)'
  loop
    return query execute format(
      'select p, %L::text from unnest($1) p where exists (select 1 from public.%I t where strpos(t.%I::text, p) > 0)',
      c.table_name || '.' || c.column_name, c.table_name, c.column_name
    ) using _paths;
  end loop;
end $$;
revoke all on function public.media_usage(text[]) from public, anon;
grant execute on function public.media_usage(text[]) to authenticated;
