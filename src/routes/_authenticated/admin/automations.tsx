import { FailedNotificationsCard } from "@/components/admin/notifications/FailedNotificationsCard";
import { BreGovernancePanel } from "@/components/admin/automations/BreGovernancePanel";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ArrowRight,
  BellRing,
  Bot,
  Clock,
  History,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Workflow,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { useAdminConfirm } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { WORKFLOW_ACTION_TYPES, type WorkflowActionType } from "@/lib/ai/automations-ai";
import { generateWorkflowFromNaturalLanguage } from "@/lib/ai/automations-ai.functions";
import {
  createWorkflow,
  deleteWorkflow,
  fetchExecutions,
  fetchWorkflows,
  testRunWorkflow,
  toggleWorkflow,
  updateWorkflow,
  type AutomationWorkflowRow,
} from "@/lib/bi/bi-api";
import type { WorkflowCondition } from "@/lib/bi/finance-bi";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/automations")({
  component: AdminAutomationsPage,
});

const TRIGGER_LABELS: Record<AutomationWorkflowRow["trigger_event"], [string, string]> = {
  order_created: ["Nouvelle commande (24 h)", "طلب جديد (24 ساعة)"],
  late_order: ["Commande en attente > 24 h", "طلب معلّق أكثر من 24 ساعة"],
  order_delivered: ["Livraisons (24 h)", "تسليمات (24 ساعة)"],
  low_stock: ["Stock faible", "مخزون منخفض"],
  product_unavailable: ["Produit indisponible", "منتج غير متوفر"],
  abandoned_cart: ["Panier abandonné", "سلة متروكة"],
  cod_overdue: ["COD en retard de réconciliation", "تحصيل نقدي متأخر"],
  audit_critical: ["Audit : alerte critique", "تدقيق: تنبيه حرج"],
  cod_collected: ["COD encaissé (non déclenché)", "تحصيل نقدي (غير مفعّل)"],
};

const ACTION_TYPE_LABELS: Record<WorkflowActionType, [string, string]> = {
  notify_admin: ["Notification équipe (standard)", "إشعار الفريق (قياسي)"],
  ai_score_risk: [
    "Nœud IA : Scorer le risque COD & script d'appel",
    "عقدة IA: تقييم مخاطر COD وسيناريو اتصال",
  ],
  ai_classify_text: ["Nœud IA : Classifier motif / urgence", "عقدة IA: تصنيف السبب والأولوية"],
  ai_draft_message: ["Nœud IA : Préparer brouillon WhatsApp/Email", "عقدة IA: صياغة مسودة رسالة"],
};

type AutomationSweepResult = {
  low_stock: number;
  back_in_stock_notified: number;
  pending_orders_24h: number;
  cod_overdue: number;
  supplier_due_overdue: number;
  import_unallocated: number;
  abandoned_carts_2h: number;
  audit_critical_alert: number;
};

