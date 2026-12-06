import { useExportGuard } from "@/hooks/use-export-guard";
import { CarrierFollowUpPanel } from "@/components/admin/delivery/CarrierFollowUpPanel";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Banknote,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  PlugZap,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Truck,
  Wallet,
  Webhook,
  X,
} from "lucide-react";
import { AdminFilterBar, AdminKpiCard, useAdminConfirm } from "@/components/admin/ui";
import {
  CarrierApiConfigList,
  CarrierApiDispatchDialog,
} from "@/components/admin/delivery/CarrierApiPanel";
import { DeliveryZonesPanel } from "@/components/admin/delivery/DeliveryZonesPanel";
import { CodAgingPerformancePanel } from "@/components/admin/delivery/CodAgingPerformancePanel";
import { CodRemittancesPanel } from "@/components/admin/delivery/CodRemittancesPanel";
import { syncCarrierTracking } from "@/lib/ops/carrier.functions";
import {
  buildThermalLabelHtml,
  normalizeTunisianPhone,
  openPrintableWindow,
} from "@/lib/ops/tunisia-ops";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { CarrierManifestExportButton } from "@/components/admin/DbExportsAndExpensesPanel";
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
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import {
  addCodBlacklistEntry,
  createDeliveryProvider,
  createDeliveryShipment,
  deleteCodBlacklistEntry,
  deleteDeliveryProvider,
  deleteDeliveryShipment,
  fetchCarrierWebhookLogs,
  fetchCodBlacklist,
  fetchDeliveryProviders,
  fetchDeliveryShipments,
  fetchOrdersForDispatch,
  reconcileCodShipmentRpc,
  updateDeliveryProvider,
  updateDeliveryShipmentStatus,
  type DeliveryProviderRow,
  type DeliveryShipmentRow,
} from "@/lib/ops/ops-api";

