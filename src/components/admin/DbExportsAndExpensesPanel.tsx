import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, ShieldCheck, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(";"), ...rows.map((r) => headers.map((h) => esc(r[h])).join(";"))].join(
    "\n",
  );
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** B13: DB-enforced accounting CSV export + B10: Dual validation queue for operating expenses. */
export function FinancesCompliancePanel() {
  const { locale, tr } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(monthAgo);
  const [toDate, setToDate] = useState(today);

  const pendingExpensesQ = useQuery({
    queryKey: ["admin", "pending-operating-expenses"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("operating_expenses")
        .select("*")
        .eq("approval_status", "pending_approval")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Array<{
        id: string;
        category: string;
        label: string;
        amount_tnd: number;
        expense_date: string;
        created_by: string | null;
      }>;
    },
  });

  const exportMut = useMutation({
    mutationFn: async () => {
      const { data, error } = await sb.rpc("export_accounting_ledger", {
        _from: fromDate,
        _to: toDate,
      });
      if (error) throw error;
      const rows = (data ?? []) as Record<string, unknown>[];
      if (rows.length === 0) {
        toast.info(tr("Aucune écriture sur cette période.", "لا توجد قيود في هذه الفترة."));
        return;
      }
      downloadCsv(`export-comptable-${fromDate}-${toDate}.csv`, rows);
      toast.success(
        tr(
          `Export comptable téléchargé (${rows.length} lignes)`,
          `تم تحميل التصدير (${rows.length})`,
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const approveMut = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await sb.rpc("approve_operating_expense", {
        _expense_id: id,
        _approve: approve,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Décision enregistrée", "تم تسجيل القرار"));
      void qc.invalidateQueries({ queryKey: ["admin", "pending-operating-expenses"] });
      void qc.invalidateQueries({ queryKey: ["admin", "operating-expenses"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const pending = pendingExpensesQ.data ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4 text-[#154734]" />
            {tr("Export comptable sécurisé (CSV)", "تصدير محاسبي مؤمّن (CSV)")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3 text-sm">
          <div>
            <Label className="text-xs">{tr("Du", "من")}</Label>
            <Input
              type="date"
              className="h-8 text-xs"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">{tr("Au", "إلى")}</Label>
            <Input
              type="date"
              className="h-8 text-xs"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <Button size="sm" disabled={exportMut.isPending} onClick={() => exportMut.mutate()}>
            <Download className="me-1.5 h-3.5 w-3.5" />
            {tr("Export comptable", "تصدير المحاسبة")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-amber-600" />
            {tr("Dépenses en attente de double validation", "مصاريف بانتظار المصادقة المزدوجة")}
          </CardTitle>
          <Badge variant={pending.length > 0 ? "destructive" : "outline"}>{pending.length}</Badge>
        </CardHeader>
        <CardContent className="divide-y text-sm">
          {pending.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              {tr("Aucune dépense en attente de validation.", "لا توجد مصاريف بانتظار الموافقة.")}
            </p>
          ) : (
            pending.map((exp) => {
              const isSelf = exp.created_by && exp.created_by === user?.id;
              return (
                <div
                  key={exp.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-semibold">
                      {exp.label} · {formatTND(Number(exp.amount_tnd), locale)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {exp.category} · {exp.expense_date}
                      {isSelf && (
                        <span className="ms-2 text-amber-700">
                          (
                          {tr(
                            "Créée par vous — un second valideur est requis",
                            "أنشأتها أنت — يلزم مصادق ثانٍ",
                          )}
                          )
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={Boolean(isSelf) || approveMut.isPending}
                      onClick={() => approveMut.mutate({ id: exp.id, approve: true })}
                    >
                      <Check className="me-1 h-3.5 w-3.5" />
                      {tr("Valider", "موافقة")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(isSelf) || approveMut.isPending}
                      onClick={() => approveMut.mutate({ id: exp.id, approve: false })}
                    >
                      <X className="me-1 h-3.5 w-3.5" />
                      {tr("Refuser", "رفض")}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** B13: DB-enforced carrier manifest CSV export button for Delivery screen. */
export function CarrierManifestExportButton({ status = "ready_to_ship" }: { status?: string }) {
  const { tr } = useI18n();
  const mut = useMutation({
    mutationFn: async () => {
      const { data, error } = await sb.rpc("export_carrier_manifest", { _status: status });
      if (error) throw error;
      const rows = (data ?? []) as Record<string, unknown>[];
      if (rows.length === 0) {
        toast.info(tr("Aucun colis prêt à expédier.", "لا توجد طرود جاهزة للشحن."));
        return;
      }
      const carrierCols = [
        "Reference",
        "Destinataire",
        "Telephone",
        "Gouvernorat",
        "Adresse",
        "Montant COD (TND)",
        "Transporteur",
        "Tracking",
      ];
      const formatted = rows.map((r) => {
        const out: Record<string, unknown> = {};
        for (const c of carrierCols) out[c] = r[c] ?? "";
        return out;
      });
      downloadCsv(`manifeste-transporteur-${new Date().toISOString().slice(0, 10)}.csv`, formatted);
      toast.success(
        tr(`Manifeste téléchargé (${rows.length} colis)`, `تم تحميل البيان (${rows.length})`),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <Button size="sm" variant="outline" disabled={mut.isPending} onClick={() => mut.mutate()}>
      <Truck className="me-1.5 h-3.5 w-3.5" />
      {tr("Manifeste transporteur (CSV)", "بيان شركة التوصيل (CSV)")}
    </Button>
  );
}
