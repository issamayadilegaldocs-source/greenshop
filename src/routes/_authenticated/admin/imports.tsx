import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Calculator,
  FileScan,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Ship,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { submitAiApproval } from "@/lib/ai/ai-center-api";
import type { LandedCostMarginAlert } from "@/lib/ai/erp-ai";
import {
  analyzeImportLandedCostMargins,
  extractSupplierInvoiceDocument,
} from "@/lib/ai/erp-ai.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { ErpAttachmentsPanel } from "@/components/admin/erp/ErpAttachmentsPanel";
import { useAdminConfirm } from "@/components/admin/ui";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";
import {
  calculateLandedCost,
  roundTnd,
  type AllocationMethod,
  type LandedCostLineInput,
} from "@/lib/erp/landed-cost";
import {
  addExchangeRate,
  addImportExpense,
  applyShipmentLandedCostRpc,
  createImportShipment,
  deleteImportExpense,
  deleteImportShipment,
  fetchExchangeRates,
  fetchImportShipments,
  fetchPurchaseOrders,
  latestRateMap,
  updateImportShipment,
  updateShipmentStatus,
  type CurrencyCode,
  type ImportExpenseRow,
  type ImportShipmentRow,
} from "@/lib/erp/erp-api";
import { fetchCustomsProfiles } from "@/lib/erp/trade-api";
import { estimateShipmentCustoms } from "@/lib/erp/trade-costing";

