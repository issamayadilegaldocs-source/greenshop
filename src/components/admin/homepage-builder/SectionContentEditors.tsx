import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Download,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { publicCategoriesQuery } from "@/lib/catalog.functions";
import {
  customGridConfig,
  featureBlockConfig,
  featuredCategoriesConfig,
  heroExtrasConfig,
  newsletterConfig,
  productSectionExtras,
  safeHref,
  testimonialsConfig,
  type HomeCategoryCard,
  type HomePerk,
  type HomeReview,
  type HomeStep,
} from "@/lib/home-config";
import { pickLocale, useI18n } from "@/lib/i18n";
import { uploadCatalogImage } from "@/lib/storage";
import { dbErrorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MediaPickerDialog } from "./MediaPickerDialog";
import type { BuilderLang } from "./types";

type PatchConfig = (fields: Record<string, unknown>) => void;

/** Compact drag-and-drop + Media Library image selector reused across all card editors. */
export function CompactImagePicker({
  url,
  onChange,
}: {
  url: string;
  onChange: (url: string) => void;
}) {
  const { tr } = useI18n();
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const upload = useMutation({
    mutationFn: (file: File) => uploadCatalogImage(file, "home"),
    onSuccess: (res) => {
      toast.success(tr("Image importée", "تم رفع الصورة"));
      onChange(res.url);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    upload.mutate(file);
  }

  return (
    <>
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex items-center gap-2.5 rounded-lg border-2 border-dashed p-2 transition",
          dragOver ? "border-primary bg-primary/10" : "border-border bg-muted/20",
        )}
      >
        <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
          {upload.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : url ? (
            <img src={url} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImagePlus className="h-5 w-5 text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-1 flex-wrap gap-1.5">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border bg-background px-2 py-1 text-[11px] font-semibold hover:bg-accent">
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
            onClick={() => setLibraryOpen(true)}
            className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-[11px] font-semibold hover:bg-accent"
          >
            <FolderOpen className="h-3 w-3" />
            {tr("Médiathèque", "المكتبة")}
          </button>
          {url && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="inline-flex items-center rounded-md px-1.5 py-1 text-[11px] text-muted-foreground hover:text-destructive"
              title={tr("Retirer l'image", "إزالة الصورة")}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
      <MediaPickerDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        onSelect={(picked) => onChange(picked)}
      />
    </>
  );
}

/** Shared editor for a list of visual category/collection cards (image, title FR/AR, subtitle, link). */
function CategoryCardsEditor({
  cards,
  previewLang,
  showSubtitle = false,
  onChange,
  onImportCurrent,
}: {
  cards: HomeCategoryCard[];
  previewLang: BuilderLang;
  showSubtitle?: boolean;
  onChange: (next: HomeCategoryCard[]) => void;
  onImportCurrent?: () => void;
}) {
  const { tr, locale } = useI18n();
  const { data: categories = [] } = useQuery(publicCategoriesQuery());

  const patch = (i: number, change: Partial<HomeCategoryCard>) => {
    onChange(
      cards.map((c, j) =>
        j === i
          ? {
              ...c,
              ...change,
              link:
                change.link !== undefined ? safeHref(change.link, change.link) : c.link,
            }
          : c,
      ),
    );
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= cards.length) return;
    const copy = [...cards];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item!);
    onChange(copy);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-foreground">
          {tr("Cartes visuelles", "البطاقات المرئية")} ({cards.length})
        </span>
        {onImportCurrent && cards.length === 0 && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={onImportCurrent}
          >
            <Download className="h-3 w-3" />
            {tr("Importer les catégories", "استيراد الأقسام")}
          </Button>
        )}
      </div>

      {cards.length === 0 && (
        <p className="rounded-lg border border-dashed bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
          {tr(
            "Actuellement en mode automatique (affiche les catégories du catalogue). Cliquez sur « Importer les catégories » ou « Ajouter une carte » pour personnaliser chaque photo, titre et lien !",
            "حالياً في الوضع التلقائي. اضغط «استيراد الأقسام» أو «إضافة بطاقة» لتخصيص كل صورة وعنوان ورابط.",
          )}
        </p>
      )}

      {cards.map((card, i) => (
        <div key={i} className="space-y-2 rounded-xl border bg-card p-2.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">
              {tr(`Carte #${i + 1}`, `بطاقة #${i + 1}`)}
            </span>
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                disabled={i === cards.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6 text-destructive hover:bg-destructive/10"
                onClick={() => onChange(cards.filter((_, j) => j !== i))}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>

          <CompactImagePicker
            url={card.image}
            onChange={(url) => patch(i, { image: url })}
          />

          <div className="space-y-1.5" dir={previewLang === "ar" ? "rtl" : "ltr"}>
            <Input
              value={previewLang === "ar" ? card.title_ar : card.title_fr}
              maxLength={120}
              onChange={(e) =>
                patch(
                  i,
                  previewLang === "ar"
                    ? { title_ar: e.target.value }
                    : { title_fr: e.target.value },
                )
              }
              placeholder={
                previewLang === "ar" ? "اسم القسم / البطاقة" : tr("Nom de la carte (FR)", "الاسم")
              }
              className="h-8 text-xs"
            />
            {showSubtitle && (
              <Input
                value={previewLang === "ar" ? card.subtitle_ar : card.subtitle_fr}
                maxLength={160}
                onChange={(e) =>
                  patch(
                    i,
                    previewLang === "ar"
                      ? { subtitle_ar: e.target.value }
                      : { subtitle_fr: e.target.value },
                  )
                }
                placeholder={
                  previewLang === "ar" ? "وصف قصير (اختياري)" : tr("Sous-titre (optionnel)", "وصف")
                }
                className="h-8 text-xs"
              />
            )}
          </div>

          <div className="space-y-1">
            <select
              className="h-8 w-full rounded-md border bg-background px-2 text-xs"
              value=""
              onChange={(e) => {
                if (e.target.value) patch(i, { link: e.target.value });
              }}
            >
              <option value="" disabled>
                {tr("Lier à une catégorie ou page…", "ربط بقسم أو صفحة…")}
              </option>
              <option value="/shop">{tr("Toute la boutique", "كل المتجر")}</option>
              <option value="/shop?sale=true">{tr("Promotions", "التخفيضات")}</option>
              {categories.map((c) => (
                <option key={c.id} value={`/shop?c=${encodeURIComponent(c.slug)}`}>
                  {pickLocale(c, "name", locale)}
                </option>
              ))}
            </select>
            <div className="relative">
              <Link2 className="pointer-events-none absolute start-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={card.link}
                onChange={(e) => patch(i, { link: e.target.value })}
                placeholder="/shop?c=robes"
                className="h-7 ps-6 font-mono text-[11px]"
              />
            </div>
          </div>
        </div>
      ))}

      {cards.length < 12 && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full gap-1.5 border-dashed text-xs"
          onClick={() =>
            onChange([
              ...cards,
              {
                image: "",
                title_fr: `Catégorie ${cards.length + 1}`,
                title_ar: `قسم ${cards.length + 1}`,
                subtitle_fr: "",
                subtitle_ar: "",
                link: "/shop",
              },
            ])
          }
        >
          <Plus className="h-3.5 w-3.5" />
          {tr("Ajouter une carte", "إضافة بطاقة")}
        </Button>
      )}
    </div>
  );
}

