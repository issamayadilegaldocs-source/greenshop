import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, HelpCircle, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { allowedThemeFontKeys } from "@/lib/config-center";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  sanitizeTheme,
  THEME_FONTS,
  THEME_HEX,
  THEME_RADII,
  type ThemeFont,
  type ThemeRadius,
  type ThemeTokens,
} from "@/lib/themes";

const COLOR_KEYS = [
  ["primary", "Couleur principale (boutons, liens)", "اللون الأساسي (الأزرار)"],
  ["primary_foreground", "Texte sur couleur principale", "نص على اللون الأساسي"],
  ["background", "Fond de page", "لون الخلفية"],
  ["foreground", "Texte principal", "لون النص الرئيسي"],
  ["highlight", "Accent (promotions, badges)", "لون التمييز والعروض"],
  ["highlight_foreground", "Texte sur accent", "نص على لون التمييز"],
] as const;

type Row = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string;
  tokens: unknown;
  is_active: boolean;
};

/** F-49: Visual theme editor with live preview (FR/AR), undo/redo, radius/fonts, and contextual help. */
export function ThemesCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState({ fr: "", ar: "" });
  const [tokens, setTokens] = useState<ThemeTokens | null>(null);
  const [undoStack, setUndoStack] = useState<ThemeTokens[]>([]);
  const [redoStack, setRedoStack] = useState<ThemeTokens[]>([]);
  const [previewLang, setPreviewLang] = useState<"fr" | "ar">("fr");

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
      toast.success(tr("Thème activé sur la boutique", "تم تفعيل السمة على المتجر"));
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
      setUndoStack([]);
      setRedoStack([]);
      refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function edit(row: Row) {
    setEditingId(row.id);
    setName({ fr: row.name_fr, ar: row.name_ar });
    setTokens(sanitizeTheme(row.tokens));
    setUndoStack([]);
    setRedoStack([]);
  }

  function updateToken(patch: Partial<ThemeTokens>) {
    if (!tokens) return;
    setUndoStack((prev) => [...prev.slice(-29), tokens]);
    setRedoStack([]);
    setTokens({ ...tokens, ...patch });
  }

  function undo() {
    if (!tokens || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, tokens]);
    setTokens(prev);
  }

  function redo() {
    if (!tokens || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, tokens]);
    setTokens(next);
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{tr("Thèmes visuels de la boutique", "سمات المتجر البصرية")}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <HelpCircle className="h-3.5 w-3.5 shrink-0" />
            {tr(
              "Cliquez sur « Modifier » pour tester couleurs, police et arrondis en direct avant d'enregistrer ou d'activer.",
              "اضغط على «تعديل» لتجربة الألوان والخطوط والزوايا مباشرة قبل الحفظ أو التفعيل.",
            )}
          </p>
        </div>
      </div>

      {list.error ? (
        <p className="text-destructive">{dbErrorMessage(list.error)}</p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {list.data?.map((t) => {
            const tok = sanitizeTheme(t.tokens);
            return (
              <div
                key={t.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3 ${
                  t.is_active ? "border-primary ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">
                      {t.name_fr} · <span dir="rtl">{t.name_ar}</span>
                    </span>
                    {t.is_active && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {tr("Actif", "نشط")}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[tok.primary, tok.background, tok.foreground, tok.highlight].map((c, idx) => (
                      <span
                        key={idx}
                        className="h-5 w-5 rounded-full border shadow-xs"
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                    ))}
                    <span className="ms-1 text-[11px] text-muted-foreground capitalize">
                      {tok.font}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => edit(t)}>
                    {tr("Personnaliser", "تخصيص")}
                  </Button>
                  {!t.is_active && (
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={activate.isPending}
                      onClick={() => activate.mutate(t.id)}
                    >
                      {tr("Activer", "تفعيل")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingId && tokens && (
        <div className="grid gap-5 border-t pt-4 lg:grid-cols-[1.15fr_1fr]">
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {tr("Éditeur de thème", "محرر السمة")}
              </span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  disabled={undoStack.length === 0}
                  onClick={undo}
                >
                  <Undo2 className="me-1 h-3 w-3" />
                  {tr("Annuler", "تراجع")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  disabled={redoStack.length === 0}
                  onClick={redo}
                >
                  <Redo2 className="me-1 h-3 w-3" />
                  {tr("Rétablir", "إعادة")}
                </Button>
              </div>
            </div>

            <Input
              value={name.fr}
              aria-label="Nom (FR)"
              placeholder={tr("Nom du thème (FR)", "اسم السمة (فرنسية)")}
              onChange={(e) => setName({ ...name, fr: e.target.value })}
            />
            <Input
              dir="rtl"
              value={name.ar}
              aria-label="Nom (AR)"
              placeholder={tr("Nom du thème (AR)", "اسم السمة (عربية)")}
              onChange={(e) => setName({ ...name, ar: e.target.value })}
            />

            {COLOR_KEYS.map(([key, fr, ar]) => (
              <label key={key} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
                <span>{tr(fr, ar)}</span>
                <div className="flex items-center gap-1.5">
                  <code className="text-[10px] text-muted-foreground">{tokens[key]}</code>
                  <input
                    type="color"
                    value={tokens[key]}
                    aria-label={tr(fr, ar)}
                    onChange={(e) => updateToken({ [key]: e.target.value })}
                  />
                </div>
              </label>
            ))}

            <label className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
              <span>{tr("Police", "الخط")}</span>
              <select
                className="h-8 rounded-md border bg-background px-2 text-xs"
                value={tokens.font}
                onChange={(e) => updateToken({ font: e.target.value as ThemeFont })}
              >
                {Object.keys(THEME_FONTS)
                  .filter((f) => f === tokens.font || allowedThemeFontKeys().includes(f))
                  .map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
              <span>{tr("Arrondis des boutons", "استدارة الأزرار")}</span>
              <select
                className="h-8 rounded-md border bg-background px-2 text-xs"
                value={tokens.radius ?? "md"}
                onChange={(e) => updateToken({ radius: e.target.value as ThemeRadius })}
              >
                <option value="none">{tr("Carré (0 px)", "مربع")}</option>
                <option value="sm">{tr("Léger (4 px)", "خفيف")}</option>
                <option value="md">{tr("Standard (8 px)", "متوسط")}</option>
                <option value="lg">{tr("Arrondi (16 px)", "مستدير")}</option>
              </select>
            </label>

            <p className="text-[11px] text-muted-foreground sm:col-span-2">
              {tr("Couleurs hexadécimales validées", "ألوان سداسية عشرية موثقة")} ({THEME_HEX.source})
            </p>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={save.isPending}>
                {tr("Enregistrer le thème", "حفظ السمة")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditingId(null)}>
                {tr("Fermer", "إغلاق")}
              </Button>
            </div>
          </form>

          {/* Live interactive preview card (FR / AR) */}
          <div className="space-y-2 rounded-xl border p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Eye className="h-3.5 w-3.5" />
                {tr("Aperçu en direct", "معاينة مباشرة")}
              </span>
              <div className="flex gap-1">
                {(["fr", "ar"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setPreviewLang(l)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                      previewLang === l ? "bg-primary text-primary-foreground" : "bg-muted"
                    }`}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div
              dir={previewLang === "ar" ? "rtl" : "ltr"}
              className="overflow-hidden border shadow-xs"
              style={{
                backgroundColor: tokens.background,
                color: tokens.foreground,
                fontFamily: THEME_FONTS[tokens.font],
                borderRadius: THEME_RADII[tokens.radius ?? "md"],
              }}
            >
              <div
                className="flex items-center justify-between px-4 py-2.5 text-xs font-bold"
                style={{
                  backgroundColor: tokens.primary,
                  color: tokens.primary_foreground,
                }}
              >
                <span>Maison Noura</span>
                <span
                  className="px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    backgroundColor: tokens.highlight,
                    color: tokens.highlight_foreground,
                    borderRadius: THEME_RADII[tokens.radius ?? "md"],
                  }}
                >
                  {previewLang === "ar" ? "تخفيض -20%" : "PROMO -20%"}
                </span>
              </div>
              <div className="space-y-3 p-4">
                <p className="text-sm font-bold">
                  {previewLang === "ar"
                    ? "زربية بربرية تقليدية — الدفع عند الاستلام"
                    : "Tapis Berbère Artisanal — Paiement à la livraison"}
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="text-base font-extrabold" style={{ color: tokens.highlight }}>
                    199.000 DT
                  </span>
                  <span className="text-xs line-through opacity-60">249.000 DT</span>
                </div>
                <button
                  type="button"
                  className="w-full py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: tokens.primary,
                    color: tokens.primary_foreground,
                    borderRadius: THEME_RADII[tokens.radius ?? "md"],
                  }}
                >
                  {previewLang === "ar" ? "أضف إلى السلة" : "Ajouter au panier"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