type BackInStockAlertRow = {
  id: string;
  product_id: string;
  variant_id: string | null;
  phone: string | null;
  email: string | null;
  locale: string;
  status: string;
  created_at: string;
  notified_at: string | null;
  products?: { name_fr?: string | null; slug?: string | null } | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function AdminAutomationsPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [showBuilder, setShowBuilder] = useState(false);
  const [editingWfId, setEditingWfId] = useState<string | null>(null);
  const [lastSweep, setLastSweep] = useState<AutomationSweepResult | null>(null);
  const [nlPrompt, setNlPrompt] = useState("");
  const [nameFr, setNameFr] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [descriptionFr, setDescriptionFr] = useState("");
  const [triggerEvent, setTriggerEvent] =
    useState<AutomationWorkflowRow["trigger_event"]>("order_created");
  const [condField, setCondField] = useState("total");
  const [condOp, setCondOp] = useState<WorkflowCondition["op"]>("gte");
  const [condValue, setCondValue] = useState("100");
  const [delayMinutes, setDelayMinutes] = useState(0);
  const [actionType, setActionType] = useState<WorkflowActionType>("notify_admin");
  const [actionLabel, setActionLabel] = useState("Notifier l'équipe WhatsApp / Dashboard");

  const nlBuilderMut = useMutation({
    mutationFn: (prompt: string) => generateWorkflowFromNaturalLanguage({ data: { prompt } }),
    onSuccess: (spec) => {
      setNameFr(spec.name_fr);
      setNameAr(spec.name_ar);
      setDescriptionFr(spec.description_fr);
      setTriggerEvent(spec.trigger_event);
      setCondField(spec.conditionField);
      setCondOp(spec.conditionOp);
      setCondValue(spec.conditionValue);
      setDelayMinutes(spec.delay_minutes);
      setActionType(spec.actionType);
      setActionLabel(spec.actionLabel);
      setShowBuilder(true);
      toast.success(
        tr(
          `Scénario structuré (${spec.source === "openai" ? "OpenAI" : "analyseur local"}) — vérifiez puis enregistrez.`,
          "تم توليد السيناريو الذكي — راجع الإعدادات ثم احفظ.",
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const workflowsQ = useQuery({
    queryKey: ["admin", "automations", "workflows"],
    queryFn: fetchWorkflows,
  });

  const executionsQ = useQuery({
    queryKey: ["admin", "automations", "executions"],
    queryFn: fetchExecutions,
  });

  const backInStockQ = useQuery({
    queryKey: ["admin", "automations", "back-in-stock"],
    queryFn: async () => {
      const { data, error } = await db
        .from("back_in_stock_alerts")
        .select(
          "id, product_id, variant_id, phone, email, locale, status, created_at, notified_at, products(name_fr, slug)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as BackInStockAlertRow[];
    },
  });

  const sweepM = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("run_automation_sweep");
      if (error) throw new Error(error.message);
      return data as AutomationSweepResult;
    },
    onSuccess: (res) => {
      setLastSweep(res);
      qc.invalidateQueries({ queryKey: ["admin", "automations"] });
      toast.success(
        tr(
          `Balayage terminé — ${res.back_in_stock_notified} alerte(s) retour en stock notifiée(s).`,
          `اكتمل الفحص — تم إرسال ${res.back_in_stock_notified} إشعار عودة للمخزون.`,
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const toggleM = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => toggleWorkflow(id, active),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "automations", "workflows"] });
      toast.success(tr("Statut du workflow mis à jour.", "تم تحديث حالة سير العمل."));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const runTestM = useMutation({
    mutationFn: testRunWorkflow,
    onSuccess: (exec) => {
      qc.invalidateQueries({ queryKey: ["admin", "automations"] });
      const executed = exec.steps_executed.filter((s) => s.ok).length;
      toast.success(
        exec.status === "skipped"
          ? tr("Simulation : aucune action exécutable.", "محاكاة: لا يوجد إجراء قابل للتنفيذ.")
          : tr(
              `Simulation : ${executed}/${exec.steps_executed.length} action(s) exécutable(s). Rien n'a été écrit.`,
              `محاكاة: ${executed}/${exec.steps_executed.length} إجراء قابل للتنفيذ. لم يُكتب شيء.`,
            ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const createM = useMutation({
    mutationFn: async (payload: Parameters<typeof createWorkflow>[0]) => {
      if (editingWfId) {
        const numVal = Number(payload.conditionValue);
        const parsedVal =
          payload.conditionValue.trim() !== "" && Number.isFinite(numVal)
            ? numVal
            : payload.conditionValue.trim();
        await updateWorkflow(editingWfId, {
          name_fr: payload.name_fr,
          name_ar: payload.name_ar,
          description_fr: payload.description_fr,
          trigger_event: payload.trigger_event,
          conditions: payload.conditionField.trim()
            ? [{ field: payload.conditionField.trim(), op: payload.conditionOp, value: parsedVal }]
            : [],
          actions: [{ type: payload.actionType ?? "notify_admin", label: payload.actionLabel }],
          delay_minutes: payload.delay_minutes,
        });
        return;
      }
      await createWorkflow(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "automations", "workflows"] });
      toast.success(
        editingWfId
          ? tr("Workflow mis à jour.", "تم تحديث سير العمل.")
          : tr("Workflow d'automatisation créé.", "تم إنشاء سير العمل بنجاح."),
      );
      setNameFr("");
      setNameAr("");
      setDescriptionFr("");
      setEditingWfId(null);
      setShowBuilder(false);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const deleteM = useMutation({
    mutationFn: deleteWorkflow,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "automations", "workflows"] });
      toast.success(tr("Workflow supprimé.", "تم حذف سير العمل."));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Workflow}
        title={tr("Moteur d'Automatisation", "محرك الأتمتة")}
        description={tr(
          "Déclencheurs, conditions, délais et actions automatiques pour vos opérations e-commerce.",
          "المحفزات والشروط والتأخيرات والإجراءات الآلية للعمليات.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => sweepM.mutate()} disabled={sweepM.isPending}>
              {sweepM.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {tr("Lancer le balayage (8 événements)", "تشغيل الفحص (8 أحداث)")}
            </Button>
            <Button onClick={() => setShowBuilder((v) => !v)}>
              <Plus className="h-4 w-4" />
              {tr("Nouveau workflow", "سير عمل جديد")}
            </Button>
          </div>
        }
      />

      {lastSweep && (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              {tr("Résultat du dernier balayage (8 événements)", "نتيجة آخر فحص آلي (8 أحداث)")}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">{tr("Stock faible", "مخزون منخفض")}</div>
              <div className="text-lg font-bold">{lastSweep.low_stock}</div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("Retour en stock notifiés", "إشعارات عودة المخزون")}
              </div>
              <div className="text-lg font-bold text-emerald-700">
                {lastSweep.back_in_stock_notified}
              </div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("Commandes en attente > 24h", "طلبات معلقة > 24 ساعة")}
              </div>
              <div className="text-lg font-bold">{lastSweep.pending_orders_24h}</div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("COD non rapprochés en retard", "تحصيلات COD متأخرة")}
              </div>
              <div className="text-lg font-bold">{lastSweep.cod_overdue}</div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("Échéances fournisseurs", "استحقاقات الموردين")}
              </div>
              <div className="text-lg font-bold">{lastSweep.supplier_due_overdue}</div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("Imports non répartis", "شحنات استيراد غير موزعة")}
              </div>
              <div className="text-lg font-bold">{lastSweep.import_unallocated}</div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("Paniers abandonnés > 2h", "سلال متروكة > ساعتين")}
              </div>
              <div className="text-lg font-bold">{lastSweep.abandoned_carts_2h}</div>
            </div>
            <div className="rounded-lg border bg-background p-2.5">
              <div className="text-muted-foreground">
                {tr("Alertes critiques Audit", "تنبيهات التدقيق الحرجة")}
              </div>
              <div className="text-lg font-bold">{lastSweep.audit_critical_alert}</div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-primary/25 bg-primary/5">
        <CardContent className="p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4 text-primary" />
              {tr(
                "Créer un workflow en langage naturel (IA)",
                "إنشاء سير عمل باللغة الطبيعية (الذكاء الاصطناعي)",
              )}
            </div>
            <Badge variant="outline" className="text-[11px]">
              {tr("Nœuds IA non destructifs uniquement", "عقد ذكية آمنة غير تدميرية")}
            </Badge>
          </div>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (nlPrompt.trim().length < 5) return;
              nlBuilderMut.mutate(nlPrompt.trim());
            }}
          >
            <Input
              value={nlPrompt}
              onChange={(e) => setNlPrompt(e.target.value)}
              placeholder={tr(
                "Ex : Si une commande COD > 250 DT arrive, après 10 min scorer le risque COD et préparer un script d'appel…",
                "مثال: إذا وصل طلب نقدي أكثر من 250 د.ت، قيّم مخاطر التوصيل وجهز رسالة واتساب…",
              )}
              className="bg-background"
            />
            <Button
              type="submit"
              disabled={nlBuilderMut.isPending || nlPrompt.trim().length < 5}
              className="shrink-0"
            >
              {nlBuilderMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Bot className="h-4 w-4" />
              )}
              {tr("Structurer avec l'IA", "تحويل بالذكاء الاصطناعي")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {showBuilder && (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle>{tr("Créer un scénario visuel", "إنشاء سيناريو آلي")}</CardTitle>
            <CardDescription>
              {tr(
                "Définissez le déclencheur → la condition → le délai → l'action automatique ou nœud IA.",
                "حدد المحفز ← الشرط ← التأخير ← الإجراء أو عقدة الذكاء الاصطناعي.",
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 md:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!nameFr.trim()) return;
                createM.mutate({
                  name_fr: nameFr.trim(),
                  name_ar: (nameAr || nameFr).trim(),
                  description_fr: descriptionFr.trim(),
                  trigger_event: triggerEvent,
                  conditionField: condField,
                  conditionOp: condOp,
                  conditionValue: condValue,
                  actionType,
                  actionLabel: actionLabel.trim() || "Notifier équipe",
                  delay_minutes: delayMinutes,
                });
              }}
            >
              <div className="space-y-1.5">
                <Label>{tr("Nom du workflow", "اسم سير العمل")}</Label>
                <Input
                  required
                  value={nameFr}
                  onChange={(e) => setNameFr(e.target.value)}
                  placeholder="Ex: Commande VIP > 250 DT → Priorité expédition"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tr("Déclencheur (Trigger)", "المحفز")}</Label>
                <Select
                  value={triggerEvent}
                  onValueChange={(v) =>
                    setTriggerEvent(v as AutomationWorkflowRow["trigger_event"])
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TRIGGER_LABELS).map(([k, [fr, ar]]) => (
                      <SelectItem key={k} value={k}>
                        {tr(fr, ar)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{tr("Condition (champ / opérateur / valeur)", "الشرط")}</Label>
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    value={condField}
                    onChange={(e) => setCondField(e.target.value)}
                    placeholder="total"
                  />
                  <Select
                    value={condOp}
                    onValueChange={(v) => setCondOp(v as WorkflowCondition["op"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gte">&gt;=</SelectItem>
                      <SelectItem value="lte">&lt;=</SelectItem>
                      <SelectItem value="eq">=</SelectItem>
                      <SelectItem value="contains">contient</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={condValue}
                    onChange={(e) => setCondValue(e.target.value)}
                    placeholder="100"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>{tr("Délai (minutes)", "التأخير (دقائق)")}</Label>
                <Input
                  type="number"
                  min={0}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tr("Type de nœud d'action", "نوع الإجراء / عقدة IA")}</Label>
                <Select
                  value={actionType}
                  onValueChange={(v) => {
                    const next = v as WorkflowActionType;
                    setActionType(next);
                    if (next === "ai_score_risk") {
                      setActionLabel(
                        "IA : Scorer le risque COD & préparer script d'appel FR/Derja",
                      );
                    } else if (next === "ai_classify_text") {
                      setActionLabel("IA : Classifier l'intention / motif et taguer la fiche");
                    } else if (next === "ai_draft_message") {
                      setActionLabel(
                        "IA : Générer un brouillon personnalisé FR/AR (validation humaine)",
                      );
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WORKFLOW_ACTION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {tr(ACTION_TYPE_LABELS[t][0], ACTION_TYPE_LABELS[t][1])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{tr("Libellé de l'action", "وصف الإجراء الآلي")}</Label>
                <Input value={actionLabel} onChange={(e) => setActionLabel(e.target.value)} />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>{tr("Description", "الوصف")}</Label>
                <Input
                  value={descriptionFr}
                  onChange={(e) => setDescriptionFr(e.target.value)}
                  placeholder="Description opérationnelle"
                />
              </div>
              <div className="md:col-span-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowBuilder(false)}>
                  {tr("Annuler", "إلغاء")}
                </Button>
                <Button type="submit" disabled={createM.isPending}>
                  {tr("Enregistrer le workflow", "حفظ سير العمل")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="workflows" className="space-y-4">
        <TabsList>
          <TabsTrigger value="workflows">
            <Zap className="me-1.5 h-4 w-4" />
            {tr("Scénarios visuels", "السيناريوهات")} ({workflowsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="logs">
            <History className="me-1.5 h-4 w-4" />
            {tr("Journal d'exécution", "سجل التنفيذ")} ({executionsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="back-in-stock">
            <BellRing className="me-1.5 h-4 w-4" />
            {tr("Alertes retour en stock", "تنبيهات عودة المخزون")} (
            {(backInStockQ.data ?? []).filter((a) => a.status === "pending").length})
          </TabsTrigger>
          <TabsTrigger value="governance">
            <Workflow className="me-1.5 h-4 w-4" />
            {tr("Gouvernance BRE (V5)", "حوكمة القواعد (V5)")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="workflows" className="space-y-4">
          {workflowsQ.isError ? (
            <ErrorState error={workflowsQ.error} onRetry={() => workflowsQ.refetch()} />
          ) : (
            <div className="grid gap-4">
              {(workflowsQ.data ?? []).map((wf) => (
                <Card key={wf.id}>
                  <CardContent className="p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">
                            {locale === "ar" ? wf.name_ar : wf.name_fr}
                          </h3>
                          <Badge variant={wf.is_active ? "default" : "secondary"}>
                            {wf.is_active ? tr("Actif", "مفعّل") : tr("En pause", "متوقف")}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {wf.run_count} {tr("exécution(s)", "تنفيذ")}
                          </span>
                        </div>
                        {wf.description_fr && (
                          <p className="mt-1 text-xs text-muted-foreground">{wf.description_fr}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={async () => {
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            const { data, error } = await (supabase as any).rpc(
                              "simulate_automation_dry_run",
                              {
                                _trigger_type:
                                  (wf as { trigger_event?: string; code?: string }).trigger_event ??
                                  (wf as { code?: string }).code ??
                                  "pending_order",
                                _days: 7,
                              },
                            );
                            if (error) {
                              toast.error(dbErrorMessage(error));
                              return;
                            }
                            const res = data as {
                              matched_count?: number;
                              simulated_days?: number;
                            } | null;
                            toast.info(
                              tr(
                                `Simulation (${res?.simulated_days ?? 7} j) : ${res?.matched_count ?? 0} événement(s) éligible(s) — aucune notification envoyée.`,
                                `محاكاة (${res?.simulated_days ?? 7} أيام): ${res?.matched_count ?? 0} حدث مؤهل — لم يُرسل أي إشعار.`,
                              ),
                            );
                          }}
                        >
                          {tr("Simuler (7 j)", "محاكاة (7 أيام)")}
                        </Button>
                        <Switch
                          checked={wf.is_active}
                          onCheckedChange={(checked) =>
                            toggleM.mutate({ id: wf.id, active: checked })
                          }
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={runTestM.isPending}
                          onClick={() => runTestM.mutate(wf)}
                        >
                          <Play className="h-3.5 w-3.5" />
                          {tr("Exécuter test", "تشغيل تجريبي")}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label={tr("Modifier", "تعديل")}
                          onClick={() => {
                            const c0 = wf.conditions?.[0];
                            const a0 = wf.actions?.[0];
                            setEditingWfId(wf.id);
                            setNameFr(wf.name_fr);
                            setNameAr(wf.name_ar);
                            setDescriptionFr(wf.description_fr ?? "");
                            setTriggerEvent(wf.trigger_event);
                            setCondField(c0?.field ?? "");
                            setCondOp(c0?.op ?? "gte");
                            setCondValue(c0 ? String(c0.value) : "");
                            setDelayMinutes(wf.delay_minutes ?? 0);
                            setActionType(
                              (WORKFLOW_ACTION_TYPES.includes(a0?.type as WorkflowActionType)
                                ? a0?.type
                                : "notify_admin") as WorkflowActionType,
                            );
                            setActionLabel(a0?.label ?? "Notifier l'équipe");
                            setShowBuilder(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          aria-label={tr("Supprimer", "حذف")}
                          onClick={() =>
                            confirm({
                              title: tr(
                                `Supprimer le workflow « ${wf.name_fr} » ?`,
                                `حذف سير العمل « ${wf.name_ar} »؟`,
                              ),
                              confirmLabel: tr("Supprimer", "حذف"),
                              destructive: true,
                              onConfirm: () => deleteM.mutate(wf.id),
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Visual Flow Diagram */}
                    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-3 text-xs">
                      <span className="rounded-lg border bg-background px-2.5 py-1.5 font-medium">
                        ⚡{" "}
                        {tr(
                          TRIGGER_LABELS[wf.trigger_event]?.[0] ?? wf.trigger_event,
                          TRIGGER_LABELS[wf.trigger_event]?.[1] ?? wf.trigger_event,
                        )}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="rounded-lg border bg-background px-2.5 py-1.5">
                        🔍{" "}
                        {(wf.conditions ?? []).length > 0
                          ? wf.conditions.map((c) => `${c.field} ${c.op} ${c.value}`).join(" & ")
                          : tr("Toujours", "دائماً")}
                      </span>
                      {wf.delay_minutes > 0 && (
                        <>
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1.5">
                            <Clock className="h-3 w-3" /> +{wf.delay_minutes} min
                          </span>
                        </>
                      )}
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      {(wf.actions ?? []).map((a, i) => (
                        <span
                          key={i}
                          className="rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 font-medium text-primary"
                        >
                          {a.type?.startsWith("ai_") ? "🤖 " : "✓ "}
                          {a.label}
                        </span>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <FailedNotificationsCard />
          <Card>
            <CardHeader>
              <CardTitle>{tr("Historique des exécutions", "سجل التنفيذات")}</CardTitle>
            </CardHeader>
            <CardContent>
              {(executionsQ.data ?? []).length === 0 ? (
                <EmptyState
                  icon={History}
                  title={tr("Aucune exécution enregistrée", "لا توجد عمليات تنفيذ بعد")}
                  description={tr(
                    "Cliquez sur « Exécuter test » sur un scénario pour enregistrer une exécution.",
                    "انقر على تشغيل تجريبي في أحد السيناريوهات.",
                  )}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pe-2 text-start">{tr("Date", "التاريخ")}</th>
                        <th className="py-2 px-2 text-start">{tr("Scénario", "السيناريو")}</th>
                        <th className="py-2 px-2 text-start">{tr("Déclencheur", "المحفز")}</th>
                        <th className="py-2 px-2 text-start">{tr("Étapes", "الخطوات")}</th>
                        <th className="py-2 ps-2 text-end">{tr("Statut", "الحالة")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(executionsQ.data ?? []).map((ex) => (
                        <tr key={ex.id} className="border-b last:border-0">
                          <td className="py-2.5 pe-2 whitespace-nowrap text-muted-foreground">
                            {formatDate(ex.executed_at, locale, true)}
                          </td>
                          <td className="py-2.5 px-2 font-medium">{ex.workflow_name}</td>
                          <td className="py-2.5 px-2 font-mono">{ex.trigger_event}</td>
                          <td className="py-2.5 px-2">
                            {(ex.steps_executed ?? [])
                              .map((s) => `${s.label}${s.ok ? "" : " (non exécutée)"}`)
                              .join(" · ")}
                          </td>
                          <td className="py-2.5 ps-2 text-end">
                            <Badge variant={ex.status === "completed" ? "secondary" : "outline"}>
                              {ex.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="back-in-stock">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>
                  {tr("Inscriptions alerte retour en stock", "اشتراكات إشعارات عودة المخزون")}
                </CardTitle>
                <CardDescription>
                  {tr(
                    "Clients en attente de réapprovisionnement. Le balayage automatique envoie un e-mail ou SMS dès que le stock redevient positif.",
                    "العملاء المنتظرون لعودة المنتج. يتم إرسال الإشعار تلقائياً عند توفر المخزون.",
                  )}
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={sweepM.isPending}
                onClick={() => sweepM.mutate()}
              >
                <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                {tr("Notifier maintenant", "إرسال الآن")}
              </Button>
            </CardHeader>
            <CardContent>
              {(backInStockQ.data ?? []).length === 0 ? (
                <EmptyState
                  icon={BellRing}
                  title={tr("Aucune inscription", "لا توجد اشتراكات بعد")}
                  description={tr(
                    "Les demandes « Me prévenir au retour en stock » des fiches produit apparaîtront ici.",
                    "ستظهر هنا طلبات إشعار عودة المخزون من صفحات المنتجات.",
                  )}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pe-2 text-start">{tr("Date", "التاريخ")}</th>
                        <th className="py-2 px-2 text-start">{tr("Produit", "المنتج")}</th>
                        <th className="py-2 px-2 text-start">{tr("Contact", "جهة الاتصال")}</th>
                        <th className="py-2 px-2 text-start">{tr("Statut", "الحالة")}</th>
                        <th className="py-2 ps-2 text-end">{tr("Notifié le", "تاريخ الإشعار")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(backInStockQ.data ?? []).map((a) => (
                        <tr key={a.id} className="border-b last:border-0">
                          <td className="py-2.5 pe-2 whitespace-nowrap text-muted-foreground">
                            {formatDate(a.created_at, locale, true)}
                          </td>
                          <td className="py-2.5 px-2 font-medium">
                            {a.products?.name_fr ?? a.product_id}
                          </td>
                          <td className="py-2.5 px-2 font-mono">
                            {[a.email, a.phone].filter(Boolean).join(" · ")}
                          </td>
                          <td className="py-2.5 px-2">
                            <Badge
                              variant={a.status === "notified" ? "secondary" : "outline"}
                              className={
                                a.status === "notified"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : ""
                              }
                            >
                              {a.status === "notified"
                                ? tr("Notifié", "تم الإشعار")
                                : tr("En attente", "قيد الانتظار")}
                            </Badge>
                          </td>
                          <td className="py-2.5 ps-2 text-end whitespace-nowrap text-muted-foreground">
                            {a.notified_at ? formatDate(a.notified_at, locale, true) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="governance">
          <BreGovernancePanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
