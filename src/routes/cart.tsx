import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StoreLayout } from "@/components/store/StoreLayout";
import { CategoryRow } from "@/components/store/HomeSections";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  checkPromoCode,
  createStoreOrder,
  getCartLines,
  type CartLineInfo,
} from "@/lib/shop.functions";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { MAX_LINE_QTY, useCart } from "@/lib/cart";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";
import { fetchMyLoyaltySummary, fetchPublicPaymentMethods } from "@/lib/commerce/conversion-api";
import { fetchPublicPickupWarehouses } from "@/lib/ops/warehouse-pos-api";
import {
  getDeliveryQuote,
  homeProductsQuery,
  requestPhoneOtp,
  verifyPhoneOtp,
} from "@/lib/shop.functions";
import { computeCartTotals } from "@/lib/cart-totals";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Mon panier — Maison Noura" },
      {
        name: "description",
        content:
          "Vérifiez votre sélection Maison Noura avant de commander. Paiement à la livraison partout en Tunisie.",
      },
      { property: "og:title", content: "Mon panier — Maison Noura" },
      {
        property: "og:description",
        content: "Votre sélection Maison Noura, paiement à la livraison.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const cart = useCart();
  const fetchLines = useServerFn(getCartLines);
  const ids = cart.items.map((i) => i.variantId);
  const lines = useQuery({
    queryKey: ["public", "cart-lines", ids.slice().sort().join(",")],
    queryFn: () => fetchLines({ data: { variantIds: ids } }),
    enabled: cart.ready && ids.length > 0,
    staleTime: 15_000,
  });
  const settings = useQuery(storeSettingsQuery());
  const checkPromo = useServerFn(checkPromoCode);
  const submitOrder = useServerFn(createStoreOrder);
  const info = new Map<string, CartLineInfo>((lines.data ?? []).map((l) => [l.variant_id, l]));

  // Checkout modal state
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [orderRef, setOrderRef] = useState<string | null>(null);
  const [orderTotal, setOrderTotal] = useState<number | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({
    name: "",
    phone: "",
    city: "Tunis",
    address: "",
    notes: "",
  });
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discount: number;
    subtotal: number;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingPromo, setIsCheckingPromo] = useState(false);
  const [paymentChoice, setPaymentChoice] = useState("cod");
  const [pickupWarehouseId, setPickupWarehouseId] = useState("__delivery__");
  const [giftCode, setGiftCode] = useState("");
  const [loyaltyInput, setLoyaltyInput] = useState("");
  // One key per checkout attempt: a retry after a network error returns the same order instead of a duplicate.
  const idempotencyKey = useRef<string>(crypto.randomUUID());
  const submitLock = useRef(false);
  const [otp, setOtp] = useState<{
    phone: string;
    sent: boolean;
    code: string;
    token: string | null;
    busy: boolean;
  }>({ phone: "", sent: false, code: "", token: null, busy: false });

  const onlineGatewaysQ = useQuery({
    queryKey: ["public", "payment-methods"],
    queryFn: fetchPublicPaymentMethods,
    staleTime: 60_000,
  });
  const pickupQ = useQuery({
    queryKey: ["public", "pickup-warehouses"],
    queryFn: fetchPublicPickupWarehouses,
    staleTime: 60_000,
  });
  const upsellQ = useQuery({ ...homeProductsQuery(), enabled: !!orderRef });

  // Pre-fill checkout fields from the signed-in client's profile & default address
  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle(),
      supabase
        .from("addresses")
        .select("full_name, phone, city, address_line, instructions")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]).then(([profRes, addrRes]) => {
      if (!active) return;
      const prof = profRes.data;
      const addr = addrRes.data;
      setCheckoutForm((prev) => ({
        name: prev.name || addr?.full_name || prof?.full_name || "",
        phone: prev.phone || addr?.phone || prof?.phone || "",
        city: addr?.city || prev.city,
        address: prev.address || addr?.address_line || "",
        notes: prev.notes || addr?.instructions || "",
      }));
    });
    return () => {
      active = false;
    };
  }, [user]);

  // keep each line's quantity within what's in stock
  useEffect(() => {
    if (!lines.data) return;
    for (const item of cart.items) {
      const l = info.get(item.variantId);
      if (l && l.available > 0 && item.qty > l.available) cart.setQty(item.variantId, l.available);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.data]);

  const priced = cart.items.map((item) => {
    const l = info.get(item.variantId);
    const unit = l ? (l.promo_price ?? l.price) : item.unitPrice;
    return {
      item,
      line: l,
      unit,
      missing: lines.isSuccess && !l,
      soldOut: !!l && l.available <= 0,
    };
  });
  const sellable = priced.filter((p) => !p.missing && !p.soldOut);
  const totals = computeCartTotals(
    sellable.map((p) => ({ unitPrice: p.unit, qty: p.item.qty })),
    settings.data
      ? {
          deliveryFee: Number(settings.data.delivery_fee),
          freeThreshold:
            settings.data.free_delivery_threshold == null
              ? null
              : Number(settings.data.free_delivery_threshold),
        }
      : null,
  );

  const isPickup = pickupWarehouseId !== "__delivery__";
  const discountValue = appliedPromo?.discount ?? 0;
  const afterDiscount = Math.max(0, Math.round((totals.subtotal - discountValue) * 1000) / 1000);

  // Loyalty points (100 pts = 10 DT), capped to the goods still to pay. The server re-checks everything.
  const loyaltyQ = useQuery({
    queryKey: ["my-loyalty-balance", user?.id],
    queryFn: fetchMyLoyaltySummary,
    enabled: !!user,
    staleTime: 60_000,
  });
  const loyaltyBalance = Number(loyaltyQ.data?.points_balance ?? 0);
  const loyaltyPoints = Math.max(
    0,
    Math.min(
      Math.floor((Number(loyaltyInput) || 0) / 100) * 100,
      Math.floor(loyaltyBalance / 100) * 100,
      Math.floor(afterDiscount / 10) * 100,
    ),
  );
  const loyaltyDiscount = loyaltyPoints / 10;
  const goodsToPay = Math.max(0, Math.round((afterDiscount - loyaltyDiscount) * 1000) / 1000);

  // Delivery comes from the server (zone fee, ETA, free threshold); the flat setting is only a fallback while loading.
  const city = checkoutForm.city;
  const quoteQ = useQuery({
    queryKey: ["delivery-quote", city, goodsToPay],
    queryFn: () => getDeliveryQuote({ data: { city, subtotal: goodsToPay } }),
    enabled: !isPickup && totals.subtotal > 0,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const quote = quoteQ.data;
  const freeThreshold = quote
    ? quote.free_threshold
    : settings.data?.free_delivery_threshold == null
      ? null
      : Number(settings.data.free_delivery_threshold);
  const effectiveDelivery =
    isPickup || totals.subtotal === 0
      ? 0
      : quote
        ? quote.fee
        : freeThreshold != null && goodsToPay >= freeThreshold
          ? 0
          : Number(settings.data?.delivery_fee ?? 0);
  const effectiveRemainingForFree =
    !isPickup && freeThreshold != null && goodsToPay < freeThreshold
      ? Math.max(0, Math.round((freeThreshold - goodsToPay) * 1000) / 1000)
      : null;
  const finalTotal = Math.max(0, Math.round((goodsToPay + effectiveDelivery) * 1000) / 1000);
  const isCod = paymentChoice === "cod";
  const requireOtp =
    (settings.data as { require_phone_otp?: boolean } | undefined)?.require_phone_otp === true;
  const otpVerified = !requireOtp || (otp.token !== null && otp.phone === checkoutForm.phone);

  async function sendOtp() {
    setOtp((o) => ({ ...o, busy: true }));
    try {
      await requestPhoneOtp({ data: { phone: checkoutForm.phone } });
      setOtp({ phone: checkoutForm.phone, sent: true, code: "", token: null, busy: false });
      toast.success(tr("Code envoyé par SMS.", "تم إرسال الرمز عبر رسالة قصيرة."));
    } catch {
      setOtp((o) => ({ ...o, busy: false }));
      toast.error(
        tr(
          "Impossible d'envoyer le code. Vérifiez le numéro et réessayez plus tard.",
          "تعذّر إرسال الرمز. تحقق من الرقم وحاول لاحقاً.",
        ),
      );
    }
  }

  async function checkOtp() {
    setOtp((o) => ({ ...o, busy: true }));
    try {
      const res = await verifyPhoneOtp({ data: { phone: checkoutForm.phone, code: otp.code } });
      if (res.ok && res.token) {
        setOtp((o) => ({ ...o, token: res.token ?? null, busy: false }));
        toast.success(tr("Numéro vérifié.", "تم التحقق من الرقم."));
      } else {
        setOtp((o) => ({ ...o, busy: false }));
        toast.error(
          res.error === "too_many_attempts" || res.error === "expired_or_missing"
            ? tr(
                "Code expiré ou trop d'essais. Demandez un nouveau code.",
                "انتهى الرمز أو كثرت المحاولات. اطلب رمزاً جديداً.",
              )
            : tr("Code incorrect.", "الرمز غير صحيح."),
        );
      }
    } catch {
      setOtp((o) => ({ ...o, busy: false }));
      toast.error(tr("Vérification impossible. Réessayez.", "تعذّر التحقق. حاول مجدداً."));
    }
  }

  useEffect(() => {
    if (!appliedPromo) return;
    if (totals.subtotal <= 0) {
      setAppliedPromo(null);
      return;
    }
    if (appliedPromo.subtotal === totals.subtotal) return;

    let cancelled = false;
    void checkPromo({ data: { code: appliedPromo.code, subtotal: totals.subtotal } })
      .then((result) => {
        if (cancelled) return;
        if (result.valid) {
          setAppliedPromo({
            code: result.code,
            discount: result.discount,
            subtotal: totals.subtotal,
          });
        } else {
          setAppliedPromo(null);
          toast.info(
            result.error === "promo_min_not_met"
              ? tr(
                  `Le code ${appliedPromo.code} a été retiré car le minimum requis n'est plus atteint.`,
                  `تمت إزالة الرمز ${appliedPromo.code} لعدم بلوغ الحد الأدنى.`,
                )
              : tr(
                  `Le code ${appliedPromo.code} n'est plus valide.`,
                  `لم يعد الرمز ${appliedPromo.code} صالحاً.`,
                ),
          );
        }
      })
      .catch(() => {
        // Keep current state on transient network error
      });
    return () => {
      cancelled = true;
    };
  }, [appliedPromo, totals.subtotal, checkPromo, tr]);

  async function applyPromo() {
    const code = promoCode.trim().toUpperCase();
    if (!code) return;
    setIsCheckingPromo(true);
    try {
      const result = await checkPromo({ data: { code, subtotal: totals.subtotal } });
      if (!result.valid) {
        setAppliedPromo(null);
        toast.error(
          result.error === "promo_min_not_met"
            ? tr(
                "Le montant minimum de ce code n'est pas atteint.",
                "لم يتم بلوغ الحد الأدنى لهذا الرمز.",
              )
            : tr("Code promo invalide ou expiré.", "رمز الخصم غير صالح أو منتهي الصلاحية."),
        );
        return;
      }
      setAppliedPromo({ code: result.code, discount: result.discount, subtotal: totals.subtotal });
      toast.success(
        tr(
          `Code promo appliqué : -${formatTND(result.discount, "fr")}`,
          `تم تطبيق رمز الخصم: -${formatTND(result.discount, "ar")}`,
        ),
      );
    } catch {
      toast.error(tr("Impossible de vérifier ce code promo.", "تعذّر التحقق من رمز الخصم."));
    } finally {
      setIsCheckingPromo(false);
    }
  }

  async function handleOrderSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitLock.current) return;
    if (!checkoutForm.name.trim() || !checkoutForm.phone.trim() || !checkoutForm.address.trim()) {
      toast.error(
        tr("Veuillez remplir tous les champs obligatoires", "يرجى ملء جميع الحقول المطلوبة"),
      );
      return;
    }
    if (!otpVerified) {
      toast.error(
        tr(
          "Vérifiez votre numéro par SMS avant de commander.",
          "تحقق من رقمك عبر الرسالة القصيرة قبل الطلب.",
        ),
      );
      return;
    }
    if (!lines.isSuccess || priced.some((p) => p.missing || p.soldOut)) {
      toast.error(
        tr(
          "Vérifiez la disponibilité de tous les articles avant de commander.",
          "تحقق من توفر جميع المنتجات قبل إتمام الطلب.",
        ),
      );
      return;
    }
    submitLock.current = true;
    setIsSubmitting(true);
    try {
      const order = await submitOrder({
        data: {
          customerName: checkoutForm.name,
          phone: checkoutForm.phone,
          city: checkoutForm.city,
          address: checkoutForm.address,
          instructions: checkoutForm.notes,
          email: user?.email ?? "",
          items: cart.items.map((item) => ({
            variantId: item.variantId,
            quantity: item.qty,
          })),
          promoCode: appliedPromo?.code ?? null,
          pickupWarehouseId: isPickup ? pickupWarehouseId : null,
          paymentMethod: paymentChoice as "cod" | "konnect" | "flouci" | "paymee" | "clictopay",
          idempotencyKey: idempotencyKey.current,
          loyaltyPoints,
          giftCardCode: giftCode.trim() || null,
          otpToken: requireOtp ? otp.token : null,
        },
      });
      idempotencyKey.current = crypto.randomUUID();
      setOtp({ phone: "", sent: false, code: "", token: null, busy: false });
      setOrderRef(order.reference);
      setOrderTotal(order.total);
      setIsCheckoutOpen(false);
      cart.clear();
      void qc.invalidateQueries({ queryKey: ["my-orders"] });
      toast.success(
        tr(
          `Commande ${order.reference} enregistrée avec succès !`,
          `تم تسجيل طلبكم ${order.reference} بنجاح !`,
        ),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("insufficient_stock")) void lines.refetch();
      toast.error(
        message.includes("insufficient_stock")
          ? tr(
              "Le stock vient de changer. Vérifiez les quantités de votre panier.",
              "تغير المخزون. تحقق من كميات سلتك.",
            )
          : message.includes("variant_unavailable")
            ? tr("Un article n'est plus disponible.", "أحد المنتجات لم يعد متوفراً.")
            : message.includes("invalid_promo")
              ? tr("Ce code promo n'est plus valide.", "لم يعد رمز الخصم صالحاً.")
              : message.includes("duplicate_order")
                ? tr(
                    "Une commande identique vient d'être enregistrée avec ce numéro. Vérifiez votre suivi avant de recommander.",
                    "تم تسجيل طلب مطابق للتو بهذا الرقم. تحقق من التتبع قبل إعادة الطلب.",
                  )
                : message.includes("phone_not_verified")
                  ? tr(
                      "Vérification du numéro expirée. Demandez un nouveau code.",
                      "انتهت صلاحية التحقق من الرقم. اطلب رمزاً جديداً.",
                    )
                  : message.includes("invalid_gift_card")
                    ? tr(
                        "Cette carte cadeau est invalide, expirée ou épuisée.",
                        "بطاقة الهدية غير صالحة أو منتهية أو مستهلكة.",
                      )
                    : message.includes("loyalty_")
                      ? tr(
                          "Vos points de fidélité ne peuvent pas être utilisés.",
                          "تعذّر استخدام نقاط الولاء.",
                        )
                      : message.includes("Trop de requêtes")
                        ? tr(
                            "Trop de tentatives. Réessayez dans quelques minutes.",
                            "محاولات كثيرة. حاول بعد بضع دقائق.",
                          )
                        : tr(
                            "La commande n'a pas pu être enregistrée. Réessayez.",
                            "تعذّر تسجيل الطلب. حاول مرة أخرى.",
                          ),
      );
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  if (!cart.ready) {
    return (
      <StoreLayout>
        <div className="mx-auto max-w-5xl px-4 py-10">
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </StoreLayout>
    );
  }

  if (orderRef) {
    return (
      <StoreLayout>
        <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h1 className="text-2xl font-bold">
            {tr("Commande confirmée !", "تم تأكيد طلبك بنجاح !")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {tr(
              "Merci pour votre confiance. Conservez votre référence pour suivre la livraison.",
              "شكراً لثقتكم. احتفظوا بالمرجع لمتابعة التوصيل.",
            )}
          </p>
          <div className="w-full space-y-2 rounded-2xl border bg-card p-5 text-start text-sm shadow-card">
            <div className="flex justify-between border-b pb-2 font-mono">
              <span className="text-muted-foreground">{tr("Référence", "المرجع")}</span>
              <span className="font-bold text-primary">{orderRef}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{tr("Destinataire", "المستلم")}</span>
              <span className="font-medium">{checkoutForm.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{tr("Téléphone", "الهاتف")}</span>
              <span className="font-medium">{checkoutForm.phone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{tr("Ville", "المدينة")}</span>
              <span className="font-medium">{checkoutForm.city}</span>
            </div>
            <div className="flex justify-between border-t pt-2 font-semibold">
              <span>{tr("Montant à payer au livreur", "المبلغ المستحق للدفع")}</span>
              <span className="font-bold text-primary">
                {formatTND(orderTotal ?? finalTotal, locale)}
              </span>
            </div>
          </div>
          {(upsellQ.data?.best.items ?? []).length > 0 && (
            <div className="w-full rounded-2xl border border-primary/25 bg-primary-soft/30 p-4 text-start space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-primary">
                🎁 {tr("Offre spéciale post-commande", "عرض خاص بعد الطلب")}
              </p>
              <div className="space-y-2">
                {(upsellQ.data?.best.items ?? []).slice(0, 2).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border bg-background p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{p.name_fr}</p>
                      <p className="font-bold text-primary">
                        {formatTND(p.promo_price ?? p.price, locale)}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/product/$slug" params={{ slug: p.slug }}>
                        {tr("Voir", "عرض")}
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex w-full flex-col gap-2 pt-2">
            {user && (
              <Button asChild size="lg" className="w-full">
                <Link to="/my-orders">{tr("Voir mes commandes", "عرض طلباتي")}</Link>
              </Button>
            )}
            <Button asChild size="lg" variant={user ? "outline" : "default"} className="w-full">
              <Link to="/track-order" search={{ ref: orderRef, phone: checkoutForm.phone }}>
                {tr("Suivre cette commande", "تتبع هذا الطلب")}
              </Link>
            </Button>
            <Button
              size="lg"
              variant="ghost"
              className="w-full"
              asChild
              onClick={() => {
                setOrderRef(null);
                setOrderTotal(null);
              }}
            >
              <Link to="/shop">{tr("Continuer mes achats", "مواصلة التسوق")}</Link>
            </Button>
          </div>
        </div>
      </StoreLayout>
    );
  }

  if (cart.items.length === 0) {
    return (
      <StoreLayout>
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-24 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <h1 className="text-2xl font-semibold">{tr("Votre panier est vide", "سلتك فارغة")}</h1>
          <p className="text-muted-foreground">
            {tr(
              "Parcourez la boutique et ajoutez vos coups de cœur.",
              "تصفح المتجر وأضف ما يعجبك.",
            )}
          </p>
          <Button asChild>
            <Link to="/shop">{tr("Découvrir la boutique", "اكتشف المتجر")}</Link>
          </Button>
        </div>
      </StoreLayout>
    );
  }

  return (
    <StoreLayout>
      <div className="mx-auto w-full px-4 py-10 lg:w-5/6">
        <h1 className="text-4xl font-light">{tr("Mon panier", "سلتي")}</h1>
        {(() => {
          const threshold = settings.data?.free_delivery_threshold ?? 0;
          if (!threshold) return null;
          const left = Math.max(0, threshold - totals.subtotal);
          const pct = Math.min(100, (totals.subtotal / threshold) * 100);
          return (
            <div className="mt-4 border bg-muted/30 p-4">
              <p className="text-sm font-medium">
                {left > 0
                  ? tr(
                      `Plus que ${formatTND(left, locale)} pour la livraison offerte !`,
                      `باقي ${formatTND(left, locale)} للحصول على توصيل مجاني!`,
                    )
                  : tr("Bravo, la livraison est offerte !", "مبروك، التوصيل مجاني!")}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden bg-border">
                <div
                  className="h-full bg-highlight transition-all duration-700"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })()}
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <ul className="divide-y rounded-none border bg-card">
            {priced.map(({ item, line, unit, missing, soldOut }) => {
              const name =
                (locale === "ar" && (line?.name_ar ?? item.name_ar)) ||
                line?.name_fr ||
                item.name_fr;
              const label =
                locale === "ar"
                  ? (line?.label_ar ?? item.label_ar)
                  : (line?.label_fr ?? item.label_fr);
              const max = Math.min(line?.available ?? MAX_LINE_QTY, MAX_LINE_QTY);
              const priceChanged = line && Math.abs(unit - item.unitPrice) > 0.0005;
              return (
                <li key={item.variantId} className="flex gap-4 p-4">
                  <Link
                    to="/product/$slug"
                    params={{ slug: line?.slug ?? item.slug }}
                    className="h-24 w-24 shrink-0 overflow-hidden rounded-none bg-primary-soft"
                  >
                    {(line?.image ?? item.image) && (
                      <img
                        src={line?.image ?? item.image ?? ""}
                        alt={name}
                        width={96}
                        height={96}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </Link>
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      to="/product/$slug"
                      params={{ slug: line?.slug ?? item.slug }}
                      className="line-clamp-2 font-medium hover:text-primary"
                    >
                      {name}
                    </Link>
                    {label && <p className="text-sm text-muted-foreground">{label}</p>}
                    {missing && (
                      <p className="flex items-center gap-1 text-sm text-destructive">
                        <AlertTriangle className="h-4 w-4" />{" "}
                        {tr("Ce produit n'est plus disponible.", "هذا المنتج لم يعد متوفراً.")}
                      </p>
                    )}
                    {soldOut && (
                      <p className="flex items-center gap-1 text-sm text-destructive">
                        <AlertTriangle className="h-4 w-4" />{" "}
                        {tr("Épuisé pour le moment.", "نفد المخزون حالياً.")}
                      </p>
                    )}
                    {priceChanged && !missing && (
                      <p className="text-xs text-highlight">
                        {tr("Le prix a été mis à jour.", "تم تحديث السعر.")}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <div className="flex items-center rounded-lg border">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          disabled={item.qty <= 1 || missing || soldOut}
                          onClick={() => cart.setQty(item.variantId, item.qty - 1)}
                          aria-label={tr("Diminuer", "إنقاص")}
                        >
                          <Minus />
                        </Button>
                        <span className="w-8 text-center text-sm font-medium tabular-nums">
                          {item.qty}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          disabled={item.qty >= max || missing || soldOut}
                          onClick={() => cart.setQty(item.variantId, item.qty + 1)}
                          aria-label={tr("Augmenter", "زيادة")}
                        >
                          <Plus />
                        </Button>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground"
                        onClick={() => cart.remove(item.variantId)}
                      >
                        <Trash2 /> {tr("Retirer", "إزالة")}
                      </Button>
                    </div>
                  </div>
                  <p className="shrink-0 text-end font-display font-semibold">
                    {formatTND(unit * item.qty, locale)}
                  </p>
                </li>
              );
            })}
          </ul>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="space-y-3 rounded-none border bg-card p-5">
              <p className="font-semibold">{tr("Récapitulatif", "الملخص")}</p>
              <Row k={tr("Sous-total", "المجموع الفرعي")} v={formatTND(totals.subtotal, locale)} />
              <Row
                k={tr("Livraison", "التوصيل")}
                v={
                  isPickup
                    ? tr("Retrait gratuit", "سحب مجاني")
                    : effectiveDelivery === 0
                      ? tr("Offerte", "مجاني")
                      : formatTND(effectiveDelivery, locale)
                }
              />
              {effectiveRemainingForFree != null && effectiveRemainingForFree > 0 && (
                <p className="rounded-lg bg-primary-soft px-3 py-2 text-xs text-primary">
                  <Truck className="me-1 inline h-3.5 w-3.5" />
                  {tr(
                    `Plus que ${formatTND(effectiveRemainingForFree, "fr")} pour la livraison offerte.`,
                    `أضف ${formatTND(effectiveRemainingForFree, "ar")} للحصول على توصيل مجاني.`,
                  )}
                </p>
              )}
              {appliedPromo && discountValue > 0 && (
                <div className="flex items-center justify-between text-sm text-success">
                  <span>{tr(`Code ${appliedPromo.code}`, `الرمز ${appliedPromo.code}`)}</span>
                  <span className="font-medium">-{formatTND(discountValue, locale)}</span>
                </div>
              )}
              {loyaltyDiscount > 0 && (
                <div className="flex items-center justify-between text-sm text-success">
                  <span>{tr("Points fidélité", "نقاط الولاء")}</span>
                  <span className="font-medium">-{formatTND(loyaltyDiscount, locale)}</span>
                </div>
              )}
              {quote?.eta_min_days != null && !isPickup && (
                <p className="text-xs text-muted-foreground">
                  {tr("Délai estimé", "المدة التقديرية")} : {quote.eta_min_days}
                  {quote.eta_max_days != null && quote.eta_max_days !== quote.eta_min_days
                    ? `–${quote.eta_max_days}`
                    : ""}{" "}
                  {tr("jours", "أيام")}
                </p>
              )}
              <div className="flex items-center justify-between border-t pt-3">
                <span className="font-semibold">
                  {isCod
                    ? tr("Total à payer à la livraison", "المبلغ عند الاستلام")
                    : tr("Total à payer en ligne", "المبلغ المطلوب دفعه إلكترونياً")}
                </span>
                <span className="font-display text-xl font-bold text-primary">
                  {formatTND(finalTotal, locale)}
                </span>
              </div>

              {/* Promo code box */}
              <div className="pt-2">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="text"
                      placeholder={tr("Code promo", "رمز الخصم")}
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      className="h-9 ps-8 text-xs font-mono uppercase"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void applyPromo()}
                    disabled={isCheckingPromo || !promoCode.trim()}
                  >
                    {isCheckingPromo ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      tr("Appliquer", "تطبيق")
                    )}
                  </Button>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {tr(
                    "Les codes valides sont appliqués au récapitulatif.",
                    "تُطبّق الرموز الصالحة على ملخص الطلب.",
                  )}
                </p>
              </div>

              <Button
                size="lg"
                className="w-full rounded-none text-xs font-semibold uppercase tracking-wide"
                disabled={sellable.length === 0 || !lines.isSuccess || lines.isFetching}
                onClick={() => setIsCheckoutOpen(true)}
              >
                {lines.isFetching && <Loader2 className="animate-spin me-2" />}
                {tr("Commander maintenant", "إتمام الطلب الآن")} →
              </Button>
            </div>
            <p className="flex items-center gap-2 rounded-none border bg-muted/40 p-4 text-sm">
              <Banknote className="h-4 w-4 shrink-0 text-primary" />{" "}
              {tr(
                "Vous payez en espèces au livreur, à la réception.",
                "تدفع نقداً لعامل التوصيل عند الاستلام.",
              )}
            </p>
          </aside>
        </div>
      </div>
      <CategoryRow title={tr("Vous aimerez aussi", "قد يعجبك أيضاً")} slug="femme" sort="popular" />

      {/* Modal Commander */}
      <Dialog open={isCheckoutOpen} onOpenChange={setIsCheckoutOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isCod
                ? tr(
                    "Validation de commande (paiement à la livraison)",
                    "تأكيد الطلب (الدفع عند الاستلام)",
                  )
                : tr("Validation de commande (paiement en ligne)", "تأكيد الطلب (دفع إلكتروني)")}
            </DialogTitle>
            <DialogDescription>
              {isCod
                ? tr(
                    "Renseignez votre adresse de livraison. Le paiement se fait en espèces au livreur.",
                    "أدخل عنوان التوصيل. الدفع نقداً عند استلام الطرد.",
                  )
                : tr(
                    "Renseignez votre adresse de livraison. Vous serez redirigé vers le paiement sécurisé.",
                    "أدخل عنوان التوصيل. سيتم تحويلك إلى صفحة الدفع الآمن.",
                  )}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOrderSubmit} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="checkout-name">{tr("Nom & Prénom *", "الاسم واللقب *")}</Label>
              <Input
                id="checkout-name"
                required
                value={checkoutForm.name}
                onChange={(e) => setCheckoutForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="ex: Yassine Trabelsi"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="checkout-phone">{tr("Numéro de téléphone *", "رقم الهاتف *")}</Label>
              <Input
                id="checkout-phone"
                required
                type="tel"
                value={checkoutForm.phone}
                onChange={(e) => setCheckoutForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+216 98 123 456"
              />
              {requireOtp && (
                <div className="space-y-2 pt-1">
                  {otpVerified ? (
                    <p className="text-xs text-success">
                      ✓ {tr("Numéro vérifié", "تم التحقق من الرقم")}
                    </p>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={otp.busy || checkoutForm.phone.trim().length < 8}
                        onClick={() => void sendOtp()}
                      >
                        {otp.sent
                          ? tr("Renvoyer le code", "إعادة إرسال الرمز")
                          : tr("Recevoir un code par SMS", "استلام رمز عبر SMS")}
                      </Button>
                      {otp.sent && otp.phone === checkoutForm.phone && (
                        <div className="flex gap-2">
                          <Input
                            aria-label={tr("Code reçu par SMS", "الرمز المستلم")}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            dir="ltr"
                            value={otp.code}
                            onChange={(e) =>
                              setOtp((o) => ({ ...o, code: e.target.value.replace(/\D/g, "") }))
                            }
                            placeholder="123456"
                          />
                          <Button
                            type="button"
                            disabled={otp.busy || otp.code.length !== 6}
                            onClick={() => void checkOtp()}
                          >
                            {tr("Vérifier", "تحقق")}
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="checkout-city">
                {tr("Gouvernorat / Ville *", "الولاية / المدينة *")}
              </Label>
              <Select
                value={checkoutForm.city}
                onValueChange={(val) => setCheckoutForm((f) => ({ ...f, city: val }))}
              >
                <SelectTrigger id="checkout-city">
                  <SelectValue placeholder="Sélectionnez votre ville" />
                </SelectTrigger>
                <SelectContent>
                  {(settings.data?.delivery_cities?.length
                    ? settings.data.delivery_cities
                    : [
                        "Tunis",
                        "Ariana",
                        "Ben Arous",
                        "Manouba",
                        "Nabeul",
                        "Zaghouan",
                        "Bizerte",
                        "Béja",
                        "Jendouba",
                        "Le Kef",
                        "Siliana",
                        "Sousse",
                        "Monastir",
                        "Mahdia",
                        "Sfax",
                        "Kairouan",
                        "Kasserine",
                        "Sidi Bouzid",
                        "Gabès",
                        "Médenine",
                        "Tataouine",
                        "Gafsa",
                        "Tozeur",
                        "Kébili",
                      ]
                  ).map((city) => (
                    <SelectItem key={city} value={city}>
                      {city}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="checkout-address">
                {tr("Adresse complète *", "العنوان بالتفصيل *")}
              </Label>
              <Input
                id="checkout-address"
                required
                value={checkoutForm.address}
                onChange={(e) => setCheckoutForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="ex: 12 Rue Ibn Khaldoun, Étage 2, Apt 4"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="checkout-notes">
                {tr("Notes / Instructions (facultatif)", "ملاحظات التوصيل (اختياري)")}
              </Label>
              <Textarea
                id="checkout-notes"
                rows={2}
                maxLength={500}
                value={checkoutForm.notes}
                onChange={(e) => setCheckoutForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder={tr("Ex. Appeler avant la livraison…", "مثال: الاتصال قبل التوصيل…")}
              />
            </div>
            <div className="rounded-xl border bg-muted/40 p-3 text-xs space-y-2">
              <div className="flex justify-between text-muted-foreground">
                <span>{tr("Livraison", "التوصيل")}</span>
                <span>
                  {isPickup
                    ? `${tr("Retrait gratuit", "سحب مجاني")} (${formatTND(0, locale)})`
                    : effectiveDelivery === 0
                      ? tr("Offerte", "مجاني")
                      : formatTND(effectiveDelivery, locale)}
                </span>
              </div>
              <div className="flex justify-between font-medium">
                <span>{tr("Total de la commande", "إجمالي الطلب")}</span>
                <span className="font-bold text-primary">{formatTND(finalTotal, locale)}</span>
              </div>
              <div className="space-y-1.5 pt-1">
                <Label className="text-xs">
                  {tr("Réception / Click & Collect", "طريقة الاستلام")}
                </Label>
                <Select
                  value={pickupWarehouseId}
                  onValueChange={(val) => {
                    setPickupWarehouseId(val);
                    if (val === "__delivery__") {
                      setCheckoutForm((f) => ({
                        ...f,
                        address: f.address.startsWith("Click & Collect — ") ? "" : f.address,
                      }));
                      return;
                    }
                    const wh = (pickupQ.data ?? []).find((w) => w.id === val);
                    if (wh) {
                      setCheckoutForm((f) => ({
                        ...f,
                        city: wh.city,
                        address: `Click & Collect — ${pickLocale(wh, "name", locale)} (${wh.address})`,
                      }));
                    }
                  }}
                >
                  <SelectTrigger className="h-8 bg-background text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__delivery__">
                      🚚 {tr("Livraison à domicile (partout en Tunisie)", "توصيل للمنزل")}
                    </SelectItem>
                    {(pickupQ.data ?? []).map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        🏪 {tr("Retrait gratuit :", "سحب مجاني:")} {pickLocale(w, "name", locale)} (
                        {w.city})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 pt-1">
                <Label htmlFor="checkout-gift" className="text-xs">
                  {tr("Carte cadeau (facultatif)", "بطاقة هدية (اختياري)")}
                </Label>
                <Input
                  id="checkout-gift"
                  dir="ltr"
                  maxLength={60}
                  value={giftCode}
                  onChange={(e) => setGiftCode(e.target.value)}
                  className="h-8 bg-background text-xs"
                  placeholder="GC-XXXX"
                />
              </div>
              {user && loyaltyBalance >= 100 && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="checkout-points" className="text-xs">
                    {tr(
                      `Points fidélité (solde ${loyaltyBalance}, 100 pts = 10 DT)`,
                      `نقاط الولاء (الرصيد ${loyaltyBalance}، 100 نقطة = 10 د.ت)`,
                    )}
                  </Label>
                  <Input
                    id="checkout-points"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={100}
                    max={loyaltyBalance}
                    value={loyaltyInput}
                    onChange={(e) => setLoyaltyInput(e.target.value)}
                    className="h-8 bg-background text-xs"
                    placeholder="0"
                  />
                </div>
              )}
              <div className="space-y-1.5 pt-1">
                <Label className="text-xs">{tr("Mode de paiement (TND)", "طريقة الدفع")}</Label>
                <Select value={paymentChoice} onValueChange={setPaymentChoice}>
                  <SelectTrigger className="h-8 bg-background text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cod">
                      💵{" "}
                      {tr("Paiement à la livraison (COD — Espèces)", "الدفع عند الاستلام (نقداً)")}
                    </SelectItem>
                    {(onlineGatewaysQ.data ?? []).map((g) => (
                      <SelectItem key={g.provider_code} value={g.provider_code} disabled>
                        💳 {g.display_name} ({tr("Bientôt disponible", "قريباً")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-muted-foreground">
                {paymentChoice === "cod"
                  ? `✓ ${tr("Paiement à la réception en espèces", "الدفع عند الاستلام نقداً")}`
                  : tr(
                      "Paiement électronique en attente de validation prestataire.",
                      "الدفع الإلكتروني قيد التفعيل.",
                    )}
              </p>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setIsCheckoutOpen(false)}>
                {tr("Annuler", "إلغاء")}
              </Button>
              <Button type="submit" disabled={isSubmitting} className="font-semibold">
                {isSubmitting ? (
                  <Loader2 className="animate-spin me-2" />
                ) : (
                  <CheckCircle2 className="me-2 h-4 w-4" />
                )}
                {tr("Confirmer la commande", "تأكيد الطلب")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Succès Commande (fallback si panier non vidé) */}
    </StoreLayout>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium">{v}</span>
    </div>
  );
}