/** Full inspector for `featured_categories`: custom category cards, columns, brands strip, trending row. */
export function FeaturedCategoriesEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr } = useI18n();
  const { data: categories = [] } = useQuery(publicCategoriesQuery());
  const fc = featuredCategoriesConfig(config);
  const [newBrand, setNewBrand] = useState("");

  function importCurrentCategories() {
    const roots = categories.filter((c) => !c.parent_id);
    const firstRoot = roots.find((c) => c.slug === "femme") ?? roots[0];
    const children = firstRoot
      ? categories.filter((c) => c.parent_id === firstRoot.id).slice(0, 6)
      : [];
    const source = children.length ? children : roots.slice(0, 6);
    const imported: HomeCategoryCard[] = source.map((c) => ({
      image: c.image_url ?? "",
      title_fr: c.name_fr,
      title_ar: c.name_ar ?? c.name_fr,
      subtitle_fr: "",
      subtitle_ar: "",
      link: `/shop?c=${encodeURIComponent(c.slug)}`,
    }));
    patchConfig({ cards: imported });
    toast.success(
      tr(
        `${imported.length} catégories importées ! Vous pouvez maintenant modifier chaque image et titre.`,
        `تم استيراد ${imported.length} أقسام! يمكنك الآن تعديل كل صورة وعنوان.`,
      ),
    );
  }

  return (
    <div className="space-y-4">
      {/* Category Cards Section */}
      <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Grille des catégories", "شبكة الأقسام")}
          </span>
          {fc.cards.length > 0 && (
            <button
              type="button"
              onClick={() => patchConfig({ cards: [] })}
              className="text-[11px] text-muted-foreground underline hover:text-foreground"
            >
              {tr("Revenir en auto", "العودة للتلقائي")}
            </button>
          )}
        </div>

        {fc.cards.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs">{tr("Colonnes (PC)", "الأعمدة")}</Label>
            <div className="flex gap-1">
              {([3, 4, 6] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => patchConfig({ columns: col })}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-semibold transition",
                    fc.columns === col
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {col}
                </button>
              ))}
            </div>
          </div>
        )}

        <CategoryCardsEditor
          cards={fc.cards}
          previewLang={previewLang}
          onChange={(cards) => patchConfig({ cards })}
          onImportCurrent={importCurrentCategories}
        />
      </div>

      {/* Brands Strip Section */}
      <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Bande des marques", "شريط العلامات")}
          </span>
          <Switch
            checked={fc.show_brands}
            onCheckedChange={(show_brands) => patchConfig({ show_brands })}
          />
        </div>
        {fc.show_brands && (
          <div className="space-y-2.5">
            <Input
              dir={previewLang === "ar" ? "rtl" : "ltr"}
              value={previewLang === "ar" ? fc.brands_title_ar : fc.brands_title_fr}
              onChange={(e) =>
                patchConfig(
                  previewLang === "ar"
                    ? { brands_title_ar: e.target.value }
                    : { brands_title_fr: e.target.value },
                )
              }
              placeholder={
                previewLang === "ar" ? "العلامات المميزة" : tr("Marques populaires", "العلامات المميزة")
              }
              className="h-8 bg-background text-xs"
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] text-muted-foreground">
                  {tr("Marques affichées (vide = auto)", "العلامات المعروضة (فارغ = تلقائي)")}
                </Label>
                {fc.custom_brands.length > 0 && (
                  <button
                    type="button"
                    onClick={() => patchConfig({ custom_brands: [] })}
                    className="text-[10px] underline"
                  >
                    {tr("Auto", "تلقائي")}
                  </button>
                )}
              </div>
              {fc.custom_brands.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {fc.custom_brands.map((b, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 text-[11px] font-semibold"
                    >
                      {b}
                      <button
                        type="button"
                        onClick={() =>
                          patchConfig({
                            custom_brands: fc.custom_brands.filter((_, j) => j !== i),
                          })
                        }
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-1.5">
                <Input
                  value={newBrand}
                  onChange={(e) => setNewBrand(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newBrand.trim()) {
                      e.preventDefault();
                      patchConfig({ custom_brands: [...fc.custom_brands, newBrand.trim()] });
                      setNewBrand("");
                    }
                  }}
                  placeholder={tr("Ajouter une marque…", "أضف علامة…")}
                  className="h-8 bg-background text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs"
                  onClick={() => {
                    if (!newBrand.trim()) return;
                    patchConfig({ custom_brands: [...fc.custom_brands, newBrand.trim()] });
                    setNewBrand("");
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Trending Row Toggle & Title */}
      <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Rangée Tendances", "صف الأكثر رواجاً")}
          </span>
          <Switch
            checked={fc.show_trending}
            onCheckedChange={(show_trending) => patchConfig({ show_trending })}
          />
        </div>
        {fc.show_trending && (
          <Input
            dir={previewLang === "ar" ? "rtl" : "ltr"}
            value={previewLang === "ar" ? fc.trending_title_ar : fc.trending_title_fr}
            onChange={(e) =>
              patchConfig(
                previewLang === "ar"
                  ? { trending_title_ar: e.target.value }
                  : { trending_title_fr: e.target.value },
              )
            }
            placeholder={
              previewLang === "ar" ? "الأكثر رواجاً الآن" : tr("Tendances du moment", "الأكثر رواجاً")
            }
            className="h-8 bg-background text-xs"
          />
        )}
      </div>
    </div>
  );
}

/** Full inspector for custom `grid_*` blocks. */
export function CustomGridEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr } = useI18n();
  const grid = customGridConfig(config);

  return (
    <div className="space-y-4 rounded-xl border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold">{tr("Colonnes", "الأعمدة")}</Label>
        <div className="flex gap-1">
          {([2, 3, 4, 6] as const).map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => patchConfig({ columns: col })}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-semibold transition",
                grid.columns === col
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground",
              )}
            >
              {col}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold">{tr("Format photo", "شكل الصور")}</Label>
        <div className="flex gap-1">
          {(
            [
              ["portrait", tr("Portrait", "عمودي")],
              ["square", tr("Carré", "مربع")],
              ["landscape", tr("Paysage", "أفقي")],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => patchConfig({ aspect: val })}
              className={cn(
                "rounded-md border px-2 py-1 text-[11px] font-semibold transition",
                grid.aspect === val
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <CategoryCardsEditor
        cards={grid.cards}
        previewLang={previewLang}
        showSubtitle
        onChange={(cards) => patchConfig({ cards })}
      />
    </div>
  );
}

/** Full inspector for `feature_*` split Image + Text + CTA blocks. */
export function FeatureSplitEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr, locale } = useI18n();
  const { data: categories = [] } = useQuery(publicCategoriesQuery());
  const feat = featureBlockConfig(config);
  const img = previewLang === "ar" ? feat.image_ar || feat.image_fr : feat.image_fr;

  return (
    <div className="space-y-4 rounded-xl border bg-muted/20 p-3">
      <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {tr("Visuel & Mise en page", "الصورة والتصميم")}
      </span>

      <CompactImagePicker
        url={img}
        onChange={(url) =>
          patchConfig(
            previewLang === "ar"
              ? { image_ar: url, ...(feat.image_fr ? {} : { image_fr: url }) }
              : { image_fr: url },
          )
        }
      />

      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            ["left", tr("Image à gauche", "الصورة يساراً")],
            ["right", tr("Image à droite", "الصورة يميناً")],
          ] as const
        ).map(([side, label]) => (
          <button
            key={side}
            type="button"
            onClick={() => patchConfig({ image_side: side })}
            className={cn(
              "rounded-lg border py-1.5 text-xs font-semibold transition",
              feat.image_side === side
                ? "border-primary bg-primary/10 text-primary"
                : "bg-background text-muted-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">{tr("Couleur de fond", "لون الخلفية")}</Label>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              ["white", tr("Blanc", "أبيض")],
              ["soft", tr("Gris", "رمادي")],
              ["dark", tr("Noir", "أسود")],
              ["accent", tr("Vert", "أخضر")],
            ] as const
          ).map(([theme, label]) => (
            <button
              key={theme}
              type="button"
              onClick={() => patchConfig({ theme })}
              className={cn(
                "rounded-lg border py-1.5 text-[11px] font-semibold transition",
                feat.theme === theme
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2" dir={previewLang === "ar" ? "rtl" : "ltr"}>
        <Input
          value={previewLang === "ar" ? feat.badge_ar : feat.badge_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar"
                ? { badge_ar: e.target.value }
                : { badge_fr: e.target.value },
            )
          }
          placeholder={tr("Surtitre / Badge", "عنوان صغير")}
          className="h-8 bg-background text-xs"
        />
        <textarea
          rows={3}
          value={previewLang === "ar" ? feat.body_ar : feat.body_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar"
                ? { body_ar: e.target.value }
                : { body_fr: e.target.value },
            )
          }
          placeholder={tr("Texte descriptif du bloc…", "نص وصفي للقسم…")}
          className="w-full rounded-md border bg-background p-2 text-xs focus:border-primary focus:outline-none"
        />
        <Input
          value={previewLang === "ar" ? feat.cta_ar : feat.cta_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar" ? { cta_ar: e.target.value } : { cta_fr: e.target.value },
            )
          }
          placeholder={tr("Texte du bouton (ex. Découvrir)", "نص الزر")}
          className="h-8 bg-background text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">{tr("Lien du bouton", "رابط الزر")}</Label>
        <select
          className="h-8 w-full rounded-md border bg-background px-2 text-xs"
          value=""
          onChange={(e) => {
            if (e.target.value) patchConfig({ link: e.target.value });
          }}
        >
          <option value="" disabled>
            {tr("Choisir une page…", "اختر صفحة…")}
          </option>
          <option value="/shop">{tr("Boutique", "المتجر")}</option>
          <option value="/shop?sale=true">{tr("Promotions", "العروض")}</option>
          {categories.map((c) => (
            <option key={c.id} value={`/shop?c=${encodeURIComponent(c.slug)}`}>
              {pickLocale(c, "name", locale)}
            </option>
          ))}
        </select>
        <Input
          value={feat.link}
          onChange={(e) => patchConfig({ link: e.target.value })}
          className="h-8 bg-background font-mono text-[11px]"
        />
      </div>
    </div>
  );
}

/** Extra controls for `hero_banner`: flash sale banner toggle + 4 editable reassurance pillars. */
export function HeroExtrasEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr } = useI18n();
  const extras = heroExtrasConfig(config);

  const defaultPerks: HomePerk[] = [
    {
      title_fr: "Paiement à la livraison",
      title_ar: "الدفع عند الاستلام",
      desc_fr: "Espèces au livreur (COD)",
      desc_ar: "نقداً عند استلام الطرد",
    },
    {
      title_fr: "Livraison 24–72h",
      title_ar: "توصيل 24–72 ساعة",
      desc_fr: "Partout sur les 24 gouvernorats",
      desc_ar: "لكامل الـ 24 ولاية",
    },
    {
      title_fr: "Échange & Retour faciles",
      title_ar: "إرجاع واستبدال سهل",
      desc_fr: "Sous 14 jours",
      desc_ar: "خلال 14 يوماً",
    },
    {
      title_fr: "Suivi colis en direct",
      title_ar: "تتبع مباشر للطرد",
      desc_fr: "Suivre ma commande →",
      desc_ar: "تتبع طلبي ←",
    },
  ];

  const perks: HomePerk[] = defaultPerks.map((d, i) => extras.perks[i] ?? d);

  const updatePerk = (i: number, change: Partial<HomePerk>) => {
    const next = perks.map((p, idx) => (idx === i ? { ...p, ...change } : p));
    patchConfig({ perks: next });
  };

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
      <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {tr("Bandeaux sous le carrousel", "الأشرطة أسفل العارض")}
      </span>

      <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2">
        <span className="text-xs font-medium">
          {tr("Bandeau Vente Flash", "شريط التخفيض السريع")}
        </span>
        <Switch
          checked={extras.show_flash_bar}
          onCheckedChange={(show_flash_bar) => patchConfig({ show_flash_bar })}
        />
      </div>

      <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2">
        <span className="text-xs font-medium">
          {tr("4 Piliers de réassurance", "شريط الضمانات الأربعة")}
        </span>
        <Switch
          checked={extras.show_perks}
          onCheckedChange={(show_perks) => patchConfig({ show_perks })}
        />
      </div>

      {extras.show_perks && (
        <div className="space-y-2 pt-1" dir={previewLang === "ar" ? "rtl" : "ltr"}>
          {perks.map((perk, i) => (
            <div key={i} className="space-y-1.5 rounded-lg border bg-card p-2">
              <span className="text-[10px] font-bold text-muted-foreground">
                {tr(`Pilier #${i + 1}`, `عنصر #${i + 1}`)}
              </span>
              <Input
                value={previewLang === "ar" ? perk.title_ar : perk.title_fr}
                onChange={(e) =>
                  updatePerk(
                    i,
                    previewLang === "ar"
                      ? { title_ar: e.target.value }
                      : { title_fr: e.target.value },
                  )
                }
                className="h-7 text-xs"
              />
              <Input
                value={previewLang === "ar" ? perk.desc_ar : perk.desc_fr}
                onChange={(e) =>
                  updatePerk(
                    i,
                    previewLang === "ar"
                      ? { desc_ar: e.target.value }
                      : { desc_fr: e.target.value },
                  )
                }
                className="h-7 text-[11px]"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Full inspector for `testimonials`: badge, editable reviews, and 3 how-it-works steps. */
export function TestimonialsEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr } = useI18n();
  const tc = testimonialsConfig(config);

  const defaultReviews: HomeReview[] = [
    {
      name: "Amira B. — Tunis",
      rating: 5,
      text_fr:
        "Commande reçue en 24h à Tunis, emballage soigné et paiement à la livraison très rassurant.",
      text_ar: "وصلت الطلبية في 24 ساعة بتونس، تغليف ممتاز والدفع عند الاستلام مريح جداً.",
    },
    {
      name: "Mehdi K. — Sousse",
      rating: 5,
      text_fr: "Excellente qualité et suivi clair de la commande du début à la fin.",
      text_ar: "جودة رائعة وتتبع واضح للطلبية من البداية إلى الاستلام.",
    },
    {
      name: "Ines M. — Sfax",
      rating: 5,
      text_fr: "Service client réactif et articles exactement conformes aux photos.",
      text_ar: "خدمة حرفاء سريعة ومنتجات مطابقة تماماً للصور.",
    },
  ];

  const defaultSteps: HomeStep[] = [
    {
      title_fr: "Choisissez vos options",
      title_ar: "اختر المواصفات",
      desc_fr: "Comparez les couleurs, tailles et caractéristiques disponibles.",
      desc_ar: "قارن الألوان والمقاسات والمواصفات المتوفرة.",
    },
    {
      title_fr: "Ajoutez vos articles",
      title_ar: "أضف منتجاتك",
      desc_fr: "Sélectionnez la quantité souhaitée, à l'unité.",
      desc_ar: "حدد الكمية التي تريدها بالقطعة.",
    },
    {
      title_fr: "Commandez sereinement",
      title_ar: "أكمل طلبك بسهولة",
      desc_fr: "Payez à la livraison, partout en Tunisie.",
      desc_ar: "ادفع عند الاستلام أينما كنت في تونس.",
    },
  ];

  const reviews = tc.reviews;
  const steps: HomeStep[] = defaultSteps.map((d, i) => tc.steps[i] ?? d);

  const updateReview = (i: number, change: Partial<HomeReview>) => {
    patchConfig({
      reviews: reviews.map((r, j) => (j === i ? { ...r, ...change } : r)),
    });
  };

  const updateStep = (i: number, change: Partial<HomeStep>) => {
    patchConfig({
      steps: steps.map((s, j) => (j === i ? { ...s, ...change } : s)),
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
        <Label className="text-xs font-semibold">
          {tr("Surtitre / Badge", "عنوان صغير")}
        </Label>
        <Input
          dir={previewLang === "ar" ? "rtl" : "ltr"}
          value={previewLang === "ar" ? tc.badge_ar : tc.badge_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar"
                ? { badge_ar: e.target.value }
                : { badge_fr: e.target.value },
            )
          }
          placeholder={tr("Confiance vérifiée", "ثقة مضمونة")}
          className="h-8 bg-background text-xs"
        />
      </div>

      {/* Reviews List */}
      <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold">{tr("Avis clients", "آراء الحرفاء")}</span>
          {reviews.length === 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 px-2 text-[11px]"
              onClick={() => patchConfig({ reviews: defaultReviews })}
            >
              <Download className="h-3 w-3" />
              {tr("Charger les 3 avis", "تحميل الآراء")}
            </Button>
          )}
        </div>

        {reviews.map((rev, i) => (
          <div key={i} className="space-y-2 rounded-lg border bg-card p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => updateReview(i, { rating: n })}
                    className={cn(
                      "transition",
                      n <= rev.rating ? "text-amber-500" : "text-muted-foreground/30",
                    )}
                  >
                    <Star className="h-3.5 w-3.5 fill-current" />
                  </button>
                ))}
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6 text-destructive"
                onClick={() =>
                  patchConfig({ reviews: reviews.filter((_, j) => j !== i) })
                }
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
            <Input
              value={rev.name}
              onChange={(e) => updateReview(i, { name: e.target.value })}
              placeholder={tr("Nom & Ville (ex. Amira — Tunis)", "الاسم والمدينة")}
              className="h-7 text-xs"
            />
            <textarea
              rows={2}
              dir={previewLang === "ar" ? "rtl" : "ltr"}
              value={previewLang === "ar" ? rev.text_ar : rev.text_fr}
              onChange={(e) =>
                updateReview(
                  i,
                  previewLang === "ar"
                    ? { text_ar: e.target.value }
                    : { text_fr: e.target.value },
                )
              }
              placeholder={tr("Texte de l'avis…", "نص التقييم…")}
              className="w-full rounded-md border bg-background p-2 text-xs focus:border-primary focus:outline-none"
            />
          </div>
        ))}

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full gap-1.5 border-dashed text-xs"
          onClick={() =>
            patchConfig({
              reviews: [
                ...reviews,
                {
                  name: "Client — Tunis",
                  rating: 5,
                  text_fr: "Super expérience, livraison rapide et produit conforme !",
                  text_ar: "تجربة رائعة وتوصيل سريع ومنتج مطابق للصورة!",
                },
              ],
            })
          }
        >
          <Plus className="h-3.5 w-3.5" />
          {tr("Ajouter un avis", "إضافة رأي")}
        </Button>
      </div>

      {/* 3 Steps */}
      <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold">
            {tr("Étapes « Comment commander »", "خطوات الطلب")}
          </span>
          <Switch
            checked={tc.show_steps}
            onCheckedChange={(show_steps) => patchConfig({ show_steps })}
          />
        </div>
        {tc.show_steps && (
          <div className="space-y-2" dir={previewLang === "ar" ? "rtl" : "ltr"}>
            {steps.map((st, i) => (
              <div key={i} className="space-y-1 rounded-lg border bg-card p-2">
                <span className="text-[10px] font-bold text-muted-foreground">0{i + 1}</span>
                <Input
                  value={previewLang === "ar" ? st.title_ar : st.title_fr}
                  onChange={(e) =>
                    updateStep(
                      i,
                      previewLang === "ar"
                        ? { title_ar: e.target.value }
                        : { title_fr: e.target.value },
                    )
                  }
                  className="h-7 text-xs"
                />
                <Input
                  value={previewLang === "ar" ? st.desc_ar : st.desc_fr}
                  onChange={(e) =>
                    updateStep(
                      i,
                      previewLang === "ar"
                        ? { desc_ar: e.target.value }
                        : { desc_fr: e.target.value },
                    )
                  }
                  className="h-7 text-[11px]"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Full inspector for `newsletter`: badge, placeholder, button label, visual theme. */
export function NewsletterEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr } = useI18n();
  const nc = newsletterConfig(config);

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
      <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {tr("Style & Libellés Newsletter", "تصميم ونصوص النشرة")}
      </span>

      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            ["soft", tr("Doux", "ناعم")],
            ["light", tr("Blanc", "أبيض")],
            ["dark", tr("Sombre", "داكن")],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            onClick={() => patchConfig({ theme: t })}
            className={cn(
              "rounded-lg border py-1.5 text-xs font-semibold transition",
              nc.theme === t
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-background text-muted-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-2" dir={previewLang === "ar" ? "rtl" : "ltr"}>
        <Input
          value={previewLang === "ar" ? nc.badge_ar : nc.badge_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar" ? { badge_ar: e.target.value } : { badge_fr: e.target.value },
            )
          }
          placeholder={tr("Surtitre (ex. Newsletter)", "العنوان الصغير")}
          className="h-8 bg-background text-xs"
        />
        <Input
          value={previewLang === "ar" ? nc.placeholder_ar : nc.placeholder_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar"
                ? { placeholder_ar: e.target.value }
                : { placeholder_fr: e.target.value },
            )
          }
          placeholder={tr("Texte champ e-mail", "نص حقل البريد")}
          className="h-8 bg-background text-xs"
        />
        <Input
          value={previewLang === "ar" ? nc.button_ar : nc.button_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar"
                ? { button_ar: e.target.value }
                : { button_fr: e.target.value },
            )
          }
          placeholder={tr("Texte du bouton (ex. S'inscrire)", "نص الزر")}
          className="h-8 bg-background text-xs"
        />
      </div>
    </div>
  );
}

/** Extra controls for `new_arrivals`: 3D Showcase toggle & title + max products. */
export function NewArrivalsExtrasEditor({
  config,
  previewLang,
  patchConfig,
}: {
  config: unknown;
  previewLang: BuilderLang;
  patchConfig: PatchConfig;
}) {
  const { tr } = useI18n();
  const extras = productSectionExtras(config);

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">
          {tr("Afficher la vitrine 3D", "إظهار العرض ثلاثي الأبعاد")}
        </span>
        <Switch
          checked={extras.show_showcase_3d}
          onCheckedChange={(show_showcase_3d) => patchConfig({ show_showcase_3d })}
        />
      </div>
      {extras.show_showcase_3d && (
        <Input
          dir={previewLang === "ar" ? "rtl" : "ltr"}
          value={previewLang === "ar" ? extras.showcase_title_ar : extras.showcase_title_fr}
          onChange={(e) =>
            patchConfig(
              previewLang === "ar"
                ? { showcase_title_ar: e.target.value }
                : { showcase_title_fr: e.target.value },
            )
          }
          placeholder={tr("Titre vitrine 3D (ex. Nouvelle collection)", "عنوان العرض")}
          className="h-8 bg-background text-xs"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs">{tr("Produits affichés", "عدد المنتجات")}</Label>
        <div className="flex gap-1">
          {[4, 8, 12].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => patchConfig({ limit: n })}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-semibold",
                extras.limit === n
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
