import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  History,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type ConflictRow = {
  trigger_event: string;
  priority: number;
  conflicting_slugs: string[];
};

type WorkflowGovRow = {
  id: string;
  slug: string;
  name_fr: string;
  trigger_event: string;
  priority: number;
  version: number;
  is_active: boolean;
  schedule_window: { start_hour?: number; end_hour?: number; tz?: string } | null;
};

type VersionRow = {
  id: string;
  workflow_id: string;
  version: number;
  priority: number;
  saved_at: string;
};

type DeadLetterRow = {
  id: string;
  trigger_event: string;
  correlation_id: string;
  error_message: string;
  attempt_count: number;
  max_attempts: number;
  next_retry_at: string;
  status: "pending" | "retrying" | "resolved" | "discarded";
  created_at: string;
};

export function BreGovernancePanel() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [priorityDrafts, setPriorityDrafts] = useState<Record<string, string>>({});

  const conflictsQ = useQuery({
    queryKey: ["bre", "conflicts"],
    queryFn: async () => {
      const { data, error } = await db.rpc("detect_automation_conflicts");
      if (error) throw error;
      return (data ?? []) as ConflictRow[];
    },
  });

  const workflowsQ = useQuery({
    queryKey: ["bre", "workflows-gov"],
    queryFn: async () => {
      const { data, error } = await db
        .from("automation_workflows")
        .select("id, slug, name_fr, trigger_event, priority, version, is_active, schedule_window")
        .order("trigger_event")
        .order("priority");
      if (error) throw error;
      return (data ?? []) as WorkflowGovRow[];
    },
  });

  const versionsQ = useQuery({
    queryKey: ["bre", "versions", selectedWorkflowId],
    enabled: !!selectedWorkflowId,
    queryFn: async () => {
      const { data, error } = await db
        .from("automation_workflow_versions")
        .select("id, workflow_id, version, priority, saved_at")
        .eq("workflow_id", selectedWorkflowId!)
        .order("version", { ascending: false })
        .limit(15);
      if (error) throw error;
      return (data ?? []) as VersionRow[];
    },
  });

  const deadLettersQ = useQuery({
    queryKey: ["bre", "dead-letters"],
    queryFn: async () => {
      const { data, error } = await db
        .from("automation_dead_letters")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as DeadLetterRow[];
    },
  });

  const updatePriorityMut = useMutation({
    mutationFn: async (vars: { id: string; priority: number }) => {
      const { error } = await db
        .from("automation_workflows")
        .update({ priority: vars.priority })
        .eq("id", vars.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Priorité mise à jour.", "تم تحديث الأولوية."));
      qc.invalidateQueries({ queryKey: ["bre"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rollbackMut = useMutation({
    mutationFn: async (vars: { workflowId: string; targetVersion: number }) => {
      const { data, error } = await db.rpc("rollback_automation_workflow", {
        _workflow_id: vars.workflowId,
        _target_version: vars.targetVersion,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success(tr("Version restaurée avec succès.", "تمت استعادة النسخة بنجاح."));
      qc.invalidateQueries({ queryKey: ["bre"] });
      qc.invalidateQueries({ queryKey: ["automations"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const retryDlqMut = useMutation({
    mutationFn: async (vars: { id: string; resolve: boolean }) => {
      const { data, error } = await db.rpc("retry_automation_dead_letter", {
        _dead_letter_id: vars.id,
        _mark_resolved: vars.resolve,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success(tr("File d'échec mise à jour.", "تم تحديث قائمة الأخطاء."));
      qc.invalidateQueries({ queryKey: ["bre", "dead-letters"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const conflicts = conflictsQ.data ?? [];
  const deadLetters = deadLettersQ.data ?? [];

  return (
    <div className="space-y-4">
      {conflicts.length > 0 ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-2">
          <div className="font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            {tr(
              `${conflicts.length} conflit(s) de priorité détecté(s) sur les règles actives`,
              `تم اكتشاف ${conflicts.length} تعارض في الأولوية بين القواعد النشطة`,
            )}
          </div>
          {conflicts.map((c, idx) => (
            <div key={idx} className="text-xs font-mono">
              {c.trigger_event} (priorité {c.priority}) → {c.conflicting_slugs.join(", ")}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {tr(
            "Aucun conflit de priorité entre les règles actives.",
            "لا يوجد تعارض أولوية بين القواعد النشطة.",
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <History className="h-4 w-4" />
              {tr("Priorités, versions & rollback (V5 §20)", "الأولويات والإصدارات والاستعادة")}
            </CardTitle>
            <CardDescription className="text-xs">
              {tr(
                "Ajustez la priorité d'exécution (1 = plus prioritaire) et restaurez une version précédente.",
                "عدّل أولوية التنفيذ واستعد إصداراً سابقاً.",
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {(workflowsQ.data ?? []).map((wf) => (
              <div
                key={wf.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{wf.name_fr}</div>
                  <div className="text-muted-foreground font-mono">
                    {wf.trigger_event} · v{wf.version}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={1000}
                    className="h-7 w-16 text-xs font-mono"
                    value={priorityDrafts[wf.id] ?? String(wf.priority)}
                    onChange={(e) => setPriorityDrafts((d) => ({ ...d, [wf.id]: e.target.value }))}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={updatePriorityMut.isPending}
                    onClick={() =>
                      updatePriorityMut.mutate({
                        id: wf.id,
                        priority: Math.max(1, Number(priorityDrafts[wf.id] ?? wf.priority) || 100),
                      })
                    }
                  >
                    {tr("OK", "حفظ")}
                  </Button>
                  <Button
                    size="sm"
                    variant={selectedWorkflowId === wf.id ? "default" : "ghost"}
                    className="h-7 text-xs"
                    onClick={() => setSelectedWorkflowId((cur) => (cur === wf.id ? null : wf.id))}
                  >
                    <History className="h-3.5 w-3.5 me-1" />
                    {tr("Versions", "النسخ")}
                  </Button>
                </div>
              </div>
            ))}

            {selectedWorkflowId && (
              <div className="mt-3 rounded-lg border bg-muted/30 p-3 space-y-2">
                <div className="text-xs font-semibold">
                  {tr("Historique des versions", "سجل الإصدارات")}
                </div>
                {(versionsQ.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {tr("Aucune version archivée.", "لا توجد نسخ محفوظة.")}
                  </p>
                ) : (
                  (versionsQ.data ?? []).map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 text-xs border-b last:border-0 pb-1.5"
                    >
                      <span className="font-mono">
                        v{v.version} · prio {v.priority} · {formatDate(v.saved_at, locale)}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px]"
                        disabled={rollbackMut.isPending}
                        onClick={() =>
                          rollbackMut.mutate({
                            workflowId: v.workflow_id,
                            targetVersion: v.version,
                          })
                        }
                      >
                        <RotateCcw className="h-3 w-3 me-1" />
                        {tr("Restaurer", "استعادة")}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" />
              {tr("File Dead-Letter & Backoff (V5 §20)", "قائمة الأخطاء وإعادة المحاولة")}
            </CardTitle>
            <CardDescription className="text-xs">
              {tr(
                "Exécutions échouées avec reprise contrôlée et délai exponentiel.",
                "التنفيذات الفاشلة مع إعادة المحاولة المحكومة.",
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {deadLetters.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                {tr("Aucune erreur en file dead-letter.", "لا توجد أخطاء في القائمة.")}
              </p>
            ) : (
              deadLetters.map((dl) => (
                <div key={dl.id} className="rounded-lg border p-2.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium">{dl.trigger_event}</span>
                    <Badge
                      variant={
                        dl.status === "resolved"
                          ? "secondary"
                          : dl.status === "discarded"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {dl.status} ({dl.attempt_count}/{dl.max_attempts})
                    </Badge>
                  </div>
                  <p className="text-muted-foreground break-all">{dl.error_message}</p>
                  {dl.status !== "resolved" && dl.status !== "discarded" && (
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        disabled={retryDlqMut.isPending}
                        onClick={() => retryDlqMut.mutate({ id: dl.id, resolve: false })}
                      >
                        <RefreshCw className="h-3 w-3 me-1" />
                        {tr("Relancer (backoff)", "إعادة المحاولة")}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-7 text-xs"
                        disabled={retryDlqMut.isPending}
                        onClick={() => retryDlqMut.mutate({ id: dl.id, resolve: true })}
                      >
                        <CheckCircle2 className="h-3 w-3 me-1" />
                        {tr("Marquer résolu", "تحديد كمحلول")}
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
