import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Minus, Plus, RotateCcw, Search } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type OrderItemLite = {
  id: string;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  unit_price: number;
};

type ExistingReturnLite = {
  id: string;
  status: string;
  return_items: { order_item_id: string; quantity: number }[];
};

type DeliveredOrderOption = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  total: number;
  created_at: string;
  order_items: OrderItemLite[];
  returns: ExistingReturnLite[];
};

const PRESET_REASONS: [string, string][] = [
  ["Produit endommagé / défectueux", "منتج تالف أو معيب"],
  ["Taille ou modèle ne convient pas", "المقاس أو الموديل غير مناسب"],
  ["Article non conforme à la commande", "المنتج غير مطابق للطلب"],
  ["Retour client (changement d'avis)", "إرجاع الحريف (تغيير الرأي)"],
];

export function CreateReturnDialog({
  open,
  onOpenChange,
  orderId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orderId?: string;
}) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string>(orderId ?? "");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [initialStatus, setInitialStatus] = useState<"approved" | "received">("approved");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (open) {
      setSelectedOrderId(orderId ?? "");
      setQuantities({});
      setInitialStatus("approved");
      setReason("");
      setDescription("");
      setSearch("");
    }
  }, [open, orderId]);

  const ordersQ = useQuery({
    queryKey: ["admin", "returnable-orders", orderId ?? "all"],
    enabled: open,
    queryFn: async () => {
      let query = supabase
        .from("orders")
        .select(
          `id, reference, customer_name, phone, total, created_at,
           order_items(id, product_name, variant_label, quantity, unit_price),
           returns!returns_order_id_fkey(id, status, return_items(order_item_id, quantity))`,
        )
        .eq("status", "delivered")
        .order("created_at", { ascending: false })
        .limit(100);
      if (orderId) query = query.eq("id", orderId);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as DeliveredOrderOption[];
    },
  });

  const orderWithRemaining = useMemo(() => {
    return (ordersQ.data ?? [])
      .map((ord) => {
        const returnedByItem = new Map<string, number>();
        for (const ret of ord.returns ?? []) {
          if (ret.status === "rejected") continue;
          for (const ri of ret.return_items ?? []) {
            returnedByItem.set(
              ri.order_item_id,
              (returnedByItem.get(ri.order_item_id) ?? 0) + Number(ri.quantity || 0),
            );
          }
        }
        const items = (ord.order_items ?? [])
          .map((it) => ({
            ...it,
            remainingQty: Math.max(0, it.quantity - (returnedByItem.get(it.id) ?? 0)),
          }))
          .filter((it) => it.remainingQty > 0);
        return { ...ord, returnableItems: items };
      })
      .filter((ord) => ord.returnableItems.length > 0);
  }, [ordersQ.data]);

  const activeOrder = useMemo(
    () => orderWithRemaining.find((o) => o.id === selectedOrderId) ?? null,
    [orderWithRemaining, selectedOrderId],
  );

  // Initialize item quantities when an order is selected
  useEffect(() => {
    if (!activeOrder) return;
    setQuantities((prev) => {
      const hasAny = activeOrder.returnableItems.some((it) => (prev[it.id] ?? 0) > 0);
      if (hasAny) return prev;
      return Object.fromEntries(activeOrder.returnableItems.map((it) => [it.id, it.remainingQty]));
    });
  }, [activeOrder]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orderWithRemaining;
    return orderWithRemaining.filter((o) =>
      `${o.reference} ${o.customer_name} ${o.phone}`.toLowerCase().includes(q),
    );
  }, [orderWithRemaining, search]);

  const selectedItems = useMemo(() => {
    if (!activeOrder) return [];
    return activeOrder.returnableItems
      .map((it) => ({
        order_item_id: it.id,
        quantity: Math.min(it.remainingQty, Math.max(0, quantities[it.id] ?? 0)),
      }))
      .filter((x) => x.quantity > 0);
  }, [activeOrder, quantities]);

  const createMut = useMutation({
    mutationFn: async () => {
      if (!activeOrder)
        throw new Error(tr("Sélectionnez une commande livrée.", "اختر طلباً مسلّماً."));
      if (selectedItems.length === 0)
        throw new Error(
          tr("Sélectionnez au moins un article à retourner.", "اختر منتجاً واحداً على الأقل."),
        );
      if (reason.trim().length < 2)
        throw new Error(tr("Indiquez le motif du retour.", "أدخل سبب الإرجاع."));

      const trimmedDesc = description.trim();
      const { data, error } = await supabase.rpc("admin_create_return", {
        _order_id: activeOrder.id,
        _items: selectedItems,
        _reason: reason.trim(),
        ...(trimmedDesc ? { _description: trimmedDesc } : {}),
        _initial_status: initialStatus,
      });
      if (error) throw error;
      return data as { return_id: string; reference: string; status: string };
    },
    onSuccess: (res) => {
      toast.success(
        tr(`Retour ${res.reference} créé (${res.status})`, `تم إنشاء الإرجاع ${res.reference}`),
      );
      qc.invalidateQueries({ queryKey: ["admin", "returns"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      if (activeOrder) {
        qc.invalidateQueries({ queryKey: ["admin", "order", activeOrder.id] });
        qc.invalidateQueries({ queryKey: ["admin", "order", activeOrder.id, "returns"] });
      }
      onOpenChange(false);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-primary" />
            {tr("Créer un retour client", "إنشاء إرجاع حريف")}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!orderId && (
            <div className="space-y-2">
              <Label>{tr("1. Commande livrée *", "1. الطلب المسلّم *")}</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr(
                    "Rechercher par réf, client ou tél…",
                    "بحث بالمرجع أو الاسم أو الهاتف…",
                  )}
                  className="ps-9"
                />
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border p-2">
                {ordersQ.isLoading ? (
                  <p className="p-2 text-xs text-muted-foreground">
                    {tr("Chargement…", "جارٍ التحميل…")}
                  </p>
                ) : filteredOrders.length === 0 ? (
                  <p className="p-2 text-xs text-muted-foreground">
                    {tr(
                      "Aucune commande livrée avec articles retournables.",
                      "لا توجد طلبات مسلّمة قابلة للإرجاع.",
                    )}
                  </p>
                ) : (
                  filteredOrders.map((ord) => (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(ord.id);
                        setQuantities(
                          Object.fromEntries(
                            ord.returnableItems.map((it) => [it.id, it.remainingQty]),
                          ),
                        );
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-xs transition ${
                        selectedOrderId === ord.id
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-muted"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold">{ord.reference}</p>
                        <p className="truncate opacity-80">
                          {ord.customer_name} · {formatDate(ord.created_at, locale)}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold">{formatTND(ord.total, locale)}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {activeOrder ? (
            <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {tr("Articles à retourner", "المنتجات المراد إرجاعها")} ({activeOrder.reference})
                </span>
                <span className="text-muted-foreground">{activeOrder.customer_name}</span>
              </div>
              <ul className="space-y-2">
                {activeOrder.returnableItems.map((it) => {
                  const qty = quantities[it.id] ?? 0;
                  return (
                    <li
                      key={it.id}
                      className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 text-xs"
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
                            setQuantities((q) => ({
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
                            setQuantities((q) => ({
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
          ) : (
            orderId &&
            !ordersQ.isLoading && (
              <p className="rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">
                {tr(
                  "Tous les articles de cette commande ont déjà été retournés ou la commande n'est pas livrée.",
                  "تم إرجاع كل منتجات هذا الطلب أو لم يتم تسليمه بعد.",
                )}
              </p>
            )
          )}

          <div className="space-y-1.5">
            <Label>{tr("Statut initial", "الحالة الأولية")}</Label>
            <Select
              value={initialStatus}
              onValueChange={(v) => setInitialStatus(v as "approved" | "received")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="approved">
                  {tr("Approuvé (en attente colis)", "موافق عليه")}
                </SelectItem>
                <SelectItem value="received">
                  {tr("Reçu (prêt à traiter / restocker)", "مستلم (جاهز للمعالجة)")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>{tr("Motif du retour *", "سبب الإرجاع *")}</Label>
            <div className="flex flex-wrap gap-1.5 pb-1">
              {PRESET_REASONS.map(([frLabel, arLabel]) => {
                const label = tr(frLabel, arLabel);
                return (
                  <button
                    key={frLabel}
                    type="button"
                    onClick={() => setReason(label)}
                    className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-[11px] hover:border-primary hover:text-primary"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
              placeholder={tr("Ex. Produit défectueux, erreur de taille…", "مثال: منتج تالف…")}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{tr("Détails / notes (facultatif)", "تفاصيل / ملاحظات (اختياري)")}</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              rows={2}
              placeholder={tr("Précisions sur l'état du colis ou la demande…", "تفاصيل إضافية…")}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tr("Annuler", "إلغاء")}
          </Button>
          <Button
            disabled={
              createMut.isPending ||
              !activeOrder ||
              selectedItems.length === 0 ||
              reason.trim().length < 2
            }
            onClick={() => createMut.mutate()}
          >
            {createMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {tr("Créer le retour", "إنشاء الإرجاع")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
