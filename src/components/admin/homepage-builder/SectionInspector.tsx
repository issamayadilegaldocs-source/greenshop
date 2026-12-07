import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  Monitor,
  MousePointerClick,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { publicCategoriesQuery } from "@/lib/catalog.functions";
import {
  categoryRow,
  deviceVisibility,
  fromTunisInput,
  isTailKey,
  ROW_SORTS,
  safeHref,
  toTunisInput,
  type DeviceVisibility,
} from "@/lib/home-config";
import { pickLocale, useI18n } from "@/lib/i18n";
import { uploadCatalogImage } from "@/lib/storage";
import { dbErrorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MediaPickerDialog } from "./MediaPickerDialog";
import {
  CustomGridEditor,
  FeaturedCategoriesEditor,
  FeatureSplitEditor,
  HeroExtrasEditor,
  NewArrivalsExtrasEditor,
  NewsletterEditor,
  TestimonialsEditor,
} from "./SectionContentEditors";
import {
  BUILTIN_BANNERS,
  getSectionMeta,
  type BuilderLang,
  type BuilderSection,
} from "./types";

type Entry = Record<string, string>;

/** Read raw slide/tile/banner entries from config without discarding newly added items that don't have an image yet. */
function readDraftEntries(config: Record<string, unknown>, key: string): Entry[] {
  const raw = config[key];
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const out: Entry = {};
      for (const [k, v] of Object.entries(item)) {
        if (typeof v === "string") out[k] = v;
      }
      return out;
    });
}

