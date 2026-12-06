import { useAuth } from "@/hooks/use-auth";
import { DiscountSimulator } from "@/components/admin/DiscountSimulator";
import { EMPTY_SCOPE, PromoScopeFields } from "@/components/admin/PromoScopeFields";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  Award,
  Copy,
  CreditCard,
  Flame,
  Gift,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from "lucide-react";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { useAdminConfirm } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { BundlesAndGiftsPanel } from "@/components/admin/BundlesAndGiftsPanel";
import { supabase } from "@/integrations/supabase/client";
import {
  deleteFlashSale,
  deleteGiftCard,
  deleteProductBundle,
  deletePromotion,
  fetchAllLoyaltyAccounts,
  fetchFlashSales,
  fetchGiftCards,
  fetchPaymentGatewaysAdmin,
  fetchProductBundles,
  fetchPromotions,
  saveFlashSale,
  saveGiftCard,
  savePaymentGatewayAdmin,
  saveProductBundle,
  savePromotion,
  type PaymentGatewayStatusRow,
} from "@/lib/commerce/conversion-api";
import { computeBundleSavings } from "@/lib/commerce/conversion";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/promos")({
  head: () => ({
    meta: [
      { title: "Promos, Ventes Flash, Paiements & Fidélité — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPromosPage,
});

function AdminPromosPage() {
  const { isAdmin } = useAuth();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  // Promo dialog
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoForm, setPromoForm] = useState({
    id: "",
    code: "",
    description: "",
    type: "percent" as "percent" | "fixed",
    value: "10",
    min_order_amount: "0",
    max_uses: "",
    ends_at: "",
    is_active: true,
    scope: EMPTY_SCOPE,
  });

  // Flash sale dialog
  const [flashOpen, setFlashOpen] = useState(false);
  const [flashForm, setFlashForm] = useState({
    id: "",
    title_fr: "",
    title_ar: "",
    subtitle_fr: "",
    discount_pct: "20",
    promo_code: "",
    ends_at: new Date(Date.now() + 72 * 3600 * 1000).toISOString().slice(0, 16),
    is_active: true,
  });

  // Bundle dialog
  const [bundleOpen, setBundleOpen] = useState(false);
  const [bundleForm, setBundleForm] = useState({
    id: "",
    name_fr: "",
    name_ar: "",
    description_fr: "",
    product_ids: [] as string[],
    bundle_price_tnd: "",
    compare_price_tnd: "",
    is_active: true,
  });

  // Gift card dialog
  const [gcOpen, setGcOpen] = useState(false);
  const [gcForm, setGcForm] = useState({
    id: "",
    code: "",
    initial_balance_tnd: "50",
    remaining_balance_tnd: "50",
    recipient_name: "",
    recipient_email: "",
    expires_at: "",
    is_active: true,
  });

  const promosQ = useQuery({ queryKey: ["conv", "promos"], queryFn: fetchPromotions });
  const flashQ = useQuery({ queryKey: ["conv", "flash"], queryFn: () => fetchFlashSales(false) });
  const bundlesQ = useQuery({
    queryKey: ["conv", "bundles"],
    queryFn: () => fetchProductBundles(false),
  });
  const giftCardsQ = useQuery({ queryKey: ["conv", "gift-cards"], queryFn: fetchGiftCards });
  const gatewaysQ = useQuery({
    queryKey: ["conv", "gateways"],
    queryFn: fetchPaymentGatewaysAdmin,
  });
  const loyaltyQ = useQuery({ queryKey: ["conv", "loyalty"], queryFn: fetchAllLoyaltyAccounts });
  const catalogQ = useQuery({
    queryKey: ["conv", "catalog-products"],
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select("id, name_fr, price")
        .eq("status", "published")
        .order("name_fr")
        .limit(100);
      return data ?? [];
    },
  });

  // Scope columns are sent only when used, or once the database has them (migration 0093).
  function scopePayload() {
    const s = promoForm.scope;
    const used = s.category_id || s.product_ids.length || s.max_uses_per_customer;
    if (!used && !promosQ.data?.some((p) => "category_id" in p)) return undefined;
    return {
      category_id: s.category_id || null,
      product_ids: s.product_ids.length ? s.product_ids : null,
      max_uses_per_customer: s.max_uses_per_customer ? Number(s.max_uses_per_customer) : null,
    };
  }

  const savePromoM = useMutation({
    mutationFn: () =>
      savePromotion({
        ...(promoForm.id ? { id: promoForm.id } : {}),
        code: promoForm.code,
        description: promoForm.description,
        type: promoForm.type,
        value: Number(promoForm.value || 0),
        min_order_amount: Number(promoForm.min_order_amount || 0),
        max_uses: promoForm.max_uses ? Number(promoForm.max_uses) : null,
        scope: scopePayload(),
        ends_at: promoForm.ends_at ? new Date(promoForm.ends_at).toISOString() : null,
        is_active: promoForm.is_active,
      }),
    onSuccess: () => {
      setPromoOpen(false);
      toast.success(tr("Code promo enregistré", "تم حفظ رمز التخفيض"));
      qc.invalidateQueries({ queryKey: ["conv", "promos"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delPromoM = useMutation({
    mutationFn: deletePromotion,
    onSuccess: () => {
      toast.success(tr("Code promo supprimé", "تم حذف الرمز"));
      qc.invalidateQueries({ queryKey: ["conv", "promos"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveFlashM = useMutation({
    mutationFn: () =>
      saveFlashSale({
        ...(flashForm.id ? { id: flashForm.id } : {}),
        title_fr: flashForm.title_fr,
        title_ar: flashForm.title_ar || flashForm.title_fr,
        subtitle_fr: flashForm.subtitle_fr,
        discount_pct: Number(flashForm.discount_pct || 15),
        promo_code: flashForm.promo_code,
        ends_at: new Date(flashForm.ends_at).toISOString(),
        is_active: flashForm.is_active,
      }),
    onSuccess: () => {
      setFlashOpen(false);
      toast.success(tr("Vente flash enregistrée", "تم حفظ التخفيض السريع"));
      qc.invalidateQueries({ queryKey: ["conv", "flash"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delFlashM = useMutation({
    mutationFn: deleteFlashSale,
    onSuccess: () => {
      toast.success(tr("Vente flash supprimée", "تم الحذف"));
      qc.invalidateQueries({ queryKey: ["conv", "flash"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveBundleM = useMutation({
    mutationFn: () =>
      saveProductBundle({
        ...(bundleForm.id ? { id: bundleForm.id } : {}),
        name_fr: bundleForm.name_fr,
        name_ar: bundleForm.name_ar || bundleForm.name_fr,
        description_fr: bundleForm.description_fr,
        product_ids: bundleForm.product_ids,
        bundle_price_tnd: Number(bundleForm.bundle_price_tnd || 1),
        compare_price_tnd: Number(bundleForm.compare_price_tnd || bundleForm.bundle_price_tnd || 1),
        is_active: bundleForm.is_active,
      }),
    onSuccess: () => {
      setBundleOpen(false);
      toast.success(tr("Pack / Bundle enregistré", "تم حفظ الباقة"));
      qc.invalidateQueries({ queryKey: ["conv", "bundles"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delBundleM = useMutation({
    mutationFn: deleteProductBundle,
    onSuccess: () => {
      toast.success(tr("Pack supprimé", "تم حذف الباقة"));
      qc.invalidateQueries({ queryKey: ["conv", "bundles"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveGcM = useMutation({
    mutationFn: () =>
      saveGiftCard({
        ...(gcForm.id ? { id: gcForm.id } : {}),
        code: gcForm.code,
        initial_balance_tnd: Number(gcForm.initial_balance_tnd || 50),
        remaining_balance_tnd: Number(
          gcForm.remaining_balance_tnd || gcForm.initial_balance_tnd || 50,
        ),
        recipient_name: gcForm.recipient_name,
        recipient_email: gcForm.recipient_email,
        expires_at: gcForm.expires_at || null,
        is_active: gcForm.is_active,
      }),
    onSuccess: () => {
      setGcOpen(false);
      toast.success(tr("Carte cadeau enregistrée", "تم حفظ بطاقة الهدية"));
      qc.invalidateQueries({ queryKey: ["conv", "gift-cards"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delGcM = useMutation({
    mutationFn: deleteGiftCard,
    onSuccess: () => {
      toast.success(tr("Carte cadeau supprimée", "تم حذف بطاقة الهدية"));
      qc.invalidateQueries({ queryKey: ["conv", "gift-cards"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveGatewayM = useMutation({
    mutationFn: savePaymentGatewayAdmin,
    onSuccess: () => {
      toast.success(tr("Passerelle de paiement enregistrée", "تم حفظ بوابة الدفع"));
      qc.invalidateQueries({ queryKey: ["conv", "gateways"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/payment-webhook`
      : "https://greenshop-drab.vercel.app/api/payment-webhook";

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Tag}
        title={tr("Promos, Ventes Flash, Paiements & Fidélité", "العروض والدفع الإلكتروني والولاء")}
        description={tr(
          "Codes promo, ventes flash avec compte à rebours, packs produits, cartes cadeaux TND, passerelles Tunisie (Konnect/Flouci/Paymee/ClicToPay) et points fidélité.",
          "رموز التخفيض، العروض السريعة، الباقات، بطاقات الهدايا، بوابات الدفع التونسية وبرنامج الولاء.",
        )}
      />

      <Tabs defaultValue="promos" className="space-y-5">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="promos">
            <Tag className="me-1.5 h-4 w-4" />
            {tr("Codes Promo", "رموز التخفيض")} ({promosQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="flash">
            <Flame className="me-1.5 h-4 w-4" />
            {tr("Ventes Flash", "عروض سريعة")} ({flashQ.data?.length ?? 0})
          </TabsTrigger>
          {isAdmin && <TabsTrigger value="simulation">{tr("Simulation", "محاكاة")}</TabsTrigger>}
          <TabsTrigger value="bundles">
            <Layers className="me-1.5 h-4 w-4" />
            {tr("Packs / Bundles", "الباقات")} ({bundlesQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="giftcards">
            <Gift className="me-1.5 h-4 w-4" />
            {tr("Cartes Cadeaux", "بطاقات الهدايا")} ({giftCardsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="payments">
            <CreditCard className="me-1.5 h-4 w-4" />
            {tr("Paiement en ligne TN", "الدفع الإلكتروني")}
          </TabsTrigger>
          <TabsTrigger value="loyalty">
            <Award className="me-1.5 h-4 w-4" />
            {tr("Fidélité", "الولاء")} ({loyaltyQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="packs-gifts">
            <Gift className="me-1.5 h-4 w-4" />
            {tr("Packs & Cadeaux", "الباقات والهدايا")}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PROMO CODES */}
        <TabsContent value="promos" className="space-y-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setPromoForm({
                  id: "",
                  code: "",
                  description: "",
                  type: "percent",
                  value: "10",
                  min_order_amount: "0",
                  max_uses: "",
                  ends_at: "",
                  is_active: true,
                  scope: EMPTY_SCOPE,
                });
                setPromoOpen(true);
              }}
            >
              <Plus /> {tr("Nouveau code promo", "رمز تخفيض جديد")}
            </Button>
          </div>
          {promosQ.error ? (
            <ErrorState error={promosQ.error} onRetry={() => promosQ.refetch()} />
          ) : (
            <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 text-start">Code</th>
                      <th className="px-4 py-3 text-start">{tr("Remise", "التخفيض")}</th>
                      <th className="px-4 py-3 text-end">{tr("Min. panier", "الحد الأدنى")}</th>
                      <th className="px-4 py-3 text-end">{tr("Utilisations", "الاستخدام")}</th>
                      <th className="px-4 py-3 text-start">{tr("Statut", "الحالة")}</th>
                      <th className="px-4 py-3 text-end">{tr("Actions", "إجراءات")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(promosQ.data ?? []).map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3">
                          <p className="font-mono font-bold text-primary">{p.code}</p>
                          {p.description && (
                            <p className="text-xs text-muted-foreground">{p.description}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {p.type === "percent"
                            ? `-${p.value}%`
                            : `-${formatTND(Number(p.value), locale)}`}
                        </td>
                        <td className="px-4 py-3 text-end tabular-nums">
                          {formatTND(Number(p.min_order_amount ?? 0), locale)}
                        </td>
                        <td className="px-4 py-3 text-end tabular-nums">
                          {p.used_count} {p.max_uses ? `/ ${p.max_uses}` : ""}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={p.is_active ? "default" : "secondary"}>
                            {p.is_active ? tr("Actif", "مفعّل") : tr("Inactif", "معطّل")}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label={tr("Modifier", "تعديل")}
                              onClick={() => {
                                setPromoForm({
                                  id: p.id,
                                  code: p.code,
                                  description: p.description ?? "",
                                  type: p.type,
                                  value: String(p.value),
                                  min_order_amount: String(p.min_order_amount ?? 0),
                                  max_uses: p.max_uses ? String(p.max_uses) : "",
                                  ends_at: p.ends_at ? p.ends_at.slice(0, 10) : "",
                                  is_active: p.is_active,
                                  scope: {
                                    category_id: p.category_id ?? "",
                                    product_ids: p.product_ids ?? [],
                                    max_uses_per_customer: String(p.max_uses_per_customer ?? ""),
                                  },
                                });
                                setPromoOpen(true);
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
                                    `Supprimer le code « ${p.code} » ?`,
                                    `حذف الكود « ${p.code} »؟`,
                                  ),
                                  confirmLabel: tr("Supprimer", "حذف"),
                                  destructive: true,
                                  onConfirm: () => delPromoM.mutate(p.id),
                                })
                              }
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
            </div>
          )}
        </TabsContent>

        {/* TAB 2: FLASH SALES */}
        <TabsContent value="flash" className="space-y-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setFlashForm({
                  id: "",
                  title_fr: "",
                  title_ar: "",
                  subtitle_fr: "",
                  discount_pct: "20",
                  promo_code: "",
                  ends_at: new Date(Date.now() + 72 * 3600 * 1000).toISOString().slice(0, 16),
                  is_active: true,
                });
                setFlashOpen(true);
              }}
            >
              <Plus /> {tr("Nouvelle vente flash", "عرض سريع جديد")}
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {(flashQ.data ?? []).map((f) => (
              <Card key={f.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{f.title_fr}</CardTitle>
                      <CardDescription>{f.subtitle_fr}</CardDescription>
                    </div>
                    <Badge variant={f.is_active ? "default" : "secondary"}>
                      -{f.discount_pct}%
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-xs">
                  <div className="space-y-0.5 text-muted-foreground">
                    <p>
                      {tr("Fin :", "ينتهي:")} {formatDate(f.ends_at, locale, true)}
                    </p>
                    {f.promo_code && (
                      <p className="font-mono font-semibold text-primary">Code: {f.promo_code}</p>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      onClick={() => {
                        setFlashForm({
                          id: f.id,
                          title_fr: f.title_fr,
                          title_ar: f.title_ar,
                          subtitle_fr: f.subtitle_fr ?? "",
                          discount_pct: String(f.discount_pct),
                          promo_code: f.promo_code ?? "",
                          ends_at: f.ends_at.slice(0, 16),
                          is_active: f.is_active,
                        });
                        setFlashOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      onClick={() => delFlashM.mutate(f.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* TAB 3: BUNDLES */}
        {isAdmin && (
          <TabsContent value="simulation">
            <DiscountSimulator />
          </TabsContent>
        )}

        <TabsContent value="bundles" className="space-y-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setBundleForm({
                  id: "",
                  name_fr: "",
                  name_ar: "",
                  description_fr: "",
                  product_ids: [],
                  bundle_price_tnd: "",
                  compare_price_tnd: "",
                  is_active: true,
                });
                setBundleOpen(true);
              }}
            >
              <Plus /> {tr("Nouveau pack / bundle", "باقة جديدة")}
            </Button>
          </div>
          {!(bundlesQ.data ?? []).length ? (
            <EmptyState
              icon={Layers}
              title={tr("Aucun pack créé", "لا توجد باقات حالياً")}
              description={tr(
                "Regroupez 2 ou 3 produits à tarif préférentiel pour augmenter le panier moyen.",
                "ادمج منتجين أو أكثر بسعر مخفّض لرفع متوسط السلة.",
              )}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(bundlesQ.data ?? []).map((b) => {
                const { savingsPct } = computeBundleSavings(
                  b.compare_price_tnd,
                  b.bundle_price_tnd,
                );
                return (
                  <Card key={b.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">{b.name_fr}</CardTitle>
                          {b.description_fr && (
                            <CardDescription>{b.description_fr}</CardDescription>
                          )}
                        </div>
                        <Badge>-{savingsPct}%</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="flex items-center justify-between text-sm">
                      <div>
                        <span className="font-bold text-primary">
                          {formatTND(Number(b.bundle_price_tnd), locale)}
                        </span>{" "}
                        <span className="text-xs text-muted-foreground line-through">
                          {formatTND(Number(b.compare_price_tnd), locale)}
                        </span>
                        <p className="text-xs text-muted-foreground">
                          {b.product_ids.length} {tr("produit(s)", "منتجات")}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={() => {
                            setBundleForm({
                              id: b.id,
                              name_fr: b.name_fr,
                              name_ar: b.name_ar,
                              description_fr: b.description_fr ?? "",
                              product_ids: b.product_ids ?? [],
                              bundle_price_tnd: String(b.bundle_price_tnd),
                              compare_price_tnd: String(b.compare_price_tnd),
                              is_active: b.is_active,
                            });
                            setBundleOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          onClick={() => delBundleM.mutate(b.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: GIFT CARDS */}
        <TabsContent value="giftcards" className="space-y-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setGcForm({
                  id: "",
                  code: "",
                  initial_balance_tnd: "50",
                  remaining_balance_tnd: "50",
                  recipient_name: "",
                  recipient_email: "",
                  expires_at: "",
                  is_active: true,
                });
                setGcOpen(true);
              }}
            >
              <Plus /> {tr("Créer une carte cadeau", "إنشاء بطاقة هدية")}
            </Button>
          </div>
          {!(giftCardsQ.data ?? []).length ? (
            <EmptyState
              icon={Gift}
              title={tr("Aucune carte cadeau émise", "لا توجد بطاقات هدايا بعد")}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-start">Code</th>
                    <th className="px-4 py-3 text-start">{tr("Bénéficiaire", "المستفيد")}</th>
                    <th className="px-4 py-3 text-end">{tr("Solde restant", "الرصيد المتبقي")}</th>
                    <th className="px-4 py-3 text-end">{tr("Actions", "إجراءات")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(giftCardsQ.data ?? []).map((gc) => (
                    <tr key={gc.id}>
                      <td className="px-4 py-3 font-mono font-bold text-primary">{gc.code}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{gc.recipient_name || "—"}</p>
                        <p className="text-xs text-muted-foreground">{gc.recipient_email || ""}</p>
                      </td>
                      <td className="px-4 py-3 text-end font-semibold tabular-nums">
                        {formatTND(Number(gc.remaining_balance_tnd), locale)} /{" "}
                        {formatTND(Number(gc.initial_balance_tnd), locale)}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => {
                              setGcForm({
                                id: gc.id,
                                code: gc.code,
                                initial_balance_tnd: String(gc.initial_balance_tnd),
                                remaining_balance_tnd: String(gc.remaining_balance_tnd),
                                recipient_name: gc.recipient_name ?? "",
                                recipient_email: gc.recipient_email ?? "",
                                expires_at: gc.expires_at ?? "",
                                is_active: gc.is_active,
                              });
                              setGcOpen(true);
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
                                title: tr("Supprimer cette carte cadeau ?", "حذف بطاقة الهدية؟"),
                                confirmLabel: tr("Supprimer", "حذف"),
                                destructive: true,
                                requireReason: true,
                                onConfirm: (reason) => delGcM.mutate({ id: gc.id, reason }),
                              })
                            }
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

        {/* TAB 5: TUNISIAN ONLINE PAYMENT GATEWAYS */}
        <TabsContent value="payments" className="space-y-4">
          <div className="rounded-2xl border border-primary/25 bg-primary-soft/30 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-sm">
                  {tr("URL Webhook Paiement Sécurisé (TND)", "رابط Webhook للدفع الإلكتروني")}
                </p>
                <p className="text-muted-foreground">
                  {tr(
                    "Renseignez cette URL de notification dans votre espace Konnect / Flouci / Paymee / ClicToPay (en-tête x-webhook-secret).",
                    "استخدم هذا الرابط لتأكيد الدفع تلقائياً من Konnect أو Flouci أو Paymee.",
                  )}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(webhookUrl);
                  toast.success(tr("URL Webhook copiée", "تم نسخ الرابط"));
                }}
              >
                <Copy className="h-3.5 w-3.5" /> {tr("Copier", "نسخ")}
              </Button>
            </div>
            <code className="mt-2 block overflow-x-auto rounded bg-background px-3 py-1.5">
              {webhookUrl}
            </code>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {(gatewaysQ.data ?? []).map((gw) => (
              <GatewayCard
                key={gw.provider_code}
                gw={gw}
                saving={saveGatewayM.isPending}
                onSave={(payload) => saveGatewayM.mutate(payload)}
              />
            ))}
          </div>
        </TabsContent>

        {/* TAB 6: LOYALTY ACCOUNTS */}
        <TabsContent value="loyalty">
          <Card>
            <CardHeader>
              <CardTitle>
                {tr("Programme de Fidélité & Parrainage", "برنامج الولاء والإحالة")}
              </CardTitle>
              <CardDescription>
                {tr(
                  "Règle active : 1 point = 1 DT livré · 50 pts bonus d'inscription · 100 pts = Bon d'achat de 10,000 DT généré en 1 clic par le client dans /my-orders.",
                  "1 نقطة لكل 1 دينار مسلّم · 100 نقطة = قسيمة شراء بقيمة 10 د.ت.",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!(loyaltyQ.data ?? []).length ? (
                <p className="text-sm text-muted-foreground">
                  {tr(
                    "Les comptes fidélité s'initialisent automatiquement dès qu'un client ouvre Mes commandes.",
                    "تُنشأ حسابات الولاء تلقائياً عند فتح الحريف لصفحة طلباته.",
                  )}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2 text-start">{tr("Code parrainage", "رمز الإحالة")}</th>
                      <th className="py-2 text-end">{tr("Points dispo", "النقاط المتاحة")}</th>
                      <th className="py-2 text-end">{tr("Cumul total", "المجموع التراكمي")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(loyaltyQ.data ?? []).map((acc) => (
                      <tr key={acc.user_id} className="border-b last:border-0">
                        <td className="py-2.5 font-mono font-semibold text-primary">
                          {acc.referral_code}
                        </td>
                        <td className="py-2.5 text-end font-bold">{acc.points_balance} pts</td>
                        <td className="py-2.5 text-end text-muted-foreground">
                          {acc.lifetime_points} pts
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="packs-gifts" className="space-y-4">
          <BundlesAndGiftsPanel />
        </TabsContent>
      </Tabs>

      {/* Promo Dialog */}
      <Dialog open={promoOpen} onOpenChange={setPromoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {promoForm.id
                ? tr("Modifier code promo", "تعديل الرمز")
                : tr("Nouveau code promo", "رمز جديد")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Code *</Label>
              <Input
                value={promoForm.code}
                onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                placeholder="RAMADAN15"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Type", "النوع")}</Label>
              <Select
                value={promoForm.type}
                onValueChange={(v) =>
                  setPromoForm({ ...promoForm, type: v as "percent" | "fixed" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">{tr("Pourcentage (%)", "نسبة (%)")}</SelectItem>
                  <SelectItem value="fixed">
                    {tr("Montant fixe (DT)", "مبلغ ثابت (د.ت)")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Valeur", "القيمة")}</Label>
              <Input
                type="number"
                step="0.001"
                value={promoForm.value}
                onChange={(e) => setPromoForm({ ...promoForm, value: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Panier minimum (DT)", "الحد الأدنى (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                value={promoForm.min_order_amount}
                onChange={(e) => setPromoForm({ ...promoForm, min_order_amount: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Quota max (optionnel)", "الحد الأقصى")}</Label>
              <Input
                type="number"
                value={promoForm.max_uses}
                onChange={(e) => setPromoForm({ ...promoForm, max_uses: e.target.value })}
              />
            </div>
            <PromoScopeFields
              value={promoForm.scope}
              onChange={(scope) => setPromoForm({ ...promoForm, scope })}
            />
            <div className="space-y-1">
              <Label>{tr("Date expiration", "تاريخ الانتهاء")}</Label>
              <Input
                type="date"
                value={promoForm.ends_at}
                onChange={(e) => setPromoForm({ ...promoForm, ends_at: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Description</Label>
              <Input
                value={promoForm.description}
                onChange={(e) => setPromoForm({ ...promoForm, description: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPromoOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={savePromoM.isPending || !promoForm.code.trim()}
              onClick={() => savePromoM.mutate()}
            >
              {savePromoM.isPending && <Loader2 className="animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Flash Sale Dialog */}
      <Dialog open={flashOpen} onOpenChange={setFlashOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Vente Flash (compte à rebours)", "عرض سريع")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Titre FR *", "العنوان *")}</Label>
              <Input
                value={flashForm.title_fr}
                onChange={(e) => setFlashForm({ ...flashForm, title_fr: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Titre AR", "العنوان بالعربية")}</Label>
              <Input
                dir="rtl"
                value={flashForm.title_ar}
                onChange={(e) => setFlashForm({ ...flashForm, title_ar: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Remise (%)", "التخفيض %")}</Label>
              <Input
                type="number"
                value={flashForm.discount_pct}
                onChange={(e) => setFlashForm({ ...flashForm, discount_pct: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Code promo associé", "رمز التخفيض")}</Label>
              <Input
                value={flashForm.promo_code}
                onChange={(e) => setFlashForm({ ...flashForm, promo_code: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Date et heure de fin", "تاريخ الانتهاء")}</Label>
              <Input
                type="datetime-local"
                value={flashForm.ends_at}
                onChange={(e) => setFlashForm({ ...flashForm, ends_at: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFlashOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={saveFlashM.isPending || !flashForm.title_fr.trim()}
              onClick={() => saveFlashM.mutate()}
            >
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bundle Dialog */}
      <Dialog open={bundleOpen} onOpenChange={setBundleOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tr("Pack / Bundle produits", "باقة منتجات")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Nom du pack *", "اسم الباقة *")}</Label>
              <Input
                value={bundleForm.name_fr}
                onChange={(e) => setBundleForm({ ...bundleForm, name_fr: e.target.value })}
                placeholder="Ex: Pack Duo Cuisine — AirPure + Bouilloire"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Prix Pack (DT) *", "سعر الباقة (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                value={bundleForm.bundle_price_tnd}
                onChange={(e) => setBundleForm({ ...bundleForm, bundle_price_tnd: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Prix normal barré (DT)", "السعر الأصلي (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                value={bundleForm.compare_price_tnd}
                onChange={(e) =>
                  setBundleForm({ ...bundleForm, compare_price_tnd: e.target.value })
                }
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Produits inclus", "المنتجات المضمنة")}</Label>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2 text-xs">
                {(catalogQ.data ?? []).map((p) => {
                  const checked = bundleForm.product_ids.includes(p.id);
                  return (
                    <label key={p.id} className="flex items-center justify-between gap-2 py-1">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...bundleForm.product_ids, p.id]
                              : bundleForm.product_ids.filter((id) => id !== p.id);
                            setBundleForm({ ...bundleForm, product_ids: next });
                          }}
                        />
                        {p.name_fr}
                      </span>
                      <span className="text-muted-foreground">{formatTND(p.price, locale)}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBundleOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={
                saveBundleM.isPending || !bundleForm.name_fr.trim() || !bundleForm.bundle_price_tnd
              }
              onClick={() => saveBundleM.mutate()}
            >
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Gift Card Dialog */}
      <Dialog open={gcOpen} onOpenChange={setGcOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Carte Cadeau (TND)", "بطاقة هدية (د.ت)")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>{tr("Code (auto si vide)", "الرمز")}</Label>
              <Input
                value={gcForm.code}
                disabled={Boolean(gcForm.id)}
                onChange={(e) => setGcForm({ ...gcForm, code: e.target.value.toUpperCase() })}
                placeholder="GC-2026-..."
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Montant (DT) *", "المبلغ (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                value={gcForm.id ? gcForm.remaining_balance_tnd : gcForm.initial_balance_tnd}
                onChange={(e) =>
                  setGcForm(
                    gcForm.id
                      ? { ...gcForm, remaining_balance_tnd: e.target.value }
                      : {
                          ...gcForm,
                          initial_balance_tnd: e.target.value,
                          remaining_balance_tnd: e.target.value,
                        },
                  )
                }
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Nom bénéficiaire", "اسم المستفيد")}</Label>
              <Input
                value={gcForm.recipient_name}
                onChange={(e) => setGcForm({ ...gcForm, recipient_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                type="email"
                value={gcForm.recipient_email}
                onChange={(e) => setGcForm({ ...gcForm, recipient_email: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGcOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button disabled={saveGcM.isPending} onClick={() => saveGcM.mutate()}>
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function GatewayCard({
  gw,
  saving,
  onSave,
}: {
  gw: PaymentGatewayStatusRow;
  saving: boolean;
  onSave: (input: Parameters<typeof savePaymentGatewayAdmin>[0]) => void;
}) {
  const { tr } = useI18n();
  const [enabled, setEnabled] = useState(gw.is_enabled);
  const [mode, setMode] = useState<"sandbox" | "live">(gw.mode);
  const [merchantId, setMerchantId] = useState(gw.merchant_or_wallet_id);
  const [apiKey, setApiKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{gw.display_name}</CardTitle>
            <CardDescription className="font-mono text-xs">{gw.provider_code}</CardDescription>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Mode</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as "sandbox" | "live")}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sandbox">Sandbox (Test)</SelectItem>
                <SelectItem value="live">Production (Live)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Wallet / Merchant ID</Label>
            <Input
              dir="ltr"
              className="h-8 text-xs"
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">API Key (server-only)</Label>
          <Input
            dir="ltr"
            type="password"
            className="h-8 text-xs"
            placeholder={gw.has_api_key ? `${gw.api_key_hint} (enregistrée)` : "Clé API"}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Webhook Secret</Label>
          <Input
            dir="ltr"
            type="password"
            className="h-8 text-xs"
            placeholder={gw.has_webhook_secret ? "Configuré" : "Secret x-webhook-secret"}
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
          />
        </div>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => {
              onSave({
                provider_code: gw.provider_code,
                is_enabled: enabled,
                mode,
                merchant_or_wallet_id: merchantId,
                ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
                ...(webhookSecret.trim() ? { webhook_secret: webhookSecret.trim() } : {}),
              });
              setApiKey("");
              setWebhookSecret("");
            }}
          >
            {tr("Enregistrer", "حفظ")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
