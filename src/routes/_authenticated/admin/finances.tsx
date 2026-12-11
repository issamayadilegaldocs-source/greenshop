import { PriceGovernanceCard } from "@/components/admin/finances/PriceGovernanceCard";
import { PeriodLockCard } from "@/components/admin/finances/PeriodLockCard";
import { useExportGuard } from "@/hooks/use-export-guard";
import { LotMargins } from "@/components/admin/finances/LotMargins";
import { useAdminConfirm } from "@/components/admin/ui";
import { CashForecast } from "@/components/admin/finances/CashForecast";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Download,
  Globe,
  Layers,
  Pencil,
  Plus,
  Receipt,
  Settings2,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { B2bReceivablesPanel } from "@/components/admin/B2bReceivablesPanel";
import { FinancesCompliancePanel } from "@/components/admin/DbExportsAndExpensesPanel";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/use-auth";
import {
  createOperatingExpense,
  deleteOperatingExpense,
  fetchOperatingExpenses,
  fetchTaxSettings,
  saveTaxSettings,
  updateOperatingExpense,
  type OperatingExpenseRow,
} from "@/lib/bi/bi-api";
import { aggregateFinanceEntriesToPnl } from "@/lib/bi/finance-ledger";
import { detectFinancialAnomalies } from "@/lib/ai/finance-audit";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/finances")({
  head: () => ({
    meta: [{ title: "Finances & P&L — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminFinancesPage,
});

type EntryType = Database["public"]["Enums"]["finance_entry_type"];

type Entry = {
  id: string;
  entry_type: EntryType;
  amount: number;
  note: string | null;
  created_at: string;
  order_id: string | null;
  orders: { reference: string; payment_method?: string } | null;
};

const ENTRY_LABELS: Record<string, [string, string]> = {
  revenue: ["Chiffre d'affaires", "رقم المعاملات"],
  cogs: ["Coût des marchandises", "تكلفة البضاعة"],
  discount: ["Remises", "الخصومات"],
  delivery_income: ["Frais de livraison", "رسوم التوصيل"],
  cash_collected: ["Espèces encaissées", "نقد محصّل"],
  refund: ["Remboursements", "استردادات"],
  card_collected: ["Encaissé par carte (TPE)", "محصّل بالبطاقة"],
  card_refund: ["Remboursements carte", "استردادات بالبطاقة"],
  return_revenue_reversal: ["Reversement CA (retour)", "عكس رقم المعاملات (إرجاع)"],
  return_cogs_reversal: ["Reversement COGS (retour)", "عكس التكلفة (إرجاع)"],
  return_loss: ["Perte sur retour", "خسارة إرجاع"],
  damage_loss: ["Perte dommages", "خسارة تلف"],
};

const EXPENSE_CATEGORIES: Record<OperatingExpenseRow["category"], [string, string]> = {
  rent: ["Loyer & Entrepôt", "إيجار ومستودع"],
  salaries: ["Salaires & Équipe", "رواتب وفريق"],
  marketing: ["Marketing & Pub Meta", "تسويق وإعلانات"],
  shipping: ["Transport & Emballage", "نقل وتغليف"],
  software: ["Logiciels & Cloud", "برمجيات وسحابة"],
  customs_misc: ["Frais douane / divers", "مصاريف جمركية"],
  other: ["Autres charges", "مصاريف أخرى"],
};

function AdminFinancesPage() {
  const { tr, locale } = useI18n();
  const canExport = useExportGuard("finances.manage");
  const { isAdmin, can } = useAuth();
  const qc = useQueryClient();
  const canView = isAdmin || can("finances.view");

  // Operating expense form
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expCat, setExpCat] = useState<OperatingExpenseRow["category"]>("marketing");
  const [expLabel, setExpLabel] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Tax form
  const [vatRate, setVatRate] = useState("19");
  const [stampDuty, setStampDuty] = useState("1.000");
  const [fiscalId, setFiscalId] = useState("");
  const [vatIncluded, setVatIncluded] = useState(true);

  const entries = useQuery({
    queryKey: ["admin", "finances"],
    enabled: canView,
    queryFn: async () => {
      const PAGE_SIZE = 1000;
      const all: Entry[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (supabase as any)
          .from("finance_entries")
          .select(
            "id, entry_type, amount, note, created_at, order_id, orders(reference, payment_method)",
          )
          .is("archived_at", null)
          .order("created_at", { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        const batch = (data ?? []) as unknown as Entry[];
        all.push(...batch);
        if (batch.length < PAGE_SIZE) break;
      }
      return all;
    },
  });

  const unpaid = useQuery({
    queryKey: ["admin", "finances", "unpaid"],
    enabled: canView,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("orders")
        .select("id, reference, customer_name, total, delivered_at")
        .is("archived_at", null)
        .eq("status", "delivered")
        .eq("payment_status", "unpaid")
        .order("delivered_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        reference: string;
        customer_name: string;
        total: number;
        delivered_at: string | null;
      }[];
    },
  });

  const deliveredCountQ = useQuery({
    queryKey: ["admin", "finances", "delivered-count"],
    enabled: canView,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { count, error } = await (supabase as any)
        .from("orders")
        .select("id", { count: "exact", head: true })
        .is("archived_at", null)
        .eq("status", "delivered");
      if (error) throw error;
      return count ?? 0;
    },
  });

  const expensesQ = useQuery({
    queryKey: ["admin", "finances", "expenses"],
    enabled: canView,
    queryFn: fetchOperatingExpenses,
  });

  const taxQ = useQuery({
    queryKey: ["admin", "finances", "tax-settings"],
    enabled: canView,
    queryFn: fetchTaxSettings,
  });

  type OriginBlock = {
    purchases_tnd: number;
    paid_tnd: number;
    payable_tnd: number;
    stock_value_tnd: number;
    cogs_tnd: number;
    revenue_tnd: number;
    gross_margin_tnd: number;
  };
  const EMPTY_ORIGIN_BLOCK: OriginBlock = {
    purchases_tnd: 0,
    paid_tnd: 0,
    payable_tnd: 0,
    stock_value_tnd: 0,
    cogs_tnd: 0,
    revenue_tnd: 0,
    gross_margin_tnd: 0,
  };
  const originSummaryQ = useQuery({
    queryKey: ["admin", "finances", "origin-summary"],
    enabled: canView,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_origin_financial_summary");
      if (error) return null;
      return data as {
        valuation_method: "FIFO" | "CMP";
        import: OriginBlock;
        local: OriginBlock;
        unassigned?: OriginBlock;
        consolidated: OriginBlock;
      } | null;
    },
  });

  const payablesQ = useQuery({
    queryKey: ["admin", "finances", "payables"],
    enabled: canView,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("purchase_orders")
        .select(
          "id, po_number, origin_type, currency, total_tnd, payment_status, due_date, suppliers(name)",
        )
        .neq("status", "CANCELLED")
        .neq("payment_status", "paid")
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(40);
      if (error) return [];
      return (data ?? []) as {
        id: string;
        po_number: string;
        origin_type: "IMPORT" | "LOCAL";
        currency: string;
        total_tnd: number;
        payment_status: string;
        due_date: string | null;
        suppliers: { name: string } | null;
      }[];
    },
  });

  useEffect(() => {
    if (taxQ.data) {
      setVatRate(String(taxQ.data.vat_rate_pct));
      setStampDuty(Number(taxQ.data.stamp_duty_tnd).toFixed(3));
      setFiscalId(taxQ.data.fiscal_id ?? "");
      setVatIncluded(Boolean(taxQ.data.vat_included_in_prices));
    }
  }, [taxQ.data]);

  const addExpenseM = useMutation({
    mutationFn: async (payload: Parameters<typeof createOperatingExpense>[0]) => {
      if (editingExpId) {
        await updateOperatingExpense(editingExpId, payload);
        return;
      }
      await createOperatingExpense(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "finances", "expenses"] });
      toast.success(
        editingExpId
          ? tr("Charge mise à jour dans le P&L.", "تم تحديث المصروف.")
          : tr("Charge enregistrée dans le P&L.", "تم تسجيل المصروف."),
      );
      setEditingExpId(null);
      setExpLabel("");
      setExpAmount("");
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const { confirm, dialog: confirmDialog } = useAdminConfirm();
  const deleteExpenseM = useMutation({
    mutationFn: deleteOperatingExpense,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "finances", "expenses"] });
      toast.success(tr("Charge supprimée.", "تم حذف المصروف."));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveTaxM = useMutation({
    mutationFn: saveTaxSettings,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "finances", "tax-settings"] });
      toast.success(tr("Paramètres fiscaux Tunisie enregistrés.", "تم حفظ الإعدادات الجبائية."));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const totals = useMemo(() => {
    const opex = (expensesQ.data ?? []).reduce((s, x) => s + Number(x.amount_tnd || 0), 0);
    return aggregateFinanceEntriesToPnl({
      entries: entries.data ?? [],
      operatingExpensesTnd: opex,
      vatRatePct: Number(taxQ.data?.vat_rate_pct ?? 19),
      vatIncludedInPrices: taxQ.data?.vat_included_in_prices ?? true,
      stampDutyTnd: Number(taxQ.data?.stamp_duty_tnd ?? 1),
      deliveredOrdersCount: deliveredCountQ.data ?? 0,
    });
  }, [entries.data, expensesQ.data, taxQ.data, deliveredCountQ.data]);

  const cashByOrigin = useMemo(() => {
    const sums = { pos_cash: 0, pos_card: 0, cod: 0 };
    for (const e of entries.data ?? []) {
      if (e.entry_type !== "cash_collected") continue;
      const m = e.orders?.payment_method;
      sums[m === "pos_cash" || m === "pos_card" ? m : "cod"] += Number(e.amount || 0);
    }
    return [
      [["caisse magasin", "صندوق المحل"], sums.pos_cash],
      [["paiement à la livraison", "الدفع عند الاستلام"], sums.cod],
      [["carte, ancien enregistrement", "بطاقة، تسجيل قديم"], sums.pos_card],
    ].filter(([, v]) => v !== 0) as [[string, string], number][];
  }, [entries.data]);

  const financialAnomalies = useMemo(() => {
    const unpaidRows = unpaid.data ?? [];
    const unpaidTotal = unpaidRows.reduce((s, o) => s + Number(o.total || 0), 0);
    const todayIso = new Date().toISOString().slice(0, 10);
    const overduePayables = (payablesQ.data ?? []).filter(
      (p) => p.due_date != null && p.due_date < todayIso,
    );
    const overduePayablesTnd = overduePayables.reduce((s, p) => s + Number(p.total_tnd || 0), 0);
    return detectFinancialAnomalies({
      netSalesTnd: totals.pnl.netSalesTnd,
      grossMarginPct: totals.pnl.grossMarginPct,
      returnLossTnd: totals.returnRevenueReversal,
      damageLossTnd: totals.losses,
      operatingExpensesTnd: totals.pnl.operatingExpensesTnd,
      expensesCount: expensesQ.data?.length ?? 0,
      unpaidDeliveredCount: unpaidRows.length,
      unpaidDeliveredTnd: unpaidTotal,
      overduePayablesCount: overduePayables.length,
      overduePayablesTnd,
    });
  }, [totals, unpaid.data, payablesQ.data, expensesQ.data]);

  async function exportAccountingCsv() {
    if (!canExport()) return;
    try {
      const to = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("export_accounting_ledger", {
        _from: from,
        _to: to,
      });
      if (error) throw error;
      const rows = (data ?? []) as Record<string, unknown>[];
      if (!rows.length) {
        toast.info(tr("Aucune écriture comptable à exporter.", "لا توجد قيود محاسبية للتصدير."));
        return;
      }
      const cols = [
        "date",
        "entry_type",
        "note",
        "amount",
        "stamp_duty",
        "order_reference",
        "order_total",
      ];
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv =
        "\uFEFF" +
        [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `comptabilite-pnl-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        tr(
          `Export comptable téléchargé (${rows.length} lignes)`,
          `تم تنزيل التصدير (${rows.length})`,
        ),
      );
    } catch (e) {
      toast.error(dbErrorMessage(e));
    }
  }

  if (!canView) {
    return (
      <EmptyState
        icon={Wallet}
        title={tr("Accès réservé aux administrateurs", "مخصص للمسؤولين")}
        description={tr(
          "Les écritures financières ne sont visibles que pour les rôles autorisés.",
          "القيود المالية ظاهرة للمسؤولين والمحاسبين فقط.",
        )}
      />
    );
  }

  return (
    <div className="space-y-6">
      {confirmDialog}
      <PageHeader
        icon={Wallet}
        title={tr("Finances, P&L & Fiscalité", "المالية وحساب النتائج")}
        description={tr(
          "Compte de résultat (P&L), charges d'exploitation, encaissements COD et TVA Tunisie configurable.",
          "حساب النتائج، مصاريف التشغيل، تحصيلات الدفع عند الاستلام والضريبة التونسية.",
        )}
        actions={
          <Button variant="outline" onClick={exportAccountingCsv}>
            <Download className="h-4 w-4" />
            {tr("Export CSV comptable", "تصدير CSV محاسبي")}
          </Button>
        }
      />

      {entries.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : entries.isError ? (
        <ErrorState error={entries.error} onRetry={() => entries.refetch()} />
      ) : (
        <Tabs defaultValue="pnl" className="space-y-5">
          <div className="rounded-xl border bg-card p-1.5 shadow-card">
            <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
              <TabsTrigger
                value="pnl"
                className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <TrendingUp className="me-1.5 h-3.5 w-3.5" />
                {tr("Compte de Résultat (P&L)", "حساب النتائج P&L")}
              </TabsTrigger>
              <TabsTrigger
                value="consolidation"
                className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Layers className="me-1.5 h-3.5 w-3.5" />
                {tr("Import / Local & Consolidation", "الاستيراد / المحلي والتوحيد")}
              </TabsTrigger>
              <TabsTrigger
                value="expenses"
                className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Receipt className="me-1.5 h-3.5 w-3.5" />
                {tr("Charges d'exploitation", "مصاريف التشغيل")} ({expensesQ.data?.length ?? 0})
              </TabsTrigger>
              <TabsTrigger
                value="ledger"
                className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Wallet className="me-1.5 h-3.5 w-3.5" />
                {tr("Grand Livre & COD", "القيود والتحصيل")}
              </TabsTrigger>
              <TabsTrigger
                value="tax"
                className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Settings2 className="me-1.5 h-3.5 w-3.5" />
                {tr("Fiscalité Tunisie", "الجباية التونسية")}
              </TabsTrigger>
              <TabsTrigger
                value="b2b"
                className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Wallet className="me-1.5 h-3.5 w-3.5" />
                {tr("Échéancier B2B", "فواتير الشركات")}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* TAB 2: IMPORT / LOCAL / CONSOLIDÉ */}
          <TabsContent value="consolidation" className="space-y-4">
            {originSummaryQ.data ? (
              <>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {(
                    [
                      {
                        key: "import",
                        icon: Globe,
                        title: tr("Circuit Importation", "مسار الاستيراد"),
                        data: originSummaryQ.data.import,
                      },
                      {
                        key: "local",
                        icon: Building2,
                        title: tr("Circuit Achats Locaux", "مسار الشراء المحلي"),
                        data: originSummaryQ.data.local,
                      },
                      // Lots whose origin is still unknown: counted in the consolidated view only.
                      {
                        key: "unassigned",
                        icon: Layers,
                        title: tr("Origine à affecter", "مصدر غير محدد"),
                        data: originSummaryQ.data.unassigned ?? EMPTY_ORIGIN_BLOCK,
                      },
                      {
                        key: "consolidated",
                        icon: Layers,
                        title: tr("Vue Consolidée Globale", "النظرة المجمّعة الشاملة"),
                        data: originSummaryQ.data.consolidated,
                      },
                    ] as const
                  ).map((blk) => {
                    const Icon = blk.icon;
                    return (
                      <Card key={blk.key}>
                        <CardHeader className="pb-2">
                          <CardTitle className="flex items-center gap-2 text-base">
                            <Icon className="h-4 w-4" />
                            {blk.title}
                          </CardTitle>
                          <CardDescription>
                            {tr("Valorisation :", "التقييم :")}{" "}
                            {originSummaryQ.data?.valuation_method}
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="divide-y text-sm">
                          <PnlLine
                            label={tr("Achats engagés", "المشتريات")}
                            value={formatTND(blk.data.purchases_tnd, locale)}
                          />
                          <PnlLine
                            label={tr("Payé fournisseurs", "المدفوع للموردين")}
                            value={formatTND(blk.data.paid_tnd, locale)}
                          />
                          <PnlLine
                            label={tr("Dettes fournisseurs", "ديون الموردين")}
                            value={formatTND(blk.data.payable_tnd, locale)}
                          />
                          <PnlLine
                            label={tr("Valeur du stock (lots)", "قيمة المخزون")}
                            value={formatTND(blk.data.stock_value_tnd, locale)}
                          />
                          <PnlLine
                            label={tr("CA alloué aux lots", "المبيعات الموزعة")}
                            value={formatTND(blk.data.revenue_tnd, locale)}
                          />
                          <PnlLine
                            label={tr("COGS lots", "تكلفة البضاعة")}
                            value={formatTND(blk.data.cogs_tnd, locale)}
                          />
                          <PnlLine
                            label={tr("Marge brute lots", "الربح الإجمالي")}
                            value={formatTND(blk.data.gross_margin_tnd, locale)}
                            bold
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
                {(() => {
                  const s = originSummaryQ.data;
                  const imp = s.import;
                  const loc = s.local;
                  const una = s.unassigned ?? EMPTY_ORIGIN_BLOCK;
                  const con = s.consolidated;
                  const keys = [
                    "purchases_tnd",
                    "paid_tnd",
                    "payable_tnd",
                    "stock_value_tnd",
                    "revenue_tnd",
                    "cogs_tnd",
                    "gross_margin_tnd",
                  ] as const;
                  const balanced = keys.every(
                    (k) =>
                      Math.abs(
                        Number(con[k]) - (Number(imp[k]) + Number(loc[k]) + Number(una[k])),
                      ) < 0.001,
                  );
                  return (
                    <div
                      className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
                        balanced
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-destructive/30 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {balanced
                        ? tr(
                            "Contrôle F-28 OK : Consolidé = Import + Local + Non affecté au millime près, sans double comptage (méthode " +
                              s.valuation_method +
                              ").",
                            "التحقق F-28 سليم: المجمّع = الاستيراد + المحلي + غير المصنّف بدقة المليم دون احتساب مزدوج (" +
                              s.valuation_method +
                              ").",
                          )
                        : tr(
                            "Écart détecté entre le consolidé et la somme Import + Local + Non affecté.",
                            "تم رصد فارق بين المجمّع ومجموع الاستيراد والمحلي.",
                          )}
                    </div>
                  );
                })()}
              </>
            ) : (
              <Card>
                <CardContent className="p-6 text-sm text-muted-foreground">
                  {tr(
                    "Appliquez la migration 0061 dans Supabase pour activer la consolidation Import / Local.",
                    "قم بتطبيق الترحيل 0061 لتفعيل التوحيد بين الاستيراد والشراء المحلي.",
                  )}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle>
                  {tr("Prévision de trésorerie", "توقعات السيولة — استحقاقات الموردين")}
                </CardTitle>
                <CardDescription>
                  {tr(
                    "Montants attendus selon les échéances connues, séparés des paiements réels.",
                    "أوامر الشراء غير المسددة مفصولة حسب المسار والعملة.",
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CashForecast />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <LotMargins />
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 1: P&L STATEMENT */}
          <TabsContent value="pnl" className="space-y-4">
            {isAdmin && <PriceGovernanceCard />}
            {financialAnomalies.length > 0 && (
              <Card className="border-amber-200/80 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    {tr("Détecteur d'anomalies financières (IA)", "كاشف الشذوذ المالي (IA)")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 md:grid-cols-2">
                  {financialAnomalies.map((an) => (
                    <div
                      key={an.id}
                      className="flex items-start gap-2.5 rounded-lg border bg-background/90 p-3 text-xs"
                    >
                      <AlertTriangle
                        className={
                          an.severity === "critical"
                            ? "mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                            : an.severity === "warning"
                              ? "mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                              : "mt-0.5 h-4 w-4 shrink-0 text-sky-600"
                        }
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-semibold text-foreground">
                          {locale === "ar" ? an.titleAr : an.titleFr}
                        </p>
                        <p className="text-muted-foreground">
                          {locale === "ar" ? an.detailAr : an.detailFr}
                        </p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label={tr("CA Net (Ventes + Livraison)", "صافي المبيعات")}
                value={formatTND(totals.pnl.netSalesTnd, locale)}
              />
              <Stat
                label={tr("Marge Brute (CA - COGS)", "الربح الإجمالي")}
                value={`${formatTND(totals.pnl.grossProfitTnd, locale)} (${totals.pnl.grossMarginPct}%)`}
              />
              <Stat
                label={tr("Charges d'exploitation (OPEX)", "مصاريف التشغيل")}
                value={formatTND(totals.pnl.operatingExpensesTnd, locale)}
              />
              <Stat
                label={tr("Résultat Net Estimé", "صافي الربح التقديري")}
                value={`${formatTND(totals.pnl.estimatedNetProfitTnd, locale)} (${totals.pnl.netMarginPct}%)`}
                highlight={totals.pnl.estimatedNetProfitTnd >= 0 ? "positive" : "negative"}
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle>{tr("Détail Compte de Résultat (P&L)", "تفصيل حساب النتائج")}</CardTitle>
                <CardDescription>
                  {tr(
                    `Calculé en temps réel sur vos écritures livrées, coûts marchandises et charges saisies (TVA ${taxQ.data?.vat_rate_pct ?? 19}%).`,
                    `محسوب مباشرة من المبيعات المسلّمة والتكاليف والمصاريف المسجلة.`,
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="divide-y text-sm">
                  <PnlLine
                    label={tr("Chiffre d'affaires brut livré", "رقم المعاملات الخام")}
                    value={formatTND(totals.grossSalesDisplay, locale)}
                  />
                  <PnlLine
                    label={tr("+ Revenus de livraison", "+ عائدات التوصيل")}
                    value={formatTND(totals.delivery, locale)}
                  />
                  <PnlLine
                    label={tr("- Remises & retours CA", "- الخصومات ومرتجعات المبيعات")}
                    value={`-${formatTND(totals.discount + totals.returnRevenueReversal, locale)}`}
                  />
                  <PnlLine
                    label={tr("= Chiffre d'affaires Net (TTC)", "= صافي المبيعات")}
                    value={formatTND(totals.pnl.netSalesTnd, locale)}
                    bold
                  />
                  <PnlLine
                    label={tr("  dont CA Hors Taxes (HT)", "  منها خارج الأداء")}
                    value={formatTND(totals.pnl.revenueExVatTnd, locale)}
                    muted
                  />
                  <PnlLine
                    label={tr(
                      `  dont TVA estimée (${taxQ.data?.vat_rate_pct ?? 19}%)`,
                      "  منها الأداء على القيمة المضافة",
                    )}
                    value={formatTND(totals.pnl.estimatedVatTnd, locale)}
                    muted
                  />
                  <PnlLine
                    label={tr(
                      `  Timbre fiscal (${deliveredCountQ.data ?? 0} cmd livrées)`,
                      "  طابع جبائي",
                    )}
                    value={formatTND(totals.pnl.stampDutyTotalTnd, locale)}
                    muted
                  />
                  <PnlLine
                    label={tr(
                      "- Coût des marchandises vendues (COGS net + pertes)",
                      "- تكلفة البضاعة الصافية",
                    )}
                    value={`-${formatTND(totals.pnl.cogsTnd, locale)}`}
                  />
                  <PnlLine
                    label={tr("= Marge Brute", "= الربح الإجمالي")}
                    value={formatTND(totals.pnl.grossProfitTnd, locale)}
                    bold
                  />
                  <PnlLine
                    label={tr("- Charges d'exploitation (OPEX)", "- مصاريف التشغيل")}
                    value={`-${formatTND(totals.pnl.operatingExpensesTnd, locale)}`}
                  />
                  <PnlLine
                    label={tr("= Résultat Net Estimé", "= النتيجة الصافية التقديرية")}
                    value={formatTND(totals.pnl.estimatedNetProfitTnd, locale)}
                    bold
                  />
                  <PnlLine
                    label={tr(
                      "Trésorerie encaissée en espèces (nette)",
                      "السيولة النقدية (الصافية)",
                    )}
                    value={formatTND(totals.netCash, locale)}
                    muted
                  />
                  {cashByOrigin.map(([label, value]) => (
                    <PnlLine
                      key={label[0]}
                      label={tr(`dont ${label[0]} (brut)`, `منها ${label[1]} (خام)`)}
                      value={formatTND(value, locale)}
                      muted
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: OPERATING EXPENSES */}
          <TabsContent value="expenses" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>
                  {tr("Ajouter une charge d'exploitation", "إضافة مصروف تشغيلي")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  className="grid gap-3 md:grid-cols-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const amt = Number(expAmount);
                    if (!expLabel.trim() || !Number.isFinite(amt) || amt <= 0) return;
                    addExpenseM.mutate({
                      category: expCat,
                      label: expLabel.trim(),
                      amount_tnd: amt,
                      expense_date: expDate,
                    });
                  }}
                >
                  <Select
                    value={expCat}
                    onValueChange={(v) => setExpCat(v as OperatingExpenseRow["category"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(EXPENSE_CATEGORIES).map(([k, [fr, ar]]) => (
                        <SelectItem key={k} value={k}>
                          {tr(fr, ar)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    required
                    className="md:col-span-2"
                    value={expLabel}
                    onChange={(e) => setExpLabel(e.target.value)}
                    placeholder={tr("Libellé (ex: Budget Meta Ads Novembre)", "الوصف")}
                  />
                  <Input
                    required
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="Montant TND"
                  />
                  <div className="flex gap-2">
                    <Input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                    />
                    <Button type="submit" disabled={addExpenseM.isPending}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{tr("Liste des charges", "قائمة المصاريف")}</CardTitle>
              </CardHeader>
              <CardContent>
                {(expensesQ.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {tr("Aucune charge d'exploitation enregistrée.", "لا توجد مصاريف مسجلة.")}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="py-2 text-start">{tr("Date", "التاريخ")}</th>
                          <th className="py-2 text-start">{tr("Catégorie", "الفئة")}</th>
                          <th className="py-2 text-start">{tr("Libellé", "الوصف")}</th>
                          <th className="py-2 text-end">{tr("Montant", "المبلغ")}</th>
                          <th className="py-2 text-end" />
                        </tr>
                      </thead>
                      <tbody>
                        {(expensesQ.data ?? []).map((x) => (
                          <tr key={x.id} className="border-b last:border-0">
                            <td className="py-2.5 text-muted-foreground">{x.expense_date}</td>
                            <td className="py-2.5">
                              <Badge variant="outline">
                                {tr(
                                  EXPENSE_CATEGORIES[x.category]?.[0] ?? x.category,
                                  EXPENSE_CATEGORIES[x.category]?.[1] ?? x.category,
                                )}
                              </Badge>
                            </td>
                            <td className="py-2.5 font-medium">{x.label}</td>
                            <td className="py-2.5 text-end font-semibold">
                              {formatTND(x.amount_tnd, locale)}
                            </td>
                            <td className="py-2.5 text-end">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label={tr("Modifier", "تعديل")}
                                  onClick={() => {
                                    setEditingExpId(x.id);
                                    setExpCat(x.category);
                                    setExpLabel(x.label);
                                    setExpAmount(String(x.amount_tnd));
                                    setExpDate(x.expense_date);
                                  }}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label={tr("Supprimer", "حذف")}
                                  onClick={() =>
                                    confirm({
                                      title: tr("Supprimer cette charge ?", "حذف هذا المصروف؟"),
                                      confirmLabel: tr("Supprimer", "حذف"),
                                      destructive: true,
                                      requireReason: true,
                                      onConfirm: (reason) =>
                                        deleteExpenseM.mutate({ id: x.id, reason }),
                                    })
                                  }
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: LEDGER & COD */}
          <TabsContent value="ledger" className="space-y-4">
            <PeriodLockCard />
            {(unpaid.data?.length ?? 0) > 0 && (
              <section className="rounded-2xl border bg-card p-5">
                <h2 className="mb-3 font-semibold">
                  {tr("COD à encaisser", "دفع استلام بانتظار التحصيل")} (
                  {formatTND(
                    (unpaid.data ?? []).reduce((s, o) => s + Number(o.total), 0),
                    locale,
                  )}
                  )
                </h2>
                <ul className="divide-y text-sm">
                  {unpaid.data!.map((o) => (
                    <li
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div>
                        <Link
                          to="/admin/orders/$orderId"
                          params={{ orderId: o.id }}
                          className="font-mono font-medium text-primary hover:underline"
                        >
                          {o.reference}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {o.customer_name} · {formatDate(o.delivered_at, locale)}
                        </p>
                      </div>
                      <span className="font-semibold">{formatTND(o.total, locale)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-2xl border bg-card">
              <div className="border-b px-5 py-3">
                <h2 className="font-semibold">
                  {tr("Écritures comptables récentes", "القيود الأخيرة")}
                </h2>
              </div>
              {!entries.data?.length ? (
                <p className="p-6 text-sm text-muted-foreground">
                  {tr(
                    "Aucune écriture pour l'instant. Elles apparaissent à la livraison / encaissement.",
                    "لا قيود بعد.",
                  )}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 text-start font-medium">{tr("Type", "النوع")}</th>
                      <th className="px-4 py-3 text-end font-medium">{tr("Montant", "المبلغ")}</th>
                      <th className="hidden px-4 py-3 text-start font-medium md:table-cell">
                        {tr("Commande", "الطلب")}
                      </th>
                      <th className="hidden px-4 py-3 text-start font-medium lg:table-cell">
                        {tr("Date", "التاريخ")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.data.slice(0, 300).map((e) => (
                      <tr key={e.id} className="border-b last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-medium">
                            {tr(
                              ENTRY_LABELS[e.entry_type]?.[0] ?? e.entry_type,
                              ENTRY_LABELS[e.entry_type]?.[1] ?? e.entry_type,
                            )}
                          </p>
                          {e.note && <p className="text-xs text-muted-foreground">{e.note}</p>}
                        </td>
                        <td className="px-4 py-3 text-end font-medium">
                          {formatTND(e.amount, locale)}
                        </td>
                        <td className="hidden px-4 py-3 md:table-cell">
                          {e.order_id && e.orders ? (
                            <Link
                              to="/admin/orders/$orderId"
                              params={{ orderId: e.order_id }}
                              className="font-mono text-primary hover:underline"
                            >
                              {e.orders.reference}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">
                          {formatDate(e.created_at, locale, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </TabsContent>

          {/* TAB 4: TUNISIAN TAX SETTINGS */}
          <TabsContent value="tax">
            <Card>
              <CardHeader>
                <CardTitle>
                  {tr("Paramètres fiscaux Tunisie", "الإعدادات الجبائية لتونس")}
                </CardTitle>
                <CardDescription>
                  {tr(
                    "Les taux de TVA et le timbre fiscal sont configurables ici (jamais codés en dur).",
                    "نسبة الأداء والطابع الجبائي قابلة للتعديل من هنا.",
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  className="grid max-w-xl gap-4 sm:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveTaxM.mutate({
                      vat_rate_pct: Number(vatRate) || 19,
                      stamp_duty_tnd: Number(stampDuty) || 1,
                      fiscal_id: fiscalId.trim(),
                      vat_included_in_prices: vatIncluded,
                    });
                  }}
                >
                  <div className="space-y-1.5">
                    <Label>{tr("Taux TVA (%)", "نسبة TVA (%)")}</Label>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      max="50"
                      value={vatRate}
                      onChange={(e) => setVatRate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{tr("Timbre fiscal par facture (DT)", "الطابع الجبائي (د.ت)")}</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      value={stampDuty}
                      onChange={(e) => setStampDuty(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="flex items-center gap-2">
                      {tr("Matricule fiscal société", "المعرف الجبائي")}
                      {!fiscalId.trim() && (
                        <Badge
                          variant="outline"
                          className="border-amber-400 text-[10px] text-amber-800"
                        >
                          {tr("À compléter", "يجب إكماله")}
                        </Badge>
                      )}
                    </Label>
                    <Input
                      value={fiscalId}
                      onChange={(e) => setFiscalId(e.target.value)}
                      placeholder="Ex: 1234567/A/M/000"
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
                    <span className="text-sm">
                      {tr(
                        "Les prix affichés incluent la TVA (TTC)",
                        "الأسعار المعروضة تشمل الأداء (TTC)",
                      )}
                    </span>
                    <Switch checked={vatIncluded} onCheckedChange={setVatIncluded} />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={saveTaxM.isPending}>
                      {tr("Enregistrer la configuration fiscale", "حفظ الإعدادات الجبائية")}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="b2b" className="space-y-4">
            <FinancesCompliancePanel />
            <B2bReceivablesPanel />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: "positive" | "negative";
}) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-1 text-xl font-bold ${
          highlight === "positive"
            ? "text-emerald-700"
            : highlight === "negative"
              ? "text-destructive"
              : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function PnlLine({
  label,
  value,
  bold,
  muted,
}: {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between py-2.5 ${
        bold ? "font-semibold" : ""
      } ${muted ? "text-xs text-muted-foreground" : ""}`}
    >
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
