import { useServerFn } from "@tanstack/react-start";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const MODES = [
  [
    "alert",
    "Affichés « épuisé », avec alerte de retour en stock",
    "معروضة «نفد» مع تنبيه عند التوفر",
  ],
  ["sold_out", "Affichés « épuisé », sans alerte", "معروضة «نفد» دون تنبيه"],
  ["hide", "Masqués des listes de la boutique et des marques", "مخفية من قوائم المتجر"],
] as const;

/** Sold-out display (§3.3) and recent server errors (§18). Hidden until migration 0092. */
export function OperationsSettings() {
  const { tr, locale } = useI18n();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const key = ["admin", "settings", "operations"];
  const purge = useServerFn(purgeStorefrontCache);
  const q = useQuery({
    queryKey: key,
    enabled: isAdmin,
    retry: false,
    queryFn: async () => {
      const [mode, errors] = await Promise.all([
        supabase.from("store_settings").select("out_of_stock_mode").maybeSingle(),
        supabase
          .from("error_events")
          .select("id, path, message, created_at")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (mode.error) throw mode.error;
      if (errors.error) throw errors.error;
      return {
        mode: mode.data?.out_of_stock_mode as string,
        errors: errors.data as { id: string; path: string; message: string; created_at: string }[],
      };
    },
  });
  const save = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase
        .from("store_settings")
        .update({ out_of_stock_mode: value })
        .eq("id", true);
      if (error) throw error;
      await purge({ data: { tags: ["settings", "shop", "catalog", "product"] } }).catch(() => {});
    },
    onSuccess: () => {
      toast.success(tr("Réglage enregistré", "تم الحفظ"));
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!q.data) return null;

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm">
      <label className="block space-y-1">
        <span className="font-semibold">{tr("Produits épuisés", "المنتجات النافدة")}</span>
        <select
          className="block h-9 w-full max-w-md rounded-md border bg-background px-2"
          value={q.data.mode}
          disabled={save.isPending}
          onChange={(e) => save.mutate(e.target.value)}
        >
          {MODES.map(([value, fr, ar]) => (
            <option key={value} value={value}>
              {tr(fr, ar)}
            </option>
          ))}
        </select>
      </label>
      <div>
        <p className="font-semibold">
          {tr("Erreurs récentes, serveur et navigateur (30 jours)", "الأخطاء الأخيرة")}
        </p>
        {q.data.errors.length === 0 && (
          <p className="text-muted-foreground">{tr("Aucune erreur enregistrée.", "لا أخطاء.")}</p>
        )}
        <ul className="divide-y">
          {q.data.errors.map((e) => (
            <li key={e.id} className="py-1.5 text-xs">
              <span className="text-muted-foreground">{formatDate(e.created_at, locale)}</span> ·{" "}
              <b>{e.path}</b> · <span className="break-all">{e.message}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