export function SectionInspector({
  section,
  previewLang,
  onPreviewLangChange,
  onChange,
  onDuplicate,
  onDelete,
}: {
  section: BuilderSection | null;
  previewLang: BuilderLang;
  onPreviewLangChange: (lang: BuilderLang) => void;
  onChange: (patch: Partial<BuilderSection>) => void;
  onDuplicate?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const { tr } = useI18n();
  const [tab, setTab] = useState<"content" | "display">("content");

  if (!section) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
          <MousePointerClick className="h-6 w-6" />
        </span>
        <h3 className="mt-4 text-sm font-semibold text-foreground">
          {tr("Cliquez sur un bloc du site", "انقر على أي قسم في الموقع")}
        </h3>
        <p className="mt-1.5 max-w-[240px] text-xs leading-relaxed text-muted-foreground">
          {tr(
            "Sélectionnez n'importe quelle section au centre pour modifier ses textes, ses images, sa catégorie ou sa visibilité en direct.",
            "اختر أي قسم في الوسط لتعديل نصوصه أو صوره أو فئته بشكل مباشر.",
          )}
        </p>
      </div>
    );
  }

  const key = section.section_key;
  const meta = getSectionMeta(key, tr);
  const hero = key === "hero_banner";
  const banner = key.startsWith("banner_");
  const productRow = key.startsWith("row_");
  const hasSubtitle =
    hero ||
    key === "newsletter" ||
    key === "best_sellers" ||
    key === "special_offers" ||
    key === "new_arrivals" ||
    key === "recently_viewed";
  const canDelete = isTailKey(key) && !BUILTIN_BANNERS.includes(key);

  const savedConfig = ((section.config ?? {}) as Record<string, unknown>) || {};
  const slides = readDraftEntries(savedConfig, "slides");
  const tiles = readDraftEntries(savedConfig, "tiles");
  const items = readDraftEntries(savedConfig, "items");
  const row = categoryRow(section.config);
  const device = deviceVisibility(savedConfig);
  const visibleFrom = toTunisInput(savedConfig["visible_from"]);
  const visibleUntil = toTunisInput(savedConfig["visible_until"]);

  const patchConfig = (nextFields: Record<string, unknown>) => {
    onChange({
      config: {
        ...savedConfig,
        ...nextFields,
      } as NonNullable<BuilderSection["config"]>,
    });
  };

  return (
    <div className="flex h-full flex-col">
      {/* Inspector Header */}
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
              {meta.pinned
                ? tr("Haut de page fixe", "أعلى الصفحة ثابت")
                : productRow
                  ? tr("Rangée produits", "صف منتجات")
                  : banner
                    ? tr("Bannière", "لافتة")
                    : tr("Bloc boutique", "قسم المتجر")}
            </span>
            <h2 className="mt-1 truncate text-sm font-bold text-foreground">{meta.label}</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{meta.desc}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canDelete && onDuplicate && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                onClick={onDuplicate}
                title={tr("Dupliquer ce bloc", "تكرار هذا القسم")}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            )}
            {canDelete && onDelete && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={onDelete}
                title={tr("Supprimer ce bloc", "حذف هذا القسم")}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Quick visible switch */}
        <div className="mt-3 flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-medium">
            {section.is_enabled ? (
              <Eye className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
            )}
            <span>
              {section.is_enabled
                ? tr("Visible sur la boutique", "ظاهر على الموقع")
                : tr("Masqué sur la boutique", "مخفي على الموقع")}
            </span>
          </div>
          <Switch
            checked={section.is_enabled}
            onCheckedChange={(is_enabled) => onChange({ is_enabled })}
          />
        </div>

        {/* Inspector Sub-tabs */}
        <div className="mt-3 grid grid-cols-2 rounded-lg border bg-muted/40 p-0.5">
          <button
            type="button"
            onClick={() => setTab("content")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition",
              tab === "content"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {tr("Contenu", "المحتوى")}
          </button>
          <button
            type="button"
            onClick={() => setTab("display")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition",
              tab === "display"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {tr("Affichage", "العرض")}
          </button>
        </div>
      </div>

      {/* Inspector Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {tab === "content" ? (
          <>
            {/* Language Toggle synced with Canvas */}
            <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {tr("Textes du bloc", "نصوص القسم")}
                </span>
                <div className="flex rounded-md border bg-background p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => onPreviewLangChange("fr")}
                    className={cn(
                      "rounded px-2 py-0.5 transition",
                      previewLang === "fr"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Français
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewLangChange("ar")}
                    className={cn(
                      "rounded px-2 py-0.5 transition",
                      previewLang === "ar"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    العربية
                  </button>
                </div>
              </div>

              {previewLang === "fr" ? (
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">{tr("Titre affiché (FR)", "العنوان (فرنسية)")}</Label>
                    <Input
                      value={section.title_fr}
                      maxLength={200}
                      onChange={(e) => onChange({ title_fr: e.target.value })}
                      placeholder={tr("Ex. Nos meilleures ventes", "العنوان")}
                      className="h-9 bg-background text-sm"
                    />
                  </div>
                  {hasSubtitle && (
                    <div className="space-y-1">
                      <Label className="text-xs">
                        {tr("Sous-titre (FR)", "العنوان الفرعي (فرنسية)")}
                      </Label>
                      <Input
                        value={section.subtitle_fr ?? ""}
                        maxLength={200}
                        onChange={(e) => onChange({ subtitle_fr: e.target.value || null })}
                        placeholder={tr("Courte phrase d'accroche…", "وصف قصير…")}
                        className="h-9 bg-background text-sm"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5" dir="rtl">
                  <div className="space-y-1">
                    <Label className="text-xs">{tr("Titre affiché (AR)", "العنوان (عربية)")}</Label>
                    <Input
                      dir="rtl"
                      value={section.title_ar}
                      maxLength={200}
                      onChange={(e) => onChange({ title_ar: e.target.value })}
                      placeholder="العنوان بالعربية"
                      className="h-9 bg-background text-sm"
                    />
                  </div>
                  {hasSubtitle && (
                    <div className="space-y-1">
                      <Label className="text-xs">
                        {tr("Sous-titre (AR)", "العنوان الفرعي (عربية)")}
                      </Label>
                      <Input
                        dir="rtl"
                        value={section.subtitle_ar ?? ""}
                        maxLength={200}
                        onChange={(e) => onChange({ subtitle_ar: e.target.value || null })}
                        placeholder="وصف قصير بالعربية…"
                        className="h-9 bg-background text-sm"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Product Row Settings */}
            {productRow && (
              <ProductRowInspector
                value={row}
                onChange={(nextRow) => patchConfig(nextRow)}
              />
            )}

            {/* Featured Categories: full cards, brands & trending editor */}
            {key === "featured_categories" && (
              <FeaturedCategoriesEditor
                config={section.config}
                previewLang={previewLang}
                patchConfig={patchConfig}
              />
            )}

            {/* Custom Visual Grid (grid_*) */}
            {key.startsWith("grid_") && (
              <CustomGridEditor
                config={section.config}
                previewLang={previewLang}
                patchConfig={patchConfig}
              />
            )}

            {/* Custom Split Image + Text + CTA (feature_*) */}
            {key.startsWith("feature_") && (
              <FeatureSplitEditor
                config={section.config}
                previewLang={previewLang}
                patchConfig={patchConfig}
              />
            )}

            {/* Testimonials & 3 Steps */}
            {key === "testimonials" && (
              <TestimonialsEditor
                config={section.config}
                previewLang={previewLang}
                patchConfig={patchConfig}
              />
            )}

            {/* Newsletter */}
            {key === "newsletter" && (
              <NewsletterEditor
                config={section.config}
                previewLang={previewLang}
                patchConfig={patchConfig}
              />
            )}

            {/* New Arrivals 3D showcase + limit */}
            {key === "new_arrivals" && (
              <NewArrivalsExtrasEditor
                config={section.config}
                previewLang={previewLang}
                patchConfig={patchConfig}
              />
            )}

            {/* Hero Slides, Tiles & Perks */}
            {hero && (
              <div className="space-y-5">
                <VisualEntryList
                  label={tr("Diapositives du grand carrousel", "شرائح العارض الرئيسي")}
                  hint={tr(
                    "Laissez vide pour garder les diapositives par défaut.",
                    "اتركه فارغاً للإبقاء على الشرائح الافتراضية.",
                  )}
                  max={6}
                  withText
                  previewLang={previewLang}
                  value={slides}
                  onChange={(nextSlides) => patchConfig({ slides: nextSlides })}
                />
                <VisualEntryList
                  label={tr("Les 2 tuiles à droite", "المربعان الجانبيان")}
                  hint={tr(
                    "Laissez vide pour garder les 2 tuiles par défaut (Nouveautés & Soldes).",
                    "اتركه فارغاً للإبقاء على المربعين الافتراضيين.",
                  )}
                  max={2}
                  previewLang={previewLang}
                  value={tiles}
                  onChange={(nextTiles) => patchConfig({ tiles: nextTiles })}
                />
                <HeroExtrasEditor
                  config={section.config}
                  previewLang={previewLang}
                  patchConfig={patchConfig}
                />
              </div>
            )}

            {/* Banner Images */}
            {(banner || key === "new_arrivals") && (
              <VisualEntryList
                label={tr("Images de la bannière", "صور اللافتة")}
                hint={
                  BUILTIN_BANNERS.includes(key) || key === "new_arrivals"
                    ? tr(
                        "Ajoutez 1 à 4 images pour remplacer les visuels par défaut.",
                        "أضف من 1 إلى 4 صور لاستبدال الصور الافتراضية.",
                      )
                    : tr(
                        "Ajoutez 1 image (pleine largeur) ou 2 à 4 images (en grille).",
                        "أضف صورة واحدة (عرض كامل) أو 2 إلى 4 صور (في شبكة).",
                      )
                }
                max={4}
                previewLang={previewLang}
                value={items}
                onChange={(nextItems) => patchConfig({ items: nextItems })}
              />
            )}
          </>
        ) : (
          /* Display & Scheduling Tab */
          <div className="space-y-5">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">
                {tr("Afficher sur quels appareils ?", "على أي أجهزة يظهر هذا القسم؟")}
              </Label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["all", tr("Tous", "الكل"), Sparkles],
                    ["desktop", tr("PC", "حاسوب"), Monitor],
                    ["mobile", tr("Mobile", "هاتف"), Smartphone],
                  ] as const
                ).map(([val, label, Icon]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => patchConfig({ device_visibility: val as DeviceVisibility })}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl border p-2.5 text-xs font-medium transition",
                      device === val
                        ? "border-primary bg-primary/10 text-primary"
                        : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Calendar className="h-3.5 w-3.5 text-primary" />
                {tr("Programmation (optionnel)", "جدولة الظهور (اختياري)")}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {tr(
                  "Idéal pour une campagne Ramadan, Aïd ou Black Friday qui s'affiche et se retire automatiquement.",
                  "مثالي لحملات رمضان أو العيد لتظهر وتختفي تلقائياً.",
                )}
              </p>
              <div className="space-y-2">
                <label className="block space-y-1 text-xs">
                  <span className="text-muted-foreground">
                    {tr("Afficher à partir du", "يظهر ابتداءً من")}
                  </span>
                  <Input
                    type="datetime-local"
                    value={visibleFrom}
                    onChange={(e) =>
                      patchConfig({ visible_from: fromTunisInput(e.target.value) })
                    }
                    className="h-9 bg-background text-xs"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-muted-foreground">
                    {tr("Masquer automatiquement le", "يختفي تلقائياً في")}
                  </span>
                  <Input
                    type="datetime-local"
                    value={visibleUntil}
                    onChange={(e) =>
                      patchConfig({ visible_until: fromTunisInput(e.target.value) })
                    }
                    className="h-9 bg-background text-xs"
                  />
                </label>
                {(visibleFrom || visibleUntil) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => patchConfig({ visible_from: "", visible_until: "" })}
                  >
                    {tr("Effacer les dates", "مسح التواريخ")}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ProductRowInspector({
  value,
  onChange,
}: {
  value: ReturnType<typeof categoryRow>;
  onChange: (v: ReturnType<typeof categoryRow>) => void;
}) {
  const { tr, locale } = useI18n();
  const { data: categories = [] } = useQuery(publicCategoriesQuery());
  const sorts: Record<(typeof ROW_SORTS)[number], string> = {
    new: tr("Nouveautés", "الأحدث"),
    popular: tr("Populaires", "الأكثر رواجاً"),
    price_asc: tr("Prix croissant", "الأرخص أولاً"),
    relevance: tr("Pertinence", "الصلة"),
  };

  return (
    <div className="space-y-4 rounded-xl border bg-muted/20 p-3">
      <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {tr("Quels produits afficher ?", "ما هي المنتجات المعروضة؟")}
      </span>

      <div className="space-y-1.5">
        <Label className="text-xs">{tr("Catégorie source", "القسم")}</Label>
        <select
          className="h-9 w-full rounded-md border bg-background px-2.5 text-xs font-medium"
          value={value.slug}
          onChange={(e) => onChange({ ...value, slug: e.target.value })}
        >
          <option value="">{tr("Toutes les catégories", "جميع الأقسام")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {pickLocale(c, "name", locale)}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">{tr("Ordre d'affichage", "ترتيب المنتجات")}</Label>
        <div className="grid grid-cols-2 gap-1.5">
          {ROW_SORTS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChange({ ...value, sort: s })}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition",
                value.sort === s
                  ? "border-primary bg-primary/10 text-primary"
                  : "bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {sorts[s]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2">
        <div>
          <p className="text-xs font-medium">{tr("Promotions uniquement", "العروض فقط")}</p>
          <p className="text-[11px] text-muted-foreground">
            {tr("Affiche seulement les articles en solde", "يعرض المنتجات المخفضة فقط")}
          </p>
        </div>
        <Switch
          checked={value.sale}
          onCheckedChange={(sale) => onChange({ ...value, sale })}
        />
      </div>
    </div>
  );
}

function VisualEntryList({
  label,
  hint,
  max,
  withText = false,
  previewLang,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  max: number;
  withText?: boolean;
  previewLang: BuilderLang;
  value: Entry[];
  onChange: (next: Entry[]) => void;
}) {
  const { tr, locale } = useI18n();
  const { data: categories = [] } = useQuery(publicCategoriesQuery());
  const [pickerTarget, setPickerTarget] = useState<
    { mode: "edit"; index: number; field: "image_fr" | "image_ar" } | { mode: "add" } | null
  >(null);

  const patch = (i: number, change: Entry) => {
    const next: Entry[] = value.map((e, j) =>
      j === i
        ? {
            ...e,
            ...change,
            link:
              change["link"] !== undefined
                ? safeHref(change["link"], change["link"])
                : (e["link"] ?? "/shop"),
          }
        : e,
    );
    onChange(next);
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= value.length) return;
    const copy = [...value];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item!);
    onChange(copy);
  };

  const imgField: "image_fr" | "image_ar" = previewLang === "ar" ? "image_ar" : "image_fr";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-foreground">{label}</p>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
          {value.length}/{max}
        </span>
      </div>

      {value.map((entry, i) => {
        const displayImg =
          previewLang === "ar"
            ? entry["image_ar"] || entry["image_fr"] || ""
            : entry["image_fr"] || "";

        return (
          <div key={i} className="space-y-3 rounded-xl border bg-card p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                {tr(`Visuel #${i + 1}`, `صورة #${i + 1}`)}
              </span>
              <div className="flex items-center gap-0.5">
                {value.length > 1 && (
                  <>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={i === 0}
                      onClick={() => moveItem(i, i - 1)}
                    >
                      <ArrowUp className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={i === value.length - 1}
                      onClick={() => moveItem(i, i + 1)}
                    >
                      <ArrowDown className="h-3 w-3" />
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6 text-destructive hover:bg-destructive/10"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            </div>

            {/* Visual Drag & Drop Image Upload Zone */}
            <ImageDropZone
              url={displayImg}
              onChange={(url) => {
                // Always ensure image_fr is populated if empty so validation passes cleanly
                if (imgField === "image_ar" && !entry["image_fr"]) {
                  patch(i, { image_fr: url, image_ar: url });
                } else {
                  patch(i, { [imgField]: url });
                }
              }}
              onOpenLibrary={() => setPickerTarget({ mode: "edit", index: i, field: imgField })}
            />

            {/* Click destination link */}
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Link2 className="h-3 w-3" />
                {tr("Où mène le clic ?", "أين يذهب الزائر عند النقر؟")}
              </Label>
              <select
                className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                value=""
                onChange={(e) => {
                  if (e.target.value) patch(i, { link: e.target.value });
                }}
              >
                <option value="" disabled>
                  {tr("Choisir une destination rapide…", "اختر وجهة سريعة…")}
                </option>
                <option value="/shop">{tr("Toute la boutique", "كل المتجر")}</option>
                <option value="/shop?sale=true">{tr("Toutes les promos", "جميع العروض")}</option>
                <option value="/shop?sort=new">{tr("Nouveautés", "وصل حديثاً")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={`/shop?c=${encodeURIComponent(c.slug)}`}>
                    {tr("Catégorie : ", "قسم: ")}
                    {pickLocale(c, "name", locale)}
                  </option>
                ))}
              </select>
              <Input
                value={entry["link"] ?? ""}
                onChange={(e) => patch(i, { link: e.target.value })}
                placeholder="/shop?c=femme"
                className="h-8 font-mono text-[11px]"
              />
            </div>

            {/* Text fields for the active preview language */}
            <div className="space-y-2" dir={previewLang === "ar" ? "rtl" : "ltr"}>
              <Input
                value={entry[previewLang === "ar" ? "title_ar" : "title_fr"] ?? ""}
                maxLength={200}
                onChange={(e) =>
                  patch(i, {
                    [previewLang === "ar" ? "title_ar" : "title_fr"]: e.target.value,
                    ...(previewLang === "fr" && !entry["alt_fr"]
                      ? { alt_fr: e.target.value }
                      : {}),
                  })
                }
                placeholder={
                  previewLang === "ar" ? "العنوان (عربية)" : tr("Titre sur l'image (FR)", "العنوان")
                }
                className="h-8 text-xs"
              />
              {withText && (
                <>
                  <Input
                    value={entry[previewLang === "ar" ? "eyebrow_ar" : "eyebrow_fr"] ?? ""}
                    maxLength={200}
                    onChange={(e) =>
                      patch(i, {
                        [previewLang === "ar" ? "eyebrow_ar" : "eyebrow_fr"]: e.target.value,
                      })
                    }
                    placeholder={
                      previewLang === "ar"
                        ? "عنوان صغير (عربية)"
                        : tr("Badge / Surtitre (FR)", "عنوان صغير")
                    }
                    className="h-8 text-xs"
                  />
                  <Input
                    value={entry[previewLang === "ar" ? "subtitle_ar" : "subtitle_fr"] ?? ""}
                    maxLength={200}
                    onChange={(e) =>
                      patch(i, {
                        [previewLang === "ar" ? "subtitle_ar" : "subtitle_fr"]: e.target.value,
                      })
                    }
                    placeholder={
                      previewLang === "ar"
                        ? "الوصف (عربية)"
                        : tr("Sous-titre (FR)", "الوصف")
                    }
                    className="h-8 text-xs"
                  />
                  <Input
                    value={entry[previewLang === "ar" ? "cta_ar" : "cta_fr"] ?? ""}
                    maxLength={200}
                    onChange={(e) =>
                      patch(i, {
                        [previewLang === "ar" ? "cta_ar" : "cta_fr"]: e.target.value,
                      })
                    }
                    placeholder={
                      previewLang === "ar"
                        ? "نص الزر (عربية)"
                        : tr("Texte du bouton (ex. Découvrir)", "نص الزر")
                    }
                    className="h-8 text-xs"
                  />
                </>
              )}
            </div>
          </div>
        );
      })}

      {value.length < max && (
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 border-dashed text-xs"
            onClick={() =>
              onChange([
                ...value,
                {
                  image_fr: "",
                  image_ar: "",
                  link: "/shop",
                  title_fr: "",
                  title_ar: "",
                  alt_fr: "Bannière",
                  alt_ar: "لافتة",
                },
              ])
            }
          >
            <Plus className="h-3.5 w-3.5" />
            {tr("Ajouter une image", "إضافة صورة")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1.5 text-xs"
            onClick={() => setPickerTarget({ mode: "add" })}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {tr("Depuis médiathèque", "من المكتبة")}
          </Button>
        </div>
      )}

      <MediaPickerDialog
        open={pickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null);
        }}
        onSelect={(url) => {
          if (!pickerTarget) return;
          if (pickerTarget.mode === "add") {
            onChange([
              ...value,
              {
                image_fr: url,
                image_ar: "",
                link: "/shop",
                title_fr: "",
                title_ar: "",
                alt_fr: "Bannière",
                alt_ar: "لافتة",
              },
            ]);
          } else {
            const entry = value[pickerTarget.index];
            if (pickerTarget.field === "image_ar" && !entry?.["image_fr"]) {
              patch(pickerTarget.index, { image_fr: url, image_ar: url });
            } else {
              patch(pickerTarget.index, { [pickerTarget.field]: url });
            }
          }
          setPickerTarget(null);
        }}
      />
    </div>
  );
}

function ImageDropZone({
  url,
  onChange,
  onOpenLibrary,
}: {
  url: string;
  onChange: (url: string) => void;
  onOpenLibrary: () => void;
}) {
  const { tr } = useI18n();
  const [draggingFile, setDraggingFile] = useState(false);

  const upload = useMutation({
    mutationFn: (file: File) => uploadCatalogImage(file, "home"),
    onSuccess: (res) => {
      toast.success(tr("Image téléversée", "تم رفع الصورة"));
      onChange(res.url);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(tr("Veuillez déposer une image (JPG, PNG, WebP)", "الرجاء اختيار صورة"));
      return;
    }
    upload.mutate(file);
  }

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDraggingFile(true);
        }
      }}
      onDragLeave={() => setDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingFile(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        "relative overflow-hidden rounded-xl border-2 border-dashed transition",
        draggingFile
          ? "border-primary bg-primary/10"
          : "border-border bg-muted/30 hover:border-primary/50",
      )}
    >
      {url ? (
        <div className="group relative aspect-[16/9] w-full bg-muted">
          <img src={url} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition group-hover:opacity-100">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black shadow-xs hover:bg-neutral-100">
              <Upload className="h-3 w-3" />
              {tr("Changer", "تغيير")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="sr-only"
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex items-center gap-1 rounded-lg bg-black/80 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-black"
            >
              <FolderOpen className="h-3 w-3" />
              {tr("Médiathèque", "المكتبة")}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 px-3 py-5 text-center">
          {upload.isPending ? (
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          ) : (
            <ImagePlus className="h-6 w-6 text-muted-foreground" />
          )}
          <p className="text-[11px] font-medium text-muted-foreground">
            {tr("Glissez une image ici ou choisissez", "اسحب صورة هنا أو اختر")}
          </p>
          <div className="flex flex-wrap justify-center gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border bg-background px-2.5 py-1 text-[11px] font-semibold hover:bg-accent">
              <Upload className="h-3 w-3" />
              {tr("Importer", "رفع")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="sr-only"
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex items-center gap-1 rounded-md border bg-background px-2.5 py-1 text-[11px] font-semibold hover:bg-accent"
            >
              <FolderOpen className="h-3 w-3" />
              {tr("Médiathèque", "المكتبة")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
