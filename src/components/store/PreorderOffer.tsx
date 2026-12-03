import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0096 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Info = { remaining: number; delay_fr: string | null; delay_ar: string | null };
const EMPTY = { name: "", phone: "", city: "", address: "", qty: "1" };

/** Pre-order form for a sold-out variant that allows it; otherwise shows the fallback (§3.5). */
export function PreorderOffer({
  variantId,
  fallback,
}: {
  variantId: string | null;
  fallback: ReactNode;
}) {
  const { tr } = useI18n();
  const [form, setForm] = useState(EMPTY);
  const q = useQuery({
    queryKey: ["public", "preorder", variantId],
    enabled: !!variantId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("preorder_info", { _variant_id: variantId });
      if (error) throw error;
      return data as Info | null;
    },
  });
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("create_preorder", {
        _variant_id: variantId,
        _quantity: Number(form.qty),
        _customer_name: form.name,
        _phone: form.phone,
        _city: form.city,
        _address: form.address,
      });
      if (error) throw error;
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const info = q.data;
  if (!info || info.remaining <= 0) return <>{fallback}</>;
  if (send.isSuccess) {
    return (
      <p role="status" className="rounded-lg border p-4 text-sm">
        {tr(
          "Précommande enregistrée. Nous vous appellerons dès l'arrivage pour confirmer.",
          "تم تسجيل الطلب المسبق. سنتصل بك عند وصول البضاعة.",
        )}
      </p>
    );
  }
  const field = (key: keyof typeof EMPTY, label: string, extra: object = {}) => (
    <Input
      required
      aria-label={label}
      placeholder={label}
      value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      {...extra}
    />
  );

  return (
    <form
      className="space-y-2 rounded-lg border p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <p className="font-semibold">
        {tr("Précommande", "طلب مسبق")} ·{" "}
        {tr(info.delay_fr ?? "", info.delay_ar || info.delay_fr || "")}
      </p>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Aucun paiement maintenant. Le prix est confirmé à la validation, paiement à la livraison.",
          "لا دفع الآن. يؤكد السعر عند التثبيت والدفع عند الاستلام.",
        )}
      </p>
      {field("name", tr("Nom complet", "الاسم الكامل"), { minLength: 2 })}
      {field("phone", tr("Téléphone", "الهاتف"), { type: "tel" })}
      {field("city", tr("Gouvernorat", "الولاية"), { minLength: 2 })}
      {field("address", tr("Adresse", "العنوان"), { minLength: 5 })}
      {field("qty", tr("Quantité", "الكمية"), {
        type: "number",
        min: 1,
        max: Math.min(10, info.remaining),
      })}
      <Button type="submit" disabled={send.isPending} className="w-full">
        {tr("Précommander", "اطلب مسبقاً")}
      </Button>
    </form>
  );
}
