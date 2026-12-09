import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Paperclip,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ErpAttachmentsPanel } from "@/components/admin/erp/ErpAttachmentsPanel";
import { CodStatementImportPanel } from "@/components/admin/delivery/CodStatementImportPanel";
import {
  fetchCodRemittances,
  reconcileCodRemittanceRpc,
  type CodRemittanceRow,
  type DeliveryProviderRow,
  type DeliveryShipmentRow,
} from "@/lib/ops/ops-api";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function CodRemittancesPanel({
  providers,
  shipments,
}: {
  providers: DeliveryProviderRow[];
  shipments: DeliveryShipmentRow[];
}) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [providerId, setProviderId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [receivedTnd, setReceivedTnd] = useState("");
  const [bankRef, setBankRef] = useState("");
  const [remDate, setRemDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [docRem, setDocRem] = useState<CodRemittanceRow | null>(null);

  const remittancesQ = useQuery({
    queryKey: ["ops", "cod-remittances"],
    queryFn: fetchCodRemittances,
  });

  const eligibleShipments = useMemo(
    () =>
      shipments.filter(
        (s) =>
          s.provider_id === providerId &&
          s.status === "delivered" &&
          s.reconciliation_status === "unreconciled",
      ),
    [shipments, providerId],
  );

  const summary = useMemo(() => {
    const picked = eligibleShipments.filter((s) => selectedIds.includes(s.id));
    const gross = picked.reduce((a, s) => a + Number(s.cod_amount_tnd || 0), 0);
    const fees = picked.reduce(
      (a, s) => a + Number(s.carrier_fee_tnd || 0) + Number(s.carrier_commission_tnd || 0),
      0,
    );
    const expectedNet = picked.reduce(
      (a, s) =>
        a +
        Math.max(
          0,
          Number(s.cod_amount_tnd || 0) -
            Number(s.carrier_fee_tnd || 0) -
            Number(s.carrier_commission_tnd || 0),
        ),
      0,
    );
    return { count: picked.length, gross, fees, expectedNet };
  }, [eligibleShipments, selectedIds]);

  const variance = useMemo(() => {
    const rec = Number(receivedTnd || 0);
    return Math.round((rec - summary.expectedNet) * 1000) / 1000;
  }, [receivedTnd, summary.expectedNet]);

  function openNewDialog() {
    const firstEligibleProv =
      providers.find((p) =>
        shipments.some(
          (s) =>
            s.provider_id === p.id &&
            s.status === "delivered" &&
            s.reconciliation_status === "unreconciled",
        ),
      ) ?? providers[0];
    const pid = firstEligibleProv?.id ?? "";
    setProviderId(pid);
    const matching = shipments.filter(
      (s) =>
        s.provider_id === pid &&
        s.status === "delivered" &&
        s.reconciliation_status === "unreconciled",
    );
    setSelectedIds(matching.map((s) => s.id));
    const net = matching.reduce(
      (a, s) =>
        a +
        Math.max(
          0,
          Number(s.cod_amount_tnd || 0) -
            Number(s.carrier_fee_tnd || 0) -
            Number(s.carrier_commission_tnd || 0),
        ),
      0,
    );
    setReceivedTnd(net > 0 ? net.toFixed(3) : "");
    setBankRef("");
    setNotes("");
    setRemDate(new Date().toISOString().slice(0, 10));
    setOpen(true);
  }

  function handleProviderChange(pid: string) {
    setProviderId(pid);
    const matching = shipments.filter(
      (s) =>
        s.provider_id === pid &&
        s.status === "delivered" &&
        s.reconciliation_status === "unreconciled",
    );
    setSelectedIds(matching.map((s) => s.id));
    const net = matching.reduce(
      (a, s) =>
        a +
        Math.max(
          0,
          Number(s.cod_amount_tnd || 0) -
            Number(s.carrier_fee_tnd || 0) -
            Number(s.carrier_commission_tnd || 0),
        ),
      0,
    );
    setReceivedTnd(net > 0 ? net.toFixed(3) : "");
  }

  const createMut = useMutation({
    mutationFn: () =>
      reconcileCodRemittanceRpc({
        provider_id: providerId,
        shipment_ids: selectedIds,
        received_tnd: Number(receivedTnd || 0),
        bank_reference: bankRef,
        remittance_date: remDate,
        notes,
      }),
    onSuccess: (res) => {
      setOpen(false);
      toast.success(
        tr(
          `Bordereau ${res.reference} validé (${res.shipment_count} colis)${res.status === "disputed" ? " — Écart signalé !" : ""}`,
          `تم تأكيد الكشف ${res.reference} (${res.shipment_count} طرد)`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["ops", "cod-remittances"] });
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rows = remittancesQ.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            {tr(
              "Bordereaux de reversement transporteurs (COD)",
              "كشوفات تحويل شركات التوصيل (COD)",
            )}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tr(
              "Rapprochez un virement transporteur avec plusieurs colis livrés et détectez automatiquement les écarts.",
              "طابق تحويل شركة التوصيل مع عدة طرود مسلمة واكتشف الفوارق تلقائياً.",
            )}
          </p>
        </div>
        <Button size="sm" onClick={openNewDialog}>
          <Plus className="h-4 w-4" />
          {tr("Nouveau bordereau COD", "كشف تحويل جديد")}
        </Button>
      </div>

      <CodStatementImportPanel providers={providers} />

      {rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">{tr("Bordereau / Date", "الكشف")}</th>
                  <th className="px-4 py-3 text-start">{tr("Transporteur", "الناقل")}</th>
                  <th className="px-4 py-3 text-center">{tr("Colis", "الطرود")}</th>
                  <th className="px-4 py-3 text-end">{tr("Net attendu", "المتوقع")}</th>
                  <th className="px-4 py-3 text-end">{tr("Reçu (TND)", "المستلم")}</th>
                  <th className="px-4 py-3 text-end">{tr("Écart", "الفارق")}</th>
                  <th className="px-4 py-3 text-start">{tr("Statut", "الحالة")}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const hasGap = Math.abs(Number(r.variance_tnd || 0)) > 0.05;
                  return (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold">{r.reference}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(r.remittance_date, locale)}
                          {r.bank_reference ? ` · Réf: ${r.bank_reference}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">{r.delivery_providers?.name ?? "—"}</td>
                      <td className="px-4 py-3 text-center font-semibold tabular-nums">
                        {r.shipment_count}
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums">
                        {formatTND(Number(r.expected_net_tnd), locale)}
                      </td>
                      <td className="px-4 py-3 text-end font-semibold text-primary tabular-nums">
                        {formatTND(Number(r.received_tnd), locale)}
                      </td>
                      <td
                        className={`px-4 py-3 text-end font-semibold tabular-nums ${
                          hasGap ? "text-destructive" : "text-emerald-700"
                        }`}
                      >
                        {Number(r.variance_tnd) > 0 ? "+" : ""}
                        {formatTND(Number(r.variance_tnd), locale)}
                      </td>
                      <td className="px-4 py-3">
                        {r.status === "disputed" ? (
                          <Badge variant="destructive" className="gap-1">
                            <AlertTriangle className="h-3 w-3" />
                            {tr("Écart / Litige", "فارق / نزاع")}
                          </Badge>
                        ) : (
                          <Badge className="gap-1 bg-emerald-600">
                            <CheckCircle2 className="h-3 w-3" />
                            {tr("Rapproché", "مسوّى")}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          aria-label={tr("Pièces jointes", "مرفقات")}
                          onClick={() => setDocRem(r)}
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {tr("Créer un bordereau de reversement COD", "إنشاء كشف تحويل COD")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{tr("Transporteur *", "شركة التوصيل *")}</Label>
                <Select value={providerId} onValueChange={handleProviderChange}>
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Choisir…", "اختر…")} />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>{tr("Date du reversement", "تاريخ التحويل")}</Label>
                <Input type="date" value={remDate} onChange={(e) => setRemDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>
                  {tr(
                    `Colis livrés non rapprochés (${eligibleShipments.length})`,
                    `الطرود المسلمة غير المسواة (${eligibleShipments.length})`,
                  )}
                </Label>
                {eligibleShipments.length > 0 && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() =>
                      setSelectedIds(
                        selectedIds.length === eligibleShipments.length
                          ? []
                          : eligibleShipments.map((s) => s.id),
                      )
                    }
                  >
                    {selectedIds.length === eligibleShipments.length
                      ? tr("Tout désélectionner", "إلغاء تحديد الكل")
                      : tr("Tout sélectionner", "تحديد الكل")}
                  </button>
                )}
              </div>
              {eligibleShipments.length === 0 ? (
                <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                  {tr(
                    "Aucun colis livré (delivered) en attente de rapprochement pour ce transporteur.",
                    "لا توجد طرود مسلمة بانتظار التسوية لهذا الناقل.",
                  )}
                </p>
              ) : (
                <div className="max-h-52 divide-y overflow-y-auto rounded-xl border">
                  {eligibleShipments.map((s) => {
                    const checked = selectedIds.includes(s.id);
                    const net = Math.max(
                      0,
                      Number(s.cod_amount_tnd) -
                        Number(s.carrier_fee_tnd) -
                        Number(s.carrier_commission_tnd),
                    );
                    return (
                      <label
                        key={s.id}
                        className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-muted/30"
                      >
                        <div className="flex items-center gap-2.5">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => {
                              const next = v
                                ? [...selectedIds, s.id]
                                : selectedIds.filter((id) => id !== s.id);
                              setSelectedIds(next);
                              const nextNet = eligibleShipments
                                .filter((x) => next.includes(x.id))
                                .reduce(
                                  (a, x) =>
                                    a +
                                    Math.max(
                                      0,
                                      Number(x.cod_amount_tnd) -
                                        Number(x.carrier_fee_tnd) -
                                        Number(x.carrier_commission_tnd),
                                    ),
                                  0,
                                );
                              setReceivedTnd(nextNet > 0 ? nextNet.toFixed(3) : "");
                            }}
                          />
                          <div>
                            <p className="font-mono font-semibold">{s.order_reference}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {s.customer_name} · {s.city}
                            </p>
                          </div>
                        </div>
                        <div className="text-end tabular-nums">
                          <p className="font-semibold text-primary">{formatTND(net, locale)}</p>
                          <p className="text-[10px] text-muted-foreground">
                            COD {Number(s.cod_amount_tnd).toFixed(3)}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border bg-muted/30 p-3 text-xs">
              <div>
                <p className="text-muted-foreground">{tr("COD brut", "COD إجمالي")}</p>
                <p className="font-semibold tabular-nums">{formatTND(summary.gross, locale)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">{tr("Frais + comm.", "المصاريف")}</p>
                <p className="font-semibold tabular-nums">-{formatTND(summary.fees, locale)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">{tr("Net attendu", "الصافي المتوقع")}</p>
                <p className="font-bold text-primary tabular-nums">
                  {formatTND(summary.expectedNet, locale)}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>
                  {tr("Montant reçu sur banque / caisse (TND) *", "المبلغ المستلم (د.ت) *")}
                </Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={receivedTnd}
                  onChange={(e) => setReceivedTnd(e.target.value)}
                />
                {selectedIds.length > 0 && Math.abs(variance) > 0.05 && (
                  <p className="text-xs font-medium text-destructive">
                    {tr("Écart détecté :", "فارق مكتشف:")} {variance > 0 ? "+" : ""}
                    {formatTND(variance, locale)} ({tr("sera marqué en litige", "سيُصنّف كنزاع")})
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label>{tr("Référence virement / chèque", "مرجع التحويل البنكي")}</Label>
                <Input
                  dir="ltr"
                  placeholder="VIR-BIAT-2026-..."
                  value={bankRef}
                  onChange={(e) => setBankRef(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>{tr("Notes", "ملاحظات")}</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={createMut.isPending || selectedIds.length === 0 || !receivedTnd}
              onClick={() => createMut.mutate()}
            >
              {createMut.isPending && <Loader2 className="animate-spin" />}
              {tr(
                `Valider le bordereau (${selectedIds.length} colis)`,
                `تأكيد الكشف (${selectedIds.length} طرد)`,
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={!!docRem} onOpenChange={(o) => !o && setDocRem(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {docRem && (
            <div className="space-y-4 p-2">
              <SheetHeader>
                <SheetTitle className="font-mono">{docRem.reference}</SheetTitle>
                <SheetDescription>
                  {tr(
                    "Archivez le bordereau PDF transporteur ou l'avis de crédit bancaire.",
                    "أرشف كشف شركة التوصيل أو إشعار التحويل البنكي.",
                  )}
                </SheetDescription>
              </SheetHeader>
              <ErpAttachmentsPanel
                entityType="cod_remittance"
                entityId={docRem.id}
                defaultDocType="cod_bordereau"
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
