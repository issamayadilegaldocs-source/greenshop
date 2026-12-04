import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type Section = Database["public"]["Tables"]["homepage_sections"]["Row"];

/** Previous published states of the home page blocks. Restoring keeps the replaced state too. */
export function HomepageHistory() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "homepage-versions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("homepage_section_versions")
        .select("id, section_id, snapshot, saved_at")
        .order("id", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });
  const restore = useMutation({
    mutationFn: async (s: Section) => {
      const { error } = await supabase
        .from("homepage_sections")
        .update({
          title_fr: s.title_fr,
          title_ar: s.title_ar,
          subtitle_fr: s.subtitle_fr,
          subtitle_ar: s.subtitle_ar,
          is_enabled: s.is_enabled,
          display_order: s.display_order,
          config: s.config,
          updated_at: new Date().toISOString(),
        })
        .eq("id", s.id);
      if (error) throw error;
      await purgeStorefrontCache({ data: { tags: ["home"] } }).catch(() => undefined);
    },
    onSuccess: () => {
      toast.success(tr("Version rétablie", "تم استرجاع النسخة"));
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["public"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  return (
    <details className="rounded-2xl border bg-card p-5 text-sm">
      <summary className="cursor-pointer text-base font-semibold">
        {tr("Versions précédentes de l'accueil", "النسخ السابقة للرئيسية")}
      </summary>
      {q.error ? (
        <p className="mt-3 text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data?.length ? (
        <p className="mt-3 text-muted-foreground">
          {tr("Aucune version enregistrée.", "لا توجد نسخ.")}
        </p>
      ) : (
        <ul className="mt-3 divide-y">
          {q.data.map((v) => {
            const s = v.snapshot as unknown as Section;
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {locale === "ar" ? s.title_ar : s.title_fr}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("remplacée le", "استبدلت في")} {formatDate(v.saved_at, locale, true)} ·{" "}
                    {s.is_enabled ? tr("visible", "ظاهر") : tr("masqué", "مخفي")}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={restore.isPending}
                  onClick={() => restore.mutate(s)}
                >
                  {tr("Rétablir", "استرجاع")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
