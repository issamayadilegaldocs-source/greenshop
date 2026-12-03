import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0092 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Row = {
  id: string;
  promo_price: number;
  starts_at: string;
  ends_at: string;
  applied_at: string | null;
  closed_at: string | null;
  cancelled: boolean;
};

/** Promotional price over a period (cahier des charges §10). */
export function ScheduledPrices({ productId }: { productId: string }) {
  const { tr, locale } = useI18n();
  const { isAdmin, can } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState({ price: "", from: "", to: "" });
  const key = ["admin", "scheduled-prices", productId];

  const purge = useServerFn(purgeStorefrontCache);

  const q = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("scheduled_prices")
        .select("*")
        .eq("product_id", productId)
        .order("starts_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data as Row[];
    },
  });
  const call = useMutation({
    mutationFn: async ([fn, args]: [string, Record<string, unknown>]) => {
      const { error } = await db.rpc(fn, args);
      if (error) throw error;
      // Shoppers must not see a price that checkout no longer applies.
      await purge({ data: { tags: ["catalog", "shop", "product", "home", "promos"] } }).catch(
        () => {},
      );
    },
    onSuccess: () => {
      setForm({ price: "", from: "", to: "" });
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  // Absent rather than an error before migration 0092.
  if ((!isAdmin && !can("products.manage")) || q.error) return null;

  const state = (r: Row) =>
    r.cancelled
      ? tr("Annulé", "ملغى")
      : r.closed_at
        ? tr("Terminé", "منتهٍ")
        : r.applied_at
          ? tr("En cours", "جارٍ")
          : tr("Prévu", "مبرمج");

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tr("Prix promotionnel programmé", "سعر ترويجي مبرمج")}</h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          call.mutate([
            "schedule_price",
            {
              _product_id: productId,
              _promo_price: Number(form.price),
              _starts_at: new Date(form.from).toISOString(),
              _ends_at: new Date(form.to).toISOString(),
            },
          ]);
        }}
      >
        <Input
          required
          type="number"
          min={0.001}
          step="0.001"
          className="w-36"
          placeholder={tr("Prix promo (TND)", "سعر الترويج")}
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
        />
        {(["from", "to"] as const).map((k) => (
          <Input
            key={k}
            required
            type="datetime-local"
            className="w-52"
            aria-label={k === "from" ? tr("Début", "البداية") : tr("Fin", "النهاية")}
            value={form[k]}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })}
          />
        ))}
        <Button type="submit" disabled={call.isPending}>
          {tr("Programmer", "برمجة")}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Les débuts et fins sont appliqués par la tâche planifiée : sans planificateur fréquent, une fois par jour.",
          "يطبق البدء والانتهاء عبر المهمة المجدولة: مرة في اليوم ما لم يوجد مجدول متكرر.",
        )}
      </p>
      <ul className="divide-y">
        {(q.data ?? []).map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {formatTND(Number(r.promo_price), locale)} · {formatDate(r.starts_at, locale)} –{" "}
              {formatDate(r.ends_at, locale)} · {state(r)}
            </span>
            {!r.closed_at && !r.cancelled && (
              <Button
                size="sm"
                variant="outline"
                disabled={call.isPending}
                onClick={() => call.mutate(["cancel_scheduled_price", { _id: r.id }])}
              >
                {tr("Annuler", "إلغاء")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
