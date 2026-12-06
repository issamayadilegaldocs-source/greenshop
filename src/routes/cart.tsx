import { recallVisitor } from "@/lib/marketing/visits";
import { recallEnrolment } from "@/lib/marketing/experiment";
import { recallCampaign } from "@/lib/marketing/attribution";
import { useB2bPricing } from "@/lib/commerce/use-b2b-pricing";
import { CartGiftBanner } from "@/components/store/CartGiftBanner";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CartReminderConsent, forgetCartSession } from "@/components/store/CartReminderConsent";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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
  getDeliveryQuote,
  homeProductsQuery,
  requestPhoneOtp,
  verifyPhoneOtp,
  type CartLineInfo,
} from "@/lib/shop.functions";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { MAX_LINE_QTY, useCart } from "@/lib/cart";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";
import { fetchMyLoyaltySummary, fetchPublicPaymentMethods } from "@/lib/commerce/conversion-api";
import { fetchPublicPickupWarehouses } from "@/lib/ops/warehouse-pos-api";
import { computeCartTotals } from "@/lib/cart-totals";
import { computeExpressDispatchPromise } from "@/lib/commerce/reference-features";
import { getAppConfig } from "@/lib/config-center";
import { isOnlineMethod, type OnlineMethod } from "@/lib/payments/methods";
import { analyzeTunisianAddress } from "@/lib/ai/checkout-coach";
import { getFreeDeliveryBridgeSuggestions } from "@/lib/ai/cart-upsell.functions";
import { cn } from "@/lib/utils";

const cartSearchSchema = z.object({
  step: z.enum(["cart", "checkout"]).optional().catch(undefined),
});

