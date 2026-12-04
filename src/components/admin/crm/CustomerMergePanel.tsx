import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Merge } from "@/lib/crm/segments";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type Candidate = { key: string; name: string; phone: string | null; email: string | null };

/** Attaches a duplicate record to this customer, or detaches it again. */
export function CustomerMergePanel({
  customer,
  all,
  merges,
}: {
  customer: Candidate;
  all: Candidate[];
  merges: Merge[];
}) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [source, setSource] = useState("");
  const attached = merges.filter((m) => m.target_key === customer.key);
  const digits = (v: string | null) => (v ?? "").replace(/\D/g, "").slice(-8);
  const looksSame = (c: Candidate) =>
    (!!digits(customer.phone) && digits(c.phone) === digits(customer.phone)) ||
    (!!customer.email && c.email?.toLowerCase() === customer.email.toLowerCase()) ||
    c.name.trim().toLowerCase() === customer.name.trim().toLowerCase();
  const candidates = all.filter((c) => c.key !== customer.key && looksSame(c));
  const run = useMutation({
    mutationFn: async (action: { merge: string } | { undo: string }) => {
      const { error } =
        "merge" in action
          ? await supabase.rpc("merge_customers", { _source: action.merge, _target: customer.key })
          : await supabase.rpc("unmerge_customers", { _merge_id: action.undo });
      if (error) throw error;
    },
    onSuccess: () => {
      setSource("");
      toast.success(tr("Fiches mises à jour", "تم تحديث الملفات"));
      qc.invalidateQueries({ queryKey: ["crm"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!candidates.length && !attached.length) return null;
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
      <p className="font-semibold">{tr("Doublons", "الملفات المكررة")}</p>
      {candidates.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <select
            className="h-9 min-w-48 flex-1 rounded-md border bg-background px-2"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            aria-label={tr("Fiche à fusionner", "الملف المراد دمجه")}
          >
            <option value="">{tr("Choisir une fiche semblable…", "اختر ملفاً مشابهاً…")}</option>
            {candidates.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name} · {c.phone ?? c.email ?? ""}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            disabled={!source || run.isPending}
            onClick={() => run.mutate({ merge: source })}
          >
            {tr("Fusionner ici", "دمج هنا")}
          </Button>
        </div>
      )}
      {attached.map((m) => (
        <div key={m.id} className="flex items-center justify-between gap-2">
          <span className="truncate" dir="ltr">
            {m.source_key}
          </span>
          <Button
            size="sm"
            variant="ghost"
            disabled={run.isPending}
            onClick={() => run.mutate({ undo: m.id })}
          >
            {tr("Annuler la fusion", "إلغاء الدمج")}
          </Button>
        </div>
      ))}
    </div>
  );
}
