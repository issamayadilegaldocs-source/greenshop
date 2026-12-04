import { useExportGuard } from "@/hooks/use-export-guard";
import { APP_VERSION } from "@/lib/app-version";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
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
import {
  generateAuditExecutiveSummary,
  type AuditExecutiveSummaryResult,
} from "@/lib/ai/finance-audit.functions";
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
type AuditSeverity = "critique" | "majeur" | "moyen" | "mineur" | "information";
type ResolutionStatus = "open" | "assigned" | "in_progress" | "resolved" | "verified" | "accepted";

const RESOLUTION_META: Record<ResolutionStatus, [string, string]> = {
  open: ["Nouveau", "جديد"],
  assigned: ["Assigné", "مُسند"],
  in_progress: ["En cours", "قيد المعالجة"],
  resolved: ["Corrigé", "مُصحّح"],
  verified: ["Vérifié", "مُتحقق منه"],
  accepted: ["Accepté", "مقبول"],
};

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

type AuditEntityRef = {
  id?: string;
  label?: string;
  type?: string;
};

type ManualAuditCheck = {
  id: string;
  check_key: string;
  domain: string;
  title_fr: string;
  title_ar: string;
  guidance_fr: string;
  cadence_days: number;
  status: "pending" | "passed" | "failed";
  evidence_note: string | null;
  checked_by_email: string | null;
  checked_at: string | null;
  next_due_at: string | null;
};

