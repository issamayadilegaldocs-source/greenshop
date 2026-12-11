import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useServerFn } from "@tanstack/react-start";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";
import { testConnector } from "@/lib/ops/connector-health.functions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
const tbl = (name: string) => sb.from(name);

const CONNECTORS = [
  { code: "email", fr: "E-mail transactionnel", ar: "البريد الإلكتروني" },
  { code: "sms_whatsapp", fr: "SMS / WhatsApp", ar: "الرسائل وواتساب" },
  { code: "aramex_tn", fr: "Transporteur Aramex", ar: "شركة أرامكس" },
  { code: "online_payment", fr: "Paiement en ligne", ar: "الدفع الإلكتروني" },
  { code: "openai", fr: "Rédaction IA", ar: "الذكاء الاصطناعي" },
] as const;

export function IncidentsAndConnectorsPanel() {
  const { locale, tr } = useI18n();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [category, setCategory] = useState("operations");

  const incidentsQ = useQuery({
    queryKey: ["admin", "ops-incidents"],
    queryFn: async () => {
      const { data, error } = await tbl("ops_incidents")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Array<{
        id: string;
        severity: string;
        category: string;
        title: string;
        status: string;
        created_at: string;
      }>;
    },
  });

  const healthQ = useQuery({
    queryKey: ["admin", "connector-health"],
    queryFn: async () => {
      const { data, error } = await tbl("connector_health_checks").select("*");
      if (error) throw error;
      return new Map(
        (
          (data ?? []) as Array<{
            connector_code: string;
            last_status: string;
            last_success_at: string | null;
            last_error: string | null;
            degraded_mode: boolean;
            consecutive_failures?: number;
          }>
        ).map((r) => [r.connector_code, r]),
      );
    },
  });

  const createIncMut = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("missing_title");
      const { error } = await tbl("ops_incidents").insert({
        title: title.trim(),
        severity,
        category,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle("");
      toast.success(tr("Incident créé", "تم تسجيل الحادث"));
      void qc.invalidateQueries({ queryKey: ["admin", "ops-incidents"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const updateIncMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await tbl("ops_incidents")
        .update({
          status,
          ...(status === "resolved" ? { resolved_at: new Date().toISOString() } : {}),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "ops-incidents"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const runTestConnector = useServerFn(testConnector);
  const testConnMut = useMutation({
    mutationFn: async (code: string) => runTestConnector({ data: { code } }),
    onSuccess: (res) => {
      if (res.status === "not_configured") {
        toast.info(
          tr(
            "Connecteur non configuré (aucune panne enregistrée).",
            "الموصل غير مهيأ (لم يتم تسجيل عطل).",
          ),
        );
      } else if (res.status === "ok") {
        toast.success(
          tr(
            `Connecteur opérationnel (${res.latencyMs ?? 0} ms)`,
            `الموصل يعمل بنجاح (${res.latencyMs ?? 0} مللي ثانية)`,
          ),
        );
      } else if (res.status === "auth_error") {
        toast.error(
          tr(
            "Clé refusée, à vérifier dans la Configuration.",
            "تم رفض المفتاح، يرجى التحقق منه في الإعدادات.",
          ),
        );
      } else {
        toast.error(
          tr(
            `Échec du test connecteur (${res.detail ?? "erreur"})`,
            `فشل اختبار الموصل (${res.detail ?? "خطأ"})`,
          ),
        );
      }
      void qc.invalidateQueries({ queryKey: ["admin", "connector-health"] });
      void qc.invalidateQueries({ queryKey: ["admin", "ops-incidents"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const backupQ = useQuery({
    queryKey: ["admin", "last-backup-run"],
    queryFn: async () => {
      const { data, error } = await tbl("backup_runs")
        .select("id, status, size_bytes, created_at")
        .eq("status", "success")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return data as {
        id: string;
        status: string;
        size_bytes: number | null;
        created_at: string;
      } | null;
    },
  });

  const lastBackup = backupQ.data;
  const backupStale =
    !lastBackup || Date.now() - new Date(lastBackup.created_at).getTime() > 48 * 3_600_000;

  const openCount = (incidentsQ.data ?? []).filter((i) => i.status !== "resolved").length;

  return (
    <div className="space-y-6">
      {/* B2: Last successful backup status */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
          <div>
            <p className="font-semibold">
              {tr("Dernière sauvegarde réussie", "آخر نسخة احتياطية ناجحة")} :{" "}
              {lastBackup
                ? new Date(lastBackup.created_at).toLocaleString(
                    locale === "ar" ? "ar-TN" : "fr-TN",
                  )
                : tr("Aucune sauvegarde enregistrée", "لم يتم تسجيل أي نسخة احتياطية بعد")}
            </p>
            {lastBackup?.size_bytes ? (
              <p className="text-[11px] text-muted-foreground">
                {(lastBackup.size_bytes / 1024 / 1024).toFixed(2)} Mo
              </p>
            ) : null}
          </div>
          <Badge variant={backupStale ? "destructive" : "secondary"}>
            {backupStale ? tr("Alerte (> 48 h)", "تنبيه (> 48 ساعة)") : tr("À jour", "محدّث")}
          </Badge>
        </CardContent>
      </Card>
      {/* B9: Connector health & degraded mode */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-[#154734]" />
            {tr("Santé des connecteurs & mode dégradé", "حالة الموصلات والوضع الاحتياطي")}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CONNECTORS.map((c) => {
            const h = healthQ.data?.get(c.code);
            return (
              <div key={c.code} className="space-y-2 rounded-xl border p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{tr(c.fr, c.ar)}</span>
                  {h?.last_error === "auth_error" ? (
                    <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                      {tr("Clé refusée", "مفتاح مرفوض")}
                    </Badge>
                  ) : h?.degraded_mode ? (
                    <Badge variant="destructive">{tr("Mode dégradé", "وضع احتياطي")}</Badge>
                  ) : h?.last_status === "ok" ? (
                    <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                      <CheckCircle2 className="me-1 h-3 w-3" /> OK
                    </Badge>
                  ) : (
                    <Badge variant="outline">
                      {h?.last_status ?? tr("Non testé", "غير مختبر")}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {h?.last_success_at
                    ? `${tr("Dernier succès :", "آخر نجاح:")} ${new Date(h.last_success_at).toLocaleString(locale === "ar" ? "ar-TN" : "fr-TN")}`
                    : tr("Aucun test réussi enregistré", "لا يوجد اختبار ناجح بعد")}
                </p>
                {h?.last_error === "auth_error" ? (
                  <p className="text-[11px] font-medium text-amber-800">
                    {tr(
                      "Clé refusée, à vérifier dans la Configuration",
                      "تم رفض المفتاح، يرجى التحقق منه في الإعدادات",
                    )}
                  </p>
                ) : (
                  h?.last_error && <p className="text-[11px] text-destructive">{h.last_error}</p>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 w-full gap-1 text-xs"
                  disabled={testConnMut.isPending}
                  onClick={() => testConnMut.mutate(c.code)}
                >
                  <RefreshCw className="h-3 w-3" />
                  {tr("Tester", "اختبار")}
                </Button>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* B11: Ops incidents queue */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            {tr("File d'incidents opérationnels", "سجل الحوادث التشغيلية")}
          </CardTitle>
          <Badge variant={openCount > 0 ? "destructive" : "outline"}>
            {openCount} {tr("ouvert(s)", "مفتوح")}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2">
            <Input
              className="h-8 min-w-52 flex-1 text-xs"
              placeholder={tr("Décrire l'incident…", "وصف الحادث…")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <select
              className="h-8 rounded-md border bg-background px-2 text-xs"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as typeof severity)}
            >
              <option value="low">{tr("Faible", "منخفض")}</option>
              <option value="medium">{tr("Moyen", "متوسط")}</option>
              <option value="high">{tr("Élevé", "مرتفع")}</option>
              <option value="critical">{tr("Critique", "حرج")}</option>
            </select>
            <Input
              className="h-8 w-32 text-xs"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <Button
              size="sm"
              className="h-8 gap-1"
              disabled={!title.trim() || createIncMut.isPending}
              onClick={() => createIncMut.mutate()}
            >
              <Plus className="h-3.5 w-3.5" />
              {tr("Créer", "إضافة")}
            </Button>
          </div>

          <div className="divide-y rounded-lg border">
            {(incidentsQ.data ?? []).length === 0 ? (
              <p className="p-3 text-xs text-muted-foreground">
                {tr("Aucun incident enregistré.", "لا توجد حوادث مسجلة.")}
              </p>
            ) : (
              (incidentsQ.data ?? []).map((inc) => (
                <div
                  key={inc.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      [{inc.severity.toUpperCase()}] {inc.title}
                    </p>
                    <p className="text-muted-foreground">
                      {inc.category} ·{" "}
                      {new Date(inc.created_at).toLocaleString(locale === "ar" ? "ar-TN" : "fr-TN")}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={inc.status === "resolved" ? "secondary" : "destructive"}>
                      {inc.status}
                    </Badge>
                    {inc.status === "open" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => updateIncMut.mutate({ id: inc.id, status: "acknowledged" })}
                      >
                        {tr("Prendre en charge", "قيد المعالجة")}
                      </Button>
                    )}
                    {inc.status !== "resolved" && (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => updateIncMut.mutate({ id: inc.id, status: "resolved" })}
                      >
                        {tr("Résoudre", "تم الحل")}
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
