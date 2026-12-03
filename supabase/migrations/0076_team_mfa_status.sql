-- 0076: let administrators see which team members enrolled a second factor (Système hub).
-- auth.mfa_factors is not readable by clients; this exposes only user_id + a boolean.

create or replace function public.team_mfa_status()
returns table (user_id uuid, enrolled boolean)
language sql
stable
security definer
set search_path = public
as $$
  select t.user_id,
         exists (
           select 1 from auth.mfa_factors f
            where f.user_id = t.user_id and f.status::text = 'verified'
         )
    from (
      select r.user_id from public.user_roles r where r.role::text in ('admin', 'staff')
      union
      select x.user_id from public.user_rbac_roles x
    ) t
   where public.is_admin();
$$;

revoke all on function public.team_mfa_status() from public, anon;
grant execute on function public.team_mfa_status() to authenticated, service_role;
