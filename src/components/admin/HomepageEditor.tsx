import { reorder } from "@/lib/reorder";
import { supabase } from "@/integrations/supabase/client";
import { deleteHomeDraft, fetchHomeDrafts, saveHomeDraft, withDrafts } from "@/lib/home-drafts";
import {
  deviceVisibility,
  fromTunisInput,
  toTunisInput,
  type DeviceVisibility,
} from "@/lib/home-config";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  ExternalLink,
  GripVertical,
  HelpCircle,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  Monitor,
  Plus,
  Redo2,
  Smartphone,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/admin/AdminShell";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { publicCategoriesQuery } from "@/lib/catalog.functions";
import {
  categoryRow,
  HOME_SECTION_TEMPLATES,
  homeImages,
  homeSlides,
  isTailKey,
  ROW_SORTS,
  safeHref,
  type HomeSectionTemplate,
} from "@/lib/home-config";
import { pickLocale, useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";
import {
  createHomepageSection,
  deleteHomepageSection,
  fetchHomepageSections,
  updateHomepageSection,
  type HomepageSectionPatch,
  type HomepageSectionRow,
} from "@/lib/rbac.functions";
import { uploadCatalogImage } from "@/lib/storage";

type Tr = (fr: string, ar: string) => string;
type Entry = Record<string, string>;

const SELECT = "h-9 w-full rounded-md border bg-background px-2 text-sm";
const BUILTIN = ["banner_tri", "banner_wide"];

const DRAG_TYPE = "application/x-home-block";

function sectionName(key: string, tr: Tr) {
  const names: Record<string, string> = {
    hero_banner: tr("Grand carrousel et tuiles (toujours en haut)", "العارض الرئيسي"),
    featured_categories: tr("Catégories", "الأقسام"),
    best_sellers: tr("Sélection phare", "الأكثر مبيعاً"),
    special_offers: tr("Offres spéciales", "عروض خاصة"),
    new_arrivals: tr("Nouveautés et bannières promo", "وصل حديثاً"),
    recently_viewed: tr("Récemment consultés", "شاهدتها مؤخراً"),
    testimonials: tr("Avis clients", "آراء الحرفاء"),
    newsletter: tr("Newsletter", "النشرة البريدية"),
    banner_tri: tr("Trois bannières", "ثلاث لافتات"),
    banner_wide: tr("Grande bannière", "لافتة عريضة"),
  };
  if (names[key]) return names[key];
  return key.startsWith("row_") ? tr("Rangée de produits", "صف منتجات") : tr("Bannière", "لافتة");
}

type HistoryEntry = {
  undo: () => Promise<unknown>;
  redo: () => Promise<unknown>;
};

export function HomepageCmsPanel({ initialFocusKey }: { initialFocusKey?: string | null } = {}) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "homepage-sections"], queryFn: fetchHomepageSections });
  const drafts = useQuery({ queryKey: ["admin", "homepage-drafts"], queryFn: fetchHomeDrafts });
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [splitPreview, setSplitPreview] = useState<"off" | "mobile" | "desktop">("off");
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  const preview = (lang: "fr" | "ar", mobile: boolean) =>
    window.open(
      `/?apercu=1&lang=${lang}`,
      `apercu-${lang}-${mobile}`,
      mobile ? "width=390,height=800" : "",
    );

  async function refresh(message: string) {
    toast.success(message);
    await qc.invalidateQueries({ queryKey: ["admin", "homepage-sections"] });
    await qc.invalidateQueries({ queryKey: ["admin", "homepage-drafts"] });
    qc.invalidateQueries({ queryKey: ["public", "homepage-sections"] });
    // The shop keeps a server copy of these sections; drop it so the change shows quickly.
    await purgeStorefrontCache({ data: { tags: ["home"] } }).catch(() => undefined);
  }

  const run = useMutation({
    mutationFn: (job: () => Promise<unknown>) => job(),
    onSuccess: () => refresh(tr("Page d'accueil mise à jour", "تم تحديث الصفحة الرئيسية")),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data || drafts.isLoading) return <Skeleton className="h-96 rounded-2xl" />;

  // The carousel is always drawn first, so it is pinned here too.
  const sections = [...q.data].sort(
    (a, b) =>
      Number(b.section_key === "hero_banner") - Number(a.section_key === "hero_banner") ||
      a.display_order - b.display_order,
  );
  const next = Math.max(0, ...sections.map((s) => s.display_order)) + 1;

  function recordAction(entry: HistoryEntry) {
    setUndoStack((s) => [...s.slice(-19), entry]);
    setRedoStack([]);
  }

  function handleUndo() {
    const last = undoStack[undoStack.length - 1];
    if (!last || run.isPending) return;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, last]);
    run.mutate(last.undo);
  }

  function handleRedo() {
    const nextEntry = redoStack[redoStack.length - 1];
    if (!nextEntry || run.isPending) return;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, nextEntry]);
    run.mutate(nextEntry.redo);
  }

  function move(from: number, to: number) {
    // The carousel stays first.
    if (from === to || [from, to].some((i) => sections[i]?.section_key === "hero_banner")) return;
    const prevOrders = sections.map((s) => ({ id: s.id, display_order: s.display_order }));
    const order = reorder(sections, from, to);
    const applyOrder = () =>
      Promise.all(
        order.map((s, i) =>
          s.display_order === i + 1 ? null : updateHomepageSection(s.id, { display_order: i + 1 }),
        ),
      );
    const revertOrder = () =>
      Promise.all(
        prevOrders.map((p) => updateHomepageSection(p.id, { display_order: p.display_order })),
      );
    recordAction({ undo: revertOrder, redo: applyOrder });
    run.mutate(applyOrder);
  }

  const add = (kind: "row" | "banner") =>
    run.mutate(() =>
      createHomepageSection({
        section_key: `${kind}_${crypto.randomUUID().slice(0, 8)}`,
        title_fr: kind === "row" ? "Nouvelle rangée" : "Nouvelle bannière",
        title_ar: kind === "row" ? "صف جديد" : "لافتة جديدة",
        display_order: next,
        // A new row stays hidden until it is configured; an empty banner draws nothing anyway.
        is_enabled: kind === "banner",
      }),
    );

  const addFromTemplate = (tpl: HomeSectionTemplate) => {
    setLibraryOpen(false);
    run.mutate(() =>
      createHomepageSection({
        section_key: `${tpl.kind}_${crypto.randomUUID().slice(0, 8)}`,
        title_fr: tpl.title_fr,
        title_ar: tpl.title_ar,
        display_order: next,
        is_enabled: true,
        config: tpl.config as HomepageSectionRow["config"],
      }),
    );
  };

  return (
    <div className="space-y-3">
      {/* Contextual help for non-technical users (F-49) */}
      <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs text-foreground">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          <strong>{tr("Guide rapide :", "دليل سريع:")}</strong>{" "}
          {tr(
            "1. Ajoutez un bloc prêt à l'emploi ou cliquez sur « Modifier » · 2. Glissez-déposez ou utilisez les flèches pour réordonner · 3. Prévisualisez FR & AR côte à côte avant de publier.",
            "1. أضف قسماً جاهزاً أو اضغط «تعديل» · 2. اسحب وأفلت لإعادة الترتيب · 3. عاين النسختين الفرنسية والعربية معاً قبل النشر.",
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={run.isPending} onClick={() => setLibraryOpen((v) => !v)}>
          <LayoutTemplate className="h-4 w-4" />{" "}
          {tr("Bibliothèque de sections", "مكتبة الأقسام الجاهزة")}
        </Button>
        <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => add("row")}>
          <Plus className="h-4 w-4" /> {tr("Rangée vide", "صف فارغ")}
        </Button>
        <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => add("banner")}>
          <ImagePlus className="h-4 w-4" /> {tr("Bannière", "لافتة")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={undoStack.length === 0 || run.isPending}
          onClick={handleUndo}
        >
          <Undo2 className="h-4 w-4" /> {tr("Annuler", "تراجع")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={redoStack.length === 0 || run.isPending}
          onClick={handleRedo}
        >
          <Redo2 className="h-4 w-4" /> {tr("Rétablir", "إعادة")}
        </Button>
        <Button
          size="sm"
          variant={splitPreview !== "off" ? "default" : "outline"}
          onClick={() => setSplitPreview((p) => (p === "off" ? "desktop" : "off"))}
        >
          <Columns2 className="h-4 w-4" />{" "}
          {tr("Aperçu FR / AR côte à côte", "معاينة فرنسية / عربية معاً")}
        </Button>
        {(["fr", "ar"] as const).flatMap((lang) =>
          [true, false].map((mobile) => (
            <Button
              key={`${lang}-${mobile}`}
              size="sm"
              variant="ghost"
              onClick={() => preview(lang, mobile)}
            >
              {lang.toUpperCase()} {mobile ? tr("mobile", "جوال") : tr("PC", "حاسوب")}
            </Button>
          )),
        )}
        <Button size="sm" variant="ghost" asChild>
          <a href="/" target="_blank" rel="noreferrer">
            <ExternalLink className="h-4 w-4" /> {tr("Boutique", "المتجر")}
          </a>
        </Button>
      </div>

      {/* Ready-made section library (F-49) */}
      {libraryOpen && (
        <div className="grid gap-2.5 rounded-xl border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {HOME_SECTION_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => addFromTemplate(tpl)}
              className="flex flex-col items-start gap-1 rounded-lg border bg-card p-3 text-start transition hover:border-primary hover:shadow-xs"
            >
              <span className="text-xs font-semibold text-foreground">
                {tr(tpl.label_fr, tpl.label_ar)}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {tr(tpl.desc_fr, tpl.desc_ar)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Side-by-side FR/AR + Mobile/Desktop live preview (F-49) */}
      {splitPreview !== "off" && (
        <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold">
              {tr("Aperçu en direct FR / AR (brouillons inclus)", "معاينة مباشرة فرنسية / عربية")}
            </span>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant={splitPreview === "mobile" ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setSplitPreview("mobile")}
              >
                <Smartphone className="me-1 h-3.5 w-3.5" /> {tr("Mobile (390 px)", "جوال")}
              </Button>
              <Button
                size="sm"
                variant={splitPreview === "desktop" ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setSplitPreview("desktop")}
              >
                <Monitor className="me-1 h-3.5 w-3.5" /> {tr("Ordinateur", "حاسوب")}
              </Button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {(["fr", "ar"] as const).map((lang) => (
              <div key={lang} className="space-y-1">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                  {lang === "fr" ? "Français (LTR)" : "العربية (RTL)"}
                </p>
                <div className="flex justify-center overflow-hidden rounded-lg border bg-white">
                  <iframe
                    title={`preview-${lang}`}
                    src={`/?apercu=1&lang=${lang}`}
                    className={
                      splitPreview === "mobile"
                        ? "h-[520px] w-[390px] border-0"
                        : "h-[520px] w-full border-0"
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {sections.map((s, index) => {
        const hero = s.section_key === "hero_banner";
        const draft = drafts.data?.find((d) => d.section_id === s.id);
        return (
          <div
            key={`${s.id}:${JSON.stringify(s)}:${JSON.stringify(draft)}`}
            className="flex items-start gap-1"
            onDragOver={(e) => {
              if (!hero && e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault();
            }}
            onDrop={(e) => {
              const from = e.dataTransfer.getData(DRAG_TYPE);
              if (!from) return;
              e.preventDefault();
              move(Number(from), index);
            }}
          >
            {/* Pointer shortcut only: the arrows on each block do the same from the keyboard. */}
            <span
              aria-hidden="true"
              draggable={!hero && !run.isPending}
              onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, String(index))}
              className={hero ? "invisible mt-5" : "mt-5 cursor-grab text-muted-foreground"}
            >
              <GripVertical className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <SectionCard
                section={withDrafts([s], drafts.data)[0]!}
                initialOpen={initialFocusKey === s.section_key}
                hasDraft={!!draft}
                onDraft={(patch) => run.mutate(() => saveHomeDraft(s.id, patch))}
                onPublish={(patch) =>
                  run.mutate(async () => {
                    await updateHomepageSection(s.id, patch);
                    await deleteHomeDraft(s.id);
                  })
                }
                onDiscard={() => run.mutate(() => deleteHomeDraft(s.id))}
                saving={run.isPending}
                canUp={!hero && index > 0 && sections[index - 1]!.section_key !== "hero_banner"}
                canDown={!hero && index < sections.length - 1}
                onMove={(dir) => move(index, index + dir)}
                onSave={(patch) => run.mutate(() => updateHomepageSection(s.id, patch))}
                {...(isTailKey(s.section_key) && !BUILTIN.includes(s.section_key)
                  ? {
                      onDelete: () => {
                        if (window.confirm(tr("Supprimer ce bloc ?", "حذف هذا القسم؟")))
                          run.mutate(() => deleteHomepageSection(s.id));
                      },
                    }
                  : {})}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SectionCard({
  section,
  initialOpen = false,
  saving,
  canUp,
  canDown,
  onMove,
  onSave,
  onDelete,
  hasDraft,
  onDraft,
  onPublish,
  onDiscard,
}: {
  initialOpen?: boolean;
  hasDraft: boolean;
  onDraft: (patch: HomepageSectionPatch) => void;
  onPublish: (patch: HomepageSectionPatch) => void;
  onDiscard: () => void;
  section: HomepageSectionRow;
  saving: boolean;
  canUp: boolean;
  canDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onSave: (patch: HomepageSectionPatch) => void;
  onDelete?: () => void;
}) {
  const { tr, locale } = useI18n();
  const key = section.section_key;
  const [open, setOpen] = useState(initialOpen);
  const [titleFr, setTitleFr] = useState(section.title_fr);
  const [titleAr, setTitleAr] = useState(section.title_ar);
  const [subFr, setSubFr] = useState(section.subtitle_fr ?? "");
  const [subAr, setSubAr] = useState(section.subtitle_ar ?? "");
  const [slides, setSlides] = useState<Entry[]>(() => homeSlides(section.config) as Entry[]);
  const [tiles, setTiles] = useState<Entry[]>(() => homeImages(section.config, "tiles") as Entry[]);
  const [items, setItems] = useState<Entry[]>(() => homeImages(section.config) as Entry[]);
  const [row, setRow] = useState(() => categoryRow(section.config));
  const saved = (section.config ?? {}) as Record<string, unknown>;
  const [from, setFrom] = useState(() => toTunisInput(saved["visible_from"]));
  const [until, setUntil] = useState(() => toTunisInput(saved["visible_until"]));
  const [device, setDevice] = useState<DeviceVisibility>(() => deviceVisibility(saved));
  const autosaveKey = `cms:home:autosave:${key}`;
  const [autosavedAt, setAutosavedAt] = useState<string | null>(null);
  const [pendingLocal, setPendingLocal] = useState<{
    titleFr: string;
    titleAr: string;
    subFr: string;
    subAr: string;
    device: DeviceVisibility;
    savedAt: string;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(autosaveKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        titleFr?: string;
        titleAr?: string;
        subFr?: string;
        subAr?: string;
        device?: DeviceVisibility;
        savedAt?: string;
      };
      if (!parsed.savedAt) return null;
      const changed =
        parsed.titleFr !== section.title_fr ||
        parsed.titleAr !== section.title_ar ||
        (parsed.subFr ?? "") !== (section.subtitle_fr ?? "") ||
        (parsed.subAr ?? "") !== (section.subtitle_ar ?? "") ||
        parsed.device !== deviceVisibility(saved);
      return changed
        ? {
            titleFr: parsed.titleFr ?? section.title_fr,
            titleAr: parsed.titleAr ?? section.title_ar,
            subFr: parsed.subFr ?? "",
            subAr: parsed.subAr ?? "",
            device: parsed.device ?? deviceVisibility(saved),
            savedAt: parsed.savedAt,
          }
        : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const isDirty =
      titleFr !== section.title_fr ||
      titleAr !== section.title_ar ||
      subFr !== (section.subtitle_fr ?? "") ||
      subAr !== (section.subtitle_ar ?? "") ||
      device !== deviceVisibility(saved);
    if (!isDirty) return;
    const timer = window.setTimeout(() => {
      try {
        const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        window.localStorage.setItem(
          autosaveKey,
          JSON.stringify({ titleFr, titleAr, subFr, subAr, device, savedAt: now }),
        );
        setAutosavedAt(now);
      } catch {
        // Ignore quota errors in private browsing
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [open, titleFr, titleAr, subFr, subAr, device, autosaveKey, section, saved]);

  function clearAutosave() {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(autosaveKey);
      } catch {
        // Ignore
      }
    }
    setAutosavedAt(null);
    setPendingLocal(null);
  }

  const banner = key.startsWith("banner_");
  const productRow = key.startsWith("row_");
  const hero = key === "hero_banner";
  const hasSubtitle = hero || key === "newsletter";
  const hasContent = hero || banner || productRow || key === "new_arrivals";

  function save(apply: (patch: HomepageSectionPatch) => void) {
    if ([...slides, ...tiles, ...items].some((e) => !e["image_fr"])) {
      toast.error(tr("Ajoutez une image à chaque élément", "أضف صورة لكل عنصر"));
      return;
    }
    if ([...slides, ...tiles, ...items].some((e) => !(e["alt_fr"] || e["title_fr"])?.trim())) {
      toast.error(
        tr(
          "Chaque image doit avoir un texte alternatif ou un titre",
          "أضف نصاً بديلاً أو عنواناً لكل صورة",
        ),
      );
      return;
    }
    const clean = (list: Entry[]) => list.map((e) => ({ ...e, link: safeHref(e["link"]) }));
    if (from && until && from >= until) {
      toast.error(tr("La fin doit suivre le début", "يجب أن تكون النهاية بعد البداية"));
      return;
    }
    const content = !hasContent
      ? saved
      : hero
        ? { slides: clean(slides), tiles: clean(tiles) }
        : productRow
          ? row
          : { items: clean(items) };
    const config = {
      ...content,
      visible_from: fromTunisInput(from),
      visible_until: fromTunisInput(until),
      device_visibility: device,
    };
    clearAutosave();
    apply({
      title_fr: titleFr.trim() || section.title_fr,
      title_ar: titleAr.trim() || section.title_ar,
      subtitle_fr: subFr.trim() || null,
      subtitle_ar: subAr.trim() || null,
      config,
    });
  }

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="min-w-0 text-start" onClick={() => setOpen(!open)}>
          <span className="block text-sm font-semibold">{sectionName(key, tr)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {pickLocale(section, "title", locale)} ·{" "}
            {hasDraft && (
              <strong className="text-warning-foreground">{tr("Brouillon", "مسودة")} · </strong>
            )}
            <span className="underline">
              {open ? tr("Fermer", "إغلاق") : tr("Modifier", "تعديل")}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={!canUp || saving}
            onClick={() => onMove(-1)}
            aria-label={tr("Monter", "أعلى")}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={!canDown || saving}
            onClick={() => onMove(1)}
            aria-label={tr("Descendre", "أسفل")}
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
          {onDelete && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={saving}
              onClick={onDelete}
              aria-label={tr("Supprimer", "حذف")}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          )}
          <Switch
            checked={section.is_enabled}
            disabled={saving}
            aria-label={tr("Afficher", "إظهار")}
            onCheckedChange={(is_enabled) => onSave({ is_enabled })}
          />
        </div>
      </div>

      {open && (
        <div className="mt-4 space-y-4 border-t pt-4">
          {pendingLocal && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>
                {tr(
                  `Sauvegarde automatique locale trouvée (${pendingLocal.savedAt}).`,
                  `تم العثور على حفظ تلقائي محلي (${pendingLocal.savedAt}).`,
                )}
              </span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setTitleFr(pendingLocal.titleFr);
                    setTitleAr(pendingLocal.titleAr);
                    setSubFr(pendingLocal.subFr);
                    setSubAr(pendingLocal.subAr);
                    setDevice(pendingLocal.device);
                    setPendingLocal(null);
                  }}
                >
                  {tr("Restaurer", "استعادة")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={clearAutosave}
                >
                  {tr("Ignorer", "تجاهل")}
                </Button>
              </div>
            </div>
          )}
          {autosavedAt && (
            <p className="text-[11px] text-muted-foreground">
              {tr(`Sauvegarde auto locale à ${autosavedAt}`, `حفظ تلقائي محلي في ${autosavedAt}`)}
            </p>
          )}
          <div className="grid gap-2 md:grid-cols-2">
            <Input
              value={titleFr}
              maxLength={200}
              onChange={(e) => setTitleFr(e.target.value)}
              placeholder={tr("Titre (FR)", "العنوان (فرنسية)")}
            />
            <Input
              dir="rtl"
              value={titleAr}
              maxLength={200}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder={tr("Titre (AR)", "العنوان (عربية)")}
            />
            {hasSubtitle && (
              <>
                <Input
                  value={subFr}
                  maxLength={200}
                  onChange={(e) => setSubFr(e.target.value)}
                  placeholder={tr("Sous-titre (FR)", "العنوان الفرعي (فرنسية)")}
                />
                <Input
                  dir="rtl"
                  value={subAr}
                  maxLength={200}
                  onChange={(e) => setSubAr(e.target.value)}
                  placeholder={tr("Sous-titre (AR)", "العنوان الفرعي (عربية)")}
                />
              </>
            )}
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              <span>
                {tr("Afficher à partir du (heure de Tunis)", "يظهر ابتداءً من (توقيت تونس)")}
              </span>
              <Input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              <span>{tr("Retirer le (heure de Tunis)", "يختفي في (توقيت تونس)")}</span>
              <Input
                type="datetime-local"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">
              <span>{tr("Appareils ciblés", "الأجهزة المستهدفة")}</span>
              <select
                className="flex h-9 w-full rounded-md border bg-background px-2 text-xs text-foreground"
                value={device}
                onChange={(e) => setDevice(e.target.value as DeviceVisibility)}
              >
                <option value="all">
                  {tr("Tous les appareils (mobile & ordinateur)", "جميع الأجهزة")}
                </option>
                <option value="mobile">{tr("Mobile uniquement", "الهاتف فقط")}</option>
                <option value="desktop">{tr("Ordinateur uniquement", "الحاسوب فقط")}</option>
              </select>
            </label>
          </div>

          {productRow && <RowFields value={row} onChange={setRow} />}
          {hero && (
            <>
              <EntryList
                label={tr("Diapositives du carrousel", "شرائح العارض")}
                empty={tr(
                  "Aucune : les trois diapositives d'origine sont affichées.",
                  "لا شيء: تُعرض الشرائح الأصلية.",
                )}
                max={6}
                withText
                value={slides}
                onChange={setSlides}
              />
              <EntryList
                label={tr("Les deux tuiles à droite", "المربعان الجانبيان")}
                empty={tr("Aucune : tuiles d'origine.", "لا شيء: المربعات الأصلية.")}
                max={2}
                value={tiles}
                onChange={setTiles}
              />
            </>
          )}
          {(banner || key === "new_arrivals") && (
            <EntryList
              label={tr("Images", "الصور")}
              empty={
                BUILTIN.includes(key) || key === "new_arrivals"
                  ? tr("Aucune : visuels d'origine.", "لا شيء: الصور الأصلية.")
                  : tr("Ajoutez au moins une image.", "أضف صورة واحدة على الأقل.")
              }
              max={4}
              value={items}
              onChange={setItems}
            />
          )}

          <div className="flex justify-end">
            {hasDraft && (
              <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onDiscard}>
                {tr("Abandonner le brouillon", "حذف المسودة")}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={async () => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const { data, error } = await (supabase as any).rpc("create_cms_preview_token", {
                  _target_path: "/",
                  _draft_payload: { section: section.id },
                });
                if (error) {
                  toast.error(dbErrorMessage(error));
                  return;
                }
                const tok = (data as { token?: string } | null)?.token;
                if (tok) window.open(`/?preview=${encodeURIComponent(tok)}`, "_blank", "noopener");
              }}
            >
              {tr("Prévisualiser", "معاينة")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => save(onDraft)}
            >
              {tr("Enregistrer le brouillon", "حفظ كمسودة")}
            </Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => save(onPublish)}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Publier", "نشر")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function useCategories() {
  const { data } = useQuery(publicCategoriesQuery());
  return data ?? [];
}

function RowFields({
  value,
  onChange,
}: {
  value: ReturnType<typeof categoryRow>;
  onChange: (v: ReturnType<typeof categoryRow>) => void;
}) {
  const { tr, locale } = useI18n();
  const categories = useCategories();
  const sorts = {
    new: tr("Nouveautés", "الأحدث"),
    popular: tr("Populaires", "الأكثر رواجاً"),
    price_asc: tr("Prix croissant", "الأرخص أولاً"),
    relevance: tr("Pertinence", "الصلة"),
  };
  return (
    <div className="grid items-end gap-3 md:grid-cols-3">
      <Label className="space-y-1">
        <span>{tr("Catégorie", "القسم")}</span>
        <select
          className={SELECT}
          value={value.slug}
          onChange={(e) => onChange({ ...value, slug: e.target.value })}
        >
          <option value="">{tr("Tous les produits", "كل المنتجات")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {pickLocale(c, "name", locale)}
            </option>
          ))}
        </select>
      </Label>
      <Label className="space-y-1">
        <span>{tr("Tri", "الترتيب")}</span>
        <select
          className={SELECT}
          value={value.sort}
          onChange={(e) => onChange({ ...value, sort: e.target.value as typeof value.sort })}
        >
          {ROW_SORTS.map((s) => (
            <option key={s} value={s}>
              {sorts[s]}
            </option>
          ))}
        </select>
      </Label>
      <Label className="flex h-9 items-center gap-2">
        <Switch checked={value.sale} onCheckedChange={(sale) => onChange({ ...value, sale })} />
        {tr("Seulement les promos", "العروض فقط")}
      </Label>
    </div>
  );
}

function EntryList({
  label,
  empty,
  max,
  withText = false,
  value,
  onChange,
}: {
  label: string;
  empty: string;
  max: number;
  withText?: boolean;
  value: Entry[];
  onChange: (v: Entry[]) => void;
}) {
  const { tr, locale } = useI18n();
  const categories = useCategories();
  const patch = (i: number, change: Entry) =>
    onChange(value.map((e, j) => (j === i ? { ...e, ...change } : e)));
  const field = (i: number, name: string, placeholder: string) => (
    <Input
      key={name}
      dir={name.endsWith("_ar") ? "rtl" : "ltr"}
      {...(name === "link" ? {} : { maxLength: 200 })}
      value={value[i]![name] ?? ""}
      onChange={(e) => patch(i, { [name]: e.target.value })}
      placeholder={placeholder}
    />
  );
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{label}</p>
      {value.length === 0 && <p className="text-xs text-muted-foreground">{empty}</p>}
      {value.map((entry, i) => (
        <div key={i} className="space-y-2 rounded-xl border p-3">
          <div className="flex flex-wrap items-center gap-3">
            <ImageField
              label={tr("Image", "الصورة")}
              url={entry["image_fr"] ?? ""}
              onChange={(url) => patch(i, { image_fr: url })}
            />
            <ImageField
              label={tr("Image arabe (facultatif)", "صورة عربية (اختياري)")}
              url={entry["image_ar"] ?? ""}
              onChange={(url) => patch(i, { image_ar: url })}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ms-auto"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" /> {tr("Retirer", "إزالة")}
            </Button>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {field(i, "link", tr("Lien, ex. /shop?c=femme", "الرابط"))}
            <select
              className={SELECT}
              value=""
              aria-label={tr("Lier à une catégorie", "ربط بقسم")}
              onChange={(e) => patch(i, { link: `/shop?c=${encodeURIComponent(e.target.value)}` })}
            >
              <option value="" disabled>
                {tr("… ou choisir une catégorie", "… أو اختر قسماً")}
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {pickLocale(c, "name", locale)}
                </option>
              ))}
            </select>
            {field(i, "title_fr", tr("Titre (FR)", "العنوان (فرنسية)"))}
            {field(i, "title_ar", tr("Titre (AR)", "العنوان (عربية)"))}
            {field(i, "alt_fr", tr("Texte alternatif de l'image (FR)", "النص البديل (فرنسية)"))}
            {field(i, "alt_ar", tr("Texte alternatif de l'image (AR)", "النص البديل (عربية)"))}
            {withText && (
              <>
                {field(i, "eyebrow_fr", tr("Surtitre (FR)", "عنوان صغير (فرنسية)"))}
                {field(i, "eyebrow_ar", tr("Surtitre (AR)", "عنوان صغير (عربية)"))}
                {field(i, "subtitle_fr", tr("Sous-titre (FR)", "العنوان الفرعي (فرنسية)"))}
                {field(i, "subtitle_ar", tr("Sous-titre (AR)", "العنوان الفرعي (عربية)"))}
                {field(i, "cta_fr", tr("Bouton (FR)", "الزر (فرنسية)"))}
                {field(i, "cta_ar", tr("Bouton (AR)", "الزر (عربية)"))}
              </>
            )}
          </div>
        </div>
      ))}
      {value.length < max && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange([...value, { image_fr: "", link: "/shop" }])}
        >
          <Plus className="h-4 w-4" /> {tr("Ajouter", "إضافة")}
        </Button>
      )}
    </div>
  );
}

function ImageField({
  label,
  url,
  onChange,
}: {
  label: string;
  url: string;
  onChange: (url: string) => void;
}) {
  const upload = useMutation({
    mutationFn: (file: File) => uploadCatalogImage(file, "home"),
    onSuccess: (res) => onChange(res.url),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs">
      <span className="grid h-16 w-28 place-items-center overflow-hidden rounded-lg border bg-muted">
        {upload.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : url ? (
          <img src={url} alt="" className="h-full w-full object-cover" />
        ) : (
          <ImagePlus className="h-4 w-4 text-muted-foreground" />
        )}
      </span>
      <span className="underline">{label}</span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload.mutate(file);
          e.target.value = "";
        }}
      />
    </label>
  );
}
