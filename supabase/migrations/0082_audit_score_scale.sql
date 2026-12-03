-- 0082: with about a hundred checks the linear penalty of 0071 reached 0 on ordinary findings.
-- Each severity now has a ceiling, so the score still moves when anomalies are fixed.
-- Earlier runs keep their old score and are not comparable.

create or replace function public._trg_audit_runs_score()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_crit int; v_maj int; v_min int; v_ok int; v_untested int;
begin
  if new.finished_at is null then
    return new;
  end if;
  select
    count(*) filter (where severity = 'critique' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'majeur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where severity = 'mineur' and status in ('ERREUR', 'A_SURVEILLER')),
    count(*) filter (where status = 'OK'),
    count(*) filter (where status in ('NON_TESTE', 'NON_CONFIGURE'))
  into v_crit, v_maj, v_min, v_ok, v_untested
  from public.audit_findings
  where run_id = new.id;

  new.score_100 := greatest(0, least(100,
    100 - least(60, v_crit * 20) - least(25, v_maj * 5) - least(10, v_min) - least(5, v_untested)));
  new.summary := coalesce(new.summary, '{}'::jsonb) || jsonb_build_object(
    'critique', v_crit, 'majeur', v_maj, 'mineur', v_min, 'ok', v_ok, 'untested', v_untested);
  new.methodology :=
    'Score = 100 − 20 par anomalie critique (max 60) − 5 par majeure (max 25) − 1 par mineure (max 10) − 1 par contrôle NON TESTÉ / NON CONFIGURÉ (max 5). '
    || 'Limites : seuls les contrôles automatiques listés sont vérifiés ; sécurité, conformité juridique/fiscale, paiement réel, '
    || 'restauration de sauvegarde et tests de charge exigent une validation humaine (contrôles manuels). '
    || 'Un score élevé ne signifie jamais « tout est sécurisé » ou « tout est conforme ».';
  return new;
end;
$$;
revoke all on function public._trg_audit_runs_score() from public, anon, authenticated;
