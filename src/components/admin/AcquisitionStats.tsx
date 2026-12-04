import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type Campaign = { utm_campaign: string; spend: number; orders: number; new_customers: number };

/** Conversion rate and acquisition cost (cahier des charges §10, §15.1). Hidden before 0098. */
export function AcquisitionStats({ days }: { days: number | null }) {
  const { tr, locale } = useI18n();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const purge = useServerFn(purgeStorefrontCache);
  const key = ["admin", "bi-analytics", "acquisition", days];

  const q = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const [stats, campaigns, settings, steps] = await Promise.all([
        supabase.rpc("conversion_stats", days ? { _days: days } : {}),
        supabase.rpc("campaign_acquisition"),
        supabase.from("store_settings").select("measure_visits").single(),
        supabase.rpc("visit_funnel", days ? { _days: days } : {}),
      ]);
      const error = stats.error ?? campaigns.error ?? settings.error ?? steps.error;
      if (error) throw error;
      return {
        stats: stats.data as { visitors: number; buyers: number },
        campaigns: campaigns.data as Campaign[],
        measuring: settings.data?.measure_visits === true,
        steps: steps.data as { visitors: number; viewed: number; added: number },
      };
    },
  });
  const toggle = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase
        .from("store_settings")
        .update({ measure_visits: on })
        .eq("id", true);
      if (error) throw error;
      await purge({ data: { tags: ["settings", "shop"] } }).catch(() => {});
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!q.data) return null;
  const { stats, campaigns, measuring, steps } = q.data;
  const per = (spend: number, n: number) => (n > 0 ? formatTND(spend / n, locale) : "—");

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tr("Conversion et acquisition", "التحويل والاكتساب")}</h2>
      {isAdmin && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={measuring}
            disabled={toggle.isPending}
            onChange={(e) => toggle.mutate(e.target.checked)}
          />
          {tr(
            "Mesurer la fréquentation (affiche la demande d'accord à tous les visiteurs)",
            "قياس الزيارات (يظهر طلب الموافقة لكل الزوار)",
          )}
        </label>
      )}
      <p className="tabular-nums">
        {tr("Taux de conversion", "نسبة التحويل")} :{" "}
        <b>{stats.visitors ? `${((stats.buyers / stats.visitors) * 100).toFixed(1)} %` : "—"}</b> (
        {stats.buyers} / {stats.visitors}{" "}
        {tr("visiteurs ayant accepté la mesure", "زائر وافق على القياس")})
      </p>
      <p className="tabular-nums">
        {tr("Avant la commande", "قبل الطلب")} : {steps.visitors} {tr("visiteurs", "زائر")} ·{" "}
        {steps.viewed} {tr("ont vu un produit", "شاهدوا منتجاً")} · {steps.added}{" "}
        {tr("ont ajouté au panier", "أضافوا إلى السلة")}
      </p>
      <h3 className="font-medium">
        {tr("Coût d'acquisition par campagne (depuis le début)", "تكلفة الاكتساب حسب الحملة")}
      </h3>
      {campaigns.length === 0 && (
        <p className="text-muted-foreground">
          {tr(
            "Renseignez le code utm_campaign et la dépense sur une campagne (Marketing).",
            "أدخل رمز utm_campaign والمصروف في الحملة.",
          )}
        </p>
      )}
      <ul className="divide-y">
        {campaigns.map((c) => (
          <li key={c.utm_campaign} className="flex flex-wrap justify-between gap-2 py-1.5">
            <span>{c.utm_campaign}</span>
            <span className="tabular-nums">
              {tr("dépense saisie", "المصروف")} {formatTND(Number(c.spend), locale)} · {c.orders}{" "}
              {tr("commandes", "طلبية")} ({per(Number(c.spend), Number(c.orders))}) ·{" "}
              {c.new_customers} {tr("nouveaux clients", "حريف جديد")} (
              {per(Number(c.spend), Number(c.new_customers))})
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
