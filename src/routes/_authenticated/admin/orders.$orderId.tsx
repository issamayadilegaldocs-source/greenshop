import { getAppConfig } from "@/lib/config-center";
import { FollowUpTasks } from "@/components/admin/FollowUpTasks";
import { ErpAttachmentsPanel } from "@/components/admin/erp/ErpAttachmentsPanel";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Copy,
  FileText,
  History,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MoreVertical,
  Package,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingUp,
  Truck,
  User,
  Wallet,
  XCircle,
} from "lucide-react";
import { CarrierApiDispatchDialog } from "@/components/admin/delivery/CarrierApiPanel";
import { CreateReturnDialog } from "@/components/admin/returns/CreateReturnDialog";
import { ContactAttemptsCard } from "@/components/admin/orders/ContactAttemptsCard";
import { OrderStateMachinesCard } from "@/components/admin/orders/OrderStateMachinesCard";
import { SplitOrderDialog } from "@/components/admin/orders/SplitOrderDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorState } from "@/components/admin/AdminShell";
import {
  AdminSectionCard,
  AdminStatusPill,
  useAdminConfirm,
  type AdminTone,
} from "@/components/admin/ui";
import {
  OrderStatusBadge,
  OrderTrackingStepper,
  PaymentStatusBadge,
} from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { fetchTaxSettings } from "@/lib/bi/bi-api";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { sendOrderEmailAction } from "@/lib/email/email.functions";
import { syncCarrierTracking } from "@/lib/ops/carrier.functions";
import {
  addCodBlacklistEntry,
  fetchCodBlacklist,
  type DeliveryShipmentRow,
} from "@/lib/ops/ops-api";
import {
  buildPickingSlipHtml,
  buildThermalLabelHtml,
  buildTunisianInvoiceHtml,
  normalizeTunisianPhone,
  openPrintableWindow,
} from "@/lib/ops/tunisia-ops";
import { evaluateEnhancedCodRisk, type ScriptChannel, type ScriptTone } from "@/lib/ai/cod-risk";
import { generateOrderConfirmationScript } from "@/lib/ai/cod-risk.functions";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/hooks/use-auth";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import {
  ORDER_ACTION_HELP,
  ORDER_ACTION_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  RETURN_STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
  type ReturnStatus,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/orders/$orderId")({
  head: () => ({
    meta: [{ title: "Détail commande — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminOrderDetailPage,
});

type OrderItem = {
  id: string;
  product_name: string;
  variant_label: string | null;
  sku: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  image_url: string | null;
};

type HistoryRow = {
  id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  note: string | null;
  created_at: string;
};

type OrderDetail = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  email: string | null;
  city: string;
  address: string;
  instructions: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: string;
  order_state?: string | null;
  shipment_state?: string | null;
  collection_state?: string | null;
  delivery_mode?: string | null;
  promised_dispatch_date?: string | null;
  pickup_warehouse_id?: string | null;
  pickup_ready_at?: string | null;
  pickup_expires_at?: string | null;
  b2b_account_id?: string | null;
  b2b_due_date?: string | null;
  channel?: string | null;
  subtotal: number;
  discount_total: number;
  delivery_fee: number;
  total: number;
  promo_code: string | null;
  created_at: string;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  order_items: OrderItem[];
  order_status_history: HistoryRow[];
  cash_collections: {
    amount_collected: number;
    collected_at: string;
    collected_by_name: string;
    note: string | null;
  } | null;
};

const SHIPMENT_STATUS_META: Record<
  DeliveryShipmentRow["status"],
  { fr: string; ar: string; tone: AdminTone }
> = {
  created: { fr: "Étiquette créée", ar: "تم الإنشاء", tone: "neutral" },
  picked_up: { fr: "Ramassé", ar: "تم الاستلام", tone: "info" },
  in_transit: { fr: "En transit", ar: "في الطريق", tone: "violet" },
  out_for_delivery: { fr: "En livraison", ar: "قيد التوصيل", tone: "info" },
  delivered: { fr: "Livré", ar: "تم التسليم", tone: "success" },
  failed_delivery: { fr: "Échec livraison", ar: "فشل التوصيل", tone: "danger" },
  returned_to_origin: { fr: "Retour expéditeur", ar: "مُرجع للمرسل", tone: "warning" },
  lost: { fr: "Perdu", ar: "مفقود", tone: "danger" },
  damaged: { fr: "Endommagé", ar: "متضرر", tone: "danger" },
};

const NEXT_STEP_GUIDANCE: Record<
  OrderStatus,
  { titleFr: string; titleAr: string; hintFr: string; hintAr: string; tone: string }
> = {
  pending: {
    titleFr: "Action requise : Confirmer cette commande",
    titleAr: "إجراء مطلوب: تأكيد هذا الطلب",
    hintFr:
      "Appelez ou envoyez un WhatsApp au client, vérifiez le score COD, puis confirmez. Le stock reste réservé jusqu'à l'expédition.",
    hintAr:
      "اتصل بالحريف أو أرسل له واتساب، تحقق من موثوقية COD ثم أكّد الطلب. يبقى المخزون محجوزاً حتى الشحن.",
    tone: "border-amber-200 bg-amber-50/70 text-amber-950",
  },
  unreachable: {
    titleFr: "Client injoignable : relancer",
    titleAr: "الحريف غير متاح: أعد الاتصال",
    hintFr:
      "Notez chaque tentative d'appel. Confirmez dès que le client répond, ou annulez pour libérer le stock réservé.",
    hintAr: "سجّل كل محاولة اتصال. أكّد عند الرد أو ألغِ لتحرير المخزون المحجوز.",
    tone: "border-red-200 bg-red-50/70 text-red-950",
  },
  ready_to_ship: {
    titleFr: "Colis prêt, en attente du transporteur",
    titleAr: "الطرد جاهز في انتظار شركة التوصيل",
    hintFr:
      "Remettez le colis au transporteur puis marquez Expédiée : le stock réservé sera consommé.",
    hintAr: "سلّم الطرد لشركة التوصيل ثم علّمه كمشحون لاستهلاك المخزون المحجوز.",
    tone: "border-purple-200 bg-purple-50/70 text-purple-950",
  },
  refused: {
    titleFr: "Colis refusé par le client",
    titleAr: "رفض الحريف الطرد",
    hintFr:
      "Aucune vente n'est comptabilisée. Passez en Retour en cours quand le transporteur renvoie le colis.",
    hintAr: "لا تُسجّل أي عملية بيع. حوّل إلى الإرجاع جارٍ عندما تعيد شركة التوصيل الطرد.",
    tone: "border-red-200 bg-red-50/70 text-red-950",
  },
  return_in_progress: {
    titleFr: "Retour en cours vers l'entrepôt",
    titleAr: "الإرجاع جارٍ نحو المستودع",
    hintFr: "À réception, contrôlez le colis puis marquez Retournée : le stock est remis en vente.",
    hintAr: "عند الاستلام، افحص الطرد ثم علّمه كمرتجع لإعادة المخزون للبيع.",
    tone: "border-orange-200 bg-orange-50/70 text-orange-950",
  },
  confirmed: {
    titleFr: "Prête à préparer",
    titleAr: "جاهز للتحضير",
    hintFr: "Passez la commande en préparation, imprimez l'étiquette 10×15 et préparez le colis.",
    hintAr: "حوّل الطلب إلى قيد التحضير، اطبع الملصق 10×15 وحضّر الطرد.",
    tone: "border-sky-200 bg-sky-50/70 text-sky-950",
  },
  preparing: {
    titleFr: "Prête à expédier au transporteur",
    titleAr: "جاهز للشحن عبر شركة التوصيل",
    hintFr:
      "Créez l'expédition via API transporteur ou marquez Expédiée. Le stock réservé sera alors consommé.",
    hintAr: "أنشئ الشحنة عبر API شركة التوصيل أو علّمه كمشحون لاستهلاك المخزون المحجوز.",
    tone: "border-indigo-200 bg-indigo-50/70 text-indigo-950",
  },
  shipped: {
    titleFr: "Colis en transit",
    titleAr: "الطرد في الطريق",
    hintFr:
      "Suivez le colis via le transporteur puis passez en livraison ou marquez Livrée dès réception.",
    hintAr: "تابع الطرد مع شركة التوصيل ثم حدّث الحالة عند التسليم.",
    tone: "border-violet-200 bg-violet-50/70 text-violet-950",
  },
  out_for_delivery: {
    titleFr: "Livreur en route chez le client",
    titleAr: "الموصل في طريقه للحريف",
    hintFr: "Marquez Livrée une fois le colis remis au client pour enregistrer la vente.",
    hintAr: "علّم الطلب كمسلّم فور استلام الحريف لتسجيل المبيعات.",
    tone: "border-cyan-200 bg-cyan-50/70 text-cyan-950",
  },
  delivered: {
    titleFr: "Commande livrée avec succès",
    titleAr: "تم تسليم الطلب بنجاح",
    hintFr: "Vérifiez l'encaissement COD ou créez un retour SAV si le client le demande.",
    hintAr: "تحقق من تحصيل الدفع عند الاستلام أو أنشئ إرجاعاً عند الحاجة.",
    tone: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
  },
  cancelled: {
    titleFr: "Commande annulée",
    titleAr: "طلب ملغى",
    hintFr: "Le stock a été libéré automatiquement. Aucune action requise.",
    hintAr: "تم تحرير المخزون تلقائياً. لا يوجد إجراء مطلوب.",
    tone: "border-rose-200 bg-rose-50/60 text-rose-950",
  },
  returned: {
    titleFr: "Commande retournée",
    titleAr: "طلب مرتجع",
    hintFr: "Les articles et écritures financières ont été régularisés.",
    hintAr: "تمت تسوية المخزون والقيود المالية تلقائياً.",
    tone: "border-orange-200 bg-orange-50/60 text-orange-950",
  },
};

function AdminOrderDetailPage() {
  const { orderId } = Route.useParams();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isAdmin, can } = useAuth();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [target, setTarget] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState("");
  const [collectOpen, setCollectOpen] = useState(false);
  const [carrierDispatchOpen, setCarrierDispatchOpen] = useState(false);
  const [collector, setCollector] = useState("");
  const [collectAmount, setCollectAmount] = useState("");
  const [collectNote, setCollectNote] = useState("");
  const [createReturnOpen, setCreateReturnOpen] = useState(false);
  const [emailDialog, setEmailDialog] = useState<{
    kind: "confirmation" | "invoice";
    email: string;
  } | null>(null);
  const [scriptChannel, setScriptChannel] = useState<ScriptChannel>("whatsapp");
  const [scriptTone, setScriptTone] = useState<ScriptTone>("fr");
  const [scriptText, setScriptText] = useState("");
  const [scriptSource, setScriptSource] = useState<"openai" | "local_template" | null>(null);

  const scriptMut = useMutation({
    mutationFn: () =>
      generateOrderConfirmationScript({
        data: { orderId, channel: scriptChannel, tone: scriptTone },
      }),
    onSuccess: (res) => {
      setScriptText(res.text);
      setScriptSource(res.source);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const returnsQ = useQuery({
    queryKey: ["admin", "order", orderId, "returns"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("returns")
        .select("id, reference, status, reason, refund_amount, created_at")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        reference: string;
        status: ReturnStatus;
        reason: string;
        refund_amount: number;
        created_at: string;
      }[];
    },
  });

  const detail = useQuery({
    queryKey: ["admin", "order", orderId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(
          `*, order_items(*), order_status_history(*), cash_collections(amount_collected, collected_at, collected_by_name, note)`,
        )
        .eq("id", orderId)
        .single();
      if (error) throw error;
      const row = data as unknown as OrderDetail & {
        cash_collections:
          OrderDetail["cash_collections"] | OrderDetail["cash_collections"][] | null;
      };
      const cash = Array.isArray(row.cash_collections)
        ? (row.cash_collections[0] ?? null)
        : row.cash_collections;
      return {
        ...row,
        cash_collections: cash,
        order_status_history: [...(row.order_status_history ?? [])].sort(
          (a, b) => +new Date(a.created_at) - +new Date(b.created_at),
        ),
      } as OrderDetail;
    },
  });

  const shipmentsQ = useQuery({
    queryKey: ["admin", "order", orderId, "shipments"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("delivery_shipments")
        .select("*, delivery_providers(name, code)")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false });
      if (error) return [];
      return (data ?? []) as DeliveryShipmentRow[];
    },
  });

  const { data: storeSettings } = useQuery(storeSettingsQuery());

  const batchAllocationsQ = useQuery({
    queryKey: ["admin", "order", orderId, "batches"],
    enabled: isAdmin,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("order_batch_allocations")
        .select(
          "id, order_item_id, origin_type, quantity, unit_cost_tnd, valuation_method, released_at, stock_batches(batch_code)",
        )
        .eq("order_id", orderId)
        .is("released_at", null);
      if (error) return [];
      return (data ?? []) as {
        id: string;
        order_item_id: string;
        origin_type: "IMPORT" | "LOCAL";
        quantity: number;
        unit_cost_tnd: number;
        valuation_method: string;
        stock_batches?: { batch_code: string } | null;
      }[];
    },
  });

  const taxQ = useQuery({
    queryKey: ["admin", "finances", "tax-settings"],
    queryFn: fetchTaxSettings,
  });
  const blacklistQ = useQuery({ queryKey: ["ops", "cod-blacklist"], queryFn: fetchCodBlacklist });
  const phoneHistoryQ = useQuery({
    queryKey: ["admin", "phone-history", detail.data?.phone],
    enabled: Boolean(detail.data?.phone),
    queryFn: async () => {
      const norm = normalizeTunisianPhone(detail.data!.phone);
      const { data } = await supabase.from("orders").select("id, status, phone").limit(500);
      return (data ?? []).filter((r) => normalizeTunisianPhone(r.phone) === norm);
    },
  });

  const syncShipmentMut = useMutation({
    mutationFn: (shipmentId: string) => syncCarrierTracking({ data: { shipmentId } }),
    onSuccess: (res) => {
      toast.success(
        tr(
          `Suivi synchronisé (${res.updated} mise(s) à jour)`,
          `تمت مزامنة التتبع (${res.updated} تحديث)`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["admin", "order", orderId] });
      qc.invalidateQueries({ queryKey: ["admin", "order", orderId, "shipments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const blacklistMut = useMutation({
    mutationFn: () =>
      addCodBlacklistEntry({
        phone_normalized: normalizeTunisianPhone(detail.data!.phone),
        phone_display: detail.data!.phone,
        risk_level: "blocked",
        reason: `Signalé depuis commande ${detail.data!.reference}`,
      }),
    onSuccess: () => {
      toast.success(tr("Numéro ajouté à la liste noire COD", "تمت إضافة الرقم للقائمة السوداء"));
      qc.invalidateQueries({ queryKey: ["ops", "cod-blacklist"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const emailMut = useMutation({
    mutationFn: ({
      kind,
      recipientEmail,
    }: {
      kind: "confirmation" | "invoice";
      recipientEmail: string;
    }) => {
      if (!recipientEmail.trim()) {
        throw new Error(tr("Adresse e-mail requise", "البريد الإلكتروني مطلوب"));
      }
      return sendOrderEmailAction({
        data: { orderId, kind, recipientEmail: recipientEmail.trim(), locale },
      });
    },
    onSuccess: (res) => {
      setEmailDialog(null);
      if (res.sent) {
        toast.success(
          tr(`E-mail envoyé à ${res.to} via ${res.provider}`, `تم الإرسال إلى ${res.to}`),
        );
      } else {
        toast.info(
          tr(
            `E-mail généré (mode aperçu) : ${res.reason}`,
            `تم توليد البريد (وضع المعاينة): يرجى ضبط Resend أو Brevo`,
          ),
        );
      }
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const archiveMut = useMutation({
    mutationFn: async () => {
      const rpc = (
        supabase as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>,
          ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
        }
      ).rpc;
      const { data, error } = await rpc.call(supabase, "admin_archive_test_order", {
        _reference: detail.data?.reference,
        _reason: "Archivé depuis le détail commande",
      });
      if (error) throw new Error(error.message);
      if ((data as { ok?: boolean } | null)?.ok === false) {
        throw new Error("Commande introuvable ou déjà archivée");
      }
    },
    onSuccess: () => {
      toast.success(tr("Commande archivée", "تمت أرشفة الطلب"));
      for (const k of [
        "orders",
        "finances",
        "inventory",
        "dashboard",
        "crm-orders",
        "nav-badges",
      ]) {
        qc.invalidateQueries({ queryKey: ["admin", k] });
      }
      void navigate({ to: "/admin/orders" });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const updateStatus = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const trimmed = note.trim();
      const { error } = await supabase.rpc("update_order_status", {
        _order_id: orderId,
        _status: target,
        ...(trimmed ? { _note: trimmed } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(
        tr(
          `Statut mis à jour : ${ORDER_STATUS_LABELS[target!][0]}`,
          `تم تحديث الحالة: ${ORDER_STATUS_LABELS[target!][1]}`,
        ),
      );
      setTarget(null);
      setNote("");
      qc.invalidateQueries({ queryKey: ["admin", "order", orderId] });
      qc.invalidateQueries({ queryKey: ["admin", "order", orderId, "returns"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
      qc.invalidateQueries({ queryKey: ["admin", "returns"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin", "nav-badges"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const collect = useMutation({
    mutationFn: async () => {
      const amount = Number(collectAmount.replace(",", "."));
      const trimmed = collectNote.trim();
      const { error } = await supabase.rpc("collect_cod_payment", {
        _order_id: orderId,
        _amount: amount,
        _collected_by: collector.trim(),
        ...(trimmed ? { _note: trimmed } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Paiement COD encaissé", "تم تحصيل الدفع"));
      setCollectOpen(false);
      setCollector("");
      setCollectNote("");
      qc.invalidateQueries({ queryKey: ["admin", "order", orderId] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const marginSummary = useMemo(() => {
    const o = detail.data;
    if (!o) return null;
    const totalCost = o.order_items.reduce(
      (s, i) => s + Number(i.unit_cost || 0) * Number(i.quantity || 0),
      0,
    );
    const netProductSales = Math.max(0, Number(o.subtotal) - Number(o.discount_total));
    const margin = netProductSales - totalCost;
    const pct = netProductSales > 0 ? (margin / netProductSales) * 100 : 0;
    return { totalCost, netProductSales, margin, pct };
  }, [detail.data]);

  if (detail.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-80 rounded-xl lg:col-span-2" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (detail.isError || !detail.data) {
    return <ErrorState error={detail.error ?? "missing"} onRetry={() => detail.refetch()} />;
  }

  const o = detail.data;
  // A picker (orders.prepare only) may only move confirmed -> preparing -> ready_to_ship (0075).
  const pickerOnly = can("orders.prepare") && !can("orders.manage") && !can("delivery.manage");
  const nextStatuses = (ORDER_TRANSITIONS[o.status] ?? []).filter(
    (s) =>
      !pickerOnly ||
      ((o.status === "confirmed" || o.status === "preparing") &&
        (s === "preparing" || s === "ready_to_ship")),
  );
  const primaryNext = nextStatuses.find((s) => s !== "cancelled" && s !== "returned") ?? null;
  const secondaryNext = nextStatuses.filter(
    (s) => s !== primaryNext && s !== "cancelled" && s !== "returned",
  );
  const canCancel = nextStatuses.includes("cancelled");
  const canMarkReturned = nextStatuses.includes("returned");
  const primaryShipment = shipmentsQ.data?.[0] ?? null;

  const wa = `https://wa.me/216${o.phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent(
    `Bonjour ${o.customer_name}, concernant votre commande ${o.reference} (${storeSettings?.store_name || "Maison Noura"})…`,
  )}`;
  const tel = `tel:+216${o.phone.replace(/\D/g, "").replace(/^216/, "")}`;

  const normPhone = normalizeTunisianPhone(o.phone);
  const blEntry = (blacklistQ.data ?? []).find((b) => b.phone_normalized === normPhone);
  const phoneHist = phoneHistoryQ.data ?? [];
  const deliveredHist = phoneHist.filter((x) => x.status === "delivered").length;
  const cancelledHist = phoneHist.filter((x) => x.status === "cancelled").length;
  const returnedHist = phoneHist.filter((x) => x.status === "returned").length;
  const trust = evaluateEnhancedCodRisk({
    deliveredCount: deliveredHist,
    cancelledCount: cancelledHist,
    returnedCount: returnedHist,
    isBlacklisted: Boolean(blEntry),
    ...(blEntry ? { blacklistLevel: blEntry.risk_level } : {}),
    address: o.address,
    city: o.city,
    totalTnd: Number(o.total),
    createdAt: o.created_at,
    paymentMethod: o.payment_method,
  });
  const trustTone: AdminTone =
    trust.tier === "blocked" || trust.tier === "high_risk"
      ? "danger"
      : trust.tier === "caution"
        ? "warning"
        : "success";

  const guidance = NEXT_STEP_GUIDANCE[o.status];

  function triggerEmail(kind: "confirmation" | "invoice") {
    if (o.email) {
      emailMut.mutate({ kind, recipientEmail: o.email });
    } else {
      setEmailDialog({ kind, email: "" });
    }
  }

  function printDoc(mode: "invoice" | "delivery_note") {
    if (mode === "invoice" && !taxQ.data?.fiscal_id) {
      if (getAppConfig("fiscal.require_tax_id_for_invoice")) {
        toast.error(
          tr(
            "Édition bloquée : renseignez le matricule fiscal dans Finances → Fiscalité.",
            "تم حظر الإصدار: يرجى إدخال المعرّف الجبائي في المالية ← الجباية.",
          ),
        );
        return;
      }
      toast.warning(
        tr(
          "Matricule fiscal vide : renseignez-le dans Finances → Fiscalité avant d'envoyer la facture.",
          "المعرّف الجبائي فارغ: أدخله في المالية ← الجباية قبل إرسال الفاتورة.",
        ),
      );
    }
    openPrintableWindow(
      buildTunisianInvoiceHtml({
        lang: locale,
        mode,
        storeName: storeSettings?.store_name || "Maison Noura",
        fiscalId: taxQ.data?.fiscal_id ?? "",
        supportPhone: storeSettings?.support_phone || "",
        orderReference: o.reference,
        orderDate: formatDate(o.created_at, locale),
        customerName: o.customer_name,
        phone: o.phone,
        city: o.city,
        address: o.address,
        items: o.order_items.map((i) => ({
          name: i.product_name,
          qty: i.quantity,
          unitPrice: Number(i.unit_price),
          lineTotal: Number(i.line_total),
        })),
        deliveryFee: Number(o.delivery_fee),
        discountTotal: Number(o.discount_total),
        totalTtc: Number(o.total),
        vatRatePct: Number(taxQ.data?.vat_rate_pct ?? 19),
        stampDutyTnd:
          Number((o as { stamp_duty?: number | null }).stamp_duty ?? 0) > 0
            ? Number((o as { stamp_duty?: number | null }).stamp_duty)
            : mode === "invoice"
              ? Number(taxQ.data?.stamp_duty_tnd ?? 1)
              : 0,
        stampIncluded: Number((o as { stamp_duty?: number | null }).stamp_duty ?? 0) > 0,
      }),
    );
  }

  function printLabel() {
    openPrintableWindow(
      buildThermalLabelHtml({
        lang: locale,
        storeName: storeSettings?.store_name || "Maison Noura",
        orderReference: o.reference,
        trackingNumber: primaryShipment?.tracking_number ?? null,
        carrierName: primaryShipment?.delivery_providers?.name ?? null,
        customerName: o.customer_name,
        phone: o.phone,
        city: o.city,
        address: o.address,
        codAmountTnd: Number(o.total),
        itemCount: o.order_items.reduce((s, i) => s + i.quantity, 0),
      }),
    );
  }

  function printPickingSlip() {
    openPrintableWindow(
      buildPickingSlipHtml({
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
        items: o.order_items.map((i) => ({
          sku: i.sku,
          name: i.product_name,
          variant: i.variant_label,
          qty: i.quantity,
        })),
      }),
    );
  }

  function copyText(text: string, label: string) {
    void navigator.clipboard.writeText(text);
    toast.success(`${label} ${tr("copié", "تم النسخ")}`);
  }

  return (
    <div className="space-y-5">
      {confirmDialog}

      <CarrierApiDispatchDialog
        open={carrierDispatchOpen}
        onOpenChange={(open) => {
          setCarrierDispatchOpen(open);
          if (!open) {
            qc.invalidateQueries({ queryKey: ["admin", "order", orderId, "shipments"] });
          }
        }}
        defaultOrderId={o.id}
        orders={[
          {
            id: o.id,
            reference: o.reference,
            customer_name: o.customer_name,
            city: o.city,
            total: Number(o.total),
            status: o.status,
          },
        ]}
      />

      {/* Clean Top Navigation + Structured Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-2">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="-ms-2 h-7 px-2 text-xs text-muted-foreground"
          >
            <Link to="/admin/orders">
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              {tr("Retour aux commandes", "العودة للطلبات")}
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
              {o.reference}
            </h1>
            <OrderStatusBadge status={o.status} />
            <PaymentStatusBadge status={o.payment_status} />
            <AdminStatusPill
              label={`COD ${trust.score}/100 · ${locale === "ar" ? trust.labelAr : trust.labelFr}`}
              tone={trustTone}
              icon={trust.tier === "safe" ? ShieldCheck : ShieldAlert}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {o.customer_name} · {o.city} · {tr("Créée le", "أُنشئت في")}{" "}
            {formatDate(o.created_at, locale, true)} ·{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {formatTND(o.total, locale)}
            </span>
          </p>
        </div>

        {/* Organized 3-cluster Action Bar (replaces 10 flat buttons) */}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {/* Contact dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="bg-card">
                <Phone className="h-4 w-4" />
                {tr("Contacter", "تواصل")}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>{tr("Canaux client", "قنوات الحريف")}</DropdownMenuLabel>
              <DropdownMenuItem asChild>
                <a href={tel}>
                  <Phone className="h-4 w-4 text-primary" />
                  {tr("Appeler", "اتصال")} ({o.phone})
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href={wa} target="_blank" rel="noreferrer">
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  WhatsApp
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={emailMut.isPending}
                onClick={() => triggerEmail("confirmation")}
              >
                <Mail className="h-4 w-4" />
                {tr("E-mail de confirmation", "بريد التأكيد")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={emailMut.isPending}
                onClick={() => triggerEmail("invoice")}
              >
                <Mail className="h-4 w-4" />
                {tr("E-mail Facture PDF", "بريد الفاتورة")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Documents dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="bg-card">
                <Printer className="h-4 w-4" />
                {tr("Documents", "الوثائق")}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>{tr("Impression & PDF", "الطباعة وPDF")}</DropdownMenuLabel>
              <DropdownMenuItem onClick={printPickingSlip}>
                <ClipboardList className="h-4 w-4 text-primary" />
                {tr("Bon de préparation (Picking)", "ورقة التحضير (Picking)")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={printLabel}>
                <Tag className="h-4 w-4 text-primary" />
                {tr("Étiquette thermique 10×15", "ملصق حراري 10×15")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => printDoc("delivery_note")}>
                <Printer className="h-4 w-4" />
                {tr("Bon de livraison", "وصل تسليم")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => printDoc("invoice")}>
                <FileText className="h-4 w-4" />
                {tr("Facture PDF Tunisie", "فاتورة PDF")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Primary contextual CTA */}
          {!pickerOnly && o.status === "delivered" && o.payment_status === "unpaid" ? (
            <Button
              size="sm"
              onClick={() => {
                setCollectAmount(String(o.total));
                setCollectOpen(true);
              }}
            >
              <Wallet className="h-4 w-4" />
              {tr("Encaisser COD", "تحصيل COD")}
            </Button>
          ) : primaryNext ? (
            <Button
              size="sm"
              onClick={() => {
                setTarget(primaryNext);
                setNote("");
              }}
            >
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              {tr(
                ORDER_ACTION_LABELS[primaryNext]?.[0] ?? primaryNext,
                ORDER_ACTION_LABELS[primaryNext]?.[1] ?? primaryNext,
              )}
            </Button>
          ) : null}

          {/* More actions overflow menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="h-8 w-8 bg-card" aria-label="Plus">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {!pickerOnly && o.status !== "cancelled" && o.status !== "returned" && (
                <DropdownMenuItem onClick={() => setCarrierDispatchOpen(true)}>
                  <Truck className="h-4 w-4 text-primary" />
                  {tr("Expédier via API transporteur", "إرسال عبر API شركة التوصيل")}
                </DropdownMenuItem>
              )}
              {!pickerOnly && o.status === "delivered" && (
                <DropdownMenuItem onClick={() => setCreateReturnOpen(true)}>
                  <RotateCcw className="h-4 w-4" />
                  {tr("Créer un retour SAV", "إنشاء إرجاع")}
                </DropdownMenuItem>
              )}
              {canMarkReturned && (
                <DropdownMenuItem
                  onClick={() => {
                    setTarget("returned");
                    setNote("");
                  }}
                >
                  <RotateCcw className="h-4 w-4 text-orange-600" />
                  {tr("Marquer toute la commande retournée", "تعليم الطلب كمرتجع")}
                </DropdownMenuItem>
              )}
              {!pickerOnly && !blEntry && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() =>
                      confirm({
                        title: tr(
                          "Mettre ce numéro en liste noire COD ?",
                          "حظر هذا الرقم في القائمة السوداء؟",
                        ),
                        description: tr(
                          `Le numéro ${o.phone} sera signalé comme bloqué sur toutes les futures commandes.`,
                          `سيتم تعليم الرقم ${o.phone} كمحظور في جميع الطلبات المستقبلية.`,
                        ),
                        confirmLabel: tr("Bloquer le numéro", "حظر الرقم"),
                        destructive: true,
                        onConfirm: () => blacklistMut.mutate(),
                      })
                    }
                  >
                    <ShieldAlert className="h-4 w-4" />
                    {tr("Mettre en liste noire COD", "إضافة للقائمة السوداء")}
                  </DropdownMenuItem>
                </>
              )}
              {isAdmin && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    disabled={archiveMut.isPending}
                    onClick={() =>
                      confirm({
                        title: tr("Archiver cette commande de test ?", "أرشفة طلب الاختبار؟"),
                        description: tr(
                          "Elle sera retirée des rapports/chiffres d'affaires et le stock sera restitué automatiquement.",
                          "سيُحذف من التقارير والمبيعات وسيُعاد المخزون تلقائياً.",
                        ),
                        confirmLabel: tr("Archiver la commande", "أرشفة الطلب"),
                        destructive: true,
                        onConfirm: () => archiveMut.mutate(),
                      })
                    }
                  >
                    <Archive className="h-4 w-4" />
                    {tr("Archiver (commande test)", "أرشفة (اختبار)")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Guided Next-Step Banner */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3.5 print:hidden",
          guidance.tone,
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{tr(guidance.titleFr, guidance.titleAr)}</p>
          <p className="mt-0.5 text-xs opacity-90">{tr(guidance.hintFr, guidance.hintAr)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {primaryNext && (
            <Button
              size="sm"
              onClick={() => {
                setTarget(primaryNext);
                setNote("");
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
              {tr(
                ORDER_ACTION_LABELS[primaryNext]?.[0] ?? primaryNext,
                ORDER_ACTION_LABELS[primaryNext]?.[1] ?? primaryNext,
              )}
            </Button>
          )}
          {secondaryNext.map((s) => (
            <Button
              key={s}
              size="sm"
              variant="outline"
              className="bg-card"
              onClick={() => {
                setTarget(s);
                setNote("");
              }}
            >
              {tr(ORDER_ACTION_LABELS[s]?.[0] ?? s, ORDER_ACTION_LABELS[s]?.[1] ?? s)}
            </Button>
          ))}
          {!pickerOnly && o.status === "preparing" && !primaryShipment && (
            <Button
              size="sm"
              variant="outline"
              className="bg-card"
              onClick={() => setCarrierDispatchOpen(true)}
            >
              <Truck className="h-4 w-4" />
              {tr("Expédier via API", "إرسال عبر API")}
            </Button>
          )}
          {!pickerOnly && o.status === "delivered" && o.payment_status === "unpaid" && (
            <Button
              size="sm"
              onClick={() => {
                setCollectAmount(String(o.total));
                setCollectOpen(true);
              }}
            >
              <Wallet className="h-4 w-4" />
              {tr("Encaisser COD", "تحصيل COD")}
            </Button>
          )}
          {!pickerOnly && o.status === "delivered" && (
            <Button
              size="sm"
              variant="outline"
              className="bg-card"
              onClick={() => setCreateReturnOpen(true)}
            >
              <RotateCcw className="h-4 w-4" />
              {tr("Créer un retour", "إنشاء إرجاع")}
            </Button>
          )}
          {canCancel && (
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-700 hover:bg-rose-100 hover:text-rose-900"
              onClick={() => {
                setTarget("cancelled");
                setNote("");
              }}
            >
              <XCircle className="h-4 w-4" />
              {tr("Annuler", "إلغاء")}
            </Button>
          )}
        </div>
      </div>

      {/* Full-Width Horizontal Hero Tracking Stepper */}
      <OrderTrackingStepper
        status={o.status}
        history={o.order_status_history.map((h) => ({
          to_status: h.to_status,
          created_at: h.created_at,
          note: h.note,
        }))}
      />

      {/* GreenShop V5 §9 — Three Independent State Machines */}
      <OrderStateMachinesCard
        orderId={o.id}
        orderState={o.order_state ?? "PENDING_CONFIRMATION"}
        shipmentState={o.shipment_state ?? "NOT_CREATED"}
        collectionState={o.collection_state ?? "NOT_DUE"}
        isAdmin={isAdmin}
        onChanged={() => {
          qc.invalidateQueries({ queryKey: ["admin", "order", orderId] });
          qc.invalidateQueries({ queryKey: ["admin", "orders"] });
        }}
      />

      {/* Main 2-Column Workspace */}
      {(o.promised_dispatch_date || o.pickup_warehouse_id || o.payment_method === "b2b_terms") && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {o.promised_dispatch_date && (
              <span>
                <strong>
                  {o.delivery_mode === "express"
                    ? tr("Expédition Express promise :", "تاريخ الشحن السريع:")
                    : tr("Expédition prévue :", "تاريخ الشحن المتوقع:")}
                </strong>{" "}
                {o.promised_dispatch_date}
              </span>
            )}
            {o.pickup_warehouse_id && (
              <span>
                <strong>{tr("Retrait magasin :", "السحب من المتجر:")}</strong>{" "}
                {o.pickup_ready_at
                  ? tr(
                      `Prête depuis le ${new Date(o.pickup_ready_at).toLocaleString("fr-TN", { timeZone: "Africa/Tunis" })}${o.pickup_expires_at ? ` · Garde jusqu'au ${new Date(o.pickup_expires_at).toLocaleDateString("fr-TN", { timeZone: "Africa/Tunis" })}` : ""}`,
                      `جاهزة منذ ${new Date(o.pickup_ready_at).toLocaleString("ar-TN", { timeZone: "Africa/Tunis" })}`,
                    )
                  : tr("En préparation pour retrait", "قيد التحضير للاستلام")}
              </span>
            )}
            {o.payment_method === "b2b_terms" && (
              <span>
                <strong>{tr("Facture B2B à terme :", "فاتورة شركات آجلة:")}</strong>{" "}
                {o.b2b_due_date ?? "—"} ({o.payment_status})
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {o.pickup_warehouse_id &&
              !o.pickup_ready_at &&
              !["cancelled", "delivered", "returned"].includes(o.status) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const { error } = await (supabase as any).rpc("mark_order_ready_for_pickup", {
                      _order_id: o.id,
                    });
                    if (error) {
                      toast.error(dbErrorMessage(error));
                      return;
                    }
                    toast.success(
                      tr(
                        "Commande marquée prête au retrait (notification envoyée)",
                        "تم تحديد الطلبية جاهزة للاستلام وإرسال الإشعار",
                      ),
                    );
                    void qc.invalidateQueries({ queryKey: ["admin"] });
                  }}
                >
                  {tr("Marquer prête au retrait", "تحديد جاهزة للاستلام")}
                </Button>
              )}
            {o.payment_method === "b2b_terms" && o.payment_status !== "paid" && (
              <Button
                size="sm"
                onClick={async () => {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const { error } = await (supabase as any).rpc("record_b2b_payment", {
                    _order_id: o.id,
                  });
                  if (error) {
                    toast.error(dbErrorMessage(error));
                    return;
                  }
                  toast.success(tr("Facture B2B encaissée", "تم تحصيل الفاتورة"));
                  void qc.invalidateQueries({ queryKey: ["admin"] });
                }}
              >
                {tr("Encaisser (B2B)", "تحصيل (شركات)")}
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left Column (2/3): Articles, Margin, Contact Attempts, Unified History */}
        <div className="space-y-5 lg:col-span-2">
          <AdminSectionCard
            icon={ShoppingBag}
            title={tr("Articles & Détail financier", "المنتجات والتفاصيل المالية")}
            description={tr(
              `${o.order_items.reduce((s, i) => s + i.quantity, 0)} unité(s) · Paiement ${o.payment_method}`,
              `${o.order_items.reduce((s, i) => s + i.quantity, 0)} قطعة · الدفع ${o.payment_method}`,
            )}
            noPadding
          >
            {!pickerOnly &&
              ["pending", "unreachable", "confirmed", "preparing", "ready_to_ship"].includes(
                o.status,
              ) &&
              o.payment_status === "unpaid" &&
              o.order_items.reduce((s, i) => s + i.quantity, 0) > 1 && (
                <div className="flex justify-end border-b px-5 py-2">
                  <SplitOrderDialog
                    orderId={o.id}
                    lines={o.order_items}
                    onDone={(id) => {
                      void qc.invalidateQueries({ queryKey: ["admin"] });
                      void navigate({ to: "/admin/orders/$orderId", params: { orderId: id } });
                    }}
                  />
                </div>
              )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/30 text-start text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5 text-start">{tr("Produit", "المنتج")}</th>
                    <th className="px-3 py-2.5 text-center">{tr("Qté", "الكمية")}</th>
                    <th className="px-3 py-2.5 text-end">{tr("P.U.", "السعر")}</th>
                    <th className="px-5 py-2.5 text-end">{tr("Total", "المجموع")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {o.order_items.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt=""
                              className="h-12 w-12 shrink-0 rounded-lg border object-cover"
                            />
                          ) : (
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border bg-muted text-muted-foreground">
                              <Package className="h-4 w-4" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">{item.product_name}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              {item.variant_label && (
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                                  {item.variant_label}
                                </span>
                              )}
                              <span className="font-mono text-[11px]" dir="ltr">
                                {item.sku}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center font-semibold tabular-nums">
                        ×{item.quantity}
                      </td>
                      <td className="px-3 py-3 text-end text-muted-foreground tabular-nums">
                        {formatTND(item.unit_price, locale)}
                      </td>
                      <td className="px-5 py-3 text-end font-semibold tabular-nums">
                        {formatTND(item.line_total, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Totals */}
            <div className="border-t bg-muted/15 px-5 py-4">
              <div className="ms-auto max-w-xs space-y-1.5 text-sm">
                <Row
                  k={tr("Sous-total articles", "المجموع الفرعي")}
                  v={formatTND(o.subtotal, locale)}
                />
                {o.discount_total > 0 && (
                  <Row
                    k={
                      o.promo_code
                        ? tr(`Remise (${o.promo_code})`, `خصم (${o.promo_code})`)
                        : tr("Remise", "الخصم")
                    }
                    v={`−${formatTND(o.discount_total, locale)}`}
                    accent="text-emerald-700"
                  />
                )}
                <Row
                  k={tr("Frais de livraison", "رسوم التوصيل")}
                  v={formatTND(o.delivery_fee, locale)}
                />
                <div className="mt-2 flex items-center justify-between border-t pt-2.5 text-base font-bold">
                  <span>{tr("Total TTC à payer", "المجموع النهائي")}</span>
                  <span className="text-primary tabular-nums">{formatTND(o.total, locale)}</span>
                </div>
              </div>

              {/* Admin-only Margin & FIFO Traceability */}
              {isAdmin && marginSummary && (
                <div className="mt-4 rounded-xl border border-primary/15 bg-primary-soft/30 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <TrendingUp className="h-3.5 w-3.5" />
                      {tr("Rentabilité commande (Admin uniquement)", "هامش الربح (للإدارة فقط)")}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                      <span className="text-muted-foreground">
                        {tr("Coût achat", "التكلفة")} :{" "}
                        <strong className="text-foreground">
                          {formatTND(marginSummary.totalCost, locale)}
                        </strong>
                      </span>
                      <span className="text-muted-foreground">
                        {tr("Marge brute", "الهامش")} :{" "}
                        <strong
                          className={
                            marginSummary.margin >= 0 ? "text-emerald-700" : "text-rose-700"
                          }
                        >
                          {formatTND(marginSummary.margin, locale)} ({marginSummary.pct.toFixed(1)}
                          %)
                        </strong>
                      </span>
                    </div>
                  </div>
                  {(batchAllocationsQ.data?.length ?? 0) > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-primary/10 pt-2.5 text-xs">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {tr("Lots FIFO :", "الدفعات:")}
                      </span>
                      {batchAllocationsQ.data!.map((a) => (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1.5 rounded-md border bg-card px-2 py-0.5 text-[11px]"
                        >
                          <Badge
                            variant={a.origin_type === "IMPORT" ? "default" : "secondary"}
                            className="px-1 py-0 text-[9px]"
                          >
                            {a.origin_type}
                          </Badge>
                          <span className="font-mono">
                            {a.stock_batches?.batch_code ?? tr("Défaut", "افتراضي")}
                          </span>
                          <span className="tabular-nums">×{a.quantity}</span>
                          <span className="text-muted-foreground tabular-nums">
                            ({formatTND(Number(a.unit_cost_tnd), locale)})
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </AdminSectionCard>

          <ContactAttemptsCard orderId={o.id} />

          {/* Clean Chronological Status History */}
          <AdminSectionCard
            icon={History}
            title={tr("Journal des statuts", "سجل تغييرات الحالة")}
            description={tr(
              "Traçabilité complète de chaque étape validée",
              "تتبع كامل لكل مرحلة تم التحقق منها",
            )}
          >
            {o.order_status_history.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {tr("Aucun événement enregistré.", "لا توجد أحداث مسجلة.")}
              </p>
            ) : (
              <ol className="relative space-y-4 before:absolute before:bottom-2 before:start-2.5 before:top-2 before:w-0.5 before:bg-border">
                {[...o.order_status_history].reverse().map((h) => (
                  <li key={h.id} className="relative flex items-start gap-3 ps-7 text-sm">
                    <span className="absolute start-1 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-primary bg-card" />
                    <div className="min-w-0 flex-1 rounded-lg border bg-muted/20 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <OrderStatusBadge status={h.to_status} />
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatDate(h.created_at, locale, true)}
                        </span>
                      </div>
                      {h.note && <p className="mt-1.5 text-xs text-foreground">{h.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </AdminSectionCard>
        </div>

        {/* Right Column (1/3): Customer & COD Trust, Carrier Tracking, Cash Collection, Returns */}
        <div className="space-y-5">
          {/* Customer & COD Trust Card */}
          <AdminSectionCard
            icon={User}
            title={tr("Client & Adresse", "الحريف والعنوان")}
            actions={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  copyText(
                    `${o.customer_name}\n${o.phone}\n${o.address}, ${o.city}`,
                    tr("Adresse", "العنوان"),
                  )
                }
              >
                <Copy className="h-3.5 w-3.5" />
                {tr("Copier", "نسخ")}
              </Button>
            }
          >
            <div className="space-y-3 text-sm">
              <div>
                <p className="font-semibold text-foreground">{o.customer_name}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                    {o.phone}
                  </span>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-primary"
                    onClick={() => copyText(o.phone, tr("Téléphone", "الهاتف"))}
                    aria-label="Copier téléphone"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
                {o.email && (
                  <p className="mt-0.5 text-xs text-muted-foreground" dir="ltr">
                    {o.email}
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <Button asChild size="sm" variant="outline" className="h-8 flex-1 text-xs">
                  <a href={tel}>
                    <Phone className="h-3.5 w-3.5" />
                    {tr("Appeler", "اتصال")}
                  </a>
                </Button>
                <Button asChild size="sm" variant="outline" className="h-8 flex-1 text-xs">
                  <a href={wa} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                    WhatsApp
                  </a>
                </Button>
              </div>

              <div className="rounded-lg border bg-muted/20 p-3 text-xs">
                <p className="mb-1 flex items-center gap-1 font-semibold text-foreground">
                  <MapPin className="h-3.5 w-3.5 text-primary" />
                  {o.city}
                </p>
                <p className="text-muted-foreground">{o.address}</p>
                {o.instructions && (
                  <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-medium text-amber-900">
                    {o.instructions}
                  </p>
                )}
              </div>

              {/* COD Trust Meter */}
              <div className="rounded-lg border bg-muted/20 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {tr("Fiabilité COD", "موثوقية COD")}
                  </span>
                  <span className="font-bold tabular-nums">{trust.score}/100</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      trust.score >= 70
                        ? "bg-emerald-500"
                        : trust.score >= 40
                          ? "bg-amber-500"
                          : "bg-rose-500",
                    )}
                    style={{ width: `${trust.score}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {locale === "ar" ? trust.labelAr : trust.labelFr}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1 border-t pt-2 text-center text-[11px] tabular-nums">
                  <div>
                    <p className="font-bold text-emerald-700">{deliveredHist}</p>
                    <p className="text-muted-foreground">{tr("Livrées", "مسلّمة")}</p>
                  </div>
                  <div>
                    <p className="font-bold text-rose-700">{cancelledHist}</p>
                    <p className="text-muted-foreground">{tr("Annulées", "ملغاة")}</p>
                  </div>
                  <div>
                    <p className="font-bold text-orange-700">{returnedHist}</p>
                    <p className="text-muted-foreground">{tr("Retours", "مرتجعة")}</p>
                  </div>
                </div>

                {trust.reasons.length > 0 && (
                  <ul className="mt-2.5 space-y-1 border-t pt-2 text-[11px]">
                    {trust.reasons.map((r) => (
                      <li key={r.fr} className="flex items-start gap-1.5">
                        <span
                          className={cn(
                            "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                            r.severity === "high"
                              ? "bg-rose-500"
                              : r.severity === "medium"
                                ? "bg-amber-500"
                                : "bg-emerald-500",
                          )}
                        />
                        <span className="text-foreground/90">{locale === "ar" ? r.ar : r.fr}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 rounded-md bg-background/80 px-2.5 py-1.5 text-[11px] font-medium text-foreground">
                  {locale === "ar" ? trust.recommendedActionAr : trust.recommendedActionFr}
                </p>
              </div>

              {/* AI Confirmation Script Assistant (WhatsApp / Call, FR / AR / Derja) */}
              <div className="space-y-2.5 rounded-lg border border-primary/20 bg-primary-soft/20 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    {tr("Script Confirmation (IA)", "نص التأكيد (ذكاء اصطناعي)")}
                  </span>
                  {scriptSource && (
                    <span className="text-[10px] text-muted-foreground">
                      {scriptSource === "openai" ? "IA" : tr("Modèle local", "قالب محلي")}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(["whatsapp", "call"] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setScriptChannel(ch)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11px] font-medium transition",
                        scriptChannel === ch
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {ch === "whatsapp" ? "WhatsApp" : tr("Appel", "مكالمة")}
                    </button>
                  ))}
                  <span className="mx-0.5 text-border">|</span>
                  {(
                    [
                      { k: "fr", label: "FR" },
                      { k: "ar", label: "AR" },
                      { k: "derja", label: "Derja" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.k}
                      type="button"
                      onClick={() => setScriptTone(t.k)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11px] font-medium transition",
                        scriptTone === t.k
                          ? "border-foreground bg-foreground text-background"
                          : "bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 w-full bg-background text-xs"
                  disabled={scriptMut.isPending}
                  onClick={() => scriptMut.mutate()}
                >
                  {scriptMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                  )}
                  {scriptText
                    ? tr("Régénérer le message", "إعادة التوليد")
                    : tr("Générer script personnalisé", "توليد رسالة مخصصة")}
                </Button>

                {scriptText && (
                  <div className="space-y-2">
                    <Textarea
                      rows={4}
                      value={scriptText}
                      onChange={(e) => setScriptText(e.target.value)}
                      className="bg-background text-xs leading-relaxed"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 flex-1 bg-background text-[11px]"
                        onClick={() => copyText(scriptText, tr("Message", "الرسالة"))}
                      >
                        <Copy className="h-3 w-3" />
                        {tr("Copier", "نسخ")}
                      </Button>
                      {scriptChannel === "whatsapp" && (
                        <Button
                          asChild
                          size="sm"
                          className="h-7 flex-1 bg-emerald-600 text-[11px] text-white hover:bg-emerald-700"
                        >
                          <a
                            href={`https://wa.me/216${normPhone}?text=${encodeURIComponent(scriptText)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <MessageCircle className="h-3 w-3" />
                            {tr("Ouvrir WhatsApp", "فتح واتساب")}
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </AdminSectionCard>

          {/* Integrated Carrier & Parcel Tracking Card */}
          <AdminSectionCard
            icon={Truck}
            title={tr("Suivi Transporteur & Colis", "تتبع شركة التوصيل والطرد")}
            actions={
              <Link
                to="/admin/delivery"
                className="text-xs font-semibold text-primary hover:underline"
              >
                {tr("Livraisons", "التوصيل")}
              </Link>
            }
          >
            {!primaryShipment ? (
              <div className="space-y-3 text-xs">
                <p className="text-muted-foreground">
                  {tr(
                    "Aucun colis transporteur encore associé à cette commande.",
                    "لا يوجد طرد مرتبط بشركة التوصيل لهذا الطلب بعد.",
                  )}
                </p>
                {!pickerOnly && o.status !== "cancelled" && o.status !== "returned" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => setCarrierDispatchOpen(true)}
                  >
                    <Truck className="h-4 w-4 text-primary" />
                    {tr("Créer / Expédier via API", "إنشاء / إرسال عبر API")}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {primaryShipment.delivery_providers?.name ?? tr("Transporteur", "شركة التوصيل")}
                  </span>
                  <AdminStatusPill
                    label={tr(
                      SHIPMENT_STATUS_META[primaryShipment.status]?.fr ?? primaryShipment.status,
                      SHIPMENT_STATUS_META[primaryShipment.status]?.ar ?? primaryShipment.status,
                    )}
                    tone={SHIPMENT_STATUS_META[primaryShipment.status]?.tone ?? "neutral"}
                  />
                </div>

                {primaryShipment.tracking_number && (
                  <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {tr("N° de suivi", "رقم التتبع")}
                      </p>
                      <p className="font-mono text-sm font-bold text-primary">
                        {primaryShipment.tracking_number}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() =>
                        copyText(primaryShipment.tracking_number!, tr("N° de suivi", "رقم التتبع"))
                      }
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}

                <div className="space-y-1 rounded-lg border p-2.5 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{tr("COD colis", "مبلغ COD")}</span>
                    <span className="font-medium">
                      {formatTND(primaryShipment.cod_amount_tnd, locale)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{tr("Frais + comm.", "المصاريف")}</span>
                    <span className="text-amber-700">
                      −
                      {formatTND(
                        Number(primaryShipment.carrier_fee_tnd) +
                          Number(primaryShipment.carrier_commission_tnd),
                        locale,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between border-t pt-1 font-semibold">
                    <span>{tr("Net à recevoir", "الصافي")}</span>
                    <span className="text-emerald-700">
                      {formatTND(primaryShipment.net_payable_tnd, locale)}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1 text-xs"
                    disabled={syncShipmentMut.isPending}
                    onClick={() => syncShipmentMut.mutate(primaryShipment.id)}
                  >
                    {syncShipmentMut.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {tr("Synchroniser", "مزامنة")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1 text-xs"
                    onClick={printLabel}
                  >
                    <Tag className="h-3.5 w-3.5" />
                    {tr("Étiquette", "ملصق")}
                  </Button>
                </div>
              </div>
            )}
          </AdminSectionCard>

          {/* Cash Collection Card */}
          <AdminSectionCard
            icon={Banknote}
            title={tr("Encaissement COD", "تحصيل الدفع COD")}
            actions={<PaymentStatusBadge status={o.payment_status} />}
          >
            {o.cash_collections ? (
              <div className="space-y-1.5 text-xs">
                <p className="text-base font-bold text-emerald-700 tabular-nums">
                  {formatTND(o.cash_collections.amount_collected, locale)}
                </p>
                <p className="text-foreground">
                  {tr("Encaissé par", "حصّله")} :{" "}
                  <strong>{o.cash_collections.collected_by_name}</strong>
                </p>
                <p className="text-muted-foreground tabular-nums">
                  {formatDate(o.cash_collections.collected_at, locale, true)}
                </p>
                {o.cash_collections.note && (
                  <p className="mt-1 rounded bg-muted/40 p-2 text-muted-foreground">
                    {o.cash_collections.note}
                  </p>
                )}
              </div>
            ) : o.status === "delivered" && o.payment_status === "unpaid" ? (
              <div className="space-y-3 text-xs">
                <p className="text-amber-900">
                  {tr(
                    `Commande livrée mais ${formatTND(o.total, locale)} restent à encaisser.`,
                    `الطلب مسلّم ولكن ${formatTND(o.total, locale)} لم تُحصّل بعد.`,
                  )}
                </p>
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setCollectAmount(String(o.total));
                    setCollectOpen(true);
                  }}
                >
                  <Wallet className="h-4 w-4" />
                  {tr("Enregistrer l'encaissement COD", "تسجيل التحصيل")}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {tr(
                  "L'encaissement COD sera disponible dès que la commande sera marquée Livrée.",
                  "يتاح تحصيل COD بمجرد تعليم الطلب كمسلّم.",
                )}
              </p>
            )}
          </AdminSectionCard>

          {/* Returns Card */}
          <AdminSectionCard
            icon={RotateCcw}
            title={tr("Retours SAV associés", "المرتجعات المرتبطة")}
            actions={
              <Link
                to="/admin/returns"
                className="text-xs font-semibold text-primary hover:underline"
              >
                {tr("Voir tout", "الكل")}
              </Link>
            }
          >
            {!returnsQ.data?.length ? (
              <div className="space-y-2.5 text-xs">
                <p className="text-muted-foreground">
                  {tr(
                    "Aucun retour enregistré sur cette commande.",
                    "لا توجد مرتجعات مسجلة لهذا الطلب.",
                  )}
                </p>
                {!pickerOnly && o.status === "delivered" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => setCreateReturnOpen(true)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {tr("Créer un retour", "إنشاء إرجاع")}
                  </Button>
                )}
              </div>
            ) : (
              <ul className="space-y-2.5">
                {returnsQ.data.map((ret) => (
                  <li key={ret.id} className="rounded-lg border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-primary">
                        {ret.reference}
                      </span>
                      <Badge variant="secondary" className="text-[11px]">
                        {tr(
                          RETURN_STATUS_LABELS[ret.status][0],
                          RETURN_STATUS_LABELS[ret.status][1],
                        )}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{ret.reason}</p>
                    <div className="mt-1.5 flex items-center justify-between text-xs tabular-nums">
                      <span className="text-muted-foreground">
                        {formatDate(ret.created_at, locale, true)}
                      </span>
                      {ret.refund_amount > 0 && (
                        <span className="font-semibold text-emerald-700">
                          {formatTND(ret.refund_amount, locale)}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminSectionCard>
        </div>
      </div>

      <CreateReturnDialog
        open={createReturnOpen}
        onOpenChange={setCreateReturnOpen}
        orderId={orderId}
      />

      {/* Status Transition Dialog */}
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {target
                ? tr(
                    ORDER_ACTION_LABELS[target]?.[0] ?? target,
                    ORDER_ACTION_LABELS[target]?.[1] ?? target,
                  )
                : ""}
            </DialogTitle>
            {target && ORDER_ACTION_HELP[target] && (
              <DialogDescription>
                {tr(ORDER_ACTION_HELP[target]![0], ORDER_ACTION_HELP[target]![1])}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>
              {target === "cancelled"
                ? tr("Motif d'annulation (obligatoire)", "سبب الإلغاء (إجباري)")
                : tr("Note interne (facultatif)", "ملاحظة داخلية (اختياري)")}
            </Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder={
                target === "cancelled"
                  ? tr(
                      "Ex: Client injoignable après 3 essais…",
                      "مثال: الحريف غير متاح بعد 3 محاولات…",
                    )
                  : tr("Commentaire sur cette étape…", "تعليق حول هذه المرحلة…")
              }
              className="min-h-24"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>
              {tr("Retour", "رجوع")}
            </Button>
            <Button
              variant={target === "cancelled" ? "destructive" : "default"}
              disabled={updateStatus.isPending || (target === "cancelled" && !note.trim())}
              onClick={() => updateStatus.mutate()}
            >
              {updateStatus.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {tr("Valider le changement", "تأكيد التحديث")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Collect COD Dialog */}
      <Dialog open={collectOpen} onOpenChange={setCollectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Encaisser le paiement COD", "تحصيل دفع الاستلام")}</DialogTitle>
            <DialogDescription>
              {tr(
                "Enregistre l'encaissement espèces/livreur et met à jour le journal financier.",
                "يسجّل التحصيل النقدي ويحدّث السجل المالي.",
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>{tr("Montant encaissé (TND)", "المبلغ المحصّل (د.ت)")}</Label>
              <Input
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                inputMode="decimal"
                dir="ltr"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{tr("Encaissé par", "حصّله")}</Label>
              <Input
                value={collector}
                onChange={(e) => setCollector(e.target.value)}
                maxLength={80}
                placeholder={tr(
                  "Nom du livreur / transporteur / caissier",
                  "اسم الموصل / شركة التوصيل",
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{tr("Note", "ملاحظة")}</Label>
              <Textarea
                value={collectNote}
                onChange={(e) => setCollectNote(e.target.value)}
                maxLength={300}
                className="min-h-20"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCollectOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={collect.isPending || !collector.trim() || !collectAmount}
              onClick={() => collect.mutate()}
            >
              {collect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {tr("Enregistrer l'encaissement", "حفظ التحصيل")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FollowUpTasks orderId={o.id} />

      {/* Proof of delivery and other documents of this order (cahier des charges §8). */}
      <ErpAttachmentsPanel entityType="order" entityId={o.id} defaultDocType="other" />

      {/* Recipient Email Dialog (replaces window.prompt) */}
      <Dialog open={!!emailDialog} onOpenChange={(open) => !open && setEmailDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {emailDialog?.kind === "invoice"
                ? tr("Envoyer la facture par e-mail", "إرسال الفاتورة بالبريد")
                : tr("Envoyer la confirmation par e-mail", "إرسال التأكيد بالبريد")}
            </DialogTitle>
            <DialogDescription>
              {tr(
                "Cette commande ne contient pas encore d'adresse e-mail client. Saisissez-la ci-dessous.",
                "لا يحتوي هذا الطلب على بريد إلكتروني بعد. أدخله أدناه.",
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>{tr("Adresse e-mail du client", "البريد الإلكتروني للحريف")}</Label>
            <Input
              type="email"
              dir="ltr"
              value={emailDialog?.email ?? ""}
              onChange={(e) =>
                setEmailDialog((prev) => (prev ? { ...prev, email: e.target.value } : null))
              }
              placeholder="client@exemple.tn"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailDialog(null)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={emailMut.isPending || !emailDialog?.email.trim()}
              onClick={() =>
                emailDialog &&
                emailMut.mutate({
                  kind: emailDialog.kind,
                  recipientEmail: emailDialog.email.trim(),
                })
              }
            >
              {emailMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
              {tr("Envoyer", "إرسال")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ k, v, accent }: { k: string; v: string; accent?: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn("font-medium tabular-nums", accent)}>{v}</span>
    </div>
  );
}
