import { SavedViews } from "@/components/admin/SavedViews";
import { logSensitiveAccess } from "@/lib/access-journal";
import { CustomerMergePanel } from "@/components/admin/crm/CustomerMergePanel";
import { Customer360Drawer } from "@/components/admin/Customer360Drawer";
import {
  customerMetrics,
  orderCustomerKey,
  resolveCustomerKey,
  segmentRules,
  segmentRuleText,
} from "@/lib/crm/segments";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { useStoredState } from "@/hooks/use-stored-state";
import { FullExportButton } from "@/components/admin/FullExportButton";
import { fetchAllRows } from "@/lib/fetch-all";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Copy,
  Loader2,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { AdminFilterBar, AdminKpiCard, useAdminConfirm } from "@/components/admin/ui";
import { OrderStatusBadge } from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import type { OrderStatus } from "@/lib/orders";
import { classifyCustomerSegments, type SegmentCode } from "@/lib/ops/delivery-crm";
import { computeCrmNextBestAction } from "@/lib/ai/crm-ai";
import {
  addCustomerNote,
  deleteCustomerNote,
  deleteOrArchiveCustomer,
  fetchCrmContacts,
  fetchCustomerConsent,
  fetchCustomerNotes,
  saveCustomerConsent,
  upsertCrmContact,
} from "@/lib/ops/ops-api";

