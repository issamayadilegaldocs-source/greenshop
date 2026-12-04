import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { sanitizeTheme, THEME_FONTS, THEME_HEX, type ThemeTokens } from "@/lib/themes";

const COLOR_KEYS = [
  ["primary", "Couleur principale", "اللون الأساسي"],
  ["primary_foreground", "Texte sur couleur principale", "نص على اللون الأساسي"],
  ["background", "Fond", "الخلفية"],
  ["foreground", "Texte", "النص"],
  ["highlight", "Accent (promotions, alertes)", "لون التمييز"],
  ["highlight_foreground", "Texte sur accent", "نص على التمييز"],
] as const;

type Row = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string;
  tokens: unknown;
  is_active: boolean;
};

/** Admin: edit the storefront palette and font, then activate one theme. */
export function ThemesCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState({ fr: "", ar: "" });
  const [tokens, setTokens] = useState<ThemeTokens | null>(null);

  const list = useQuery({
    queryKey: ["admin", "themes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("site_themes").select("*").order("created_at");
      if (error) throw error;
      return data as Row[];
    },
  });

  const refresh = async () => {
    await purgeStorefrontCache({ data: { tags: ["settings"] } }).catch(() => undefined);
    qc.invalidateQueries({ queryKey: ["admin", "themes"] });
    qc.invalidateQueries({ queryKey: ["public", "active-theme"] });
  };

  const activate = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("admin_set_active_theme", { _id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Thème activé", "تم تفعيل السمة"));
      refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!editingId || !tokens) return;
      const { error } = await supabase
        .from("site_themes")
        .update({ name_fr: name.fr.trim(), name_ar: name.ar.trim(), tokens: sanitizeTheme(tokens) })
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Thème enregistré", "تم حفظ السمة"));
      setEditingId(null);
      refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function edit(row: Row) {
    setEditingId(row.id);
    setName({ fr: row.name_fr, ar: row.name_ar });
    setTokens(sanitizeTheme(row.tokens));
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 text-sm">
      <h2 className="font-semibold">{tr("Thèmes de la boutique", "سمات المتجر")}</h2>
      {list.error ? (
        <p className="text-destructive">{dbErrorMessage(list.error)}</p>
      ) : (
        <ul className="divide-y">
          {list.data?.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                {t.name_fr} · <span dir="rtl">{t.name_ar}</span>
              </span>
              {t.is_active && (
                <span className="font-semibold text-success">{tr("Actif", "نشط")}</span>
              )}
              <Button size="sm" variant="outline" onClick={() => edit(t)}>
                {tr("Modifier", "تعديل")}
              </Button>
              {!t.is_active && (
                <Button
                  size="sm"
                  disabled={activate.isPending}
                  onClick={() => activate.mutate(t.id)}
                >
                  {tr("Activer", "تفعيل")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editingId && tokens && (
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Input
            value={name.fr}
            aria-label="Nom (FR)"
            onChange={(e) => setName({ ...name, fr: e.target.value })}
          />
          <Input
            dir="rtl"
            value={name.ar}
            aria-label="Nom (AR)"
            onChange={(e) => setName({ ...name, ar: e.target.value })}
          />
          {COLOR_KEYS.map(([key, fr, ar]) => (
            <label key={key} className="flex items-center justify-between gap-2">
              <span>{tr(fr, ar)}</span>
              <input
                type="color"
                value={tokens[key]}
                aria-label={tr(fr, ar)}
                onChange={(e) => setTokens({ ...tokens, [key]: e.target.value })}
              />
            </label>
          ))}
          <label className="flex items-center justify-between gap-2">
            <span>{tr("Police", "الخط")}</span>
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={tokens.font}
              onChange={(e) =>
                setTokens({ ...tokens, font: e.target.value as ThemeTokens["font"] })
              }
            >
              {Object.keys(THEME_FONTS).map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted-foreground md:col-span-2">
            {tr("Couleurs au format", "الألوان بالصيغة")} {THEME_HEX.source}
          </p>
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {tr("Enregistrer le thème", "حفظ السمة")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditingId(null)}>
              {tr("Annuler", "إلغاء")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
