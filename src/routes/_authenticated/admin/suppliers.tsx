import { SupplierReturns } from "@/components/admin/suppliers/SupplierReturns";
import { SupplierQuotes } from "@/components/admin/suppliers/SupplierQuotes";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  Banknote,
  Factory,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import {
  deleteSupplier,
  deleteSupplierInvoice,
  deleteSupplierPayment,
  fetchExchangeRates,
  fetchPurchaseOrders,
  fetchSupplierInvoices,
  fetchSupplierPayments,
  fetchSuppliers,
  latestRateMap,
  recordSupplierPayment,
  saveSupplier,
  saveSupplierInvoice,
  type CurrencyCode,
  type ErpAttachmentEntityType,
  type SupplierInvoiceRow,
  type SupplierRow,
} from "@/lib/erp/erp-api";
import { roundTnd } from "@/lib/erp/landed-cost";

export const Route = createFileRoute("/_authenticated/admin/suppliers")({
  head: () => ({
    meta: [
      { title: "Fournisseurs & Paiements — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SuppliersPage,
});

const EMPTY_SUPPLIER = {
  id: "",
  name: "",
  company_name: "",
  country: "Tunisie",
  origin_type: "LOCAL" as "IMPORT" | "LOCAL",
  currency: "TND" as CurrencyCode,
  tax_id: "",
  trade_register: "",
  bank_rib: "",
  swift_code: "",
  contact_person: "",
  email: "",
  phone: "",
  address: "",
  website: "",
  payment_terms: "Paiement à la livraison / 30 jours",
  lead_time_days: "7",
  rating: "4.5",
  notes: "",
};

const EMPTY_INVOICE = {
  id: "",
  invoice_number: "",
  supplier_id: "",
  purchase_order_id: "",
  origin_type: "LOCAL" as "IMPORT" | "LOCAL",
  invoice_date: new Date().toISOString().slice(0, 10),
  due_date: "",
  currency: "TND" as CurrencyCode,
  exchange_rate: "1",
  amount_foreign: "",
  vat_amount_tnd: "0",
  paid_tnd: "0",
  status: "unpaid" as SupplierInvoiceRow["status"],
  notes: "",
};

function SuppliersPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();
  const [q, setQ] = useState("");
  const [originFilter, setOriginFilter] = useState<"ALL" | "IMPORT" | "LOCAL">("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_SUPPLIER);
  const [docSheet, setDocSheet] = useState<{
    entityType: ErpAttachmentEntityType;
    entityId: string;
    title: string;
  } | null>(null);
  const [invOpen, setInvOpen] = useState(false);
  const [invForm, setInvForm] = useState(EMPTY_INVOICE);

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    supplier_id: "",
    purchase_order_id: "",
    currency: "TND" as CurrencyCode,
    exchange_rate: "1",
    amount_foreign: "",
    payment_method: "wire_transfer",
    reference: "",
    notes: "",
  });

  const suppliersQ = useQuery({ queryKey: ["erp", "suppliers"], queryFn: fetchSuppliers });
  const paymentsQ = useQuery({
    queryKey: ["erp", "supplier-payments"],
    queryFn: fetchSupplierPayments,
  });
  const invoicesQ = useQuery({
    queryKey: ["erp", "supplier-invoices"],
    queryFn: fetchSupplierInvoices,
  });
  const posQ = useQuery({ queryKey: ["erp", "purchase-orders"], queryFn: fetchPurchaseOrders });
  const ratesQ = useQuery({ queryKey: ["erp", "exchange-rates"], queryFn: fetchExchangeRates });
  const rateMap = latestRateMap(ratesQ.data ?? []);

  const saveMut = useMutation({
    mutationFn: () =>
      saveSupplier({
        ...(form.id ? { id: form.id } : {}),
        name: form.name,
        company_name: form.company_name,
        country: form.country,
        origin_type: form.origin_type,
        tax_id: form.tax_id,
        trade_register: form.trade_register,
        bank_rib: form.bank_rib,
        swift_code: form.swift_code,
        contact_person: form.contact_person,
        email: form.email,
        phone: form.phone,
        address: form.address,
        website: form.website,
        payment_terms: form.payment_terms,
        currency: form.currency,
        lead_time_days: Number(form.lead_time_days || 7),
        rating: Number(form.rating || 4.5),
        notes: form.notes,
      }),
    onSuccess: () => {
      setDialogOpen(false);
      toast.success(tr("Fournisseur enregistré", "تم حفظ المورد"));
      qc.invalidateQueries({ queryKey: ["erp", "suppliers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveInvMut = useMutation({
    mutationFn: () =>
      saveSupplierInvoice({
        ...(invForm.id ? { id: invForm.id } : {}),
        invoice_number: invForm.invoice_number,
        supplier_id: invForm.supplier_id,
        purchase_order_id: invForm.purchase_order_id || null,
        origin_type: invForm.origin_type,
        invoice_date: invForm.invoice_date,
        due_date: invForm.due_date || null,
        currency: invForm.currency,
        exchange_rate: invForm.currency === "TND" ? 1 : Number(invForm.exchange_rate || 1),
        amount_foreign: Number(invForm.amount_foreign || 0),
        vat_amount_tnd: Number(invForm.vat_amount_tnd || 0),
        paid_tnd: Number(invForm.paid_tnd || 0),
        status: invForm.status,
        notes: invForm.notes,
      }),
    onSuccess: () => {
      setInvOpen(false);
      toast.success(tr("Facture fournisseur enregistrée", "تم حفظ فاتورة المورد"));
      qc.invalidateQueries({ queryKey: ["erp", "supplier-invoices"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delInvMut = useMutation({
    mutationFn: deleteSupplierInvoice,
    onSuccess: () => {
      toast.success(tr("Facture supprimée", "تم حذف الفاتورة"));
      qc.invalidateQueries({ queryKey: ["erp", "supplier-invoices"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const payMut = useMutation({
    mutationFn: () => {
      const rate = payForm.currency === "TND" ? 1 : Number(payForm.exchange_rate || 1);
      const amtForeign = Number(payForm.amount_foreign);
      return recordSupplierPayment({
        supplier_id: payForm.supplier_id,
        purchase_order_id: payForm.purchase_order_id || null,
        currency: payForm.currency,
        exchange_rate: rate,
        amount_foreign: amtForeign,
        amount_tnd: roundTnd(amtForeign * rate),
        payment_method: payForm.payment_method,
        reference: payForm.reference,
        notes: payForm.notes,
      });
    },
    onSuccess: () => {
      setPayOpen(false);
      toast.success(tr("Paiement fournisseur enregistré", "تم تسجيل دفعة المورد"));
      qc.invalidateQueries({ queryKey: ["erp", "supplier-payments"] });
      qc.invalidateQueries({ queryKey: ["erp", "purchase-orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delSupMut = useMutation({
    mutationFn: deleteSupplier,
    onSuccess: () => {
      toast.success(tr("Fournisseur supprimé", "تم حذف المورد"));
      qc.invalidateQueries({ queryKey: ["erp", "suppliers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delPayMut = useMutation({
    mutationFn: deleteSupplierPayment,
    onSuccess: () => {
      toast.success(tr("Paiement supprimé", "تم حذف الدفعة"));
      qc.invalidateQueries({ queryKey: ["erp", "supplier-payments"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function openNew() {
    setForm(EMPTY_SUPPLIER);
    setDialogOpen(true);
  }

  function openEdit(s: SupplierRow) {
    setForm({
      id: s.id,
      name: s.name,
      company_name: s.company_name ?? "",
      country: s.country,
      origin_type: s.origin_type ?? "LOCAL",
      currency: s.currency ?? "TND",
      tax_id: s.tax_id ?? "",
      trade_register: s.trade_register ?? "",
      bank_rib: s.bank_rib ?? "",
      swift_code: s.swift_code ?? "",
      contact_person: s.contact_person ?? "",
      email: s.email ?? "",
      phone: s.phone ?? "",
      address: s.address ?? "",
      website: s.website ?? "",
      payment_terms: s.payment_terms ?? "",
      lead_time_days: String(s.lead_time_days),
      rating: String(s.rating),
      notes: s.notes ?? "",
    });
    setDialogOpen(true);
  }

  function openNewInvoice(supplier?: SupplierRow) {
    const sup = supplier ?? suppliersQ.data?.[0];
    const cur: CurrencyCode = sup?.currency ?? "TND";
    setInvForm({
      ...EMPTY_INVOICE,
      supplier_id: sup?.id ?? "",
      origin_type: sup?.origin_type ?? "LOCAL",
      currency: cur,
      exchange_rate: String(rateMap[cur] ?? 1),
    });
    setInvOpen(true);
  }

  function openEditInvoice(inv: SupplierInvoiceRow) {
    setInvForm({
      id: inv.id,
      invoice_number: inv.invoice_number,
      supplier_id: inv.supplier_id,
      purchase_order_id: inv.purchase_order_id ?? "",
      origin_type: inv.origin_type,
      invoice_date: inv.invoice_date,
      due_date: inv.due_date ?? "",
      currency: inv.currency,
      exchange_rate: String(inv.exchange_rate),
      amount_foreign: String(inv.amount_foreign),
      vat_amount_tnd: String(inv.vat_amount_tnd),
      paid_tnd: String(inv.paid_tnd),
      status: inv.status,
      notes: inv.notes ?? "",
    });
    setInvOpen(true);
  }

  function openPayment(supplier?: SupplierRow) {
    const sup = supplier ?? suppliersQ.data?.[0];
    const cur: CurrencyCode = sup?.currency ?? "TND";
    setPayForm({
      supplier_id: sup?.id ?? "",
      purchase_order_id: "",
      currency: cur,
      exchange_rate: String(rateMap[cur] ?? 1),
      amount_foreign: "",
      payment_method: "wire_transfer",
      reference: "",
      notes: "",
    });
    setPayOpen(true);
  }

  const filtered = (suppliersQ.data ?? []).filter((s) => {
    if (originFilter !== "ALL" && (s.origin_type ?? "LOCAL") !== originFilter) return false;
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return [
      s.name,
      s.company_name,
      s.country,
      s.contact_person,
      s.email,
      s.tax_id,
      s.trade_register,
    ]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Factory}
        title={tr("Fournisseurs & Paiements", "الموردون والمدفوعات")}
        description={tr(
          "Base fournisseurs et suivi des règlements en Dinar Tunisien (TND).",
          "قاعدة الموردين ومتابعة المدفوعات بالدينار التونسي (د.ت).",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openNewInvoice()}>
              <FileText /> {tr("Nouvelle facture", "فاتورة جديدة")}
            </Button>
            <Button variant="outline" onClick={() => openPayment()}>
              <Banknote /> {tr("Enregistrer un paiement", "تسجيل دفعة")}
            </Button>
            <Button onClick={openNew}>
              <Plus /> {tr("Nouveau fournisseur", "مورد جديد")}
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="suppliers" className="space-y-6">
        <TabsList>
          <TabsTrigger value="suppliers">
            {tr("Fournisseurs", "الموردون")} ({suppliersQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="invoices">
            {tr("Factures fournisseurs", "فواتير الموردين")} ({invoicesQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="payments">
            {tr("Paiements (TND)", "المدفوعات (د.ت)")} ({paymentsQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="quotes">{tr("Demandes de prix", "طلبات الأسعار")}</TabsTrigger>
          <TabsTrigger value="returns">
            {tr("Retours et avoirs", "الإرجاعات والإشعارات")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="suppliers" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-60 flex-1 max-w-md">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tr("Nom, société, pays, contact…", "الاسم، الشركة، البلد…")}
                className="ps-9"
              />
            </div>
            <div className="flex items-center gap-1 rounded-lg border bg-muted/40 p-1 text-xs">
              {(["ALL", "LOCAL", "IMPORT"] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOriginFilter(o)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    originFilter === o ? "bg-background shadow-xs" : "text-muted-foreground"
                  }`}
                >
                  {o === "ALL" ? tr("Tous", "الكل") : o}
                </button>
              ))}
            </div>
          </div>

          {suppliersQ.error ? (
            <ErrorState error={suppliersQ.error} onRetry={() => suppliersQ.refetch()} />
          ) : suppliersQ.isLoading ? (
            <Skeleton className="h-72 rounded-2xl" />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Factory}
              title={tr("Aucun fournisseur", "لا يوجد موردون")}
              action={
                <Button onClick={openNew}>{tr("Ajouter un fournisseur", "إضافة مورد")}</Button>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filtered.map((s) => (
                <div key={s.id} className="rounded-2xl border bg-card p-5 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{s.name}</h3>
                        <Badge
                          variant={
                            (s.origin_type ?? "LOCAL") === "IMPORT" ? "default" : "secondary"
                          }
                        >
                          {s.origin_type ?? "LOCAL"}
                        </Badge>
                        <Badge variant="outline">{s.country}</Badge>
                        <Badge variant="secondary">{s.currency || "TND"}</Badge>
                      </div>
                      {s.company_name && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{s.company_name}</p>
                      )}
                      {(s.tax_id || s.trade_register) && (
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          {s.tax_id ? `MF: ${s.tax_id}` : ""}
                          {s.tax_id && s.trade_register ? " · " : ""}
                          {s.trade_register ? `RC/RNE: ${s.trade_register}` : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="inline-flex items-center gap-1 text-xs font-medium">
                        <Star className="h-3.5 w-3.5 fill-warning text-warning" />
                        {Number(s.rating).toFixed(1)}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => openEdit(s)}
                        aria-label={tr("Modifier", "تعديل")}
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
                              `Supprimer le fournisseur « ${s.name} » ?`,
                              `حذف المورد « ${s.name} »؟`,
                            ),
                            confirmLabel: tr("Supprimer", "حذف"),
                            destructive: true,
                            requireReason: true,
                            onConfirm: (reason) => delSupMut.mutate({ id: s.id, reason }),
                          })
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                    <div>
                      <dt className="font-medium text-foreground">
                        {tr("Contact", "جهة الاتصال")}
                      </dt>
                      <dd>{s.contact_person || "—"}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">
                        {tr("Délai moyen", "مدة التوريد")}
                      </dt>
                      <dd>
                        {s.lead_time_days} {tr("jours", "يوم")}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">{tr("Téléphone", "الهاتف")}</dt>
                      <dd dir="ltr" className="text-start">
                        {s.phone || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">
                        {tr("Conditions", "شروط الدفع")}
                      </dt>
                      <dd>{s.payment_terms || "—"}</dd>
                    </div>
                  </dl>

                  {s.bank_rib && (
                    <p
                      dir="ltr"
                      className="mt-2 truncate font-mono text-[11px] text-muted-foreground"
                    >
                      RIB/IBAN: {s.bank_rib}
                      {s.swift_code ? ` · SWIFT: ${s.swift_code}` : ""}
                    </p>
                  )}

                  {s.notes && (
                    <p className="mt-3 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                      {s.notes}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setDocSheet({
                          entityType: "supplier",
                          entityId: s.id,
                          title: `${s.name} — ${tr("Documents", "الوثائق")}`,
                        })
                      }
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      {tr("Documents", "وثائق")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openNewInvoice(s)}>
                      <FileText className="h-3.5 w-3.5" />
                      {tr("Facture", "فاتورة")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openPayment(s)}>
                      <Banknote className="h-3.5 w-3.5" />
                      {tr("Paiement", "دفع")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="invoices">
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-start">{tr("N° Facture", "رقم الفاتورة")}</th>
                    <th className="px-4 py-3 text-start">{tr("Fournisseur / PO", "المورد")}</th>
                    <th className="px-4 py-3 text-start">{tr("Échéance", "الاستحقاق")}</th>
                    <th className="px-4 py-3 text-end">{tr("Montant (TND)", "المبلغ (د.ت)")}</th>
                    <th className="px-4 py-3 text-start">{tr("Statut", "الحالة")}</th>
                    <th className="px-4 py-3 text-end" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(invoicesQ.data ?? []).map((inv) => {
                    const isOverdue =
                      Boolean(inv.due_date) &&
                      inv.due_date! < todayIso &&
                      inv.status !== "paid" &&
                      inv.status !== "cancelled";
                    return (
                      <tr key={inv.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold">{inv.invoice_number}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge
                              variant={inv.origin_type === "IMPORT" ? "default" : "secondary"}
                              className="text-[10px]"
                            >
                              {inv.origin_type}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">
                              {formatDate(inv.invoice_date, locale)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{inv.suppliers?.name ?? "—"}</p>
                          {inv.purchase_orders?.po_number && (
                            <p className="font-mono text-xs text-muted-foreground">
                              {inv.purchase_orders.po_number}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {inv.due_date ? (
                            <span className={isOverdue ? "font-semibold text-destructive" : ""}>
                              {formatDate(inv.due_date, locale)}
                              {isOverdue ? ` · ${tr("En retard", "متأخرة")}` : ""}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-end tabular-nums">
                          <p className="font-semibold text-primary">
                            {formatTND(Number(inv.amount_tnd), locale)}
                          </p>
                          {inv.currency !== "TND" && (
                            <p className="text-[11px] text-muted-foreground">
                              {Number(inv.amount_foreign).toFixed(2)} {inv.currency}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              inv.status === "paid"
                                ? "default"
                                : inv.status === "disputed"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {inv.status === "paid"
                              ? tr("Payée", "مدفوعة")
                              : inv.status === "partial"
                                ? tr("Partielle", "جزئية")
                                : inv.status === "disputed"
                                  ? tr("Litige", "نزاع")
                                  : inv.status === "cancelled"
                                    ? tr("Annulée", "ملغاة")
                                    : tr("Impayée", "غير مدفوعة")}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label={tr("Pièces jointes", "مرفقات")}
                              onClick={() =>
                                setDocSheet({
                                  entityType: "supplier_invoice",
                                  entityId: inv.id,
                                  title: `${inv.invoice_number} — ${tr("Justificatifs", "الوثائق")}`,
                                })
                              }
                            >
                              <Paperclip className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label={tr("Modifier", "تعديل")}
                              onClick={() => openEditInvoice(inv)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-destructive"
                              aria-label={tr("Supprimer", "حذف")}
                              onClick={() =>
                                confirm({
                                  title: tr(
                                    `Supprimer la facture ${inv.invoice_number} ?`,
                                    `حذف الفاتورة ${inv.invoice_number}؟`,
                                  ),
                                  confirmLabel: tr("Supprimer", "حذف"),
                                  destructive: true,
                                  requireReason: true,
                                  onConfirm: (reason) => delInvMut.mutate({ id: inv.id, reason }),
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!(invoicesQ.data ?? []).length && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                        {tr(
                          "Aucune facture fournisseur enregistrée.",
                          "لا توجد فواتير موردين مسجلة بعد.",
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="returns">
          <SupplierReturns />
        </TabsContent>

        <TabsContent value="quotes">
          <SupplierQuotes />
        </TabsContent>

        <TabsContent value="payments">
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-start">{tr("Date", "التاريخ")}</th>
                    <th className="px-4 py-3 text-start">{tr("Fournisseur", "المورد")}</th>
                    <th className="px-4 py-3 text-end">{tr("Montant (TND)", "المبلغ (د.ت)")}</th>
                    <th className="px-4 py-3 text-start">{tr("Réf. / Méthode", "المرجع")}</th>
                    <th className="px-4 py-3 text-end" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(paymentsQ.data ?? []).map((p) => {
                    const sup = suppliersQ.data?.find((s) => s.id === p.supplier_id);
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatDate(p.paid_at, locale)}
                        </td>
                        <td className="px-4 py-3 font-medium">
                          {sup?.name ?? p.supplier_id.slice(0, 8)}
                        </td>
                        <td className="px-4 py-3 text-end font-semibold text-primary tabular-nums">
                          {formatTND(Number(p.amount_tnd), locale)}
                        </td>
                        <td className="px-4 py-3 text-xs">{p.reference || p.payment_method}</td>
                        <td className="px-4 py-3 text-end">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive"
                            aria-label={tr("Supprimer", "حذف")}
                            onClick={() =>
                              confirm({
                                title: tr("Supprimer ce paiement ?", "حذف هذه الدفعة؟"),
                                confirmLabel: tr("Supprimer", "حذف"),
                                destructive: true,
                                requireReason: true,
                                onConfirm: (reason) => delPayMut.mutate({ id: p.id, reason }),
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {!(paymentsQ.data ?? []).length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                        {tr("Aucun paiement fournisseur enregistré.", "لا توجد مدفوعات مسجلة بعد.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Supplier Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {form.id
                ? tr("Modifier le fournisseur", "تعديل المورد")
                : tr("Nouveau fournisseur", "إضافة مورد جديد")}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
            className="grid gap-3 md:grid-cols-2"
          >
            <div className="space-y-1">
              <Label>{tr("Nom court *", "الاسم *")}</Label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Raison sociale", "اسم الشركة")}</Label>
              <Input
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Pays / Ville", "البلد / المدينة")}</Label>
              <Input
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Circuit d'approvisionnement", "مسار التوريد")}</Label>
              <Select
                value={form.origin_type}
                onValueChange={(v) => {
                  const nextOrigin = v as "IMPORT" | "LOCAL";
                  setForm({
                    ...form,
                    origin_type: nextOrigin,
                    currency:
                      nextOrigin === "LOCAL"
                        ? "TND"
                        : form.currency === "TND"
                          ? "USD"
                          : form.currency,
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOCAL">{tr("LOCAL (Tunisie)", "محلي (تونس)")}</SelectItem>
                  <SelectItem value="IMPORT">
                    {tr("IMPORT (International)", "استيراد (دولي)")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Devise principale", "العملة الرئيسية")}</Label>
              <Select
                value={form.currency}
                onValueChange={(v) => setForm({ ...form, currency: v as CurrencyCode })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TND">TND — Dinar Tunisien</SelectItem>
                  <SelectItem value="USD">USD — Dollar US</SelectItem>
                  <SelectItem value="EUR">EUR — Euro</SelectItem>
                  <SelectItem value="CNY">CNY — Yuan chinois</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Délai livraison (jours)", "مدة التوريد (أيام)")}</Label>
              <Input
                type="number"
                min="0"
                value={form.lead_time_days}
                onChange={(e) => setForm({ ...form, lead_time_days: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Contact", "الشخص المسؤول")}</Label>
              <Input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Téléphone", "الهاتف")}</Label>
              <Input
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>Email</Label>
              <Input
                dir="ltr"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Matricule fiscal (MF)", "المعرف الجبائي")}</Label>
              <Input
                dir="ltr"
                placeholder="1234567/A/M/000"
                value={form.tax_id}
                onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Registre de commerce (RC / RNE)", "السجل التجاري")}</Label>
              <Input
                dir="ltr"
                placeholder="B0123452020"
                value={form.trade_register}
                onChange={(e) => setForm({ ...form, trade_register: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("RIB / IBAN", "الحساب البنكي RIB / IBAN")}</Label>
              <Input
                dir="ltr"
                placeholder="TN59 1000 ..."
                value={form.bank_rib}
                onChange={(e) => setForm({ ...form, bank_rib: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Code SWIFT / BIC", "رمز SWIFT")}</Label>
              <Input
                dir="ltr"
                placeholder="STBKTNTT"
                value={form.swift_code}
                onChange={(e) => setForm({ ...form, swift_code: e.target.value })}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Conditions de paiement (TND)", "شروط الدفع (د.ت)")}</Label>
              <Input
                value={form.payment_terms}
                onChange={(e) => setForm({ ...form, payment_terms: e.target.value })}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Notes", "ملاحظات")}</Label>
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
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Enregistrer", "حفظ")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supplier Payment Dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tr("Enregistrer un paiement fournisseur (TND)", "تسجيل دفعة لمورد (د.ت)")}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMut.mutate();
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label>{tr("Fournisseur", "المورد")}</Label>
              <Select
                value={payForm.supplier_id}
                onValueChange={(v) => setPayForm({ ...payForm, supplier_id: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(suppliersQ.data ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.country})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Bon de commande lié (optionnel)", "أمر الشراء المرتبط (اختياري)")}</Label>
              <Select
                value={payForm.purchase_order_id || "__none__"}
                onValueChange={(v) =>
                  setPayForm({ ...payForm, purchase_order_id: v === "__none__" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{tr("Aucun", "بدون")}</SelectItem>
                  {(posQ.data ?? []).map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.po_number} ({formatTND(Number(po.total_tnd), locale)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{tr("Devise", "العملة")}</Label>
                <Select
                  value={payForm.currency}
                  onValueChange={(v) => {
                    const cur = v as CurrencyCode;
                    setPayForm({
                      ...payForm,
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
              </div>
              <div className="space-y-1">
                <Label>{tr("Taux vers TND", "سعر الصرف إلى د.ت")}</Label>
                <Input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  disabled={payForm.currency === "TND"}
                  value={payForm.currency === "TND" ? "1" : payForm.exchange_rate}
                  onChange={(e) => setPayForm({ ...payForm, exchange_rate: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>
                {tr(`Montant payé (${payForm.currency})`, `المبلغ المدفوع (${payForm.currency})`)}
              </Label>
              <Input
                type="number"
                step="0.001"
                min="0.001"
                required
                placeholder="Ex: 1250.000"
                value={payForm.amount_foreign}
                onChange={(e) => setPayForm({ ...payForm, amount_foreign: e.target.value })}
              />
              {payForm.currency !== "TND" && Number(payForm.amount_foreign) > 0 && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  ≈{" "}
                  {formatTND(
                    roundTnd(Number(payForm.amount_foreign) * Number(payForm.exchange_rate || 1)),
                    locale,
                  )}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label>{tr("Référence virement / chèque / espèces", "مرجع الدفع")}</Label>
              <Input
                value={payForm.reference}
                onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
                {tr("Annuler", "إلغاء")}
              </Button>
              <Button type="submit" disabled={payMut.isPending || !payForm.supplier_id}>
                {payMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Enregistrer", "حفظ")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supplier Invoice Dialog */}
      <Dialog open={invOpen} onOpenChange={setInvOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {invForm.id
                ? tr("Modifier la facture fournisseur", "تعديل فاتورة المورد")
                : tr("Nouvelle facture fournisseur", "فاتورة مورد جديدة")}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveInvMut.mutate();
            }}
            className="grid gap-3 md:grid-cols-2"
          >
            <div className="space-y-1">
              <Label>{tr("N° Facture *", "رقم الفاتورة *")}</Label>
              <Input
                required
                dir="ltr"
                placeholder="FAC-2026-001"
                value={invForm.invoice_number}
                onChange={(e) => setInvForm({ ...invForm, invoice_number: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Fournisseur *", "المورد *")}</Label>
              <Select
                value={invForm.supplier_id}
                onValueChange={(v) => {
                  const sup = suppliersQ.data?.find((x) => x.id === v);
                  const cur: CurrencyCode = sup?.currency ?? "TND";
                  setInvForm({
                    ...invForm,
                    supplier_id: v,
                    origin_type: sup?.origin_type ?? "LOCAL",
                    currency: cur,
                    exchange_rate: String(rateMap[cur] ?? 1),
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(suppliersQ.data ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.country})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Circuit", "المسار")}</Label>
              <Select
                value={invForm.origin_type}
                onValueChange={(v) =>
                  setInvForm({ ...invForm, origin_type: v as "IMPORT" | "LOCAL" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOCAL">LOCAL</SelectItem>
                  <SelectItem value="IMPORT">IMPORT</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Bon de commande lié", "أمر الشراء")}</Label>
              <Select
                value={invForm.purchase_order_id || "__none__"}
                onValueChange={(v) =>
                  setInvForm({ ...invForm, purchase_order_id: v === "__none__" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{tr("Aucun", "بدون")}</SelectItem>
                  {(posQ.data ?? []).map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.po_number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{tr("Date facture *", "تاريخ الفاتورة *")}</Label>
              <Input
                type="date"
                required
                value={invForm.invoice_date}
                onChange={(e) => setInvForm({ ...invForm, invoice_date: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Date d'échéance", "تاريخ الاستحقاق")}</Label>
              <Input
                type="date"
                value={invForm.due_date}
                onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Devise", "العملة")}</Label>
              <Select
                value={invForm.currency}
                onValueChange={(v) => {
                  const cur = v as CurrencyCode;
                  setInvForm({
                    ...invForm,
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
            </div>
            <div className="space-y-1">
              <Label>{tr("Taux vers TND", "سعر الصرف")}</Label>
              <Input
                type="number"
                step="0.0001"
                min="0.0001"
                disabled={invForm.currency === "TND"}
                value={invForm.currency === "TND" ? "1" : invForm.exchange_rate}
                onChange={(e) => setInvForm({ ...invForm, exchange_rate: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>
                {tr(`Montant TTC (${invForm.currency}) *`, `المبلغ (${invForm.currency}) *`)}
              </Label>
              <Input
                type="number"
                step="0.001"
                min="0"
                required
                value={invForm.amount_foreign}
                onChange={(e) => setInvForm({ ...invForm, amount_foreign: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("TVA déductible (TND)", "الأداء على القيمة المضافة (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                min="0"
                value={invForm.vat_amount_tnd}
                onChange={(e) => setInvForm({ ...invForm, vat_amount_tnd: e.target.value })}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Statut règlement", "حالة الدفع")}</Label>
              <Select
                value={invForm.status}
                onValueChange={(v) =>
                  setInvForm({ ...invForm, status: v as SupplierInvoiceRow["status"] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unpaid">{tr("Impayée", "غير مدفوعة")}</SelectItem>
                  <SelectItem value="partial">
                    {tr("Partiellement payée", "مدفوعة جزئياً")}
                  </SelectItem>
                  <SelectItem value="paid">{tr("Payée", "مدفوعة")}</SelectItem>
                  <SelectItem value="disputed">{tr("En litige", "في نزاع")}</SelectItem>
                  <SelectItem value="cancelled">{tr("Annulée", "ملغاة")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>{tr("Notes", "ملاحظات")}</Label>
              <Textarea
                rows={2}
                value={invForm.notes}
                onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })}
              />
            </div>
            <DialogFooter className="md:col-span-2">
              <Button type="button" variant="outline" onClick={() => setInvOpen(false)}>
                {tr("Annuler", "إلغاء")}
              </Button>
              <Button type="submit" disabled={saveInvMut.isPending || !invForm.supplier_id}>
                {saveInvMut.isPending && <Loader2 className="animate-spin" />}
                {tr("Enregistrer", "حفظ")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Attachments Drawer for Supplier or Supplier Invoice */}
      <Sheet open={!!docSheet} onOpenChange={(o) => !o && setDocSheet(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {docSheet && (
            <div className="space-y-4 p-2">
              <SheetHeader>
                <SheetTitle>{docSheet.title}</SheetTitle>
                <SheetDescription>
                  {tr(
                    "Archivage privé sécurisé (bucket erp-documents) avec liens signés.",
                    "أرشفة آمنة ومحمية مع روابط مؤقتة.",
                  )}
                </SheetDescription>
              </SheetHeader>
              <ErpAttachmentsPanel
                entityType={docSheet.entityType}
                entityId={docSheet.entityId}
                defaultDocType={docSheet.entityType === "supplier_invoice" ? "invoice" : "contract"}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
