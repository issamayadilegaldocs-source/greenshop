import { OCCASIONS, occasionEnd } from "@/lib/marketing/occasions";
import { CampaignLandingCard } from "@/components/admin/marketing/CampaignLandingCard";
import { PopupsCard } from "@/components/admin/marketing/PopupsCard";
import { MerchandisingRules } from "@/components/admin/marketing/MerchandisingRules";
import { CampaignCalendar } from "@/components/admin/marketing/CampaignCalendar";
import { useExportGuard } from "@/hooks/use-export-guard";
import { Experiments } from "@/components/admin/Experiments";
import { supabase } from "@/integrations/supabase/client";
import { downloadCsv, toCsv } from "@/lib/csv";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  Megaphone,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  ShoppingCart,
  Sparkles,
  Target,
  Trash2,
  Zap,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { draftAbandonedCartRecovery } from "@/lib/ai/growth-ai.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { UrlRedirectsPanel } from "@/components/admin/marketing/UrlRedirectsPanel";
import { useAdminConfirm } from "@/components/admin/ui";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { computeCampaignKpis } from "@/lib/marketing/marketing-metrics";
import {
  getMetaAdminStatus,
  saveMetaAdminSettings,
  sendMetaCapiTestEvent,
  testMetaGraphConnection,
} from "@/lib/marketing/meta.functions";
import { getGoogleAdminSettings, saveGoogleAdminSettings } from "@/lib/marketing/google.functions";
import {
  createMarketingCampaign,
  deleteAbandonedCart,
  deleteMarketingCampaign,
  deleteNewsletterSubscriber,
  fetchAbandonedCarts,
  fetchMarketingCampaigns,
  fetchMetaEventsLog,
  fetchNewsletterSubscribers,
  markCartRecovered,
  markCartReminded,
  updateCampaignMetricsOrStatus,
  type MarketingCampaignRow,
} from "@/lib/marketing/marketing-api";