export const Route = createFileRoute("/_authenticated/admin/customers")({
  head: () => ({
    meta: [{ title: "Clients & CRM 360° — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminCustomersPage,
});

const SEGMENT_META: Record<SegmentCode, { fr: string; ar: string }> = {
  vip: { fr: "VIP", ar: "VIP" },
  high_value: { fr: "Gros paniers", ar: "قيمة عالية" },
  returning: { fr: "Fidèles", ar: "متكررون" },
  new: { fr: "Nouveaux", ar: "جدد" },
  active: { fr: "Actifs", ar: "نشطون" },
  inactive: { fr: "Inactifs +60j", ar: "غير نشطين" },
  frequent_returns: { fr: "Retours / Annul.", ar: "إرجاع / إلغاء" },
};

type OrderSummary = {
  id: string;
  reference: string;
  user_id: string | null;
  customer_name: string;
  phone: string;
  email: string | null;
  city: string;
  total: number;
  status: string;
  created_at: string;
};

type CrmCustomer = {
  key: string;
  user_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  orders: OrderSummary[];
  validOrders: number;
  totalSpent: number;
  aov: number;
  cancelledOrReturned: number;
  lastOrderAt: string | null;
  segments: SegmentCode[];
};

const EMPTY_CUSTOMER_FORM = {
  customer_key: "",
  user_id: "" as string,
  full_name: "",
  phone: "",
  email: "",
  city: "Tunis",
  address: "",
  notes: "",
};

function AdminCustomersPage() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  // Arriving from the global search.
  const asked = useRouterState({ select: (s) => (s.location.search as { q?: unknown }).q });
  useEffect(() => {
    if (asked) setQ(String(asked));
  }, [asked]);
  const [segmentFilter, setSegmentFilter] = useStoredState<"all" | SegmentCode>(
    "customers.segment",
    "all",
  );
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [c360UserId, setC360UserId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteChannel, setNoteChannel] = useState("whatsapp");

  // Create / Edit Customer Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CUSTOMER_FORM);
  const [category, setCategory] = useStoredState<string>("customers.category", "all");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim().toLowerCase()), 200);
    return () => clearTimeout(t);
  }, [q]);

  const profilesQ = useQuery({
    queryKey: ["admin", "customers"],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, phone, created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const ordersQ = useQuery({
    queryKey: ["admin", "crm-orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id, reference, user_id, customer_name, phone, email, city, total, status, created_at",
        )
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(1500);
      if (error) throw error;
      return (data ?? []) as OrderSummary[];
    },
  });

  // Products bought, for segmentation by purchased category (§10).
  const boughtQ = useQuery({
    queryKey: ["admin", "crm-categories"],
    queryFn: async () => {
      const { data, error } = await fetchAllRows((from, to) =>
        supabase
          .from("order_items")
          .select("order_id, products(categories(name_fr))")
          .order("id")
          .range(from, to),
      );
      if (error) throw error;
      const map = new Map<string, Set<string>>();
      for (const i of data) {
        const name = i.products?.categories?.name_fr;
        if (name) map.set(i.order_id, (map.get(i.order_id) ?? new Set()).add(name));
      }
      return map;
    },
  });

  const crmContactsQ = useQuery({
    queryKey: ["crm", "contacts"],
    queryFn: fetchCrmContacts,
  });

  const { data: storeSettings } = useQuery(storeSettingsQuery());
  const rules = useMemo(() => segmentRules(storeSettings), [storeSettings]);
  const mergesQ = useQuery({
    queryKey: ["crm", "merges"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customer_merges")
        .select("id, source_key, target_key")
        .is("undone_at", null);
      if (error) throw error;
      return data;
    },
  });

  const customers = useMemo<CrmCustomer[]>(() => {
    const merges = mergesQ.data ?? [];
    const merged = (key: string) => resolveCustomerKey(key, merges) !== key;
    const map = new Map<string, CrmCustomer>();
    const archivedKeys = new Set<string>();
    const now = Date.now();

    for (const p of profilesQ.data ?? []) {
      const key = p.id;
      if (merged(key)) continue;
      map.set(key, {
        key,
        user_id: p.id,
        name: p.full_name || p.email || "Client",
        email: p.email,
        phone: p.phone,
        city: null,
        address: null,
        notes: null,
        orders: [],
        validOrders: 0,
        totalSpent: 0,
        aov: 0,
        cancelledOrReturned: 0,
        lastOrderAt: null,
        segments: [],
      });
    }

    for (const o of ordersQ.data ?? []) {
      const key = resolveCustomerKey(orderCustomerKey(o), merges);
      let c = map.get(key);
      if (!c) {
        c = {
          key,
          user_id: o.user_id,
          name: o.customer_name,
          email: o.email,
          phone: o.phone,
          city: o.city,
          address: null,
          notes: null,
          orders: [],
          validOrders: 0,
          totalSpent: 0,
          aov: 0,
          cancelledOrReturned: 0,
          lastOrderAt: null,
          segments: [],
        };
        map.set(key, c);
      }
      c.orders.push(o);
      if (!c.city && o.city) c.city = o.city;
      if (!c.phone && o.phone) c.phone = o.phone;
      if (!c.lastOrderAt || o.created_at > c.lastOrderAt) c.lastOrderAt = o.created_at;
    }

    // Overlay manual CRM contacts (created/edited/archived via Admin CRUD)
    for (const cc of crmContactsQ.data ?? []) {
      if (merged(cc.customer_key)) continue;
      if (cc.is_archived) {
        archivedKeys.add(cc.customer_key);
        continue;
      }
      const existing = map.get(cc.customer_key);
      if (existing) {
        existing.name = cc.full_name || existing.name;
        existing.phone = cc.phone ?? existing.phone;
        existing.email = cc.email ?? existing.email;
        existing.city = cc.city ?? existing.city;
        existing.address = cc.address ?? existing.address;
        existing.notes = cc.notes ?? existing.notes;
      } else {
        map.set(cc.customer_key, {
          key: cc.customer_key,
          user_id: null,
          name: cc.full_name,
          email: cc.email,
          phone: cc.phone,
          city: cc.city,
          address: cc.address,
          notes: cc.notes,
          orders: [],
          validOrders: 0,
          totalSpent: 0,
          aov: 0,
          cancelledOrReturned: 0,
          lastOrderAt: null,
          segments: [],
        });
      }
    }

    return [...map.values()]
      .filter((c) => !archivedKeys.has(c.key))
      .map((c) => {
        const m = customerMetrics(c.orders, now);
        return {
          ...c,
          validOrders: m.validOrders,
          totalSpent: m.totalSpentTnd,
          cancelledOrReturned: m.cancelledOrReturned,
          aov: m.validOrders > 0 ? m.totalSpentTnd / m.validOrders : 0,
          segments: classifyCustomerSegments(m, rules),
        };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.orders.length - a.orders.length);
  }, [profilesQ.data, ordersQ.data, crmContactsQ.data, mergesQ.data, rules]);

  const activeCustomer = customers.find((c) => c.key === activeKey) ?? null;
  useEffect(() => {
    if (activeKey) logSensitiveAccess("customer_viewed", activeKey);
  }, [activeKey]);

  const notesQ = useQuery({
    queryKey: ["crm", "notes", activeKey],
    enabled: !!activeKey,
    queryFn: async () => {
      const merges = mergesQ.data ?? [];
      const keys = [
        activeKey!,
        ...merges
          .filter((m) => resolveCustomerKey(m.source_key, merges) === activeKey)
          .map((m) => m.source_key),
      ];
      const notes = (await Promise.all(keys.map(fetchCustomerNotes))).flat();
      return notes.sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });

  const consentQ = useQuery({
    queryKey: ["crm", "consent", activeKey],
    enabled: !!activeKey,
    queryFn: () => fetchCustomerConsent(activeKey!),
  });

  const crmAiInsight = useMemo(() => {
    if (!activeCustomer) return null;
    const daysSince = activeCustomer.lastOrderAt
      ? Math.floor((Date.now() - new Date(activeCustomer.lastOrderAt).getTime()) / 86_400_000)
      : null;
    return computeCrmNextBestAction({
      name: activeCustomer.name,
      validOrders: activeCustomer.validOrders,
      totalSpentTnd: activeCustomer.totalSpent,
      aovTnd: activeCustomer.aov,
      cancelledOrReturned: activeCustomer.cancelledOrReturned,
      daysSinceLastOrder: daysSince,
      segments: activeCustomer.segments,
      consent: {
        whatsapp_opt_in: Boolean(consentQ.data?.whatsapp_opt_in),
        sms_opt_in: Boolean(consentQ.data?.sms_opt_in),
        email_opt_in: Boolean(consentQ.data?.email_opt_in),
      },
    });
  }, [activeCustomer, consentQ.data]);

  const saveCustomerMut = useMutation({
    mutationFn: () =>
      upsertCrmContact({
        ...(form.customer_key ? { customer_key: form.customer_key } : {}),
        user_id: form.user_id || null,
        full_name: form.full_name,
        phone: form.phone || null,
        email: form.email || null,
        city: form.city || null,
        address: form.address || null,
        notes: form.notes || null,
      }),
    onSuccess: () => {
      setDialogOpen(false);
      toast.success(
        form.customer_key
          ? tr("Fiche client mise à jour", "تم تحديث بيانات الحريف")
          : tr("Nouveau client créé", "تم إنشاء الحريف بنجاح"),
      );
      qc.invalidateQueries({ queryKey: ["crm", "contacts"] });
      qc.invalidateQueries({ queryKey: ["admin", "customers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const deleteCustomerMut = useMutation({
    mutationFn: (c: CrmCustomer) =>
      deleteOrArchiveCustomer({
        customer_key: c.key,
        hasOrdersOrAccount: Boolean(c.user_id || c.orders.length > 0),
        full_name: c.name,
      }),
    onSuccess: (mode, c) => {
      if (activeKey === c.key) setActiveKey(null);
      toast.success(
        mode === "deleted"
          ? tr("Client supprimé définitivement", "تم حذف الحريف نهائياً")
          : tr(
              "Client archivé du CRM (commandes conservées pour la comptabilité)",
              "تمت أرشفة الحريف مع حفظ طلباته للمحاسبة",
            ),
      );
      qc.invalidateQueries({ queryKey: ["crm", "contacts"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const addNoteMut = useMutation({
    mutationFn: () =>
      addCustomerNote({
        customer_key: activeKey!,
        author_id: user?.id ?? null,
        author_email: user?.email ?? null,
        channel: noteChannel,
        note: noteText,
      }),
    onSuccess: () => {
      setNoteText("");
      toast.success(tr("Note CRM ajoutée", "تمت إضافة الملاحظة"));
      qc.invalidateQueries({ queryKey: ["crm", "notes", activeKey] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const deleteNoteMut = useMutation({
    mutationFn: deleteCustomerNote,
    onSuccess: () => {
      toast.success(tr("Note supprimée", "تم حذف الملاحظة"));
      qc.invalidateQueries({ queryKey: ["crm", "notes", activeKey] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const consentMut = useMutation({
    mutationFn: (patch: { email_opt_in: boolean; sms_opt_in: boolean; whatsapp_opt_in: boolean }) =>
      saveCustomerConsent(activeKey!, patch),
    onSuccess: () => {
      toast.success(tr("Préférences de consentement enregistrées", "تم حفظ تفضيلات التواصل"));
      qc.invalidateQueries({ queryKey: ["crm", "consent", activeKey] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function openCreate() {
    setForm(EMPTY_CUSTOMER_FORM);
    setDialogOpen(true);
  }

  function openEdit(c: CrmCustomer) {
    setForm({
      customer_key: c.key,
      user_id: c.user_id ?? "",
      full_name: c.name,
      phone: c.phone ?? "",
      email: c.email ?? "",
      city: c.city ?? "",
      address: c.address ?? "",
      notes: c.notes ?? "",
    });
    setDialogOpen(true);
  }

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (segmentFilter !== "all" && !c.segments.includes(segmentFilter)) return false;
      if (category !== "all" && !c.orders.some((o) => boughtQ.data?.get(o.id)?.has(category)))
        return false;
      if (!debounced) return true;
      return `${c.name} ${c.email ?? ""} ${c.phone ?? ""} ${c.city ?? ""}`
        .toLowerCase()
        .includes(debounced);
    });
  }, [customers, segmentFilter, debounced, category, boughtQ.data]);

  const categories = [
    ...new Set([...(boughtQ.data?.values() ?? [])].flatMap((x) => [...x])),
  ].sort();

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Users}
        title={tr("Clients & CRM 360°", "الحرفاء وإدارة العلاقات CRM")}
        description={tr(
          "Segmentez vos clients (VIP, fidèles, retours) et consultez leur historique 360°.",
          "إنشاء وتعديل وحذف الحرفاء، تصنيف تلقائي، السجل الزمني الكامل وتفضيلات التواصل.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <FullExportButton kind="customers" />
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" /> {tr("Nouveau client", "حريف جديد")}
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminKpiCard
          icon={Users}
          label={tr("Clients actifs", "الحرفاء النشطون")}
          value={customers.length}
          tone="primary"
          active={segmentFilter === "all"}
          onClick={() => setSegmentFilter("all")}
        />
        <AdminKpiCard
          label={tr("Clients VIP", "حرفاء VIP")}
          value={customers.filter((c) => c.segments.includes("vip")).length}
          tone="success"
          active={segmentFilter === "vip"}
          onClick={() => setSegmentFilter("vip")}
        />
        <AdminKpiCard
          label={tr("Clients fidèles", "حرفاء متكررون")}
          value={customers.filter((c) => c.segments.includes("returning")).length}
          tone="info"
          active={segmentFilter === "returning"}
          onClick={() => setSegmentFilter("returning")}
        />
        <AdminKpiCard
          label={tr("À surveiller (Retours/Annul.)", "إرجاع / إلغاء متكرر")}
          value={customers.filter((c) => c.segments.includes("frequent_returns")).length}
          tone="warning"
          active={segmentFilter === "frequent_returns"}
          onClick={() => setSegmentFilter("frequent_returns")}
        />
      </div>

      {/* Segment Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="rounded-full"
          variant={segmentFilter === "all" ? "default" : "outline"}
          onClick={() => setSegmentFilter("all")}
        >
          {tr("Tous", "الكل")} ({customers.length})
        </Button>
        {(Object.keys(SEGMENT_META) as SegmentCode[]).map((code) => {
          const count = customers.filter((c) => c.segments.includes(code)).length;
          return (
            <Button
              key={code}
              size="sm"
              className="rounded-full"
              variant={segmentFilter === code ? "default" : "outline"}
              onClick={() => setSegmentFilter(code)}
            >
              {tr(SEGMENT_META[code].fr, SEGMENT_META[code].ar)} ({count})
            </Button>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        {tr(
          "Règles : VIP dès 3 commandes valides ou 500 TND ; panier élevé dès 200 TND en moyenne ; fidèle dès 2 commandes ; nouveau : 1 commande depuis 30 jours au plus ; inactif : aucune commande depuis 60 jours ; à surveiller : au moins une annulation, un refus ou un retour.",
          "VIP: ثلاث طلبات صالحة أو 500 د.ت. سلة مرتفعة: 200 د.ت. متكرر: طلبان. جديد: طلب واحد خلال 30 يوماً. غير نشط: 60 يوماً. للمراقبة: إلغاء أو رفض أو إرجاع.",
        )}
      </p>

      <SavedViews
        storageKey="saved-views:customers"
        current={{ q, segmentFilter, category }}
        onApply={(v) => {
          setQ(v.q);
          setDebounced(v.q);
          setSegmentFilter(v.segmentFilter);
          setCategory(v.category);
        }}
      />
      <AdminFilterBar className="mb-0">
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="h-9 w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Toutes les catégories", "كل الأقسام")}</SelectItem>
            {categories.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr(
              "Nom, e-mail, téléphone, gouvernorat…",
              "الاسم، البريد، الهاتف، الولاية…",
            )}
            className="h-9 ps-9"
          />
        </div>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {filtered.length} {tr("résultat(s)", "نتيجة")}
        </span>
      </AdminFilterBar>

      {profilesQ.isLoading || ordersQ.isLoading ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : profilesQ.error || ordersQ.error ? (
        <ErrorState error={profilesQ.error ?? ordersQ.error} />
      ) : !filtered.length ? (
        <EmptyState
          icon={Users}
          title={tr("Aucun client dans ce segment", "لا يوجد حرفاء في هذه الفئة")}
          action={
            <Button onClick={openCreate}>
              <Plus /> {tr("Ajouter un client", "إضافة حريف")}
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">{tr("Client", "الحريف")}</th>
                  <th className="px-4 py-3 text-start">{tr("Segments", "الشرائح")}</th>
                  <th className="px-4 py-3 text-end">{tr("Commandes", "الطلبات")}</th>
                  <th className="px-4 py-3 text-end">{tr("LTV (DT)", "القيمة الإجمالية")}</th>
                  <th className="px-4 py-3 text-end">{tr("Panier moyen", "متوسط السلة")}</th>
                  <th className="px-4 py-3 text-end">{tr("Actions", "إجراءات")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((c) => (
                  <tr key={c.key} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-medium">{c.name}</p>
                      <p className="text-xs text-muted-foreground" dir="ltr">
                        {c.phone || c.email || "—"} {c.city ? `· ${c.city}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {c.segments.length ? (
                          c.segments.map((s) => (
                            <Badge
                              key={s}
                              variant={s === "vip" ? "default" : "secondary"}
                              title={tr(...segmentRuleText(s, rules))}
                              className="text-[10px]"
                            >
                              {tr(SEGMENT_META[s].fr, SEGMENT_META[s].ar)}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">{c.orders.length}</td>
                    <td className="px-4 py-3 text-end font-semibold text-primary tabular-nums">
                      {formatTND(c.totalSpent, locale)}
                    </td>
                    <td className="px-4 py-3 text-end text-xs text-muted-foreground tabular-nums">
                      {formatTND(c.aov, locale)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (c.user_id) {
                              setC360UserId(c.user_id);
                            } else {
                              setActiveKey(c.key);
                            }
                          }}
                        >
                          {tr("Fiche 360°", "ملف 360°")}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label={tr("Modifier", "تعديل")}
                          onClick={() => openEdit(c)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          aria-label={tr("Supprimer", "حذف")}
                          disabled={deleteCustomerMut.isPending}
                          onClick={() =>
                            confirm({
                              title: tr(
                                `Supprimer / archiver le client « ${c.name} » ?`,
                                `حذف / أرشفة الحريف « ${c.name} »؟`,
                              ),
                              confirmLabel: tr("Confirmer", "تأكيد"),
                              destructive: true,
                              onConfirm: () => deleteCustomerMut.mutate(c),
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

      {/* Create / Edit Customer Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {form.customer_key
                ? tr("Modifier la fiche client", "تعديل بيانات الحريف")
                : tr("Nouveau client CRM", "إضافة حريف جديد")}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.full_name.trim()) return;
              saveCustomerMut.mutate();
            }}
            className="grid gap-3 md:grid-cols-2"
          >
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Nom complet *", "الاسم الكامل *")}</Label>
              <Input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Ex: Amira Ben Salah"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Téléphone", "الهاتف")}</Label>
              <Input
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="22 123 456"
              />
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                dir="ltr"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="client@exemple.tn"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Gouvernorat / Ville", "الولاية / المدينة")}</Label>
              <Input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Tunis, Sfax, Sousse..."
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Adresse", "العنوان")}</Label>
              <Input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Rue, résidence..."
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Notes CRM", "ملاحظات")}</Label>
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <DialogFooter className="md:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                {tr("Annuler", "إلغاء")}
              </Button>
              <Button type="submit" disabled={saveCustomerMut.isPending}>
                {saveCustomerMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Enregistrer", "حفظ")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Customer 360° Sheet */}
      <Sheet open={!!activeCustomer} onOpenChange={(o) => !o && setActiveKey(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {activeCustomer && (
            <div className="space-y-5 p-2">
              <SheetHeader>
                <div className="flex items-start justify-between gap-2 pe-6">
                  <div>
                    <SheetTitle>{activeCustomer.name}</SheetTitle>
                    <SheetDescription dir="ltr">
                      {activeCustomer.email || "Invité"} · {activeCustomer.phone || "—"} ·{" "}
                      {activeCustomer.city || "Tunisie"}
                    </SheetDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openEdit(activeCustomer)}>
                    <Pencil className="h-3.5 w-3.5" /> {tr("Modifier", "تعديل")}
                  </Button>
                </div>
              </SheetHeader>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border p-3">
                  <p className="text-[11px] text-muted-foreground">{tr("Commandes", "الطلبات")}</p>
                  <p className="text-lg font-bold">{activeCustomer.orders.length}</p>
                </div>
                <div className="rounded-xl border p-3">
                  <p className="text-[11px] text-muted-foreground">LTV</p>
                  <p className="text-lg font-bold text-primary">
                    {formatTND(activeCustomer.totalSpent, locale)}
                  </p>
                </div>
                <div className="rounded-xl border p-3">
                  <p className="text-[11px] text-muted-foreground">
                    {tr("Panier moy.", "المتوسط")}
                  </p>
                  <p className="text-lg font-bold">{formatTND(activeCustomer.aov, locale)}</p>
                </div>
              </div>

              {activeCustomer.address && (
                <p className="rounded-xl border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                  <strong>{tr("Adresse :", "العنوان:")}</strong> {activeCustomer.address}
                </p>
              )}

              <CustomerMergePanel
                customer={activeCustomer}
                all={customers}
                merges={mergesQ.data ?? []}
              />

              {crmAiInsight && (
                <div className="space-y-2 rounded-xl border border-primary/25 bg-primary-soft/20 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      {tr("Synthèse 360° & Next Best Action", "ملخص 360° والإجراء المقترح")}
                    </span>
                    <Badge
                      variant={
                        crmAiInsight.churnRisk === "high"
                          ? "destructive"
                          : crmAiInsight.churnRisk === "medium"
                            ? "outline"
                            : "secondary"
                      }
                      className="text-[10px]"
                    >
                      {crmAiInsight.churnRisk === "high"
                        ? tr("Risque inactivité", "خطر انقطاع")
                        : crmAiInsight.churnRisk === "medium"
                          ? tr("À suivre", "للمتابعة")
                          : tr("Actif", "نشط")}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">
                    {locale === "ar" ? crmAiInsight.summaryAr : crmAiInsight.summaryFr}
                  </p>
                  <p className="font-medium text-foreground">
                    {locale === "ar" ? crmAiInsight.nextActionAr : crmAiInsight.nextActionFr}
                  </p>
                  {crmAiInsight.allowedChannel !== "none" && crmAiInsight.draftMessageFr ? (
                    <div className="space-y-1.5 rounded-lg border bg-background p-2.5">
                      <p className="text-[11px] text-muted-foreground">
                        {locale === "ar"
                          ? crmAiInsight.draftMessageAr
                          : crmAiInsight.draftMessageFr}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            const msg =
                              (locale === "ar"
                                ? crmAiInsight.draftMessageAr
                                : crmAiInsight.draftMessageFr) ?? "";
                            void navigator.clipboard.writeText(msg);
                            toast.success(tr("Message copié", "تم نسخ الرسالة"));
                          }}
                        >
                          <Copy className="h-3 w-3" />
                          {tr("Copier", "نسخ")}
                        </Button>
                        {crmAiInsight.allowedChannel === "whatsapp" && activeCustomer.phone && (
                          <Button
                            asChild
                            size="sm"
                            className="h-7 bg-emerald-600 text-[11px] text-white hover:bg-emerald-700"
                          >
                            <a
                              href={`https://wa.me/216${activeCustomer.phone.replace(/\D/g, "").replace(/^216/, "")}?text=${encodeURIComponent((locale === "ar" ? crmAiInsight.draftMessageAr : crmAiInsight.draftMessageFr) ?? "")}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      {tr(
                        "Aucun envoi marketing suggéré (consentement opt-in requis ou profil à surveiller).",
                        "لا يُقترح إرسال تسويقي (يتطلب موافقة الحريف أو مراجعة السجل).",
                      )}
                    </p>
                  )}
                </div>
              )}

              {/* Consents */}
              {consentQ.data && (
                <div className="space-y-2 rounded-xl border bg-muted/30 p-3.5 text-sm">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {tr("Consentements communication", "موافقات التواصل")}
                  </p>
                  <div className="flex flex-wrap gap-4">
                    {(["whatsapp_opt_in", "sms_opt_in", "email_opt_in"] as const).map((field) => (
                      <label key={field} className="flex items-center gap-2 text-xs">
                        <Switch
                          checked={consentQ.data[field]}
                          onCheckedChange={(v) =>
                            consentMut.mutate({ ...consentQ.data, [field]: v })
                          }
                        />
                        {field === "whatsapp_opt_in"
                          ? "WhatsApp"
                          : field === "sms_opt_in"
                            ? "SMS"
                            : "Email"}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Add CRM Note */}
              <div className="space-y-2 rounded-xl border p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold">
                  <MessageSquarePlus className="h-3.5 w-3.5 text-primary" />
                  {tr("Ajouter une interaction / note", "إضافة ملاحظة أو تواصل")}
                </p>
                <div className="flex gap-2">
                  <Select value={noteChannel} onValueChange={setNoteChannel}>
                    <SelectTrigger className="w-36 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="phone">{tr("Téléphone", "هاتف")}</SelectItem>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="internal">
                        {tr("Note interne", "ملاحظة داخلية")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    disabled={addNoteMut.isPending || !noteText.trim()}
                    onClick={() => addNoteMut.mutate()}
                  >
                    <Send className="h-3.5 w-3.5" /> {tr("Ajouter", "إضافة")}
                  </Button>
                </div>
                <Textarea
                  rows={2}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={tr(
                    "Résumé d'appel, confirmation COD, demande SAV…",
                    "ملخص المكالمة أو الملاحظة…",
                  )}
                />
              </div>

              {/* Timeline: Notes + Orders */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  {tr("Timeline client", "السجل الزمني للحريف")}
                </p>
                {(notesQ.data ?? []).map((n) => (
                  <div key={n.id} className="rounded-xl border bg-muted/20 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {n.channel}
                      </Badge>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">
                          {formatDate(n.created_at, locale)}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteNoteMut.mutate(n.id)}
                          className="text-destructive hover:opacity-75"
                          aria-label={tr("Supprimer note", "حذف الملاحظة")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5">{n.note}</p>
                  </div>
                ))}
                {activeCustomer.orders.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border p-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold">{o.reference}</p>
                      <p className="text-muted-foreground">{formatDate(o.created_at, locale)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{formatTND(Number(o.total), locale)}</span>
                      <OrderStatusBadge status={o.status as OrderStatus} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Customer360Drawer customerId={c360UserId} onClose={() => setC360UserId(null)} />
    </div>
  );
}
