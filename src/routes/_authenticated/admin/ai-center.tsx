import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  Gauge,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { askAiBusinessAnalyst, type AnalystResponse } from "@/lib/ai/ai-center.functions";
import {
  fetchAiApprovals,
  fetchAiRoiSummary,
  fetchAiUsageLogs,
  fetchCatalogIntelligence,
  resolveAiApprovalRpc,
  submitAiApproval,
} from "@/lib/ai/ai-center-api";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/ai-center")({
  component: AdminAiCenterPage,
});

const STARTER_QUESTIONS_FR = [
  "Quelle est notre marge brute réelle et quels produits rapportent le plus ?",
  "Quels produits présentent un risque de stock dormant à écouler ?",
  "Quel est notre taux de livraison COD actuel et où concentrer nos efforts ?",
];

const STARTER_QUESTIONS_AR = [
  "ما هو هامش الربح الإجمالي الفعلي وما هي أكثر المنتجات مبيعاً؟",
  "ما هي المنتجات ذات المخزون الراكد التي تحتاج لتخفيض تكتيكي؟",
  "ما هي نسبة التوصيل الحالية وكيف نحسن الأداء؟",
];

function AdminAiCenterPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  const [targetMarginPct, setTargetMarginPct] = useState(40);
  const [leadTimeDays, setLeadTimeDays] = useState(18);

  const [question, setQuestion] = useState("");
  const [analystHistory, setAnalystHistory] = useState<
    { question: string; response: AnalystResponse }[]
  >([]);

  const intelQuery = useQuery({
    queryKey: ["admin", "ai-center", "catalog-intel", targetMarginPct, leadTimeDays],
    queryFn: () => fetchCatalogIntelligence(targetMarginPct, leadTimeDays),
  });

  const approvalsQuery = useQuery({
    queryKey: ["admin", "ai-center", "approvals"],
    queryFn: fetchAiApprovals,
  });

  const usageQuery = useQuery({
    queryKey: ["admin", "ai-center", "usage"],
    queryFn: fetchAiUsageLogs,
  });

  const roiQuery = useQuery({
    queryKey: ["admin", "ai-center", "roi-quality"],
    queryFn: fetchAiRoiSummary,
  });

  const askMutation = useMutation({
    mutationFn: (q: string) =>
      askAiBusinessAnalyst({ data: { question: q, locale: locale === "ar" ? "ar" : "fr" } }),
    onSuccess: (res, askedQ) => {
      setAnalystHistory((prev) => [{ question: askedQ, response: res }, ...prev]);
      setQuestion("");
      qc.invalidateQueries({ queryKey: ["admin", "ai-center", "usage"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const proposePriceMutation = useMutation({
    mutationFn: submitAiApproval,
    onSuccess: () => {
      toast.success(
        tr(
          "Proposition envoyée dans la file d'approbation humaine.",
          "تم إرسال المقترح إلى قائمة الموافقة البشرية.",
        ),
      );
      qc.invalidateQueries({ queryKey: ["admin", "ai-center", "approvals"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const resolveMutation = useMutation({
    mutationFn: resolveAiApprovalRpc,
    onSuccess: (res) => {
      toast.success(
        res.status === "executed"
          ? tr("Proposition approuvée et exécutée atomiquement.", "تمت الموافقة والتنفيذ بنجاح.")
          : res.status === "approved"
            ? tr("Proposition approuvée.", "تمت الموافقة.")
            : tr("Proposition rejetée.", "تم رفض المقترح."),
      );
      qc.invalidateQueries({ queryKey: ["admin", "ai-center", "approvals"] });
      qc.invalidateQueries({ queryKey: ["admin", "ai-center", "catalog-intel"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const pendingCount = (approvalsQuery.data ?? []).filter((a) => a.status === "pending").length;
  const criticalForecasts = (intelQuery.data?.forecasts ?? []).filter(
    (f) => f.risk === "critical",
  ).length;
  const pricingAlerts = (intelQuery.data?.pricing ?? []).filter(
    (p) => p.status !== "healthy",
  ).length;
  const latestSnapshot = analystHistory[0]?.response.snapshot ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Brain}
        title={tr("Centre IA & Approbations", "مركز الذكاء الاصطناعي والموافقات")}
        description={tr(
          "Analyste business sur données SQL validées, prévision de demande, optimisation des prix et validation humaine obligatoire.",
          "محلل أعمال ببيانات SQL حقيقية، توقع الطلب، تحسين الأسعار وموافقة بشرية إلزامية.",
        )}
      />

      {/* Executive KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {tr("File d'approbation humaine", "طلبات الموافقة المعلقة")}
            </CardDescription>
            <CardTitle className="flex items-center gap-2 text-2xl">
              {pendingCount}
              {pendingCount > 0 && (
                <Badge variant="destructive" className="text-xs">
                  {tr("En attente", "معلق")}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {tr("Aucune action prix/budget sans validation", "لا تنفيذ للأسعار دون موافقة بشرية")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {tr("Alertes rupture (Forecast)", "تنبيهات نفاد المخزون")}
            </CardDescription>
            <CardTitle className="text-2xl">{criticalForecasts}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {tr(
              `Délai import simulé : ${leadTimeDays}j`,
              `مدة الاستيراد المحاكاة: ${leadTimeDays} يوم`,
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {tr("Opportunités Prix / Marge", "فرص تحسين السعر والهامش")}
            </CardDescription>
            <CardTitle className="text-2xl">{pricingAlerts}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {tr(`Marge cible : ${targetMarginPct}%`, `الهامش المستهدف: ${targetMarginPct}%`)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {tr("Requêtes IA journalisées", "استعلامات الذكاء المسجلة")}
            </CardDescription>
            <CardTitle className="text-2xl">{usageQuery.data?.length ?? 0}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {tr("Audit complet des coûts & fournisseurs IA", "تدقيق كامل للاستخدام والتكاليف")}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="analyst" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="analyst">
            <Bot className="me-1.5 h-4 w-4" />
            {tr("Analyste Business IA", "محلل الأعمال IA")}
          </TabsTrigger>
          <TabsTrigger value="forecast">
            <TrendingUp className="me-1.5 h-4 w-4" />
            {tr("Prévision Demande", "توقع الطلب")}
          </TabsTrigger>
          <TabsTrigger value="pricing">
            <Sparkles className="me-1.5 h-4 w-4" />
            {tr("Assistant Prix & Marges", "مساعد الأسعار والهوامش")}
          </TabsTrigger>
          <TabsTrigger value="approvals">
            <ShieldAlert className="me-1.5 h-4 w-4" />
            {tr("Approbations & Logs IA", "الموافقات وسجل IA")}
            {pendingCount > 0 && (
              <span className="ms-1.5 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                {pendingCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="roi">
            <Gauge className="me-1.5 h-4 w-4" />
            {tr("ROI, FinOps & Qualité IA", "العائد والجودة المالية IA")}
            {(roiQuery.data?.flaggedFeaturesCount ?? 0) > 0 && (
              <span className="ms-1.5 rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {roiQuery.data?.flaggedFeaturesCount}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: AI BUSINESS ANALYST */}
        <TabsContent value="analyst" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>
                {tr("Interroger vos chiffres réels", "اسأل عن أرقامك الحقيقية")}
              </CardTitle>
              <CardDescription>
                {tr(
                  "L'analyste interroge directement vos commandes, COGS et stocks PostgreSQL — zéro chiffre inventé.",
                  "يستعلم المحلل مباشرة من الطلبات والتكاليف والمخزون في قاعدة البيانات دون أرقام مختلقة.",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(locale === "ar" ? STARTER_QUESTIONS_AR : STARTER_QUESTIONS_FR).map((q) => (
                  <Button
                    key={q}
                    size="sm"
                    variant="outline"
                    disabled={askMutation.isPending}
                    onClick={() => askMutation.mutate(q)}
                  >
                    {q}
                  </Button>
                ))}
              </div>

              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (question.trim().length < 2) return;
                  askMutation.mutate(question.trim());
                }}
              >
                <Input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={tr(
                    "Ex: Quelle est la valeur de mon stock et ma marge brute actuelle ?",
                    "مثال: ما هي قيمة مخزوني وهامش الربح الحالي؟",
                  )}
                />
                <Button
                  type="submit"
                  disabled={askMutation.isPending || question.trim().length < 2}
                >
                  {askMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {tr("Analyser", "تحليل")}
                </Button>
              </form>

              {latestSnapshot && (
                <div className="grid gap-3 rounded-xl border bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {tr("CA Commandes Valides", "المبيعات الصالحة")}
                    </p>
                    <p className="text-base font-bold">{formatTND(latestSnapshot.revenueTnd)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {tr("Marge Brute Validée", "الربح الإجمالي")}
                    </p>
                    <p className="text-base font-bold text-emerald-700">
                      {formatTND(latestSnapshot.grossProfitTnd)} ({latestSnapshot.grossMarginPct}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {tr("Taux Livraison COD", "نسبة التوصيل")}
                    </p>
                    <p className="text-base font-bold">
                      {latestSnapshot.deliveryRatePct}% ({latestSnapshot.deliveredCount}/
                      {latestSnapshot.ordersCount})
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {tr("Valeur Stock (Coût)", "قيمة المخزون")}
                    </p>
                    <p className="text-base font-bold">
                      {formatTND(latestSnapshot.inventoryValueTnd)}
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {analystHistory.map((item, idx) => (
                  <div key={idx} className="rounded-xl border bg-card p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{item.question}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(item.response.toolsUsed ?? []).map((toolName) => (
                          <Badge key={toolName} variant="outline" className="font-mono text-[10px]">
                            {toolName}
                          </Badge>
                        ))}
                        <Badge variant="secondary">
                          {item.response.mode === "openai"
                            ? tr("OpenAI + Outils SQL", "OpenAI + أدوات SQL")
                            : tr("Moteur SQL validé", "محرك SQL موثق")}
                        </Badge>
                      </div>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-muted-foreground">
                      {item.response.answer}
                    </pre>
                    {(item.response.charts ?? []).length > 0 && (
                      <div className="grid gap-3 pt-2 md:grid-cols-2">
                        {item.response.charts.map((chart, cIdx) => (
                          <div key={cIdx} className="rounded-lg border bg-muted/20 p-3">
                            <p className="mb-2 text-xs font-semibold text-foreground">
                              {chart.title}
                            </p>
                            <ChartContainer
                              config={{
                                value: {
                                  label: chart.metricLabel,
                                  color: "var(--chart-1)",
                                },
                              }}
                              className="h-44 w-full"
                            >
                              <BarChart data={chart.data}>
                                <CartesianGrid vertical={false} />
                                <XAxis
                                  dataKey="label"
                                  tickLine={false}
                                  axisLine={false}
                                  fontSize={10}
                                />
                                <YAxis tickLine={false} axisLine={false} fontSize={10} width={45} />
                                <ChartTooltip content={<ChartTooltipContent />} />
                                <Bar
                                  dataKey="value"
                                  fill="var(--color-value)"
                                  radius={[4, 4, 0, 0]}
                                />
                              </BarChart>
                            </ChartContainer>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: DEMAND FORECASTING */}
        <TabsContent value="forecast" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle>
                  {tr("Prévision de demande 30j / 60j", "توقع الطلب لـ 30 و 60 يوماً")}
                </CardTitle>
                <CardDescription>
                  {tr(
                    "Basé sur la vélocité réelle des 30 derniers jours et le délai d'import Chine → Tunisie.",
                    "مبني على المبيعات الفعلية لآخر 30 يوماً ومدة الشحن من الصين إلى تونس.",
                  )}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="lead-time" className="text-xs">
                  {tr("Délai import (jours)", "مدة التوريد (أيام)")}
                </Label>
                <Input
                  id="lead-time"
                  type="number"
                  min={3}
                  max={90}
                  className="w-20"
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(Math.max(3, Number(e.target.value) || 18))}
                />
              </div>
            </CardHeader>
            <CardContent>
              {intelQuery.isError ? (
                <ErrorState error={intelQuery.error} onRetry={() => intelQuery.refetch()} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-start text-xs text-muted-foreground">
                        <th className="py-2 pe-3 text-start">
                          {tr("Produit / SKU", "المنتج / SKU")}
                        </th>
                        <th className="py-2 px-2 text-end">{tr("Vendu 30j", "مباع 30ي")}</th>
                        <th className="py-2 px-2 text-end">{tr("Prév. 30j", "توقع 30ي")}</th>
                        <th className="py-2 px-2 text-end">{tr("Prév. 60j", "توقع 60ي")}</th>
                        <th className="py-2 px-2 text-end">{tr("Stock dispo", "المتوفر")}</th>
                        <th className="py-2 px-2 text-end">{tr("En transit / PO", "في الطريق")}</th>
                        <th className="py-2 px-2 text-end">{tr("Couverture", "التغطية")}</th>
                        <th className="py-2 px-2 text-end">{tr("Risque", "المستوى")}</th>
                        <th className="py-2 ps-2 text-end">{tr("Réassort (PO)", "أمر شراء")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(intelQuery.data?.forecasts ?? []).map((row) => (
                        <tr key={`${row.productId}-${row.sku}`} className="border-b last:border-0">
                          <td className="py-2.5 pe-3">
                            <p className="font-medium">{row.name}</p>
                            <p className="text-xs text-muted-foreground font-mono">
                              {row.sku}
                              {row.trend === "accelerating" && (
                                <span className="ms-1.5 text-emerald-700">↗</span>
                              )}
                              {row.trend === "slowing" && (
                                <span className="ms-1.5 text-amber-700">↘</span>
                              )}
                            </p>
                          </td>
                          <td className="py-2.5 px-2 text-end">{row.sold30d}</td>
                          <td className="py-2.5 px-2 text-end font-semibold">
                            {row.forecastNext30d}
                          </td>
                          <td className="py-2.5 px-2 text-end">{row.forecastNext60d}</td>
                          <td className="py-2.5 px-2 text-end">{row.available}</td>
                          <td className="py-2.5 px-2 text-end text-primary tabular-nums">
                            {row.incomingQty > 0 ? `+${row.incomingQty}` : "0"}
                          </td>
                          <td className="py-2.5 px-2 text-end">
                            {(row.effectiveCoverDays ?? row.daysOfCover) != null
                              ? `${row.effectiveCoverDays ?? row.daysOfCover}j`
                              : "—"}
                          </td>
                          <td className="py-2.5 px-2 text-end">
                            {row.risk === "critical" && (
                              <Badge variant="destructive">{tr("Critique", "حرج")}</Badge>
                            )}
                            {row.risk === "warning" && (
                              <Badge className="bg-amber-500 text-white">
                                {tr("À surveiller", "انتباه")}
                              </Badge>
                            )}
                            {row.risk === "dead_stock" && (
                              <Badge variant="outline">{tr("Stock dormant", "راكد")}</Badge>
                            )}
                            {row.risk === "healthy" && (
                              <Badge variant="secondary">{tr("Sain", "سليم")}</Badge>
                            )}
                          </td>
                          <td className="py-2.5 ps-2 text-end">
                            {row.recommendedPoQty > 0 && row.variantId ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                disabled={proposePriceMutation.isPending}
                                onClick={() =>
                                  proposePriceMutation.mutate({
                                    action_type: "po_draft",
                                    title: `${tr("Brouillon PO", "مسودة أمر شراء")} — ${row.name} (+${row.recommendedPoQty})`,
                                    rationale: tr(
                                      `Couverture nette ${row.effectiveCoverDays ?? row.daysOfCover ?? 0}j < délai ${leadTimeDays}j (stock ${row.available} + transit ${row.incomingQty}).`,
                                      `تغطية المخزون ${row.effectiveCoverDays ?? row.daysOfCover ?? 0} يوم أقل من مهلة التوريد (${leadTimeDays} يوم).`,
                                    ),
                                    entity_type: "product",
                                    entity_id: row.productId,
                                    payload: {
                                      currency: "TND",
                                      exchange_rate: 1,
                                      origin_type: "IMPORT",
                                      notes: `Généré par Forecast v2 (couverture ${row.effectiveCoverDays ?? 0}j)`,
                                      items: [
                                        {
                                          product_id: row.productId,
                                          variant_id: row.variantId,
                                          sku: row.sku,
                                          product_name: row.name,
                                          quantity_ordered: row.recommendedPoQty,
                                          unit_cost_foreign: row.costTnd > 0 ? row.costTnd : 25,
                                          unit_weight_grams: row.weightGrams,
                                        },
                                      ],
                                    },
                                  })
                                }
                              >
                                +{row.recommendedPoQty} PO
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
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

        {/* TAB 3: PRICING & MARGIN ASSISTANT */}
        <TabsContent value="pricing" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle>
                  {tr("Assistant Prix & Protection des Marges", "مساعد التسعير وحماية الهوامش")}
                </CardTitle>
                <CardDescription>
                  {tr(
                    "Compare votre prix public avec le coût de revient (Landed Cost) réel. Les suggestions passent obligatoirement par validation humaine.",
                    "يقارن السعر بتكلفة الهبوط الفعلية. كل مقترح يمر عبر الموافقة البشرية قبل أي تعديل.",
                  )}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="target-margin" className="text-xs">
                  {tr("Marge cible (%)", "الهامش المستهدف (%)")}
                </Label>
                <Input
                  id="target-margin"
                  type="number"
                  min={10}
                  max={80}
                  className="w-20"
                  value={targetMarginPct}
                  onChange={(e) =>
                    setTargetMarginPct(Math.max(10, Math.min(80, Number(e.target.value) || 40)))
                  }
                />
              </div>
            </CardHeader>
            <CardContent>
              {intelQuery.isError ? (
                <ErrorState error={intelQuery.error} onRetry={() => intelQuery.refetch()} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        <th className="py-2 pe-3 text-start">{tr("Produit", "المنتج")}</th>
                        <th className="py-2 px-2 text-end">{tr("Coût réel", "التكلفة")}</th>
                        <th className="py-2 px-2 text-end">{tr("Prix actuel", "السعر الحالي")}</th>
                        <th className="py-2 px-2 text-end">{tr("Marge", "الهامش")}</th>
                        <th className="py-2 px-2 text-end">
                          {tr("Prix suggéré", "السعر المقترح")}
                        </th>
                        <th className="py-2 ps-3 text-end">{tr("Action", "إجراء")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(intelQuery.data?.pricing ?? []).map((p) => (
                        <tr key={p.productId} className="border-b last:border-0">
                          <td className="py-3 pe-3">
                            <p className="font-medium">{p.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {locale === "ar" ? p.rationaleAr : p.rationaleFr}
                            </p>
                          </td>
                          <td className="py-3 px-2 text-end">{formatTND(p.costTnd)}</td>
                          <td className="py-3 px-2 text-end">{formatTND(p.sellingPriceTnd)}</td>
                          <td className="py-3 px-2 text-end">
                            <Badge
                              variant={
                                p.status === "low_margin"
                                  ? "destructive"
                                  : p.status === "overpriced_slow"
                                    ? "outline"
                                    : "secondary"
                              }
                            >
                              {p.marginPct}%
                            </Badge>
                          </td>
                          <td className="py-3 px-2 text-end font-semibold">
                            {formatTND(p.suggestedPriceTnd)}
                            {p.priceDeltaTnd !== 0 && (
                              <span className="ms-1 inline-flex items-center text-xs text-muted-foreground">
                                {p.priceDeltaTnd > 0 ? (
                                  <TrendingUp className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <TrendingDown className="h-3 w-3 text-amber-600" />
                                )}
                              </span>
                            )}
                          </td>
                          <td className="py-3 ps-3 text-end">
                            <Button
                              size="sm"
                              variant={p.priceDeltaTnd !== 0 ? "default" : "outline"}
                              disabled={proposePriceMutation.isPending}
                              onClick={() =>
                                proposePriceMutation.mutate({
                                  action_type: "price_update",
                                  title: `${tr("Ajustement prix", "تعديل سعر")} — ${p.name}`,
                                  rationale: locale === "ar" ? p.rationaleAr : p.rationaleFr,
                                  entity_type: "product",
                                  entity_id: p.productId,
                                  payload: {
                                    product_id: p.productId,
                                    sku: p.sku,
                                    current_price_tnd: p.sellingPriceTnd,
                                    suggested_price_tnd:
                                      p.priceDeltaTnd !== 0
                                        ? p.suggestedPriceTnd
                                        : Math.max(1, p.sellingPriceTnd + 2),
                                    margin_pct: p.marginPct,
                                  },
                                })
                              }
                            >
                              {tr("Proposer pour approbation", "اقتراح للموافقة")}
                            </Button>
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

        {/* TAB 4: HUMAN APPROVAL QUEUE & AI USAGE LOGS */}
        <TabsContent value="approvals" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{tr("File d'approbation humaine", "قائمة الموافقات البشرية")}</CardTitle>
              <CardDescription>
                {tr(
                  "Approuver une proposition prix l'applique atomiquement au catalogue et enregistre l'événement dans le journal d'audit.",
                  "الموافقة على مقترح سعر تطبقه فوراً وتسجل العملية في سجل التدقيق.",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {approvalsQuery.isError ? (
                <ErrorState error={approvalsQuery.error} onRetry={() => approvalsQuery.refetch()} />
              ) : (approvalsQuery.data ?? []).length === 0 ? (
                <EmptyState
                  icon={ShieldAlert}
                  title={tr("Aucune proposition IA pour le moment", "لا توجد مقترحات حالياً")}
                  description={tr(
                    "Soumettez une suggestion depuis l'onglet Assistant Prix & Marges.",
                    "أرسل مقترحاً من تبويب مساعد الأسعار والهوامش.",
                  )}
                />
              ) : (
                <div className="space-y-3">
                  {(approvalsQuery.data ?? []).map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{a.title}</span>
                          <Badge
                            variant={
                              a.status === "pending"
                                ? "default"
                                : a.status === "executed" || a.status === "approved"
                                  ? "secondary"
                                  : "destructive"
                            }
                          >
                            {a.status}
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {a.action_type}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{a.rationale}</p>
                        {a.payload && typeof a.payload["suggested_price_tnd"] === "number" && (
                          <p className="text-xs font-medium">
                            {tr("Prix actuel :", "السعر الحالي:")}{" "}
                            {formatTND(Number(a.payload["current_price_tnd"] ?? 0))} →{" "}
                            <span className="text-primary">
                              {formatTND(Number(a.payload["suggested_price_tnd"]))}
                            </span>
                          </p>
                        )}
                      </div>
                      {a.status === "pending" && (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            disabled={resolveMutation.isPending}
                            onClick={() =>
                              resolveMutation.mutate({
                                approvalId: a.id,
                                decision: "approved",
                                note: "Approuvé depuis Centre IA",
                              })
                            }
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {tr("Approuver & Exécuter", "موافقة وتنفيذ")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={resolveMutation.isPending}
                            onClick={() =>
                              resolveMutation.mutate({
                                approvalId: a.id,
                                decision: "rejected",
                                note: "Rejeté depuis Centre IA",
                              })
                            }
                          >
                            <XCircle className="h-4 w-4" />
                            {tr("Rejeter", "رفض")}
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-primary" />
                {tr("Journal d'utilisation IA", "سجل استخدام الذكاء الاصطناعي")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(usageQuery.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {tr("Aucune exécution IA enregistrée.", "لا توجد عمليات مسجلة بعد.")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pe-2 text-start">{tr("Date", "التاريخ")}</th>
                        <th className="py-2 px-2 text-start">{tr("Module", "الوحدة")}</th>
                        <th className="py-2 px-2 text-start">{tr("Moteur", "المحرك")}</th>
                        <th className="py-2 px-2 text-start">
                          {tr("Question / Résumé", "الملخص")}
                        </th>
                        <th className="py-2 ps-2 text-end">{tr("Tokens", "الرموز")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(usageQuery.data ?? []).map((log) => (
                        <tr key={log.id} className="border-b last:border-0">
                          <td className="py-2 pe-2 whitespace-nowrap text-muted-foreground">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="py-2 px-2 font-mono">{log.feature}</td>
                          <td className="py-2 px-2">{log.provider}</td>
                          <td className="py-2 px-2 max-w-xs truncate">
                            {log.prompt_summary ?? "—"}
                          </td>
                          <td className="py-2 ps-2 text-end">{log.tokens_used}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: ROI, FINOPS & QUALITY GOVERNANCE */}
        <TabsContent value="roi" className="space-y-6">
          {(roiQuery.data?.flaggedFeaturesCount ?? 0) > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                <div>
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    {tr(
                      `${roiQuery.data?.flaggedFeaturesCount} module(s) IA ont un taux d'approbation < 50%`,
                      `${roiQuery.data?.flaggedFeaturesCount} وحدة ذكاء اصطناعي بنسبة قبول أقل من 50%`,
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    {tr(
                      "Révisez leurs prompts ou désactivez temporairement le module dans les paramètres FinOps.",
                      "راجع الإعدادات أو أوقف الوحدة مؤقتاً من صفحة الإعدادات.",
                    )}
                  </p>
                </div>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/admin/settings">
                  {tr("Gérer les interrupteurs IA", "إدارة مفاتيح IA")}
                </Link>
              </Button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {tr("Coût IA estimé (mois en cours)", "التكلفة المقدرة هذا الشهر")}
                </CardDescription>
                <CardTitle className="font-mono text-2xl">
                  ${(roiQuery.data?.monthlyCostUsd ?? 0).toFixed(4)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Plafond FinOps contrôlé côté serveur", "مراقبة الميزانية تلقائياً")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {tr("Taux d'approbation humain 👍", "نسبة رضا المستخدمين 👍")}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {roiQuery.data?.overallAcceptancePct != null
                    ? `${roiQuery.data.overallAcceptancePct}%`
                    : "—"}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {roiQuery.data?.totalFeedbackCount ?? 0} {tr("retours enregistrés", "تقييم مسجل")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {tr("Taux de Cache & Tier-0", "نسبة التخزين المؤقت والمحلي")}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {roiQuery.data?.cacheHitRatePct ?? 0}%{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    (+{roiQuery.data?.fallbackRatePct ?? 0}% Tier-0)
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Économie directe de tokens LLM", "توفير مباشر لاستهلاك الرموز")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {tr("Latence moyenne IA", "متوسط سرعة الاستجابة")}
                </CardDescription>
                <CardTitle className="text-2xl">{roiQuery.data?.avgLatencyMs ?? 0} ms</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Mesurée via télémétrie serveur", "مقاسة عبر الخادم")}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>
                {tr(
                  "Qualité, Coût & Adoption par fonctionnalité IA",
                  "الجودة والتكلفة حسب كل وحدة ذكاء اصطناعي",
                )}
              </CardTitle>
              <CardDescription>
                {tr(
                  "Tout module passant sous 50% d'avis positifs (minimum 2 votes) passe automatiquement en statut « À réviser ».",
                  "أي وحدة تقل نسبة قبولها عن 50% تُعلّم تلقائياً للمراجعة.",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {(roiQuery.data?.byFeature ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {tr(
                    "Aucune métrique par module enregistrée pour le moment.",
                    "لا توجد بيانات مسجلة بعد.",
                  )}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pe-2 text-start">{tr("Module IA", "الوحدة")}</th>
                        <th className="py-2 px-2 text-end">{tr("Appels", "الطلبات")}</th>
                        <th className="py-2 px-2 text-end">{tr("Latence moy.", "السرعة")}</th>
                        <th className="py-2 px-2 text-end">{tr("Coût USD", "التكلفة")}</th>
                        <th className="py-2 px-2 text-end">{tr("Avis 👍 / 👎", "التقييمات")}</th>
                        <th className="py-2 ps-2 text-end">{tr("Statut Qualité", "الحالة")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(roiQuery.data?.byFeature ?? []).map((row) => (
                        <tr key={row.feature} className="border-b last:border-0">
                          <td className="py-2.5 pe-2 font-mono font-medium">{row.feature}</td>
                          <td className="py-2.5 px-2 text-end">{row.requests}</td>
                          <td className="py-2.5 px-2 text-end">{row.avgLatencyMs} ms</td>
                          <td className="py-2.5 px-2 text-end font-mono">
                            ${row.costUsd.toFixed(4)}
                          </td>
                          <td className="py-2.5 px-2 text-end">
                            <span className="inline-flex items-center gap-1 text-emerald-600">
                              <ThumbsUp className="h-3 w-3" /> {row.upCount}
                            </span>{" "}
                            /{" "}
                            <span className="inline-flex items-center gap-1 text-destructive">
                              <ThumbsDown className="h-3 w-3" /> {row.downCount}
                            </span>
                          </td>
                          <td className="py-2.5 ps-2 text-end">
                            {row.needsReview ? (
                              <Badge variant="destructive" className="text-[10px]">
                                {tr(
                                  `À réviser (${row.acceptancePct}%)`,
                                  `للمراجعة (${row.acceptancePct}%)`,
                                )}
                              </Badge>
                            ) : row.acceptancePct != null ? (
                              <Badge variant="secondary" className="text-[10px]">
                                {row.acceptancePct}% OK
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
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
      </Tabs>
    </div>
  );
}
