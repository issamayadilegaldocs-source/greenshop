import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/audit-total")({
  head: () => ({
    meta: [{ title: "AUDIT TOTAL — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AuditTotalPage,
});

type AuditStatus = "OK" | "A_SURVEILLER" | "ERREUR" | "NON_TESTE" | "NON_CONFIGURE";
type AuditSeverity = "critique" | "majeur" | "mineur" | "information";
type ResolutionStatus = "open" | "in_progress" | "resolved" | "accepted";

type AuditRun = {
  id: string;
  actor_email: string | null;
  scope: string;
  app_version: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number;
  score_100: number;
  methodology: string;
  summary: {
    critique?: number;
    majeur?: number;
    mineur?: number;
    ok?: number;
    untested?: number;
  };
};

type AuditFinding = {
  id: string;
  run_id: string;
  domain: string;
  check_key: string;
  title_fr: string;
  title_ar: string;
  status: AuditStatus;
  severity: AuditSeverity;
  description_fr: string;
  description_ar: string;
  impact_fr: string | null;
  recommended_action: string | null;
  evidence: Record<string, unknown>;
  assigned_to: string | null;
  due_date: string | null;
  resolution_status: ResolutionStatus;
};

const STATUS_META: Record<AuditStatus, { fr: string; ar: string; cls: string }> = {
  OK: { fr: "OK", ar: "سليم", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  A_SURVEILLER: {
    fr: "À SURVEILLER",
    ar: "للمتابعة",
    cls: "border-amber-200 bg-amber-50 text-amber-800",
  },
  ERREUR: { fr: "ERREUR", ar: "خطأ", cls: "border-red-200 bg-red-50 text-red-700" },
  NON_TESTE: {
    fr: "NON TESTÉ",
    ar: "غير مختبر",
    cls: "border-slate-200 bg-slate-100 text-slate-700",
  },
  NON_CONFIGURE: {
    fr: "NON CONFIGURÉ",
    ar: "غير مهيأ",
    cls: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

const SEVERITY_META: Record<AuditSeverity, { fr: string; ar: string; cls: string }> = {
  critique: { fr: "Critique", ar: "حرج", cls: "bg-red-600 text-white" },
  majeur: { fr: "Majeur", ar: "رئيسي", cls: "bg-amber-600 text-white" },
  mineur: { fr: "Mineur", ar: "طفيف", cls: "bg-sky-600 text-white" },
  information: { fr: "Info", ar: "معلومة", cls: "bg-muted text-muted-foreground" },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function AuditTotalPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [domainFilter, setDomainFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const runsQ = useQuery({
    queryKey: ["admin", "audit-total", "runs"],
    queryFn: async () => {
      const { data, error } = await db
        .from("audit_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(15);
      if (error) throw new Error(error.message);
      return (data ?? []) as AuditRun[];
    },
  });

  const activeRun = useMemo(() => {
    const list = runsQ.data ?? [];
    if (!list.length) return null;
    return list.find((r) => r.id === selectedRunId) ?? list[0]!;
  }, [runsQ.data, selectedRunId]);

  const previousRun = useMemo(() => {
    const list = runsQ.data ?? [];
    if (!activeRun) return null;
    const idx = list.findIndex((r) => r.id === activeRun.id);
    return idx >= 0 && idx + 1 < list.length ? list[idx + 1]! : null;
  }, [runsQ.data, activeRun]);

  const findingsQ = useQuery({
    queryKey: ["admin", "audit-total", "findings", activeRun?.id],
    enabled: !!activeRun?.id,
    queryFn: async () => {
      const { data, error } = await db
        .from("audit_findings")
        .select("*")
        .eq("run_id", activeRun!.id)
        .order("domain")
        .order("created_at");
      if (error) throw new Error(error.message);
      return (data ?? []) as AuditFinding[];
    },
  });

  const prevFindingsQ = useQuery({
    queryKey: ["admin", "audit-total", "findings", previousRun?.id],
    enabled: !!previousRun?.id,
    queryFn: async () => {
      const { data, error } = await db
        .from("audit_findings")
        .select("check_key, status")
        .eq("run_id", previousRun!.id);
      if (error) throw new Error(error.message);
      return (data ?? []) as { check_key: string; status: AuditStatus }[];
    },
  });

  const runMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("run_audit_total", {
        _scope: "full",
        _app_version: "1.0.0",
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: (newId) => {
      setSelectedRunId(newId);
      qc.invalidateQueries({ queryKey: ["admin", "audit-total"] });
      toast.success(tr("Audit Total exécuté", "تم تنفيذ التدقيق الشامل"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const updateFindingMutation = useMutation({
    mutationFn: async (patch: {
      id: string;
      resolution_status?: ResolutionStatus;
      assigned_to?: string;
      due_date?: string | null;
    }) => {
      const updates: Record<string, unknown> = {};
      if (patch.resolution_status !== undefined) {
        updates["resolution_status"] = patch.resolution_status;
        updates["resolved_at"] =
          patch.resolution_status === "resolved" ? new Date().toISOString() : null;
      }
      if (patch.assigned_to !== undefined) {
        updates["assigned_to"] = patch.assigned_to.trim() || null;
      }
      if (patch.due_date !== undefined) {
        updates["due_date"] = patch.due_date || null;
      }
      const { error } = await db.from("audit_findings").update(updates).eq("id", patch.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "audit-total", "findings"] });
      toast.success(tr("Anomalie mise à jour", "تم تحديث الملاحظة"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const findings = useMemo(() => findingsQ.data ?? [], [findingsQ.data]);
  const prevMap = useMemo(
    () => new Map((prevFindingsQ.data ?? []).map((f) => [f.check_key, f.status])),
    [prevFindingsQ.data],
  );
  const domains = useMemo(
    () => [...new Set(findings.map((f) => f.domain))].sort((a, b) => a.localeCompare(b)),
    [findings],
  );
  const filtered = useMemo(
    () =>
      findings.filter(
        (f) =>
          (domainFilter === "all" || f.domain === domainFilter) &&
          (statusFilter === "all" || f.status === statusFilter),
      ),
    [findings, domainFilter, statusFilter],
  );

  function exportCsv() {
    if (!findings.length || !activeRun) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Domaine",
      "Clé",
      "Titre",
      "Statut",
      "Gravité",
      "Description",
      "Action recommandée",
      "Responsable",
      "Résolution",
    ];
    const rows = findings.map((f) => [
      f.domain,
      f.check_key,
      f.title_fr,
      f.status,
      f.severity,
      f.description_fr,
      f.recommended_action ?? "",
      f.assigned_to ?? "",
      f.resolution_status,
    ]);
    const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-total-${activeRun.started_at.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf() {
    if (!findings.length || !activeRun) return;
    const escHtml = (s: unknown) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const rowsHtml = findings
      .map(
        (f) => `<tr>
          <td>${escHtml(f.domain)}</td>
          <td><strong>${escHtml(f.title_fr)}</strong><br/><small>${escHtml(f.description_fr)}</small></td>
          <td>${escHtml(f.status)}</td>
          <td>${escHtml(f.severity)}</td>
          <td>${escHtml(f.assigned_to ?? "—")}</td>
          <td>${escHtml(f.due_date ?? "—")}</td>
          <td>${escHtml(f.resolution_status)}</td>
        </tr>`,
      )
      .join("");
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"/>
      <title>AUDIT TOTAL — Maison Noura</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}
      h1{margin:0 0 4px}p.meta{color:#555;font-size:13px;margin:0 0 16px}
      table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{border:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}
      th{background:#f5f5f5}</style></head><body>
      <h1>AUDIT TOTAL — Maison Noura</h1>
      <p class="meta">Score : <strong>${activeRun.score_100}/100</strong> · Date : ${escHtml(activeRun.started_at)} · Par : ${escHtml(activeRun.actor_email ?? "système")} · Périmètre : ${escHtml(activeRun.scope)}</p>
      <p class="meta">${escHtml(activeRun.methodology)}</p>
      <table><thead><tr><th>Domaine</th><th>Contrôle</th><th>Statut</th><th>Gravité</th><th>Responsable</th><th>Échéance</th><th>Résolution</th></tr></thead>
      <tbody>${rowsHtml}</tbody></table></body></html>`;
    const w = window.open("", "_blank", "width=1024,height=768");
    if (!w) {
      toast.error(
        tr("Autorisez les pop-ups pour imprimer le PDF.", "اسمح بالنوافذ المنبثقة للطباعة."),
      );
      return;
    }
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr("AUDIT TOTAL — Centre de contrôle", "التدقيق الشامل — مركز المراقبة")}
        description={tr(
          "Diagnostic multi-domaines du site, des opérations, du stock et des finances.",
          "تشخيص شامل للموقع والعمليات والمخزون والمالية.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {findings.length > 0 && (
              <>
                <Button variant="outline" size="sm" onClick={exportCsv}>
                  <Download className="me-1.5 h-4 w-4" />
                  {tr("Exporter CSV", "تصدير CSV")}
                </Button>
                <Button variant="outline" size="sm" onClick={exportPdf}>
                  <FileText className="me-1.5 h-4 w-4" />
                  {tr("Rapport PDF", "تقرير PDF")}
                </Button>
              </>
            )}
            <Button size="sm" onClick={() => runMutation.mutate()} disabled={runMutation.isPending}>
              {runMutation.isPending ? (
                <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Play className="me-1.5 h-4 w-4" />
              )}
              {tr("Lancer l'audit", "تشغيل التدقيق")}
            </Button>
          </div>
        }
      />

      {runsQ.isError && <ErrorState error={runsQ.error} />}

      {runsQ.isPending ? (
        <div className="grid gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : !activeRun ? (
        <EmptyState
          icon={ShieldAlert}
          title={tr("Aucun audit exécuté", "لم يتم تنفيذ أي تدقيق بعد")}
          description={tr(
            "Lancez un premier Audit Total pour analyser le catalogue, les commandes, le COD, le stock et les imports.",
            "قم بتشغيل التدقيق الشامل لتحليل الكتالوج والطلبات والمخزون والاستيراد.",
          )}
          action={
            <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending}>
              <Play className="me-1.5 h-4 w-4" />
              {tr("Lancer l'audit maintenant", "تشغيل التدقيق الآن")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardDescription>{tr("Score global de santé", "مؤشر الصحة العام")}</CardDescription>
                <CardTitle className="flex items-baseline gap-2 text-4xl font-bold">
                  <span
                    className={cn(
                      activeRun.score_100 >= 85
                        ? "text-emerald-600"
                        : activeRun.score_100 >= 65
                          ? "text-amber-600"
                          : "text-red-600",
                    )}
                  >
                    {activeRun.score_100}
                  </span>
                  <span className="text-lg font-normal text-muted-foreground">/ 100</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-xs text-muted-foreground">
                <p>
                  {tr("Dernier audit :", "آخر تدقيق :")} {formatDate(activeRun.started_at, locale)}{" "}
                  ({activeRun.duration_ms} ms)
                </p>
                {activeRun.actor_email && (
                  <p>
                    {tr("Exécuté par :", "بواسطة :")} {activeRun.actor_email} · v
                    {activeRun.app_version}
                  </p>
                )}
                <p className="pt-1 text-[11px]">{activeRun.methodology}</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>{tr("Critiques / Majeures", "حرجة / رئيسية")}</CardDescription>
                <CardTitle className="text-2xl text-red-600">
                  {(activeRun.summary.critique ?? 0) + (activeRun.summary.majeur ?? 0)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {activeRun.summary.critique ?? 0} {tr("critiques", "حرجة")} ·{" "}
                {activeRun.summary.majeur ?? 0} {tr("majeures", "رئيسية")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>{tr("Mineures / OK", "طفيفة / سليمة")}</CardDescription>
                <CardTitle className="text-2xl text-emerald-600">
                  {activeRun.summary.ok ?? 0} OK
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {activeRun.summary.mineur ?? 0} {tr("mineure(s)", "طفيفة")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>{tr("Non testé / Manuel", "غير مختبر")}</CardDescription>
                <CardTitle className="text-2xl text-slate-700">
                  {activeRun.summary.untested ?? 0}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Jamais compté comme OK", "لا يُحتسب كسليم أبداً")}
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Select value={activeRun.id} onValueChange={setSelectedRunId}>
              <SelectTrigger className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(runsQ.data ?? []).map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {formatDate(r.started_at, locale)} — {r.score_100}/100
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={domainFilter} onValueChange={setDomainFilter}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder={tr("Domaine", "المجال")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr("Tous les domaines", "كل المجالات")}</SelectItem>
                {domains.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder={tr("Statut", "الحالة")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr("Tous les statuts", "كل الحالات")}</SelectItem>
                {(Object.keys(STATUS_META) as AuditStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {tr(STATUS_META[s].fr, STATUS_META[s].ar)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => runMutation.mutate()}
              disabled={runMutation.isPending}
            >
              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
              {tr("Réexécuter", "إعادة التشغيل")}
            </Button>
          </div>

          <div className="space-y-3">
            {filtered.map((f) => {
              const st = STATUS_META[f.status];
              const sev = SEVERITY_META[f.severity];
              const prevStatus = prevMap.get(f.check_key);
              const trend =
                prevStatus && prevStatus !== f.status
                  ? f.status === "OK"
                    ? tr("Résolue", "تم الحل")
                    : tr("Nouvelle / Évoluée", "جديدة / متغيرة")
                  : prevStatus && f.status !== "OK"
                    ? tr("Récurrente", "متكررة")
                    : null;

              const Icon =
                f.status === "OK"
                  ? CheckCircle2
                  : f.status === "ERREUR"
                    ? XCircle
                    : f.status === "A_SURVEILLER"
                      ? AlertTriangle
                      : HelpCircle;

              return (
                <Card key={f.id}>
                  <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {f.domain}
                        </span>
                        <Badge variant="outline" className={st.cls}>
                          {tr(st.fr, st.ar)}
                        </Badge>
                        <Badge className={sev.cls}>{tr(sev.fr, sev.ar)}</Badge>
                        {trend && (
                          <Badge variant="secondary" className="text-[10px]">
                            <Clock className="me-1 h-3 w-3" />
                            {trend}
                          </Badge>
                        )}
                      </div>
                      <p className="font-semibold">{locale === "ar" ? f.title_ar : f.title_fr}</p>
                      <p className="text-sm text-muted-foreground">
                        {locale === "ar" ? f.description_ar : f.description_fr}
                      </p>
                      {f.recommended_action && f.status !== "OK" && (
                        <p className="text-xs text-foreground/80">
                          <strong>{tr("Action :", "الإجراء :")}</strong> {f.recommended_action}
                        </p>
                      )}
                    </div>

                    {f.status !== "OK" && (
                      <div className="flex shrink-0 flex-wrap items-center gap-2 lg:w-96">
                        <Input
                          defaultValue={f.assigned_to ?? ""}
                          placeholder={tr("Responsable…", "المسؤول…")}
                          className="h-8 min-w-28 flex-1 text-xs"
                          onBlur={(e) => {
                            if (e.target.value !== (f.assigned_to ?? "")) {
                              updateFindingMutation.mutate({
                                id: f.id,
                                assigned_to: e.target.value,
                              });
                            }
                          }}
                        />
                        <Input
                          type="date"
                          defaultValue={f.due_date ?? ""}
                          className="h-8 w-36 text-xs"
                          onChange={(e) =>
                            updateFindingMutation.mutate({
                              id: f.id,
                              due_date: e.target.value || null,
                            })
                          }
                        />
                        <Select
                          value={f.resolution_status}
                          onValueChange={(v) =>
                            updateFindingMutation.mutate({
                              id: f.id,
                              resolution_status: v as ResolutionStatus,
                            })
                          }
                        >
                          <SelectTrigger className="h-8 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="open">{tr("Ouverte", "مفتوحة")}</SelectItem>
                            <SelectItem value="in_progress">
                              {tr("En cours", "قيد المعالجة")}
                            </SelectItem>
                            <SelectItem value="resolved">{tr("Résolue", "محلولة")}</SelectItem>
                            <SelectItem value="accepted">{tr("Acceptée", "مقبولة")}</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          onClick={() => {
                            setDomainFilter(f.domain);
                            runMutation.mutate();
                          }}
                          disabled={runMutation.isPending}
                          title={tr("Réexécuter le contrôle", "إعادة فحص هذا العنصر")}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
