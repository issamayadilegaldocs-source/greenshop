-- 0108: an administrator can sign a staff member out of every device (cahier des charges §13.3).
-- Refresh tokens go with the sessions; an access token already issued stays valid until it expires.
create or replace function public.admin_revoke_sessions(_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if _user_id = auth.uid() then raise exception 'cannot_revoke_self'; end if;
  delete from auth.sessions where user_id = _user_id;
  get diagnostics v_count = row_count;
  perform public.log_audit_event('security', 'sessions.revoked',
    format('Déconnexion de tous les appareils (%s session(s))', v_count), 'user', _user_id::text);
  return v_count;
end $$;
revoke all on function public.admin_revoke_sessions(uuid) from public, anon;
grant execute on function public.admin_revoke_sessions(uuid) to authenticated;
