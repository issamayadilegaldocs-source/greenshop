-- 0121: "prêt à publier" product state (cahier des charges V2 §4.3). The saving function already
-- accepts "pending" (à valider) and "paused" (suspendu) from administrators; add "ready" to that list.
alter type public.product_status add value if not exists 'ready';

do $$
declare
  f record;
  v_old text := '''draft'', ''published'', ''archived'', ''pending'', ''rejected'', ''paused''';
  v_done integer := 0;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and position(v_old in p.prosrc) > 0
  loop
    execute replace(f.def, v_old, v_old || ', ''ready''');
    v_done := v_done + 1;
  end loop;
  if v_done = 0 and not exists (
    select 1 from pg_proc where prosrc like '%''paused'', ''ready''%'
  ) then
    raise exception 'product status list not found';
  end if;
end $$;
