import { HomepageHistory } from "@/components/admin/HomepageHistory";
import { NavLinksCard } from "@/components/admin/NavLinksCard";
import { ThemesCard } from "@/components/admin/ThemesCard";
import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { MaintenanceCard } from "@/components/admin/MaintenanceCard";
import { RetentionCard } from "@/components/admin/crm/RetentionCard";
import { CrmRulesCard } from "@/components/admin/crm/CrmRulesCard";
import { DeliveryCampaigns } from "@/components/admin/DeliveryCampaigns";
import { HomepageCmsPanel } from "@/components/admin/HomepageEditor";
import { WeightFeeSettings } from "@/components/admin/WeightFeeSettings";
import { OperationsSettings } from "@/components/admin/OperationsSettings";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  LayoutGrid,
  Loader2,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  X,
  Zap,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { AuditLogsPanel, RbacRolesPanel } from "@/components/admin/settings/RbacAuditCmsPanels";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-rbac";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { aiBudgetAlertPct } from "@/lib/config-center";
import { getAiSettingsStatus, saveAiSettings, testAiConnection } from "@/lib/ai-settings.functions";

export const Route = createFileRoute("/_authenticated/admin/settings")({
  head: () => ({
    meta: [
      { title: "Paramètres — Maison Noura" },
      { name: "description", content: "Livraison, contact, retours et équipe de la boutique." },
      { property: "og:title", content: "Paramètres — Maison Noura" },
      { property: "og:description", content: "Administration Maison Noura." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  // ?tab=rbac etc.: lets the Système hub open a given section.
  validateSearch: (search: Record<string, unknown>): { tab?: string } =>
    typeof search["tab"] === "string" ? { tab: search["tab"] } : {},
  component: SettingsPage,
});

function SettingsPage() {
  const { tr } = useI18n();
  const { isAdmin, can } = useAuth();
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <div className="space-y-6">
      <PageHeader
        icon={Settings}
        title={tr("Paramètres & Sécurité", "الإعدادات والأمان")}
        description={tr(
          "Boutique, clés IA, matrice RBAC 10 rôles, page d'accueil CMS et journal d'audit.",
          "المتجر، مفاتيح الذكاء الاصطناعي، مصفوفة الصلاحيات، الصفحة الرئيسية وسجل التدقيق.",
        )}
      />
      {isAdmin ? (
        <Tabs
          value={tab ?? "store"}
          onValueChange={(next) => void navigate({ search: { tab: next }, replace: true })}
          orientation="vertical"
          className="grid items-start gap-6 lg:grid-cols-[240px_1fr]"
        >
          <div className="rounded-xl border bg-card p-2 shadow-card lg:sticky lg:top-20">
            <p className="hidden px-2.5 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:block">
              {tr("Configuration", "الإعدادات")}
            </p>
            <TabsList className="flex h-auto w-full flex-row flex-wrap justify-start gap-1 bg-transparent p-0 lg:flex-col lg:items-stretch">
              <TabsTrigger
                value="store"
                className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Settings className="h-4 w-4 shrink-0" />
                {tr("Boutique & Livraison", "المتجر والتوصيل")}
              </TabsTrigger>
              <TabsTrigger
                value="ai"
                className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                {tr("IA & Clés API", "الذكاء الاصطناعي")}
              </TabsTrigger>
              <TabsTrigger
                value="rbac"
                className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Shield className="h-4 w-4 shrink-0" />
                {tr("Rôles & Permissions", "الأدوار والصلاحيات")}
              </TabsTrigger>
              <TabsTrigger
                value="mfa"
                className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <KeyRound className="h-4 w-4 shrink-0" />
                {tr("Sécurité & MFA", "الأمان وMFA")}
              </TabsTrigger>
              <TabsTrigger
                value="cms"
                className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <LayoutGrid className="h-4 w-4 shrink-0" />
                {tr("Page d'accueil CMS", "الصفحة الرئيسية CMS")}
              </TabsTrigger>
              <TabsTrigger
                value="audit"
                className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <FileText className="h-4 w-4 shrink-0" />
                {tr("Journal d'audit", "سجل التدقيق")}
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="min-w-0">
            <TabsContent value="store" className="mt-0 space-y-6">
              <StoreSettingsCard readOnly={!can("settings.manage")} />
              <TeamCard />
              {can("settings.manage") && <CrmRulesCard />}
              {isAdmin && <MaintenanceCard />}
              {isAdmin && <RetentionCard />}
            </TabsContent>
            <TabsContent value="ai" className="mt-0">
              <AiSettingsCard />
            </TabsContent>
            <TabsContent value="rbac" className="mt-0">
              <RbacRolesPanel />
            </TabsContent>
            <TabsContent value="mfa" className="mt-0">
              <MfaSecurityPanel />
            </TabsContent>
            <TabsContent value="cms" className="mt-0 space-y-6">
              <HomepageCmsPanel />
              {isAdmin && <HomepageHistory />}
              {isAdmin && <NavLinksCard />}
              {isAdmin && <ThemesCard />}
              {isAdmin && <MediaLibrary />}
            </TabsContent>
            <TabsContent value="audit" className="mt-0">
              <AuditLogsPanel />
            </TabsContent>
          </div>
        </Tabs>
      ) : tab === "mfa" ? (
        <MfaSecurityPanel />
      ) : (
        <StoreSettingsCard readOnly={!can("settings.manage")} />
      )}
    </div>
  );
}

/** Who last changed the store settings (cahier des charges §12). Empty without journal access. */
function LastSettingsChange() {
  const { tr, locale } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "settings", "last-change"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("actor_email, created_at")
        .eq("entity", "store_settings")
        .not("actor_email", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (!q.data) return null;
  return (
    <p className="px-5 pb-4 text-xs text-muted-foreground">
      {tr("Dernière modification :", "آخر تعديل:")} {q.data.actor_email} ·{" "}
      {formatDate(q.data.created_at, locale)}
    </p>
  );
}

function StoreSettingsCard({ readOnly }: { readOnly: boolean }) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("store_settings").select("*").single();
      if (error) throw error;
      return data;
    },
  });
  const [form, setForm] = useState({
    delivery_fee: "0",
    free_delivery_threshold: "",
    support_phone: "",
    support_email: "",
    default_low_stock_threshold: "5",
    unconfirmed_alert_hours: "24",
    return_window_days: "14",
    announcement_fr: "",
    announcement_ar: "",
    delivery_cities: [] as string[],
  });
  const [newCity, setNewCity] = useState("");
  // Columns added by migrations 0050/0051; read untyped until `npm run db:types` is rerun.
  const [ext, setExt] = useState({
    require_phone_otp: false,
    sms_provider: "log",
    notify_channels: ["email", "sms"] as string[],
  });

  useEffect(() => {
    if (!q.data) return;
    const row = q.data as unknown as Record<string, unknown>;
    setExt({
      require_phone_otp: row["require_phone_otp"] === true,
      sms_provider:
        typeof row["sms_provider"] === "string" ? (row["sms_provider"] as string) : "log",
      notify_channels: Array.isArray(row["notify_channels"])
        ? (row["notify_channels"] as string[])
        : ["email", "sms"],
    });
    setForm({
      delivery_fee: String(q.data.delivery_fee),
      free_delivery_threshold:
        q.data.free_delivery_threshold == null ? "" : String(q.data.free_delivery_threshold),
      support_phone: q.data.support_phone ?? "",
      support_email: q.data.support_email ?? "",
      default_low_stock_threshold: String(q.data.default_low_stock_threshold),
      unconfirmed_alert_hours: String(q.data.unconfirmed_alert_hours),
      return_window_days: String(q.data.return_window_days),
      announcement_fr: q.data.announcement_fr ?? "",
      announcement_ar: q.data.announcement_ar ?? "",
      delivery_cities: q.data.delivery_cities ?? [],
    });
  }, [q.data]);

  const save = useMutation({
    mutationFn: async () => {
      const fee = Number(form.delivery_fee);
      const threshold =
        form.free_delivery_threshold.trim() === "" ? null : Number(form.free_delivery_threshold);
      const low = Number(form.default_low_stock_threshold);
      const days = Number(form.return_window_days);
      const hours = Number(form.unconfirmed_alert_hours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 720)
        throw new Error(tr("Délai de confirmation invalide (1–720 h).", "مدة التأكيد غير صالحة."));
      if (!Number.isFinite(fee) || fee < 0)
        throw new Error(tr("Frais de livraison invalides.", "رسوم توصيل غير صالحة."));
      if (threshold !== null && (!Number.isFinite(threshold) || threshold < 0))
        throw new Error(tr("Seuil invalide.", "حد غير صالح."));
      if (!Number.isInteger(low) || low < 0)
        throw new Error(tr("Seuil de stock invalide.", "حد المخزون غير صالح."));
      if (!Number.isInteger(days) || days < 0 || days > 365)
        throw new Error(tr("Délai de retour invalide (0–365).", "مدة إرجاع غير صالحة."));
      if (form.support_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.support_email))
        throw new Error(tr("E-mail invalide.", "بريد غير صالح."));
      const { error } = await supabase
        .from("store_settings")
        .update({
          delivery_fee: fee,
          free_delivery_threshold: threshold,
          support_phone: form.support_phone.trim() || null,
          support_email: form.support_email.trim() || null,
          default_low_stock_threshold: low,
          return_window_days: days,
          announcement_fr: form.announcement_fr.trim() || null,
          announcement_ar: form.announcement_ar.trim() || null,
          delivery_cities: form.delivery_cities,
        })
        .eq("id", true);
      if (error) throw error;
      const { error: extError } = await (
        supabase as unknown as {
          from: (t: string) => {
            update: (v: Record<string, unknown>) => {
              eq: (c: string, v: boolean) => PromiseLike<{ error: { message: string } | null }>;
            };
          };
        }
      )
        .from("store_settings")
        .update({ ...ext, unconfirmed_alert_hours: hours })
        .eq("id", true);
      if (extError) throw new Error(extError.message);
    },
    onSuccess: () => {
      toast.success(tr("Paramètres enregistrés", "تم حفظ الإعدادات"));
      qc.invalidateQueries({ queryKey: ["admin", "settings"] });
      qc.invalidateQueries({ queryKey: ["public"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading) return <Skeleton className="h-96 rounded-2xl" />;

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border bg-card shadow-card">
      <fieldset disabled={readOnly} className="grid gap-6 p-5 md:grid-cols-2">
        <div className="space-y-4">
          <p className="font-semibold">{tr("Livraison & paiement", "التوصيل والدفع")}</p>
          <div className="rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary">
            {tr(
              "Mode de paiement : paiement à la livraison (main à main) uniquement.",
              "طريقة الدفع: الدفع عند الاستلام فقط (يداً بيد).",
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fee">{tr("Frais de livraison (DT)", "رسوم التوصيل (د.ت)")}</Label>
              <Input
                id="fee"
                type="number"
                step="0.001"
                min={0}
                value={form.delivery_fee}
                onChange={(e) => setForm({ ...form, delivery_fee: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="free">{tr("Gratuite dès (DT)", "مجاني ابتداءً من (د.ت)")}</Label>
              <Input
                id="free"
                type="number"
                step="0.001"
                min={0}
                placeholder={tr("Jamais", "أبداً")}
                value={form.free_delivery_threshold}
                onChange={(e) => setForm({ ...form, free_delivery_threshold: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ret">{tr("Délai de retour (jours)", "مدة الإرجاع (أيام)")}</Label>
              <Input
                id="ret"
                type="number"
                min={0}
                max={365}
                value={form.return_window_days}
                onChange={(e) => setForm({ ...form, return_window_days: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="low">{tr("Seuil stock faible", "حد المخزون المنخفض")}</Label>
              <Input
                id="low"
                type="number"
                min={0}
                value={form.default_low_stock_threshold}
                onChange={(e) => setForm({ ...form, default_low_stock_threshold: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="unconfirmed">
              {tr(
                "Alerter si commande non confirmée après (heures)",
                "تنبيه عند عدم التأكيد بعد (ساعات)",
              )}
            </Label>
            <Input
              id="unconfirmed"
              type="number"
              min={1}
              max={720}
              value={form.unconfirmed_alert_hours}
              onChange={(e) => setForm({ ...form, unconfirmed_alert_hours: e.target.value })}
            />
          </div>
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="otp-required">
                  {tr("Vérifier le téléphone par SMS (OTP)", "التحقق من الهاتف برمز SMS")}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Le client saisit un code à 6 chiffres avant de commander.",
                    "يدخل الحريف رمزاً من 6 أرقام قبل إتمام الطلب.",
                  )}
                </p>
              </div>
              <Switch
                id="otp-required"
                checked={ext.require_phone_otp}
                onCheckedChange={(v) => setExt({ ...ext, require_phone_otp: v })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{tr("Fournisseur SMS", "مزوّد الرسائل القصيرة")}</Label>
              <Select
                value={ext.sms_provider}
                onValueChange={(v) => setExt({ ...ext, sms_provider: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="log">
                    {tr("Aucun (test, rien n'est envoyé)", "بدون (اختبار)")}
                  </SelectItem>
                  <SelectItem value="twilio">Twilio</SelectItem>
                  <SelectItem value="generic">
                    {tr("Passerelle HTTP générique", "بوابة HTTP عامة")}
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {tr(
                  "Les clés (TWILIO_*, SMS_API_*) se règlent dans les variables d'environnement du serveur.",
                  "تُضبط المفاتيح (TWILIO_*، SMS_API_*) في متغيرات بيئة الخادم.",
                )}
              </p>
            </div>
            <div className="space-y-2">
              <Label>{tr("Notifications de commande", "إشعارات الطلب")}</Label>
              {(["email", "sms", "whatsapp"] as const).map((ch) => (
                <div key={ch} className="flex items-center justify-between">
                  <span className="text-sm">
                    {ch === "email" ? "E-mail" : ch === "sms" ? "SMS" : "WhatsApp (Cloud API)"}
                  </span>
                  <Switch
                    aria-label={ch}
                    checked={ext.notify_channels.includes(ch)}
                    onCheckedChange={(v) =>
                      setExt({
                        ...ext,
                        notify_channels: v
                          ? [...ext.notify_channels.filter((c) => c !== ch), ch]
                          : ext.notify_channels.filter((c) => c !== ch),
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>
              {tr("Villes de livraison", "مدن التوصيل")} ({form.delivery_cities.length})
            </Label>
            <div className="flex flex-wrap gap-1.5 rounded-lg border p-2">
              {form.delivery_cities.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs"
                >
                  {c}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          delivery_cities: form.delivery_cities.filter((x) => x !== c),
                        })
                      }
                      aria-label={tr("Retirer", "إزالة")}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder={tr("Ajouter une ville", "إضافة مدينة")}
                maxLength={80}
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const c = newCity.trim();
                  if (c && !form.delivery_cities.includes(c))
                    setForm({ ...form, delivery_cities: [...form.delivery_cities, c] });
                  setNewCity("");
                }}
              >
                {tr("Ajouter", "إضافة")}
              </Button>
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <p className="font-semibold">{tr("Contact & bandeau", "الاتصال والشريط")}</p>
          <div className="space-y-1.5">
            <Label htmlFor="phone">{tr("Téléphone service client", "هاتف خدمة الحرفاء")}</Label>
            <Input
              id="phone"
              dir="ltr"
              maxLength={20}
              value={form.support_phone}
              onChange={(e) => setForm({ ...form, support_phone: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mail">{tr("E-mail service client", "بريد خدمة الحرفاء")}</Label>
            <Input
              id="mail"
              type="email"
              dir="ltr"
              value={form.support_email}
              onChange={(e) => setForm({ ...form, support_email: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="afr">
              {tr("Bandeau d'annonce (français)", "شريط الإعلان (فرنسية)")}
            </Label>
            <Input
              id="afr"
              maxLength={160}
              value={form.announcement_fr}
              onChange={(e) => setForm({ ...form, announcement_fr: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="aar">{tr("Bandeau d'annonce (arabe)", "شريط الإعلان (عربية)")}</Label>
            <Input
              id="aar"
              dir="rtl"
              maxLength={160}
              value={form.announcement_ar}
              onChange={(e) => setForm({ ...form, announcement_ar: e.target.value })}
            />
          </div>
        </div>
      </fieldset>
      <LastSettingsChange />
      <OperationsSettings />
      <WeightFeeSettings />
      <DeliveryCampaigns />
      {!readOnly && (
        <div className="flex justify-end border-t px-5 py-4">
          <Button disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />}
            {tr("Enregistrer", "حفظ")}
          </Button>
        </div>
      )}
    </form>
  );
}

function AiSettingsCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["admin", "ai-settings"],
    queryFn: () => getAiSettingsStatus(),
  });

  const [openaiKey, setOpenaiKey] = useState("");
  const [falKey, setFalKey] = useState("");
  const [repToken, setRepToken] = useState("");
  const [aiModel, setAiModel] = useState("gpt-4o-mini");
  const [imageModel, setImageModel] = useState("gpt-image-1");
  const [assistantEnabled, setAssistantEnabled] = useState(true);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [monthlyBudget, setMonthlyBudget] = useState("");
  const [derjaTone, setDerjaTone] = useState<"match_user" | "standard_ar" | "french">("match_user");
  const [featureFlags, setFeatureFlags] = useState({
    assistant: true,
    search_semantic: true,
    reactive_storefront: true,
    ops_copilot: true,
    creative_studio: true,
  });
  const [showOpenai, setShowOpenai] = useState(false);
  const [anthropicKey, setAnthropicKey] = useState("");
  const [showAnthropic, setShowAnthropic] = useState(false);
  const [anthropicModel, setAnthropicModel] = useState("claude-haiku-5-5");
  const [textProvider, setTextProvider] = useState<"openai" | "anthropic">("openai");
  const [showFal, setShowFal] = useState(false);
  const [showRep, setShowRep] = useState(false);
  const [testResult, setTestResult] = useState<
    { ok: true; text: string } | { ok: false; text: string } | null
  >(null);

  useEffect(() => {
    if (!q.data) return;
    setAiModel(q.data.aiModel || "gpt-4o-mini");
    setImageModel(q.data.imageModel || "gpt-image-1");
    setAssistantEnabled(q.data.assistantEnabled);
    setAiEnabled(q.data.aiEnabled);
    setMonthlyBudget(q.data.monthlyBudgetUsd != null ? String(q.data.monthlyBudgetUsd) : "");
    setDerjaTone(q.data.derjaTone);
    setFeatureFlags(q.data.featureFlags);
    setAnthropicModel(q.data.anthropicModel);
    setTextProvider(q.data.textProvider);
  }, [q.data]);

  const save = useMutation({
    mutationFn: (opts?: {
      clearOpenai?: boolean;
      clearFal?: boolean;
      clearRep?: boolean;
      clearAnthropic?: boolean;
    }) => {
      const parsedBudget = monthlyBudget.trim() === "" ? null : Number(monthlyBudget);
      return saveAiSettings({
        data: {
          openaiApiKey: opts?.clearOpenai ? null : openaiKey.trim() || null,
          clearOpenaiKey: Boolean(opts?.clearOpenai),
          aiModel,
          imageModel,
          falApiKey: opts?.clearFal ? null : falKey.trim() || null,
          clearFalKey: Boolean(opts?.clearFal),
          replicateApiToken: opts?.clearRep ? null : repToken.trim() || null,
          clearReplicateToken: Boolean(opts?.clearRep),
          assistantEnabled,
          aiEnabled,
          monthlyBudgetUsd:
            parsedBudget != null && Number.isFinite(parsedBudget) && parsedBudget >= 0
              ? parsedBudget
              : null,
          clearMonthlyBudget: monthlyBudget.trim() === "",
          featureFlags: { ...featureFlags, assistant: assistantEnabled },
          derjaTone,
          anthropicApiKey: opts?.clearAnthropic ? null : anthropicKey.trim() || null,
          clearAnthropicKey: Boolean(opts?.clearAnthropic),
          anthropicModel,
          textProvider,
        },
      });
    },
    onSuccess: () => {
      setOpenaiKey("");
      setAnthropicKey("");
      setFalKey("");
      setRepToken("");
      setTestResult(null);
      toast.success(tr("Configuration IA enregistrée", "تم حفظ إعدادات الذكاء الاصطناعي"));
      qc.invalidateQueries({ queryKey: ["admin", "ai-settings"] });
      qc.invalidateQueries({ queryKey: ["public", "assistant-status"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const testConn = useMutation({
    mutationFn: () =>
      testAiConnection({
        data: {
          candidateKey: openaiKey.trim() || null,
          candidateModel: aiModel,
        },
      }),
    onSuccess: (res) => {
      if (res.ok) {
        const msg = tr(
          `Connexion OpenAI réussie (${res.model})`,
          `تم الاتصال بـ OpenAI بنجاح (${res.model})`,
        );
        setTestResult({ ok: true, text: msg });
        toast.success(msg);
      } else {
        setTestResult({ ok: false, text: res.error });
        toast.error(res.error);
      }
    },
    onError: (e) => {
      const msg = dbErrorMessage(e);
      setTestResult({ ok: false, text: msg });
      toast.error(msg);
    },
  });

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading) return <Skeleton className="h-72 rounded-2xl" />;

  const status = q.data;
  const openAiActive = Boolean(status?.hasOpenaiKey || status?.openaiEnvConfigured);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({});
      }}
      className="rounded-2xl border bg-card shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <p className="flex items-center gap-2 font-semibold">
            <Sparkles className="h-4 w-4 text-primary" />
            {tr("Configuration IA & Clés API", "إعدادات الذكاء الاصطناعي ومفاتيح API")}
          </p>
          <p className="text-xs text-muted-foreground">
            {tr(
              "Stockées côté serveur uniquement (jamais exposées au navigateur). Alimentent la création par photo, les photos marketing, la rédaction, le studio social et l'assistant shopping.",
              "تُحفظ على الخادم فقط ولا تُكشف للمتصفح. تشغّل إنشاء المنتجات بالصور، الصور التسويقية، التحرير، استوديو الإعلانات والمساعد الذكي.",
            )}
          </p>
        </div>
        <Badge variant={openAiActive ? "default" : "secondary"} className="gap-1">
          {openAiActive ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              {status?.hasOpenaiKey
                ? tr(
                    `OpenAI active (${status.openaiKeyHint})`,
                    `OpenAI مفعّل (${status.openaiKeyHint})`,
                  )
                : tr("OpenAI active (env serveur)", "OpenAI مفعّل (متغير الخادم)")}
            </>
          ) : (
            tr("Mode local sans clé OpenAI", "وضع محلي بدون مفتاح OpenAI")
          )}
        </Badge>
      </div>

      <div className="grid gap-6 p-5 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="openai-key" className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                {tr("Clé API OpenAI (OPENAI_API_KEY)", "مفتاح OpenAI API")}
              </Label>
              {status?.hasOpenaiKey && (
                <button
                  type="button"
                  onClick={() => save.mutate({ clearOpenai: true })}
                  className="text-xs text-destructive hover:underline"
                >
                  {tr("Supprimer la clé enregistrée", "حذف المفتاح المحفوظ")}
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                id="openai-key"
                type={showOpenai ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
                placeholder={
                  status?.hasOpenaiKey
                    ? `${status.openaiKeyHint} (${tr("laisser vide pour conserver", "اتركه فارغاً للإبقاء عليه")})`
                    : "sk-proj-..."
                }
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                className="pe-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowOpenai((v) => !v)}
                aria-label={tr("Afficher ou masquer", "إظهار أو إخفاء")}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showOpenai ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {tr(
                "Utilisée pour l'analyse photo produit (Vision), les photos marketing IA, la rédaction FR/AR, le Studio Social et le chat client.",
                "يُستخدم لتحليل صور المنتجات، إنشاء الصور التسويقية، كتابة الأوصاف ومساعد التسوق.",
              )}
            </p>
          </div>

          <div className="space-y-3 rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="anthropic-key" className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                {tr("Clé API Claude (Anthropic)", "مفتاح Claude API")}
              </Label>
              {status?.hasAnthropicKey && (
                <button
                  type="button"
                  onClick={() => save.mutate({ clearAnthropic: true })}
                  className="text-xs text-destructive hover:underline"
                >
                  {tr("Supprimer la clé enregistrée", "حذف المفتاح المحفوظ")}
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                id="anthropic-key"
                type={showAnthropic ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
                placeholder={
                  status?.hasAnthropicKey
                    ? `${status.anthropicKeyHint} (${tr("laisser vide pour conserver", "اتركه فارغاً للإبقاء عليه")})`
                    : "sk-ant-..."
                }
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                className="pe-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowAnthropic((v) => !v)}
                aria-label={tr("Afficher ou masquer", "إظهار أو إخفاء")}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showAnthropic ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="text-provider">{tr("Fournisseur texte", "مزود النص")}</Label>
                <select
                  id="text-provider"
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  value={textProvider}
                  onChange={(e) => setTextProvider(e.target.value as "openai" | "anthropic")}
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Claude (Anthropic)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="anthropic-model">{tr("Modèle Claude", "نموذج Claude")}</Label>
                <Input
                  id="anthropic-model"
                  dir="ltr"
                  className="font-mono text-xs"
                  value={anthropicModel}
                  onChange={(e) => setAnthropicModel(e.target.value)}
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {tr(
                "Claude répond aux prompts texte quand Fournisseur texte = Claude. Images et vidéos restent sur OpenAI. Enregistrez avec le bouton ci-dessous.",
                "يجيب Claude على النصوص عند اختياره. الصور والفيديو تبقى على OpenAI. احفظ بالزر أدناه.",
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{tr("Modèle texte & vision", "نموذج النص والرؤية")}</Label>
              <Select value={aiModel} onValueChange={setAiModel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gpt-4o-mini">
                    gpt-4o-mini ({tr("Rapide & économique", "سريع واقتصادي")})
                  </SelectItem>
                  <SelectItem value="gpt-4.1-mini">
                    gpt-4.1-mini ({tr("Équilibré", "متوازن")})
                  </SelectItem>
                  <SelectItem value="gpt-4o">
                    gpt-4o ({tr("Vision haute précision", "رؤية عالية الدقة")})
                  </SelectItem>
                  <SelectItem value="gpt-4.1">
                    gpt-4.1 ({tr("Rédaction premium", "تحرير احترافي")})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{tr("Modèle photos marketing", "نموذج الصور التسويقية")}</Label>
              <Select value={imageModel} onValueChange={setImageModel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gpt-image-1">
                    gpt-image-1 ({tr("Recommandé", "موصى به")})
                  </SelectItem>
                  <SelectItem value="gpt-image-1-mini">
                    gpt-image-1-mini ({tr("Rapide", "سريع")})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border bg-muted/40 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5 pe-3">
                <p className="text-sm font-medium">
                  {tr("Activer l'intelligence IA globalement", "تفعيل الذكاء الاصطناعي عامّاً")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Interrupteur maître. Désactivé, le site bascule proprement en moteur SQL local.",
                    "المفتاح الرئيسي. عند التعطيل يعمل الموقع بمحرك SQL المحلي بدون API.",
                  )}
                </p>
              </div>
              <Switch checked={aiEnabled} onCheckedChange={setAiEnabled} />
            </div>

            <div className="grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ai-budget" className="text-xs">
                  {tr("Plafond mensuel IA (USD)", "السقف الشهري (دولار)")}
                </Label>
                <Input
                  id="ai-budget"
                  type="number"
                  min={0}
                  step="1"
                  dir="ltr"
                  placeholder={tr("Ex. 50 (vide = illimité)", "مثال: 50")}
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                  className="h-8 text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  {tr(
                    `Dépense estimée ce mois : ${(status?.monthlySpendUsd ?? 0).toFixed(3)} USD`,
                    `المصروف المقدر هذا الشهر: ${(status?.monthlySpendUsd ?? 0).toFixed(3)} USD`,
                  )}
                </p>
                {Number(monthlyBudget) > 0 &&
                  (status?.monthlySpendUsd ?? 0) >=
                    (Number(monthlyBudget) * aiBudgetAlertPct()) / 100 && (
                    <p role="alert" className="text-[11px] font-semibold text-destructive">
                      {tr(
                        `Au moins ${aiBudgetAlertPct()} % du plafond est consommé. L'IA s'arrête à 100 %.`,
                        `استُهلك ${aiBudgetAlertPct()} % على الأقل من السقف. يتوقف الذكاء الاصطناعي عند 100 %.`,
                      )}
                    </p>
                  )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  {tr("Ton linguistique Derja / AR", "نبرة اللغة (دارجة / عربية)")}
                </Label>
                <Select
                  value={derjaTone}
                  onValueChange={(v) => setDerjaTone(v as "match_user" | "standard_ar" | "french")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="match_user">
                      {tr(
                        "S'adapter au client (FR / AR / Derja poli)",
                        "حسب لغة الحريف (FR/AR/دارجة)",
                      )}
                    </SelectItem>
                    <SelectItem value="standard_ar">
                      {tr("Arabe standard fluide si arabe/derja", "عربية فصحى سلسة")}
                    </SelectItem>
                    <SelectItem value="french">
                      {tr("Français prioritaire", "الفرنسية أولاً")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-semibold text-foreground">
                {tr("Modules IA actifs", "وحدات الذكاء المفعّلة")}
              </p>
              {(
                [
                  {
                    key: "assistant" as const,
                    fr: "Assistant Shopping vitrine (FR/AR/Derja)",
                    ar: "مساعد التسوق في المتجر",
                  },
                  {
                    key: "search_semantic" as const,
                    fr: "Recherche intelligente & visuelle",
                    ar: "البحث الذكي والبحث بالصور",
                  },
                  {
                    key: "reactive_storefront" as const,
                    fr: "Réactions IA vitrine (alternatives, coach)",
                    ar: "التفاعل الذكي في المتجر",
                  },
                  {
                    key: "ops_copilot" as const,
                    fr: "Copilote Ops Admin (Paste-to-Order, Analyste, Coach)",
                    ar: "مساعد الإدارة والطلبات",
                  },
                  {
                    key: "creative_studio" as const,
                    fr: "Studios Génératifs (Rédaction, Photo, Social, Vidéo)",
                    ar: "استوديو التحرير والصور والفيديو",
                  },
                ] as const
              ).map((mod) => {
                const checked =
                  mod.key === "assistant"
                    ? assistantEnabled && featureFlags.assistant
                    : featureFlags[mod.key];
                return (
                  <div key={mod.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{tr(mod.fr, mod.ar)}</span>
                    <Switch
                      disabled={!aiEnabled}
                      checked={checked}
                      onCheckedChange={(v) => {
                        if (mod.key === "assistant") setAssistantEnabled(v);
                        setFeatureFlags((prev) => ({ ...prev, [mod.key]: v }));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="fal-key">
                {tr("Clé fal.ai (FAL_KEY — Vidéo Kling 2.1)", "مفتاح fal.ai للفيديو")}
              </Label>
              {status?.hasFalKey && (
                <button
                  type="button"
                  onClick={() => save.mutate({ clearFal: true })}
                  className="text-xs text-destructive hover:underline"
                >
                  {tr("Supprimer", "حذف")}
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                id="fal-key"
                type={showFal ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
                placeholder={
                  status?.hasFalKey
                    ? `${status.falKeyHint} (${tr("enregistrée", "محفوظ")})`
                    : status?.falEnvConfigured
                      ? tr("Configurée via env serveur", "مُعدّ عبر الخادم")
                      : "fal_..."
                }
                value={falKey}
                onChange={(e) => setFalKey(e.target.value)}
                className="pe-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowFal((v) => !v)}
                aria-label={tr("Afficher ou masquer", "إظهار أو إخفاء")}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showFal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="rep-key">
                {tr("Token Replicate (optionnel — Vidéo Kling)", "رمز Replicate (اختياري)")}
              </Label>
              {status?.hasReplicateToken && (
                <button
                  type="button"
                  onClick={() => save.mutate({ clearRep: true })}
                  className="text-xs text-destructive hover:underline"
                >
                  {tr("Supprimer", "حذف")}
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                id="rep-key"
                type={showRep ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
                placeholder={
                  status?.hasReplicateToken
                    ? `${status.replicateTokenHint} (${tr("enregistré", "محفوظ")})`
                    : status?.replicateEnvConfigured
                      ? tr("Configuré via env serveur", "مُعدّ عبر الخادم")
                      : "r8_..."
                }
                value={repToken}
                onChange={(e) => setRepToken(e.target.value)}
                className="pe-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowRep((v) => !v)}
                aria-label={tr("Afficher ou masquer", "إظهار أو إخفاء")}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showRep ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {!status?.hasServiceRole && !status?.openaiEnvConfigured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {tr(
                "Note : votre clé OpenAI enregistrée ici active immédiatement tous les outils IA admin (Photo → Produit, Rédaction, Studio Social). Pour que l'Assistant Shopping boutique utilise aussi GPT pour les visiteurs anonymes, ajoutez SUPABASE_SERVICE_ROLE_KEY (ou OPENAI_API_KEY) dans les variables serveur Vercel.",
                "ملاحظة: مفتاح OpenAI المحفوظ هنا يفعّل فوراً كل أدوات الإدارة. لتمكين GPT للزوار غير المسجلين في مساعد التسوق، أضف SUPABASE_SERVICE_ROLE_KEY أو OPENAI_API_KEY في إعدادات Vercel.",
              )}
            </div>
          )}

          {testResult && (
            <div
              className={
                testResult.ok
                  ? "rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
                  : "rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
              }
            >
              {testResult.text}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-4">
        <Button
          type="button"
          variant="outline"
          disabled={testConn.isPending}
          onClick={() => testConn.mutate()}
        >
          {testConn.isPending ? <Loader2 className="animate-spin" /> : <Zap />}
          {tr("Tester la connexion OpenAI", "اختبار اتصال OpenAI")}
        </Button>
        <Button disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" />}
          {tr("Enregistrer la configuration IA", "حفظ إعدادات الذكاء الاصطناعي")}
        </Button>
      </div>
    </form>
  );
}

function TeamCard() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "staff">("staff");

  const team = useQuery({
    queryKey: ["admin", "team"],
    queryFn: async () => {
      const { data: roles, error } = await supabase
        .from("user_roles")
        .select("user_id, role, created_at")
        .order("created_at");
      if (error) throw error;
      const ids = [...new Set(roles.map((r) => r.user_id))];
      let profiles: { id: string; full_name: string | null; email: string | null }[] = [];
      if (ids.length) {
        const { data, error: pe } = await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", ids);
        if (pe) throw pe;
        profiles = data;
      }
      return roles.map((r) => ({ ...r, profile: profiles.find((p) => p.id === r.user_id) }));
    },
  });

  const grant = useMutation({
    mutationFn: async () => {
      const clean = email.trim().toLowerCase();
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("id")
        .ilike("email", clean)
        .maybeSingle();
      if (error) throw error;
      if (!profile)
        throw new Error(
          tr(
            "Aucun compte avec cet e-mail. La personne doit d'abord créer un compte.",
            "لا يوجد حساب بهذا البريد. يجب على الشخص إنشاء حساب أولاً.",
          ),
        );
      const { error: e2 } = await supabase.rpc("set_user_role", {
        _user_id: profile.id,
        _role: role,
        _grant: true,
      });
      if (e2) throw e2;
    },
    onSuccess: () => {
      setEmail("");
      toast.success(tr("Accès accordé", "تم منح الصلاحية"));
      qc.invalidateQueries({ queryKey: ["admin", "team"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const revoke = useMutation({
    mutationFn: async ({ userId, r }: { userId: string; r: "admin" | "staff" }) => {
      const { error } = await supabase.rpc("set_user_role", {
        _user_id: userId,
        _role: r,
        _grant: false,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "team"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const signOutAll = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase.rpc("admin_revoke_sessions", { _user_id: userId });
      if (error) throw error;
    },
    onSuccess: () =>
      toast.success(
        tr(
          "Appareils déconnectés (effet complet sous une heure)",
          "تم تسجيل الخروج من الأجهزة (يكتمل خلال ساعة)",
        ),
      ),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="rounded-2xl border bg-card shadow-card">
      <div className="border-b px-5 py-4">
        <p className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="h-4 w-4 text-primary" /> {tr("Équipe", "الفريق")}
        </p>
        <p className="text-xs text-muted-foreground">
          {tr(
            "Administrateur : accès complet. Équipe : commandes, stock, retours, encaissements.",
            "المسؤول: صلاحية كاملة. الفريق: الطلبات، المخزون، الإرجاع، التحصيل.",
          )}
        </p>
      </div>
      <form
        className="flex flex-wrap gap-2 border-b px-5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          grant.mutate();
        }}
      >
        <Input
          className="min-w-56 flex-1"
          type="email"
          required
          dir="ltr"
          placeholder="email@exemple.tn"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Select value={role} onValueChange={(v) => setRole(v as "admin" | "staff")}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="staff">{tr("Équipe", "فريق")}</SelectItem>
            <SelectItem value="admin">{tr("Administrateur", "مسؤول")}</SelectItem>
          </SelectContent>
        </Select>
        <Button disabled={grant.isPending}>
          <UserPlus /> {tr("Donner accès", "منح الصلاحية")}
        </Button>
      </form>
      {team.isLoading ? (
        <Skeleton className="m-5 h-16" />
      ) : team.error ? (
        <div className="p-5">
          <ErrorState error={team.error} />
        </div>
      ) : (
        <ul className="divide-y">
          {team.data?.map((m) => (
            <li
              key={`${m.user_id}-${m.role}`}
              className="flex items-center gap-3 px-5 py-3 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {m.profile?.full_name || m.profile?.email || m.user_id}
                </p>
                <p className="truncate text-xs text-muted-foreground" dir="ltr">
                  {m.profile?.email}
                </p>
              </div>
              <Badge variant={m.role === "admin" ? "default" : "secondary"}>
                {m.role === "admin" ? tr("Administrateur", "مسؤول") : tr("Équipe", "فريق")}
              </Badge>
              {m.user_id !== user?.id && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  disabled={signOutAll.isPending}
                  onClick={() => signOutAll.mutate(m.user_id)}
                  aria-label={tr("Déconnecter tous ses appareils", "تسجيل الخروج من كل الأجهزة")}
                  title={tr("Déconnecter tous ses appareils", "تسجيل الخروج من كل الأجهزة")}
                >
                  <LogOut />
                </Button>
              )}
              {!(m.user_id === user?.id && m.role === "admin") && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-destructive"
                  onClick={() => revoke.mutate({ userId: m.user_id, r: m.role })}
                  aria-label={tr("Retirer", "إزالة")}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MfaSecurityPanel() {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  // The session just reached AAL2: reload what AAL1 could not read, then leave this page.
  const openAdmin = async () => {
    await qc.invalidateQueries();
    await navigate({ to: "/admin" });
  };
  const [enrolling, setEnrolling] = useState<{
    id: string;
    qr: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [challengeCode, setChallengeCode] = useState("");
  const [valuation, setValuation] = useState<"FIFO" | "CMP">("FIFO");
  const [codDays, setCodDays] = useState("7");
  const [enforceMfa, setEnforceMfa] = useState(false);
  const [poThreshold, setPoThreshold] = useState("");
  const [enforceSod, setEnforceSod] = useState(false);

  const factorsQ = useQuery({
    queryKey: ["admin", "mfa", "factors"],
    queryFn: async () => {
      const [factorsRes, aalRes] = await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);
      if (factorsRes.error) throw new Error(factorsRes.error.message);
      return {
        totp: factorsRes.data?.totp ?? [],
        aal: aalRes.data?.currentLevel ?? "aal1",
        nextAal: aalRes.data?.nextLevel ?? "aal1",
      };
    },
  });

  const govQ = useQuery({
    queryKey: ["admin", "security", "governance-settings"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any)
        .from("store_settings")
        .select(
          "stock_valuation_method, cod_reconcile_alert_days, enforce_staff_mfa, purchase_approval_threshold_tnd, enforce_segregation_of_duties",
        )
        .limit(1)
        .maybeSingle();
      return data as {
        stock_valuation_method?: "FIFO" | "CMP";
        cod_reconcile_alert_days?: number;
        enforce_staff_mfa?: boolean;
        purchase_approval_threshold_tnd?: number | null;
        enforce_segregation_of_duties?: boolean;
      } | null;
    },
  });

  useEffect(() => {
    if (govQ.data?.stock_valuation_method) setValuation(govQ.data.stock_valuation_method);
    if (govQ.data?.cod_reconcile_alert_days) setCodDays(String(govQ.data.cod_reconcile_alert_days));
    setEnforceMfa(Boolean(govQ.data?.enforce_staff_mfa));
    const th = govQ.data?.purchase_approval_threshold_tnd;
    setPoThreshold(th == null ? "" : String(th));
    setEnforceSod(Boolean(govQ.data?.enforce_segregation_of_duties));
  }, [govQ.data]);

  const enrollM = useMutation({
    mutationFn: async () => {
      // An abandoned setup leaves an unverified factor that blocks the next one (same name).
      const factors = await supabase.auth.mfa.listFactors();
      for (const f of factors.data?.all ?? []) {
        if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Maison Noura Admin",
      });
      if (error) throw new Error(error.message);
      return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
    },
    onSuccess: (res) => {
      setEnrolling(res);
      setCode("");
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const verifyM = useMutation({
    mutationFn: async () => {
      if (!enrolling) return;
      const ch = await supabase.auth.mfa.challenge({ factorId: enrolling.id });
      if (ch.error) throw new Error(ch.error.message);
      const vr = await supabase.auth.mfa.verify({
        factorId: enrolling.id,
        challengeId: ch.data.id,
        code: code.trim(),
      });
      if (vr.error) throw new Error(vr.error.message);
    },
    onSuccess: () => {
      setEnrolling(null);
      setCode("");
      toast.success(tr("MFA TOTP activé avec succès", "تم تفعيل المصادقة الثنائية بنجاح"));
      void openAdmin();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const unenrollM = useMutation({
    mutationFn: async (factorId: string) => {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "mfa", "factors"] });
      toast.success(tr("Facteur MFA retiré", "تمت إزالة عامل الأمان"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const elevateM = useMutation({
    mutationFn: async (factorId: string) => {
      const ch = await supabase.auth.mfa.challenge({ factorId });
      if (ch.error) throw new Error(ch.error.message);
      const vr = await supabase.auth.mfa.verify({
        factorId,
        challengeId: ch.data.id,
        code: challengeCode.trim(),
      });
      if (vr.error) throw new Error(vr.error.message);
    },
    onSuccess: () => {
      setChallengeCode("");
      toast.success(tr("Session élevée au niveau AAL2", "تم توثيق الجلسة (AAL2)"));
      void openAdmin();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveGovM = useMutation({
    mutationFn: async (e: FormEvent) => {
      e.preventDefault();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any)
        .from("store_settings")
        .update({
          stock_valuation_method: valuation,
          cod_reconcile_alert_days: Math.max(1, Number(codDays) || 7),
          enforce_staff_mfa: enforceMfa,
          purchase_approval_threshold_tnd:
            poThreshold.trim() === "" ? null : Math.max(0, Number(poThreshold) || 0),
          enforce_segregation_of_duties: enforceSod,
        })
        .not("id", "is", null);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "security", "governance-settings"] });
      toast.success(tr("Règles de gouvernance enregistrées", "تم حفظ قواعد الحوكمة"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <ShieldCheck className="h-5 w-5" />
              {tr("Authentification MFA (TOTP) Administrateur", "المصادقة الثنائية للمسؤول (TOTP)")}
            </h3>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Exigence P0 Section 17 : activez un code TOTP (Google Authenticator / Authy) sur chaque compte admin.",
                "تفعيل رمز التحقق الثنائي لحسابات الإدارة.",
              )}
            </p>
          </div>
          <Badge variant={factorsQ.data?.aal === "aal2" ? "default" : "secondary"}>
            {tr("Niveau session :", "مستوى الجلسة :")} {factorsQ.data?.aal?.toUpperCase() ?? "AAL1"}
          </Badge>
        </div>

        {factorsQ.data?.aal !== "aal2" &&
          factorsQ.data?.totp.some((f) => f.status === "verified") && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs dark:bg-amber-950/30">
              <span className="font-medium text-amber-900 dark:text-amber-200">
                {tr(
                  "Vérification MFA requise pour accéder aux autres modules admin :",
                  "التحقق الثنائي مطلوب للوصول لبقية الإدارة :",
                )}
              </span>
              <Input
                value={challengeCode}
                onChange={(e) => setChallengeCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                inputMode="numeric"
                className="h-8 w-28 bg-background"
              />
              <Button
                size="sm"
                className="h-8"
                disabled={challengeCode.length < 6 || elevateM.isPending}
                onClick={() => {
                  const f = factorsQ.data?.totp.find((x) => x.status === "verified");
                  if (f) elevateM.mutate(f.id);
                }}
              >
                {tr("Valider AAL2", "تأكيد AAL2")}
              </Button>
            </div>
          )}

        {ADMIN_MFA_REQUIRED &&
          import.meta.env.PROD &&
          factorsQ.data?.aal !== "aal2" &&
          factorsQ.data?.totp.length === 0 && (
            <p className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs font-medium text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {tr(
                "L'accueil et les autres pages restent fermés tant que la double authentification n'est pas activée : cliquez sur « Configurer un facteur TOTP », scannez le QR code, puis saisissez le code à 6 chiffres.",
                "تبقى بقية صفحات الإدارة مغلقة حتى تفعيل المصادقة الثنائية.",
              )}
            </p>
          )}

        {(factorsQ.data?.totp.length ?? 0) > 0 && (
          <ul className="divide-y rounded-lg border">
            {factorsQ.data?.totp.map((f) => (
              <li key={f.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{f.friendly_name || "TOTP Authenticator"}</p>
                  <p className="text-xs text-muted-foreground">{f.status}</p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => unenrollM.mutate(f.id)}
                  disabled={unenrollM.isPending}
                >
                  <Trash2 className="me-1 h-3.5 w-3.5" />
                  {tr("Supprimer", "إزالة")}
                </Button>
              </li>
            ))}
          </ul>
        )}

        {enrolling ? (
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <p className="text-sm font-medium">
              {tr(
                "1. Scannez ce QR Code avec votre application d'authentification :",
                "1. امسح رمز QR:",
              )}
            </p>
            <img
              src={enrolling.qr}
              alt="QR Code MFA TOTP"
              className="h-44 w-44 rounded-lg bg-white p-2"
            />
            <p className="text-xs text-muted-foreground">
              {tr("Clé manuelle :", "المفتاح اليدوي :")}{" "}
              <code className="font-mono">{enrolling.secret}</code>
            </p>
            <div className="flex max-w-xs items-center gap-2">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                inputMode="numeric"
              />
              <Button
                onClick={() => verifyM.mutate()}
                disabled={code.length < 6 || verifyM.isPending}
              >
                {tr("Vérifier", "تأكيد")}
              </Button>
            </div>
          </div>
        ) : (
          <Button onClick={() => enrollM.mutate()} disabled={enrollM.isPending}>
            <KeyRound className="me-1.5 h-4 w-4" />
            {tr("Configurer un facteur TOTP", "إعداد المصادقة الثنائية")}
          </Button>
        )}
      </div>

      <form
        hidden={!isAdmin}
        onSubmit={saveGovM.mutate}
        className="rounded-2xl border bg-card p-6 space-y-4"
      >
        <h3 className="text-base font-semibold">
          {tr("Paramètres comptables & contrôle COD", "إعدادات التقييم ومراقبة COD")}
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>
              {tr("Méthode de valorisation des lots (Section 5.6)", "طريقة تقييم المخزون")}
            </Label>
            <Select value={valuation} onValueChange={(v) => setValuation(v as "FIFO" | "CMP")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FIFO">FIFO (Premier entré, premier sorti)</SelectItem>
                <SelectItem value="CMP">CMP (Coût Moyen Pondéré)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>
              {tr(
                "Délai alerte COD livré non rapproché (jours)",
                "مهلة تنبيه COD غير المسوى (أيام)",
              )}
            </Label>
            <Input
              type="number"
              min={1}
              max={60}
              value={codDays}
              onChange={(e) => setCodDays(e.target.value)}
            />
          </div>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border p-4">
          <div className="space-y-1">
            <Label htmlFor="enforce-mfa">
              {tr(
                "MFA obligatoire pour tout le personnel",
                "المصادقة الثنائية إجبارية لكل الموظفين",
              )}
            </Label>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Appliqué par la base de données : un compte sans TOTP n'a plus aucun droit d'administration tant qu'il n'a pas activé son code. Les comptes déjà équipés d'un TOTP doivent toujours le saisir.",
                "يطبق على مستوى قاعدة البيانات: الحساب دون TOTP يفقد صلاحيات الإدارة حتى تفعيله.",
              )}
            </p>
          </div>
          <Switch id="enforce-mfa" checked={enforceMfa} onCheckedChange={setEnforceMfa} />
        </div>
        <div className="space-y-1 rounded-xl border p-4">
          <Label htmlFor="po-threshold">
            {tr("Plafond de validation des achats (DT)", "سقف المصادقة على المشتريات (د.ت)")}
          </Label>
          <Input
            id="po-threshold"
            type="number"
            min={0}
            step="0.001"
            placeholder={tr("Vide = désactivé", "فارغ = معطّل")}
            value={poThreshold}
            onChange={(e) => setPoThreshold(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {tr(
              "À partir de ce montant, un bon de commande doit être validé par une 2e personne (permission « Valider les bons de commande ») avant envoi, réception ou paiement. Le créateur ne peut jamais valider son propre bon, administrateur compris.",
              "ابتداءً من هذا المبلغ، يجب أن يصادق شخص ثانٍ على أمر الشراء قبل إرساله أو استلامه أو دفعه.",
            )}
          </p>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border p-4">
          <div className="space-y-1">
            <Label htmlFor="enforce-sod">{tr("Séparation des tâches", "فصل المهام")}</Label>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Pour le personnel non administrateur : le créateur d'un bon de commande ne peut ni le réceptionner ni le payer, et la personne qui ouvre un inventaire ne peut pas le valider. Prévoyez au moins deux personnes habilitées avant d'activer.",
                "للموظفين غير المسؤولين: منشئ أمر الشراء لا يمكنه استلامه أو دفعه، ومن يفتح الجرد لا يمكنه المصادقة عليه.",
              )}
            </p>
          </div>
          <Switch id="enforce-sod" checked={enforceSod} onCheckedChange={setEnforceSod} />
        </div>
        <Button type="submit" disabled={saveGovM.isPending}>
          {tr("Enregistrer", "حفظ")}
        </Button>
      </form>
    </div>
  );
}
