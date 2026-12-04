import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const FIELDS = [
  ["seg_vip_orders", "VIP : commandes livrées", "VIP: طلبات مسلمة"],
  ["seg_vip_spent_tnd", "VIP : montant livré (DT)", "VIP: المبلغ"],
  ["seg_high_basket_tnd", "Gros panier : moyenne (DT)", "سلة كبيرة: المتوسط"],
  ["seg_loyal_orders", "Fidèle : commandes livrées", "وفي: طلبات مسلمة"],
  ["seg_inactive_days", "Inactif : jours sans commande", "غير نشط: أيام"],
  ["loyalty_expiry_months", "Expiration des points (mois)", "انتهاء النقاط (أشهر)"],
  ["customer_retention_years", "Conservation sans commande (ans)", "مدة الحفظ (سنوات)"],
] as const;

export function CrmRulesCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState<Record<string, string>>({});
  const [expiry, setExpiry] = useState(false);
  const q = useQuery({
    queryKey: ["admin", "crm-rules"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_settings")
        .select(
          "seg_vip_orders, seg_vip_spent_tnd, seg_high_basket_tnd, seg_loyal_orders, seg_inactive_days, loyalty_expiry_months, loyalty_expiry_enabled, customer_retention_years",
        )
        .single();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!q.data) return;
    setForm(Object.fromEntries(FIELDS.map(([k]) => [k, String(q.data[k])])));
    setExpiry(q.data.loyalty_expiry_enabled);
  }, [q.data]);
  const save = useMutation({
    mutationFn: async () => {
      const values = Object.fromEntries(FIELDS.map(([k]) => [k, Number(form[k])]));
      const { error } = await supabase
        .from("store_settings")
        .update({ ...values, loyalty_expiry_enabled: expiry })
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Règles enregistrées", "تم حفظ القواعد"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-5 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <p className="font-semibold">{tr("Segments clients et fidélité", "شرائح الحرفاء والوفاء")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map(([key, fr, ar]) => (
          <label key={key} className="space-y-1 text-sm">
            <span>{tr(fr, ar)}</span>
            <Input
              type="number"
              min={1}
              required
              value={form[key] ?? ""}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={expiry} onChange={(e) => setExpiry(e.target.checked)} />
        {tr(
          "Faire expirer les points non utilisés après ce délai",
          "إنهاء صلاحية النقاط غير المستعملة بعد هذه المدة",
        )}
      </label>
      <Button type="submit" disabled={!q.data || save.isPending}>
        {tr("Enregistrer", "حفظ")}
      </Button>
    </form>
  );
}
