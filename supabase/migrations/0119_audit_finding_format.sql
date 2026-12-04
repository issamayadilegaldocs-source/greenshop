-- 0119: audit findings follow the V2 format (§22.2): five severities, six statuses, a recorded
-- verification, and a follow-up that survives the next run of the same check.
alter table public.audit_findings drop constraint if exists audit_findings_severity_check;
alter table public.audit_findings add constraint audit_findings_severity_check
  check (severity in ('critique', 'majeur', 'moyen', 'mineur', 'information'));
alter table public.audit_findings drop constraint if exists audit_findings_resolution_status_check;
alter table public.audit_findings add constraint audit_findings_resolution_status_check
  check (resolution_status in ('open', 'assigned', 'in_progress', 'resolved', 'verified', 'accepted'));

alter table public.audit_findings
  add column if not exists verification_note text,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users(id) on delete set null;
alter table public.audit_findings drop constraint if exists audit_findings_verified_note_check;
alter table public.audit_findings add constraint audit_findings_verified_note_check
  check (resolution_status <> 'verified' or length(btrim(coalesce(verification_note, ''))) >= 2);

create index if not exists idx_audit_findings_check on public.audit_findings(check_key, created_at desc);

create or replace function public.trg_audit_finding_follow_up()
returns trigger language plpgsql security definer set search_path = public as $$
declare p public.audit_findings;
begin
  if tg_op = 'INSERT' then
    if new.status = 'OK' then return new; end if;
    select * into p from public.audit_findings
    where check_key = new.check_key and run_id <> new.run_id
    order by created_at desc limit 1;
    -- A problem marked fixed or verified that shows up again starts over as new.
    if found and p.status <> 'OK' and p.resolution_status not in ('resolved', 'verified') then
      new.resolution_status := p.resolution_status;
      new.assigned_to := p.assigned_to;
      new.due_date := p.due_date;
    end if;
    return new;
  end if;
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
     and new.resolution_status = 'open' then
    new.resolution_status := 'assigned';
  end if;
  if new.resolution_status = 'verified' and old.resolution_status <> 'verified' then
    new.verified_at := now();
    new.verified_by := auth.uid();
  elsif new.resolution_status <> 'verified' then
    new.verified_at := null;
    new.verified_by := null;
  end if;
  return new;
end $$;
revoke all on function public.trg_audit_finding_follow_up() from public, anon, authenticated;
drop trigger if exists trg_audit_finding_follow_up on public.audit_findings;
create trigger trg_audit_finding_follow_up before insert or update on public.audit_findings
  for each row execute function public.trg_audit_finding_follow_up();