export const Route = createFileRoute("/cart")({
  validateSearch: (s) => cartSearchSchema.parse(s),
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

const DEFAULT_CITIES = [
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
];

type SavedAddress = {
  id: string;
  label: string | null;
  full_name: string;
  phone: string;
  city: string;
  address_line: string;
  instructions: string | null;
  is_default: boolean;
};

const TRACK_HISTORY_KEY = "maison-noura.tracked-orders.v1";

function rememberTrackedOrder(reference: string, phone: string) {
  try {
    const raw = window.localStorage.getItem(TRACK_HISTORY_KEY);
    const existing = raw
      ? (JSON.parse(raw) as { reference: string; phone: string; savedAt: string }[])
      : [];
    const next = [
      { reference, phone, savedAt: new Date().toISOString() },
      ...existing.filter((x) => x.reference !== reference),
    ].slice(0, 4);
    window.localStorage.setItem(TRACK_HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function CheckoutSteps({
  activeStep,
  onSelectStep,
}: {
  activeStep: 1 | 2 | 3;
  onSelectStep?: (step: 1 | 2) => void;
}) {
  const { tr } = useI18n();
  const steps = [
    { num: 1 as const, label: tr("Mon panier", "سلتي") },
    { num: 2 as const, label: tr("Livraison & Paiement", "التوصيل والدفع") },
    { num: 3 as const, label: tr("Confirmation", "التأكيد") },
  ];
  return (
    <ol className="mb-8 flex items-center justify-center gap-2 sm:gap-4">
      {steps.map((s, idx) => {
        const done = activeStep > s.num;
        const current = activeStep === s.num;
        const clickable = activeStep === 2 && s.num === 1 && !!onSelectStep;
        return (
          <li key={s.num} className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onSelectStep?.(1)}
              className={cn(
                "flex items-center gap-2 text-xs font-semibold transition sm:text-sm",
                current ? "text-black" : done ? "text-[#154734]" : "text-muted-foreground",
                clickable && "cursor-pointer hover:underline",
                !clickable && "cursor-default",
              )}
            >
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition",
                  done
                    ? "bg-[#154734] text-white"
                    : current
                      ? "bg-black text-white ring-4 ring-black/10"
                      : "border border-border bg-white text-muted-foreground",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : s.num}
              </span>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
            {idx < steps.length - 1 && (
              <span
                className={cn(
                  "h-0.5 w-8 rounded-full sm:w-14",
                  done ? "bg-[#154734]" : "bg-border",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function CartPage() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const search = Route.useSearch();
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
  const promoItems = () => cart.items.map((i) => ({ variantId: i.variantId, quantity: i.qty }));
  const info = new Map<string, CartLineInfo>((lines.data ?? []).map((l) => [l.variant_id, l]));

  const [step, setStep] = useState<"cart" | "checkout">(
    search.step === "checkout" ? "checkout" : "cart",
  );
  const [orderRef, setOrderRef] = useState<string | null>(null);
  const [orderTotal, setOrderTotal] = useState<number | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({
    name: "",
    phone: "",
    email: "",
    city: "Tunis",
    delegation: "",
    address: "",
    notes: "",
  });
  const [acceptCgv, setAcceptCgv] = useState(true);
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discount: number;
    subtotal: number;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingPromo, setIsCheckingPromo] = useState(false);
  const [paymentChoice, setPaymentChoice] = useState<"cod" | "b2b_terms" | OnlineMethod>("cod");
  const b2b = useB2bPricing();
  const [pickupWarehouseId, setPickupWarehouseId] = useState("__delivery__");
  const [giftCode, setGiftCode] = useState("");
  const [loyaltyInput, setLoyaltyInput] = useState("");
  const [upsellDismissed, setUpsellDismissed] = useState(false);
  const [addressTouched, setAddressTouched] = useState(false);
  const idempotencyKey = useRef<string>(crypto.randomUUID());
  const submitLock = useRef(false);
  const [otp, setOtp] = useState<{
    phone: string;
    sent: boolean;
    code: string;
    token: string | null;
    busy: boolean;
  }>({ phone: "", sent: false, code: "", token: null, busy: false });

  useEffect(() => {
    if (search.step === "checkout" && cart.items.length > 0) {
      setStep("checkout");
    }
  }, [search.step, cart.items.length]);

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

  // Pre-fill checkout fields & load saved addresses for signed-in users
  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle(),
      supabase
        .from("addresses")
        .select("id, label, full_name, phone, city, address_line, instructions, is_default")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })
        .limit(6),
    ]).then(([profRes, addrRes]) => {
      if (!active) return;
      const prof = profRes.data;
      const addrs = (addrRes.data ?? []) as SavedAddress[];
      setSavedAddresses(addrs);
      const primary = addrs[0];
      if (primary) setSelectedAddressId(primary.id);
      setCheckoutForm((prev) => ({
        name: prev.name || primary?.full_name || prof?.full_name || "",
        phone: prev.phone || primary?.phone || prof?.phone || "",
        email: prev.email || user.email || "",
        city: primary?.city || prev.city,
        delegation: prev.delegation,
        address: prev.address || primary?.address_line || "",
        notes: prev.notes || primary?.instructions || "",
      }));
    });
    return () => {
      active = false;
    };
  }, [user]);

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
  const bundleGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        groupId: string;
        bundleId: string;
        name_fr: string;
        name_ar: string | null;
        bundlePrice: number;
        comparePrice: number;
        packQty: number;
        maxPacks: number;
        items: typeof priced;
        missing: boolean;
        soldOut: boolean;
      }
    >();
    for (const p of priced) {
      if (!p.item.bundleGroupId || !p.item.bundleId) continue;
      const gId = p.item.bundleGroupId;
      const compQty = Math.max(1, p.item.bundleComponentQty ?? 1);
      const packQty = Math.max(1, Math.round(p.item.qty / compQty));
      const compMaxPacks = Math.floor(
        Math.min(p.line?.available ?? MAX_LINE_QTY, MAX_LINE_QTY) / compQty,
      );
      const existing = groups.get(gId);
      if (!existing) {
        groups.set(gId, {
          groupId: gId,
          bundleId: p.item.bundleId,
          name_fr: p.item.bundleName_fr || p.item.label_fr || "Pack",
          name_ar: p.item.bundleName_ar || p.item.label_ar || null,
          bundlePrice: Number(p.item.bundlePrice ?? 0),
          comparePrice: Number(p.item.bundleComparePrice ?? 0),
          packQty,
          maxPacks: Math.max(1, compMaxPacks),
          items: [p],
          missing: p.missing,
          soldOut: p.soldOut,
        });
      } else {
        existing.items.push(p);
        existing.maxPacks = Math.max(1, Math.min(existing.maxPacks, compMaxPacks));
        existing.missing = existing.missing || p.missing;
        existing.soldOut = existing.soldOut || p.soldOut;
      }
    }
    return Array.from(groups.values());
  }, [priced]);
  const standalonePriced = priced.filter((p) => !p.item.bundleGroupId);
  const pricingLinesForTotals = [
    ...standalonePriced
      .filter((p) => !p.missing && !p.soldOut)
      .map((p) => ({ unitPrice: p.unit, qty: p.item.qty })),
    ...bundleGroups
      .filter((g) => !g.missing && !g.soldOut)
      .map((g) => ({
        unitPrice:
          g.bundlePrice > 0
            ? g.bundlePrice
            : g.items.reduce(
                (acc, x) => acc + x.unit * Math.max(1, x.item.bundleComponentQty ?? 1),
                0,
              ),
        qty: g.packQty,
      })),
  ];
  const totals = computeCartTotals(
    pricingLinesForTotals,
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

  const loyaltyQ = useQuery({
    queryKey: ["my-loyalty-balance", user?.id],
    queryFn: fetchMyLoyaltySummary,
    enabled: !!user,
    staleTime: 60_000,
  });
  const loyaltyBalance = Number(loyaltyQ.data?.points_balance ?? 0);
  const maxRedeemablePoints = Math.min(
    Math.floor(loyaltyBalance / 100) * 100,
    Math.floor(afterDiscount / 10) * 100,
  );
  const loyaltyPoints = Math.max(
    0,
    Math.min(Math.floor((Number(loyaltyInput) || 0) / 100) * 100, maxRedeemablePoints),
  );
  const loyaltyDiscount = loyaltyPoints / 10;
  const goodsToPay = Math.max(0, Math.round((afterDiscount - loyaltyDiscount) * 1000) / 1000);

  const city = checkoutForm.city;
  const delegation = checkoutForm.delegation.trim() || null;
  const quoteQ = useQuery({
    queryKey: ["delivery-quote", city, delegation, goodsToPay, promoItems()],
    queryFn: () =>
      getDeliveryQuote({ data: { city, delegation, subtotal: goodsToPay, items: promoItems() } }),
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
  const clickCollectCfg = getAppConfig("features.click_collect");
  const pickupFee =
    isPickup && totals.subtotal > 0 ? Math.max(0, Number(clickCollectCfg.fee_tnd ?? 0)) : 0;
  const pickupReadyLabel = useMemo(() => {
    const hrs = Math.max(0, Number(clickCollectCfg.ready_hours ?? 2));
    const readyAt = new Date(Date.now() + hrs * 3_600_000);
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
      timeZone: "Africa/Tunis",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(readyAt);
  }, [clickCollectCfg.ready_hours, locale]);
  const effectiveDelivery =
    totals.subtotal === 0
      ? 0
      : isPickup
        ? pickupFee
        : quote
          ? quote.fee
          : freeThreshold != null && goodsToPay >= freeThreshold
            ? 0
            : Number(settings.data?.delivery_fee ?? 0);
  const effectiveRemainingForFree =
    !isPickup && freeThreshold != null && goodsToPay < freeThreshold
      ? Math.max(0, Math.round((freeThreshold - goodsToPay) * 1000) / 1000)
      : null;
  const freePct =
    freeThreshold && freeThreshold > 0 ? Math.min(100, (goodsToPay / freeThreshold) * 100) : 0;
  const [deliveryMode, setDeliveryMode] = useState<"standard" | "express">("standard");
  const expressCfg = getAppConfig("features.express_delivery");
  const quotesCfg = getAppConfig("features.quotes");
  const zoneExpressSurcharge = (quote as { express_surcharge_tnd?: number | null } | undefined)
    ?.express_surcharge_tnd;
  const effectiveExpressSurcharge =
    zoneExpressSurcharge != null ? Number(zoneExpressSurcharge) : expressCfg.surcharge_tnd;
  const totalSavings = Math.round((discountValue + loyaltyDiscount) * 1000) / 1000;
  const expressPromise =
    !isPickup && expressCfg.enabled
      ? computeExpressDispatchPromise({
          cutoffHourTunis: expressCfg.cutoff_hour_tunis,
          workingDays: expressCfg.working_days,
          mode: deliveryMode,
          baseFeeTnd: effectiveDelivery,
          expressSurchargeTnd: effectiveExpressSurcharge,
          subtotalTnd: goodsToPay,
          expressFreeThresholdTnd: expressCfg.free_threshold_tnd,
        })
      : null;
  const effectiveShippingWithMode =
    !isPickup && deliveryMode === "express" && expressPromise
      ? expressPromise.feeTnd
      : effectiveDelivery;
  const stampDuty =
    totals.subtotal > 0
      ? Math.max(
          0,
          Number((settings.data as { stamp_duty_tnd?: number } | undefined)?.stamp_duty_tnd ?? 0),
        )
      : 0;
  const finalTotal = Math.max(
    0,
    Math.round((goodsToPay + effectiveShippingWithMode + stampDuty) * 1000) / 1000,
  );
  const isCod = paymentChoice === "cod";
  const requireOtp =
    (settings.data as { require_phone_otp?: boolean } | undefined)?.require_phone_otp === true;
  const otpVerified = !requireOtp || (otp.token !== null && otp.phone === checkoutForm.phone);

  const cities = useMemo(
    () => (settings.data?.delivery_cities?.length ? settings.data.delivery_cities : DEFAULT_CITIES),
    [settings.data?.delivery_cities],
  );
  const cartProductIds = useMemo(
    () => Array.from(new Set(cart.items.map((i) => i.productId))).sort(),
    [cart.items],
  );
  const showFreeDeliveryCoach =
    step === "cart" &&
    !isPickup &&
    !upsellDismissed &&
    effectiveRemainingForFree != null &&
    effectiveRemainingForFree > 0 &&
    effectiveRemainingForFree <= Math.max(60, goodsToPay * 0.55);

  const bridgeQ = useQuery({
    queryKey: [
      "public",
      "cart-free-delivery-bridge",
      Math.round((effectiveRemainingForFree ?? 0) / 5) * 5,
      cartProductIds.join(","),
    ],
    queryFn: () =>
      getFreeDeliveryBridgeSuggestions({
        data: {
          excludeProductIds: cartProductIds,
          remainingTnd: effectiveRemainingForFree ?? 20,
          limit: 3,
        },
      }),
    enabled: showFreeDeliveryCoach,
    staleTime: 180_000,
  });

  const addressCheck = useMemo(
    () =>
      !isPickup && checkoutForm.address.trim().length >= 3
        ? analyzeTunisianAddress({
            address: checkoutForm.address,
            selectedCity: checkoutForm.city,
            allowedCities: cities,
          })
        : null,
    [isPickup, checkoutForm.address, checkoutForm.city, cities],
  );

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
    void checkPromo({
      data: { code: appliedPromo.code, subtotal: totals.subtotal, items: promoItems() },
    })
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
        /* keep current on transient network error */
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
      const result = await checkPromo({
        data: { code, subtotal: totals.subtotal, items: promoItems() },
      });
      if (!result.valid) {
        setAppliedPromo(null);
        toast.error(
          result.error === "promo_min_not_met"
            ? tr(
                "Le montant minimum de ce code n'est pas atteint.",
                "لم يتم بلوغ الحد الأدنى لهذا الرمز.",
              )
            : result.error === "promo_not_applicable"
              ? tr(
                  "Ce code ne couvre aucun article de votre panier.",
                  "هذا الرمز لا يشمل أي منتج في سلتك.",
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
    if (!acceptCgv) {
      toast.error(
        tr(
          "Veuillez accepter les Conditions Générales de Vente (CGV) pour continuer.",
          "يرجى الموافقة على شروط البيع العامة للمتابعة.",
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
          delegation: checkoutForm.delegation.trim() || null,
          address: checkoutForm.address,
          instructions: checkoutForm.notes,
          email: checkoutForm.email.trim() || user?.email || "",
          items: cart.items.map((item) => ({
            variantId: item.variantId,
            quantity: item.qty,
            bundleId: item.bundleId ?? null,
          })),
          promoCode: appliedPromo?.code ?? null,
          pickupWarehouseId: isPickup ? pickupWarehouseId : null,
          paymentMethod: paymentChoice,
          idempotencyKey: idempotencyKey.current,
          attribution: recallCampaign() ?? undefined,
          experiment: recallEnrolment() ?? undefined,
          visitor: recallVisitor() ?? undefined,
          loyaltyPoints,
          giftCardCode: giftCode.trim() || null,
          otpToken: requireOtp ? otp.token : null,
          locale,
          deliveryMode: !isPickup && expressCfg.enabled ? deliveryMode : "standard",
        },
      });
      idempotencyKey.current = crypto.randomUUID();
      forgetCartSession();
      setOtp({ phone: "", sent: false, code: "", token: null, busy: false });
      setOrderRef(order.reference);
      setOrderTotal(order.total);
      rememberTrackedOrder(order.reference, checkoutForm.phone);
      cart.clear();
      void qc.invalidateQueries({ queryKey: ["my-orders"] });
      if (order.paymentUrl) {
        window.location.assign(order.paymentUrl);
        return;
      }
      if (paymentChoice !== "cod" && paymentChoice !== "b2b_terms") {
        toast.error(
          tr(
            "Le paiement en ligne n'a pas pu s'ouvrir. Votre commande est enregistrée : réessayez depuis le suivi de commande.",
            "تعذر فتح الدفع الإلكتروني. تم تسجيل طلبكم، أعيدوا المحاولة من صفحة تتبع الطلب.",
          ),
        );
      }
      toast.success(
        tr(
          `Commande ${order.reference} enregistrée avec succès !`,
          `تم تسجيل طلبكم ${order.reference} بنجاح !`,
        ),
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("insufficient_stock")) void lines.refetch();
      toast.error(
        message.includes("maintenance_mode")
          ? tr(
              "La boutique est en maintenance : les commandes reprendront bientôt.",
              "المتجر في صيانة: ستعود الطلبات قريباً.",
            )
          : message.includes("insufficient_stock")
            ? tr(
                "Le stock vient de changer. Vérifiez les quantités de votre panier.",
                "تغير المخزون. تحقق من كميات سلتك.",
              )
            : message.includes("variant_unavailable")
              ? tr("Un article n'est plus disponible.", "أحد المنتجات لم يعد متوفراً.")
              : message.includes("promo_customer_limit")
                ? tr(
                    "Vous avez déjà utilisé ce code autant de fois que permis.",
                    "استعملت هذا الرمز بالقدر المسموح.",
                  )
                : message.includes("invalid_promo") || message.includes("promo_not_applicable")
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

  function applySavedAddress(addr: SavedAddress) {
    setSelectedAddressId(addr.id);
    setPickupWarehouseId("__delivery__");
    setCheckoutForm((prev) => ({
      ...prev,
      name: addr.full_name,
      phone: addr.phone,
      city: addr.city,
      address: addr.address_line,
      notes: addr.instructions ?? "",
    }));
  }

  if (!cart.ready) {
    return (
      <StoreLayout>
        <div className="mx-auto max-w-5xl px-4 py-10">
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </StoreLayout>
    );
  }

  // STEP 3: PREMIUM CONFIRMATION SCREEN
  if (orderRef) {
    const waSupport = settings.data?.support_phone
      ? `https://wa.me/216${settings.data.support_phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent(
          `Bonjour, je viens de passer la commande ${orderRef} (${checkoutForm.name} - ${checkoutForm.city}).`,
        )}`
      : null;

    return (
      <StoreLayout>
        <div className="mx-auto max-w-xl px-4 py-10">
          <CheckoutSteps activeStep={3} />
          <div className="rounded-xl border bg-white p-6 text-center shadow-card sm:p-8">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#e8f3ee] text-[#154734]">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-black">
              {tr("Merci ! Votre commande est enregistrée", "شكراً لك! تم تسجيل طلبك بنجاح")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {tr(
                "Notre équipe va vous contacter rapidement par téléphone pour confirmer l'expédition.",
                "سيتصل بك فريقنا قريباً لتأكيد التوصيل.",
              )}
            </p>

            {/* Copyable Reference Pill */}
            <div className="mt-5 inline-flex items-center gap-3 rounded-full border border-[#154734]/25 bg-[#e8f3ee]/60 px-4 py-2">
              <span className="text-xs text-muted-foreground">{tr("Référence :", "المرجع:")}</span>
              <span className="font-mono text-base font-bold text-[#154734]">{orderRef}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(orderRef);
                  toast.success(tr("Référence copiée", "تم نسخ المرجع"));
                }}
                className="text-[#154734] hover:opacity-75"
                aria-label={tr("Copier la référence", "نسخ المرجع")}
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 space-y-2.5 rounded-xl border bg-[#f8faf9] p-5 text-start text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{tr("Destinataire", "المستلم")}</span>
                <span className="font-semibold">{checkoutForm.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{tr("Téléphone", "الهاتف")}</span>
                <span className="font-mono font-medium" dir="ltr">
                  {checkoutForm.phone}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{tr("Livraison", "التوصيل")}</span>
                <span className="text-end font-medium">
                  {isPickup
                    ? tr("Click & Collect (Gratuit)", "سحب من المتجر (مجاني)")
                    : `${checkoutForm.city} — ${checkoutForm.address}`}
                </span>
              </div>
              {quote?.eta_min_days != null && !isPickup && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">
                    {tr("Délai estimé", "المدة التقديرية")}
                  </span>
                  <span className="font-medium text-[#154734]">
                    {quote.eta_min_days}
                    {quote.eta_max_days && quote.eta_max_days !== quote.eta_min_days
                      ? `–${quote.eta_max_days}`
                      : ""}{" "}
                    {tr("jours ouvrés", "أيام عمل")}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 border-t pt-2.5 text-base font-bold">
                <span>
                  {isCod
                    ? tr("Montant à payer au livreur", "المبلغ عند الاستلام")
                    : tr("Montant total", "المجموع")}
                </span>
                <span className="text-[#154734] tabular-nums">
                  {formatTND(orderTotal ?? finalTotal, locale)}
                </span>
              </div>
            </div>

            <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
              <Button
                asChild
                size="lg"
                className="w-full rounded-lg bg-[#154734] text-white hover:bg-[#103829]"
              >
                <Link to="/track-order" search={{ ref: orderRef, phone: checkoutForm.phone }}>
                  <PackageCheck className="h-4 w-4" />
                  {tr("Suivre ma commande", "تتبع طلبي")}
                </Link>
              </Button>
              {waSupport ? (
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="w-full rounded-lg border-emerald-600/30 text-emerald-700 hover:bg-emerald-50"
                >
                  <a href={waSupport} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-4 w-4" />
                    {tr("Confirmer sur WhatsApp", "تأكيد عبر واتساب")}
                  </a>
                </Button>
              ) : user ? (
                <Button asChild size="lg" variant="outline" className="w-full rounded-lg">
                  <Link to="/my-orders">{tr("Mes commandes", "طلباتي")}</Link>
                </Button>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap justify-center gap-4 text-xs">
              {user && (
                <Link
                  to="/my-orders"
                  className="font-medium text-black underline underline-offset-4"
                >
                  {tr("Voir mon historique de commandes", "عرض سجل طلباتي")}
                </Link>
              )}
              <Link
                to="/shop"
                onClick={() => {
                  setOrderRef(null);
                  setOrderTotal(null);
                }}
                className="font-medium text-muted-foreground hover:text-black"
              >
                {tr("Continuer mes achats →", "متابعة التسوق ←")}
              </Link>
            </div>
          </div>

          {(upsellQ.data?.best.items ?? []).length > 0 && (
            <div className="mt-6 space-y-3 rounded-xl border bg-white p-5 text-start shadow-card">
              <p className="text-xs font-bold uppercase tracking-wider text-[#154734]">
                {tr("Souvent commandés ensemble", "غالباً ما يُطلب معها")}
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {(upsellQ.data?.best.items ?? []).slice(0, 2).map((p) => (
                  <Link
                    key={p.id}
                    to="/product/$slug"
                    params={{ slug: p.slug }}
                    className="flex items-center gap-3 rounded-lg border p-2.5 text-xs transition hover:border-black"
                  >
                    {p.image && (
                      <img
                        src={p.image}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-black">
                        {pickLocale(p, "name", locale)}
                      </p>
                      <p className="mt-0.5 font-bold text-[#154734] tabular-nums">
                        {formatTND(p.promo_price ?? p.price, locale)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </StoreLayout>
    );
  }

  // EMPTY CART
  if (cart.items.length === 0) {
    return (
      <StoreLayout>
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-muted text-black">
            <ShoppingBag className="h-7 w-7" />
          </span>
          <h1 className="text-2xl font-semibold">{tr("Votre panier est vide", "سلتك فارغة")}</h1>
          <p className="text-sm text-muted-foreground">
            {tr(
              "Parcourez nos collections et ajoutez vos coups de cœur.",
              "تصفح تشكيلاتنا وأضف ما يعجبك.",
            )}
          </p>
          <Button
            asChild
            size="lg"
            className="mt-2 rounded-none px-8 text-xs font-semibold uppercase tracking-wider"
          >
            <Link to="/shop">{tr("Découvrir la boutique", "اكتشف المتجر")}</Link>
          </Button>
        </div>
        <CategoryRow title={tr("Meilleures ventes", "الأكثر مبيعاً")} slug="femme" sort="popular" />
      </StoreLayout>
    );
  }

  return (
    <StoreLayout>
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-10">
        <CheckoutSteps
          activeStep={step === "checkout" ? 2 : 1}
          onSelectStep={(s) => setStep(s === 1 ? "cart" : "checkout")}
        />

        {/* Free Delivery Progress Bar (Zone-aware!) */}
        {!isPickup && freeThreshold != null && freeThreshold > 0 && (
          <div className="mb-6 rounded-xl border border-[#154734]/20 bg-[#f6f9f7] px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="flex items-center gap-2 font-medium text-black">
                {effectiveRemainingForFree && effectiveRemainingForFree > 0 ? (
                  <>
                    <Truck className="h-4 w-4 text-[#154734]" />
                    <span>
                      {tr(
                        `Plus que ${formatTND(effectiveRemainingForFree, locale)} pour la livraison offerte !`,
                        `أضف ${formatTND(effectiveRemainingForFree, locale)} للحصول على توصيل مجاني!`,
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-[#154734]" />
                    <span className="font-semibold text-[#154734]">
                      {tr(
                        "Félicitations ! Votre livraison est offerte.",
                        "مبروك! التوصيل مجاني لطلبك.",
                      )}
                    </span>
                  </>
                )}
              </p>
              <span className="text-xs font-semibold text-[#154734] tabular-nums">
                {Math.round(freePct)}%
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#dce7e1]">
              <div
                className="h-full rounded-full bg-[#154734] transition-all duration-500"
                style={{ width: `${freePct}%` }}
              />
            </div>

            {showFreeDeliveryCoach && (bridgeQ.data?.length ?? 0) > 0 && (
              <div className="mt-3.5 border-t border-[#154734]/15 pt-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#154734]">
                    <Sparkles className="h-3.5 w-3.5" />
                    {tr(
                      "Complétez pour débloquer la livraison gratuite :",
                      "أضف أحد هذه المنتجات للحصول على التوصيل المجاني:",
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUpsellDismissed(true)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-white hover:text-foreground"
                    aria-label={tr("Masquer les suggestions", "إخفاء الاقتراحات")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {bridgeQ.data!.map((sug) => (
                    <div
                      key={sug.variantId}
                      className="flex items-center gap-2.5 rounded-lg border bg-white p-2 text-xs"
                    >
                      <Link
                        to="/product/$slug"
                        params={{ slug: sug.slug }}
                        className="h-11 w-11 shrink-0 overflow-hidden rounded bg-muted"
                      >
                        {sug.image ? (
                          <img
                            src={sug.image}
                            alt=""
                            width={44}
                            height={44}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-[10px] font-semibold">
                            {(sug.name_fr || "?").charAt(0)}
                          </span>
                        )}
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/product/$slug"
                          params={{ slug: sug.slug }}
                          className="block truncate font-medium text-foreground hover:underline"
                        >
                          {pickLocale(sug, "name", locale)}
                        </Link>
                        <p className="font-bold text-[#154734] tabular-nums">
                          {formatTND(sug.unitPrice, locale)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 shrink-0 px-2 text-[11px]"
                        onClick={() => {
                          cart.add(
                            {
                              variantId: sug.variantId,
                              productId: sug.productId,
                              slug: sug.slug,
                              name_fr: sug.name_fr,
                              name_ar: sug.name_ar,
                              label_fr: sug.label_fr,
                              label_ar: sug.label_ar,
                              image: sug.image,
                              unitPrice: sug.unitPrice,
                            },
                            1,
                          );
                          toast.success(
                            tr("Ajouté — livraison offerte proche !", "تمت الإضافة إلى السلة!"),
                          );
                        }}
                      >
                        <Plus className="h-3 w-3" />
                        {tr("Ajouter", "إضافة")}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 1: CART REVIEW */}
        {step === "cart" ? (
          <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-3xl font-light text-black">
                  {tr("Mon panier", "سلتي")}{" "}
                  <span className="text-lg text-muted-foreground">({cart.count})</span>
                </h1>
              </div>
              <Link
                to="/shop"
                className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-black"
              >
                {tr("Continuer mes achats", "متابعة التسوق")}
              </Link>
            </div>

            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
              <ul className="divide-y rounded-xl border bg-white shadow-xs">
                {bundleGroups.map((g) => {
                  const bundleTitle = (locale === "ar" && g.name_ar) || g.name_fr;
                  const normalPackSum = g.items.reduce(
                    (acc, x) => acc + x.unit * Math.max(1, x.item.bundleComponentQty ?? 1),
                    0,
                  );
                  const compareRef = Math.max(g.comparePrice, normalPackSum);
                  const packPrice = g.bundlePrice > 0 ? g.bundlePrice : normalPackSum;
                  const savings = Math.max(0, (compareRef - packPrice) * g.packQty);
                  return (
                    <li key={g.groupId} className="flex gap-4 bg-emerald-50/30 p-4 sm:p-5">
                      <div className="grid h-24 w-20 shrink-0 place-items-center rounded-lg bg-[#154734]/10 text-[#154734] sm:h-28 sm:w-24">
                        <PackageCheck className="h-8 w-8" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#154734] px-2 py-0.5 text-[10px] font-semibold uppercase text-white">
                            {tr("Pack", "باقة")}
                          </span>
                          <p className="text-sm font-semibold text-black sm:text-base">
                            {bundleTitle}
                          </p>
                        </div>
                        <ul className="space-y-0.5 text-xs text-muted-foreground">
                          {g.items.map((c) => {
                            const cname =
                              (locale === "ar" && (c.line?.name_ar ?? c.item.name_ar)) ||
                              c.line?.name_fr ||
                              c.item.name_fr;
                            return (
                              <li key={c.item.variantId}>
                                • {cname} × {c.item.qty}
                              </li>
                            );
                          })}
                        </ul>
                        {savings > 0 && (
                          <p className="text-xs font-medium text-emerald-700">
                            {tr("Économie pack :", "توفير الباقة:")} {formatTND(savings, locale)}
                          </p>
                        )}
                        {(g.missing || g.soldOut) && (
                          <p className="flex items-center gap-1 text-xs font-medium text-destructive">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {tr(
                              "Un article de ce pack n'est plus disponible.",
                              "أحد منتجات هذه الباقة لم يعد متوفراً.",
                            )}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <div className="flex items-center rounded-full border bg-white">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full"
                              disabled={g.packQty <= 1 || g.missing || g.soldOut}
                              onClick={() => cart.setBundleQty(g.groupId, g.packQty - 1)}
                              aria-label={tr("Diminuer le pack", "إنقاص الباقة")}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="w-8 text-center text-sm font-medium tabular-nums">
                              {g.packQty}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full"
                              disabled={g.packQty >= g.maxPacks || g.missing || g.soldOut}
                              onClick={() => cart.setBundleQty(g.groupId, g.packQty + 1)}
                              aria-label={tr("Augmenter le pack", "زيادة الباقة")}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
                            onClick={() => cart.removeBundle(g.groupId)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {tr("Retirer le pack", "إزالة الباقة")}
                          </Button>
                        </div>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="font-display text-sm font-bold text-[#154734] tabular-nums sm:text-base">
                          {formatTND(packPrice * g.packQty, locale)}
                        </p>
                        {compareRef > packPrice && (
                          <p className="text-[11px] text-muted-foreground line-through tabular-nums">
                            {formatTND(compareRef * g.packQty, locale)}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
                {standalonePriced.map(({ item, line, unit, missing, soldOut }) => {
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
                    <li key={item.variantId} className="flex gap-4 p-4 sm:p-5">
                      <Link
                        to="/product/$slug"
                        params={{ slug: line?.slug ?? item.slug }}
                        className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-muted sm:h-28 sm:w-24"
                      >
                        {(line?.image ?? item.image) && (
                          <img
                            src={line?.image ?? item.image ?? ""}
                            alt={name}
                            width={96}
                            height={112}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </Link>
                      <div className="min-w-0 flex-1 space-y-1">
                        <Link
                          to="/product/$slug"
                          params={{ slug: line?.slug ?? item.slug }}
                          className="line-clamp-2 text-sm font-semibold text-black hover:underline sm:text-base"
                        >
                          {name}
                        </Link>
                        {label && <p className="text-xs text-muted-foreground">{label}</p>}
                        {missing && (
                          <p className="flex items-center gap-1 text-xs font-medium text-destructive">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {tr("Ce produit n'est plus disponible.", "هذا المنتج لم يعد متوفراً.")}
                          </p>
                        )}
                        {soldOut && (
                          <p className="flex items-center gap-1 text-xs font-medium text-destructive">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {tr("Épuisé pour le moment.", "نفد المخزون حالياً.")}
                          </p>
                        )}
                        {priceChanged && !missing && (
                          <p className="text-xs text-highlight">
                            {tr("Le prix a été mis à jour.", "تم تحديث السعر.")}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 pt-2">
                          <div className="flex items-center rounded-full border">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full"
                              disabled={item.qty <= 1 || missing || soldOut}
                              onClick={() => cart.setQty(item.variantId, item.qty - 1)}
                              aria-label={tr("Diminuer", "إنقاص")}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="w-8 text-center text-sm font-medium tabular-nums">
                              {item.qty}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full"
                              disabled={item.qty >= max || missing || soldOut}
                              onClick={() => cart.setQty(item.variantId, item.qty + 1)}
                              aria-label={tr("Augmenter", "زيادة")}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
                            onClick={() => cart.remove(item.variantId)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {tr("Retirer", "إزالة")}
                          </Button>
                        </div>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="font-display text-sm font-bold text-black tabular-nums sm:text-base">
                          {formatTND(unit * item.qty, locale)}
                        </p>
                        {item.qty > 1 && (
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {formatTND(unit, locale)} / u
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                <div className="space-y-3.5 rounded-xl border bg-white p-5 shadow-xs">
                  <p className="text-base font-semibold text-black">
                    {tr("Récapitulatif", "الملخص")}
                  </p>
                  <Row
                    k={tr("Sous-total", "المجموع الفرعي")}
                    v={formatTND(totals.subtotal, locale)}
                  />
                  <Row
                    k={tr("Livraison estimée", "التوصيل التقديري")}
                    v={
                      isPickup
                        ? tr("Retrait gratuit", "سحب مجاني")
                        : effectiveDelivery === 0
                          ? tr("Offerte", "مجاني")
                          : formatTND(effectiveDelivery, locale)
                    }
                    accent={
                      effectiveDelivery === 0 || isPickup
                        ? "text-[#154734] font-semibold"
                        : undefined
                    }
                  />
                  {stampDuty > 0 && (
                    <Row
                      k={tr("Timbre fiscal", "الطابع الجبائي")}
                      v={formatTND(stampDuty, locale)}
                    />
                  )}
                  {appliedPromo && discountValue > 0 && (
                    <div className="flex items-center justify-between text-sm text-[#154734]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        {tr(`Code ${appliedPromo.code}`, `الرمز ${appliedPromo.code}`)}
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoCode("");
                          }}
                          className="rounded-full p-0.5 hover:bg-muted"
                          aria-label={tr("Retirer le code", "إزالة الرمز")}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                      <span className="font-semibold tabular-nums">
                        −{formatTND(discountValue, locale)}
                      </span>
                    </div>
                  )}

                  {/* Promo Input */}
                  {!appliedPromo && (
                    <div className="flex items-center gap-2 pt-1">
                      <div className="relative flex-1">
                        <Tag className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          type="text"
                          placeholder={tr("Code promo", "رمز الخصم")}
                          value={promoCode}
                          onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                          className="h-9 rounded-lg ps-8 font-mono text-xs uppercase"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 rounded-lg"
                        onClick={() => void applyPromo()}
                        disabled={isCheckingPromo || !promoCode.trim()}
                      >
                        {isCheckingPromo ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          tr("Appliquer", "تطبيق")
                        )}
                      </Button>
                    </div>
                  )}

                  {loyaltyDiscount > 0 && (
                    <div className="flex items-center justify-between text-sm text-[#154734]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        {tr(`Fidélité (${loyaltyPoints} pts)`, `الولاء (${loyaltyPoints} نقطة)`)}
                        <button
                          type="button"
                          onClick={() => setLoyaltyInput("")}
                          className="rounded-full p-0.5 hover:bg-muted"
                          aria-label={tr("Retirer les points", "إلغاء النقاط")}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                      <span className="font-semibold tabular-nums">
                        −{formatTND(loyaltyDiscount, locale)}
                      </span>
                    </div>
                  )}

                  {user && maxRedeemablePoints >= 100 && loyaltyPoints === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoyaltyInput(String(maxRedeemablePoints));
                        toast.success(
                          tr(
                            `${maxRedeemablePoints} pts appliqués (-${formatTND(maxRedeemablePoints / 10, "fr")})`,
                            `تم تطبيق ${maxRedeemablePoints} نقطة (-${formatTND(maxRedeemablePoints / 10, "ar")})`,
                          ),
                        );
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#154734]/25 bg-[#e8f3ee]/60 px-3 py-2 text-start text-xs font-medium text-[#154734] transition hover:bg-[#e8f3ee]"
                    >
                      <span className="flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 shrink-0" />
                        {tr(
                          `Utiliser ${maxRedeemablePoints} pts fidélité`,
                          `استخدم ${maxRedeemablePoints} نقطة ولاء`,
                        )}
                      </span>
                      <span className="font-bold tabular-nums">
                        −{formatTND(maxRedeemablePoints / 10, locale)}
                      </span>
                    </button>
                  )}

                  <CartGiftBanner subtotalTnd={totals.subtotal} />

                  <div className="flex items-center justify-between border-t pt-3">
                    <span className="font-semibold text-black">
                      {tr("Total TTC", "المجموع النهائي")}
                    </span>
                    <span className="font-display text-xl font-bold text-black tabular-nums">
                      {formatTND(finalTotal, locale)}
                    </span>
                  </div>

                  {!isPickup && expressCfg.enabled && expressPromise && (
                    <div className="space-y-1.5 rounded-lg border bg-muted/30 p-2.5 text-xs">
                      <p className="font-semibold">{tr("Mode d'expédition", "طريقة الشحن")}</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDeliveryMode("standard")}
                          className={`rounded-md border px-2 py-1.5 text-start transition ${
                            deliveryMode === "standard"
                              ? "border-black bg-black text-white"
                              : "bg-white text-foreground"
                          }`}
                        >
                          <span className="block font-semibold">{tr("Standard", "عادي")}</span>
                          <span className="text-[10px] opacity-80">
                            {effectiveDelivery === 0
                              ? tr("Offerte", "مجاني")
                              : formatTND(effectiveDelivery, locale)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeliveryMode("express")}
                          className={`rounded-md border px-2 py-1.5 text-start transition ${
                            deliveryMode === "express"
                              ? "border-[#154734] bg-[#154734] text-white"
                              : "bg-white text-foreground"
                          }`}
                        >
                          <span className="block font-semibold">
                            {tr("Express 24 h", "سريع 24 ساعة")}
                          </span>
                          <span className="text-[10px] opacity-80">
                            {expressPromise.feeTnd === 0
                              ? tr("Offerte", "مجاني")
                              : formatTND(expressPromise.feeTnd, locale)}
                          </span>
                        </button>
                      </div>
                      <p className="text-[11px] text-[#154734]">
                        {locale === "ar" ? expressPromise.promiseAr : expressPromise.promiseFr}
                      </p>
                    </div>
                  )}

                  <Button
                    size="lg"
                    className="w-full rounded-lg bg-black text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1a1a1a]"
                    disabled={sellable.length === 0 || !lines.isSuccess || lines.isFetching}
                    onClick={() => {
                      setStep("checkout");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    {lines.isFetching && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                    {tr("Passer à la livraison", "المتابعة إلى التوصيل")} →
                  </Button>
                  {quotesCfg.enabled && sellable.length > 0 && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full rounded-lg text-xs"
                    >
                      <Link to="/devis">
                        {tr("Demander un devis pour ce panier", "طلب عرض سعر لهذه السلة")}
                      </Link>
                    </Button>
                  )}
                </div>

                {/* COD Trust Box */}
                <div className="space-y-2.5 rounded-xl border bg-[#f8faf9] p-4 text-xs text-muted-foreground">
                  <p className="flex items-center gap-2 font-medium text-black">
                    <Banknote className="h-4 w-4 shrink-0 text-[#154734]" />
                    {tr("Paiement en espèces à la réception (COD)", "الدفع نقداً عند الاستلام")}
                  </p>
                  <p className="flex items-center gap-2">
                    <Truck className="h-4 w-4 shrink-0 text-[#154734]" />
                    {tr(
                      "Livraison rapide 24–72h dans les 24 gouvernorats",
                      "توصيل سريع 24–72 ساعة لـ 24 ولاية",
                    )}
                  </p>
                  <p className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#154734]" />
                    {tr("Échange & retour simplifiés", "إرجاع واستبدال بكل سهولة")}
                  </p>
                </div>
              </aside>
            </div>
          </>
        ) : (
          /* STEP 2: INTEGRATED 2-COLUMN CHECKOUT (NO CRAMPED MODAL!) */
          <form onSubmit={handleOrderSubmit} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <button
                  type="button"
                  onClick={() => setStep("cart")}
                  className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-black"
                >
                  <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                  {tr("Retour au panier", "العودة إلى السلة")}
                </button>
                <h1 className="text-2xl font-semibold text-black sm:text-3xl">
                  {tr("Finaliser ma commande", "إتمام الطلب")}
                </h1>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#154734]/20 bg-[#e8f3ee] px-3 py-1 text-xs font-semibold text-[#154734]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {tr("Commande sécurisée · Sans carte bancaire", "طلب آمن · بدون بطاقة بنكية")}
              </span>
            </div>

            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
              {/* Left: 3 Numbered Blocks */}
              <div className="space-y-6">
                {/* Block 1: Contact & Saved Addresses */}
                <section className="rounded-xl border bg-white p-5 shadow-xs sm:p-6">
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-black text-xs font-bold text-white">
                      1
                    </span>
                    <h2 className="text-base font-semibold text-black">
                      {tr("Vos coordonnées", "معلوماتك الشخصية")}
                    </h2>
                  </div>

                  {savedAddresses.length > 0 && (
                    <div className="mb-4">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">
                        {tr("Choisir une adresse enregistrée :", "اختر عنواناً محفوظاً:")}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {savedAddresses.map((addr) => {
                          const active = selectedAddressId === addr.id && !isPickup;
                          return (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => applySavedAddress(addr)}
                              className={cn(
                                "rounded-lg border p-3 text-start text-xs transition",
                                active
                                  ? "border-[#154734] bg-[#e8f3ee]/50 ring-1 ring-[#154734]"
                                  : "hover:border-black/40",
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-black">
                                  {addr.label || addr.city}
                                </span>
                                {addr.is_default && (
                                  <span className="rounded bg-[#154734]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#154734]">
                                    {tr("Défaut", "افتراضي")}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 truncate text-muted-foreground">
                                {addr.address_line}, {addr.city}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="checkout-name">
                        {tr("Nom & Prénom *", "الاسم واللقب *")}
                      </Label>
                      <Input
                        id="checkout-name"
                        required
                        className="rounded-lg"
                        value={checkoutForm.name}
                        onChange={(e) => setCheckoutForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="ex: Yassine Trabelsi"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="checkout-phone">
                        {tr("Numéro de téléphone *", "رقم الهاتف *")}
                      </Label>
                      <Input
                        id="checkout-phone"
                        required
                        type="tel"
                        dir="ltr"
                        className="rounded-lg"
                        value={checkoutForm.phone}
                        onChange={(e) => setCheckoutForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="+216 98 123 456"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="checkout-email">
                        {tr(
                          "Adresse e-mail (facultatif — confirmation & suivi)",
                          "البريد الإلكتروني (اختياري — لتأكيد وتتبع الطلب)",
                        )}
                      </Label>
                      <Input
                        id="checkout-email"
                        type="email"
                        dir="ltr"
                        className="rounded-lg"
                        value={checkoutForm.email}
                        onChange={(e) => setCheckoutForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder="nom@exemple.tn"
                      />
                    </div>
                  </div>

                  {requireOtp && (
                    <div className="mt-4 rounded-lg border bg-muted/30 p-3.5">
                      {otpVerified ? (
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#154734]">
                          <CheckCircle2 className="h-4 w-4" />
                          {tr("Numéro vérifié par SMS", "تم التحقق من الرقم عبر SMS")}
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-muted-foreground">
                              {tr(
                                "Vérification rapide par SMS requise avant confirmation.",
                                "مطلوب تحقق سريع عبر SMS قبل تأكيد الطلب.",
                              )}
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={otp.busy || checkoutForm.phone.trim().length < 8}
                              onClick={() => void sendOtp()}
                            >
                              {otp.sent
                                ? tr("Renvoyer le code", "إعادة إرسال الرمز")
                                : tr("Recevoir un code SMS", "استلام رمز SMS")}
                            </Button>
                          </div>
                          {otp.sent && otp.phone === checkoutForm.phone && (
                            <div className="flex max-w-xs gap-2">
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
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Block 2: Delivery vs Click & Collect */}
                <section className="rounded-xl border bg-white p-5 shadow-xs sm:p-6">
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-black text-xs font-bold text-white">
                      2
                    </span>
                    <h2 className="text-base font-semibold text-black">
                      {tr("Mode de réception & Adresse", "طريقة الاستلام والعنوان")}
                    </h2>
                  </div>

                  {/* Clickable Delivery vs Pickup cards */}
                  <div className="mb-4 grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPickupWarehouseId("__delivery__");
                        setCheckoutForm((f) => ({
                          ...f,
                          address: f.address.startsWith("Click & Collect — ") ? "" : f.address,
                        }));
                      }}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-3.5 text-start transition",
                        !isPickup
                          ? "border-[#154734] bg-[#e8f3ee]/45 ring-1 ring-[#154734]"
                          : "hover:border-black/40",
                      )}
                    >
                      <Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#154734]" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-black">
                          {tr("Livraison à domicile", "التوصيل إلى المنزل")}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {quote?.eta_min_days
                            ? tr(
                                `${quote.eta_min_days}${quote.eta_max_days && quote.eta_max_days !== quote.eta_min_days ? `–${quote.eta_max_days}` : ""} jours · ${effectiveDelivery === 0 ? "Offerte" : formatTND(effectiveDelivery, locale)}`,
                                `${quote.eta_min_days} أيام · ${effectiveDelivery === 0 ? "مجاني" : formatTND(effectiveDelivery, locale)}`,
                              )
                            : tr("Partout en Tunisie (24 gouvernorats)", "كامل تراب الجمهورية")}
                        </p>
                      </div>
                    </button>

                    {(pickupQ.data ?? []).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const firstWh = pickupQ.data![0]!;
                          setPickupWarehouseId(firstWh.id);
                          setCheckoutForm((f) => ({
                            ...f,
                            city: firstWh.city,
                            address: `Click & Collect — ${pickLocale(firstWh, "name", locale)} (${firstWh.address})`,
                          }));
                        }}
                        className={cn(
                          "flex items-start gap-3 rounded-xl border p-3.5 text-start transition",
                          isPickup
                            ? "border-[#154734] bg-[#e8f3ee]/45 ring-1 ring-[#154734]"
                            : "hover:border-black/40",
                        )}
                      >
                        <Store className="mt-0.5 h-5 w-5 shrink-0 text-[#154734]" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-black">
                            {tr("Click & Collect", "السحب من المتجر")}
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-[#154734]">
                            {clickCollectCfg.fee_tnd > 0
                              ? `${formatTND(clickCollectCfg.fee_tnd, locale)} · ${tr("Retrait en magasin", "سحب من المتجر")}`
                              : tr("Gratuit · Retrait en showroom", "مجاني · سحب مباشر")}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {tr(
                              `Disponible à partir de ${pickupReadyLabel}`,
                              `متوفر ابتداءً من ${pickupReadyLabel}`,
                            )}
                          </p>
                        </div>
                      </button>
                    )}
                  </div>

                  {isPickup ? (
                    <div className="space-y-2">
                      <Label>{tr("Point de retrait", "نقطة السحب")}</Label>
                      <p className="text-xs text-[#154734]">
                        {tr(
                          `Disponible à partir de ${pickupReadyLabel} · Garde ${clickCollectCfg.hold_days ?? 7} jours`,
                          `متوفر ابتداءً من ${pickupReadyLabel} · الحفظ لمدة ${clickCollectCfg.hold_days ?? 7} أيام`,
                        )}
                      </p>
                      <Select
                        value={pickupWarehouseId}
                        onValueChange={(val) => {
                          setPickupWarehouseId(val);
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
                        <SelectTrigger className="rounded-lg">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(pickupQ.data ?? []).map((w) => (
                            <SelectItem key={w.id} value={w.id}>
                              {pickLocale(w, "name", locale)} — {w.city} ({w.address})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="checkout-city">
                            {tr("Gouvernorat / Ville *", "الولاية / المدينة *")}
                          </Label>
                          <Select
                            value={checkoutForm.city}
                            onValueChange={(val) => setCheckoutForm((f) => ({ ...f, city: val }))}
                          >
                            <SelectTrigger id="checkout-city" className="rounded-lg">
                              <SelectValue
                                placeholder={tr("Sélectionnez votre ville", "اختر المدينة")}
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {cities.map((c) => (
                                <SelectItem key={c} value={c}>
                                  {c}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="checkout-delegation">
                            {tr("Délégation / Quartier", "المعتمدية / الحي")}
                          </Label>
                          <Input
                            id="checkout-delegation"
                            className="rounded-lg"
                            maxLength={80}
                            value={checkoutForm.delegation}
                            onChange={(e) =>
                              setCheckoutForm((f) => ({ ...f, delegation: e.target.value }))
                            }
                            placeholder={tr(
                              "ex: La Marsa, Menzah 6, Hammamet…",
                              "مثال: المرسى، المنزه، الحمامات…",
                            )}
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="checkout-address">
                            {tr("Adresse complète *", "العنوان بالتفصيل *")}
                          </Label>
                          <Input
                            id="checkout-address"
                            required
                            className="rounded-lg"
                            value={checkoutForm.address}
                            onBlur={() => setAddressTouched(true)}
                            onChange={(e) =>
                              setCheckoutForm((f) => ({ ...f, address: e.target.value }))
                            }
                            placeholder="ex: 12 Rue Ibn Khaldoun, Apt 4"
                          />
                        </div>
                      </div>

                      {addressCheck &&
                        addressCheck.status === "city_mismatch" &&
                        addressCheck.suggestedCity && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2.5 text-xs text-amber-950">
                            <div className="flex items-start gap-2">
                              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                              <span>
                                {locale === "ar"
                                  ? addressCheck.issues[0]?.messageAr
                                  : addressCheck.issues[0]?.messageFr}
                              </span>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 border-amber-400 bg-white px-2.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                              onClick={() => {
                                const nextCity = addressCheck.suggestedCity!;
                                setCheckoutForm((f) => ({ ...f, city: nextCity }));
                                toast.success(
                                  tr(
                                    `Gouvernorat mis à jour : ${nextCity}`,
                                    `تم تحديث الولاية إلى: ${nextCity}`,
                                  ),
                                );
                              }}
                            >
                              {tr(
                                `Basculer vers ${addressCheck.suggestedCity}`,
                                `التحويل إلى ${addressCheck.suggestedCity}`,
                              )}
                            </Button>
                          </div>
                        )}

                      {addressCheck &&
                        addressCheck.status === "too_vague" &&
                        (addressTouched || checkoutForm.address.trim().length >= 6) &&
                        addressCheck.issues[0] && (
                          <p className="flex items-start gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-sky-950">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
                            <span>
                              {locale === "ar"
                                ? addressCheck.issues[0].messageAr
                                : addressCheck.issues[0].messageFr}
                            </span>
                          </p>
                        )}
                      <div className="space-y-1.5">
                        <Label htmlFor="checkout-notes">
                          {tr(
                            "Instructions de livraison (facultatif)",
                            "ملاحظات التوصيل (اختياري)",
                          )}
                        </Label>
                        <Textarea
                          id="checkout-notes"
                          rows={2}
                          maxLength={500}
                          className="rounded-lg"
                          value={checkoutForm.notes}
                          onChange={(e) =>
                            setCheckoutForm((f) => ({ ...f, notes: e.target.value }))
                          }
                          placeholder={tr(
                            "Ex: Appeler 15 min avant, livrer le matin…",
                            "مثال: الاتصال قبل التوصيل بـ 15 دقيقة…",
                          )}
                        />
                      </div>
                    </div>
                  )}
                </section>

                {/* Block 3: Payment & Discounts */}
                <section className="rounded-xl border bg-white p-5 shadow-xs sm:p-6">
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-black text-xs font-bold text-white">
                      3
                    </span>
                    <h2 className="text-base font-semibold text-black">
                      {tr("Paiement & Avantages", "الدفع والخصومات")}
                    </h2>
                  </div>

                  {/* Payment Option Card */}
                  <div className="mb-4 space-y-2">
                    <button
                      type="button"
                      onClick={() => setPaymentChoice("cod")}
                      className={cn(
                        "w-full rounded-xl border p-3.5 text-start transition",
                        paymentChoice === "cod"
                          ? "border-[#154734] bg-[#e8f3ee]/40 ring-1 ring-[#154734]"
                          : "hover:border-black/40",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <Banknote className="h-5 w-5 text-[#154734]" />
                          <div>
                            <p className="text-sm font-semibold text-black">
                              {tr(
                                "Paiement à la livraison (COD — Espèces)",
                                "الدفع عند الاستلام (نقداً)",
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {tr(
                                "Réglez directement en espèces au livreur lors de la réception.",
                                "ادفع نقداً مباشرة لعامل التوصيل عند استلام طلبك.",
                              )}
                            </p>
                          </div>
                        </div>
                        {paymentChoice === "cod" && (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#154734]" />
                        )}
                      </div>
                    </button>

                    {b2b.account && (
                      <button
                        type="button"
                        disabled={finalTotal > b2b.creditAvailableTnd}
                        onClick={() => setPaymentChoice("b2b_terms")}
                        className={cn(
                          "w-full rounded-xl border p-3.5 text-start transition disabled:cursor-not-allowed disabled:opacity-60",
                          paymentChoice === "b2b_terms"
                            ? "border-[#154734] bg-[#e8f3ee]/40 ring-1 ring-[#154734]"
                            : "hover:border-black/40",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-black">
                              {tr(
                                `Paiement à terme entreprise (${b2b.account.payment_terms_days} j) — ${b2b.account.company_name}`,
                                `الدفع الآجل للشركات (${b2b.account.payment_terms_days} يوماً) — ${b2b.account.company_name}`,
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {finalTotal > b2b.creditAvailableTnd
                                ? tr(
                                    `Plafond insuffisant (${formatTND(b2b.creditAvailableTnd, locale)} disponible). Contactez un administrateur.`,
                                    `السقف غير كافٍ (${formatTND(b2b.creditAvailableTnd, locale)} متاح). تواصل مع الإدارة.`,
                                  )
                                : tr(
                                    `Crédit disponible : ${formatTND(b2b.creditAvailableTnd, locale)} · Tarifs pro appliqués automatiquement.`,
                                    `الرصيد المتاح: ${formatTND(b2b.creditAvailableTnd, locale)} · أسعار الشركات مفعّلة تلقائياً.`,
                                  )}
                            </p>
                          </div>
                          {paymentChoice === "b2b_terms" && (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#154734]" />
                          )}
                        </div>
                      </button>
                    )}

                    {(onlineGatewaysQ.data ?? []).length > 0 && (
                      <p className="pt-1 text-[11px] text-muted-foreground">
                        {tr("Paiement en ligne :", "الدفع الإلكتروني:")}{" "}
                        {(onlineGatewaysQ.data ?? [])
                          .map((g) => `${g.display_name} (${tr("bientôt", "قريباً")})`)
                          .join(" · ")}
                      </p>
                    )}
                  </div>

                  {/* Promo, Gift Card & Loyalty Points */}
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="checkout-promo" className="flex items-center gap-1.5 text-xs">
                        <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                        {tr("Code promo", "رمز الخصم")}
                      </Label>
                      {appliedPromo ? (
                        <div className="flex h-9 items-center justify-between rounded-lg border border-[#154734]/30 bg-[#e8f3ee]/50 px-3 text-xs font-semibold text-[#154734]">
                          <span className="font-mono">
                            {appliedPromo.code} (−{formatTND(appliedPromo.discount, locale)})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedPromo(null);
                              setPromoCode("");
                            }}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-1.5">
                          <Input
                            id="checkout-promo"
                            value={promoCode}
                            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                            placeholder="PROMO10"
                            className="h-9 rounded-lg font-mono text-xs uppercase"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9 rounded-lg"
                            disabled={isCheckingPromo || !promoCode.trim()}
                            onClick={() => void applyPromo()}
                          >
                            {isCheckingPromo ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              tr("OK", "تطبيق")
                            )}
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="checkout-gift" className="flex items-center gap-1.5 text-xs">
                        <Gift className="h-3.5 w-3.5 text-muted-foreground" />
                        {tr(
                          "Carte cadeau / Avoir (facultatif)",
                          "بطاقة هدية / رصيد دائن (اختياري)",
                        )}
                      </Label>
                      <Input
                        id="checkout-gift"
                        dir="ltr"
                        maxLength={60}
                        value={giftCode}
                        onChange={(e) => setGiftCode(e.target.value.toUpperCase())}
                        className="h-9 rounded-lg font-mono text-xs uppercase"
                        placeholder="GC-XXXX ou AV-XXXX"
                      />
                    </div>
                  </div>

                  {user && loyaltyBalance >= 100 && (
                    <div className="mt-3.5 rounded-lg border bg-muted/25 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label
                          htmlFor="checkout-points"
                          className="flex items-center gap-1.5 text-xs font-semibold"
                        >
                          <Award className="h-3.5 w-3.5 text-[#154734]" />
                          {tr(
                            `Points fidélité (solde : ${loyaltyBalance} pts · 100 pts = 10 DT)`,
                            `نقاط الولاء (الرصيد: ${loyaltyBalance} نقطة)`,
                          )}
                        </Label>
                        {maxRedeemablePoints >= 100 && (
                          <button
                            type="button"
                            onClick={() => setLoyaltyInput(String(maxRedeemablePoints))}
                            className="text-xs font-semibold text-[#154734] underline"
                          >
                            {tr(
                              `Utiliser max (${maxRedeemablePoints} pts)`,
                              `استخدام الكل (${maxRedeemablePoints})`,
                            )}
                          </button>
                        )}
                      </div>
                      <Input
                        id="checkout-points"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={100}
                        max={maxRedeemablePoints}
                        value={loyaltyInput}
                        onChange={(e) => setLoyaltyInput(e.target.value)}
                        className="mt-2 h-8 max-w-[180px] rounded-lg bg-white text-xs"
                        placeholder="0"
                      />
                    </div>
                  )}
                </section>
              </div>

              {/* Right: Sticky Summary & Submit */}
              <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                <div className="rounded-xl border bg-white p-5 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-base font-semibold text-black">
                      {tr("Votre commande", "طلبك")} ({cart.count})
                    </p>
                    <button
                      type="button"
                      onClick={() => setStep("cart")}
                      className="text-xs font-medium text-muted-foreground underline hover:text-black"
                    >
                      {tr("Modifier", "تعديل")}
                    </button>
                  </div>

                  <ul className="max-h-56 divide-y overflow-y-auto border-y">
                    {sellable.map(({ item, line, unit }) => (
                      <li key={item.variantId} className="flex items-center gap-3 py-2.5 text-xs">
                        {(line?.image ?? item.image) ? (
                          <img
                            src={line?.image ?? item.image ?? ""}
                            alt=""
                            className="h-11 w-10 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <span className="h-11 w-10 shrink-0 rounded bg-muted" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-black">
                            {(locale === "ar" && (line?.name_ar ?? item.name_ar)) ||
                              line?.name_fr ||
                              item.name_fr}
                          </p>
                          <p className="text-muted-foreground">
                            ×{item.qty}
                            {(locale === "ar" ? line?.label_ar : line?.label_fr)
                              ? ` · ${locale === "ar" ? line?.label_ar : line?.label_fr}`
                              : ""}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatTND(unit * item.qty, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3.5 space-y-2 text-sm">
                    <Row
                      k={tr("Sous-total", "المجموع الفرعي")}
                      v={formatTND(totals.subtotal, locale)}
                    />
                    {appliedPromo && discountValue > 0 && (
                      <Row
                        k={tr(`Code ${appliedPromo.code}`, `خصم ${appliedPromo.code}`)}
                        v={`−${formatTND(discountValue, locale)}`}
                        accent="text-[#154734] font-semibold"
                      />
                    )}
                    {loyaltyDiscount > 0 && (
                      <Row
                        k={tr(`Fidélité (${loyaltyPoints} pts)`, `نقاط الولاء (${loyaltyPoints})`)}
                        v={`−${formatTND(loyaltyDiscount, locale)}`}
                        accent="text-[#154734] font-semibold"
                      />
                    )}
                    <Row
                      k={
                        isPickup
                          ? tr("Retrait magasin", "سحب من المتجر")
                          : `${tr("Livraison", "التوصيل")} (${checkoutForm.city})`
                      }
                      v={
                        isPickup || effectiveDelivery === 0
                          ? tr("Offerte", "مجاني")
                          : formatTND(effectiveDelivery, locale)
                      }
                      accent={
                        isPickup || effectiveDelivery === 0
                          ? "text-[#154734] font-semibold"
                          : undefined
                      }
                    />
                    {stampDuty > 0 && (
                      <Row
                        k={tr("Timbre fiscal", "الطابع الجبائي")}
                        v={formatTND(stampDuty, locale)}
                      />
                    )}
                    {totalSavings > 0 && (
                      <div className="rounded-lg bg-[#e8f3ee] px-3 py-1.5 text-center text-xs font-semibold text-[#154734]">
                        {tr(
                          `Vous économisez ${formatTND(totalSavings, locale)} sur cette commande`,
                          `وفّرت ${formatTND(totalSavings, locale)} على هذا الطلب`,
                        )}
                      </div>
                    )}
                    <CartGiftBanner subtotalTnd={totals.subtotal} />

                    <div className="flex items-center justify-between border-t pt-3">
                      <span className="font-semibold text-black">
                        {isCod
                          ? tr("Total à la livraison", "المجموع عند الاستلام")
                          : tr("Total TTC", "المجموع النهائي")}
                      </span>
                      <span className="font-display text-xl font-bold text-[#154734] tabular-nums">
                        {formatTND(finalTotal, locale)}
                      </span>
                    </div>
                  </div>

                  {onlineGatewaysQ.data?.some((g) => isOnlineMethod(g.provider_code)) && (
                    <fieldset className="mt-4 space-y-2 border-t pt-3.5 text-sm">
                      <legend className="sr-only">{tr("Mode de paiement", "طريقة الدفع")}</legend>
                      {[
                        {
                          value: "cod" as const,
                          label: tr("Paiement à la livraison", "الدفع عند الاستلام"),
                        },
                        ...(onlineGatewaysQ.data ?? []).flatMap((g) =>
                          isOnlineMethod(g.provider_code)
                            ? [{ value: g.provider_code, label: g.display_name }]
                            : [],
                        ),
                      ].map(({ value, label }) => (
                        <label key={value} className="flex cursor-pointer items-center gap-2">
                          <input
                            type="radio"
                            name="payment-method"
                            value={value}
                            checked={paymentChoice === value}
                            onChange={() => setPaymentChoice(value)}
                          />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                  )}

                  <div className="mt-4 space-y-2.5 border-t pt-3.5 text-xs">
                    <label className="flex cursor-pointer items-start gap-2">
                      <Checkbox
                        checked={acceptCgv}
                        onCheckedChange={(v) => setAcceptCgv(Boolean(v))}
                        className="mt-0.5"
                      />
                      <span className="leading-snug text-muted-foreground">
                        {tr("J'accepte les ", "أوافق على ")}{" "}
                        <Link
                          to="/cgv"
                          target="_blank"
                          className="font-medium text-foreground underline"
                        >
                          {tr("CGV", "شروط البيع")}
                        </Link>{" "}
                        {tr("et la ", "و")}{" "}
                        <Link
                          to="/politique-confidentialite"
                          target="_blank"
                          className="font-medium text-foreground underline"
                        >
                          {tr("politique de confidentialité", "سياسة الخصوصية")}
                        </Link>
                        . *
                      </span>
                    </label>
                    <CartReminderConsent
                      name={checkoutForm.name}
                      phone={checkoutForm.phone}
                      email={checkoutForm.email || user?.email || ""}
                      items={priced.map((l) => ({
                        name: l.item.name_fr,
                        qty: l.item.qty,
                        price: l.unit,
                      }))}
                      subtotal={totals.subtotal}
                    />
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    disabled={
                      isSubmitting || !acceptCgv || sellable.length === 0 || !lines.isSuccess
                    }
                    className="mt-4 w-full rounded-lg bg-[#154734] text-xs font-bold uppercase tracking-wider text-white hover:bg-[#103829]"
                  >
                    {isSubmitting ? (
                      <Loader2 className="me-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="me-2 h-4 w-4" />
                    )}
                    {tr("Confirmer ma commande", "تأكيد الطلب الآن")}
                  </Button>

                  <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#154734]" />
                    {tr(
                      "Aucun paiement en ligne requis — paiement espèces au livreur",
                      "لا حاجة لبطاقة بنكية — الدفع نقداً عند الاستلام",
                    )}
                  </p>
                </div>
              </aside>
            </div>
          </form>
        )}
      </div>

      {step === "cart" && (
        <CategoryRow
          title={tr("Vous aimerez aussi", "قد يعجبك أيضاً")}
          slug="femme"
          sort="popular"
        />
      )}
    </StoreLayout>
  );
}

function Row({ k, v, accent }: { k: string; v: string; accent?: string | undefined }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn("font-medium tabular-nums", accent)}>{v}</span>
    </div>
  );
}
