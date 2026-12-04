import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const STATUS: Record<string, [string, string]> = {
  open: ["En contrôle", "قيد الفحص"],
  released: ["Remis en vente", "أعيد للبيع"],
  rejected: ["Rejeté (abîmé)", "مرفوض (تالف)"],
};

/** Units set aside for quality control: they cannot be sold until a decision is taken. */
export function QuarantinePanel() {
  const { tr, locale } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [sku, setSku] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["admin", "quarantine"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_quarantines")
        .select("id, sku, quantity, reason, status, decision_note, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
  const run = useMutation({
    mutationFn: async (job: () => PromiseLike<{ error: unknown }>) => {
      const { error } = await job();
      if (error) throw error;
    },
    onSuccess: () => {
      setSku("");
      setQuantity("1");
      setReason("");
      toast.success(tr("Stock mis à jour", "تم تحديث المخزون"));
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const manage = can("inventory.manage");
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
      {manage && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run.mutate(() =>
              supabase.rpc("quarantine_stock", {
                _sku: sku,
                _quantity: Number(quantity),
                _reason: reason,
              }),
            );
          }}
        >
          <Input
            dir="ltr"
            className="w-44"
            required
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="SKU"
            aria-label="SKU"
          />
          <Input
            type="number"
            min={1}
            className="w-24"
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            aria-label={tr("Quantité", "الكمية")}
          />
          <Input
            className="min-w-48 flex-1"
            required
            minLength={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={tr("Défaut constaté", "العيب الملاحظ")}
            aria-label={tr("Défaut constaté", "العيب الملاحظ")}
          />
          <Button type="submit" disabled={run.isPending}>
            {tr("Mettre en quarantaine", "حجر للفحص")}
          </Button>
        </form>
      )}
      {!q.data?.length ? (
        <p className="text-sm text-muted-foreground">
          {q.isLoading
            ? tr("Chargement…", "جارٍ التحميل…")
            : tr("Aucun article en quarantaine.", "لا توجد سلع في الحجر.")}
        </p>
      ) : (
        <ul className="divide-y text-sm">
          {q.data.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <span className="font-medium" dir="ltr">
                {row.sku} × {row.quantity}
              </span>
              <span className="min-w-0 flex-1">{row.reason}</span>
              <span className="text-muted-foreground">
                {tr(...(STATUS[row.status] ?? [row.status, row.status]))} ·{" "}
                {formatDate(row.created_at, locale)}
                {row.decision_note ? ` · ${row.decision_note}` : ""}
              </span>
              {manage && row.status === "open" && (
                <span className="flex w-full flex-wrap gap-2">
                  <Input
                    className="min-w-48 flex-1"
                    maxLength={500}
                    value={notes[row.id] ?? ""}
                    onChange={(e) => setNotes({ ...notes, [row.id]: e.target.value })}
                    placeholder={tr("Résultat du contrôle", "نتيجة الفحص")}
                    aria-label={tr("Résultat du contrôle", "نتيجة الفحص")}
                  />
                  {[true, false].map((release) => (
                    <Button
                      key={String(release)}
                      size="sm"
                      variant={release ? "default" : "outline"}
                      disabled={run.isPending || (notes[row.id] ?? "").trim().length < 2}
                      onClick={() =>
                        run.mutate(() =>
                          supabase.rpc("decide_quarantine", {
                            _id: row.id,
                            _release: release,
                            _note: notes[row.id] ?? "",
                          }),
                        )
                      }
                    >
                      {release ? tr("Remettre en vente", "إعادة للبيع") : tr("Rejeter", "رفض")}
                    </Button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
