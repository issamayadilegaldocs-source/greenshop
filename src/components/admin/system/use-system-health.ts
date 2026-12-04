import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getAiSettingsStatus } from "@/lib/ai-settings.functions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type AuditFinding = {
  id: string;
  title_fr: string;
  title_ar: string;
  severity: string;
  recommended_action: string | null;
};

/** null = never recorded, or the role may not read it. */
export type SystemHealth = {
  score: number | null;
  findings: AuditFinding[];
  backup: { status: string; created_at: string } | null;
  failedAutomations: { id: string; workflow_name: string; error_message: string | null }[] | null;
  mfa: { user_id: string; enrolled: boolean }[] | null;
  aiConfigured: boolean | null;
};

export function useSystemHealth(enabled = true) {
  return useQuery({
    queryKey: ["admin", "system-health"],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<SystemHealth> => {
      const since = new Date(Date.now() - 2 * 86400_000).toISOString();
      const [run, backup, failed, mfa, ai] = await Promise.all([
        db
          .from("audit_runs")
          .select("id,score_100")
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        db
          .from("backup_runs")
          .select("status,created_at")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        db
          .from("automation_executions")
          .select("id,workflow_name,error_message")
          .eq("status", "failed")
          .gte("executed_at", since)
          .order("executed_at", { ascending: false })
          .limit(20),
        db.rpc("team_mfa_status"),
        getAiSettingsStatus().catch(() => null),
      ]);
      let findings: AuditFinding[] = [];
      if (run.data) {
        const res = await db
          .from("audit_findings")
          .select("id,title_fr,title_ar,severity,recommended_action")
          .eq("run_id", run.data.id)
          .in("resolution_status", ["open", "assigned", "in_progress"])
          .in("status", ["ERREUR", "A_SURVEILLER"])
          .in("severity", ["critique", "majeur"])
          .order("severity")
          .limit(3);
        findings = res.data ?? [];
      }
      return {
        score: run.data?.score_100 ?? null,
        findings,
        backup: backup.data ?? null,
        failedAutomations: failed.error ? null : (failed.data ?? []),
        mfa: mfa.error || !mfa.data?.length ? null : mfa.data,
        aiConfigured: ai ? ai.hasOpenaiKey || ai.openaiEnvConfigured : null,
      };
    },
  });
}
