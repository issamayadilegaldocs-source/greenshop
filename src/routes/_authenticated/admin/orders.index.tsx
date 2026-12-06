import { useExportGuard } from "@/hooks/use-export-guard";
import { FullExportButton } from "@/components/admin/FullExportButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  ExternalLink,
  MessageCircle,
  Package,
  Phone,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DraftOrderDialog } from "@/components/admin/orders/DraftOrderDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EmptyState, ErrorState } from "@/components/admin/AdminShell";
import { AdminFilterBar, AdminStatusPill, useAdminConfirm } from "@/components/admin/ui";
import {
  OrderStatusBadge,
  OrderTimeline,
  PaymentStatusBadge,
} from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { ORDER_STATUS_LABELS, type OrderStatus, type PaymentStatus } from "@/lib/orders";
import {
  createDeliveryShipment,
  fetchCodBlacklist,
  fetchDeliveryProviders,
} from "@/lib/ops/ops-api";
import {
  buildBatchThermalLabelsHtml,
  buildPickingSlipHtml,
  buildThermalLabelHtml,
  normalizeTunisianPhone,
  openPrintableWindow,
} from "@/lib/ops/tunisia-ops";
import { cn } from "@/lib/utils";

type Period = "all" | "today" | "7d" | "30d";

/** ISO start of the period, null for "all". */
function periodStart(period: Period): string | null {
  if (period === "all") return null;
  const now = new Date();
  if (period === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  }
  return new Date(Date.now() - (period === "7d" ? 7 : 30) * 86400_000).toISOString();
}

