import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function MerchandisingRules() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState({ sku: "", action: "pin", until: "", reason: "" });
  const q = useQuery({
    queryKey: ["admin", "merchandising"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("merchandising_rules")
        .select("id, action, reason, starts_at, ends_at, products(name_fr, sku)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
  const done = async () => {
    await purgeStorefrontCache({ data: { tags: ["home"] } }).catch(() => undefined);
    qc.invalidateQueries({ queryKey: ["admin", "merchandising"] });
  };
  const add = useMutation({
    mutationFn: async () => {
      const { data: product, error: missing } = await supabase
        .from("products")
        .select("id")
        .eq("sku", form.sku.trim())
        .maybeSingle();
      if (missing) throw missing;
      if (!product) throw new Error(tr("Référence introuvable.", "المرجع غير موجود."));
      const { error } = await supabase.from("merchandising_rules").insert({
        product_id: product.id,
        action: form.action,
        reason: form.reason.trim(),
        ends_at: form.until ? new Date(`${form.until}T23:59:59+01:00`).toISOString() : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm({ sku: "", action: "pin", until: "", reason: "" });
      done();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("merchandising_rules").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: done,
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const labels: Record<string, string> = {
    pin: tr("Épinglé", "مثبّت"),
    exclude: tr("Exclu", "مستبعد"),
  };
  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        {tr(
          "Épingler place le produit en tête de la sélection d'accueil ; exclure le retire des blocs d'accueil. Les produits indisponibles passent en dernier.",
          "التثبيت يضع المنتج في أول الاختيارات؛ الاستبعاد يزيله من أقسام الرئيسية. المنتجات غير المتوفرة تأتي أخيراً.",
        )}
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Input
          required
          className="max-w-44"
          value={form.sku}
          onChange={(e) => setForm({ ...form, sku: e.target.value })}
          placeholder={tr("Référence produit", "مرجع المنتج")}
          aria-label={tr("Référence produit", "مرجع المنتج")}
        />
        <select
          className="h-9 rounded-md border bg-background px-2"
          value={form.action}
          aria-label={tr("Règle", "القاعدة")}
          onChange={(e) => setForm({ ...form, action: e.target.value })}
        >
          <option value="pin">{tr("Épingler", "تثبيت")}</option>
          <option value="exclude">{tr("Exclure", "استبعاد")}</option>
        </select>
        <Input
          type="date"
          className="max-w-40"
          value={form.until}
          onChange={(e) => setForm({ ...form, until: e.target.value })}
          aria-label={tr("Jusqu'au", "إلى غاية")}
        />
        <Input
          required
          minLength={3}
          maxLength={200}
          className="max-w-72"
          value={form.reason}
          onChange={(e) => setForm({ ...form, reason: e.target.value })}
          placeholder={tr("Motif (campagne…)", "السبب")}
          aria-label={tr("Motif", "السبب")}
        />
        <Button type="submit" disabled={add.isPending}>
          {tr("Ajouter", "إضافة")}
        </Button>
      </form>
      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {q.data?.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 p-3">
              <Badge variant="outline">{labels[r.action]}</Badge>
              <span className="min-w-0 flex-1 truncate">
                {r.products?.name_fr} ({r.products?.sku}) · {r.reason}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDate(r.starts_at, locale)} →{" "}
                {r.ends_at ? formatDate(r.ends_at, locale) : "…"}
                {r.ends_at && Date.parse(r.ends_at) < Date.now()
                  ? ` · ${tr("terminée", "منتهية")}`
                  : ""}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={remove.isPending}
                onClick={() => remove.mutate(r.id)}
              >
                {tr("Retirer", "إزالة")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
