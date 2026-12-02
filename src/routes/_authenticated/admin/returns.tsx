import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeftRight,
  Copy,
  Loader2,
  MessageCircle,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { CreateReturnDialog } from "@/components/admin/returns/CreateReturnDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { AdminFilterBar, AdminStatusPill, type AdminTone } from "@/components/admin/ui";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { RETURN_STATUS_LABELS, type ReturnStatus } from "@/lib/orders";
import { classifyReturnReason } from "@/lib/ai/returns-reviews";
import { draftReturnCustomerMessage } from "@/lib/ai/returns-reviews.functions";

export const Route = createFileRoute("/_authenticated/admin/returns")({
  head: () => ({
    meta: [{ title: "Retours — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminReturnsPage,
});

const ALL = "__all__";

type ReturnRow = {
  id: string;
  reference: string;
  order_id: string;
  reason: string;
  description: string | null;
  resolution_type?: "refund" | "exchange" | null;
  exchange_note?: string | null;
  exchange_order_id?: string | null;
  status: ReturnStatus;
  refund_amount: number;
  created_at: string;
  orders: { reference: string; customer_name: string } | null;
  exchange_order?: { id: string; reference: string } | null;
  return_items: {
    id: string;
    quantity: number;
    condition: string | null;
    processed_at: string | null;
    order_items: { product_name: string; variant_label: string | null } | null;
  }[];
};

const NEXT: Partial<Record<ReturnStatus, ReturnStatus[]>> = {
  requested: ["approved", "rejected"],
  approved: ["received", "rejected"],
  received: [],
  rejected: [],
  processed: [],
};

const RETURN_TONE: Record<ReturnStatus, AdminTone> = {
  requested: "warning",
  approved: "info",
  received: "violet",
  processed: "success",
  rejected: "danger",
};

function AdminReturnsPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState(ALL);
  const [active, setActive] = useState<ReturnRow | null>(null);
  const [target, setTarget] = useState<ReturnStatus | null>(null);
  const [note, setNote] = useState("");
  const [processOpen, setProcessOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [exchangeReturn, setExchangeReturn] = useState<ReturnRow | null>(null);
  const [exchangeVariantId, setExchangeVariantId] = useState("");
  const [exchangeQty, setExchangeQty] = useState("1");
  const [exchangeNoteInput, setExchangeNoteInput] = useState("");
  const [creditReturn, setCreditReturn] = useState<ReturnRow | null>(null);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditValidDays, setCreditValidDays] = useState("180");
  const [creditNoteInput, setCreditNoteInput] = useState("");
  const [conditions, setConditions] = useState<Record<string, string>>({});
  const [draftDialog, setDraftDialog] = useState<{
    returnRow: ReturnRow;
    lang: "fr" | "ar";
    message: string;
    phone: string | null;
    source: "openai" | "local_template" | null;
  } | null>(null);

  const draftMsgMut = useMutation({
    mutationFn: (vars: { returnId: string; lang: "fr" | "ar" }) =>
      draftReturnCustomerMessage({ data: { returnId: vars.returnId, locale: vars.lang } }),
    onSuccess: (res, vars) => {
      setDraftDialog((prev) =>
        prev && prev.returnRow.id === vars.returnId
          ? {
              ...prev,
              lang: vars.lang,
              message: res.message,
              phone: res.customerPhone,
              source: res.source,
            }
          : prev,
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function openAiDraft(r: ReturnRow) {
    const defaultLang: "fr" | "ar" = locale === "ar" ? "ar" : "fr";
    setDraftDialog({
      returnRow: r,
      lang: defaultLang,
      message: "",
      phone: null,
      source: null,
    });
    draftMsgMut.mutate({ returnId: r.id, lang: defaultLang });
  }

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const list = useQuery({
    queryKey: ["admin", "returns", { status }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let query = (supabase as any)
        .from("returns")
        .select(
          `id, reference, order_id, reason, description, resolution_type, exchange_note, exchange_order_id, status, refund_amount, created_at,
           orders!returns_order_id_fkey(reference, customer_name),
           exchange_order:orders!returns_exchange_order_id_fkey(id, reference),
           return_items(id, quantity, condition, processed_at, order_items(product_name, variant_label))`,
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (status !== ALL) query = query.eq("status", status as ReturnStatus);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as ReturnRow[];
    },
  });

  type CreditNoteRow = {
    id: string;
    code: string;
    return_id: string | null;
    order_id: string;
    amount_tnd: number;
    remaining_tnd: number;
    status: "active" | "used" | "expired" | "cancelled";
    expires_at: string | null;
  };

  const creditNotesQ = useQuery({
    queryKey: ["admin", "credit-notes"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("credit_notes")
        .select("id, code, return_id, order_id, amount_tnd, remaining_tnd, status, expires_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) return [];
      return (data ?? []) as CreditNoteRow[];
    },
  });

  const creditNoteByReturn = useMemo(() => {
    const m = new Map<string, CreditNoteRow>();
    for (const cn of creditNotesQ.data ?? []) {
      if (cn.return_id && cn.status !== "cancelled") m.set(cn.return_id, cn);
    }
    return m;
  }, [creditNotesQ.data]);

  const issueCreditMut = useMutation({
    mutationFn: async () => {
      if (!creditReturn) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_issue_credit_note", {
        _return_id: creditReturn.id,
        _amount_tnd: Number(creditAmount || 0),
        _notes: creditNoteInput.trim() || null,
        _valid_days: Math.max(7, Number(creditValidDays || 180)),
      });
      if (error) throw error;
      return data as { code: string; amount_tnd: number; expires_at: string };
    },
    onSuccess: (res) => {
      toast.success(
        tr(
          `Avoir ${res?.code ?? ""} émis (${formatTND(Number(res?.amount_tnd ?? 0), locale)}) — utilisable au checkout !`,
          `تم إصدار إشعار دائن ${res?.code ?? ""}`,
        ),
      );
      setCreditReturn(null);
      setCreditAmount("");
      setCreditNoteInput("");
      qc.invalidateQueries({ queryKey: ["admin", "credit-notes"] });
      qc.invalidateQueries({ queryKey: ["admin", "returns"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const variantsQ = useQuery({
    queryKey: ["admin", "returns", "exchange-variants"],
    enabled: !!exchangeReturn,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_variants")
        .select("id, sku, price, products(name_fr), inventory(available)")
        .eq("is_active", true)
        .order("sku")
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        sku: string;
        price: number | null;
        products: { name_fr: string } | null;
        inventory: { available: number } | { available: number }[] | null;
      }[];
    },
  });

  const createExchangeMut = useMutation({
    mutationFn: async () => {
      if (!exchangeReturn || !exchangeVariantId) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_create_exchange_order", {
        _return_id: exchangeReturn.id,
        _replacement_variant_id: exchangeVariantId,
        _quantity: Math.max(1, Number(exchangeQty) || 1),
        _note: exchangeNoteInput.trim() || exchangeReturn.exchange_note || null,
      });
      if (error) throw error;
      return data as { order_id: string; reference: string };
    },
    onSuccess: (res) => {
      toast.success(
        tr(
          `Commande d'échange ${res?.reference ?? ""} créée et stock réservé !`,
          `تم إنشاء طلب الاستبدال ${res?.reference ?? ""} وحجز المخزون`,
        ),
      );
      setExchangeReturn(null);
      setExchangeVariantId("");
      setExchangeQty("1");
      setExchangeNoteInput("");
      qc.invalidateQueries({ queryKey: ["admin", "returns"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const filtered = (list.data ?? []).filter((r) => {
    if (!debounced) return true;
    const hay =
      `${r.reference} ${r.orders?.reference ?? ""} ${r.orders?.customer_name ?? ""} ${r.reason}`.toLowerCase();
    return hay.includes(debounced.toLowerCase());
  });

  const productReturnCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of list.data ?? []) {
      if (r.status === "rejected") continue;
      const seen = new Set<string>();
      for (const item of r.return_items ?? []) {
        const name = item.order_items?.product_name?.trim().toLowerCase();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return counts;
  }, [list.data]);

  const updateStatus = useMutation({
    mutationFn: async () => {
      if (!active || !target) return;
      const trimmed = note.trim();
      const { error } = await supabase.rpc("update_return_status", {
        _return_id: active.id,
        _status: target,
        ...(trimmed ? { _note: trimmed } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Statut du retour mis à jour", "تم تحديث حالة الإرجاع"));
      setTarget(null);
      setNote("");
      setActive(null);
      qc.invalidateQueries({ queryKey: ["admin", "returns"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const processReturn = useMutation({
    mutationFn: async () => {
      if (!active) return;
      const items = active.return_items
        .filter((i) => !i.processed_at)
        .map((i) => ({
          return_item_id: i.id,
          condition: conditions[i.id] || "resalable",
        }));
      const trimmed = note.trim();
      const { error } = await supabase.rpc("process_return", {
        _return_id: active.id,
        _items: items,
        ...(trimmed ? { _note: trimmed } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Retour traité", "تمت معالجة الإرجاع"));
      setProcessOpen(false);
      setActive(null);
      setNote("");
      qc.invalidateQueries({ queryKey: ["admin", "returns"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div>
      <PageHeader
        icon={RotateCcw}
        title={tr("Retours", "الإرجاع")}
        description={tr(
          "Approuvez, recevez et retraitez les demandes de retour.",
          "وافقوا واستلموا وعالجوا طلبات الإرجاع.",
        )}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            {tr("Nouveau retour", "إرجاع جديد")}
          </Button>
        }
      />
      <CreateReturnDialog open={createOpen} onOpenChange={setCreateOpen} />

      {/* Interactive Return Status Pipeline */}
      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            { key: ALL, label: tr("Tous", "الكل") },
            ...(Object.keys(RETURN_STATUS_LABELS) as ReturnStatus[]).map((s) => ({
              key: s,
              label: tr(RETURN_STATUS_LABELS[s][0], RETURN_STATUS_LABELS[s][1]),
            })),
          ] as { key: string; label: string }[]
        ).map((tab) => {
          const activeTab = status === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatus(tab.key)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all",
                activeTab
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <AdminFilterBar>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr(
              "Réf. retour, commande, client, motif…",
              "مرجع الإرجاع / الطلب / الحريف…",
            )}
            className="h-9 ps-9"
          />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-9 w-48 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{tr("Tous les statuts", "كل الحالات")}</SelectItem>
            {(Object.keys(RETURN_STATUS_LABELS) as ReturnStatus[]).map((s) => (
              <SelectItem key={s} value={s}>
                {tr(RETURN_STATUS_LABELS[s][0], RETURN_STATUS_LABELS[s][1])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </AdminFilterBar>

      {list.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !filtered.length ? (
        <EmptyState
          icon={RotateCcw}
          title={tr("Aucun retour", "لا توجد إرجاعات")}
          description={tr(
            "Les demandes de retour clients apparaîtront ici.",
            "ستظهر هنا طلبات إرجاع الحرفاء.",
          )}
        />
      ) : (
        <ul className="space-y-3">
          {filtered.map((r) => {
            const triage = classifyReturnReason(r.reason, r.description);
            const repeatProduct = (r.return_items ?? [])
              .map((i) => ({
                name: i.order_items?.product_name ?? "",
                count:
                  productReturnCounts.get(
                    (i.order_items?.product_name ?? "").trim().toLowerCase(),
                  ) ?? 0,
              }))
              .find((x) => x.count >= 2);

            return (
              <li
                key={r.id}
                className="rounded-xl border bg-card p-4 shadow-card transition-colors hover:border-primary/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono font-semibold text-primary">{r.reference}</p>
                      <Badge variant="outline" className="text-[10px]">
                        {tr(triage.labelFr, triage.labelAr)}
                      </Badge>
                      {repeatProduct && (
                        <Badge className="gap-1 border-0 bg-amber-100 text-[10px] text-amber-950 hover:bg-amber-100">
                          <AlertTriangle className="h-3 w-3" />
                          {tr(
                            `${repeatProduct.count} retours sur ce produit`,
                            `${repeatProduct.count} إرجاعات على هذا المنتج`,
                          )}
                        </Badge>
                      )}
                      {r.resolution_type === "exchange" && (
                        <Badge className="border-0 bg-violet-100 text-violet-900 hover:bg-violet-100">
                          <ArrowLeftRight className="me-1 h-3 w-3" />
                          {tr("Échange", "استبدال")}
                        </Badge>
                      )}
                      {r.exchange_order?.reference && (
                        <Link
                          to="/admin/orders/$orderId"
                          params={{ orderId: r.exchange_order.id }}
                          className="rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 font-mono text-xs font-medium text-violet-900 hover:underline"
                        >
                          → {r.exchange_order.reference}
                        </Link>
                      )}
                      {creditNoteByReturn.get(r.id) &&
                        (() => {
                          const cn = creditNoteByReturn.get(r.id)!;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(cn.code);
                                toast.success(
                                  tr(`Code avoir ${cn.code} copié`, `تم نسخ رمز الرصيد ${cn.code}`),
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-medium text-emerald-900 hover:bg-emerald-100"
                              title={tr("Cliquer pour copier le code avoir", "انقر لنسخ الرمز")}
                            >
                              <ReceiptText className="h-3 w-3" />
                              {cn.code} · {formatTND(Number(cn.remaining_tnd), locale)}/
                              {formatTND(Number(cn.amount_tnd), locale)}
                              <Copy className="h-2.5 w-2.5 opacity-70" />
                            </button>
                          );
                        })()}
                    </div>
                    <p className="mt-1 text-sm">
                      {r.orders?.customer_name} ·{" "}
                      <Link
                        to="/admin/orders/$orderId"
                        params={{ orderId: r.order_id }}
                        className="text-primary hover:underline"
                      >
                        {r.orders?.reference}
                      </Link>
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{r.reason}</p>
                    {triage.category === "sizing" &&
                      r.resolution_type !== "exchange" &&
                      !r.exchange_order_id &&
                      r.status !== "rejected" && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-violet-700">
                          <Sparkles className="h-3 w-3" />
                          {tr(
                            "Motif taille détecté — proposer un échange permet de conserver la vente.",
                            "سبب يتعلق بالمقاس — اقتراح الاستبدال يحافظ على المبيعة.",
                          )}
                        </p>
                      )}
                    {r.exchange_note && (
                      <p className="mt-1 rounded-md bg-violet-50/70 px-2 py-1 text-xs text-violet-900 dark:bg-violet-950/30 dark:text-violet-200">
                        <strong>{tr("Échange demandé :", "الاستبدال المطلوب:")}</strong>{" "}
                        {r.exchange_note}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {formatDate(r.created_at, locale, true)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <AdminStatusPill
                      label={tr(
                        RETURN_STATUS_LABELS[r.status][0],
                        RETURN_STATUS_LABELS[r.status][1],
                      )}
                      tone={RETURN_TONE[r.status]}
                      pulse={r.status === "requested"}
                    />
                    {r.refund_amount > 0 && (
                      <span className="text-sm font-medium">
                        {formatTND(r.refund_amount, locale)}
                      </span>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => openAiDraft(r)}>
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        {tr("Message client (IA)", "رسالة للحريف (IA)")}
                      </Button>
                      {(NEXT[r.status] ?? []).map((s) => (
                        <Button
                          key={s}
                          size="sm"
                          variant={s === "rejected" ? "destructive" : "default"}
                          onClick={() => {
                            setActive(r);
                            setTarget(s);
                            setNote("");
                          }}
                        >
                          {tr(RETURN_STATUS_LABELS[s][0], RETURN_STATUS_LABELS[s][1])}
                        </Button>
                      ))}
                      {r.status !== "rejected" && !creditNoteByReturn.get(r.id) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setCreditReturn(r);
                            setCreditAmount(
                              r.refund_amount > 0 ? Number(r.refund_amount).toFixed(3) : "",
                            );
                            setCreditValidDays("180");
                            setCreditNoteInput("");
                          }}
                        >
                          <ReceiptText className="h-3.5 w-3.5 text-emerald-700" />
                          {tr("Émettre un avoir", "إصدار رصيد دائن")}
                        </Button>
                      )}
                      {r.status !== "rejected" && !r.exchange_order_id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setExchangeReturn(r);
                            setExchangeVariantId("");
                            setExchangeQty("1");
                            setExchangeNoteInput(r.exchange_note ?? "");
                          }}
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          {tr("Créer échange", "إنشاء استبدال")}
                        </Button>
                      )}
                      {(r.status === "approved" || r.status === "received") && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setActive(r);
                            setConditions(
                              Object.fromEntries(
                                r.return_items
                                  .filter((i) => !i.processed_at)
                                  .map((i) => [i.id, "resalable"]),
                              ),
                            );
                            setProcessOpen(true);
                          }}
                        >
                          {tr("Traiter / restocker", "معالجة / إعادة تخزين")}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                <ul className="mt-3 space-y-1 border-t pt-3 text-sm text-muted-foreground">
                  {r.return_items.map((i) => (
                    <li key={i.id}>
                      ×{i.quantity} {i.order_items?.product_name}
                      {i.order_items?.variant_label ? ` (${i.order_items.variant_label})` : ""}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null);
            setActive(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {target ? tr(RETURN_STATUS_LABELS[target][0], RETURN_STATUS_LABELS[target][1]) : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>{tr("Note", "ملاحظة")}</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setTarget(null);
                setActive(null);
              }}
            >
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button disabled={updateStatus.isPending} onClick={() => updateStatus.mutate()}>
              {updateStatus.isPending ? <Loader2 className="animate-spin" /> : null}
              {tr("Valider", "تأكيد")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={processOpen} onOpenChange={setProcessOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{tr("Traiter le retour", "معالجة الإرجاع")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {active?.return_items
              .filter((i) => !i.processed_at)
              .map((i) => (
                <div key={i.id} className="rounded-xl border p-3">
                  <p className="text-sm font-medium">
                    ×{i.quantity} {i.order_items?.product_name}
                  </p>
                  <Select
                    value={conditions[i.id] ?? "resalable"}
                    onValueChange={(v) => setConditions((c) => ({ ...c, [i.id]: v }))}
                  >
                    <SelectTrigger className="mt-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="resalable">
                        {tr("Remettre en stock", "إعادة للمخزون")}
                      </SelectItem>
                      <SelectItem value="damaged">{tr("Endommagé", "تالف")}</SelectItem>
                      <SelectItem value="unsellable">
                        {tr("Invendable", "غير قابل للبيع")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ))}
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tr("Note (facultatif)", "ملاحظة (اختياري)")}
              maxLength={500}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProcessOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button disabled={processReturn.isPending} onClick={() => processReturn.mutate()}>
              {processReturn.isPending ? <Loader2 className="animate-spin" /> : null}
              {tr("Traiter", "معالجة")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!exchangeReturn}
        onOpenChange={(open) => {
          if (!open) {
            setExchangeReturn(null);
            setExchangeVariantId("");
            setExchangeQty("1");
            setExchangeNoteInput("");
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5 text-violet-600" />
              {tr(
                `Créer commande d'échange (${exchangeReturn?.reference ?? ""})`,
                `إنشاء طلب استبدال (${exchangeReturn?.reference ?? ""})`,
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {exchangeReturn?.exchange_note && (
              <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900 dark:bg-violet-950/30 dark:text-violet-200">
                <strong>{tr("Souhait client :", "طلب الحريف:")}</strong>{" "}
                {exchangeReturn.exchange_note}
              </p>
            )}
            <div className="space-y-1.5">
              <Label>{tr("Article / variante de remplacement *", "المنتج البديل *")}</Label>
              <Select value={exchangeVariantId} onValueChange={setExchangeVariantId}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={tr("Choisir une variante en stock…", "اختر منتجاً متوفراً…")}
                  />
                </SelectTrigger>
                <SelectContent>
                  {(variantsQ.data ?? [])
                    .map((v) => {
                      const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
                      const avail = Number(inv?.available ?? 0);
                      return { ...v, avail };
                    })
                    .filter((v) => v.avail > 0)
                    .map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.products?.name_fr ?? v.sku} ({v.sku}) · {tr("Stock", "المخزون")}:{" "}
                        {v.avail}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tr("Quantité", "الكمية")}</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={exchangeQty}
                  onChange={(e) => setExchangeQty(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tr("Note interne / client", "ملاحظة")}</Label>
                <Input
                  value={exchangeNoteInput}
                  onChange={(e) => setExchangeNoteInput(e.target.value)}
                  placeholder={tr("Ex. Taille L expédiée", "مثال: مقاس L")}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Crée une commande confirmée (EX…) à 0,000 DT, réserve le stock de remplacement et notifie automatiquement le client.",
                "ينشئ طلب استبدال مؤكّد (EX…) بقيمة 0 د.ت، ويحجز المخزون تلقائياً مع إشعار الحريف.",
              )}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExchangeReturn(null)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={createExchangeMut.isPending || !exchangeVariantId}
              onClick={() => createExchangeMut.mutate()}
            >
              {createExchangeMut.isPending ? <Loader2 className="animate-spin" /> : null}
              {tr("Confirmer l'échange", "تأكيد الاستبدال")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!draftDialog}
        onOpenChange={(open) => {
          if (!open) setDraftDialog(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              {tr(
                `Réponse SAV client (${draftDialog?.returnRow.reference ?? ""})`,
                `رسالة خدمة الحرفاء (${draftDialog?.returnRow.reference ?? ""})`,
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(["fr", "ar"] as const).map((lang) => (
                  <Button
                    key={lang}
                    type="button"
                    size="sm"
                    variant={draftDialog?.lang === lang ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    disabled={draftMsgMut.isPending}
                    onClick={() => {
                      if (!draftDialog) return;
                      setDraftDialog({ ...draftDialog, lang });
                      draftMsgMut.mutate({ returnId: draftDialog.returnRow.id, lang });
                    }}
                  >
                    {lang === "fr" ? "Français" : "العربية"}
                  </Button>
                ))}
              </div>
              {draftDialog?.source && (
                <span className="text-[11px] text-muted-foreground">
                  {draftDialog.source === "openai"
                    ? tr("Rédigé par IA", "مُحرّر بالذكاء الاصطناعي")
                    : tr("Modèle local", "قالب محلي")}
                </span>
              )}
            </div>

            {draftMsgMut.isPending && !draftDialog?.message ? (
              <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {tr("Rédaction du message en cours…", "جاري صياغة الرسالة…")}
              </div>
            ) : (
              <Textarea
                rows={5}
                value={draftDialog?.message ?? ""}
                onChange={(e) =>
                  setDraftDialog((prev) => (prev ? { ...prev, message: e.target.value } : prev))
                }
                className="text-sm leading-relaxed"
              />
            )}
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDraftDialog(null)}>
              {tr("Fermer", "إغلاق")}
            </Button>
            <Button
              variant="outline"
              disabled={!draftDialog?.message}
              onClick={() => {
                if (!draftDialog?.message) return;
                void navigator.clipboard.writeText(draftDialog.message);
                toast.success(tr("Message copié", "تم نسخ الرسالة"));
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {tr("Copier", "نسخ")}
            </Button>
            {draftDialog?.phone && draftDialog.message && (
              <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
                <a
                  href={`https://wa.me/216${draftDialog.phone}?text=${encodeURIComponent(draftDialog.message)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {tr("Envoyer sur WhatsApp", "إرسال عبر واتساب")}
                </a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!creditReturn}
        onOpenChange={(open) => {
          if (!open) setCreditReturn(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ReceiptText className="h-5 w-5 text-emerald-700" />
              {tr(
                `Émettre un avoir client (${creditReturn?.reference ?? ""})`,
                `إصدار رصيد دائن (${creditReturn?.reference ?? ""})`,
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{tr("Montant de l'avoir (TND) *", "مبلغ الرصيد (د.ت) *")}</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="Ex: 59.000"
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{tr("Validité (jours)", "الصلاحية (أيام)")}</Label>
                <Input
                  type="number"
                  min="7"
                  max="730"
                  value={creditValidDays}
                  onChange={(e) => setCreditValidDays(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>{tr("Note interne / motif", "ملاحظة")}</Label>
              <Textarea
                rows={2}
                value={creditNoteInput}
                onChange={(e) => setCreditNoteInput(e.target.value)}
                placeholder={tr("Ex. Avoir commercial suite retour taille", "ملاحظة اختيارية")}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Génère un code avoir unique (AV-…) automatiquement utilisable comme bon d'achat lors d'une prochaine commande.",
                "ينشئ رمز رصيد فريد (AV-…) قابل للاستخدام مباشرة في الطلب القادم.",
              )}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreditReturn(null)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={issueCreditMut.isPending || Number(creditAmount) <= 0}
              onClick={() => issueCreditMut.mutate()}
            >
              {issueCreditMut.isPending ? <Loader2 className="animate-spin" /> : null}
              {tr("Valider l'avoir", "إصدار الرصيد")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
