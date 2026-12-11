import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Barcode,
  Camera,
  CameraOff,
  CheckCircle2,
  Package,
  PackageCheck,
  Printer,
  ScanLine,
  Truck,
} from "lucide-react";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  buildInternalBarcodeLabelHtml,
  completePackingAndHandover,
  reportPickingException,
  scanPickingItem,
  startFulfillmentTask,
  type FulfillmentTaskRow,
  type WarehouseScanLogRow,
} from "@/lib/ops/picking-packing";
import { openPrintableWindow } from "@/lib/ops/tunisia-ops";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/picking")({
  head: () => ({
    meta: [{ title: "Picking & Packing — GreenShop" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPickingPage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type EligibleOrder = {
  id: string;
  reference: string;
  customer_name: string;
  city: string;
  order_state: string;
  shipment_state: string;
  created_at: string;
  fulfillment_tasks?: FulfillmentTaskRow[];
};

function AdminPickingPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const scanInputRef = useRef<HTMLInputElement>(null);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [scanCode, setScanCode] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastCameraScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [weightKg, setWeightKg] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [carrierRef, setCarrierRef] = useState("");
  const [checklist, setChecklist] = useState({
    items_verified: true,
    protective_wrap: false,
    invoice_enclosed: true,
  });

  const queueQ = useQuery({
    queryKey: ["admin", "picking-queue"],
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select(
          `id, reference, customer_name, city, order_state, shipment_state, created_at,
           fulfillment_tasks(id, order_id, status, packing_checklist, parcel_weight_kg, parcel_dimensions, carrier_handover_ref, exception_reason,
             fulfillment_task_items(id, order_item_id, variant_id, sku, product_name, variant_label, expected_qty, picked_qty, damaged_qty, missing_qty, status)
           )`,
        )
        .is("archived_at", null)
        .in("order_state", ["CONFIRMED", "PROCESSING", "READY_TO_PACK", "PACKED"])
        .order("created_at", { ascending: true })
        .limit(80);
      if (error) throw error;
      return (data ?? []) as EligibleOrder[];
    },
  });

  const activeOrder =
    (queueQ.data ?? []).find((o) => o.id === selectedOrderId) ?? (queueQ.data ?? [])[0] ?? null;
  const activeTask = activeOrder?.fulfillment_tasks?.[0] ?? null;

  const scanLogsQ = useQuery({
    queryKey: ["admin", "picking-scan-logs", activeTask?.id],
    enabled: !!activeTask?.id,
    queryFn: async () => {
      const { data, error } = await db
        .from("warehouse_scan_logs")
        .select("*")
        .eq("task_id", activeTask!.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as WarehouseScanLogRow[];
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "picking-queue"] });
    qc.invalidateQueries({ queryKey: ["admin", "picking-scan-logs"] });
  };

  const startMut = useMutation({
    mutationFn: (orderId: string) => startFulfillmentTask(orderId),
    onSuccess: () => {
      toast.success(tr("Tâche de préparation démarrée.", "تم بدء مهمة التحضير."));
      refresh();
      setTimeout(() => scanInputRef.current?.focus(), 100);
    },
    onError: (err) => toast.error(dbErrorMessage(err)),
  });

  const scanMut = useMutation({
    mutationFn: (vars: { code: string; idempotencyKey: string }) =>
      scanPickingItem(activeTask!.id, vars.code, 1, vars.idempotencyKey),
    onSuccess: (res) => {
      setScanCode("");
      if (res.idempotent_replay) {
        toast.info(tr("Scan déjà enregistré (idempotent).", "تم تسجيل المسح مسبقاً."));
      } else if (res.ok) {
        toast.success(
          tr(
            `SKU validé : ${res.sku} (${res.picked_qty}/${res.expected_qty})`,
            `تم تأكيد الصنف: ${res.sku} (${res.picked_qty}/${res.expected_qty})`,
          ),
        );
      } else if (res.outcome === "wrong_sku") {
        toast.error(
          tr(
            `Mauvais SKU scanné ! Attendu : ${(res.expected_skus ?? []).join(", ")}`,
            `رمز خاطئ! المتوقع: ${(res.expected_skus ?? []).join(", ")}`,
          ),
        );
      } else if (res.outcome === "over_quantity") {
        toast.error(
          tr(
            `Quantité excessive pour ${res.sku} (${res.picked_qty}/${res.expected_qty})`,
            `كمية زائدة للصنف ${res.sku}`,
          ),
        );
      }
      refresh();
      scanInputRef.current?.focus();
    },
    onError: (err) => toast.error(dbErrorMessage(err)),
  });

  // Smartphone camera barcode scanner via native BarcodeDetector + getUserMedia (V5 §12.1)
  useEffect(() => {
    if (!cameraOpen || !activeTask) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          toast.error(
            tr(
              "Caméra non disponible sur ce navigateur. Utilisez un lecteur HID ou la saisie SKU.",
              "الكاميرا غير متوفرة في هذا المتصفح.",
            ),
          );
          setCameraOpen(false);
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }
        ).BarcodeDetector;
        if (!DetectorCtor) {
          toast.info(
            tr(
              "Aperçu caméra actif (BarcodeDetector natif absent sur ce navigateur — utilisez Chrome/Edge Android ou un lecteur HID).",
              "معاينة الكاميرا نشطة (استخدم Chrome Android أو قارئ باركود).",
            ),
          );
          return;
        }
        const detector = new DetectorCtor({
          formats: ["code_128", "code_39", "ean_13", "ean_8", "qr_code", "upc_a"],
        });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            const raw = found[0]?.rawValue?.trim();
            const now = Date.now();
            if (
              raw &&
              (raw !== lastCameraScanRef.current.code || now - lastCameraScanRef.current.at > 1800)
            ) {
              lastCameraScanRef.current = { code: raw, at: now };
              scanMut.mutate({ code: raw, idempotencyKey: `cam:${activeTask!.id}:${raw}:${now}` });
            }
          } catch {
            // ignore transient frame decode error
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        toast.error(dbErrorMessage(err));
        setCameraOpen(false);
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraOpen, activeTask?.id]);

  const exceptionMut = useMutation({
    mutationFn: (vars: { itemId: string; type: "missing" | "damaged" }) =>
      reportPickingException({
        taskId: activeTask!.id,
        taskItemId: vars.itemId,
        type: vars.type,
        qty: 1,
        reason:
          vars.type === "damaged" ? "Article endommagé à la préparation" : "Article introuvable",
      }),
    onSuccess: () => {
      toast.warning(
        tr("Exception enregistrée, tâche bloquée.", "تم تسجيل الاستثناء وتعليق المهمة."),
      );
      refresh();
    },
    onError: (err) => toast.error(dbErrorMessage(err)),
  });

  const packMut = useMutation({
    mutationFn: (handover: boolean) =>
      completePackingAndHandover({
        taskId: activeTask!.id,
        checklist,
        weightKg: weightKg ? Number(weightKg) : null,
        dimensions: dimensions || null,
        carrierRef: carrierRef || null,
        handover,
      }),
    onSuccess: (res) => {
      toast.success(
        res.status === "handed_over"
          ? tr("Colis remis au transporteur !", "تم تسليم الطرد للناقل!")
          : tr("Colis emballé et prêt pour ramassage !", "تم التغليف والطرد جاهز للاستلام!"),
      );
      refresh();
    },
    onError: (err) => toast.error(dbErrorMessage(err)),
  });

  const handleScanSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeTask || !scanCode.trim()) return;
    scanMut.mutate({
      code: scanCode.trim(),
      idempotencyKey: `scan:${activeTask.id}:${crypto.randomUUID()}`,
    });
  };

  const items = activeTask?.fulfillment_task_items ?? [];
  const allPicked = items.length > 0 && items.every((i) => i.picked_qty >= i.expected_qty);

  return (
    <div className="space-y-5">
      <PageHeader
        title={tr("Picking, Packing & Scan", "التحضير والتغليف والمسح الضوئي")}
        description={tr(
          "Préparation des commandes par scan SKU/code-barres, contrôle colis et remise transporteur.",
          "تحضير الطلبات عبر مسح الباركود، مراقبة الطرد والتسليم لشركة التوصيل.",
        )}
      />

      {queueQ.isError && <ErrorState error={queueQ.error} onRetry={() => queueQ.refetch()} />}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Preparation Queue */}
        <Card className="lg:col-span-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>{tr("File de préparation", "قائمة التحضير")}</span>
              <Badge variant="secondary">{(queueQ.data ?? []).length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[65vh] overflow-y-auto">
            {(queueQ.data ?? []).length === 0 ? (
              <EmptyState
                icon={Package}
                title={tr("Aucune commande à préparer", "لا توجد طلبات للتحضير")}
                description={tr(
                  "Les commandes confirmées apparaissent ici automatiquement.",
                  "تظهر الطلبات المؤكدة هنا تلقائياً.",
                )}
              />
            ) : (
              (queueQ.data ?? []).map((o) => {
                const task = o.fulfillment_tasks?.[0];
                const selected = activeOrder?.id === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelectedOrderId(o.id)}
                    className={`w-full text-start rounded-lg border p-3 transition ${
                      selected ? "border-primary bg-primary/5" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold">{o.reference}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {task?.status ?? o.order_state}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {o.customer_name} · {o.city}
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Right: Active Picking / Packing Workspace */}
        <div className="lg:col-span-8 space-y-4">
          {!activeOrder ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                {tr("Sélectionnez une commande dans la file.", "اختر طلباً من القائمة.")}
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Package className="h-4 w-4" />
                        {activeOrder.reference} — {activeOrder.customer_name}
                      </CardTitle>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {activeOrder.city} · {activeOrder.order_state} /{" "}
                        {activeOrder.shipment_state}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link to="/admin/orders/$orderId" params={{ orderId: activeOrder.id }}>
                          {tr("Fiche commande", "تفاصيل الطلب")}
                        </Link>
                      </Button>
                      {!activeTask && (
                        <Button
                          size="sm"
                          disabled={startMut.isPending}
                          onClick={() => startMut.mutate(activeOrder.id)}
                        >
                          <ScanLine className="h-4 w-4 me-1.5" />
                          {tr("Démarrer Picking", "بدء التحضير")}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                {activeTask && (
                  <CardContent className="space-y-4">
                    {/* Scanner Input (Keyboard/HID or Manual SKU) */}
                    <form onSubmit={handleScanSubmit} className="flex gap-2">
                      <div className="relative flex-1">
                        <Barcode className="h-4 w-4 absolute start-3 top-2.5 text-muted-foreground" />
                        <Input
                          ref={scanInputRef}
                          value={scanCode}
                          onChange={(e) => setScanCode(e.target.value)}
                          placeholder={tr(
                            "Scanner code-barres ou saisir SKU puis Entrée…",
                            "امسح الباركود أو أدخل الرمز ثم اضغط Enter…",
                          )}
                          className="ps-9 font-mono"
                          autoComplete="off"
                        />
                      </div>
                      <Button
                        type="button"
                        variant={cameraOpen ? "destructive" : "outline"}
                        onClick={() => setCameraOpen((v) => !v)}
                        title={tr("Scanner via caméra smartphone", "المسح عبر كاميرا الهاتف")}
                      >
                        {cameraOpen ? (
                          <CameraOff className="h-4 w-4 me-1.5" />
                        ) : (
                          <Camera className="h-4 w-4 me-1.5" />
                        )}
                        {cameraOpen ? tr("Arrêter", "إيقاف") : tr("Caméra", "كاميرا")}
                      </Button>
                      <Button type="submit" disabled={scanMut.isPending || !scanCode.trim()}>
                        {tr("Valider scan", "تأكيد المسح")}
                      </Button>
                    </form>

                    {cameraOpen && (
                      <div className="rounded-lg border overflow-hidden bg-black relative max-w-md">
                        <video
                          ref={videoRef}
                          className="w-full max-h-56 object-cover"
                          playsInline
                          muted
                        />
                        <div className="absolute bottom-2 inset-x-2 text-center text-[11px] bg-black/60 text-white rounded px-2 py-0.5">
                          {tr(
                            "Pointez la caméra vers le code-barres de la variante",
                            "وجّه الكاميرا نحو باركود المنتج",
                          )}
                        </div>
                      </div>
                    )}

                    {/* Pick List Items */}
                    <div className="divide-y rounded-lg border">
                      {items.map((item) => {
                        const done = item.picked_qty >= item.expected_qty;
                        return (
                          <div
                            key={item.id}
                            className="p-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-medium text-sm flex items-center gap-2">
                                {done && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                                {item.product_name}
                                {item.variant_label && (
                                  <span className="text-muted-foreground font-normal">
                                    ({item.variant_label})
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-mono text-muted-foreground">
                                SKU: {item.sku}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant={done ? "default" : "secondary"} className="font-mono">
                                {item.picked_qty} / {item.expected_qty}
                              </Badge>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                title={tr("Imprimer étiquette code-barres", "طباعة ملصق باركود")}
                                onClick={() =>
                                  openPrintableWindow(
                                    buildInternalBarcodeLabelHtml({
                                      sku: item.sku,
                                      barcode: item.sku,
                                      productName: item.product_name,
                                      variantLabel: item.variant_label,
                                    }),
                                  )
                                }
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </Button>
                              {!done && (
                                <>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs text-amber-700"
                                    onClick={() =>
                                      exceptionMut.mutate({ itemId: item.id, type: "missing" })
                                    }
                                  >
                                    <AlertTriangle className="h-3 w-3 me-1" />
                                    {tr("Manquant", "ناقص")}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs text-rose-700"
                                    onClick={() =>
                                      exceptionMut.mutate({ itemId: item.id, type: "damaged" })
                                    }
                                  >
                                    {tr("Endommagé", "تالف")}
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Packing Checklist & Handover */}
                    <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {tr(
                          "Contrôle Packing & Remise transporteur",
                          "فحص التغليف والتسليم للناقل",
                        )}
                      </h4>
                      <div className="grid sm:grid-cols-3 gap-2 text-xs">
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={checklist.items_verified}
                            onCheckedChange={(v) =>
                              setChecklist((c) => ({ ...c, items_verified: Boolean(v) }))
                            }
                          />
                          {tr("Articles & quantités vérifiés", "التحقق من المنتجات والكميات")}
                        </label>
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={checklist.protective_wrap}
                            onCheckedChange={(v) =>
                              setChecklist((c) => ({ ...c, protective_wrap: Boolean(v) }))
                            }
                          />
                          {tr("Protection colis OK", "حماية الطرد جاهزة")}
                        </label>
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={checklist.invoice_enclosed}
                            onCheckedChange={(v) =>
                              setChecklist((c) => ({ ...c, invoice_enclosed: Boolean(v) }))
                            }
                          />
                          {tr("Facture / BL inclus", "الفاتورة مرفقة")}
                        </label>
                      </div>

                      <div className="grid sm:grid-cols-3 gap-2">
                        <div>
                          <Label className="text-xs">{tr("Poids (kg)", "الوزن (كغ)")}</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={weightKg}
                            onChange={(e) => setWeightKg(e.target.value)}
                            placeholder="1.25"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">{tr("Dimensions (cm)", "الأبعاد")}</Label>
                          <Input
                            value={dimensions}
                            onChange={(e) => setDimensions(e.target.value)}
                            placeholder="30x20x15"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">
                            {tr("Réf. manifeste / remise", "مرجع التسليم")}
                          </Label>
                          <Input
                            value={carrierRef}
                            onChange={(e) => setCarrierRef(e.target.value)}
                            placeholder="MAN-2026-001"
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={!allPicked || packMut.isPending}
                          onClick={() => packMut.mutate(false)}
                        >
                          <PackageCheck className="h-4 w-4 me-1.5" />
                          {tr("Valider Packing", "تأكيد التغليف")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!allPicked || packMut.isPending}
                          onClick={() => packMut.mutate(true)}
                        >
                          <Truck className="h-4 w-4 me-1.5" />
                          {tr("Valider & Remettre au transporteur", "تأكيد وتسليم للناقل")}
                        </Button>
                      </div>
                    </div>

                    {/* Scan Audit Log */}
                    {(scanLogsQ.data ?? []).length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t">
                        <h4 className="text-xs font-semibold text-muted-foreground">
                          {tr("Journal des scans", "سجل المسح الضوئي")}
                        </h4>
                        <div className="space-y-1 max-h-40 overflow-y-auto">
                          {(scanLogsQ.data ?? []).map((log) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between text-xs border-b pb-1 last:border-0"
                            >
                              <div className="flex items-center gap-2">
                                <Badge
                                  variant={log.outcome === "accepted" ? "default" : "destructive"}
                                  className="text-[10px]"
                                >
                                  {log.outcome}
                                </Badge>
                                <span className="font-mono">{log.scanned_code}</span>
                              </div>
                              <span className="text-muted-foreground">
                                {formatDate(log.created_at, locale)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
