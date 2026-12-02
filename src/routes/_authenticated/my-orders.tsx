import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  CheckCircle2,
  ChevronRight,
  Copy,
  Gift,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { fetchMyLoyaltySummary, redeemMyLoyaltyPoints } from "@/lib/commerce/conversion-api";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { getExchangeVariantOptions } from "@/lib/ai/support-deflection.functions";
import { useCart } from "@/lib/cart";
import { getCartLines } from "@/lib/shop.functions";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AccountShell } from "@/components/store/AccountShell";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import {
  RETURN_STATUS_LABELS,
  TIMELINE_STEPS,
  type OrderStatus,
  type PaymentStatus,
  type ReturnStatus,
} from "@/lib/orders";

export const Route = createFileRoute("/_authenticated/my-orders")({
  head: () => ({
    meta: [
      { title: "Mes commandes — Maison Noura" },
      {
        name: "description",
        content: "Historique et suivi de vos commandes Maison Noura.",
      },
      { property: "og:title", content: "Mes commandes — Maison Noura" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyOrdersPage,
});

type OrderItemRow = {
  id: string;
  variant_id: string | null;
  product_id: string | null;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  image_url: string | null;
};

type OrderReturnLite = {
  id: string;
  reference: string;
  status: ReturnStatus;
  return_items: { order_item_id: string; quantity: number }[];
};

type OrderRow = {
  id: string;
  reference: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  total: number;
  created_at: string;
  delivered_at: string | null;
  city: string;
  phone: string;
  address: string;
  order_items: OrderItemRow[];
  returns: OrderReturnLite[];
};

const CLIENT_RETURN_REASONS: [string, string][] = [
  ["Taille / modèle ne convient pas", "المقاس أو الموديل غير مناسب"],
  ["Article endommagé", "منتج تالف"],
  ["Produit non conforme", "منتج غير مطابق"],
  ["Changement d'avis", "تغيير الرأي"],
];

function MyOrdersPage() {
  const { t, tr, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const cart = useCart();
  const fetchCartLines = useServerFn(getCartLines);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "delivered" | "closed">(
    "all",
  );
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [lastVoucher, setLastVoucher] = useState<{ code: string; value_tnd: number } | null>(null);

  // Return / Exchange request dialog state
  const [returnOrder, setReturnOrder] = useState<OrderRow | null>(null);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState("");
  const [returnDescription, setReturnDescription] = useState("");
  const [returnResolutionType, setReturnResolutionType] = useState<"refund" | "exchange">("refund");
  const [returnExchangeNote, setReturnExchangeNote] = useState("");

  const settingsQ = useQuery(storeSettingsQuery());
  const returnWindowDays = Number(settingsQ.data?.return_window_days ?? 14);

  const orders = useQuery({
    queryKey: ["my-orders", user?.id],
    enabled: !!user,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("orders")
        .select(
          "id, reference, status, payment_status, total, created_at, delivered_at, city, phone, address, order_items(id, variant_id, product_id, product_name, variant_label, quantity, unit_price, line_total, image_url), returns!returns_order_id_fkey(id, reference, status, return_items(order_item_id, quantity))",
        )
        .eq("user_id", user!.id)
        .is("archived_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as OrderRow[];
    },
  });

  const loyalty = useQuery({
    queryKey: ["my-loyalty", user?.id],
    enabled: !!user,
    queryFn: fetchMyLoyaltySummary,
  });

  const redeemMut = useMutation({
    mutationFn: () => redeemMyLoyaltyPoints(100),
    onSuccess: (res) => {
      setLastVoucher({ code: res.code, value_tnd: res.value_tnd });
      toast.success(
        tr(
          `Bon fidélité créé : ${res.code} (-${formatTND(res.value_tnd, locale)} à utiliser au panier)`,
          `تم إنشاء قسيمة ولاء: ${res.code}`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["my-loyalty"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const cancel = useMutation({
    mutationFn: async () => {
      if (!cancelId) return;
      const trimmed = reason.trim();
      const { error } = await supabase.rpc("cancel_my_order", {
        _order_id: cancelId,
        ...(trimmed ? { _reason: trimmed } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Commande annulée", "تم إلغاء الطلب"));
      setCancelId(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["my-orders"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const returnableForOrder = useMemo(() => {
    if (!returnOrder) return [];
    const returnedByItem = new Map<string, number>();
    for (const ret of returnOrder.returns ?? []) {
      if (ret.status === "rejected") continue;
      for (const ri of ret.return_items ?? []) {
        returnedByItem.set(
          ri.order_item_id,
          (returnedByItem.get(ri.order_item_id) ?? 0) + Number(ri.quantity || 0),
        );
      }
    }
    return (returnOrder.order_items ?? [])
      .map((it) => ({
        ...it,
        remainingQty: Math.max(0, it.quantity - (returnedByItem.get(it.id) ?? 0)),
      }))
      .filter((it) => it.remainingQty > 0);
  }, [returnOrder]);

  const selectedReturnProductIds = useMemo(
    () =>
      Array.from(
        new Set(
          returnableForOrder
            .filter((it) => (returnQuantities[it.id] ?? 0) > 0 && it.product_id)
            .map((it) => it.product_id!),
        ),
      ),
    [returnableForOrder, returnQuantities],
  );
  const selectedReturnVariantIds = useMemo(
    () =>
      Array.from(
        new Set(
          returnableForOrder
            .filter((it) => (returnQuantities[it.id] ?? 0) > 0 && it.variant_id)
            .map((it) => it.variant_id!),
        ),
      ),
    [returnableForOrder, returnQuantities],
  );
  const isSizeOrStyleReason =
    /(taille|mod[eè]le|couleur|petit|grand|pointure|coupe|مقاس|موديل|لون|كبير|صغير)/i.test(
      `${returnReason} ${returnDescription}`,
    );

  const exchangeOptionsQ = useQuery({
    queryKey: [
      "public",
      "return-exchange-options",
      selectedReturnProductIds.join(","),
      selectedReturnVariantIds.join(","),
    ],
    queryFn: () =>
      getExchangeVariantOptions({
        data: {
          productIds: selectedReturnProductIds,
          excludeVariantIds: selectedReturnVariantIds,
        },
      }),
    enabled: Boolean(returnOrder) && selectedReturnProductIds.length > 0,
    staleTime: 120_000,
  });

  const requestReturnMut = useMutation({
    mutationFn: async () => {
      if (!returnOrder) return;
      const items = returnableForOrder
        .map((it) => ({
          order_item_id: it.id,
          quantity: Math.min(it.remainingQty, Math.max(0, returnQuantities[it.id] ?? 0)),
        }))
        .filter((x) => x.quantity > 0);
      if (items.length === 0) {
        throw new Error(
          tr("Sélectionnez au moins un article à retourner.", "اختر منتجاً واحداً على الأقل."),
        );
      }
      if (returnReason.trim().length < 2) {
        throw new Error(tr("Veuillez indiquer le motif du retour.", "يرجى إدخال سبب الإرجاع."));
      }
      const trimmedDesc = returnDescription.trim();
      const trimmedExchange = returnExchangeNote.trim();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("request_return_with_resolution", {
        _order_id: returnOrder.id,
        _items: items,
        _reason: returnReason.trim(),
        _description: trimmedDesc || null,
        _resolution_type: returnResolutionType,
        _exchange_note: returnResolutionType === "exchange" ? trimmedExchange || null : null,
      });
      if (error) throw error;
      return data as { return_id: string; reference: string; resolution_type?: string };
    },
    onSuccess: (res) => {
      toast.success(
        res?.resolution_type === "exchange"
          ? tr(
              `Demande d'échange ${res?.reference ?? ""} enregistrée !`,
              `تم تسجيل طلب الاستبدال ${res?.reference ?? ""}`,
            )
          : tr(
              `Demande de retour ${res?.reference ?? ""} enregistrée !`,
              `تم تسجيل طلب الإرجاع ${res?.reference ?? ""}`,
            ),
      );
      setReturnOrder(null);
      setReturnQuantities({});
      setReturnReason("");
      setReturnDescription("");
      setReturnResolutionType("refund");
      setReturnExchangeNote("");
      qc.invalidateQueries({ queryKey: ["my-orders"] });
      qc.invalidateQueries({ queryKey: ["my-returns"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  async function handleReorder(o: OrderRow) {
    const variantIds = (o.order_items ?? [])
      .map((i) => i.variant_id)
      .filter((v): v is string => Boolean(v));
    if (variantIds.length === 0) {
      toast.error(tr("Articles indisponibles à la recommande.", "تعذّر إعادة طلب هذه المنتجات."));
      return;
    }
    setReorderingId(o.id);
    try {
      const liveLines = await fetchCartLines({ data: { variantIds } });
      const liveMap = new Map(liveLines.map((l) => [l.variant_id, l]));
      let added = 0;
      for (const item of o.order_items ?? []) {
        if (!item.variant_id) continue;
        const live = liveMap.get(item.variant_id);
        if (!live || live.available <= 0) continue;
        cart.add(
          {
            variantId: live.variant_id,
            productId: live.product_id,
            slug: live.slug,
            name_fr: live.name_fr,
            name_ar: live.name_ar,
            label_fr: live.label_fr,
            label_ar: live.label_ar,
            image: live.image,
            unitPrice: live.promo_price ?? live.price,
          },
          Math.min(item.quantity, live.available),
        );
        added++;
      }
      if (added > 0) {
        toast.success(
          tr(`${added} article(s) ajouté(s) au panier !`, `تمت إضافة ${added} منتج إلى السلة!`),
        );
        cart.openDrawer();
      } else {
        toast.info(
          tr(
            "Les articles de cette commande sont actuellement épuisés.",
            "منتجات هذا الطلب غير متوفرة حالياً.",
          ),
        );
      }
    } catch {
      toast.error(tr("Impossible de recommander pour le moment.", "تعذّرت إعادة الطلب حالياً."));
    } finally {
      setReorderingId(null);
    }
  }

  const allOrders = orders.data ?? [];
  const filteredOrders = useMemo(() => {
    return allOrders.filter((o) => {
      if (statusFilter === "active") {
        return !["delivered", "cancelled", "returned"].includes(o.status);
      }
      if (statusFilter === "delivered") return o.status === "delivered";
      if (statusFilter === "closed") {
        return o.status === "cancelled" || o.status === "returned";
      }
      return true;
    });
  }, [allOrders, statusFilter]);

  const filterTabs = [
    { key: "all" as const, label: tr("Toutes", "الكل"), count: allOrders.length },
    {
      key: "active" as const,
      label: tr("En cours", "قيد التنفيذ"),
      count: allOrders.filter((o) => !["delivered", "cancelled", "returned"].includes(o.status))
        .length,
    },
    {
      key: "delivered" as const,
      label: tr("Livrées", "تم التسليم"),
      count: allOrders.filter((o) => o.status === "delivered").length,
    },
    {
      key: "closed" as const,
      label: tr("Annulées / Retours", "ملغاة / مرتجعة"),
      count: allOrders.filter((o) => o.status === "cancelled" || o.status === "returned").length,
    },
  ];

  function openReturnDialog(o: OrderRow) {
    const returnedByItem = new Map<string, number>();
    for (const ret of o.returns ?? []) {
      if (ret.status === "rejected") continue;
      for (const ri of ret.return_items ?? []) {
        returnedByItem.set(
          ri.order_item_id,
          (returnedByItem.get(ri.order_item_id) ?? 0) + Number(ri.quantity || 0),
        );
      }
    }
    const defaults = Object.fromEntries(
      (o.order_items ?? []).map((it) => [
        it.id,
        Math.max(0, it.quantity - (returnedByItem.get(it.id) ?? 0)),
      ]),
    );
    setReturnQuantities(defaults);
    setReturnReason("");
    setReturnDescription("");
    setReturnResolutionType("refund");
    setReturnExchangeNote("");
    setReturnOrder(o);
  }

  return (
    <AccountShell active="orders">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">{t("account.orders")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr(
                "Suivez vos commandes passées avec votre compte.",
                "تابعوا الطلبات المرتبطة بحسابكم.",
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/my-returns">
                <RotateCcw className="h-3.5 w-3.5" />
                {tr("Mes retours", "مرتجعاتي")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/track-order">{t("nav.track")}</Link>
            </Button>
          </div>
        </div>

        {/* Programme Fidélité & Parrainage */}
        {loyalty.isLoading ? (
          <Skeleton className="h-28 rounded-2xl" />
        ) : loyalty.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {tr(
                  "Programme fidélité temporairement indisponible.",
                  "برنامج الولاء غير متاح مؤقتاً.",
                )}
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={() => void loyalty.refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        ) : loyalty.data ? (
          <div className="space-y-4 rounded-2xl border border-primary/25 bg-primary-soft/30 p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-primary">
                  <Award className="h-4 w-4" />
                  {tr("Programme Fidélité & Parrainage", "برنامج الولاء والإحالة")}
                </p>
                <p className="text-2xl font-bold tabular-nums">
                  {loyalty.data.points_balance} {tr("points", "نقطة")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "100 points = 10,000 DT en bon d'achat · 1 DT livré = 1 point",
                    "100 نقطة = قسيمة 10 د.ت · كل 1 د.ت مسلّم = نقطة واحدة",
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(loyalty.data.referral_code);
                    toast.success(
                      tr(
                        `Code parrainage ${loyalty.data.referral_code} copié !`,
                        `تم نسخ رمز الإحالة ${loyalty.data.referral_code}`,
                      ),
                    );
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {tr("Parrainage :", "إحالة:")} {loyalty.data.referral_code}
                </Button>
                <Button
                  size="sm"
                  disabled={redeemMut.isPending || loyalty.data.points_balance < 100}
                  onClick={() => redeemMut.mutate()}
                >
                  {redeemMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Gift className="h-3.5 w-3.5" />
                  )}
                  {tr("Convertir 100 pts → 10 DT", "تحويل 100 نقطة ← 10 د.ت")}
                </Button>
              </div>
            </div>

            {lastVoucher && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      {tr("Bon fidélité prêt :", "قسيمة الولاء جاهزة:")}{" "}
                      <span className="font-mono font-bold">{lastVoucher.code}</span> (-
                      {formatTND(lastVoucher.value_tnd, locale)})
                    </p>
                    <p className="text-xs opacity-85">
                      {tr(
                        "Appliquez ce code au panier lors de votre prochaine commande.",
                        "استخدم هذا الرمز في السلة عند طلبك القادم.",
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(lastVoucher.code);
                      toast.success(
                        tr(`Code ${lastVoucher.code} copié !`, `تم نسخ الرمز ${lastVoucher.code}`),
                      );
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {tr("Copier", "نسخ")}
                  </Button>
                  <Button asChild size="sm">
                    <Link to="/cart">{tr("Utiliser au panier", "استخدام في السلة")}</Link>
                  </Button>
                </div>
              </div>
            )}

            {loyalty.data.transactions?.length > 0 && (
              <div className="border-t border-primary/15 pt-3">
                <p className="mb-2 text-xs font-semibold text-muted-foreground">
                  {tr("Derniers mouvements de points", "آخر حركات النقاط")}
                </p>
                <ul className="space-y-1.5 text-xs">
                  {loyalty.data.transactions.slice(0, 5).map((tx) => (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-background/70 px-3 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="truncate font-medium">{tx.reason}</span>
                        <span className="ms-2 text-muted-foreground">
                          {formatDate(tx.created_at, locale)}
                        </span>
                      </div>
                      <Badge
                        variant={tx.points_delta >= 0 ? "secondary" : "outline"}
                        className={
                          tx.points_delta >= 0
                            ? "shrink-0 bg-emerald-100 text-emerald-900"
                            : "shrink-0 text-amber-800"
                        }
                      >
                        {tx.points_delta >= 0 ? `+${tx.points_delta}` : tx.points_delta} pts
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : null}

        {orders.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ) : orders.isError ? (
          <p className="text-sm text-destructive">{dbErrorMessage(orders.error)}</p>
        ) : !allOrders.length ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
            <Package className="h-8 w-8 text-muted-foreground" />
            <p className="mt-3 font-medium">{t("account.orders.empty")}</p>
            <Button asChild className="mt-4">
              <Link to="/shop">{tr("Voir la boutique", "عرض المتجر")}</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Status Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {filterTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
                    statusFilter === tab.key
                      ? "border-[#154734] bg-[#154734] text-white"
                      : "border-border bg-white text-muted-foreground hover:border-black hover:text-black",
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                      statusFilter === tab.key
                        ? "bg-white/20 text-white"
                        : "bg-muted text-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {!filteredOrders.length ? (
              <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                {tr("Aucune commande dans cette catégorie.", "لا توجد طلبات في هذا القسم.")}
              </div>
            ) : (
              <ul className="space-y-3">
                {filteredOrders.map((o) => {
                  const returnedByItem = new Map<string, number>();
                  for (const ret of o.returns ?? []) {
                    if (ret.status === "rejected") continue;
                    for (const ri of ret.return_items ?? []) {
                      returnedByItem.set(
                        ri.order_item_id,
                        (returnedByItem.get(ri.order_item_id) ?? 0) + Number(ri.quantity || 0),
                      );
                    }
                  }
                  const hasRemainingItems = (o.order_items ?? []).some(
                    (it) => it.quantity - (returnedByItem.get(it.id) ?? 0) > 0,
                  );
                  const withinWindow =
                    !o.delivered_at ||
                    Date.now() - +new Date(o.delivered_at) <= returnWindowDays * 86400_000;
                  const canRequestReturn =
                    o.status === "delivered" && withinWindow && hasRemainingItems;
                  const stepIdx = TIMELINE_STEPS.indexOf(o.status);
                  const showProgress = stepIdx >= 0 && o.status !== "delivered";
                  const progressPct = showProgress
                    ? Math.round(((stepIdx + 1) / TIMELINE_STEPS.length) * 100)
                    : 0;

                  return (
                    <li
                      key={o.id}
                      className="rounded-xl border bg-white p-4 shadow-xs transition-colors hover:border-[#154734]/40"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-sm font-bold text-[#154734]">
                            {o.reference}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatDate(o.created_at, locale, true)} · {o.city}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <OrderStatusBadge status={o.status} />
                            <PaymentStatusBadge status={o.payment_status} />
                            {(o.returns ?? []).map((ret) => (
                              <Link key={ret.id} to="/my-returns">
                                <Badge
                                  variant="outline"
                                  className="gap-1 text-xs hover:border-primary"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  {ret.reference} ·{" "}
                                  {tr(
                                    RETURN_STATUS_LABELS[ret.status][0],
                                    RETURN_STATUS_LABELS[ret.status][1],
                                  )}
                                </Badge>
                              </Link>
                            ))}
                          </div>
                        </div>
                        <div className="text-end">
                          <p className="font-bold tabular-nums">{formatTND(o.total, locale)}</p>
                          <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                            {(o.status === "pending" || (o.status as string) === "unreachable") && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs text-destructive"
                                onClick={() => setCancelId(o.id)}
                              >
                                {t("account.orders.cancel")}
                              </Button>
                            )}
                            {canRequestReturn && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs"
                                onClick={() => openReturnDialog(o)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {tr("Retour / Échange", "إرجاع / استبدال")}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              disabled={reorderingId === o.id}
                              onClick={() => void handleReorder(o)}
                            >
                              {reorderingId === o.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )}
                              {tr("Recommander", "إعادة الطلب")}
                            </Button>
                            <Button asChild size="sm" variant="ghost" className="h-8 text-xs">
                              <Link to="/track-order" search={{ ref: o.reference, phone: o.phone }}>
                                {tr("Suivre", "تتبع")}{" "}
                                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                              </Link>
                            </Button>
                          </div>
                        </div>
                      </div>

                      {/* Mini Visual Progress Bar for Active Orders */}
                      {showProgress && (
                        <div className="mt-3 rounded-lg bg-[#f6f9f7] px-3 py-2">
                          <div className="flex items-center justify-between text-[11px] font-medium text-[#154734]">
                            <span>{tr("Avancement de livraison", "تقدم التوصيل")}</span>
                            <span className="tabular-nums">
                              {stepIdx + 1} / {TIMELINE_STEPS.length}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#dce7e1]">
                            <div
                              className="h-full rounded-full bg-[#154734] transition-all"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {o.order_items?.length > 0 && (
                        <ul className="mt-3 divide-y rounded-xl border bg-muted/20">
                          {o.order_items.map((item) => (
                            <li key={item.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt=""
                                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                                />
                              ) : (
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                                  —
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{item.product_name}</p>
                                <p className="text-muted-foreground">
                                  {item.variant_label ? `${item.variant_label} · ` : ""}×
                                  {item.quantity}
                                </p>
                              </div>
                              <span className="shrink-0 font-semibold tabular-nums">
                                {formatTND(item.line_total, locale)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Cancel Order Dialog */}
      <Dialog
        open={!!cancelId}
        onOpenChange={(open) => {
          if (!open) {
            setCancelId(null);
            setReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("account.orders.cancel")}</DialogTitle>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder={tr("Motif (facultatif)", "السبب (اختياري)")}
            className="min-h-24"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelId(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              {cancel.isPending ? <Loader2 className="animate-spin" /> : null}
              {tr("Confirmer l'annulation", "تأكيد الإلغاء")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Request Return Dialog */}
      <Dialog
        open={!!returnOrder}
        onOpenChange={(open) => {
          if (!open) {
            setReturnOrder(null);
            setReturnQuantities({});
            setReturnReason("");
            setReturnDescription("");
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-primary" />
              {tr(
                `Demander un retour (${returnOrder?.reference ?? ""})`,
                `طلب إرجاع (${returnOrder?.reference ?? ""})`,
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{tr("Articles à retourner", "المنتجات المراد إرجاعها")}</Label>
              <ul className="space-y-2 rounded-xl border bg-muted/20 p-2.5">
                {returnableForOrder.map((it) => {
                  const qty = returnQuantities[it.id] ?? 0;
                  return (
                    <li
                      key={it.id}
                      className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{it.product_name}</p>
                        <p className="text-muted-foreground">
                          {it.variant_label ? `${it.variant_label} · ` : ""}
                          {formatTND(it.unit_price, locale)} · {tr("Max", "الحد")}:{" "}
                          {it.remainingQty}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="h-7 w-7"
                          disabled={qty <= 0}
                          onClick={() =>
                            setReturnQuantities((q) => ({
                              ...q,
                              [it.id]: Math.max(0, (q[it.id] ?? 0) - 1),
                            }))
                          }
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-7 text-center font-mono font-semibold">{qty}</span>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="h-7 w-7"
                          disabled={qty >= it.remainingQty}
                          onClick={() =>
                            setReturnQuantities((q) => ({
                              ...q,
                              [it.id]: Math.min(it.remainingQty, (q[it.id] ?? 0) + 1),
                            }))
                          }
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="space-y-1.5">
              <Label>{tr("Type de demande", "نوع الطلب")}</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReturnResolutionType("refund")}
                  className={`rounded-xl border px-3 py-2 text-start text-xs font-medium transition ${
                    returnResolutionType === "refund"
                      ? "border-primary bg-primary/10 text-primary"
                      : "bg-background hover:border-primary/40"
                  }`}
                >
                  <p className="font-semibold">{tr("Remboursement", "استرجاع المبلغ")}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {tr("Retour et crédit / remboursement", "إرجاع واسترجاع المبلغ")}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setReturnResolutionType("exchange")}
                  className={`rounded-xl border px-3 py-2 text-start text-xs font-medium transition ${
                    returnResolutionType === "exchange"
                      ? "border-primary bg-primary/10 text-primary"
                      : "bg-background hover:border-primary/40"
                  }`}
                >
                  <p className="font-semibold">{tr("Échange", "استبدال")}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {tr("Changer taille, couleur ou modèle", "تغيير المقاس أو اللون أو الموديل")}
                  </p>
                </button>
              </div>
            </div>

            {returnResolutionType === "refund" &&
              isSizeOrStyleReason &&
              (exchangeOptionsQ.data?.length ?? 0) > 0 && (
                <div className="space-y-2 rounded-xl border border-violet-300/70 bg-violet-50/70 p-3 text-xs">
                  <div className="flex items-start gap-2 text-violet-950">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-700" />
                    <div>
                      <p className="font-semibold">
                        {tr(
                          "Bonne nouvelle : d'autres tailles / couleurs sont en stock !",
                          "خبر سار: تتوفر مقاسات وألوان أخرى في المخزون!",
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-violet-900/80">
                        {tr(
                          "Choisissez directement la variante souhaitée pour passer en échange prioritaire (plus rapide qu'un remboursement) :",
                          "اختر المقاس أو اللون المناسب للاستبدال السريع:",
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {exchangeOptionsQ.data!.slice(0, 6).map((opt) => {
                      const optLabel = locale === "ar" ? opt.labelAr : opt.labelFr;
                      return (
                        <button
                          key={opt.variantId}
                          type="button"
                          onClick={() => {
                            setReturnResolutionType("exchange");
                            setReturnExchangeNote(
                              `${opt.productNameFr} — ${optLabel} (${opt.sku})`,
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-violet-300 bg-white px-2.5 py-1 text-[11px] font-medium text-violet-950 transition hover:border-violet-600 hover:bg-violet-100"
                        >
                          <ArrowLeftRight className="h-3 w-3 text-violet-600" />
                          <span>{optLabel}</span>
                          <span className="text-[10px] text-emerald-700">({opt.available})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {returnResolutionType === "exchange" && (
              <div className="space-y-1.5">
                <Label>
                  {tr(
                    "Variante / article souhaité en échange",
                    "المقاس أو اللون أو المنتج المطلوب للاستبدال",
                  )}
                </Label>
                {(exchangeOptionsQ.data?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {exchangeOptionsQ.data!.slice(0, 8).map((opt) => {
                      const optLabel = locale === "ar" ? opt.labelAr : opt.labelFr;
                      const noteValue = `${opt.productNameFr} — ${optLabel} (${opt.sku})`;
                      const selected = returnExchangeNote === noteValue;
                      return (
                        <button
                          key={opt.variantId}
                          type="button"
                          onClick={() => setReturnExchangeNote(noteValue)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition",
                            selected
                              ? "border-violet-600 bg-violet-100 font-semibold text-violet-950"
                              : "bg-muted/40 hover:border-violet-400 hover:text-violet-900",
                          )}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span>{optLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <Input
                  value={returnExchangeNote}
                  onChange={(e) => setReturnExchangeNote(e.target.value)}
                  maxLength={500}
                  placeholder={tr(
                    "Ex. Taille L au lieu de M, ou couleur Noir…",
                    "مثال: مقاس L بدلاً من M، أو اللون الأسود…",
                  )}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{tr("Motif du retour *", "سبب الإرجاع *")}</Label>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {CLIENT_RETURN_REASONS.map(([frLabel, arLabel]) => {
                  const label = tr(frLabel, arLabel);
                  return (
                    <button
                      key={frLabel}
                      type="button"
                      onClick={() => setReturnReason(label)}
                      className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-[11px] hover:border-primary hover:text-primary"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <Input
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                maxLength={200}
                placeholder={tr(
                  "Ex. Taille trop petite, article endommagé…",
                  "مثال: المقاس غير مناسب…",
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{tr("Précisions (facultatif)", "تفاصيل إضافية (اختياري)")}</Label>
              <Textarea
                value={returnDescription}
                onChange={(e) => setReturnDescription(e.target.value)}
                maxLength={2000}
                rows={2}
                placeholder={tr("Décrivez le problème ou votre demande…", "اشرح الطلب أو المشكلة…")}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnOrder(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                requestReturnMut.isPending ||
                returnReason.trim().length < 2 ||
                !returnableForOrder.some((it) => (returnQuantities[it.id] ?? 0) > 0)
              }
              onClick={() => requestReturnMut.mutate()}
            >
              {requestReturnMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {tr("Envoyer la demande", "إرسال الطلب")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AccountShell>
  );
}
