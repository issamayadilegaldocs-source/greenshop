import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import {
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Package,
  PackageSearch,
  Search,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StoreLayout } from "@/components/store/StoreLayout";
import {
  OrderStatusBadge,
  OrderTrackingStepper,
  PaymentStatusBadge,
} from "@/components/store/OrderStatus";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatTND, dbErrorMessage } from "@/lib/format";
import { retryOnlinePayment, trackStoreOrder, type TrackedOrder } from "@/lib/shop.functions";
import type { OrderStatus, PaymentStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

const TRACK_HISTORY_KEY = "maison-noura.tracked-orders.v1";

type SavedTrackedEntry = { reference: string; phone: string; savedAt: string };

const trackSearchSchema = z.object({
  ref: z.string().max(40).optional().catch(undefined),
  phone: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/^"|"$/g, "").slice(0, 40))
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/track-order")({
  validateSearch: (s) => trackSearchSchema.parse(s),
  head: () => ({
    meta: [
      { title: "Suivre ma commande — Maison Noura" },
      {
        name: "description",
        content:
          "Suivez l'état de votre commande Maison Noura avec la référence et votre téléphone.",
      },
      { property: "og:title", content: "Suivre ma commande — Maison Noura" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TrackOrderPage,
});

const STATUS_CLIENT_MESSAGE: Record<OrderStatus, { fr: string; ar: string; tone: string }> = {
  pending: {
    fr: "Commande bien reçue ! Un conseiller va vous appeler très prochainement pour confirmer l'adresse.",
    ar: "تم استلام طلبك بنجاح! سيتصل بك فريقنا قريباً لتأكيد العنوان.",
    tone: "border-amber-200 bg-amber-50/70 text-amber-950",
  },
  unreachable: {
    fr: "Nous n'avons pas réussi à vous joindre pour confirmer votre commande. Gardez votre téléphone à portée de main ou contactez-nous.",
    ar: "لم نتمكن من الاتصال بك لتأكيد طلبك. يرجى إبقاء هاتفك متاحاً أو التواصل معنا.",
    tone: "border-red-200 bg-red-50/70 text-red-950",
  },
  ready_to_ship: {
    fr: "Votre colis est prêt et sera remis au transporteur très prochainement.",
    ar: "طردك جاهز وسيُسلَّم لشركة التوصيل قريباً.",
    tone: "border-purple-200 bg-purple-50/70 text-purple-950",
  },
  refused: {
    fr: "La livraison n'a pas pu aboutir. Contactez-nous si vous souhaitez recevoir votre commande.",
    ar: "لم يتم التسليم. تواصل معنا إذا أردت استلام طلبك.",
    tone: "border-red-200 bg-red-50/70 text-red-950",
  },
  return_in_progress: {
    fr: "Le colis est en cours de retour vers notre entrepôt.",
    ar: "الطرد في طريق العودة إلى مستودعنا.",
    tone: "border-orange-200 bg-orange-50/70 text-orange-950",
  },
  confirmed: {
    fr: "Votre commande est confirmée et transmise à notre équipe de préparation.",
    ar: "تم تأكيد طلبك وإرساله لفريق التحضير.",
    tone: "border-sky-200 bg-sky-50/70 text-sky-950",
  },
  preparing: {
    fr: "Vos articles sont soigneusement emballés et prêts pour la remise au transporteur.",
    ar: "يتم حالياً تغليف منتجاتك بعناية وتجهيزها لشركة التوصيل.",
    tone: "border-indigo-200 bg-indigo-50/70 text-indigo-950",
  },
  shipped: {
    fr: "Votre colis a quitté notre entrepôt et est en route vers votre gouvernorat.",
    ar: "غادر طردك مستودعنا وهو في الطريق إلى ولايتك.",
    tone: "border-violet-200 bg-violet-50/70 text-violet-950",
  },
  out_for_delivery: {
    fr: "Bonne nouvelle ! Le livreur est en tournée aujourd'hui — gardez votre téléphone à portée de main.",
    ar: "خبر سار! الموصل في طريقه إليك اليوم — يرجى إبقاء هاتفك متاحاً.",
    tone: "border-cyan-200 bg-cyan-50/70 text-cyan-950",
  },
  delivered: {
    fr: "Votre commande a été livrée avec succès. Merci pour votre confiance !",
    ar: "تم تسليم طلبك بنجاح. شكراً لثقتك بنا!",
    tone: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
  },
  cancelled: {
    fr: "Cette commande a été annulée. Contactez-nous si vous souhaitez repasser commande.",
    ar: "تم إلغاء هذا الطلب. تواصل معنا إذا أردت إعادة الطلب.",
    tone: "border-rose-200 bg-rose-50/70 text-rose-950",
  },
  returned: {
    fr: "Cette commande a fait l'objet d'un retour. Notre service client reste à votre disposition.",
    ar: "تم إرجاع هذا الطلب. خدمة الحرفاء في خدمتك لأي استفسار.",
    tone: "border-orange-200 bg-orange-50/70 text-orange-950",
  },
};

function TrackOrderPage() {
  const { t, tr, locale } = useI18n();
  const search = Route.useSearch();
  const { data: settings } = useQuery(storeSettingsQuery());
  const [reference, setReference] = useState(search.ref?.toUpperCase() ?? "");
  const [phone, setPhone] = useState(search.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [recentTracked, setRecentTracked] = useState<SavedTrackedEntry[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TRACK_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedTrackedEntry[];
        if (Array.isArray(parsed)) {
          setRecentTracked(parsed.slice(0, 4));
          // Back from a payment page: only the reference is in the URL, the phone stays on this device.
          const saved = search.phone ? null : parsed.find((x) => x.reference === search.ref);
          if (saved) {
            setPhone(saved.phone);
            void lookupOrder(saved.reference, saved.phone);
          }
        }
      }
    } catch {
      /* ignore */
    }
    // Mount only: reads this device's history once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function saveRecent(refVal: string, phoneVal: string) {
    try {
      const next: SavedTrackedEntry[] = [
        { reference: refVal.toUpperCase(), phone: phoneVal, savedAt: new Date().toISOString() },
        ...recentTracked.filter((x) => x.reference !== refVal.toUpperCase()),
      ].slice(0, 4);
      setRecentTracked(next);
      window.localStorage.setItem(TRACK_HISTORY_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  async function lookupOrder(refVal: string, phoneVal: string) {
    setBusy(true);
    setError(null);
    setOrder(null);
    try {
      const result = await trackStoreOrder({
        data: { reference: refVal.trim(), phone: phoneVal.trim() },
      });
      if (!result) {
        setError(t("track.notFound"));
        return;
      }
      setOrder(result);
      saveRecent(result.reference, phoneVal.trim());
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (search.ref && search.phone) {
      setReference(search.ref.toUpperCase());
      setPhone(search.phone);
      void lookupOrder(search.ref, search.phone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.ref, search.phone]);

  async function pay() {
    if (!order) return;
    setBusy(true);
    setError(null);
    try {
      const { paymentUrl } = await retryOnlinePayment({
        data: { reference: order.reference, phone: phone.trim() },
      });
      if (paymentUrl) {
        window.location.assign(paymentUrl);
        return;
      }
      setError(
        tr(
          "Le paiement en ligne est indisponible pour le moment. Réessayez plus tard.",
          "الدفع الإلكتروني غير متاح حالياً. أعيدوا المحاولة لاحقاً.",
        ),
      );
    } catch (err) {
      setError(dbErrorMessage(err));
    }
    setBusy(false);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await lookupOrder(reference, phone);
  }

  const helpWhatsapp =
    order && settings?.support_phone
      ? `https://wa.me/216${settings.support_phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent(
          `Bonjour, j'ai une question concernant ma commande ${order.reference}.`,
        )}`
      : null;

  return (
    <StoreLayout>
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-[#e8f3ee] text-[#154734]">
            <PackageSearch className="h-6 w-6" />
          </span>
          <h1 className="text-3xl font-bold text-black">{t("track.title")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t("track.subtitle")}</p>
        </div>

        {/* Lookup Form */}
        <form onSubmit={onSubmit} className="rounded-xl border bg-white p-5 shadow-card sm:p-6">
          {error && (
            <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="ref">{t("track.reference")}</Label>
              <Input
                id="ref"
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                placeholder="WS2611-000123"
                maxLength={40}
                required
                autoComplete="off"
                dir="ltr"
                className="h-10 rounded-lg font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">{t("track.phone")}</Label>
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="22 123 456"
                maxLength={20}
                required
                dir="ltr"
                className="h-10 rounded-lg"
              />
            </div>
            <Button
              type="submit"
              className="h-10 rounded-lg bg-[#154734] px-6 text-white hover:bg-[#103829]"
              disabled={busy}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {t("track.submit")}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t("track.hint")}</p>

          {/* 1-Click Recent Tracked Orders */}
          {recentTracked.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
                {tr("Commandes récentes :", "الطلبات الأخيرة:")}
              </span>
              {recentTracked.map((entry) => (
                <button
                  key={entry.reference}
                  type="button"
                  onClick={() => {
                    setReference(entry.reference);
                    setPhone(entry.phone);
                    void lookupOrder(entry.reference, entry.phone);
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 font-mono text-xs font-semibold transition",
                    order?.reference === entry.reference
                      ? "border-[#154734] bg-[#e8f3ee] text-[#154734]"
                      : "bg-muted/40 text-foreground hover:border-black",
                  )}
                >
                  {entry.reference}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Order Tracking Result */}
        {order && (
          <div className="mt-6 space-y-5">
            {/* Header Summary + Status Reassurance */}
            <div className="rounded-xl border bg-white p-5 shadow-card sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xl font-bold text-black">
                      {order.reference}
                    </span>
                    <OrderStatusBadge status={order.status as OrderStatus} />
                    <PaymentStatusBadge status={order.payment_status as PaymentStatus} />
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {formatDate(order.created_at, locale, true)} · {order.customer_name} ·{" "}
                    {order.city}
                  </p>
                </div>
                {helpWhatsapp && (
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="rounded-lg border-emerald-600/30 text-emerald-700 hover:bg-emerald-50"
                  >
                    <a href={helpWhatsapp} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-4 w-4" />
                      {tr("Besoin d'aide ?", "مساعدة عبر واتساب")}
                    </a>
                  </Button>
                )}
              </div>

              {order.pay_online && (
                <Button
                  className="mt-4 w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => void pay()}
                >
                  {tr("Payer en ligne maintenant", "ادفع الآن إلكترونياً")}
                </Button>
              )}

              {STATUS_CLIENT_MESSAGE[order.status as OrderStatus] && (
                <div
                  className={cn(
                    "mt-4 rounded-xl border px-4 py-3 text-sm font-medium",
                    STATUS_CLIENT_MESSAGE[order.status as OrderStatus].tone,
                  )}
                >
                  {tr(
                    STATUS_CLIENT_MESSAGE[order.status as OrderStatus].fr,
                    STATUS_CLIENT_MESSAGE[order.status as OrderStatus].ar,
                  )}
                </div>
              )}
            </div>

            {/* Horizontal Visual Tracking Stepper */}
            <OrderTrackingStepper
              status={order.status as OrderStatus}
              history={order.history.map((h) => ({
                to_status: h.to_status,
                created_at: h.created_at,
              }))}
            />

            {/* Carrier Shipment Details */}
            {order.shipment && (
              <div className="space-y-3 rounded-xl border border-[#154734]/25 bg-[#f4f9f6] p-5 text-sm shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-black">
                    <Truck className="h-4 w-4 text-[#154734]" />
                    {order.shipment.carrier_name}
                  </span>
                  <Badge className="border-0 bg-[#154734] text-white">
                    {carrierStatusLabel(order.shipment.status, locale)}
                  </Badge>
                </div>
                {order.shipment.tracking_number && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {tr("Numéro de suivi colis", "رقم تتبع الطرد")}
                      </p>
                      <p className="font-mono text-sm font-bold text-[#154734]" dir="ltr">
                        {order.shipment.tracking_number}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(order.shipment!.tracking_number!);
                          toast.success(tr("Numéro de suivi copié", "تم نسخ رقم التتبع"));
                        }}
                        className="inline-flex items-center gap-1 font-medium text-[#154734] hover:underline"
                      >
                        <Copy className="h-3.5 w-3.5" /> {tr("Copier", "نسخ")}
                      </button>
                      {order.shipment.tracking_url && (
                        <a
                          href={order.shipment.tracking_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-[#154734] px-2.5 py-1 font-semibold text-white hover:bg-[#103829]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {tr("Suivi transporteur", "تتبع مباشر")}
                        </a>
                      )}
                    </div>
                  </div>
                )}
                {order.shipment.notes && (
                  <p className="text-xs text-muted-foreground">{order.shipment.notes}</p>
                )}
              </div>
            )}

            {/* Items & Totals */}
            <div className="rounded-xl border bg-white p-5 shadow-card sm:p-6">
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-black">
                <Package className="h-4 w-4 text-[#154734]" />
                {tr("Articles de la commande", "منتجات الطلب")} ({order.items.length})
              </p>
              <ul className="divide-y rounded-xl border">
                {order.items.map((item, i) => (
                  <li key={i} className="flex items-center gap-3.5 p-3.5 text-sm">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-muted text-xs text-muted-foreground">
                        —
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-black">{item.product_name}</p>
                      {item.variant_label && (
                        <p className="text-xs text-muted-foreground">{item.variant_label}</p>
                      )}
                      <p className="text-xs text-muted-foreground tabular-nums">
                        ×{item.quantity} · {formatTND(item.unit_price, locale)}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold tabular-nums">
                      {formatTND(item.line_total, locale)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 ms-auto max-w-xs space-y-1.5 text-sm">
                <Row k={tr("Sous-total", "المجموع الفرعي")} v={formatTND(order.subtotal, locale)} />
                {order.discount_total > 0 && (
                  <Row
                    k={tr("Remise", "الخصم")}
                    v={`−${formatTND(order.discount_total, locale)}`}
                  />
                )}
                <Row k={tr("Livraison", "التوصيل")} v={formatTND(order.delivery_fee, locale)} />
                <Row k={tr("Total TTC", "المجموع")} v={formatTND(order.total, locale)} bold />
              </div>

              <div className="mt-5 flex flex-wrap justify-between gap-2 border-t pt-4 text-xs">
                <Link
                  to="/livraison-retours"
                  className="text-muted-foreground underline hover:text-black"
                >
                  {tr("Politique de livraison & retours", "سياسة التوصيل والإرجاع")}
                </Link>
                <Link to="/shop" className="font-semibold text-[#154734] hover:underline">
                  {tr("Continuer mes achats →", "متابعة التسوق ←")}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </StoreLayout>
  );
}

function carrierStatusLabel(status: string, locale: "fr" | "ar"): string {
  const map: Record<string, [string, string]> = {
    created: ["Colis créé", "تم إنشاء الطرد"],
    picked_up: ["Ramassé", "تم الاستلام"],
    in_transit: ["En transit", "في الطريق"],
    out_for_delivery: ["En cours de livraison", "قيد التوصيل"],
    delivered: ["Livré", "تم التوصيل"],
    failed_delivery: ["Échec de livraison", "فشل التوصيل"],
    returned_to_origin: ["Retourné à l'expéditeur", "مُرجع للمرسل"],
    lost: ["Incident transporteur", "حادث لدى شركة النقل"],
    damaged: ["Incident transporteur", "حادث لدى شركة النقل"],
  };
  const pair = map[status];
  return pair ? (locale === "ar" ? pair[1] : pair[0]) : status;
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", bold && "border-t pt-2 text-base font-bold")}>
      <span className={bold ? "text-black" : "text-muted-foreground"}>{k}</span>
      <span className={cn("tabular-nums", bold && "text-[#154734]")}>{v}</span>
    </div>
  );
}