export const Route = createFileRoute("/_authenticated/admin/marketing")({
  head: () => ({
    meta: [
      { title: "Marketing & Meta Business — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MarketingCenterPage,
});

function MarketingCenterPage() {
  const { tr, locale } = useI18n();
  const canExport = useExportGuard();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [campOpen, setCampOpen] = useState(false);
  const [editingCampId, setEditingCampId] = useState<string | null>(null);
  const [campForm, setCampForm] = useState({
    name: "",
    campaign_type: "promo" as MarketingCampaignRow["campaign_type"],
    channel: "meta_ads" as MarketingCampaignRow["channel"],
    target_segment: "all",
    budget_tnd: "200",
    spend_tnd: "0",
    utm_campaign: "",
    revenue_tnd: "0",
    starts_at: new Date().toISOString().slice(0, 10),
    ends_at: "",
    notes: "",
  });

  // Meta settings state
  const [metaForm, setMetaForm] = useState({
    pixelId: "",
    adAccountId: "",
    catalogId: "",
    capiAccessToken: "",
    testEventCode: "",
    pixelEnabled: false,
    capiEnabled: false,
  });

  // Google Analytics 4, GTM & Search Console settings state
  const [googleForm, setGoogleForm] = useState({
    ga4MeasurementId: "",
    gtmContainerId: "",
    googleSiteVerification: "",
    googleEnabled: false,
  });

  const campaignsQ = useQuery({ queryKey: ["mkt", "campaigns"], queryFn: fetchMarketingCampaigns });
  const metaQ = useQuery({ queryKey: ["mkt", "meta-status"], queryFn: () => getMetaAdminStatus() });
  const googleQ = useQuery({
    queryKey: ["mkt", "google-settings"],
    queryFn: () => getGoogleAdminSettings(),
  });
  const eventsQ = useQuery({ queryKey: ["mkt", "meta-events"], queryFn: fetchMetaEventsLog });
  const cartsQ = useQuery({ queryKey: ["mkt", "abandoned-carts"], queryFn: fetchAbandonedCarts });
  const newsQ = useQuery({ queryKey: ["mkt", "newsletter"], queryFn: fetchNewsletterSubscribers });

  const [cartDraftDialog, setCartDraftDialog] = useState<{
    cartId: string;
    message: string;
    itemsSummary: string;
    phone: string | null;
  } | null>(null);

  const cartDraftMut = useMutation({
    mutationFn: (cartId: string) =>
      draftAbandonedCartRecovery({
        data: { cartId, locale: locale === "ar" ? "ar" : "fr" },
      }),
    onSuccess: (res, cartId) => {
      setCartDraftDialog({
        cartId,
        message: res.message,
        itemsSummary: res.itemsSummary,
        phone: res.phone,
      });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  useEffect(() => {
    if (!metaQ.data) return;
    setMetaForm({
      pixelId: metaQ.data.pixelId,
      adAccountId: metaQ.data.adAccountId,
      catalogId: metaQ.data.catalogId,
      capiAccessToken: "",
      testEventCode: metaQ.data.testEventCode,
      pixelEnabled: metaQ.data.pixelEnabled,
      capiEnabled: metaQ.data.capiEnabled,
    });
  }, [metaQ.data]);

  useEffect(() => {
    if (!googleQ.data) return;
    setGoogleForm({
      ga4MeasurementId: googleQ.data.ga4MeasurementId,
      gtmContainerId: googleQ.data.gtmContainerId,
      googleSiteVerification: googleQ.data.googleSiteVerification,
      googleEnabled: googleQ.data.googleEnabled,
    });
  }, [googleQ.data]);

  const saveGoogleMut = useMutation({
    mutationFn: () => saveGoogleAdminSettings({ data: googleForm }),
    onSuccess: () => {
      toast.success(
        tr(
          "Paramètres Google Analytics 4 / GTM / Search Console enregistrés",
          "تم حفظ إعدادات Google Analytics وGTM وSearch Console",
        ),
      );
      qc.invalidateQueries({ queryKey: ["mkt", "google-settings"] });
      qc.invalidateQueries({ queryKey: ["public", "google-tracking-config"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const createCampMut = useMutation({
    mutationFn: () => {
      if (editingCampId) {
        return updateCampaignMetricsOrStatus(editingCampId, {
          name: campForm.name.trim(),
          campaign_type: campForm.campaign_type,
          channel: campForm.channel,
          target_segment: campForm.target_segment,
          budget_tnd: Number(campForm.budget_tnd || 0),
          spend_tnd: Number(campForm.spend_tnd || 0),
          utm_campaign: campForm.utm_campaign.trim() || null,
          revenue_tnd: Number(campForm.revenue_tnd || 0),
          notes: campForm.notes.trim() || null,
        });
      }
      return createMarketingCampaign({
        name: campForm.name,
        campaign_type: campForm.campaign_type,
        channel: campForm.channel,
        target_segment: campForm.target_segment,
        budget_tnd: Number(campForm.budget_tnd || 0),
        starts_at: campForm.starts_at || null,
        ends_at: campForm.ends_at || null,
        notes: campForm.notes,
      });
    },
    onSuccess: () => {
      setCampOpen(false);
      const wasEdit = Boolean(editingCampId);
      setEditingCampId(null);
      setCampForm({
        ...campForm,
        name: "",
        utm_campaign: "",
        spend_tnd: "0",
        revenue_tnd: "0",
        notes: "",
      });
      toast.success(
        wasEdit
          ? tr("Campagne mise à jour", "تم تحديث الحملة")
          : tr(
              "Campagne créée en attente d'approbation humaine",
              "تم إنشاء الحملة في انتظار الاعتماد البشري",
            ),
      );
      qc.invalidateQueries({ queryKey: ["mkt", "campaigns"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delCampMut = useMutation({
    mutationFn: deleteMarketingCampaign,
    onSuccess: () => {
      toast.success(tr("Campagne supprimée", "تم حذف الحملة"));
      qc.invalidateQueries({ queryKey: ["mkt", "campaigns"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delCartMut = useMutation({
    mutationFn: deleteAbandonedCart,
    onSuccess: () => {
      toast.success(tr("Panier supprimé", "تم حذف السلة"));
      qc.invalidateQueries({ queryKey: ["mkt", "abandoned-carts"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delSubMut = useMutation({
    mutationFn: deleteNewsletterSubscriber,
    onSuccess: () => {
      toast.success(tr("Abonné supprimé", "تم حذف المشترك"));
      qc.invalidateQueries({ queryKey: ["mkt", "newsletter"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: MarketingCampaignRow["status"] }) =>
      updateCampaignMetricsOrStatus(id, { status }),
    onSuccess: () => {
      toast.success(tr("Statut de campagne mis à jour", "تم تحديث حالة الحملة"));
      qc.invalidateQueries({ queryKey: ["mkt", "campaigns"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveMetaMut = useMutation({
    mutationFn: () =>
      saveMetaAdminSettings({
        data: {
          pixelId: metaForm.pixelId,
          adAccountId: metaForm.adAccountId,
          catalogId: metaForm.catalogId,
          ...(metaForm.capiAccessToken.trim()
            ? { capiAccessToken: metaForm.capiAccessToken.trim() }
            : {}),
          testEventCode: metaForm.testEventCode,
          pixelEnabled: metaForm.pixelEnabled,
          capiEnabled: metaForm.capiEnabled,
        },
      }),
    onSuccess: () => {
      setMetaForm((f) => ({ ...f, capiAccessToken: "" }));
      toast.success(tr("Configuration Meta Business enregistrée", "تم حفظ إعدادات Meta Business"));
      qc.invalidateQueries({ queryKey: ["mkt", "meta-status"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const testMetaMut = useMutation({
    mutationFn: () => testMetaGraphConnection(),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["mkt", "meta-status"] });
      if (res.ok)
        toast.success(
          tr(`Connecté à Meta (${res.accountName})`, `متصل بـ Meta (${res.accountName})`),
        );
      else toast.error(res.error);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const testCapiMut = useMutation({
    mutationFn: () => sendMetaCapiTestEvent({ data: { eventName: "ViewContent", valueTnd: 129 } }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["mkt", "meta-events"] });
      if (res.ok) toast.success(res.message);
      else toast.info(res.message);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const remindMut = useMutation({
    mutationFn: ({ id, count }: { id: string; count: number }) => markCartReminded(id, count),
    onSuccess: () => {
      toast.success(tr("Relance panier enregistrée", "تم تسجيل التذكير بالسلة"));
      qc.invalidateQueries({ queryKey: ["mkt", "abandoned-carts"] });
    },
  });

  const recoverMut = useMutation({
    mutationFn: markCartRecovered,
    onSuccess: () => {
      toast.success(tr("Panier marqué comme récupéré", "تم تعليم السلة كمسترجعة"));
      qc.invalidateQueries({ queryKey: ["mkt", "abandoned-carts"] });
    },
  });

  const catalogFeedUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/meta-catalog.xml`
      : "https://greenshop-drab.vercel.app/api/meta-catalog.xml";
  const googleMerchantFeedUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/google-merchant.xml`
      : "https://greenshop-drab.vercel.app/api/google-merchant.xml";

  // Unsubscribed addresses never leave the shop (DB-enforced RBAC + sensitive_access_logs).
  async function exportNewsletterCsv() {
    if (!canExport()) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("export_newsletter_csv");
      if (error) throw error;
      const rows = (data ?? []) as Array<{ Email: string; Locale: string; Date: string }>;
      if (!rows.length) {
        toast.info(tr("Aucun abonné actif à exporter.", "لا يوجد مشتركون نشطون للتصدير."));
        return;
      }
      downloadCsv(
        "newsletter-maison-noura",
        toCsv(
          ["Email", "Locale", "Date"],
          rows.map((s) => [s.Email, s.Locale, s.Date]),
        ),
      );
      toast.success(
        tr(
          `Export newsletter téléchargé (${rows.length})`,
          `تم تنزيل قائمة المشتركين (${rows.length})`,
        ),
      );
    } catch (e) {
      toast.error(dbErrorMessage(e));
    }
  }

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Target}
        title={tr("Marketing Center & Meta Business", "مركز التسويق وMeta Business")}
        description={tr(
          "Campagnes publicitaires, Meta Pixel & Conversions API, flux Catalogue XML, paniers abandonnés et newsletter.",
          "الحملات الإعلانية، Meta Pixel وCAPI، كتالوج XML، السلات المتروكة والنشرة البريدية.",
        )}
        actions={
          <Button onClick={() => setCampOpen(true)}>
            <Plus /> {tr("Nouvelle campagne", "حملة جديدة")}
          </Button>
        }
      />

      <Tabs defaultValue="campaigns" className="space-y-6">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="campaigns">
            {tr("Campagnes", "الحملات")} ({campaignsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="meta">
            {tr("Meta, Google (GA4/GTM) & Flux XML", "Meta وGoogle وكتالوج XML")}
          </TabsTrigger>
          <TabsTrigger value="carts">
            {tr("Paniers abandonnés", "السلات المتروكة")} ({cartsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="newsletter">
            {tr("Newsletter", "النشرة البريدية")} ({newsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="calendar">{tr("Calendrier", "الرزنامة")}</TabsTrigger>
          <TabsTrigger value="popups">{tr("Pop-ups", "النوافذ")}</TabsTrigger>
          <TabsTrigger value="landing">{tr("Pages campagne", "صفحات الحملات")}</TabsTrigger>
          <TabsTrigger value="merchandising">{tr("Merchandising", "ترتيب العرض")}</TabsTrigger>
          <TabsTrigger value="experiments">{tr("Tests A/B", "اختبارات A/B")}</TabsTrigger>
          <TabsTrigger value="redirects">
            {tr("Redirections SEO 301", "توجيهات SEO 301")}
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Marketing Campaigns */}
        <TabsContent value="calendar">
          <CampaignCalendar />
        </TabsContent>

        <TabsContent value="popups">
          <PopupsCard />
        </TabsContent>

        <TabsContent value="landing">
          <CampaignLandingCard />
        </TabsContent>

        <TabsContent value="merchandising">
          <MerchandisingRules />
        </TabsContent>

        <TabsContent value="experiments">
          <Experiments />
        </TabsContent>

        <TabsContent value="campaigns">
          {campaignsQ.error ? (
            <ErrorState error={campaignsQ.error} onRetry={() => campaignsQ.refetch()} />
          ) : campaignsQ.isLoading ? (
            <Skeleton className="h-72 rounded-2xl" />
          ) : !(campaignsQ.data ?? []).length ? (
            <EmptyState
              icon={Megaphone}
              title={tr("Aucune campagne marketing", "لا توجد حملات تسويقية بعد")}
              description={tr(
                "Planifiez une campagne Meta Ads, WhatsApp ou Promo Flash — toute activation de budget nécessite une approbation humaine.",
                "أنشئ حملة إعلانية مع متابعة العائد ROAS والموافقة البشرية على الميزانية.",
              )}
              action={
                <Button onClick={() => setCampOpen(true)}>
                  <Plus /> {tr("Créer une campagne", "إنشاء حملة")}
                </Button>
              }
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 text-start">{tr("Campagne", "الحملة")}</th>
                      <th className="px-4 py-3 text-end">{tr("Budget / Dépensé", "الميزانية")}</th>
                      <th className="px-4 py-3 text-end">ROAS / CTR</th>
                      <th className="px-4 py-3 text-start">{tr("Statut", "الحالة")}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(campaignsQ.data ?? []).map((c) => {
                      const kpi = computeCampaignKpis({
                        spendTnd: Number(c.spend_tnd),
                        revenueTnd: Number(c.revenue_tnd),
                        impressions: c.impressions,
                        clicks: c.clicks,
                        conversions: c.conversions,
                      });
                      return (
                        <tr key={c.id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold">{c.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {c.channel.toUpperCase()} · {c.campaign_type} ·{" "}
                              {tr("Segment:", "الفئة:")} {c.target_segment || "all"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-end tabular-nums">
                            <p className="font-medium">{formatTND(Number(c.budget_tnd), locale)}</p>
                            <p className="text-xs text-muted-foreground">
                              {tr("Dépensé:", "المصروف:")} {formatTND(Number(c.spend_tnd), locale)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-end text-xs tabular-nums">
                            <p className="font-semibold text-primary">ROAS {kpi.roas}x</p>
                            <p className="text-muted-foreground">CTR {kpi.ctrPct}%</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={c.status === "active" ? "default" : "secondary"}>
                              {c.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-end">
                            <div className="flex justify-end gap-1">
                              {c.status !== "active" && (
                                <Button
                                  size="sm"
                                  onClick={() => statusMut.mutate({ id: c.id, status: "active" })}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {tr("Approuver & Activer", "اعتماد وتفعيل")}
                                </Button>
                              )}
                              {c.status === "active" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => statusMut.mutate({ id: c.id, status: "paused" })}
                                >
                                  {tr("Pause", "إيقاف")}
                                </Button>
                              )}
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                aria-label={tr("Modifier", "تعديل")}
                                onClick={() => {
                                  setEditingCampId(c.id);
                                  setCampForm({
                                    name: c.name,
                                    campaign_type: c.campaign_type,
                                    channel: c.channel,
                                    target_segment: c.target_segment ?? "all",
                                    budget_tnd: String(c.budget_tnd),
                                    spend_tnd: String(c.spend_tnd),
                                    utm_campaign: c.utm_campaign ?? "",
                                    revenue_tnd: String(c.revenue_tnd),
                                    starts_at: c.starts_at ?? "",
                                    ends_at: c.ends_at ?? "",
                                    notes: c.notes ?? "",
                                  });
                                  setCampOpen(true);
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
                                      `Supprimer la campagne « ${c.name} » ?`,
                                      `حذف الحملة « ${c.name} »؟`,
                                    ),
                                    confirmLabel: tr("Supprimer", "حذف"),
                                    destructive: true,
                                    onConfirm: () => delCampMut.mutate(c.id),
                                  })
                                }
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Meta Business (Pixel, CAPI & XML Catalog) */}
        <TabsContent value="meta" className="space-y-6">
          {/* Live XML Feed Card */}
          <div className="rounded-2xl border border-primary/25 bg-primary-soft/40 p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {tr(
                    "Flux Catalogue Meta Commerce (XML en direct)",
                    "رابط كتالوج Meta Commerce (XML مباشر)",
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Collez cette URL dans Meta Commerce Manager → Sources de données pour synchroniser automatiquement vos produits, prix TND, promos et stock réel.",
                    "الصق هذا الرابط في Meta Commerce Manager لمزامنة منتجاتك وأسعارك ومخزونك تلقائياً.",
                  )}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(catalogFeedUrl);
                    toast.success(tr("URL du flux copiée", "تم نسخ الرابط"));
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> {tr("Copier l'URL", "نسخ الرابط")}
                </Button>
                <Button asChild size="sm">
                  <a href="/api/meta-catalog.xml" target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" /> {tr("Ouvrir XML", "فتح XML")}
                  </a>
                </Button>
              </div>
            </div>
            <code className="mt-3 block overflow-x-auto rounded-lg border bg-background px-3 py-2 text-xs">
              {catalogFeedUrl}
            </code>
          </div>

          {/* Live Google Merchant Center XML Feed Card */}
          <div className="rounded-2xl border border-sky-500/25 bg-sky-50/50 p-5 shadow-card dark:bg-sky-950/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {tr(
                    "Flux Google Merchant Center / Google Shopping (XML en direct)",
                    "رابط Google Merchant Center (XML مباشر)",
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Collez cette URL dans Google Merchant Center → Sources de données (récupération planifiée) pour synchroniser prix TND, promos, codes-barres GTIN et disponibilité Tunisie.",
                    "الصق هذا الرابط في Google Merchant Center لمزامنة منتجاتك وأسعارك بالدينار التونسي تلقائياً.",
                  )}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(googleMerchantFeedUrl);
                    toast.success(tr("URL Google Merchant copiée", "تم نسخ رابط Google Merchant"));
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> {tr("Copier l'URL", "نسخ الرابط")}
                </Button>
                <Button asChild size="sm">
                  <a href="/api/google-merchant.xml" target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" /> {tr("Ouvrir XML", "فتح XML")}
                  </a>
                </Button>
              </div>
            </div>
            <code className="mt-3 block overflow-x-auto rounded-lg border bg-background px-3 py-2 text-xs">
              {googleMerchantFeedUrl}
            </code>
          </div>

          {/* Google Analytics 4, GTM & Search Console Form */}
          <div className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">
                  {tr(
                    "Google Analytics 4 (GA4), Google Tag Manager (GTM) & Search Console",
                    "إعدادات Google Analytics 4 وGTM وSearch Console",
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Suivi des conversions e-commerce, retargeting Google Ads et vérification de propriété Search Console.",
                    "تتبع التحويلات والتحقق من ملكية الموقع في Google Search Console.",
                  )}
                </p>
              </div>
              <Badge variant={googleForm.googleEnabled ? "default" : "secondary"}>
                {googleForm.googleEnabled ? tr("Actif", "مفعّل") : tr("Inactif", "غير مفعّل")}
              </Badge>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Google Analytics 4 (Measurement ID)</Label>
                <Input
                  dir="ltr"
                  placeholder="G-XXXXXXXXXX"
                  value={googleForm.ga4MeasurementId}
                  onChange={(e) =>
                    setGoogleForm({ ...googleForm, ga4MeasurementId: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Google Tag Manager (Container ID)</Label>
                <Input
                  dir="ltr"
                  placeholder="GTM-XXXXXXX"
                  value={googleForm.gtmContainerId}
                  onChange={(e) => setGoogleForm({ ...googleForm, gtmContainerId: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Google Search Console (balise meta)</Label>
                <Input
                  dir="ltr"
                  placeholder="google-site-verification token"
                  value={googleForm.googleSiteVerification}
                  onChange={(e) =>
                    setGoogleForm({ ...googleForm, googleSiteVerification: e.target.value })
                  }
                />
              </div>
              <label className="flex items-center justify-between rounded-xl border p-3 text-sm md:col-span-3">
                <span>
                  {tr(
                    "Activer le suivi Google Analytics 4 / Tag Manager sur la boutique",
                    "تفعيل تتبع Google Analytics 4 / GTM على المتجر",
                  )}
                </span>
                <Switch
                  checked={googleForm.googleEnabled}
                  onCheckedChange={(v) => setGoogleForm({ ...googleForm, googleEnabled: v })}
                />
              </label>
            </div>

            <div className="mt-4 flex justify-end border-t pt-4">
              <Button disabled={saveGoogleMut.isPending} onClick={() => saveGoogleMut.mutate()}>
                {saveGoogleMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Enregistrer Google", "حفظ إعدادات Google")}
              </Button>
            </div>
          </div>

          {/* Meta Credentials Form */}
          <div className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                {tr(
                  "Connexion Meta Business Suite (Pixel & Conversions API)",
                  "إعدادات Meta Pixel وConversions API",
                )}
              </p>
              <Badge
                variant={metaQ.data?.connectionStatus === "connected" ? "default" : "secondary"}
              >
                {metaQ.data?.connectionStatus === "connected"
                  ? tr("Connecté", "متصل")
                  : metaQ.data?.connectionStatus === "error"
                    ? tr("Erreur API", "خطأ اتصال")
                    : tr("Non configuré", "غير مُعدّ")}
              </Badge>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Meta Pixel ID</Label>
                <Input
                  dir="ltr"
                  placeholder="123456789012345"
                  value={metaForm.pixelId}
                  onChange={(e) => setMetaForm({ ...metaForm, pixelId: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Meta Ad Account ID</Label>
                <Input
                  dir="ltr"
                  placeholder="act_123456789"
                  value={metaForm.adAccountId}
                  onChange={(e) => setMetaForm({ ...metaForm, adAccountId: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Meta Catalog ID</Label>
                <Input
                  dir="ltr"
                  placeholder="9876543210"
                  value={metaForm.catalogId}
                  onChange={(e) => setMetaForm({ ...metaForm, catalogId: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Test Event Code (CAPI Diagnostics)</Label>
                <Input
                  dir="ltr"
                  placeholder="TEST12345"
                  value={metaForm.testEventCode}
                  onChange={(e) => setMetaForm({ ...metaForm, testEventCode: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>Meta System User Access Token (server-only)</Label>
                <Input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  placeholder={
                    metaQ.data?.hasAccessToken
                      ? `${metaQ.data.accessTokenHint} (${tr("enregistré", "محفوظ")})`
                      : "EAAB..."
                  }
                  value={metaForm.capiAccessToken}
                  onChange={(e) => setMetaForm({ ...metaForm, capiAccessToken: e.target.value })}
                />
              </div>
              <label className="flex items-center justify-between rounded-xl border p-3 text-sm">
                <span>{tr("Activer Meta Pixel navigateur", "تفعيل Meta Pixel")}</span>
                <Switch
                  checked={metaForm.pixelEnabled}
                  onCheckedChange={(v) => setMetaForm({ ...metaForm, pixelEnabled: v })}
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border p-3 text-sm">
                <span>{tr("Activer Conversions API serveur (CAPI)", "تفعيل Conversions API")}</span>
                <Switch
                  checked={metaForm.capiEnabled}
                  onCheckedChange={(v) => setMetaForm({ ...metaForm, capiEnabled: v })}
                />
              </label>
            </div>

            {metaQ.data?.lastError && (
              <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {metaQ.data.lastError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap justify-between gap-2 border-t pt-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={testMetaMut.isPending}
                  onClick={() => testMetaMut.mutate()}
                >
                  <Zap className="h-4 w-4" />
                  {tr("Tester Meta Graph API", "اختبار اتصال Meta")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={testCapiMut.isPending}
                  onClick={() => testCapiMut.mutate()}
                >
                  <Send className="h-4 w-4" />
                  {tr("Émettre événement CAPI test", "اختبار حدث CAPI")}
                </Button>
              </div>
              <Button disabled={saveMetaMut.isPending} onClick={() => saveMetaMut.mutate()}>
                {saveMetaMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Enregistrer Meta", "حفظ إعدادات Meta")}
              </Button>
            </div>
          </div>

          {/* CAPI Diagnostics Log */}
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="border-b px-5 py-3 text-sm font-semibold">
              {tr("Journal des événements Conversions API / Pixel", "سجل أحداث Meta CAPI")}
            </div>
            <table className="w-full text-xs">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-start">Date</th>
                  <th className="px-4 py-2 text-start">Event</th>
                  <th className="px-4 py-2 text-start">Event ID (Dedup)</th>
                  <th className="px-4 py-2 text-start">Status</th>
                  <th className="px-4 py-2 text-start">Info</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(eventsQ.data ?? []).map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2 text-muted-foreground">
                      {formatDate(ev.created_at, locale)}
                    </td>
                    <td className="px-4 py-2 font-semibold">{ev.event_name}</td>
                    <td className="px-4 py-2 font-mono">{ev.event_id}</td>
                    <td className="px-4 py-2">
                      <Badge variant={ev.status === "sent" ? "default" : "outline"}>
                        {ev.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{ev.error_message || "OK"}</td>
                  </tr>
                ))}
                {!(eventsQ.data ?? []).length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      {tr("Aucun événement CAPI journalisé.", "لا توجد أحداث مسجلة بعد.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* Tab 3: Abandoned Carts */}
        <TabsContent value="carts">
          {!(cartsQ.data ?? []).length ? (
            <EmptyState
              icon={ShoppingCart}
              title={tr("Aucun panier abandonné détecté", "لا توجد سلات متروكة حالياً")}
              description={tr(
                "Dès qu'un visiteur saisit ses coordonnées au panier sans finaliser sa commande, son panier apparaît ici pour une relance WhatsApp/SMS en 1 clic.",
                "عندما يترك حريف سلته قبل إتمام الطلب تظهر هنا لإعادة التذكير بضغطة واحدة.",
              )}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-start">{tr("Client", "الحريف")}</th>
                    <th className="px-4 py-3 text-end">{tr("Montant", "المبلغ")}</th>
                    <th className="px-4 py-3 text-start">{tr("Statut", "الحالة")}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(cartsQ.data ?? []).map((cart) => (
                    <tr key={cart.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">
                          {cart.customer_name || cart.customer_email || "Visiteur"}
                        </p>
                        <p className="text-xs text-muted-foreground" dir="ltr">
                          {cart.customer_phone || "—"} · {formatDate(cart.updated_at, locale)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-end font-semibold text-primary">
                        {formatTND(Number(cart.subtotal_tnd), locale)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={cart.status === "recovered" ? "default" : "secondary"}>
                          {cart.status} ({cart.reminder_count})
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={cartDraftMut.isPending}
                            onClick={() => cartDraftMut.mutate(cart.id)}
                          >
                            <Sparkles className="h-3.5 w-3.5 text-primary" />
                            {tr("Relance IA", "تذكير ذكي")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              remindMut.mutate({ id: cart.id, count: cart.reminder_count })
                            }
                          >
                            {tr("Relancer", "تذكير")}
                          </Button>
                          {cart.status !== "recovered" && (
                            <Button size="sm" onClick={() => recoverMut.mutate(cart.id)}>
                              {tr("Récupéré", "تم الاسترجاع")}
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive"
                            aria-label={tr("Supprimer", "حذف")}
                            onClick={() => delCartMut.mutate(cart.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        {/* Tab 4: Newsletter Subscribers */}
        <TabsContent value="newsletter">
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="flex items-center justify-between border-b px-5 py-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Mail className="h-4 w-4 text-primary" />
                {tr("Abonnés Newsletter", "المشتركون في النشرة البريدية")} (
                {newsQ.data?.length ?? 0})
              </p>
              <Button size="sm" variant="outline" onClick={exportNewsletterCsv}>
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
            </div>
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-start">Email</th>
                  <th className="px-4 py-2.5 text-start">{tr("Langue", "اللغة")}</th>
                  <th className="px-4 py-2.5 text-start">{tr("Inscription", "التاريخ")}</th>
                  <th className="px-4 py-2.5 text-end" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {(newsQ.data ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium" dir="ltr">
                      {s.email}
                      {!s.is_subscribed && (
                        <span className="ms-2 text-xs font-normal text-destructive">
                          {tr("désinscrit", "ألغى الاشتراك")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 uppercase text-xs">{s.locale}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {formatDate(s.subscribed_at, locale)}
                    </td>
                    <td className="px-4 py-2.5 text-end">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        aria-label={tr("Supprimer", "حذف")}
                        onClick={() => delSubMut.mutate(s.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="redirects">
          <UrlRedirectsPanel />
        </TabsContent>
      </Tabs>

      {/* New / Edit Campaign Dialog */}
      <Dialog
        open={campOpen}
        onOpenChange={(o) => {
          setCampOpen(o);
          if (!o) setEditingCampId(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCampId
                ? tr("Modifier la campagne", "تعديل الحملة")
                : tr("Nouvelle campagne marketing", "حملة تسويقية جديدة")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 md:grid-cols-2">
            {!editingCampId && (
              <div className="space-y-1 md:col-span-2">
                <Label>{tr("Partir d'une occasion (optionnel)", "ابدأ من مناسبة (اختياري)")}</Label>
                <Select
                  value=""
                  onValueChange={(key) => {
                    const occ = OCCASIONS.find((o) => o.key === key);
                    if (!occ) return;
                    const start = campForm.starts_at || new Date().toISOString().slice(0, 10);
                    setCampForm({
                      ...campForm,
                      name: tr(occ.name_fr, occ.name_ar),
                      campaign_type: occ.campaign_type,
                      starts_at: start,
                      ends_at: occasionEnd(start, occ.days),
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Choisir une occasion", "اختر مناسبة")} />
                  </SelectTrigger>
                  <SelectContent>
                    {OCCASIONS.map((o) => (
                      <SelectItem key={o.key} value={o.key}>
                        {tr(o.name_fr, o.name_ar)} · {o.days} j
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Nom de la campagne *", "اسم الحملة *")}</Label>
              <Input
                value={campForm.name}
                onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
                placeholder="Ex. Promo Flash Automne — Audio & Cuisine"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Type", "النوع")}</Label>
              <Select
                value={campForm.campaign_type}
                onValueChange={(v) =>
                  setCampForm({
                    ...campForm,
                    campaign_type: v as MarketingCampaignRow["campaign_type"],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="promo">Promo</SelectItem>
                  <SelectItem value="flash_sale">Flash Sale</SelectItem>
                  <SelectItem value="launch">Nouveau produit</SelectItem>
                  <SelectItem value="retargeting">Retargeting</SelectItem>
                  <SelectItem value="seasonal">Saisonnière</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Canal", "القناة")}</Label>
              <Select
                value={campForm.channel}
                onValueChange={(v) =>
                  setCampForm({ ...campForm, channel: v as MarketingCampaignRow["channel"] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="meta_ads">Meta Ads (FB + IG)</SelectItem>
                  <SelectItem value="facebook">Facebook</SelectItem>
                  <SelectItem value="instagram">Instagram</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Budget (DT)", "الميزانية (د.ت)")}</Label>
              <Input
                type="number"
                min="0"
                value={campForm.budget_tnd}
                onChange={(e) => setCampForm({ ...campForm, budget_tnd: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Segment cible", "الشريحة المستهدفة")}</Label>
              <Select
                value={campForm.target_segment}
                onValueChange={(v) => setCampForm({ ...campForm, target_segment: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{tr("Tous les clients", "جميع الحرفاء")}</SelectItem>
                  <SelectItem value="vip">Clients VIP</SelectItem>
                  <SelectItem value="returning">Clients fidèles</SelectItem>
                  <SelectItem value="inactive">Inactifs (+60j)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {editingCampId && (
              <>
                <div className="space-y-1">
                  <Label>{tr("Dépensé (DT)", "المصروف (د.ت)")}</Label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={campForm.spend_tnd}
                    onChange={(e) => setCampForm({ ...campForm, spend_tnd: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{tr("Code utm_campaign des liens", "رمز utm_campaign")}</Label>
                  <Input
                    maxLength={100}
                    placeholder="ete_2026"
                    value={campForm.utm_campaign}
                    onChange={(e) => setCampForm({ ...campForm, utm_campaign: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{tr("Revenu attribué (DT)", "العائد (د.ت)")}</Label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={campForm.revenue_tnd}
                    onChange={(e) => setCampForm({ ...campForm, revenue_tnd: e.target.value })}
                  />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCampOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={createCampMut.isPending || !campForm.name.trim()}
              onClick={() => createCampMut.mutate()}
            >
              {createCampMut.isPending && <Loader2 className="animate-spin" />}
              {editingCampId
                ? tr("Enregistrer", "حفظ")
                : tr("Créer (soumis à approbation)", "إنشاء للموافقة")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!cartDraftDialog}
        onOpenChange={(o) => {
          if (!o) setCartDraftDialog(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              {tr("Relance panier personnalisée (IA)", "رسالة استرجاع السلة (IA)")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              <strong>{tr("Articles :", "المنتجات:")}</strong> {cartDraftDialog?.itemsSummary}
            </p>
            <Textarea
              rows={4}
              value={cartDraftDialog?.message ?? ""}
              onChange={(e) =>
                setCartDraftDialog((prev) => (prev ? { ...prev, message: e.target.value } : prev))
              }
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setCartDraftDialog(null)}>
              {tr("Fermer", "إغلاق")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!cartDraftDialog?.message) return;
                void navigator.clipboard.writeText(cartDraftDialog.message);
                toast.success(tr("Message copié", "تم نسخ الرسالة"));
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {tr("Copier", "نسخ")}
            </Button>
            {cartDraftDialog?.phone && (
              <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
                <a
                  href={`https://wa.me/216${cartDraftDialog.phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent(cartDraftDialog.message)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
