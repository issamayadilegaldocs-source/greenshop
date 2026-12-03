import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  Printer,
  ScanBarcode,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/admin/AdminShell";
import { CashRegisterPanel } from "@/components/admin/pos/CashRegisterPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  computePosCrossSell,
  findPosOutOfStockAlternatives,
  type PosCatalogItem,
} from "@/lib/ai/pos-reactive";
import { roundTnd } from "@/lib/erp/landed-cost";
import { openPrintableWindow } from "@/lib/ops/tunisia-ops";
import {
  computePosChange,
  executePosSaleRpc,
  fetchWarehouseTransfers,
} from "@/lib/ops/warehouse-pos-api";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/pos")({
  head: () => ({
    meta: [
      { title: "Caisse Point de Vente (POS) — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PosPage,
});

type PosVariant = PosCatalogItem;

type PosCartLine = PosVariant & { qty: number };

function PosPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  const [scan, setScan] = useState("");
  const [oosTarget, setOosTarget] = useState<PosVariant | null>(null);
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [customerName, setCustomerName] = useState("Client Comptoir");
  const [phone, setPhone] = useState("");
  const [payMethod, setPayMethod] = useState<"pos_cash" | "pos_card">("pos_cash");
  const [tendered, setTendered] = useState("");
  const [lastReceipt, setLastReceipt] = useState<{
    reference: string;
    total: number;
    items: PosCartLine[];
    payment: string;
  } | null>(null);

  const catalogQ = useQuery({
    queryKey: ["pos", "variants"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_variants")
        .select(
          "id, sku, price, promo_price, products(name_fr, category_id, categories(name_fr)), inventory(available)",
        )
        .eq("is_active", true)
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((v) => {
        const prod = Array.isArray(v.products) ? v.products[0] : v.products;
        const cat = prod?.categories
          ? Array.isArray(prod.categories)
            ? prod.categories[0]
            : prod.categories
          : null;
        const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
        return {
          id: v.id,
          sku: v.sku,
          price: Number(v.price),
          promo_price: v.promo_price != null ? Number(v.promo_price) : null,
          product_name: prod?.name_fr ?? v.sku,
          category_id: prod?.category_id ?? null,
          category_name: cat?.name_fr ?? null,
          available: Number(inv?.available ?? 0),
        } as PosVariant;
      });
    },
  });

  const transfersQ = useQuery({
    queryKey: ["pos", "warehouse-transfers"],
    queryFn: fetchWarehouseTransfers,
    staleTime: 60_000,
  });

  function addItem(v: PosVariant) {
    if (v.available <= 0) {
      setOosTarget(v);
      toast.error(
        tr(
          "Stock épuisé — substituts disponibles affichés.",
          "نفد المخزون — تم عرض البدائل المتوفرة.",
        ),
      );
      return;
    }
    setOosTarget(null);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.id === v.id);
      if (idx >= 0) {
        const cur = prev[idx]!;
        if (cur.qty >= v.available) {
          toast.error(tr("Stock maximum atteint.", "الحد الأقصى للمخزون."));
          return prev;
        }
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      return [...prev, { ...v, qty: 1 }];
    });
  }

  const totalTnd = roundTnd(cart.reduce((s, l) => s + (l.promo_price ?? l.price) * l.qty, 0));
  const changeDue = computePosChange(totalTnd, Number(tendered || 0));

  const checkoutMut = useMutation({
    mutationFn: () =>
      executePosSaleRpc({
        customer_name: customerName,
        phone: phone || "00000000",
        city: "Tunis",
        payment_method: payMethod,
        items: cart.map((c) => ({ variant_id: c.id, quantity: c.qty })),
      }),
    onSuccess: (res) => {
      setLastReceipt({
        reference: res.reference,
        total: Number(res.total),
        items: [...cart],
        payment: payMethod === "pos_cash" ? tr("Espèces", "نقداً") : tr("TPE Carte", "بطاقة TPE"),
      });
      setCart([]);
      setTendered("");
      toast.success(
        tr(
          `Vente POS ${res.reference} encaissée (${formatTND(res.total, locale)}) — Stock & P&L synchronisés !`,
          `تم تسجيل البيع ${res.reference} بنجاح`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["pos"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function printReceipt80mm() {
    if (!lastReceipt) return;
    const rows = lastReceipt.items
      .map(
        (i) =>
          `<div style="display:flex;justify-content:space-between"><span>${i.qty}x ${i.product_name.slice(0, 22)}</span><span>${((i.promo_price ?? i.price) * i.qty).toFixed(3)}</span></div>`,
      )
      .join("");
    openPrintableWindow(`<!doctype html><html><head><meta charset="utf-8"><title>Ticket ${lastReceipt.reference}</title>
      <style>@page{size:80mm auto;margin:4mm}body{font-family:monospace;font-size:12px;width:72mm;margin:auto;padding:6px}.c{text-align:center}.ln{border-top:1px dashed #000;margin:8px 0}</style></head>
      <body>
        <div class="c"><strong>MAISON NOURA</strong><br>Ticket de caisse POS<br>${lastReceipt.reference}<br>${new Date().toLocaleString("fr-TN")}</div>
        <div class="ln"></div>${rows}<div class="ln"></div>
        <div style="display:flex;justify-content:space-between;font-size:15px"><strong>TOTAL TTC</strong><strong>${lastReceipt.total.toFixed(3)} DT</strong></div>
        <div style="margin-top:4px">Paiement : ${lastReceipt.payment}</div>
        <div class="ln"></div><div class="c">Merci pour votre visite !</div>
      </body></html>`);
  }

  const filtered = (catalogQ.data ?? []).filter((v) => {
    const q = scan.trim().toLowerCase();
    if (!q) return true;
    return v.sku.toLowerCase().includes(q) || v.product_name.toLowerCase().includes(q);
  });

  const activeOosItem = useMemo(() => {
    if (oosTarget) return oosTarget;
    if (scan.trim().length >= 2 && filtered.length === 1 && filtered[0]!.available <= 0) {
      return filtered[0]!;
    }
    return null;
  }, [oosTarget, scan, filtered]);

  const oosAlternatives = useMemo(
    () =>
      activeOosItem ? findPosOutOfStockAlternatives(activeOosItem, catalogQ.data ?? [], 2) : [],
    [activeOosItem, catalogQ.data],
  );

  const oosTransferHint = useMemo(() => {
    if (!activeOosItem) return null;
    return (
      (transfersQ.data ?? []).find(
        (t) => t.variant_id === activeOosItem.id || t.sku === activeOosItem.sku,
      ) ?? null
    );
  }, [activeOosItem, transfersQ.data]);

  const crossSellSuggestions = useMemo(
    () => computePosCrossSell(cart, catalogQ.data ?? [], 2),
    [cart, catalogQ.data],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Store}
        title={tr("Caisse Point de Vente (POS)", "نقطة البيع السريع (POS)")}
        description={tr(
          "Encaissement magasin instantané en TND avec scan code-barres, synchronisation temps réel du stock et du P&L.",
          "نقطة بيع فورية بالدينار التونسي مع مسح الباركود ومزامنة المخزون والمالية.",
        )}
      />

      <CashRegisterPanel />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Product Grid + Barcode Scan */}
        <div className="space-y-4 lg:col-span-2">
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              const exact = (catalogQ.data ?? []).find(
                (v) => v.sku.toLowerCase() === scan.trim().toLowerCase(),
              );
              if (exact) {
                addItem(exact);
                setScan("");
              }
            }}
          >
            <ScanBarcode className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
            <Input
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              placeholder={tr(
                "Scanner code-barres / SKU ou rechercher un produit…",
                "مسح الباركود أو البحث عن منتج…",
              )}
              className="h-11 border-primary/40 ps-10"
            />
          </form>

          {activeOosItem && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  {tr(
                    `Rupture sur « ${activeOosItem.product_name} » (${activeOosItem.sku}) — Substituts en stock :`,
                    `نفاد مخزون « ${activeOosItem.product_name} » — بدائل متوفرة فوراً:`,
                  )}
                </p>
                {oosTransferHint && (
                  <Badge variant="outline" className="text-[10px]">
                    {tr(
                      `Dernier transfert dépôt : ${oosTransferHint.quantity} u.`,
                      `آخر تحويل مستودع: ${oosTransferHint.quantity} ق`,
                    )}
                  </Badge>
                )}
              </div>
              {oosAlternatives.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {oosAlternatives.map((alt) => (
                    <div
                      key={alt.id}
                      className="flex items-center justify-between gap-2 rounded-lg border bg-background p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{alt.product_name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatTND(alt.promo_price ?? alt.price, locale)} · {alt.available}{" "}
                          {tr("dispo", "متوفر")}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => {
                          addItem(alt);
                          setScan("");
                        }}
                      >
                        <Plus className="h-3 w-3" /> {tr("Ajouter", "إضافة")}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, 30).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => addItem(v)}
                className={`flex flex-col justify-between rounded-xl border bg-card p-3.5 text-start transition hover:border-primary ${
                  v.available <= 0 ? "border-dashed opacity-65" : ""
                }`}
              >
                <div>
                  <p className="line-clamp-2 text-sm font-semibold">{v.product_name}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{v.sku}</p>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="font-bold text-primary">
                    {formatTND(v.promo_price ?? v.price, locale)}
                  </span>
                  <Badge
                    variant={v.available > 3 ? "secondary" : "destructive"}
                    className="text-[10px]"
                  >
                    {v.available} {tr("dispo", "متوفر")}
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: POS Cart & Checkout */}
        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShoppingCart className="h-4 w-4 text-primary" />
              {tr("Ticket en cours", "الفاتورة الجارية")} ({cart.reduce((s, c) => s + c.qty, 0)})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {tr(
                  "Scannez ou cliquez un produit pour commencer.",
                  "امسح أو انقر على منتج للبدء.",
                )}
              </p>
            ) : (
              <div className="divide-y text-xs">
                {cart.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.product_name}</p>
                      <p className="text-muted-foreground">
                        {formatTND(c.promo_price ?? c.price, locale)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-6 w-6"
                        onClick={() =>
                          setCart((arr) =>
                            arr
                              .map((x) => (x.id === c.id ? { ...x, qty: x.qty - 1 } : x))
                              .filter((x) => x.qty > 0),
                          )
                        }
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-6 text-center font-bold">{c.qty}</span>
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-6 w-6"
                        onClick={() => addItem(c)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        onClick={() => setCart((arr) => arr.filter((x) => x.id !== c.id))}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {crossSellSuggestions.length > 0 && (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-2.5 space-y-2">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  {tr("Suggestion vendeur (< 1 ms)", "اقتراح تكميلي فوري")}
                </p>
                <div className="space-y-1.5">
                  {crossSellSuggestions.map(({ item, reasonFr, reasonAr }) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{item.product_name}</p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {tr(reasonFr, reasonAr)} ·{" "}
                          <span className="font-semibold text-primary">
                            {formatTND(item.promo_price ?? item.price, locale)}
                          </span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-6 w-6 shrink-0"
                        onClick={() => addItem(item)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between text-lg font-bold">
                <span>TOTAL</span>
                <span className="text-primary">{formatTND(totalTnd, locale)}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={payMethod === "pos_cash" ? "default" : "outline"}
                  onClick={() => setPayMethod("pos_cash")}
                >
                  <Banknote className="h-4 w-4" /> {tr("Espèces", "نقداً")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={payMethod === "pos_card" ? "default" : "outline"}
                  onClick={() => setPayMethod("pos_card")}
                >
                  <CreditCard className="h-4 w-4" /> {tr("Carte TPE", "بطاقة")}
                </Button>
              </div>

              {payMethod === "pos_cash" && (
                <div className="space-y-1">
                  <Label className="text-xs">
                    {tr("Espèces reçues (DT)", "المبلغ المستلم (د.ت)")}
                  </Label>
                  <Input
                    type="number"
                    step="0.001"
                    value={tendered}
                    onChange={(e) => setTendered(e.target.value)}
                    placeholder={totalTnd.toFixed(3)}
                  />
                  {Number(tendered) > totalTnd && (
                    <p className="text-xs font-semibold text-emerald-700">
                      {tr("Monnaie à rendre :", "الباقي للحريف:")} {formatTND(changeDue, locale)}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={tr("Client", "الحريف")}
                  className="h-8 text-xs"
                />
                <Input
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={tr("Tél (optionnel)", "الهاتف (اختياري)")}
                  className="h-8 text-xs"
                />
              </div>

              <Button
                className="w-full"
                size="lg"
                disabled={cart.length === 0 || checkoutMut.isPending}
                onClick={() => checkoutMut.mutate()}
              >
                {checkoutMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Encaisser & Valider la vente", "تحصيل وتأكيد البيع")}
              </Button>

              {lastReceipt && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={printReceipt80mm}
                >
                  <Printer className="h-4 w-4" />
                  {tr(
                    `Imprimer ticket ${lastReceipt.reference}`,
                    `طباعة التذكرة ${lastReceipt.reference}`,
                  )}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
