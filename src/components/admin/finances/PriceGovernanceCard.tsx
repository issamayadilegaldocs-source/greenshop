import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** Minimum selling price, what is sold under it, and the price changes awaiting approval. Admin only. */
export function PriceGovernanceCard() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [margin, setMargin] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["admin", "price-governance"],
    queryFn: async () => {
      const [settings, below, changes] = await Promise.all([
        supabase.from("price_floor_settings").select("id, margin_pct").single(),
        supabase.rpc("variants_below_floor"),
        supabase
          .from("price_changes")
          .select(
            "id, sku, old_price, new_price, old_promo_price, new_promo_price, changed_at, reason, approved_at",
          )
          .order("changed_at", { ascending: false })
          .limit(30),
      ]);
      const error = settings.error ?? below.error ?? changes.error;
      if (error) throw error;
      return { settings: settings.data!, below: below.data ?? [], changes: changes.data ?? [] };
    },
  });
  const run = useMutation({
    mutationFn: async (job: () => PromiseLike<{ error: unknown }>) => {
      const { error } = await job();
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Enregistré", "تم الحفظ"));
      qc.invalidateQueries({ queryKey: ["admin", "price-governance"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return null;
  const { settings, below, changes } = q.data;
  const price = (base: number, promo: number | null) => formatTND(Number(promo ?? base), locale);

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 text-sm">
      <h2 className="text-base font-semibold">
        {tr("Prix minimum et historique", "السعر الأدنى وسجل الأسعار")}
      </h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate(() =>
            supabase
              .from("price_floor_settings")
              .update({ margin_pct: Number(margin ?? settings.margin_pct) })
              .eq("id", settings.id),
          );
        }}
      >
        <label className="space-y-1">
          <span className="block text-xs text-muted-foreground">
            {tr("Marge minimale sur le coût (%)", "الهامش الأدنى على التكلفة (%)")}
          </span>
          <Input
            type="number"
            min={0}
            max={500}
            step="0.01"
            className="w-32"
            value={margin ?? String(settings.margin_pct)}
            onChange={(e) => setMargin(e.target.value)}
          />
        </label>
        <Button type="submit" variant="outline" disabled={run.isPending}>
          {tr("Enregistrer", "حفظ")}
        </Button>
      </form>
      <p className={below.length ? "font-medium text-destructive" : "text-muted-foreground"}>
        {below.length
          ? `${below.length} ${tr("variante(s) sous le seuil :", "متغير دون الحد:")} ${below
              .slice(0, 10)
              .map((v) => `${v.sku} (${formatTND(Number(v.selling_price), locale)})`)
              .join(" · ")}`
          : tr("Aucune variante publiée sous le seuil.", "لا يوجد متغير منشور دون الحد.")}
      </p>
      <ul className="divide-y">
        {changes.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="font-medium" dir="ltr">
              {c.sku}
            </span>
            <span>
              {price(c.old_price, c.old_promo_price)} ← {price(c.new_price, c.new_promo_price)}
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDate(c.changed_at, locale, true)}
            </span>
            {c.approved_at ? (
              <span className="min-w-0 flex-1 text-xs">
                {c.reason} · {tr("approuvé", "مصادق عليه")}
              </span>
            ) : (
              <>
                <Input
                  className="h-8 min-w-40 flex-1 text-xs"
                  maxLength={500}
                  value={reasons[c.id] ?? c.reason ?? ""}
                  onChange={(e) => setReasons({ ...reasons, [c.id]: e.target.value })}
                  placeholder={tr("Motif", "السبب")}
                  aria-label={tr("Motif", "السبب")}
                />
                <Button
                  size="sm"
                  disabled={run.isPending || (reasons[c.id] ?? c.reason ?? "").trim().length < 2}
                  onClick={() =>
                    run.mutate(async () => {
                      const saved = await supabase.rpc("document_price_change", {
                        _id: c.id,
                        _reason: reasons[c.id] ?? c.reason ?? "",
                      });
                      return saved.error
                        ? saved
                        : supabase.rpc("approve_price_change", { _id: c.id });
                    })
                  }
                >
                  {tr("Approuver", "مصادقة")}
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