export const Route = createFileRoute("/_authenticated/admin/imports")({
  head: () => ({
    meta: [
      { title: "Imports & Landed Cost — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ImportsPage,
});

const SHIPMENT_STATUSES: { value: ImportShipmentRow["status"]; fr: string; ar: string }[] = [
  { value: "PREPARING", fr: "Préparation", ar: "قيد التحضير" },
  { value: "SHIPPED", fr: "Expédié", ar: "تم الشحن" },
  { value: "IN_TRANSIT", fr: "En transit", ar: "في الطريق" },
  { value: "CUSTOMS_CLEARANCE", fr: "Dédouanement", ar: "التخليص الجمركي" },
  { value: "ARRIVED", fr: "Arrivé Tunis", ar: "وصل تونس" },
  { value: "COMPLETED", fr: "Clôturé", ar: "مكتمل" },
];

const EXPENSE_TYPES: { value: ImportExpenseRow["expense_type"]; fr: string; ar: string }[] = [
  { value: "shipping", fr: "Fret & transport", ar: "الشحن والنقل" },
  { value: "customs", fr: "Droits de douane", ar: "الجمارك" },
  { value: "insurance", fr: "Assurance", ar: "التأمين" },
  { value: "taxes", fr: "Taxes & frais portuaires", ar: "الضرائب والميناء" },
  { value: "handling", fr: "Manutention & transitaire", ar: "المناولة والعبور" },
  { value: "other", fr: "Autre frais", ar: "مصاريف أخرى" },
];

function ImportsPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingShipId, setEditingShipId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [shipForm, setShipForm] = useState({
    purchase_order_id: "",
    shipping_company: "",
    origin_country: "Chine",
    destination_city: "Tunis",
    transport_method: "sea" as ImportShipmentRow["transport_method"],
    tracking_number: "",
    estimated_arrival: "",
    estimated_expenses_tnd: "",
  });

  const [fxOpen, setFxOpen] = useState(false);
  const [fxForm, setFxForm] = useState({
    currency_code: "USD" as CurrencyCode,
    rate_to_tnd: "3.1200",
    effective_date: new Date().toISOString().slice(0, 10),
    notes: "",
  });

  const [expForm, setExpForm] = useState({
    expense_type: "shipping" as ImportExpenseRow["expense_type"],
    label: "",
    currency: "TND" as CurrencyCode,
    exchange_rate: "1",
    amount_foreign: "",
    estimated_tnd: "",
    variance_note: "",
  });
  const [method, setMethod] = useState<AllocationMethod>("value");
  const [manualShares, setManualShares] = useState<Record<string, string>>({});
  const [marginAlerts, setMarginAlerts] = useState<LandedCostMarginAlert[]>([]);
  const [ocrExpOpen, setOcrExpOpen] = useState(false);
  const [ocrExpText, setOcrExpText] = useState("");

  const shipQ = useQuery({ queryKey: ["erp", "import-shipments"], queryFn: fetchImportShipments });
  const posQ = useQuery({ queryKey: ["erp", "purchase-orders"], queryFn: fetchPurchaseOrders });
  const ratesQ = useQuery({ queryKey: ["erp", "exchange-rates"], queryFn: fetchExchangeRates });
  const rateMap = latestRateMap(ratesQ.data ?? []);

  const addFxMut = useMutation({
    mutationFn: () =>
      addExchangeRate({
        currency_code: fxForm.currency_code,
        rate_to_tnd: Number(fxForm.rate_to_tnd),
        effective_date: fxForm.effective_date,
        notes: fxForm.notes,
      }),
    onSuccess: () => {
      setFxOpen(false);
      toast.success(tr("Taux de change enregistré", "تم تسجيل سعر الصرف"));
      qc.invalidateQueries({ queryKey: ["erp", "exchange-rates"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const activeShipment = (shipQ.data ?? []).find((s) => s.id === activeId) ?? null;

  const createMut = useMutation({
    mutationFn: async () => {
      if (editingShipId) {
        await updateImportShipment(editingShipId, {
          shipping_company: shipForm.shipping_company.trim() || null,
          origin_country: shipForm.origin_country.trim() || "Chine",
          destination_city: shipForm.destination_city.trim() || "Tunis",
          transport_method: shipForm.transport_method,
          tracking_number: shipForm.tracking_number.trim() || null,
          estimated_arrival: shipForm.estimated_arrival || null,
          estimated_expenses_tnd: roundTnd(Number(shipForm.estimated_expenses_tnd || 0)),
        });
        return editingShipId;
      }
      const po = posQ.data?.find((p) => p.id === shipForm.purchase_order_id);
      return createImportShipment({
        purchase_order_id: shipForm.purchase_order_id || null,
        supplier_id: po?.supplier_id ?? null,
        shipping_company: shipForm.shipping_company,
        origin_country: shipForm.origin_country,
        destination_city: shipForm.destination_city,
        transport_method: shipForm.transport_method,
        tracking_number: shipForm.tracking_number,
        estimated_arrival: shipForm.estimated_arrival || null,
        estimated_expenses_tnd: roundTnd(Number(shipForm.estimated_expenses_tnd || 0)),
      });
    },
    onSuccess: (id) => {
      setCreateOpen(false);
      setEditingShipId(null);
      if (!editingShipId) setActiveId(id);
      toast.success(
        editingShipId
          ? tr("Expédition mise à jour", "تم تحديث الشحنة")
          : tr("Expédition d'import créée", "تم إنشاء شحنة الاستيراد"),
      );
      qc.invalidateQueries({ queryKey: ["erp", "import-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const deleteShipMut = useMutation({
    mutationFn: deleteImportShipment,
    onSuccess: (_d, deletedId) => {
      if (activeId === deletedId.id) setActiveId(null);
      toast.success(tr("Expédition supprimée", "تم حذف الشحنة"));
      qc.invalidateQueries({ queryKey: ["erp", "import-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, st }: { id: string; st: ImportShipmentRow["status"] }) =>
      updateShipmentStatus(id, st),
    onSuccess: () => {
      toast.success(tr("Statut d'expédition mis à jour", "تم تحديث حالة الشحنة"));
      qc.invalidateQueries({ queryKey: ["erp", "import-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const addExpMut = useMutation({
    mutationFn: () => {
      if (!activeShipment) throw new Error("Expédition non sélectionnée");
      const rate =
        expForm.currency === "TND" ? 1 : Math.max(0.0001, Number(expForm.exchange_rate || 1));
      const amtForeign = Number(expForm.amount_foreign);
      return addImportExpense({
        shipment_id: activeShipment.id,
        expense_type: expForm.expense_type,
        label: expForm.label || expForm.expense_type,
        currency: expForm.currency,
        exchange_rate: rate,
        amount_foreign: amtForeign,
        amount_tnd: roundTnd(amtForeign * rate),
        estimated_tnd: expForm.estimated_tnd ? Number(expForm.estimated_tnd) : null,
        variance_note: expForm.variance_note,
      });
    },
    onSuccess: () => {
      setExpForm({
        ...expForm,
        label: "",
        amount_foreign: "",
        estimated_tnd: "",
        variance_note: "",
      });
      toast.success(tr("Frais d'import ajouté", "تمت إضافة المصروف"));
      qc.invalidateQueries({ queryKey: ["erp", "import-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delExpMut = useMutation({
    mutationFn: deleteImportExpense,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp", "import-shipments"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const totalExpensesTnd = useMemo(() => {
    const exps = activeShipment?.import_expenses ?? [];
    return roundTnd(exps.reduce((s, e) => s + Number(e.amount_tnd), 0));
  }, [activeShipment]);

  const landedPreview = useMemo(() => {
    const po = activeShipment?.purchase_orders;
    const items = po?.purchase_order_items ?? [];
    if (!po || !items.length) return [];
    const inputs: LandedCostLineInput[] = items.map((i) => ({
      purchase_order_item_id: i.id,
      product_id: i.product_id,
      variant_id: i.variant_id,
      sku: i.sku,
      product_name: i.product_name,
      quantity: i.quantity_ordered,
      unit_cost_foreign: Number(i.unit_cost_foreign),
      po_exchange_rate: Number(po.exchange_rate || 1),
      unit_weight_grams: Number(i.unit_weight_grams ?? 0),
      unit_volume_cm3: Number(i.unit_volume_cm3 ?? 0),
      manual_expense_tnd: Number(manualShares[i.id] ?? 0),
    }));
    return calculateLandedCost(inputs, totalExpensesTnd, method);
  }, [activeShipment, totalExpensesTnd, method, manualShares]);

  // Customs estimate from each product's customs rates (product form → Import / Export).
  const customsProductIds = useMemo(
    () => (activeShipment?.purchase_orders?.purchase_order_items ?? []).map((i) => i.product_id),
    [activeShipment],
  );
  const customsProfilesQ = useQuery({
    queryKey: ["erp", "customs-profiles", customsProductIds],
    queryFn: () => fetchCustomsProfiles(customsProductIds),
    enabled: customsProductIds.length > 0,
  });
  const customsEstimate = useMemo(() => {
    const po = activeShipment?.purchase_orders;
    const items = po?.purchase_order_items ?? [];
    if (!po || !items.length || !customsProfilesQ.data) return null;
    const freightAndInsurance = (activeShipment?.import_expenses ?? [])
      .filter((e) => e.expense_type === "shipping" || e.expense_type === "insurance")
      .reduce((sum, e) => sum + Number(e.amount_tnd), 0);
    return estimateShipmentCustoms(
      items.map((i) => ({
        purchase_order_item_id: i.id,
        product_id: i.product_id,
        variant_id: i.variant_id,
        sku: i.sku,
        product_name: i.product_name,
        quantity: i.quantity_ordered,
        unit_cost_foreign: Number(i.unit_cost_foreign),
        po_exchange_rate: Number(po.exchange_rate || 1),
        unit_weight_grams: Number(i.unit_weight_grams ?? 0),
        unit_volume_cm3: Number(i.unit_volume_cm3 ?? 0),
      })),
      customsProfilesQ.data,
      freightAndInsurance,
    );
  }, [activeShipment, customsProfilesQ.data]);
  const [customsOpen, setCustomsOpen] = useState(false);

  const applyLandedMut = useMutation({
    mutationFn: async () => {
      if (!activeShipment) throw new Error("Aucune expédition");
      const count = await applyShipmentLandedCostRpc(activeShipment.id, method, landedPreview);
      const marginCheck = await analyzeImportLandedCostMargins({
        data: { shipmentId: activeShipment.id, targetMarginPct: 35 },
      }).catch(() => ({ alerts: [] }));
      return { count, alerts: marginCheck.alerts };
    },
    onSuccess: ({ count, alerts }) => {
      setMarginAlerts(alerts);
      toast.success(
        tr(
          `Landed Cost appliqué sur ${count} ligne(s) et coût produit mis à jour en TND !`,
          `تم تطبيق تكلفة الهبوط على ${count} منتج وتحديث التكلفة بالدينار!`,
        ),
      );
      if (alerts.length > 0) {
        toast.warning(
          tr(
            `${alerts.length} produit(s) sous 35% de marge après calcul du Landed Cost.`,
            `${alerts.length} منتج(ات) بهامش أقل من 35% بعد تكلفة الهبوط.`,
          ),
        );
      }
      qc.invalidateQueries({ queryKey: ["erp", "import-shipments"] });
      qc.invalidateQueries({ queryKey: ["erp", "purchase-orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "products"] });
      qc.invalidateQueries({ queryKey: ["admin", "ai-morning-briefing"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const proposePriceMut = useMutation({
    mutationFn: (al: LandedCostMarginAlert) =>
      submitAiApproval({
        action_type: "price_update",
        title: `${tr("Protection marge import", "حماية هامش الاستيراد")} — ${al.productName}`,
        rationale: tr(
          `Landed Cost réel = ${al.landedUnitCostTnd.toFixed(3)} DT → marge actuelle ${al.marginPct}% (< 35%).`,
          `تكلفة الهبوط الفعلية ${al.landedUnitCostTnd.toFixed(3)} د.ت — الهامش ${al.marginPct}%.`,
        ),
        entity_type: "product",
        entity_id: al.productId,
        payload: {
          product_id: al.productId,
          sku: al.sku,
          current_price_tnd: al.sellingPriceTnd,
          suggested_price_tnd: al.suggestedPriceTnd,
          margin_pct: al.marginPct,
        },
      }),
    onSuccess: () =>
      toast.success(
        tr(
          "Proposition prix envoyée dans Centre IA → Approbations.",
          "تم إرسال مقترح السعر للموافقة.",
        ),
      ),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const ocrExpMut = useMutation({
    mutationFn: () => extractSupplierInvoiceDocument({ data: { textContent: ocrExpText } }),
    onSuccess: (res) => {
      if (res.expenses.length > 0) {
        const first = res.expenses[0]!;
        setExpForm({
          expense_type: first.expenseType,
          label: first.label,
          currency: first.currency,
          exchange_rate: String(rateMap[first.currency] ?? 1),
          amount_foreign: String(first.amountForeign),
          estimated_tnd: "",
          variance_note: "",
        });
        toast.success(
          tr(
            `Frais extrait : ${first.label} (${first.amountForeign} ${first.currency})`,
            `تم استخراج المصروف: ${first.label}`,
          ),
        );
      } else {
        toast.info(
          tr("Aucun frais de transport/douane détecté.", "لم يتم رصد مصاريف شحن أو جمارك."),
        );
      }
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Ship}
        title={tr("Expéditions d'Import & Landed Cost", "شحنات الاستيراد وتكلفة الهبوط")}
        description={tr(
          "Suivez vos arrivages, saisissez vos frais (transport, douane, manutention) en TND et calculez le coût de revient réel.",
          "تتبع شحناتك، سجّل مصاريف الشحن والجمارك بالدينار التونسي واحسب التكلفة الحقيقية.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setFxOpen(true)}>
              {tr("Taux de change (FX)", "أسعار الصرف")}
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus /> {tr("Nouvelle expédition", "شحنة جديدة")}
            </Button>
          </div>
        }
      />

      {shipQ.error ? (
        <ErrorState error={shipQ.error} onRetry={() => shipQ.refetch()} />
      ) : shipQ.isLoading ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : !(shipQ.data ?? []).length ? (
        <EmptyState
          icon={Ship}
          title={tr("Aucune expédition d'import", "لا توجد شحنات استيراد بعد")}
          description={tr(
            "Liez un bon de commande à une expédition pour saisir les frais en TND et calculer le Landed Cost.",
            "اربط أمر شراء بشحنة استيراد لحساب التكلفة النهائية للمنتجات بالدينار.",
          )}
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus /> {tr("Créer une expédition", "إنشاء شحنة")}
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">{tr("Réf. Import", "المرجع")}</th>
                  <th className="px-4 py-3 text-start">{tr("PO / Fournisseur", "أمر الشراء")}</th>
                  <th className="px-4 py-3 text-start">
                    {tr("Trajet & Transport", "المسار والنقل")}
                  </th>
                  <th className="px-4 py-3 text-end">
                    {tr("Frais import (TND)", "مصاريف الاستيراد")}
                  </th>
                  <th className="px-4 py-3 text-start">{tr("Statut", "الحالة")}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {(shipQ.data ?? []).map((s) => {
                  const expSum = (s.import_expenses ?? []).reduce(
                    (acc, e) => acc + Number(e.amount_tnd),
                    0,
                  );
                  const stObj = SHIPMENT_STATUSES.find((x) => x.value === s.status);
                  return (
                    <tr key={s.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold">{s.reference}</p>
                        {s.tracking_number && (
                          <p className="text-xs text-muted-foreground">{s.tracking_number}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium">
                          {s.purchase_orders?.po_number ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">{s.suppliers?.name ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {s.origin_country} → {s.destination_city} (
                        {s.transport_method.toUpperCase()})
                        {s.shipping_company && (
                          <p className="text-muted-foreground">{s.shipping_company}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end font-semibold text-primary tabular-nums">
                        {formatTND(expSum, locale)}
                        {Number(s.estimated_expenses_tnd ?? 0) > 0 && (
                          <p className="text-[11px] font-normal text-muted-foreground">
                            {tr("Est.:", "تقدير:")}{" "}
                            {formatTND(Number(s.estimated_expenses_tnd), locale)} (
                            {expSum - Number(s.estimated_expenses_tnd) >= 0 ? "+" : ""}
                            {formatTND(expSum - Number(s.estimated_expenses_tnd), locale)})
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={s.status === "COMPLETED" ? "default" : "secondary"}>
                          {stObj ? tr(stObj.fr, stObj.ar) : s.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setMethod(s.allocation_method);
                              setActiveId(s.id);
                            }}
                          >
                            <Calculator className="h-3.5 w-3.5" />
                            {tr("Frais & Landed Cost", "المصاريف وتكلفة الهبوط")}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            aria-label={tr("Modifier", "تعديل")}
                            onClick={() => {
                              setEditingShipId(s.id);
                              setShipForm({
                                purchase_order_id: s.purchase_order_id ?? "",
                                shipping_company: s.shipping_company ?? "",
                                origin_country: s.origin_country,
                                destination_city: s.destination_city,
                                transport_method: s.transport_method,
                                tracking_number: s.tracking_number ?? "",
                                estimated_arrival: s.estimated_arrival ?? "",
                                estimated_expenses_tnd: String(s.estimated_expenses_tnd ?? ""),
                              });
                              setCreateOpen(true);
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
                                  `Supprimer l'expédition ${s.reference} ?`,
                                  `حذف الشحنة ${s.reference}؟`,
                                ),
                                confirmLabel: tr("Supprimer", "حذف"),
                                destructive: true,
                                requireReason: true,
                                onConfirm: (reason) => deleteShipMut.mutate({ id: s.id, reason }),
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

      {/* Create Shipment Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) setEditingShipId(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingShipId
                ? tr("Modifier l'expédition d'import", "تعديل شحنة الاستيراد")
                : tr("Nouvelle expédition d'import", "شحنة استيراد جديدة")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Bon de commande associé (PO)", "أمر الشراء المرتبط")}</Label>
              <Select
                value={shipForm.purchase_order_id}
                onValueChange={(v) => setShipForm({ ...shipForm, purchase_order_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder={tr("Choisir un PO…", "اختر أمر شراء…")} />
                </SelectTrigger>
                <SelectContent>
                  {(posQ.data ?? []).map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.po_number} — {po.suppliers?.name} (
                      {formatTND(Number(po.total_tnd), locale)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Transporteur / Transitaire", "شركة الشحن")}</Label>
              <Input
                placeholder="Transitaire / Transporteur..."
                value={shipForm.shipping_company}
                onChange={(e) => setShipForm({ ...shipForm, shipping_company: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Mode de transport", "وسيلة النقل")}</Label>
              <Select
                value={shipForm.transport_method}
                onValueChange={(v) =>
                  setShipForm({
                    ...shipForm,
                    transport_method: v as ImportShipmentRow["transport_method"],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sea">{tr("Maritime (FCL/LCL)", "بحري")}</SelectItem>
                  <SelectItem value="air">{tr("Aérien", "جوي")}</SelectItem>
                  <SelectItem value="express">{tr("Express", "سريع")}</SelectItem>
                  <SelectItem value="land">{tr("Terrestre", "بري")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("N° de suivi / B/L", "رقم التتبع")}</Label>
              <Input
                dir="ltr"
                value={shipForm.tracking_number}
                onChange={(e) => setShipForm({ ...shipForm, tracking_number: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Arrivée estimée (ETA)", "تاريخ الوصول المتوقع")}</Label>
              <Input
                type="date"
                value={shipForm.estimated_arrival}
                onChange={(e) => setShipForm({ ...shipForm, estimated_arrival: e.target.value })}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>
                {tr(
                  "Budget frais d'import estimé avant arrivée (TND)",
                  "الميزانية التقديرية لمصاريف الاستيراد (د.ت)",
                )}
              </Label>
              <Input
                type="number"
                step="0.001"
                min="0"
                placeholder="Ex: 1500.000"
                value={shipForm.estimated_expenses_tnd}
                onChange={(e) =>
                  setShipForm({ ...shipForm, estimated_expenses_tnd: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button disabled={createMut.isPending} onClick={() => createMut.mutate()}>
              {createMut.isPending && <Loader2 className="animate-spin" />}
              {editingShipId ? tr("Enregistrer", "حفظ") : tr("Créer l'expédition", "إنشاء الشحنة")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Exchange Rates Dialog */}
      <Dialog open={fxOpen} onOpenChange={setFxOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tr("Taux de change vers TND", "أسعار الصرف إلى الدينار")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-2.5 text-xs">
              {(["USD", "EUR", "CNY"] as CurrencyCode[]).map((c) => (
                <div key={c}>
                  <span className="font-semibold">{c}</span> :{" "}
                  <span className="tabular-nums">{rateMap[c].toFixed(4)} DT</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>{tr("Devise", "العملة")}</Label>
                <Select
                  value={fxForm.currency_code}
                  onValueChange={(v) => {
                    const cur = v as CurrencyCode;
                    setFxForm({
                      ...fxForm,
                      currency_code: cur,
                      rate_to_tnd: String(rateMap[cur] ?? 1),
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                    <SelectItem value="CNY">CNY</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>{tr("Taux (1 unité = ? DT)", "سعر الصرف")}</Label>
                <Input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={fxForm.rate_to_tnd}
                  onChange={(e) => setFxForm({ ...fxForm, rate_to_tnd: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>{tr("Date d'effet", "تاريخ السريان")}</Label>
              <Input
                type="date"
                value={fxForm.effective_date}
                onChange={(e) => setFxForm({ ...fxForm, effective_date: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Source / Justificatif (BCT, banque…)", "المصدر / المرجع")}</Label>
              <Input
                placeholder="Ex: Cours BCT / Avis de débit banque"
                value={fxForm.notes}
                onChange={(e) => setFxForm({ ...fxForm, notes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFxOpen(false)}>
              {tr("Fermer", "إغلاق")}
            </Button>
            <Button disabled={addFxMut.isPending} onClick={() => addFxMut.mutate()}>
              {addFxMut.isPending && <Loader2 className="animate-spin" />}
              {tr("Enregistrer le taux", "حفظ السعر")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shipment Expenses & Landed Cost Calculator Sheet */}
      <Sheet open={!!activeShipment} onOpenChange={(o) => !o && setActiveId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {activeShipment && (
            <div className="space-y-6 p-2">
              <SheetHeader>
                <SheetTitle className="font-mono">
                  {activeShipment.reference} — {tr("Calculateur Landed Cost", "حاسبة تكلفة الهبوط")}
                </SheetTitle>
                <SheetDescription>
                  {activeShipment.purchase_orders?.po_number
                    ? `PO ${activeShipment.purchase_orders.po_number} · ${tr("Frais totaux :", "إجمالي المصاريف:")} ${formatTND(totalExpensesTnd, locale)}`
                    : tr("Aucun PO lié", "لا يوجد أمر شراء مرتبط")}
                </SheetDescription>
              </SheetHeader>

              {/* Status bar */}
              <div className="flex flex-wrap gap-1.5">
                {SHIPMENT_STATUSES.map((st) => (
                  <Button
                    key={st.value}
                    size="sm"
                    variant={activeShipment.status === st.value ? "default" : "outline"}
                    onClick={() => statusMut.mutate({ id: activeShipment.id, st: st.value })}
                  >
                    {tr(st.fr, st.ar)}
                  </Button>
                ))}
              </div>

              {activeShipment.status === "COMPLETED" && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    {tr(
                      "Dossier d'import clôturé : le coût de revient (Landed Cost) et les frais sont verrouillés afin de préserver la valorisation des lots déjà en stock.",
                      "ملف الاستيراد مغلق: تكلفة الهبوط والمصاريف مقفلة لحماية تقييم دفعات المخزون.",
                    )}
                  </p>
                </div>
              )}

              {/* Add import expense (multi-currency -> TND) */}
              <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {tr(
                      "1. Frais d'importation (fret, douane, assurance… — devise & change)",
                      "1. مصاريف الاستيراد (شحن، جمارك، تأمين...)",
                    )}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => setOcrExpOpen((v) => !v)}
                  >
                    <FileScan className="h-3.5 w-3.5 text-primary" />
                    {tr("Extraire bordereau (IA)", "استخراج مصاريف (IA)")}
                  </Button>
                </div>
                {ocrExpOpen && (
                  <div className="space-y-2 rounded-lg border bg-background p-2.5 text-xs">
                    <Textarea
                      rows={2}
                      value={ocrExpText}
                      onChange={(e) => setOcrExpText(e.target.value)}
                      placeholder={tr(
                        "Ex: Fret maritime 650 USD / Douane Radès 1200 TND",
                        "مثال: Fret maritime 650 USD",
                      )}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={ocrExpMut.isPending || !ocrExpText.trim()}
                      onClick={() => ocrExpMut.mutate()}
                    >
                      {ocrExpMut.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {tr("Pré-remplir le frais", "ملء المصروف")}
                    </Button>
                  </div>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    value={expForm.expense_type}
                    onValueChange={(v) =>
                      setExpForm({
                        ...expForm,
                        expense_type: v as ImportExpenseRow["expense_type"],
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPENSE_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {tr(t.fr, t.ar)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder={tr("Libellé (ex. Douane Radès)", "الوصف")}
                    value={expForm.label}
                    onChange={(e) => setExpForm({ ...expForm, label: e.target.value })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      value={expForm.currency}
                      onValueChange={(v) => {
                        const cur = v as CurrencyCode;
                        setExpForm({
                          ...expForm,
                          currency: cur,
                          exchange_rate: String(rateMap[cur] ?? 1),
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="TND">TND</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                        <SelectItem value="EUR">EUR</SelectItem>
                        <SelectItem value="CNY">CNY</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      disabled={expForm.currency === "TND"}
                      placeholder="Taux"
                      value={expForm.currency === "TND" ? "1" : expForm.exchange_rate}
                      onChange={(e) => setExpForm({ ...expForm, exchange_rate: e.target.value })}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      placeholder={tr(
                        `Montant (${expForm.currency})`,
                        `المبلغ (${expForm.currency})`,
                      )}
                      value={expForm.amount_foreign}
                      onChange={(e) => setExpForm({ ...expForm, amount_foreign: e.target.value })}
                    />
                    <Button
                      type="button"
                      disabled={
                        addExpMut.isPending ||
                        !expForm.amount_foreign ||
                        activeShipment.status === "COMPLETED"
                      }
                      onClick={() => addExpMut.mutate()}
                    >
                      <Plus className="h-4 w-4" /> {tr("Ajouter", "إضافة")}
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      placeholder={tr("Estimé (TND, facultatif)", "التقدير (اختياري)")}
                      value={expForm.estimated_tnd}
                      onChange={(e) => setExpForm({ ...expForm, estimated_tnd: e.target.value })}
                    />
                    <Input
                      maxLength={300}
                      placeholder={tr("Explication de l'écart", "تفسير الفارق")}
                      value={expForm.variance_note}
                      onChange={(e) => setExpForm({ ...expForm, variance_note: e.target.value })}
                    />
                  </div>
                </div>

                {customsEstimate && (
                  <div className="space-y-2 rounded-lg border bg-background p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p>
                        <span className="font-semibold">
                          {tr(
                            "Douane estimée d'après les fiches produits :",
                            "تقدير الديوانة من بطاقات المنتجات:",
                          )}
                        </span>{" "}
                        {formatTND(customsEstimate.total_tnd, locale)}
                        <span className="text-muted-foreground">
                          {" "}
                          · CIF {formatTND(customsEstimate.cif_total_tnd, locale)}
                        </span>
                      </p>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => setCustomsOpen((v) => !v)}
                        >
                          {customsOpen ? tr("Masquer", "إخفاء") : tr("Détail", "التفاصيل")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={customsEstimate.total_tnd <= 0}
                          onClick={() => {
                            const total = customsEstimate.total_tnd.toFixed(3);
                            setExpForm({
                              ...expForm,
                              expense_type: "customs",
                              label: tr("Droits de douane (estimés)", "المعاليم الديوانية (تقدير)"),
                              currency: "TND",
                              exchange_rate: "1",
                              amount_foreign: total,
                              estimated_tnd: total,
                              variance_note: "",
                            });
                            toast.info(
                              tr(
                                "Frais de douane pré-rempli. Corrigez le montant avec la quittance réelle, puis ajoutez-le.",
                                "تم ملء مصروف الديوانة. صحّح المبلغ ثم أضفه.",
                              ),
                            );
                          }}
                        >
                          <Calculator className="h-3.5 w-3.5" />
                          {tr("Pré-remplir le frais douane", "ملء مصروف الديوانة")}
                        </Button>
                      </div>
                    </div>
                    {customsEstimate.missing_count > 0 && (
                      <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {tr(
                          `${customsEstimate.missing_count} article(s) sans taux de douane sur la fiche produit (comptés à 0 %).`,
                          `${customsEstimate.missing_count} منتج(ات) دون نسبة ديوانية (محتسبة بـ 0 %).`,
                        )}
                      </p>
                    )}
                    {customsOpen && (
                      <ul className="divide-y rounded-md border">
                        {customsEstimate.lines.map((l) => (
                          <li
                            key={l.purchase_order_item_id}
                            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5"
                          >
                            <span>
                              <span className="font-mono">{l.sku}</span> {l.product_name}
                              {l.hs_code && (
                                <span className="text-muted-foreground"> · SH {l.hs_code}</span>
                              )}
                            </span>
                            <span className="tabular-nums text-muted-foreground">
                              CIF {formatTND(l.cif_tnd, locale)} · DD {l.customs_duty_pct} % ={" "}
                              {formatTND(l.customs_duty_tnd, locale)}
                              {l.consumption_tax_tnd > 0 &&
                                ` · DC ${formatTND(l.consumption_tax_tnd, locale)}`}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-muted-foreground">
                      {tr(
                        "CIF = valeur d'achat + fret et assurance déjà saisis, répartis par valeur. Les taux se règlent dans chaque fiche produit (Import / Export).",
                        "CIF = قيمة الشراء + الشحن والتأمين المسجّلان. تُضبط النسب في بطاقة كل منتج.",
                      )}
                    </p>
                  </div>
                )}

                {(activeShipment.import_expenses ?? []).length > 0 && (
                  <ul className="divide-y rounded-lg border bg-background text-xs">
                    {(activeShipment.import_expenses ?? []).map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="font-medium">
                          {e.label}
                          {e.estimated_tnd != null && (
                            <span className="block font-normal text-muted-foreground">
                              {tr("Estimé", "التقدير")} {formatTND(Number(e.estimated_tnd), locale)}{" "}
                              · {tr("écart", "الفارق")}{" "}
                              {formatTND(Number(e.amount_tnd) - Number(e.estimated_tnd), locale)}
                              {e.variance_note ? ` · ${e.variance_note}` : ""}
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums">
                            {formatTND(Number(e.amount_tnd), locale)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              confirm({
                                title: tr("Supprimer ce frais ?", "حذف هذه المصاريف؟"),
                                confirmLabel: tr("Supprimer", "حذف"),
                                destructive: true,
                                requireReason: true,
                                onConfirm: (reason) => delExpMut.mutate({ id: e.id, reason }),
                              })
                            }
                            aria-label={tr("Supprimer", "حذف")}
                            className="text-destructive hover:opacity-75"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Allocation method & live Landed Cost preview */}
              <div className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {tr(
                      "2. Répartition & Coût de revient réel (TND)",
                      "2. توزيع المصاريف والتكلفة النهائية",
                    )}
                  </p>
                  <Select value={method} onValueChange={(v) => setMethod(v as AllocationMethod)}>
                    <SelectTrigger className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="value">
                        {tr("Par valeur d'achat", "حسب قيمة الشراء")}
                      </SelectItem>
                      <SelectItem value="quantity">{tr("Par quantité", "حسب الكمية")}</SelectItem>
                      <SelectItem value="weight">{tr("Par poids (g)", "حسب الوزن")}</SelectItem>
                      <SelectItem value="volume">{tr("Par volume (cm³)", "حسب الحجم")}</SelectItem>
                      <SelectItem value="manual">{tr("Manuel (TND)", "توزيع يدوي")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {landedPreview.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {tr(
                      "Liez cette expédition à un bon de commande contenant des articles pour calculer le Landed Cost.",
                      "اربط هذه الشحنة بأمر شراء يحتوي على منتجات لحساب تكلفة الهبوط.",
                    )}
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="border-b bg-muted/40 text-muted-foreground">
                          <tr>
                            <th className="px-2 py-2 text-start">SKU</th>
                            <th className="px-2 py-2 text-end">Qté</th>
                            <th className="px-2 py-2 text-end">{tr("Base/u (DT)", "الشراء/و")}</th>
                            <th className="px-2 py-2 text-end">
                              {tr("Frais alloués", "المصاريف")}
                            </th>
                            <th className="px-2 py-2 text-end font-semibold text-primary">
                              {tr("Landed/u (DT)", "التكلفة/و")}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {landedPreview.map((row) => (
                            <tr key={row.purchase_order_item_id}>
                              <td className="px-2 py-2">
                                <p className="font-medium">{row.product_name}</p>
                                <p className="font-mono text-[10px] text-muted-foreground">
                                  {row.sku}
                                </p>
                              </td>
                              <td className="px-2 py-2 text-end tabular-nums">{row.quantity}</td>
                              <td className="px-2 py-2 text-end tabular-nums">
                                {row.base_unit_tnd.toFixed(3)}
                              </td>
                              <td className="px-2 py-2 text-end tabular-nums">
                                {method === "manual" ? (
                                  <Input
                                    type="number"
                                    step="0.001"
                                    className="ms-auto h-7 w-24 text-end text-xs"
                                    value={manualShares[row.purchase_order_item_id] ?? "0"}
                                    onChange={(e) =>
                                      setManualShares((m) => ({
                                        ...m,
                                        [row.purchase_order_item_id]: e.target.value,
                                      }))
                                    }
                                  />
                                ) : (
                                  `${row.allocated_expenses_tnd.toFixed(3)} (+${row.uplift_pct}%)`
                                )}
                              </td>
                              <td className="px-2 py-2 text-end font-bold text-primary tabular-nums">
                                {formatTND(row.unit_landed_cost_tnd, locale)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <Button
                      className="w-full"
                      disabled={applyLandedMut.isPending || activeShipment.status === "COMPLETED"}
                      onClick={() => applyLandedMut.mutate()}
                    >
                      {applyLandedMut.isPending ? (
                        <Loader2 className="animate-spin" />
                      ) : activeShipment.status === "COMPLETED" ? (
                        <Lock />
                      ) : (
                        <Calculator />
                      )}
                      {activeShipment.status === "COMPLETED"
                        ? tr("Dossier clôturé (coût rendu verrouillé)", "ملف مغلق (التكلفة مقفلة)")
                        : tr(
                            "Appliquer le Coût de Revient (Landed Cost) aux produits",
                            "تطبيق تكلفة الهبوط على المنتجات",
                          )}
                    </Button>

                    {marginAlerts.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs">
                        <p className="flex items-center gap-1.5 font-semibold text-amber-950">
                          <AlertTriangle className="h-4 w-4 text-amber-700" />
                          {tr(
                            "Réaction Landed Cost : érosion de marge détectée",
                            "تنبيه تآكل الهامش بعد احتساب التكلفة",
                          )}
                        </p>
                        {marginAlerts.map((al) => (
                          <div
                            key={al.productId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2.5"
                          >
                            <div>
                              <p className="font-semibold text-foreground">{al.productName}</p>
                              <p className="text-muted-foreground">
                                {tr("Coût", "التكلفة")}: {al.landedUnitCostTnd.toFixed(3)} DT ·{" "}
                                {tr("Prix", "السعر")}: {al.sellingPriceTnd.toFixed(3)} DT ·{" "}
                                <strong className="text-rose-700">{al.marginPct}%</strong>
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={proposePriceMut.isPending}
                              onClick={() => proposePriceMut.mutate(al)}
                            >
                              {tr(
                                `Proposer ${al.suggestedPriceTnd.toFixed(0)} DT`,
                                `اقتراح ${al.suggestedPriceTnd.toFixed(0)} د.ت`,
                              )}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <ErpAttachmentsPanel
                entityType="import_shipment"
                entityId={activeShipment.id}
                defaultDocType="bl_awb"
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
