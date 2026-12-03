import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0096 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Variant = {
  id: string;
  sku: string;
  preorder_enabled: boolean;
  preorder_delay_fr: string | null;
  preorder_delay_ar: string | null;
};

/** Pre-order switch per variant (cahier des charges §3.5). Hidden until migration 0096. */
export function VariantPreorders({ productId }: { productId: string }) {
  const { tr } = useI18n();
  const { isAdmin, can } = useAuth();
  const qc = useQueryClient();
  const key = ["admin", "variant-preorders", productId];
  const [drafts, setDrafts] = useState<Record<string, Variant>>({});

  const q = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("product_variants")
        .select("id, sku, preorder_enabled, preorder_delay_fr, preorder_delay_ar")
        .eq("product_id", productId)
        .order("position");
      if (error) throw error;
      return data as Variant[];
    },
  });
  const save = useMutation({
    mutationFn: async (v: Variant) => {
      const { error } = await db.rpc("set_variant_preorder", {
        _variant_id: v.id,
        _enabled: v.preorder_enabled,
        _delay_fr: v.preorder_delay_fr,
        _delay_ar: v.preorder_delay_ar,
      });
      if (error) throw error;
    },
    onSuccess: (_r, v) => {
      setDrafts(({ [v.id]: _saved, ...rest }) => rest);
      toast.success(tr("Précommande enregistrée", "تم الحفظ"));
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if ((!isAdmin && !can("products.manage")) || !q.data?.length) return null;

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tr("Précommande par variante", "الطلب المسبق")}</h2>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Proposée seulement quand la variante est épuisée, dans la limite du stock en arrivage.",
          "يعرض فقط عند نفاد المنتج وفي حدود الكمية المنتظرة.",
        )}
      </p>
      {q.data.map((row) => {
        const v = drafts[row.id] ?? row;
        const set = (patch: Partial<Variant>) =>
          setDrafts({ ...drafts, [row.id]: { ...v, ...patch } });
        return (
          <div key={row.id} className="flex flex-wrap items-center gap-2">
            <label className="flex w-48 items-center gap-2">
              <input
                type="checkbox"
                checked={v.preorder_enabled}
                onChange={(e) => set({ preorder_enabled: e.target.checked })}
              />
              {row.sku}
            </label>
            <Input
              className="w-52"
              maxLength={120}
              placeholder={tr("Délai annoncé (FR)", "المدة بالفرنسية")}
              aria-label={`${row.sku} FR`}
              value={v.preorder_delay_fr ?? ""}
              onChange={(e) => set({ preorder_delay_fr: e.target.value })}
            />
            <Input
              className="w-52"
              maxLength={120}
              dir="rtl"
              placeholder="المدة"
              aria-label={`${row.sku} AR`}
              value={v.preorder_delay_ar ?? ""}
              onChange={(e) => set({ preorder_delay_ar: e.target.value })}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!drafts[row.id] || save.isPending}
              onClick={() => save.mutate(v)}
            >
              {tr("Enregistrer", "حفظ")}
            </Button>
          </div>
        );
      })}
    </section>
  );
}
