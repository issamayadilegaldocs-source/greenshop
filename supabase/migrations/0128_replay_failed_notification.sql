-- 0128: replay a failed task without duplicating it (cahier des charges V2 §20.3). The same outbox
-- row goes back in the queue, so its dedupe key still blocks a second copy; a sent one is refused.
create or replace function public.replay_notification(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.has_permission('automations.manage')) then raise exception 'forbidden'; end if;
  update public.notification_outbox
  set status = 'pending', attempts = 0, next_attempt_at = now(), locked_at = null
  where id = _id and status in ('failed', 'dead');
  if not found then raise exception 'invalid_transition'; end if;
  perform public.log_audit_event('automations', 'notification.replayed', 'Envoi en échec relancé', 'notification', _id::text);
end $$;
revoke all on function public.replay_notification(uuid) from public, anon;
grant execute on function public.replay_notification(uuid) to authenticated;
