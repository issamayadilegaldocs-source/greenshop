import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  Mail,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { checkPromoCode } from "@/lib/shop.functions";
import { sendOrderEmailAction } from "@/lib/email/email.functions";
import { parsePasteToOrder } from "@/lib/ai/paste-order.functions";
import { submitAiFeedback } from "@/lib/ai/feedback.functions";
import { roundTnd } from "@/lib/erp/landed-cost";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type VariantOption = {
  id: string;
  sku: string;
  price: number;
  promo_price: number | null;
  product_name: string;
  available: number;
};

type DraftLine = VariantOption & { qty: number };

const CHANNELS = [
  { value: "whatsapp", fr: "WhatsApp", ar: "واتساب" },
  { value: "phone", fr: "Téléphone", ar: "هاتف" },
  { value: "instagram", fr: "Instagram DM", ar: "إنستغرام" },
  { value: "messenger", fr: "Messenger", ar: "مسنجر" },
  { value: "admin_manual", fr: "Manuel Admin", ar: "يدوي" },
] as const;

export function DraftOrderDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [channel, setChannel] = useState<string>("whatsapp");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("Tunis");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [instructions, setInstructions] = useState("");
  const [debouncedPromo, setDebouncedPromo] = useState("");
  const [autoConfirm, setAutoConfirm] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState("");
  const [pasteWarnings, setPasteWarnings] = useState<string[]>([]);
  const [pasteSource, setPasteSource] = useState<"openai" | "tunisian_parser" | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<"up" | "down" | null>(null);
  const checkPromo = useServerFn(checkPromoCode);
  const runPasteToOrder = useServerFn(parsePasteToOrder);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedPromo(promoCode.trim().toUpperCase()), 300);
    return () => clearTimeout(t);
  }, [promoCode]);
  const [createdOrder, setCreatedOrder] = useState<{
    order_id: string;
    reference: string;
    total: number;
    customerName: string;
    phone: string;
    city: string;
    email: string;
  } | null>(null);

  const settingsQ = useQuery(storeSettingsQuery());
  const variantsQ = useQuery({
    queryKey: ["admin", "draft-order-variants"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_variants")
        .select("id, sku, price, promo_price, products(name_fr), inventory(available)")
        .eq("is_active", true)
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((v) => {
        const prod = Array.isArray(v.products) ? v.products[0] : v.products;
        const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
        return {
          id: v.id,
          sku: v.sku,
          price: Number(v.price),
          promo_price: v.promo_price != null ? Number(v.promo_price) : null,
          product_name: prod?.name_fr ?? v.sku,
          available: Number(inv?.available ?? 0),
        } as VariantOption;
      });
    },
  });

  const cities = settingsQ.data?.delivery_cities ?? ["Tunis", "Ariana", "Sousse", "Sfax"];
  const deliveryFeeBase = Number(settingsQ.data?.delivery_fee ?? 8);
  const freeThreshold =
    settingsQ.data?.free_delivery_threshold == null
      ? null
      : Number(settingsQ.data.free_delivery_threshold);

  const filteredVariants = (variantsQ.data ?? []).filter((v) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return v.product_name.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q);
  });

  function addVariant(v: VariantOption) {
    if (v.available <= 0) {
      toast.error(tr("Stock épuisé pour cette variante", "نفد المخزون"));
      return;
    }
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.id === v.id);
      if (idx >= 0) {
        const cur = prev[idx]!;
        if (cur.qty >= v.available) {
          toast.error(tr("Stock maximum atteint", "الحد الأقصى للمخزون"));
          return prev;
        }
        return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
      }
      return [...prev, { ...v, qty: 1 }];
    });
  }

  function setQty(id: string, delta: number) {
    setLines((prev) =>
      prev
        .map((l) =>
          l.id === id ? { ...l, qty: Math.min(l.available, Math.max(0, l.qty + delta)) } : l,
        )
        .filter((l) => l.qty > 0),
    );
  }

  const subtotal = roundTnd(lines.reduce((s, l) => s + (l.promo_price ?? l.price) * l.qty, 0));

  const promoQ = useQuery({
    queryKey: ["admin", "draft-promo", debouncedPromo, subtotal],
    enabled: open && debouncedPromo.length >= 2 && subtotal > 0,
    queryFn: () => checkPromo({ data: { code: debouncedPromo, subtotal } }),
    staleTime: 10_000,
  });

  const promoDiscount = promoQ.data?.valid ? promoQ.data.discount : 0;
  const afterDiscount = Math.max(0, roundTnd(subtotal - promoDiscount));
  const estDelivery =
    subtotal === 0 || (freeThreshold != null && afterDiscount >= freeThreshold)
      ? 0
      : deliveryFeeBase;
  const estTotal = roundTnd(afterDiscount + estDelivery);

  const createMut = useMutation({
    mutationFn: async () => {
      if (!lines.length)
        throw new Error(tr("Ajoutez au moins un produit.", "أضف منتجاً واحداً على الأقل."));
      const channelLabel = CHANNELS.find((c) => c.value === channel)?.fr ?? channel;
      const fullInstructions = `[Canal: ${channelLabel}]${instructions.trim() ? ` ${instructions.trim()}` : ""}`;

      const { data: res, error } = await supabase.rpc("create_order", {
        _customer_name: customerName.trim(),
        _phone: phone.trim(),
        _city: city,
        _address: address.trim(),
        _instructions: fullInstructions,
        _email: email.trim(),
        _items: lines.map((l) => ({ variant_id: l.id, quantity: l.qty })),
        ...(promoCode.trim() ? { _promo_code: promoCode.trim().toUpperCase() } : {}),
        _save_address: false,
        // Only the current checkout signature has this argument: an older overload would make
        // the call ambiguous.
        _loyalty_points: 0,
      });
      if (error) throw error;

      const created = res as { order_id: string; reference: string; total: number };
      if (autoConfirm && created.order_id) {
        const { error: confirmErr } = await supabase.rpc("update_order_status", {
          _order_id: created.order_id,
          _status: "confirmed",
          _note: `Commande créée depuis l'admin (${channelLabel})`,
        });
        if (confirmErr) {
          toast.warning(
            tr(
              `Commande créée mais confirmation auto impossible : ${dbErrorMessage(confirmErr)}`,
              `تم إنشاء الطلبية لكن تعذر التأكيد التلقائي: ${dbErrorMessage(confirmErr)}`,
            ),
          );
        }
      }

      if (sendEmail && email.trim() && created.order_id) {
        try {
          await sendOrderEmailAction({
            data: {
              orderId: created.order_id,
              kind: "confirmation",
              recipientEmail: email.trim(),
              locale,
            },
          });
        } catch {
          // Email delivery is non-blocking; order itself succeeded.
        }
      }

      return created;
    },
    onSuccess: (res) => {
      setCreatedOrder({
        order_id: res.order_id,
        reference: res.reference,
        total: Number(res.total),
        customerName: customerName.trim(),
        phone: phone.trim(),
        city,
        email: email.trim(),
      });
      toast.success(
        tr(
          `Commande ${res.reference} créée avec succès !`,
          `تم إنشاء الطلبية ${res.reference} بنجاح!`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "draft-order-variants"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const pasteMut = useMutation({
    mutationFn: () => runPasteToOrder({ data: { rawMessage: rawPaste } }),
    onSuccess: (draft) => {
      if (draft.customerName) setCustomerName(draft.customerName);
      if (draft.phone) setPhone(draft.phone);
      if (draft.city && cities.includes(draft.city)) setCity(draft.city);
      if (draft.address) setAddress(draft.address);
      if (draft.email) setEmail(draft.email);
      if (draft.promoCode) setPromoCode(draft.promoCode);
      if (draft.instructions) setInstructions(draft.instructions);

      if (draft.items.length > 0 && variantsQ.data) {
        const byId = new Map(variantsQ.data.map((v) => [v.id, v]));
        const nextLines: DraftLine[] = [];
        for (const item of draft.items) {
          const found = byId.get(item.variantId);
          if (found && found.available > 0) {
            nextLines.push({ ...found, qty: Math.min(item.qty, found.available) });
          }
        }
        if (nextLines.length > 0) setLines(nextLines);
      }

      setPasteWarnings(draft.warnings);
      setPasteSource(draft.source);
      setPasteFeedback(null);
      toast.success(
        tr(
          `Message analysé (${draft.items.length} article(s) associé(s)). Vérifiez avant de créer.`,
          `تم تحليل الرسالة (${draft.items.length} منتج مطابق). يرجى المراجعة قبل الإنشاء.`,
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function resetForm() {
    setLines([]);
    setCustomerName("");
    setPhone("");
    setAddress("");
    setEmail("");
    setPromoCode("");
    setDebouncedPromo("");
    setInstructions("");
    setRawPaste("");
    setPasteWarnings([]);
    setPasteSource(null);
    setPasteFeedback(null);
    setPasteOpen(false);
    setCreatedOrder(null);
  }

  const whatsappSummaryUrl = createdOrder
    ? `https://wa.me/216${createdOrder.phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent(
        `Bonjour ${createdOrder.customerName}, votre commande Maison Noura ${createdOrder.reference} (${formatTND(createdOrder.total)}) est enregistrée pour livraison à ${createdOrder.city}. Suivi : https://greenshop-drab.vercel.app/track-order`,
      )}`
    : "";

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) resetForm();
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-primary" />
            {tr(
              "Nouvelle commande (WhatsApp / Téléphone / DM)",
              "طلبية جديدة (واتساب / هاتف / إنستغرام)",
            )}
          </DialogTitle>
        </DialogHeader>

        {createdOrder ? (
          <div className="space-y-5 py-4 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" />
            </span>
            <div>
              <p className="text-lg font-bold">{createdOrder.reference}</p>
              <p className="text-sm text-muted-foreground">
                {createdOrder.customerName} · {createdOrder.city} ·{" "}
                <strong className="text-primary">{formatTND(createdOrder.total)}</strong>
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
                <a href={whatsappSummaryUrl} target="_blank" rel="noreferrer">
                  <MessageCircle className="h-4 w-4" />
                  {tr("Envoyer récap WhatsApp", "إرسال الملخص عبر واتساب")}
                </a>
              </Button>
              <Button asChild variant="outline">
                <Link
                  to="/admin/orders/$orderId"
                  params={{ orderId: createdOrder.order_id }}
                  onClick={() => onOpenChange(false)}
                >
                  {tr("Voir la fiche commande", "عرض تفاصيل الطلبية")}
                </Link>
              </Button>
              <Button variant="ghost" onClick={resetForm}>
                {tr("+ Autre commande", "+ طلبية أخرى")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Smart Paste-to-Order AI Panel */}
            <div className="rounded-xl border border-primary/25 bg-primary/[0.03] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" />
                  {tr(
                    "Paste-to-Order IA — Collez un message WhatsApp / IG / Messenger",
                    "استخراج الطلب بالذكاء الاصطناعي من رسالة واتساب / إنستغرام",
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={pasteOpen ? "secondary" : "outline"}
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => setPasteOpen((v) => !v)}
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  {pasteOpen ? tr("Masquer", "إخفاء") : tr("Coller un message", "لصق رسالة")}
                </Button>
              </div>

              {pasteOpen && (
                <div className="mt-3 space-y-2.5">
                  <Textarea
                    rows={3}
                    value={rawPaste}
                    onChange={(e) => setRawPaste(e.target.value)}
                    placeholder={tr(
                      "Ex. : Salem nhab robe fleurie taille M w casque noir l Sousse Hammam Sousse Rue 14 Janvier — Amira Ben Ali 22 456 789",
                      "مثال: سلام نحب فستان صيفي مقاس M لـ سوسة حي سهلول — أميرة بن علي 22456789",
                    )}
                    className="bg-background text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={pasteMut.isPending || rawPaste.trim().length < 5}
                      onClick={() => pasteMut.mutate()}
                      className="h-8 gap-1.5 text-xs"
                    >
                      {pasteMut.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {tr("Analyser & pré-remplir", "تحليل وملء تلقائي")}
                    </Button>
                    {pasteSource && (
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <Badge variant="secondary" className="text-[10px]">
                          {pasteSource === "openai"
                            ? tr("OpenAI structuré", "OpenAI منظم")
                            : tr("Parseur Tunisie local", "محلل تونسي محلي")}
                        </Badge>
                        <button
                          type="button"
                          disabled={!!pasteFeedback}
                          onClick={() => {
                            setPasteFeedback("up");
                            void submitAiFeedback({
                              data: { feature: "paste_to_order", surface: "admin", rating: "up" },
                            });
                          }}
                          className={
                            pasteFeedback === "up" ? "text-emerald-600" : "hover:text-emerald-600"
                          }
                          aria-label={tr("Extraction correcte", "استخراج صحيح")}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!!pasteFeedback}
                          onClick={() => {
                            setPasteFeedback("down");
                            void submitAiFeedback({
                              data: { feature: "paste_to_order", surface: "admin", rating: "down" },
                            });
                          }}
                          className={
                            pasteFeedback === "down" ? "text-rose-600" : "hover:text-rose-600"
                          }
                          aria-label={tr("Extraction imprécise", "استخراج غير دقيق")}
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {pasteWarnings.length > 0 && (
                <div className="mt-2.5 space-y-1 rounded-lg border border-amber-300/60 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    {tr("Points à vérifier avant création :", "نقاط للمراجعة قبل الإنشاء:")}
                  </p>
                  <ul className="list-disc space-y-0.5 ps-5">
                    {pasteWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Left: Products selector */}
              <div className="space-y-3">
                <Label>{tr("1. Sélectionner les articles", "1. اختيار المنتجات")}</Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tr("Nom ou SKU…", "اسم المنتج أو SKU…")}
                    className="ps-9"
                  />
                </div>
                <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border p-2">
                  {filteredVariants.slice(0, 25).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => addVariant(v)}
                      disabled={v.available <= 0}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition hover:bg-muted disabled:opacity-40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{v.product_name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {v.sku} · {tr("Stock", "المخزون")}: {v.available}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-primary">
                        {formatTND(v.promo_price ?? v.price)}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Selected lines */}
                <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {tr("Panier de la commande", "سلة الطلبية")} ({lines.length})
                  </p>
                  {lines.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {tr(
                        "Cliquez sur un produit ci-dessus pour l'ajouter.",
                        "انقر على منتج لإضافته.",
                      )}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {lines.map((l) => (
                        <li key={l.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {l.product_name}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-6 w-6"
                              onClick={() => setQty(l.id, -1)}
                            >
                              <Minus className="h-3 w-3" />
                            </Button>
                            <span className="w-6 text-center font-mono">{l.qty}</span>
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-6 w-6"
                              onClick={() => setQty(l.id, 1)}
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 text-destructive"
                              onClick={() => setQty(l.id, -l.qty)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="border-t pt-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        {tr("Sous-total", "المجموع الفرعي")}
                      </span>
                      <span>{formatTND(subtotal, locale)}</span>
                    </div>
                    {promoDiscount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>
                          {tr("Remise", "الخصم")} ({debouncedPromo})
                        </span>
                        <span>-{formatTND(promoDiscount, locale)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        {tr("Livraison estimée", "التوصيل")}
                      </span>
                      <span>
                        {estDelivery === 0
                          ? tr("Offerte", "مجاني")
                          : formatTND(estDelivery, locale)}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between text-sm font-bold text-primary">
                      <span>{tr("Total estimé", "المجموع")}</span>
                      <span>{formatTND(estTotal, locale)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Customer details */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>{tr("2. Coordonnées client (Tunisie)", "2. بيانات الحريف")}</Label>
                  <Badge variant="secondary">COD TND</Badge>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">{tr("Canal source", "المصدر")}</Label>
                    <Select value={channel} onValueChange={setChannel}>
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CHANNELS.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            {tr(c.fr, c.ar)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{tr("Gouvernorat *", "الولاية *")}</Label>
                    <Select value={city} onValueChange={setCity}>
                      <SelectTrigger className="h-9">
                        <SelectValue />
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
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">{tr("Nom complet *", "الاسم الكامل *")}</Label>
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex. Youssef Gharbi"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">{tr("Téléphone *", "الهاتف *")}</Label>
                    <Input
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+216 20 123 456"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {tr("Code promo / Influenceur", "رمز التخفيض")}
                    </Label>
                    <Input
                      dir="ltr"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      placeholder="EX: NOURA10"
                    />
                    {debouncedPromo.length >= 2 &&
                      subtotal > 0 &&
                      promoQ.data &&
                      !promoQ.data.valid && (
                        <p className="text-[11px] text-destructive">
                          {promoQ.data.error === "promo_min_not_met"
                            ? tr(
                                `Minimum non atteint${promoQ.data.min ? ` (${formatTND(promoQ.data.min, locale)})` : ""}.`,
                                "لم يتم بلوغ الحد الأدنى.",
                              )
                            : tr("Code promo invalide ou expiré.", "رمز غير صالح.")}
                        </p>
                      )}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{tr("Adresse complète *", "العنوان الكامل *")}</Label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={tr("Rue, quartier, immeuble…", "الشارع، الحي…")}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {tr("E-mail (pour confirmation auto)", "البريد الإلكتروني")}
                  </Label>
                  <Input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@email.tn"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {tr("Notes / Instructions livreur", "ملاحظات التوصيل")}
                  </Label>
                  <Textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder={tr("Ex. Appeler 30 min avant…", "مثال: الاتصال قبل التوصيل…")}
                  />
                </div>

                <div className="space-y-2 rounded-xl border p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span>{tr("Marquer immédiatement « Confirmée »", "تأكيد الطلبية مباشرة")}</span>
                    <Switch checked={autoConfirm} onCheckedChange={setAutoConfirm} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-primary" />
                      {tr("Envoyer e-mail de confirmation", "إرسال تأكيد عبر البريد")}
                    </span>
                    <Switch checked={sendEmail} onCheckedChange={setSendEmail} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {!createdOrder && (
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={
                createMut.isPending ||
                lines.length === 0 ||
                customerName.trim().length < 2 ||
                phone.trim().length < 8 ||
                address.trim().length < 5
              }
              onClick={() => createMut.mutate()}
            >
              {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Créer la commande", "إنشاء الطلبية")} ({formatTND(estTotal, locale)})
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
