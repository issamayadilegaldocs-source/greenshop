import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0095 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Delivery surcharge by weight (cahier des charges §8). Hidden until migration 0095. */
export function WeightFeeSettings() {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const key = ["admin", "settings", "weight-fees"];
  const [draft, setDraft] = useState<{ included: string; perKg: string } | null>(null);

  const q = useQuery({
    queryKey: key,
    enabled: isAdmin,
    retry: false,
    queryFn: async () => {
      const [settings, missing] = await Promise.all([
        db.from("store_settings").select("weight_included_grams, weight_fee_per_kg").single(),
        supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("status", "published")
          .or("weight_grams.is.null,weight_grams.eq.0"),
      ]);
      if (settings.error) throw settings.error;
      if (missing.error) throw missing.error;
      return {
        included: String(settings.data.weight_included_grams),
        perKg: String(settings.data.weight_fee_per_kg),
        missing: missing.count ?? 0,
      };
    },
  });
  const save = useMutation({
    mutationFn: async (v: { included: string; perKg: string }) => {
      const { error } = await db
        .from("store_settings")
        .update({
          weight_included_grams: Math.round(Number(v.included || 0)),
          weight_fee_per_kg: Number(v.perKg.replace(",", ".") || 0),
        })
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft(null);
      toast.success(tr("Réglage enregistré", "تم الحفظ"));
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!q.data) return null;
  const form = draft ?? q.data;

  return (
    <form
      className="space-y-2 rounded-xl border bg-card p-5 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(form);
      }}
    >
      <p className="font-semibold">
        {tr("Supplément de livraison au poids", "زيادة التوصيل حسب الوزن")}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block">{tr("Poids inclus (grammes)", "الوزن المشمول (غ)")}</span>
          <Input
            type="number"
            min={0}
            className="w-40"
            value={form.included}
            onChange={(e) => setDraft({ ...form, included: e.target.value })}
          />
        </label>
        <label className="space-y-1">
          <span className="block">{tr("Prix par kg entamé (TND)", "السعر لكل كغ (د.ت)")}</span>
          <Input
            type="number"
            min={0}
            step="0.001"
            className="w-40"
            value={form.perKg}
            onChange={(e) => setDraft({ ...form, perKg: e.target.value })}
          />
        </label>
        <Button type="submit" disabled={save.isPending || !draft}>
          {tr("Enregistrer", "حفظ")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {tr(
          "0 par kg : aucun supplément. La livraison gratuite supprime aussi le supplément.",
          "0 يعني دون زيادة. التوصيل المجاني يلغي الزيادة أيضاً.",
        )}
      </p>
      {q.data.missing > 0 && (
        <p className="text-xs text-warning">
          {q.data.missing} {tr("produit(s) publié(s) sans poids : comptés à 0 g.", "منتج دون وزن.")}
        </p>
      )}
    </form>
  );
}
