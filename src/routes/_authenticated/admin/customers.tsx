import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { MessageSquarePlus, Search, Send, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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
import { OrderStatusBadge } from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import type { OrderStatus } from "@/lib/orders";
import { classifyCustomerSegments, type SegmentCode } from "@/lib/ops/delivery-crm";
import {
  addCustomerNote,
  fetchCustomerConsent,
  fetchCustomerNotes,
  saveCustomerConsent,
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
  orders: OrderSummary[];
  validOrders: number;
  totalSpent: number;
  aov: number;
  cancelledOrReturned: number;
  lastOrderAt: string | null;
  segments: SegmentCode[];
};

function AdminCustomersPage() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();

  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [segmentFilter, setSegmentFilter] = useState<"all" | SegmentCode>("all");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteChannel, setNoteChannel] = useState("whatsapp");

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
        .order("created_at", { ascending: false })
        .limit(1500);
      if (error) throw error;
      return (data ?? []) as OrderSummary[];
    },
  });

  const customers = useMemo<CrmCustomer[]>(() => {
    const map = new Map<string, CrmCustomer>();
    const now = Date.now();

    for (const p of profilesQ.data ?? []) {
      const key = p.id;
      map.set(key, {
        key,
        user_id: p.id,
        name: p.full_name || p.email || "Client",
        email: p.email,
        phone: p.phone,
        city: null,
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
      const key = o.user_id || `phone:${o.phone.replace(/\D/g, "")}`;
      let c = map.get(key);
      if (!c) {
        c = {
          key,
          user_id: o.user_id,
          name: o.customer_name,
          email: o.email,
          phone: o.phone,
          city: o.city,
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
      if (o.status === "cancelled" || o.status === "returned") {
        c.cancelledOrReturned += 1;
      } else {
        c.validOrders += 1;
        c.totalSpent += Number(o.total) || 0;
      }
      if (!c.lastOrderAt || o.created_at > c.lastOrderAt) c.lastOrderAt = o.created_at;
    }

    return [...map.values()]
      .map((c) => {
        const aov = c.validOrders > 0 ? c.totalSpent / c.validOrders : 0;
        const daysSince = c.lastOrderAt
          ? Math.floor((now - new Date(c.lastOrderAt).getTime()) / 86_400_000)
          : null;
        return {
          ...c,
          aov,
          segments: classifyCustomerSegments({
            totalOrders: c.orders.length,
            validOrders: c.validOrders,
            totalSpentTnd: c.totalSpent,
            cancelledOrReturned: c.cancelledOrReturned,
            daysSinceLastOrder: daysSince,
          }),
        };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.orders.length - a.orders.length);
  }, [profilesQ.data, ordersQ.data]);

  const activeCustomer = customers.find((c) => c.key === activeKey) ?? null;

  const notesQ = useQuery({
    queryKey: ["crm", "notes", activeKey],
    enabled: !!activeKey,
    queryFn: () => fetchCustomerNotes(activeKey!),
  });

  const consentQ = useQuery({
    queryKey: ["crm", "consent", activeKey],
    enabled: !!activeKey,
    queryFn: () => fetchCustomerConsent(activeKey!),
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

  const consentMut = useMutation({
    mutationFn: (patch: { email_opt_in: boolean; sms_opt_in: boolean; whatsapp_opt_in: boolean }) =>
      saveCustomerConsent(activeKey!, patch),
    onSuccess: () => {
      toast.success(tr("Préférences de consentement enregistrées", "تم حفظ تفضيلات التواصل"));
      qc.invalidateQueries({ queryKey: ["crm", "consent", activeKey] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (segmentFilter !== "all" && !c.segments.includes(segmentFilter)) return false;
      if (!debounced) return true;
      return `${c.name} ${c.email ?? ""} ${c.phone ?? ""} ${c.city ?? ""}`
        .toLowerCase()
        .includes(debounced);
    });
  }, [customers, segmentFilter, debounced]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Users}
        title={tr("Clients & CRM 360°", "الحرفاء وإدارة العلاقات CRM")}
        description={tr(
          "Segmentation automatique (VIP, fidèles, retours), valeur vie client (LTV), timeline et consentements.",
          "تصنيف تلقائي للحرفاء، قيمة الحريف، السجل الزمني الكامل وتفضيلات التواصل.",
        )}
      />

      {/* Segment Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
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
              variant={segmentFilter === code ? "default" : "outline"}
              onClick={() => setSegmentFilter(code)}
            >
              {tr(SEGMENT_META[code].fr, SEGMENT_META[code].ar)} ({count})
            </Button>
          );
        })}
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tr(
            "Nom, e-mail, téléphone, gouvernorat…",
            "الاسم، البريد، الهاتف، الولاية…",
          )}
          className="ps-9"
        />
      </div>

      {profilesQ.isLoading || ordersQ.isLoading ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : profilesQ.error || ordersQ.error ? (
        <ErrorState error={profilesQ.error ?? ordersQ.error} />
      ) : !filtered.length ? (
        <EmptyState
          icon={Users}
          title={tr("Aucun client dans ce segment", "لا يوجد حرفاء في هذه الفئة")}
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
                  <th className="px-4 py-3" />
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
                      <Button size="sm" variant="outline" onClick={() => setActiveKey(c.key)}>
                        {tr("Fiche 360°", "ملف 360°")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customer 360° Sheet */}
      <Sheet open={!!activeCustomer} onOpenChange={(o) => !o && setActiveKey(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {activeCustomer && (
            <div className="space-y-5 p-2">
              <SheetHeader>
                <SheetTitle>{activeCustomer.name}</SheetTitle>
                <SheetDescription dir="ltr">
                  {activeCustomer.email || "Invité"} · {activeCustomer.phone || "—"} ·{" "}
                  {activeCustomer.city || "Tunisie"}
                </SheetDescription>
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
                    <div className="flex items-center justify-between">
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {n.channel}
                      </Badge>
                      <span className="text-muted-foreground">
                        {formatDate(n.created_at, locale)}
                      </span>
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
    </div>
  );
}
