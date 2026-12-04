import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Bot,
  ExternalLink,
  Loader2,
  Package,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getAssistantStatus, sendAssistantMessage } from "@/lib/ai-assistant.functions";
import { submitAiFeedback } from "@/lib/ai/feedback.functions";
import type {
  AssistantOrderCard,
  AssistantProductCard,
  AssistantVariantOption,
} from "@/lib/ai-assistant.schema";
import { useCart } from "@/lib/cart";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";
import { OrderStatusBadge } from "@/components/store/OrderStatus";
import type { OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

type ChatEntry = {
  id: string;
  replyId?: string;
  role: "user" | "assistant";
  content: string;
  products?: AssistantProductCard[];
  orders?: AssistantOrderCard[];
  quickReplies?: string[];
  feedback?: "up" | "down";
};

function getContextualStarters(pathname: string, cartCount: number, locale: "fr" | "ar"): string[] {
  if (pathname.startsWith("/product/")) {
    return locale === "ar"
      ? [
          "ما هي المقاسات المتوفرة؟",
          "كم رسوم التوصيل لولايتي؟",
          "منتجات مشابهة متوفرة",
          "سياسة الاستبدال والإرجاع",
        ]
      : [
          "Quelles variantes sont en stock ?",
          "Frais de livraison vers ma ville ?",
          "Articles similaires",
          "Conditions d'échange",
        ];
  }
  if (pathname === "/cart" && cartCount > 0) {
    return locale === "ar"
      ? ["كيف أحصل على التوصيل المجاني؟", "طرق الدفع المتاحة", "كم تستغرق مدة التوصيل؟"]
      : [
          "Comment avoir la livraison gratuite ?",
          "Quels modes de paiement ?",
          "Délai de livraison ?",
        ];
  }
  if (pathname === "/track-order") {
    return locale === "ar"
      ? ["تتبع طلبيتي الآن", "كم تستغرق مدة التوصيل؟", "أريد استبدال مقاس"]
      : ["Suivre ma commande", "Délais de livraison", "Comment faire un échange ?"];
  }
  return locale === "ar"
    ? ["فكرة هدية أقل من 150 د.ت", "أفضل العروض", "رسوم التوصيل والدفع", "تتبع طلبيتي"]
    : [
        "Idée cadeau moins de 150 DT",
        "Meilleures promos",
        "Frais de livraison & paiement",
        "Suivre ma commande",
      ];
}

function AssistantProductRow({
  product,
  locale,
  onNavigate,
  onAdd,
}: {
  product: AssistantProductCard;
  locale: "fr" | "ar";
  onNavigate: () => void;
  onAdd: (product: AssistantProductCard, variant: AssistantVariantOption | null) => void;
}) {
  const { tr } = useI18n();
  const variants = product.variants ?? [];
  const defaultVar =
    variants.find((v) => v.id === product.defaultVariantId) ??
    variants.find((v) => v.available > 0) ??
    variants[0] ??
    null;
  const [selectedId, setSelectedId] = useState<string | null>(defaultVar?.id ?? null);
  const activeVar = variants.find((v) => v.id === selectedId) ?? defaultVar;

  const title = pickLocale(product, "name", locale);
  const price = activeVar ? activeVar.price : product.price;
  const promo = activeVar ? activeVar.promo_price : product.promo_price;
  const hasPromo = promo != null && promo < price;
  const canBuy = activeVar
    ? activeVar.available > 0
    : Boolean(product.in_stock && product.defaultVariantId);

  const showVariantPills =
    variants.length > 1 || (variants.length === 1 && variants[0]!.labelFr !== "Standard");

  return (
    <div className="rounded-xl border bg-background p-2 shadow-xs">
      <div className="flex items-center gap-2.5">
        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          onClick={onNavigate}
          className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted"
        >
          {product.image ? (
            <img src={product.image} alt={title} className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full w-full place-items-center text-muted-foreground">
              <ShoppingBag className="h-5 w-5" />
            </div>
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            to="/product/$slug"
            params={{ slug: product.slug }}
            onClick={onNavigate}
            className="line-clamp-1 text-xs font-semibold hover:text-primary"
          >
            {title}
          </Link>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="text-xs font-bold text-primary">
              {formatTND(hasPromo ? promo! : price)}
            </span>
            {hasPromo && (
              <span className="text-[11px] text-muted-foreground line-through">
                {formatTND(price)}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-6 px-2 text-[11px]"
              disabled={!canBuy}
              onClick={() => onAdd(product, activeVar)}
            >
              <ShoppingBag className="h-3 w-3" />
              {canBuy ? tr("+ Panier", "+ للسلة") : tr("Épuisé", "نفد")}
            </Button>
            <Button asChild size="sm" variant="ghost" className="h-6 px-2 text-[11px]">
              <Link to="/product/$slug" params={{ slug: product.slug }} onClick={onNavigate}>
                {tr("Voir", "عرض")}
                <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {showVariantPills && (
        <div className="mt-2 flex flex-wrap gap-1 border-t pt-1.5">
          {variants.slice(0, 6).map((v) => {
            const label = locale === "ar" ? v.labelAr : v.labelFr;
            const selected = activeVar?.id === v.id;
            const out = v.available <= 0;
            return (
              <button
                key={v.id}
                type="button"
                disabled={out}
                onClick={() => setSelectedId(v.id)}
                className={cn(
                  "rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : out
                      ? "border-border/60 text-muted-foreground/50 line-through"
                      : "border-border bg-muted/40 text-foreground hover:border-primary",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ShoppingAssistant() {
  const { tr, locale } = useI18n();
  const cart = useCart();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const statusQuery = useQuery({
    queryKey: ["public", "assistant-status"],
    queryFn: () => getAssistantStatus(),
    staleTime: 5 * 60_000,
  });

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries, sending, open]);

  const starters = useMemo(
    () => getContextualStarters(pathname, cart.count, locale),
    [pathname, cart.count, locale],
  );

  if (statusQuery.data && !statusQuery.data.enabled) return null;

  const welcomeText = pathname.startsWith("/product/")
    ? tr(
        "Bonjour ! Je vois la fiche que vous consultez. Demandez-moi les tailles disponibles, des alternatives similaires ou les frais de livraison vers votre gouvernorat.",
        "مرحباً! أرى المنتج الذي تتصفحه الآن. اسألني عن المقاسات المتوفرة أو بدائل مشابهة أو رسوم التوصيل لولايتك.",
      )
    : tr(
        "Bonjour ! Je suis le conseiller IA de Maison Noura (FR / AR / Derja). Demandez-moi un produit, un budget cadeau, les frais de livraison ou le suivi de votre commande.",
        "مرحباً! أنا مستشار التسوق الذكي في دار نورة. اسألني عن أي منتج، فكرة هدية حسب ميزانيتك، رسوم التوصيل أو تتبع طلبيتك.",
      );

  async function sendText(raw: string) {
    const text = raw.trim();
    if (!text || sending) return;

    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    const nextHistory = [...entries, userMsg];
    setEntries(nextHistory);
    setInput("");
    setSending(true);

    const subtotalTnd = cart.items.reduce((s, i) => s + i.unitPrice * i.qty, 0);

    try {
      const res = await sendAssistantMessage({
        data: {
          locale,
          currentPath: pathname,
          cartSummary:
            cart.items.length > 0
              ? {
                  itemCount: cart.count,
                  subtotalTnd: Math.round(subtotalTnd * 1000) / 1000,
                  items: cart.items.slice(0, 10).map((i) => ({
                    slug: i.slug,
                    name: i.name_fr,
                    variant: i.label_fr,
                    qty: i.qty,
                    unitPrice: i.unitPrice,
                  })),
                }
              : null,
          messages: nextHistory.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        },
      });

      if (!res.ok) {
        setEntries((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: res.error,
          },
        ]);
        return;
      }

      setEntries((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          replyId: res.replyId,
          role: "assistant",
          content: res.reply,
          products: res.products,
          orders: res.orders,
          quickReplies: res.quickReplies,
        },
      ]);
    } catch {
      setEntries((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: tr(
            "Désolé, une erreur momentanée s'est produite. Réessayez dans un instant.",
            "عذراً، حدث خطأ مؤقت. حاول مجدداً بعد لحظة.",
          ),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendText(input);
  }

  function handleAddToCart(p: AssistantProductCard, variant: AssistantVariantOption | null) {
    const variantId = variant?.id ?? p.defaultVariantId;
    if (!variantId) return;
    if (variant ? variant.available <= 0 : !p.in_stock) return;

    const basePrice = variant ? variant.price : p.price;
    const promo = variant ? variant.promo_price : p.promo_price;
    const unitPrice = promo != null && promo < basePrice ? promo : basePrice;
    const labelFr = variant?.labelFr ?? p.variantLabelFr;
    const labelAr = variant?.labelAr ?? p.variantLabelAr;

    cart.add(
      {
        variantId,
        productId: p.id,
        slug: p.slug,
        name_fr: p.name_fr,
        name_ar: p.name_ar,
        label_fr: labelFr,
        label_ar: labelAr,
        image: p.image,
        unitPrice,
      },
      1,
    );
    toast.success(
      tr(
        `${p.name_fr}${labelFr !== "Standard" ? ` (${labelFr})` : ""} ajouté au panier`,
        `تمت إضافة ${p.name_ar || p.name_fr} إلى السلة`,
      ),
    );
  }

  function handleFeedback(entryId: string, replyId: string | undefined, rating: "up" | "down") {
    setEntries((prev) => prev.map((m) => (m.id === entryId ? { ...m, feedback: rating } : m)));
    void submitAiFeedback({
      data: {
        feature: "shopping_assistant",
        surface: "storefront",
        rating,
        referenceId: replyId ?? entryId,
        metadata: { pathname, locale },
      },
    });
  }

  return (
    <div className="fixed bottom-20 end-5 z-50 flex flex-col items-end gap-3 lg:bottom-5">
      {open && (
        <div
          role="dialog"
          aria-label={tr("Assistant Shopping IA", "مساعد التسوق الذكي")}
          className="flex h-[min(580px,calc(100vh-6rem))] w-[min(410px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-primary-foreground/15">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold leading-tight">
                  {tr("Assistant Maison Noura", "مساعد دار نورة")}
                </p>
                <p className="text-[11px] opacity-85">
                  {tr(
                    "FR · AR · Derja · Catalogue & suivi en direct",
                    "الكتالوج المباشر والتوصيل والتتبع",
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEntries([])}
                  aria-label={tr("Nouvelle conversation", "محادثة جديدة")}
                  className="rounded-lg p-1.5 opacity-80 transition hover:bg-primary-foreground/15 hover:opacity-100"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={tr("Fermer", "إغلاق")}
                className="rounded-lg p-1.5 opacity-80 transition hover:bg-primary-foreground/15 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3.5 text-sm">
            {/* Initial contextual greeting */}
            <div className="flex items-start gap-2">
              <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="space-y-2.5 rounded-2xl rounded-ts-sm bg-muted/70 px-3.5 py-2.5 text-foreground">
                <p className="leading-relaxed">{welcomeText}</p>
                {entries.length === 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {starters.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => sendText(s)}
                        className="rounded-full border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition hover:border-primary hover:text-primary"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {entries.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col gap-2",
                  msg.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 leading-relaxed",
                    msg.role === "user"
                      ? "rounded-te-sm bg-primary text-primary-foreground"
                      : "rounded-ts-sm bg-muted/70 text-foreground",
                  )}
                >
                  {msg.content}
                </div>

                {/* Live Product Cards with Real Variant Selectors */}
                {msg.products && msg.products.length > 0 && (
                  <div className="w-full space-y-2">
                    {msg.products.map((p) => (
                      <AssistantProductRow
                        key={p.id}
                        product={p}
                        locale={locale}
                        onNavigate={() => setOpen(false)}
                        onAdd={handleAddToCart}
                      />
                    ))}
                  </div>
                )}

                {/* Live Order Status Cards */}
                {msg.orders && msg.orders.length > 0 && (
                  <div className="w-full space-y-2">
                    {msg.orders.map((o) => (
                      <div
                        key={o.order_number}
                        className="rounded-xl border bg-background p-2.5 text-xs shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-mono font-semibold">
                            <Package className="h-3.5 w-3.5 text-primary" />
                            {o.order_number}
                          </span>
                          <OrderStatusBadge status={o.status as OrderStatus} />
                        </div>
                        {o.items_summary && (
                          <p className="mt-1 line-clamp-1 text-muted-foreground">
                            {o.items_summary}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center justify-between">
                          <span className="font-semibold text-primary">
                            {formatTND(o.total)}
                            {o.city ? ` · ${o.city}` : ""}
                          </span>
                          <Link
                            to={o.source === "my_orders" ? "/my-orders" : "/track-order"}
                            onClick={() => setOpen(false)}
                            className="font-medium text-primary hover:underline"
                          >
                            {tr("Voir le détail →", "عرض التفاصيل ←")}
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quiet micro-feedback + follow-up suggestions */}
                {msg.role === "assistant" && (
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(msg.quickReplies ?? []).map((qr) => (
                        <button
                          key={qr}
                          type="button"
                          disabled={sending}
                          onClick={() => sendText(qr)}
                          className="rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary hover:text-primary"
                        >
                          {qr}
                        </button>
                      ))}
                    </div>
                    {msg.replyId && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!!msg.feedback}
                          onClick={() => handleFeedback(msg.id, msg.replyId, "up")}
                          aria-label={tr("Réponse utile", "إجابة مفيدة")}
                          className={cn(
                            "rounded p-1 text-muted-foreground/60 transition hover:text-emerald-600",
                            msg.feedback === "up" && "text-emerald-600",
                          )}
                        >
                          <ThumbsUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!!msg.feedback}
                          onClick={() => handleFeedback(msg.id, msg.replyId, "down")}
                          aria-label={tr("Réponse à améliorer", "إجابة غير مفيدة")}
                          className={cn(
                            "rounded p-1 text-muted-foreground/60 transition hover:text-rose-600",
                            msg.feedback === "down" && "text-rose-600",
                          )}
                        >
                          <ThumbsDown className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                {tr(
                  "L'assistant vérifie le catalogue en direct…",
                  "المساعد يتحقق من الكتالوج مباشرة…",
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t bg-background p-2.5"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              maxLength={600}
              placeholder={tr("Posez votre question (FR / AR / Derja)…", "اطرح سؤالك هنا…")}
              className="h-9 text-sm"
            />
            <Button
              type="submit"
              size="icon"
              disabled={sending || !input.trim()}
              aria-label={tr("Envoyer", "إرسال")}
              className="h-9 w-9 shrink-0"
            >
              <Send className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </form>
        </div>
      )}

      <Button
        type="button"
        size="lg"
        onClick={() => setOpen((v) => !v)}
        className="h-12 gap-2 rounded-full px-4 shadow-lg"
        aria-label={open ? tr("Fermer l'assistant", "إغلاق المساعد") : undefined}
      >
        {open ? (
          <X className="h-5 w-5" />
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            <span className="text-sm font-semibold">{tr("Assistant IA", "المساعد الذكي")}</span>
            <Badge
              variant="secondary"
              className="hidden bg-primary-foreground/20 text-[10px] text-primary-foreground sm:inline-flex"
            >
              FR/AR
            </Badge>
          </>
        )}
      </Button>
    </div>
  );
}