export const Route = createFileRoute("/_authenticated/admin/delivery")({
  head: () => ({
    meta: [
      { title: "Livraison & Réconciliation COD — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DeliveryPage,
});

const SHIP_STATUS_LABELS: Record<DeliveryShipmentRow["status"], [string, string]> = {
  created: ["Créé", "تم الإنشاء"],
  picked_up: ["Ramassé", "تم الاستلام"],
  in_transit: ["En transit", "في الطريق"],
  out_for_delivery: ["En livraison", "قيد التوصيل"],
  delivered: ["Livré", "تم التوصيل"],
  failed_delivery: ["Échec livraison", "فشل التوصيل"],
  returned_to_origin: ["Retour expéditeur", "مُرجع للمرسل"],
  lost: ["Perdu", "مفقود"],
  damaged: ["Endommagé", "متضرر"],
};

function DeliveryPage() {
  const { tr, locale } = useI18n();
  const canExport = useExportGuard("delivery.manage");
  const { data: storeSettings } = useQuery(storeSettingsQuery());
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [shipSearch, setShipSearch] = useState("");
  const [shipStatusFilter, setShipStatusFilter] = useState<string>("__all__");
  const [createOpen, setCreateOpen] = useState(false);
  const [apiDispatchOpen, setApiDispatchOpen] = useState(false);
  const [providerOpen, setProviderOpen] = useState(false);
  const [newProv, setNewProv] = useState({
    code: "",
    name: "",
    adapter_type: "csv" as DeliveryProviderRow["adapter_type"],
    default_fee_tnd: "7.000",
    cod_commission_pct: "1",
    return_fee_tnd: "5.000",
    api_base_url: "",
  });
  const [orderId, setOrderId] = useState("");
  const [providerId, setProviderId] = useState("");
  const [tracking, setTracking] = useState("");
  const [notes, setNotes] = useState("");
  const [blPhone, setBlPhone] = useState("");
  const [blReason, setBlReason] = useState("Refus répétés COD");
  const [blLevel, setBlLevel] = useState<"blocked" | "caution">("blocked");

  const providersQ = useQuery({
    queryKey: ["ops", "delivery-providers"],
    queryFn: fetchDeliveryProviders,
  });
  const shipmentsQ = useQuery({
    queryKey: ["ops", "delivery-shipments"],
    queryFn: fetchDeliveryShipments,
  });
  const ordersQ = useQuery({
    queryKey: ["ops", "orders-for-dispatch"],
    queryFn: fetchOrdersForDispatch,
  });
  const blacklistQ = useQuery({
    queryKey: ["ops", "cod-blacklist"],
    queryFn: fetchCodBlacklist,
  });
  const webhookLogsQ = useQuery({
    queryKey: ["ops", "carrier-webhook-logs"],
    queryFn: fetchCarrierWebhookLogs,
  });

  const syncMut = useMutation({
    mutationFn: (shipmentId?: string) =>
      syncCarrierTracking({ data: shipmentId ? { shipmentId } : {} }),
    onSuccess: (res) => {
      toast.success(
        tr(
          `Suivi synchronisé : ${res.checked} colis vérifié(s), ${res.updated} mis à jour.`,
          `تمت المزامنة: ${res.checked} طرد تم فحصه، ${res.updated} تم تحديثه.`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
      qc.invalidateQueries({ queryKey: ["ops", "carrier-webhook-logs"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const addBlMut = useMutation({
    mutationFn: () =>
      addCodBlacklistEntry({
        phone_normalized: normalizeTunisianPhone(blPhone),
        phone_display: blPhone,
        risk_level: blLevel,
        reason: blReason,
      }),
    onSuccess: () => {
      setBlPhone("");
      toast.success(tr("Numéro ajouté à la liste noire COD", "تمت إضافة الرقم للقائمة السوداء"));
      qc.invalidateQueries({ queryKey: ["ops", "cod-blacklist"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delBlMut = useMutation({
    mutationFn: deleteCodBlacklistEntry,
    onSuccess: () => {
      toast.success(tr("Numéro retiré de la liste noire", "تمت إزالة الرقم"));
      qc.invalidateQueries({ queryKey: ["ops", "cod-blacklist"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const createMut = useMutation({
    mutationFn: () => {
      const ord = ordersQ.data?.find((o) => o.id === orderId);
      const prov = providersQ.data?.find((p) => p.id === providerId);
      if (!ord || !prov)
        throw new Error(
          tr("Choisissez une commande et un transporteur.", "اختر طلبية وشركة توصيل."),
        );
      return createDeliveryShipment({
        order_id: ord.id,
        order_reference: ord.reference,
        customer_name: ord.customer_name,
        customer_phone: ord.phone,
        city: ord.city,
        address: ord.address,
        provider: prov,
        cod_amount_tnd: Number(ord.total),
        tracking_number: tracking,
        notes,
      });
    },
    onSuccess: () => {
      setCreateOpen(false);
      setOrderId("");
      setTracking("");
      setNotes("");
      toast.success(
        tr("Colis créé et assigné au transporteur", "تم إنشاء الطرد وتعيين شركة التوصيل"),
      );
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, st }: { id: string; st: DeliveryShipmentRow["status"] }) =>
      updateDeliveryShipmentStatus(id, st),
    onSuccess: ({ refused }) => {
      if (refused) {
        toast.warning(
          tr(
            `Colis mis à jour, commande inchangée : ${dbErrorMessage(new Error(refused))}`,
            `تم تحديث الطرد دون تغيير الطلب: ${dbErrorMessage(new Error(refused))}`,
          ),
        );
      } else toast.success(tr("Statut colis mis à jour", "تم تحديث حالة الطرد"));
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const reconcileMut = useMutation({
    mutationFn: reconcileCodShipmentRpc,
    onSuccess: () => {
      toast.success(tr("COD réconcilié et journalisé !", "تمت تسوية الدفع عند الاستلام!"));
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const providerMut = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<
        Pick<
          DeliveryProviderRow,
          "default_fee_tnd" | "cod_commission_pct" | "return_fee_tnd" | "api_base_url" | "is_active"
        >
      >;
    }) => updateDeliveryProvider(id, patch),
    onSuccess: () => {
      toast.success(tr("Transporteur mis à jour", "تم تحديث شركة التوصيل"));
      qc.invalidateQueries({ queryKey: ["ops", "delivery-providers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const createProvMut = useMutation({
    mutationFn: () =>
      createDeliveryProvider({
        code: newProv.code || newProv.name,
        name: newProv.name,
        adapter_type: newProv.adapter_type,
        default_fee_tnd: Number(newProv.default_fee_tnd || 0),
        cod_commission_pct: Number(newProv.cod_commission_pct || 0),
        return_fee_tnd: Number(newProv.return_fee_tnd || 0),
        api_base_url: newProv.api_base_url || null,
      }),
    onSuccess: () => {
      setProviderOpen(false);
      setNewProv({
        code: "",
        name: "",
        adapter_type: "csv",
        default_fee_tnd: "7.000",
        cod_commission_pct: "1",
        return_fee_tnd: "5.000",
        api_base_url: "",
      });
      toast.success(tr("Transporteur ajouté", "تمت إضافة شركة التوصيل"));
      qc.invalidateQueries({ queryKey: ["ops", "delivery-providers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delProvMut = useMutation({
    mutationFn: deleteDeliveryProvider,
    onSuccess: () => {
      toast.success(tr("Transporteur supprimé", "تم حذف شركة التوصيل"));
      qc.invalidateQueries({ queryKey: ["ops", "delivery-providers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delShipMut = useMutation({
    mutationFn: deleteDeliveryShipment,
    onSuccess: () => {
      toast.success(tr("Colis supprimé", "تم حذف الطرد"));
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const shipments = useMemo(() => shipmentsQ.data ?? [], [shipmentsQ.data]);

  const filteredShipments = useMemo(() => {
    const term = shipSearch.trim().toLowerCase();
    return shipments.filter((s) => {
      if (shipStatusFilter !== "__all__" && s.status !== shipStatusFilter) return false;
      if (!term) return true;
      return (
        s.order_reference.toLowerCase().includes(term) ||
        (s.tracking_number ?? "").toLowerCase().includes(term) ||
        s.customer_name.toLowerCase().includes(term) ||
        s.customer_phone.toLowerCase().includes(term) ||
        s.city.toLowerCase().includes(term) ||
        (s.delivery_providers?.name ?? "").toLowerCase().includes(term)
      );
    });
  }, [shipments, shipSearch, shipStatusFilter]);

  const codKpis = useMemo(() => {
    const totalCod = shipments.reduce((s, x) => s + Number(x.cod_amount_tnd), 0);
    const totalFees = shipments.reduce(
      (s, x) => s + Number(x.carrier_fee_tnd) + Number(x.carrier_commission_tnd),
      0,
    );
    const reconciledNet = shipments
      .filter((x) => x.reconciliation_status === "reconciled")
      .reduce((s, x) => s + Number(x.net_payable_tnd), 0);
    const pendingNet = shipments
      .filter(
        (x) =>
          x.reconciliation_status !== "reconciled" &&
          !["returned_to_origin", "lost", "damaged"].includes(x.status),
      )
      .reduce((s, x) => s + Number(x.net_payable_tnd), 0);
    return { totalCod, totalFees, reconciledNet, pendingNet };
  }, [shipments]);

  async function exportCarrierCsv() {
    if (!canExport()) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("export_carrier_manifest", {
        _status: "all",
      });
      if (error) throw error;
      const rows = (data ?? []) as Record<string, unknown>[];
      if (!rows.length) {
        toast.error(tr("Aucune expédition à exporter.", "لا توجد شحنات للتصدير."));
        return;
      }
      const cols = [
        "Reference",
        "Destinataire",
        "Telephone",
        "Gouvernorat",
        "Adresse",
        "Montant COD (TND)",
        "Transporteur",
        "Tracking",
      ];
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv =
        "\uFEFF" +
        [cols.map(esc).join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join(
          "\n",
        );
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bordereau-transporteur-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        tr(`Bordereau téléchargé (${rows.length} expéditions)`, `تم تنزيل البيان (${rows.length})`),
      );
    } catch (e) {
      toast.error(dbErrorMessage(e));
    }
  }

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Truck}
        title={tr(
          "Livraison, Transporteurs & Réconciliation COD",
          "التوصيل وشركات الشحن وتسوية COD",
        )}
        description={tr(
          "Adaptateurs transporteurs Tunisie (First Delivery, Aramex, Navex), bordereaux CSV et rapprochement des encaissements COD.",
          "إدارة شركات التوصيل التونسية، تصدير ملفات CSV وتسوية مبالغ الدفع عند الاستلام.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={syncMut.isPending}
              onClick={() => syncMut.mutate(undefined)}
            >
              {syncMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {tr("Synchroniser suivi (API)", "مزامنة التتبع (API)")}
            </Button>
            <Button variant="outline" onClick={exportCarrierCsv}>
              <Download /> {tr("Export CSV", "تصدير CSV")}
            </Button>
            <Button variant="secondary" onClick={() => setApiDispatchOpen(true)}>
              <PlugZap className="h-4 w-4" />
              {tr("Expédier via API", "إرسال عبر API")}
            </Button>
            <Button
              onClick={() => {
                setProviderId(providersQ.data?.[0]?.id ?? "");
                setOrderId(ordersQ.data?.[0]?.id ?? "");
                setCreateOpen(true);
              }}
            >
              <Plus /> {tr("Créer un colis", "إنشاء طرد")}
            </Button>
          </div>
        }
      />
      <CarrierApiDispatchDialog
        open={apiDispatchOpen}
        onOpenChange={setApiDispatchOpen}
        orders={(ordersQ.data ?? []).map((o) => ({
          id: o.id,
          reference: o.reference,
          customer_name: o.customer_name,
          city: o.city,
          total: Number(o.total),
          status: String(o.status),
        }))}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminKpiCard
          icon={Banknote}
          label={tr("Montant COD total", "إجمالي COD")}
          value={formatTND(codKpis.totalCod, locale)}
          hint={tr(`${shipments.length} colis suivis`, `${shipments.length} طرد`)}
          tone="primary"
        />
        <AdminKpiCard
          icon={Truck}
          label={tr("Frais & commissions", "مصاريف وعمولات التوصيل")}
          value={formatTND(codKpis.totalFees, locale)}
          tone="warning"
        />
        <AdminKpiCard
          icon={CheckCircle2}
          label={tr("Net COD réconcilié", "صافي COD المسوّى")}
          value={formatTND(codKpis.reconciledNet, locale)}
          tone="success"
        />
        <AdminKpiCard
          icon={Clock}
          label={tr("En attente de règlement", "في انتظار التحصيل")}
          value={formatTND(codKpis.pendingNet, locale)}
          tone={codKpis.pendingNet > 0 ? "info" : "neutral"}
        />
      </div>

      <Tabs defaultValue="shipments" className="space-y-5">
        <div className="rounded-xl border bg-card p-1.5 shadow-card">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
            <TabsTrigger
              value="shipments"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {tr("Expéditions & Suivi", "الشحنات والتتبع")} ({shipments.length})
            </TabsTrigger>
            <TabsTrigger
              value="cod"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {tr("Réconciliation COD", "تسوية COD")}
            </TabsTrigger>
            <TabsTrigger
              value="performance"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {tr("Ancienneté & Perf.", "الأقدمية والأداء")}
            </TabsTrigger>
            <TabsTrigger
              value="disputes"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {tr("Suivi & litiges", "التتبع والنزاعات")}
            </TabsTrigger>
            <TabsTrigger
              value="zones"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {tr("Zones & Tarifs", "المناطق والتعريفات")}
            </TabsTrigger>
            <TabsTrigger
              value="providers"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {tr("Transporteurs TN", "شركات التوصيل")} ({providersQ.data?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger
              value="carrier-api"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <PlugZap className="me-1 h-3.5 w-3.5" />
              {tr("API Transporteurs", "ربط API")}
            </TabsTrigger>
            <TabsTrigger
              value="blacklist"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <ShieldAlert className="me-1 h-3.5 w-3.5" />
              {tr("Liste Noire COD", "القائمة السوداء")} ({blacklistQ.data?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger
              value="webhooks"
              className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <Webhook className="me-1 h-3.5 w-3.5" />
              {tr("Webhooks", "Webhook")} ({webhookLogsQ.data?.length ?? 0})
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="shipments">
          <div className="mb-3 flex justify-end">
            <CarrierManifestExportButton />
          </div>
          {shipments.length > 0 && (
            <AdminFilterBar>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={shipSearch}
                  onChange={(e) => setShipSearch(e.target.value)}
                  placeholder={tr(
                    "Réf., n° de suivi, client, ville, transporteur…",
                    "مرجع، رقم تتبع، حريف، مدينة…",
                  )}
                  className="h-9 ps-9 text-sm"
                />
              </div>
              <Select value={shipStatusFilter} onValueChange={setShipStatusFilter}>
                <SelectTrigger className="h-9 w-48 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">
                    {tr("Tous les statuts colis", "كل حالات الطرود")}
                  </SelectItem>
                  {(Object.keys(SHIP_STATUS_LABELS) as DeliveryShipmentRow["status"][]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {tr(SHIP_STATUS_LABELS[k][0], SHIP_STATUS_LABELS[k][1])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(shipSearch || shipStatusFilter !== "__all__") && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-9 text-xs"
                  onClick={() => {
                    setShipSearch("");
                    setShipStatusFilter("__all__");
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  {tr("Réinitialiser", "إعادة ضبط")}
                </Button>
              )}
            </AdminFilterBar>
          )}
          {shipmentsQ.error ? (
            <ErrorState error={shipmentsQ.error} onRetry={() => shipmentsQ.refetch()} />
          ) : shipmentsQ.isLoading ? (
            <Skeleton className="h-72 rounded-xl" />
          ) : !filteredShipments.length ? (
            <EmptyState
              icon={Truck}
              title={tr("Aucun colis expédié", "لا توجد طرود بعد")}
              description={tr(
                "Créez un bordereau depuis une commande confirmée et exportez-le vers votre transporteur tunisien.",
                "أنشئ طرداً من طلبية مؤكدة وصدّره إلى شركة التوصيل.",
              )}
              action={
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus /> {tr("Créer un colis", "إنشاء طرد")}
                </Button>
              }
            />
          ) : (
            <div className="overflow-hidden rounded-xl border bg-card shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 text-start">
                        {tr("Commande / Tracking", "الطلبية / التتبع")}
                      </th>
                      <th className="px-4 py-3 text-start">
                        {tr("Client & Ville", "الحريف والمدينة")}
                      </th>
                      <th className="px-4 py-3 text-start">{tr("Transporteur", "الناقل")}</th>
                      <th className="px-4 py-3 text-end">{tr("COD (DT)", "المبلغ")}</th>
                      <th className="px-4 py-3 text-start">
                        {tr("Statut livraison", "حالة التوصيل")}
                      </th>
                      <th className="px-4 py-3 text-end" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredShipments.map((s) => (
                      <tr key={s.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <Link
                            to="/admin/orders/$orderId"
                            params={{ orderId: s.order_id }}
                            className="font-mono font-bold text-primary hover:underline"
                          >
                            {s.order_reference}
                          </Link>
                          <div className="mt-0.5 flex items-center gap-1 font-mono text-xs text-muted-foreground">
                            <span>{s.tracking_number || "—"}</span>
                            {s.tracking_number && (
                              <button
                                type="button"
                                className="hover:text-primary"
                                onClick={() => {
                                  void navigator.clipboard.writeText(s.tracking_number!);
                                  toast.success(tr("N° de suivi copié", "تم نسخ رقم التتبع"));
                                }}
                                aria-label="Copier"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{s.customer_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {s.city} · <span dir="ltr">{s.customer_phone}</span>
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">{s.delivery_providers?.name ?? "—"}</td>
                        <td className="px-4 py-3 text-end font-semibold tabular-nums">
                          {formatTND(Number(s.cod_amount_tnd), locale)}
                        </td>
                        <td className="px-4 py-3">
                          <Select
                            value={s.status}
                            onValueChange={(v) =>
                              statusMut.mutate({ id: s.id, st: v as DeliveryShipmentRow["status"] })
                            }
                          >
                            <SelectTrigger className="h-8 w-44 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(
                                Object.keys(SHIP_STATUS_LABELS) as DeliveryShipmentRow["status"][]
                              ).map((k) => (
                                <SelectItem key={k} value={k}>
                                  {tr(SHIP_STATUS_LABELS[k][0], SHIP_STATUS_LABELS[k][1])}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="flex items-center justify-end gap-1">
                            {s.status !== "delivered" && s.status !== "returned_to_origin" && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-primary"
                                disabled={syncMut.isPending}
                                title={tr("Synchroniser le suivi via API", "مزامنة التتبع عبر API")}
                                aria-label={tr("Synchroniser suivi API", "مزامنة التتبع")}
                                onClick={() => syncMut.mutate(s.id)}
                              >
                                <RefreshCw className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label={tr("Étiquette 10×15", "ملصق 10×15")}
                              onClick={() =>
                                openPrintableWindow(
                                  buildThermalLabelHtml({
                                    lang: locale,
                                    storeName: storeSettings?.store_name || "Maison Noura",
                                    orderReference: s.order_reference,
                                    trackingNumber: s.tracking_number,
                                    carrierName: s.delivery_providers?.name ?? null,
                                    customerName: s.customer_name,
                                    phone: s.customer_phone,
                                    city: s.city,
                                    address: s.address,
                                    codAmountTnd: Number(s.cod_amount_tnd),
                                  }),
                                )
                              }
                            >
                              <Printer className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive"
                              aria-label={tr("Supprimer", "حذف")}
                              onClick={() =>
                                confirm({
                                  title: tr(
                                    `Supprimer l'expédition ${s.order_reference} ?`,
                                    `حذف الطرد ${s.order_reference}؟`,
                                  ),
                                  confirmLabel: tr("Supprimer", "حذف"),
                                  destructive: true,
                                  requireReason: true,
                                  onConfirm: (reason) => delShipMut.mutate({ id: s.id, reason }),
                                })
                              }
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="zones">
          <DeliveryZonesPanel />
        </TabsContent>

        <TabsContent value="performance">
          <CodAgingPerformancePanel shipments={shipmentsQ.data ?? []} />
        </TabsContent>

        <TabsContent value="carrier-api">
          <CarrierApiConfigList />
        </TabsContent>

        <TabsContent value="cod" className="space-y-5">
          <CodRemittancesPanel providers={providersQ.data ?? []} shipments={shipments} />
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-start">{tr("Référence", "المرجع")}</th>
                    <th className="px-4 py-3 text-end">{tr("COD collecté", "المبلغ المحصل")}</th>
                    <th className="px-4 py-3 text-end">{tr("Frais + Comm.", "المصاريف")}</th>
                    <th className="px-4 py-3 text-end">{tr("Net payable", "الصافي المستحق")}</th>
                    <th className="px-4 py-3 text-start">{tr("Rapprochement", "التسوية")}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shipments.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold">{s.order_reference}</p>
                        <p className="text-xs text-muted-foreground">
                          {s.delivery_providers?.name} · {formatDate(s.created_at, locale)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums">
                        {formatTND(Number(s.cod_amount_tnd), locale)}
                      </td>
                      <td className="px-4 py-3 text-end text-xs text-muted-foreground tabular-nums">
                        {formatTND(
                          Number(s.carrier_fee_tnd) + Number(s.carrier_commission_tnd),
                          locale,
                        )}
                      </td>
                      <td className="px-4 py-3 text-end font-semibold text-primary tabular-nums">
                        {formatTND(Number(s.net_payable_tnd), locale)}
                      </td>
                      <td className="px-4 py-3">
                        {s.reconciliation_status === "reconciled" ? (
                          <Badge className="gap-1 bg-emerald-600">
                            <CheckCircle2 className="h-3 w-3" />
                            {tr("Réconcilié", "مسوّى")}
                          </Badge>
                        ) : (
                          <Badge variant="outline">{tr("En attente", "قيد الانتظار")}</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        {s.reconciliation_status !== "reconciled" && (
                          <Button
                            size="sm"
                            disabled={reconcileMut.isPending || s.status !== "delivered"}
                            title={
                              s.status !== "delivered"
                                ? tr(
                                    "Disponible uniquement une fois le colis livré",
                                    "متاح فقط بعد تسليم الطرد",
                                  )
                                : undefined
                            }
                            onClick={() => reconcileMut.mutate(s.id)}
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            {tr("Réconcilier COD", "تسوية COD")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!shipments.length && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                        {tr("Aucune expédition COD à réconcilier.", "لا توجد شحنات COD للتسوية.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="providers" className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setProviderOpen(true)}>
              <Plus className="h-4 w-4" /> {tr("Nouveau transporteur", "شركة توصيل جديدة")}
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {(providersQ.data ?? []).map((prov) => (
              <ProviderCard
                key={prov.id}
                provider={prov}
                saving={providerMut.isPending}
                onSave={(patch) => providerMut.mutate({ id: prov.id, patch })}
                onDelete={() =>
                  confirm({
                    title: tr(
                      `Supprimer le transporteur « ${prov.name} » ?`,
                      `حذف شركة التوصيل « ${prov.name} »؟`,
                    ),
                    confirmLabel: tr("Supprimer", "حذف"),
                    destructive: true,
                    onConfirm: () => delProvMut.mutate(prov.id),
                  })
                }
              />
            ))}
          </div>
        </TabsContent>

        <TabsContent value="blacklist" className="space-y-4">
          <form
            className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!normalizeTunisianPhone(blPhone)) return;
              addBlMut.mutate();
            }}
          >
            <Input
              required
              dir="ltr"
              placeholder="+216 22 000 000"
              value={blPhone}
              onChange={(e) => setBlPhone(e.target.value)}
            />
            <Select value={blLevel} onValueChange={(v) => setBlLevel(v as "blocked" | "caution")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="blocked">{tr("Bloqué (Liste Noire)", "محظور")}</SelectItem>
                <SelectItem value="caution">{tr("Sous surveillance", "تحت المراقبة")}</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={blReason}
              onChange={(e) => setBlReason(e.target.value)}
              placeholder={tr("Motif (ex. 3 refus COD)", "السبب")}
            />
            <Button type="submit" disabled={addBlMut.isPending}>
              <Plus className="h-4 w-4" /> {tr("Ajouter à la liste", "إضافة للقائمة")}
            </Button>
          </form>

          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">{tr("Téléphone", "الهاتف")}</th>
                  <th className="px-4 py-3 text-start">{tr("Niveau", "المستوى")}</th>
                  <th className="px-4 py-3 text-start">{tr("Motif", "السبب")}</th>
                  <th className="px-4 py-3 text-end" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {(blacklistQ.data ?? []).map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono font-semibold" dir="ltr">
                      {b.phone_display}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={b.risk_level === "blocked" ? "destructive" : "outline"}>
                        {b.risk_level === "blocked"
                          ? tr("Bloqué", "محظور")
                          : tr("Surveillance", "مراقبة")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{b.reason}</td>
                    <td className="px-4 py-3 text-end">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        onClick={() => delBlMut.mutate(b.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {!(blacklistQ.data ?? []).length && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                      {tr("Aucun numéro en liste noire COD.", "لا توجد أرقام في القائمة السوداء.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="disputes">
          <CarrierFollowUpPanel shipments={shipments} />
        </TabsContent>

        <TabsContent value="webhooks" className="space-y-4">
          <div className="rounded-2xl border border-primary/25 bg-primary-soft/30 p-4 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-sm">
                {tr("Endpoint Webhook Transporteurs Tunisie", "رابط Webhook لشركات التوصيل")}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const url = `${window.location.origin}/api/carrier-webhook`;
                  navigator.clipboard.writeText(url);
                  toast.success(tr("URL Webhook copiée", "تم نسخ الرابط"));
                }}
              >
                <Copy className="h-3.5 w-3.5" /> {tr("Copier URL", "نسخ الرابط")}
              </Button>
            </div>
            <code className="block overflow-x-auto rounded bg-background px-3 py-1.5">
              {typeof window !== "undefined"
                ? `${window.location.origin}/api/carrier-webhook`
                : "https://greenshop-drab.vercel.app/api/carrier-webhook"}
            </code>
          </div>
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <table className="w-full text-xs">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-start">Date</th>
                  <th className="px-4 py-2.5 text-start">{tr("Transporteur", "الناقل")}</th>
                  <th className="px-4 py-2.5 text-start">Tracking / Réf</th>
                  <th className="px-4 py-2.5 text-start">Statut</th>
                  <th className="px-4 py-2.5 text-end">Auth</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(webhookLogsQ.data ?? []).map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-2 text-muted-foreground">
                      {formatDate(w.created_at, locale, true)}
                    </td>
                    <td className="px-4 py-2 font-mono">{w.provider_code}</td>
                    <td className="px-4 py-2 font-mono">
                      {w.tracking_number || w.order_reference || "—"}
                    </td>
                    <td className="px-4 py-2">{w.reported_status}</td>
                    <td className="px-4 py-2 text-end">
                      <Badge variant={w.accepted ? "secondary" : "destructive"}>
                        {w.accepted ? "OK" : "Rejeté"}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {!(webhookLogsQ.data ?? []).length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      {tr("Aucun événement webhook reçu.", "لم يتم استلام أي إشعار Webhook بعد.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Create Shipment Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Créer une expédition transporteur", "إنشاء طرد توصيل")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>{tr("Commande client", "طلبية الحريف")}</Label>
              <Select value={orderId} onValueChange={setOrderId}>
                <SelectTrigger>
                  <SelectValue placeholder={tr("Choisir une commande…", "اختر طلبية…")} />
                </SelectTrigger>
                <SelectContent>
                  {(ordersQ.data ?? []).map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.reference} — {o.customer_name} ({o.city} ·{" "}
                      {formatTND(Number(o.total), locale)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Transporteur", "شركة التوصيل")}</Label>
              <Select value={providerId} onValueChange={setProviderId}>
                <SelectTrigger>
                  <SelectValue placeholder={tr("Choisir un transporteur…", "اختر شركة…")} />
                </SelectTrigger>
                <SelectContent>
                  {(providersQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({Number(p.default_fee_tnd).toFixed(3)} DT · {p.cod_commission_pct}%
                      COD)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>
                {tr("N° de suivi (optionnel, généré auto sinon)", "رقم التتبع (اختياري)")}
              </Label>
              <Input dir="ltr" value={tracking} onChange={(e) => setTracking(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={createMut.isPending || !orderId || !providerId}
              onClick={() => createMut.mutate()}
            >
              {createMut.isPending && <Loader2 className="animate-spin" />}
              {tr("Créer le colis", "إنشاء الطرد")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Create Provider Dialog */}
      <Dialog open={providerOpen} onOpenChange={setProviderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Nouveau transporteur Tunisie", "إضافة شركة توصيل")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Nom *", "الاسم *")}</Label>
              <Input
                value={newProv.name}
                onChange={(e) => setNewProv({ ...newProv, name: e.target.value })}
                placeholder="Ex: Droppex / Best Delivery"
              />
            </div>
            <div className="space-y-1">
              <Label>Code</Label>
              <Input
                dir="ltr"
                value={newProv.code}
                onChange={(e) => setNewProv({ ...newProv, code: e.target.value })}
                placeholder="droppex"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Type", "النوع")}</Label>
              <Select
                value={newProv.adapter_type}
                onValueChange={(v) =>
                  setNewProv({ ...newProv, adapter_type: v as DeliveryProviderRow["adapter_type"] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="csv">CSV</SelectItem>
                  <SelectItem value="api">API</SelectItem>
                  <SelectItem value="manual">Manuel</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Frais livraison (DT)", "رسوم التوصيل")}</Label>
              <Input
                type="number"
                step="0.001"
                value={newProv.default_fee_tnd}
                onChange={(e) => setNewProv({ ...newProv, default_fee_tnd: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Frais retour (DT)", "رسوم الإرجاع")}</Label>
              <Input
                type="number"
                step="0.001"
                value={newProv.return_fee_tnd}
                onChange={(e) => setNewProv({ ...newProv, return_fee_tnd: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProviderOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={createProvMut.isPending || !newProv.name.trim()}
              onClick={() => createProvMut.mutate()}
            >
              {createProvMut.isPending && <Loader2 className="animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProviderCard({
  provider,
  saving,
  onSave,
  onDelete,
}: {
  provider: DeliveryProviderRow;
  saving: boolean;
  onSave: (
    patch: Partial<
      Pick<
        DeliveryProviderRow,
        "default_fee_tnd" | "cod_commission_pct" | "return_fee_tnd" | "api_base_url" | "is_active"
      >
    >,
  ) => void;
  onDelete: () => void;
}) {
  const { tr } = useI18n();
  const [fee, setFee] = useState(String(provider.default_fee_tnd));
  const [comm, setComm] = useState(String(provider.cod_commission_pct));
  const [retFee, setRetFee] = useState(String(provider.return_fee_tnd));
  const [apiUrl, setApiUrl] = useState(provider.api_base_url ?? "");

  return (
    <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{provider.name}</p>
          <div className="mt-1 flex gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px]">
              {provider.code}
            </Badge>
            <Badge variant="secondary" className="uppercase text-[10px]">
              {provider.adapter_type}
            </Badge>
          </div>
        </div>
        <Switch checked={provider.is_active} onCheckedChange={(v) => onSave({ is_active: v })} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">{tr("Livraison (DT)", "التوصيل")}</Label>
          <Input
            type="number"
            step="0.001"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{tr("Comm. COD (%)", "عمولة %")}</Label>
          <Input
            type="number"
            step="0.1"
            value={comm}
            onChange={(e) => setComm(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{tr("Retour (DT)", "الإرجاع")}</Label>
          <Input
            type="number"
            step="0.001"
            value={retFee}
            onChange={(e) => setRetFee(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">{tr("Endpoint API (optionnel)", "رابط API (اختياري)")}</Label>
        <Input
          dir="ltr"
          placeholder="https://api.transporteur.tn/v1"
          value={apiUrl}
          onChange={(e) => setApiUrl(e.target.value)}
          className="h-8 text-xs"
        />
      </div>
      <div className="flex justify-between">
        <Button size="sm" variant="ghost" className="text-destructive" onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5" /> {tr("Supprimer", "حذف")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() =>
            onSave({
              default_fee_tnd: Number(fee || 0),
              cod_commission_pct: Number(comm || 0),
              return_fee_tnd: Number(retFee || 0),
              api_base_url: apiUrl.trim() || null,
            })
          }
        >
          {tr("Enregistrer", "حفظ")}
        </Button>
      </div>
    </div>
  );
}