function entityRoute(domain: string, ent: AuditEntityRef): string {
  const t = (ent.type ?? "").toLowerCase();
  if (t === "order" && ent.id) return `/admin/orders/${ent.id}`;
  if (t === "product" || domain === "Catalogue" || domain === "SEO") return "/admin/products";
  if (t === "variant" || domain === "Stock") return "/admin/inventory";
  if (t === "shipment" || domain === "Importations") return "/admin/imports";
  if (t === "delivery" || domain === "Livraison" || domain === "COD") return "/admin/delivery";
  if (t === "return" || domain === "Retours") return "/admin/returns";
  if (t === "po" || t === "supplier_invoice" || domain === "Fournisseurs")
    return "/admin/purchases";
  if (domain === "Finance") return "/admin/finances";
  return "/admin/orders";
}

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
  verification_note: string | null;
  verified_at: string | null;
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
  majeur: { fr: "Élevée", ar: "مرتفعة", cls: "bg-amber-600 text-white" },
  moyen: { fr: "Moyenne", ar: "متوسطة", cls: "bg-yellow-300 text-yellow-950" },
  mineur: { fr: "Faible", ar: "ضعيفة", cls: "bg-sky-600 text-white" },
  information: { fr: "Info", ar: "معلومة", cls: "bg-muted text-muted-foreground" },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function AuditTotalPage() {
  const { tr, locale } = useI18n();
  const canExport = useExportGuard();
  const qc = useQueryClient();
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [domainFilter, setDomainFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [execSummary, setExecSummary] = useState<AuditExecutiveSummaryResult | null>(null);
  const [manualNotes, setManualNotes] = useState<Record<string, string>>({});
  const [showManualChecks, setShowManualChecks] = useState<boolean>(false);

  const execSummaryMut = useMutation({
    mutationFn: (runId: string) =>
      generateAuditExecutiveSummary({
        data: { runId, locale: locale === "ar" ? "ar" : "fr" },
      }),
    onSuccess: (res) => setExecSummary(res),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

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

  const manualChecksQ = useQuery({
    queryKey: ["admin", "audit-total", "manual-checks"],
    queryFn: async () => {
      const { data, error } = await db
        .from("audit_manual_checks")
        .select("*")
        .order("domain")
        .order("check_key");
      if (error) throw new Error(error.message);
      return (data ?? []) as ManualAuditCheck[];
    },
  });

  const recordManualMutation = useMutation({
    mutationFn: async (input: { checkKey: string; status: "passed" | "failed"; note: string }) => {
      const { error } = await db.rpc("record_manual_audit_check", {
        _check_key: input.checkKey,
        _status: input.status,
        _evidence_note: input.note.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "audit-total", "manual-checks"] });
      toast.success(tr("Contrôle manuel enregistré", "تم تسجيل الفحص اليدوي"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const runMutation = useMutation({
    mutationFn: async (scope?: string) => {
      const { data, error } = await db.rpc("run_audit_total", {
        _scope: scope && scope.trim() ? scope.trim() : "full",
        _app_version: APP_VERSION,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: (newId, scope) => {
      setSelectedRunId(newId);
      qc.invalidateQueries({ queryKey: ["admin", "audit-total"] });
      toast.success(
        scope && scope.startsWith("domain:")
          ? tr(
              `Domaine « ${scope.slice(7)} » réexécuté`,
              `تمت إعادة فحص المجال « ${scope.slice(7)} »`,
            )
          : tr("Audit Total exécuté", "تم تنفيذ التدقيق الشامل"),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const updateFindingMutation = useMutation({
    mutationFn: async (patch: {
      id: string;
      resolution_status?: ResolutionStatus;
      assigned_to?: string;
      due_date?: string | null;
      verification_note?: string;
    }) => {
      const updates: Record<string, unknown> = {};
      if (patch.resolution_status !== undefined) {
        updates["resolution_status"] = patch.resolution_status;
        if (patch.resolution_status !== "verified") {
          updates["resolved_at"] =
            patch.resolution_status === "resolved" ? new Date().toISOString() : null;
        }
      }
      if (patch.assigned_to !== undefined) {
        updates["assigned_to"] = patch.assigned_to.trim() || null;
      }
      if (patch.verification_note !== undefined) {
        updates["verification_note"] = patch.verification_note.trim() || null;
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
          (statusFilter === "all" || f.status === statusFilter) &&
          (severityFilter === "all" || f.severity === severityFilter) &&
          (f.assigned_to ?? "").toLowerCase().includes(ownerFilter.trim().toLowerCase()),
      ),
    [findings, domainFilter, statusFilter, severityFilter, ownerFilter],
  );

  function exportCsv() {
    if (!canExport()) return;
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
      "verification",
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
      f.verification_note ?? "",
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
    if (!canExport()) return;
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
            <Button
              size="sm"
              onClick={() => runMutation.mutate("full")}
              disabled={runMutation.isPending}
            >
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
            <Button onClick={() => runMutation.mutate("full")} disabled={runMutation.isPending}>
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
          {activeRun.methodology && (
            <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              <span className="font-semibold">
                {tr("Méthode et limites : ", "المنهجية والحدود: ")}
              </span>
              {activeRun.methodology}
            </p>
          )}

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

            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder={tr("Gravité", "الخطورة")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr("Toutes les gravités", "كل المستويات")}</SelectItem>
                {(Object.keys(SEVERITY_META) as AuditSeverity[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {tr(SEVERITY_META[s].fr, SEVERITY_META[s].ar)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              placeholder={tr("Responsable", "المسؤول")}
              className="w-40"
            />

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
              onClick={() =>
                runMutation.mutate(domainFilter !== "all" ? `domain:${domainFilter}` : "full")
              }
              disabled={runMutation.isPending}
            >
              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
              {domainFilter !== "all"
                ? tr(`Réexécuter ${domainFilter}`, `إعادة فحص ${domainFilter}`)
                : tr("Réexécuter", "إعادة التشغيل")}
            </Button>

            <Button
              variant={showManualChecks ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowManualChecks((v) => !v)}
            >
              <ClipboardCheck className="me-1.5 h-3.5 w-3.5" />
              {tr("Checklists manuelles", "قوائم التحقق اليدوية")} (
              {(manualChecksQ.data ?? []).length})
            </Button>

            <Button
              variant="outline"
              size="sm"
              disabled={execSummaryMut.isPending}
              onClick={() => execSummaryMut.mutate(activeRun.id)}
            >
              {execSummaryMut.isPending ? (
                <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="me-1.5 h-3.5 w-3.5 text-primary" />
              )}
              {tr("Plan d'action IA (5 étapes)", "خطة العمل الذكية (5 خطوات)")}
            </Button>
          </div>

          {showManualChecks && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                  {tr(
                    "Contrôles manuels de conformité (PCA, Sauvegardes, MFA, Charge, SLA)",
                    "فحوصات الامتثال اليدوية (النسخ الاحتياطي، MFA، الأداء، SLA)",
                  )}
                </CardTitle>
                <CardDescription>
                  {tr(
                    "Chaque validation est horodatée, attribuée à l'administrateur et intégrée au prochain Audit Total.",
                    "يتم تسجيل كل تحقق بالتاريخ والوقت وإدراجه تلقائياً في التدقيق الشامل القادم.",
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {(manualChecksQ.data ?? []).map((mc) => {
                  const expired = mc.next_due_at ? new Date(mc.next_due_at) <= new Date() : false;
                  const noteVal = manualNotes[mc.check_key] ?? mc.evidence_note ?? "";
                  return (
                    <div
                      key={mc.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="text-[10px]">
                            {mc.domain}
                          </Badge>
                          <span className="text-sm font-semibold">
                            {locale === "ar" ? mc.title_ar : mc.title_fr}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px]",
                              mc.status === "passed" && !expired
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : mc.status === "failed"
                                  ? "border-red-200 bg-red-50 text-red-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800",
                            )}
                          >
                            {mc.status === "passed" && !expired
                              ? tr("Validé", "معتمد")
                              : mc.status === "passed" && expired
                                ? tr("Expiré", "منتهي الصلاحية")
                                : mc.status === "failed"
                                  ? tr("Échec", "فشل")
                                  : tr("En attente", "قيد الانتظار")}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{mc.guidance_fr}</p>
                        {mc.checked_at && (
                          <p className="text-[11px] text-muted-foreground">
                            {tr("Dernier contrôle :", "آخر فحص :")}{" "}
                            {formatDate(mc.checked_at, locale)}
                            {mc.checked_by_email ? ` (${mc.checked_by_email})` : ""}
                            {mc.next_due_at
                              ? ` · ${tr("Échéance :", "الاستحقاق :")} ${formatDate(mc.next_due_at, locale)}`
                              : ""}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 lg:w-[28rem]">
                        <Input
                          value={noteVal}
                          onChange={(e) =>
                            setManualNotes((prev) => ({ ...prev, [mc.check_key]: e.target.value }))
                          }
                          placeholder={tr("Preuve / référence ticket…", "دليل / مرجع…")}
                          className="h-8 min-w-36 flex-1 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 border-emerald-300 text-xs text-emerald-700 hover:bg-emerald-50"
                          disabled={recordManualMutation.isPending}
                          onClick={() =>
                            recordManualMutation.mutate({
                              checkKey: mc.check_key,
                              status: "passed",
                              note: noteVal,
                            })
                          }
                        >
                          {tr("Valider OK", "اعتماد")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 border-red-300 text-xs text-red-700 hover:bg-red-50"
                          disabled={recordManualMutation.isPending}
                          onClick={() =>
                            recordManualMutation.mutate({
                              checkKey: mc.check_key,
                              status: "failed",
                              note: noteVal,
                            })
                          }
                        >
                          {tr("Échec", "فشل")}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {execSummary && (
            <Card className="border-primary/25 bg-primary-soft/20">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-primary" />
                  {tr("Synthèse Exécutive & Plan d'action", "الملخص التنفيذي وخطة الإصلاح")}
                </CardTitle>
                <CardDescription>{execSummary.executiveBrief}</CardDescription>
              </CardHeader>
              {execSummary.steps.length > 0 && (
                <CardContent className="space-y-2">
                  {execSummary.steps.map((st) => (
                    <div
                      key={`${st.priority}-${st.titleFr}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-primary">#{st.priority}</span>
                          <Badge className={SEVERITY_META[st.severity].cls}>
                            {tr(SEVERITY_META[st.severity].fr, SEVERITY_META[st.severity].ar)}
                          </Badge>
                          <span className="font-semibold">
                            {locale === "ar" ? st.titleAr : st.titleFr}
                          </span>
                        </div>
                        <p className="text-muted-foreground">{st.actionFr}</p>
                      </div>
                      <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                        <Link to={st.to as never}>
                          {tr("Corriger", "معالجة")}
                          <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                        </Link>
                      </Button>
                    </div>
                  ))}
                </CardContent>
              )}
            </Card>
          )}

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
                <Card key={`${f.id}:${f.resolution_status}`}>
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
                      <p className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                        {f.check_key}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {locale === "ar" ? f.description_ar : f.description_fr}
                      </p>
                      {f.recommended_action && f.status !== "OK" && (
                        <p className="text-xs text-foreground/80">
                          <strong>{tr("Action :", "الإجراء :")}</strong> {f.recommended_action}
                        </p>
                      )}
                      {f.status !== "OK" &&
                        Array.isArray(f.evidence?.["entities"]) &&
                        (f.evidence["entities"] as AuditEntityRef[]).length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              {tr("Entités concernées :", "العناصر المعنية :")}
                            </span>
                            {(f.evidence["entities"] as AuditEntityRef[])
                              .slice(0, 10)
                              .map((ent, idx) => (
                                <Link
                                  key={`${ent.id ?? ent.label ?? idx}`}
                                  to={entityRoute(f.domain, ent) as never}
                                  className="inline-flex items-center rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[11px] text-foreground hover:border-primary hover:text-primary"
                                >
                                  {ent.label ?? ent.id ?? `#${idx + 1}`}
                                </Link>
                              ))}
                          </div>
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
                        <Input
                          defaultValue={f.verification_note ?? ""}
                          maxLength={500}
                          placeholder={tr(
                            "Vérification (test effectué)",
                            "التحقق (الاختبار المنجز)",
                          )}
                          aria-label={tr(
                            "Vérification (test effectué)",
                            "التحقق (الاختبار المنجز)",
                          )}
                          className="h-8 w-full text-xs"
                          onBlur={(e) => {
                            if (e.target.value !== (f.verification_note ?? "")) {
                              updateFindingMutation.mutate({
                                id: f.id,
                                verification_note: e.target.value,
                              });
                            }
                          }}
                        />
                        <Select
                          value={f.resolution_status}
                          onValueChange={(v) => {
                            if (v === "verified" && !f.verification_note) {
                              toast.error(
                                tr(
                                  "Notez d'abord la vérification effectuée.",
                                  "سجّل أولاً التحقق المنجز.",
                                ),
                              );
                              return;
                            }
                            updateFindingMutation.mutate({
                              id: f.id,
                              resolution_status: v as ResolutionStatus,
                            });
                          }}
                        >
                          <SelectTrigger className="h-8 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.keys(RESOLUTION_META) as ResolutionStatus[]).map((v) => (
                              <SelectItem key={v} value={v}>
                                {tr(...RESOLUTION_META[v])}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          onClick={() => {
                            setDomainFilter(f.domain);
                            runMutation.mutate(`domain:${f.domain}`);
                          }}
                          disabled={runMutation.isPending}
                          title={tr(
                            `Réexécuter le domaine ${f.domain}`,
                            `إعادة فحص المجال ${f.domain}`,
                          )}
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