export const Route = createFileRoute("/_authenticated/admin/orders/")({
  head: () => ({
    meta: [
      { title: "Commandes — Maison Noura" },
      { name: "description", content: "Gestion des commandes COD Maison Noura." },
      { property: "og:title", content: "Commandes — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  // ?view=unreachable etc.: lets the home page open a given saved view.
  validateSearch: (search: Record<string, unknown>): { view?: string } =>
    typeof search["view"] === "string" ? { view: search["view"] } : {},
  component: AdminOrdersPage,
});

const PAGE = 20;
const ALL = "__all__";
const IN_TRANSIT_GROUP = "__in_transit__";
const CLOSED_ISSUES_GROUP = "__issues__";
const SAVED_VIEWS_KEY = "maison-noura.admin.order-views.v1";

type SavedView = {
  name: string;
  filters: {
    status: string;
    paymentFilter: string;
    period: "all" | "today" | "7d" | "30d";
    cityFilter: string;
    carrierFilter: string;
    channelFilter: string;
    methodFilter: string;
  };
};

function loadSavedViews(): SavedView[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SAVED_VIEWS_KEY) ?? "[]");
    return Array.isArray(raw) ? (raw as SavedView[]) : [];
  } catch {
    return [];
  }
}

const TUNISIA_GOVERNORATES = [
  "Tunis",
  "Ariana",
  "Ben Arous",
  "Manouba",
  "Nabeul",
  "Zaghouan",
  "Bizerte",
  "Béja",
  "Jendouba",
  "Kef",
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

type OrderItemPreview = {
  id: string;
  sku?: string | null;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  image_url: string | null;
};

type ShipmentPreview = {
  id: string;
  tracking_number: string | null;
  status: string;
  delivery_providers?: { name: string } | null;
};

type OrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  city: string;
  address: string;
  instructions: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method?: string | null;
  channel?: string | null;
  total: number;
  subtotal: number;
  delivery_fee: number;
  discount_total: number;
  created_at: string;
  order_items?: OrderItemPreview[];
  delivery_shipments?: ShipmentPreview[];
  order_batch_allocations?: { origin_type: "IMPORT" | "LOCAL"; released_at: string | null }[];
};

function formatRelativeAge(iso: string, locale: "fr" | "ar") {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return locale === "ar" ? "الآن" : "À l'instant";
  if (diffMin < 60) return locale === "ar" ? `منذ ${diffMin} د` : `Il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return locale === "ar" ? `منذ ${diffH} س` : `Il y a ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  if (diffD <= 7) return locale === "ar" ? `منذ ${diffD} يوم` : `Il y a ${diffD} j`;
  return formatDate(iso, locale);
}

function buildBatchLabelsHtml(orders: OrderRow[], storeName: string, lang: "fr" | "ar"): string {
  return buildBatchThermalLabelsHtml(
    orders.map((o) => {
      const ship = o.delivery_shipments?.[0];
      return {
        lang,
        storeName,
        orderReference: o.reference,
        trackingNumber: ship?.tracking_number ?? null,
        carrierName: ship?.delivery_providers?.name ?? null,
        customerName: o.customer_name,
        phone: o.phone,
        city: o.city,
        address: o.address,
        codAmountTnd: Number(o.total),
        itemCount: o.order_items?.reduce((s, i) => s + i.quantity, 0) ?? 1,
      };
    }),
  );
}

function AdminOrdersPage() {
  const { tr, locale } = useI18n();
  const canExport = useExportGuard();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [q, setQ] = useState("");
  const [scanCode, setScanCode] = useState("");
  const [debounced, setDebounced] = useState("");
  const { view } = Route.useSearch();
  const [status, setStatus] = useState(view ?? ALL);
  useEffect(() => {
    if (!view) return;
    setStatus(view);
    setPeriod("all");
  }, [view]);
  const [carrierFilter, setCarrierFilter] = useState(ALL);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  useEffect(() => setSavedViews(loadSavedViews()), []);
  const providersQ = useQuery({
    queryKey: ["ops", "delivery-providers"],
    queryFn: fetchDeliveryProviders,
  });
  const [paymentFilter, setPaymentFilter] = useState(ALL);
  const [period, setPeriod] = useState<"all" | "today" | "7d" | "30d">(view ? "all" : "30d");
  const [cityFilter, setCityFilter] = useState(ALL);
  const [channelFilter, setChannelFilter] = useState(ALL);
  const [methodFilter, setMethodFilter] = useState(ALL);
  const [originFilter, setOriginFilter] = useState<"ALL" | "IMPORT" | "LOCAL">("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [minTotal, setMinTotal] = useState("");
  const [maxTotal, setMaxTotal] = useState("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [draftOpen, setDraftOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [quickOrder, setQuickOrder] = useState<OrderRow | null>(null);

  const { data: storeSettings } = useQuery(storeSettingsQuery());
  const blacklistQ = useQuery({ queryKey: ["ops", "cod-blacklist"], queryFn: fetchCodBlacklist });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    setPage(0);
    setSelectedIds([]);
  }, [
    debounced,
    status,
    paymentFilter,
    period,
    cityFilter,
    carrierFilter,
    channelFilter,
    methodFilter,
    originFilter,
    dateFrom,
    dateTo,
    minTotal,
    maxTotal,
  ]);

  // Live pipeline counts across all non-archived orders
  const countsQ = useQuery({
    queryKey: ["admin", "orders", "pipeline-counts", period],
    staleTime: 20_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let counts = (supabase as any).from("orders").select("status").is("archived_at", null);
      const from = periodStart(period);
      if (from) counts = counts.gte("created_at", from);
      const { data, error } = await counts.limit(3000);
      if (error) throw error;
      const rows = (data ?? []) as { status: OrderStatus }[];
      const map = {
        all: rows.length,
        pending: 0,
        unreachable: 0,
        confirmed: 0,
        preparing: 0,
        ready: 0,
        in_transit: 0,
        delivered: 0,
        issues: 0,
      };
      for (const r of rows) {
        const st = r.status as OrderStatus;
        if (st === "pending") map.pending++;
        else if (st === "unreachable") map.unreachable++;
        else if (st === "ready_to_ship") map.ready++;
        else if (st === "confirmed") map.confirmed++;
        else if (st === "preparing") map.preparing++;
        else if (st === "shipped" || st === "out_for_delivery") map.in_transit++;
        else if (st === "delivered") map.delivered++;
        else map.issues++; // cancelled, refused, return_in_progress, returned
      }
      return map;
    },
  });

  const list = useQuery({
    queryKey: [
      "admin",
      "orders",
      {
        debounced,
        status,
        paymentFilter,
        period,
        cityFilter,
        carrierFilter,
        channelFilter,
        methodFilter,
        originFilter,
        dateFrom,
        dateTo,
        minTotal,
        maxTotal,
        page,
      },
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let query = (supabase as any)
        .from("orders")
        .select(
          `id, reference, customer_name, phone, city, address, instructions, status, payment_status, payment_method, channel,
           total, subtotal, delivery_fee, discount_total, created_at,
           order_items(id, sku, product_name, variant_label, quantity, unit_price, line_total, image_url),
           delivery_shipments${carrierFilter !== ALL ? "!inner" : ""}(id, tracking_number, status, provider_id, delivery_providers(name)),
           order_batch_allocations(origin_type, released_at)`,
          { count: "exact" },
        )
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1);

      if (status === IN_TRANSIT_GROUP) {
        query = query.in("status", ["shipped", "out_for_delivery"]);
      } else if (status === CLOSED_ISSUES_GROUP) {
        query = query.in("status", ["cancelled", "refused", "return_in_progress", "returned"]);
      } else if (status !== ALL) {
        query = query.eq("status", status as OrderStatus);
      }

      if (paymentFilter !== ALL) {
        query = query.eq("payment_status", paymentFilter as PaymentStatus);
      }

      if (cityFilter !== ALL) {
        query = query.ilike("city", `%${cityFilter}%`);
      }

      if (carrierFilter !== ALL) {
        query = query.eq("delivery_shipments.provider_id", carrierFilter);
      }

      if (channelFilter !== ALL) {
        query = query.eq("channel", channelFilter);
      }

      if (methodFilter !== ALL) {
        query = query.eq("payment_method", methodFilter);
      }

      if (dateFrom) {
        query = query.gte("created_at", `${dateFrom}T00:00:00`);
      } else if (period !== "all" && !debounced) {
        // A search looks through every order, whatever its age.
        query = query.gte("created_at", periodStart(period)!);
      }

      if (dateTo) {
        query = query.lte("created_at", `${dateTo}T23:59:59`);
      }

      if (minTotal && Number.isFinite(Number(minTotal))) {
        query = query.gte("total", Number(minTotal));
      }
      if (maxTotal && Number.isFinite(Number(maxTotal))) {
        query = query.lte("total", Number(maxTotal));
      }

      if (debounced) {
        const like = `%${debounced.replace(/[%,()]/g, " ").trim()}%`;
        query = query.or(
          `reference.ilike.${like},customer_name.ilike.${like},phone.ilike.${like},city.ilike.${like}`,
        );
      }

      const { data, error, count } = await query;
      if (error) throw error;
      let rowsOut = (data ?? []) as OrderRow[];
      if (originFilter !== "ALL") {
        rowsOut = rowsOut.filter((o) =>
          (o.order_batch_allocations ?? []).some(
            (a) => !a.released_at && a.origin_type === originFilter,
          ),
        );
      }
      return { rows: rowsOut, total: originFilter === "ALL" ? (count ?? 0) : rowsOut.length };
    },
  });

  const quickConfirmMut = useMutation({
    mutationFn: async (orderIds: string[]) => {
      for (const id of orderIds) {
        const { error } = await supabase.rpc("update_order_status", {
          _order_id: id,
          _status: "confirmed",
          _note: "Confirmée depuis la liste des commandes",
        });
        if (error) throw error;
      }
      return orderIds.length;
    },
    onSuccess: (n) => {
      toast.success(tr(`${n} commande(s) confirmée(s)`, `تم تأكيد ${n} طلبية`));
      setSelectedIds([]);
      setQuickOrder(null);
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "nav-badges"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const assignMut = useMutation({
    mutationFn: async ({ orders, providerId }: { orders: OrderRow[]; providerId: string }) => {
      const provider = providersQ.data?.find((p) => p.id === providerId);
      if (!provider) return 0;
      for (const o of orders) {
        await createDeliveryShipment({
          order_id: o.id,
          order_reference: o.reference,
          customer_name: o.customer_name,
          customer_phone: o.phone,
          city: o.city,
          address: o.address,
          provider,
          cod_amount_tnd: Number(o.total),
        });
      }
      return orders.length;
    },
    onSuccess: (n) => {
      toast.success(tr(`${n} colis assigné(s)`, `تم تعيين ${n} طرد`));
      setSelectedIds([]);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
    // A partial failure still created some shipments: always refresh.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
    },
  });

  const moveMut = useMutation({
    mutationFn: async ({ id, to }: { id: string; to: OrderStatus }) => {
      const { error } = await supabase.rpc("update_order_status", { _order_id: id, _status: to });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Statut mis à jour", "تم تحديث الحالة"));
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const blacklistMap = useMemo(() => {
    const m = new Map<string, "blocked" | "caution">();
    for (const b of blacklistQ.data ?? []) {
      m.set(b.phone_normalized, b.risk_level);
    }
    return m;
  }, [blacklistQ.data]);

  const rows = list.data?.rows ?? [];
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE));
  const selectedOrders = useMemo(
    () => rows.filter((r) => selectedIds.includes(r.id)),
    [rows, selectedIds],
  );
  const selectedPending = selectedOrders.filter((r) => r.status === "pending");
  const assignable = selectedOrders.filter(
    (r) =>
      !r.delivery_shipments?.length &&
      ["confirmed", "preparing", "ready_to_ship"].includes(r.status),
  );

  const hasFilters =
    Boolean(debounced) ||
    status !== ALL ||
    paymentFilter !== ALL ||
    period !== "30d" ||
    cityFilter !== ALL ||
    carrierFilter !== ALL ||
    channelFilter !== ALL ||
    methodFilter !== ALL ||
    originFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    Boolean(minTotal) ||
    Boolean(maxTotal);

  const c = countsQ.data;
  const views = [
    { key: ALL, label: tr("Toutes", "الكل"), count: c?.all },
    { key: "pending", label: tr("À confirmer", "للتأكيد"), count: c?.pending },
    { key: "unreachable", label: tr("Injoignables", "غير متاحين"), count: c?.unreachable },
    { key: "confirmed", label: tr("Confirmées", "مؤكدة"), count: c?.confirmed },
    { key: "preparing", label: tr("En préparation", "قيد التحضير"), count: c?.preparing },
    { key: "ready_to_ship", label: tr("Prêtes à expédier", "جاهزة للشحن"), count: c?.ready },
    { key: IN_TRANSIT_GROUP, label: tr("En livraison", "في الطريق"), count: c?.in_transit },
    { key: "delivered", label: tr("Livrées", "تم التسليم"), count: c?.delivered },
    {
      key: CLOSED_ISSUES_GROUP,
      label: tr("Retours & annulées", "مرتجعة وملغاة"),
      count: c?.issues,
    },
  ];

  function persistViews(next: SavedView[]) {
    setSavedViews(next);
    window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next));
  }

  function saveCurrentView() {
    const base = views.find((v) => v.key === status)?.label ?? tr("Vue", "عرض");
    const city = cityFilter !== ALL ? ` · ${cityFilter}` : "";
    persistViews([
      ...savedViews,
      {
        name: `${base}${city} ${savedViews.length + 1}`,
        filters: {
          status,
          paymentFilter,
          period,
          cityFilter,
          carrierFilter,
          channelFilter,
          methodFilter,
        },
      },
    ]);
  }

  function applyView(v: SavedView) {
    setStatus(v.filters.status);
    setPaymentFilter(v.filters.paymentFilter);
    setPeriod(v.filters.period);
    setCityFilter(v.filters.cityFilter);
    setCarrierFilter(v.filters.carrierFilter);
    setChannelFilter(v.filters.channelFilter);
    setMethodFilter(v.filters.methodFilter);
  }

  function resetFilters() {
    setQ("");
    setStatus(ALL);
    setPaymentFilter(ALL);
    setPeriod("30d");
    setCityFilter(ALL);
    setCarrierFilter(ALL);
    setChannelFilter(ALL);
    setMethodFilter(ALL);
    setOriginFilter("ALL");
    setDateFrom("");
    setDateTo("");
    setMinTotal("");
    setMaxTotal("");
  }

  /** The one next step staff usually take from each status. */
  function nextStep(o: OrderRow) {
    const move = (to: OrderStatus) => () => moveMut.mutate({ id: o.id, to });
    const open = () => void navigate({ to: "/admin/orders/$orderId", params: { orderId: o.id } });
    const call = () => {
      window.location.href = `tel:+216${o.phone.replace(/\D/g, "").replace(/^216/, "")}`;
    };
    switch (o.status) {
      case "pending":
        return { label: tr("Appeler", "اتصال"), run: call };
      case "unreachable":
        return { label: tr("Rappeler", "معاودة الاتصال"), run: call };
      case "confirmed":
        return { label: tr("Préparer", "تحضير"), run: move("preparing") };
      case "preparing":
        return { label: tr("Prête", "جاهزة"), run: move("ready_to_ship") };
      case "ready_to_ship":
        return {
          label: tr("Remettre", "تسليم للناقل"),
          run: () =>
            confirm({
              title: tr(`Remettre ${o.reference} au livreur ?`, `تسليم ${o.reference} للناقل؟`),
              description: tr(
                "La commande passe à Expédiée. Ce statut ne peut pas être annulé.",
                "تتحول الطلبية إلى مشحونة ولا يمكن التراجع.",
              ),
              confirmLabel: tr("Expédier", "شحن"),
              onConfirm: move("shipped"),
            }),
        };
      case "shipped":
      case "out_for_delivery":
        return { label: tr("Suivre", "تتبع"), run: open };
      case "delivered":
        return o.payment_status === "unpaid"
          ? { label: tr("Encaisser", "تحصيل"), run: open }
          : { label: tr("Voir", "عرض"), run: open };
      default:
        return { label: tr("Voir", "عرض"), run: open };
    }
  }

  function toggleRow(id: string, checked: boolean) {
    setSelectedIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id),
    );
  }

  async function exportSelectedCsv(targetRows: OrderRow[]) {
    if (!canExport()) return;
    if (!targetRows.length) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("export_carrier_manifest", {
        _status: "all",
      });
      if (error) throw error;
      const selectedRefs = new Set(targetRows.map((o) => o.reference));
      const rows = ((data ?? []) as Record<string, unknown>[]).filter((r) =>
        selectedRefs.has(String(r["Reference"] ?? r["reference"] ?? "")),
      );
      if (!rows.length) {
        toast.info(tr("Aucune commande à exporter.", "لا توجد طلبات للتصدير."));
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
      a.download = `commandes-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        tr(`${rows.length} commande(s) exportée(s)`, `تم تصدير ${rows.length} طلبية`),
      );
    } catch (e) {
      toast.error(dbErrorMessage(e));
    }
  }

  function waUrl(o: OrderRow) {
    return `https://wa.me/216${o.phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent(
      `Bonjour ${o.customer_name}, concernant votre commande ${o.reference} (${storeSettings?.store_name || "Maison Noura"})…`,
    )}`;
  }

  return (
    <div>
      {confirmDialog}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold tracking-tight">{tr("Commandes", "الطلبات")}</h1>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11 font-semibold"
            disabled={!rows.length}
            onClick={() => exportSelectedCsv(selectedOrders.length ? selectedOrders : rows)}
          >
            <Download className="h-4 w-4" />
            {tr("Exporter", "تصدير")}
          </Button>
          <FullExportButton kind="orders" />
          <Button className="h-11 font-bold" onClick={() => setDraftOpen(true)}>
            <Plus className="h-4 w-4" />
            {tr("Nouvelle commande", "طلبية جديدة")}
          </Button>
        </div>
      </div>
      <DraftOrderDialog open={draftOpen} onOpenChange={setDraftOpen} />

      <div
        aria-label={tr("Vues enregistrées", "العروض المحفوظة")}
        className="mb-4 flex gap-1 overflow-x-auto border-b"
      >
        {views.map((v) => {
          const active = status === v.key;
          return (
            <button
              key={v.key}
              type="button"
              aria-pressed={active}
              onClick={() => setStatus(v.key)}
              className={cn(
                "-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-3.5 text-sm",
                active
                  ? "border-primary font-bold"
                  : "border-transparent font-semibold text-muted-foreground hover:text-foreground",
              )}
            >
              {v.label}
              <span
                className={cn(
                  "min-w-[22px] rounded-full px-1.5 text-[11px] font-bold leading-5 tabular-nums",
                  active ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                )}
              >
                {v.count ?? "…"}
              </span>
            </button>
          );
        })}
        {savedViews.map((v) => (
          <span key={v.name} className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => applyView(v)}
              className="h-11 ps-3 text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              {v.name}
            </button>
            <button
              type="button"
              aria-label={tr(`Supprimer la vue ${v.name}`, `حذف العرض ${v.name}`)}
              onClick={() => persistViews(savedViews.filter((x) => x.name !== v.name))}
              className="grid h-8 w-8 place-items-center text-muted-foreground hover:text-destructive"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={saveCurrentView}
          className="h-11 shrink-0 px-3 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          + {tr("Enregistrer la vue", "حفظ العرض")}
        </button>
      </div>

      {/* Filter & Barcode Scan Toolbar */}
      <AdminFilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr("N°, nom ou téléphone", "الرقم، الاسم أو الهاتف")}
            className="h-9 ps-9 text-sm"
          />
        </div>

        <Select value={period} onValueChange={(v) => setPeriod(v as typeof period)}>
          <SelectTrigger className="h-9 w-40 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Toute période", "كل الفترات")}</SelectItem>
            <SelectItem value="today">{tr("Aujourd'hui", "اليوم")}</SelectItem>
            <SelectItem value="7d">{tr("7 derniers jours", "آخر 7 أيام")}</SelectItem>
            <SelectItem value="30d">{tr("30 derniers jours", "آخر 30 يوماً")}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={cityFilter} onValueChange={setCityFilter}>
          <SelectTrigger className="h-9 w-36 text-xs">
            <SelectValue placeholder={tr("Ville", "المدينة")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{tr("Toutes les villes", "كل المدن")}</SelectItem>
            {TUNISIA_GOVERNORATES.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={carrierFilter} onValueChange={setCarrierFilter}>
          <SelectTrigger className="h-9 w-36 text-xs">
            <SelectValue placeholder={tr("Livreur", "الناقل")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{tr("Tous livreurs", "كل الناقلين")}</SelectItem>
            {(providersQ.data ?? []).map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant={showAdvancedFilters ? "secondary" : "outline"}
          size="sm"
          className="h-9 px-2.5 text-xs"
          onClick={() => setShowAdvancedFilters((v) => !v)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {tr("Plus de filtres", "فلاتر أخرى")}
        </Button>

        {[
          paymentFilter !== ALL && {
            key: "payment",
            label: `${tr("Paiement", "الدفع")} : ${paymentFilter}`,
            clear: () => setPaymentFilter(ALL),
          },
          cityFilter !== ALL && { key: "city", label: cityFilter, clear: () => setCityFilter(ALL) },
          carrierFilter !== ALL && {
            key: "carrier",
            label: providersQ.data?.find((p) => p.id === carrierFilter)?.name ?? "…",
            clear: () => setCarrierFilter(ALL),
          },
          channelFilter !== ALL && {
            key: "channel",
            label: channelFilter,
            clear: () => setChannelFilter(ALL),
          },
          methodFilter !== ALL && {
            key: "method",
            label: methodFilter,
            clear: () => setMethodFilter(ALL),
          },
        ].map(
          (chip) =>
            chip && (
              <span
                key={chip.key}
                className="flex h-8 items-center gap-1 rounded-full bg-muted ps-3 pe-1 text-[13px] font-semibold"
              >
                {chip.label}
                <button
                  type="button"
                  onClick={chip.clear}
                  aria-label={tr(`Retirer le filtre ${chip.label}`, `إزالة ${chip.label}`)}
                  className="grid h-6 w-6 place-items-center rounded-full hover:bg-card"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ),
        )}

        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={resetFilters}
          >
            <X className="h-3.5 w-3.5" />
            {tr("Effacer", "مسح")}
          </Button>
        )}
      </AdminFilterBar>

      {showAdvancedFilters && (
        <div className="mb-4 grid gap-2.5 rounded-xl border bg-card p-3 shadow-xs sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6">
          <form
            className="relative sm:col-span-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const code = scanCode.trim();
              if (!code) return;
              const { data } = await supabase
                .from("orders")
                .select("id")
                .ilike("reference", code)
                .maybeSingle();
              if (data?.id) {
                setScanCode("");
                void navigate({ to: "/admin/orders/$orderId", params: { orderId: data.id } });
              } else {
                setQ(code);
                toast.info(tr("Recherche filtrée par code scanné", "تمت التصفية حسب الرمز"));
              }
            }}
          >
            <ScanBarcode className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
            <Input
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value)}
              placeholder={tr("Scan douchette + Entrée", "مسح الباركود + Enter")}
              className="h-9 border-primary/35 bg-primary-soft/20 ps-9 text-xs"
            />
          </form>

          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={tr("Statut", "الحالة")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tr("Tous les statuts", "كل الحالات")}</SelectItem>
              <SelectItem value={IN_TRANSIT_GROUP}>
                {tr("Expédiées & En livraison", "تم الشحن وقيد التوصيل")}
              </SelectItem>
              <SelectItem value={CLOSED_ISSUES_GROUP}>
                {tr("Annulées, refusées & retours", "الملغاة والمرفوضة والمرتجعة")}
              </SelectItem>
              {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {tr(ORDER_STATUS_LABELS[s][0], ORDER_STATUS_LABELS[s][1])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={paymentFilter} onValueChange={setPaymentFilter}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={tr("Paiement", "الدفع")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tr("Tous paiements", "كل حالات الدفع")}</SelectItem>
              <SelectItem value="unpaid">{tr("Non encaissé", "غير محصّل")}</SelectItem>
              <SelectItem value="paid">{tr("Encaissé", "محصّل")}</SelectItem>
              <SelectItem value="refunded">{tr("Remboursé", "مسترد")}</SelectItem>
            </SelectContent>
          </Select>

          <Select value={channelFilter} onValueChange={setChannelFilter}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={tr("Canal", "القناة")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tr("Tous canaux", "كل القنوات")}</SelectItem>
              <SelectItem value="web">Web</SelectItem>
              <SelectItem value="pos">POS / Boutique</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
              <SelectItem value="phone">{tr("Téléphone", "هاتف")}</SelectItem>
              <SelectItem value="instagram">Instagram</SelectItem>
              <SelectItem value="facebook">Facebook</SelectItem>
              <SelectItem value="exchange">{tr("Échange SAV", "استبدال")}</SelectItem>
            </SelectContent>
          </Select>

          <Select value={methodFilter} onValueChange={setMethodFilter}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={tr("Méthode", "طريقة الدفع")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tr("Toutes méthodes", "كل الطرق")}</SelectItem>
              <SelectItem value="cod">COD</SelectItem>
              <SelectItem value="pos_cash">POS Espèces</SelectItem>
              <SelectItem value="pos_card">POS Carte</SelectItem>
              <SelectItem value="konnect">Konnect</SelectItem>
              <SelectItem value="flouci">Flouci</SelectItem>
              <SelectItem value="paymee">Paymee</SelectItem>
              <SelectItem value="clictopay">ClicToPay</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={originFilter}
            onValueChange={(v) => setOriginFilter(v as "ALL" | "IMPORT" | "LOCAL")}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={tr("Origine lot", "المصدر")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{tr("Import & Local", "الكل")}</SelectItem>
              <SelectItem value="IMPORT">IMPORT</SelectItem>
              <SelectItem value="LOCAL">LOCAL</SelectItem>
            </SelectContent>
          </Select>

          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label={tr("Date début", "من تاريخ")}
            className="h-8 text-xs"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label={tr("Date fin", "إلى تاريخ")}
            className="h-8 text-xs"
          />
          <Input
            type="number"
            min="0"
            step="1"
            placeholder={tr("Min DT", "أدنى د.ت")}
            value={minTotal}
            onChange={(e) => setMinTotal(e.target.value)}
            className="h-8 text-xs"
          />
          <Input
            type="number"
            min="0"
            step="1"
            placeholder={tr("Max DT", "أقصى د.ت")}
            value={maxTotal}
            onChange={(e) => setMaxTotal(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div
          role="region"
          aria-label={tr("Actions groupées", "إجراءات جماعية")}
          className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-sm text-primary-foreground"
        >
          <span className="me-2 font-bold tabular-nums">
            {tr(`${selectedIds.length} sélectionnée(s)`, `${selectedIds.length} محددة`)}
          </span>
          {selectedPending.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={quickConfirmMut.isPending}
              onClick={() =>
                confirm({
                  title: tr(
                    `Confirmer ${selectedPending.length} commande(s) en attente ?`,
                    `تأكيد ${selectedPending.length} طلبية قيد الانتظار؟`,
                  ),
                  description: tr(
                    "Le statut passera à Confirmée via la procédure sécurisée. Le stock reste réservé jusqu'à l'expédition.",
                    "ستتحول الحالة إلى مؤكدة وسيبقى المخزون محجوزاً حتى الشحن.",
                  ),
                  confirmLabel: tr("Confirmer la sélection", "تأكيد المحدد"),
                  onConfirm: () => quickConfirmMut.mutate(selectedPending.map((o) => o.id)),
                })
              }
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {tr(`Confirmer (${selectedPending.length})`, `تأكيد (${selectedPending.length})`)}
            </Button>
          )}
          <Select
            value=""
            disabled={assignMut.isPending || assignable.length === 0}
            onValueChange={(id) => {
              const name = providersQ.data?.find((p) => p.id === id)?.name ?? "";
              confirm({
                title: tr(
                  `Assigner ${assignable.length} colis à ${name} ?`,
                  `تعيين ${assignable.length} طرد إلى ${name}؟`,
                ),
                description: tr(
                  "Un colis est créé pour chaque commande confirmée ou prête sans livreur.",
                  "يُنشأ طرد لكل طلبية مؤكدة أو جاهزة دون ناقل.",
                ),
                confirmLabel: tr("Assigner", "تعيين"),
                onConfirm: () => assignMut.mutate({ orders: assignable, providerId: id }),
              });
            }}
          >
            <SelectTrigger className="h-8 w-48 bg-card text-xs text-foreground">
              <SelectValue placeholder={tr("Assigner un livreur", "تعيين ناقل")} />
            </SelectTrigger>
            <SelectContent>
              {(providersQ.data ?? [])
                .filter((p) => p.is_active)
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            className="bg-card text-foreground"
            onClick={() =>
              openPrintableWindow(
                buildBatchLabelsHtml(
                  selectedOrders,
                  storeSettings?.store_name || "Maison Noura",
                  locale,
                ),
              )
            }
          >
            <Printer className="h-3.5 w-3.5" />
            {tr("Imprimer les étiquettes", "طباعة الملصقات")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="bg-card text-foreground"
            onClick={() => exportSelectedCsv(selectedOrders)}
          >
            <Download className="h-3.5 w-3.5" />
            {tr("Exporter", "تصدير")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="bg-card text-foreground"
                aria-label={tr("Plus d'actions", "المزيد")}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                onSelect={() =>
                  openPrintableWindow(
                    buildPickingSlipHtml(
                      selectedOrders.map((o) => ({
                        lang: locale,
                        storeName: storeSettings?.store_name || "Maison Noura",
                        orderReference: o.reference,
                        orderDate: formatDate(o.created_at, locale, true),
                        channel: o.channel ?? null,
                        customerName: o.customer_name,
                        phone: o.phone,
                        city: o.city,
                        address: o.address,
                        instructions: o.instructions,
                        items: (o.order_items ?? []).map((i) => ({
                          sku: i.sku ?? null,
                          name: i.product_name,
                          variant: i.variant_label,
                          qty: i.quantity,
                        })),
                      })),
                    ),
                  )
                }
              >
                <ClipboardList className="h-4 w-4" />
                {tr("Bons de préparation", "أوراق التحضير")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto underline hover:bg-transparent hover:text-primary-foreground"
            onClick={() => setSelectedIds([])}
          >
            {tr("Désélectionner", "إلغاء التحديد")}
          </Button>
        </div>
      )}

      {/* Orders Table */}
      {list.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !rows.length ? (
        <EmptyState
          icon={ShoppingBag}
          title={tr("Aucune commande trouvée", "لم يتم العثور على طلبات")}
          description={
            hasFilters
              ? tr(
                  "Essayez de modifier ou réinitialiser vos filtres.",
                  "حاول تغيير أو إعادة ضبط عوامل التصفية.",
                )
              : tr(
                  "Les commandes passées depuis la boutique apparaîtront ici.",
                  "ستظهر هنا الطلبات الواردة من المتجر.",
                )
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={resetFilters}>
                {tr("Réinitialiser les filtres", "إعادة ضبط التصفية")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-start text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-3">
                    <Checkbox
                      checked={rows.length > 0 && selectedIds.length === rows.length}
                      onCheckedChange={(v) => setSelectedIds(v ? rows.map((r) => r.id) : [])}
                      aria-label={tr("Tout sélectionner", "تحديد الكل")}
                    />
                  </th>
                  <th className="px-3 py-3 text-start">{tr("Commande", "الطلب")}</th>
                  <th className="hidden px-3 py-3 text-start md:table-cell">
                    {tr("Client", "الحريف")}
                  </th>
                  <th className="hidden px-3 py-3 text-start lg:table-cell">
                    {tr("Ville", "المدينة")}
                  </th>
                  <th className="px-3 py-3 text-start">{tr("Statut", "الحالة")}</th>
                  <th className="hidden px-3 py-3 text-start sm:table-cell">
                    {tr("Livreur", "الناقل")}
                  </th>
                  <th className="px-3 py-3 text-end">{tr("Montant COD", "المبلغ")}</th>
                  <th className="px-3 py-3 text-end">{tr("Action", "إجراء")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((o) => {
                  const normPhone = normalizeTunisianPhone(o.phone);
                  const blLevel = blacklistMap.get(normPhone);
                  const items = o.order_items ?? [];
                  const totalQty = items.reduce((s, i) => s + i.quantity, 0);
                  const firstItem = items[0];
                  const shipment = o.delivery_shipments?.[0];
                  const isSelected = selectedIds.includes(o.id);

                  return (
                    <tr
                      key={o.id}
                      className={cn(
                        "group transition-colors hover:bg-muted/30",
                        isSelected && "bg-primary-soft/30",
                      )}
                    >
                      <td className="px-3 py-3.5">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={(v) => toggleRow(o.id, Boolean(v))}
                          aria-label={o.reference}
                        />
                      </td>

                      {/* Reference & Date */}
                      <td className="px-3 py-3.5">
                        <Link
                          to="/admin/orders/$orderId"
                          params={{ orderId: o.id }}
                          className="font-mono text-sm font-bold text-primary hover:underline"
                        >
                          {o.reference}
                        </Link>
                        <p
                          className="mt-0.5 text-xs text-muted-foreground"
                          title={formatDate(o.created_at, locale, true)}
                        >
                          {formatRelativeAge(o.created_at, locale)}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-medium md:hidden">
                          {o.customer_name} · {o.city}
                        </p>
                      </td>

                      {/* Customer & COD Risk */}
                      <td className="hidden px-3 py-3.5 md:table-cell">
                        <div className="flex items-center gap-1.5">
                          <span className="max-w-[170px] truncate font-medium text-foreground">
                            {o.customer_name}
                          </span>
                          {blLevel === "blocked" ? (
                            <AdminStatusPill
                              label={tr("Bloqué", "محظور")}
                              tone="danger"
                              icon={ShieldAlert}
                              className="px-1.5 py-0 text-[10px]"
                            />
                          ) : blLevel === "caution" ? (
                            <AdminStatusPill
                              label={tr("Vigilance", "حذر")}
                              tone="warning"
                              icon={ShieldAlert}
                              className="px-1.5 py-0 text-[10px]"
                            />
                          ) : (
                            <span
                              title={tr("Aucune alerte liste noire COD", "لا يوجد تنبيه COD")}
                              className="text-emerald-600/80"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                        <p
                          className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"
                          dir="ltr"
                        >
                          <Phone className="h-3 w-3 shrink-0" />
                          <span>{o.phone}</span>
                        </p>
                        <p className="mt-0.5 max-w-[220px] truncate text-xs text-muted-foreground">
                          {firstItem
                            ? `${totalQty} × ${firstItem.product_name}${items.length > 1 ? ` (+${items.length - 1})` : ""}`
                            : "—"}
                        </p>
                      </td>

                      <td className="hidden px-3 py-3.5 text-muted-foreground lg:table-cell">
                        {o.city}
                      </td>

                      {/* Status & Carrier Tracking */}
                      <td className="px-3 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <OrderStatusBadge status={o.status} />
                        </div>
                      </td>

                      <td className="hidden px-3 py-3.5 text-xs text-muted-foreground sm:table-cell">
                        {shipment ? (
                          <>
                            <span className="block font-semibold">
                              {shipment.delivery_providers?.name ?? "—"}
                            </span>
                            <span className="font-mono text-[10px]">
                              {shipment.tracking_number}
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>

                      {/* Total */}
                      <td className="px-3 py-3.5 text-end font-semibold tabular-nums text-foreground">
                        {formatTND(o.total, locale)}
                        <span className="mt-1 block">
                          <PaymentStatusBadge status={o.payment_status} />
                        </span>
                      </td>

                      {/* Quick Actions */}
                      <td className="px-3 py-3.5 text-end">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9 font-bold"
                            disabled={moveMut.isPending}
                            onClick={nextStep(o).run}
                          >
                            {nextStep(o).label}
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-9 w-9 text-muted-foreground"
                                aria-label={tr("Plus d'actions", "المزيد")}
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => setQuickOrder(o)}>
                                <Eye className="h-4 w-4" />
                                {tr("Aperçu rapide", "معاينة سريعة")}
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild>
                                <a href={waUrl(o)} target="_blank" rel="noreferrer">
                                  <MessageCircle className="h-4 w-4" />
                                  WhatsApp
                                </a>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() =>
                                  openPrintableWindow(
                                    buildThermalLabelHtml({
                                      lang: locale,
                                      storeName: storeSettings?.store_name || "Maison Noura",
                                      orderReference: o.reference,
                                      trackingNumber: shipment?.tracking_number ?? null,
                                      carrierName: shipment?.delivery_providers?.name ?? null,
                                      customerName: o.customer_name,
                                      phone: o.phone,
                                      city: o.city,
                                      address: o.address,
                                      codAmountTnd: Number(o.total),
                                    }),
                                  )
                                }
                              >
                                <Printer className="h-4 w-4" />
                                {tr("Imprimer étiquette 10×15", "طباعة ملصق 10×15")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-muted-foreground tabular-nums">
              {tr(
                `${page * PAGE + 1}–${page * PAGE + rows.length} sur ${list.data?.total ?? 0} commandes`,
                `${page * PAGE + 1}–${page * PAGE + rows.length} من ${list.data?.total ?? 0} طلبية`,
              )}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-9 bg-card font-semibold"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                {tr("Précédent", "السابق")}
              </Button>
              <span className="px-2 text-xs font-semibold tabular-nums">
                {page + 1} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-9 bg-card font-semibold"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {tr("Suivant", "التالي")}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Quick View Slide-Over Drawer */}
      <Sheet open={!!quickOrder} onOpenChange={(open) => !open && setQuickOrder(null)}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
          {quickOrder && (
            <>
              <SheetHeader className="border-b bg-muted/30 p-5 text-start">
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="font-mono text-lg font-bold text-primary">
                    {quickOrder.reference}
                  </SheetTitle>
                  <OrderStatusBadge status={quickOrder.status} />
                  <PaymentStatusBadge status={quickOrder.payment_status} />
                </div>
                <SheetDescription>
                  {formatDate(quickOrder.created_at, locale, true)} · {quickOrder.city}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-5 p-5">
                {/* Quick Actions Row */}
                <div className="flex flex-wrap gap-2">
                  {quickOrder.status === "pending" && (
                    <Button
                      size="sm"
                      disabled={quickConfirmMut.isPending}
                      onClick={() => quickConfirmMut.mutate([quickOrder.id])}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {tr("Confirmer maintenant", "تأكيد الآن")}
                    </Button>
                  )}
                  <Button asChild size="sm" variant="outline">
                    <a href={`tel:+216${quickOrder.phone.replace(/\D/g, "").replace(/^216/, "")}`}>
                      <Phone className="h-3.5 w-3.5" />
                      {tr("Appeler", "اتصال")}
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={waUrl(quickOrder)} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                      WhatsApp
                    </a>
                  </Button>
                </div>

                {/* Customer Info */}
                <div className="rounded-xl border bg-muted/20 p-3.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {tr("Client & Livraison", "الحريف والتوصيل")}
                  </p>
                  <p className="mt-1.5 font-semibold">{quickOrder.customer_name}</p>
                  <p className="text-xs text-muted-foreground" dir="ltr">
                    {quickOrder.phone}
                  </p>
                  <p className="mt-1 text-xs text-foreground">
                    {quickOrder.address}, {quickOrder.city}
                  </p>
                  {quickOrder.instructions && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                      {quickOrder.instructions}
                    </p>
                  )}
                </div>

                {/* Items */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {tr("Articles commandés", "المنتجات المطلوبة")} (
                    {quickOrder.order_items?.length ?? 0})
                  </p>
                  <ul className="divide-y rounded-xl border">
                    {(quickOrder.order_items ?? []).map((item) => (
                      <li key={item.id} className="flex items-center gap-3 p-2.5 text-sm">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt=""
                            className="h-11 w-11 shrink-0 rounded-lg border object-cover"
                          />
                        ) : (
                          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-muted">
                            <Package className="h-4 w-4 text-muted-foreground" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{item.product_name}</p>
                          {item.variant_label && (
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.variant_label}
                            </p>
                          )}
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            ×{item.quantity} · {formatTND(item.unit_price, locale)}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-bold tabular-nums">
                          {formatTND(item.line_total, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-primary-soft/50 px-3.5 py-2.5 text-sm font-bold text-primary">
                    <span>{tr("Total COD à encaisser", "المجموع للتحصيل")}</span>
                    <span className="tabular-nums">{formatTND(quickOrder.total, locale)}</span>
                  </div>
                </div>

                {/* Compact Tracking Stepper */}
                <div className="rounded-xl border p-3.5">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {tr("Avancement", "تقدم الطلب")}
                  </p>
                  <OrderTimeline status={quickOrder.status} />
                </div>
              </div>

              <div className="border-t bg-card p-4">
                <Button asChild className="w-full">
                  <Link to="/admin/orders/$orderId" params={{ orderId: quickOrder.id }}>
                    <ExternalLink className="h-4 w-4" />
                    {tr("Ouvrir la fiche complète & tracking", "فتح البطاقة الكاملة والتتبع")}
                  </Link>
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
