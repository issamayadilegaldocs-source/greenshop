import { useState } from "react";
import {
  Eye,
  EyeOff,
  Flame,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  MessageSquareQuote,
  Plus,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  DRAG_REORDER_MIME,
  DRAG_TEMPLATE_MIME,
  getSectionMeta,
  VISUAL_BLOCK_TEMPLATES,
  type BuilderLang,
  type BuilderSection,
  type VisualBlockTemplate,
} from "./types";

function SectionIcon({ sectionKey }: { sectionKey: string }) {
  if (sectionKey === "hero_banner") return <Sparkles className="h-3.5 w-3.5" />;
  if (sectionKey.startsWith("banner_")) return <ImageIcon className="h-3.5 w-3.5" />;
  if (sectionKey === "special_offers") return <Flame className="h-3.5 w-3.5" />;
  if (sectionKey === "featured_categories") return <LayoutGrid className="h-3.5 w-3.5" />;
  if (sectionKey === "testimonials") return <MessageSquareQuote className="h-3.5 w-3.5" />;
  if (sectionKey === "newsletter") return <Mail className="h-3.5 w-3.5" />;
  if (sectionKey.startsWith("row_")) return <Tag className="h-3.5 w-3.5" />;
  return <ShoppingBag className="h-3.5 w-3.5" />;
}

/** Mini visual wireframe preview for each block template so non-technical users understand at a glance. */
function TemplateMiniWireframe({ visual }: { visual: VisualBlockTemplate["visual"] }) {
  if (visual === "custom-grid") {
    return (
      <div className="grid h-10 w-full grid-cols-4 gap-1">
        <div className="rounded bg-indigo-100 dark:bg-indigo-950/60" />
        <div className="rounded bg-rose-100 dark:bg-rose-950/60" />
        <div className="rounded bg-amber-100 dark:bg-amber-950/60" />
        <div className="rounded bg-emerald-100 dark:bg-emerald-950/60" />
      </div>
    );
  }
  if (visual === "feature-split") {
    return (
      <div className="grid h-10 w-full grid-cols-2 gap-1.5 rounded-md border bg-muted/40 p-1">
        <div className="rounded bg-primary/25" />
        <div className="flex flex-col justify-center gap-1 px-1">
          <div className="h-1.5 w-3/4 rounded bg-foreground/70" />
          <div className="h-1 w-full rounded bg-muted-foreground/40" />
          <div className="h-2 w-10 rounded-full bg-primary/80" />
        </div>
      </div>
    );
  }
  if (visual === "wide-banner") {
    return (
      <div className="flex h-10 w-full items-center justify-between rounded-md bg-gradient-to-r from-neutral-900 to-neutral-700 px-2.5 text-white">
        <div className="space-y-1">
          <div className="h-1.5 w-14 rounded bg-amber-300" />
          <div className="h-1.5 w-20 rounded bg-white/80" />
        </div>
        <div className="h-4 w-8 rounded-full bg-white/90" />
      </div>
    );
  }
  if (visual === "grid-banner") {
    return (
      <div className="grid h-10 w-full grid-cols-3 gap-1">
        <div className="rounded bg-emerald-100 dark:bg-emerald-950/60" />
        <div className="rounded bg-amber-100 dark:bg-amber-950/60" />
        <div className="rounded bg-sky-100 dark:bg-sky-950/60" />
      </div>
    );
  }
  if (visual === "mobile-banner") {
    return (
      <div className="flex h-10 w-full items-center justify-center rounded-md border border-dashed border-primary/40 bg-primary/5">
        <Smartphone className="h-4 w-4 text-primary" />
      </div>
    );
  }
  const accent =
    visual === "promo-row"
      ? "bg-rose-500/80"
      : visual === "trending-row"
        ? "bg-amber-500/80"
        : visual === "new-row"
          ? "bg-emerald-500/80"
          : "bg-primary/70";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <div className={cn("h-1.5 w-14 rounded", accent)} />
        <div className="h-1 w-6 rounded bg-muted-foreground/30" />
      </div>
      <div className="grid grid-cols-4 gap-1">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-0.5">
            <div className="h-5 rounded-xs bg-muted" />
            <div className="h-1 w-3/4 rounded bg-muted-foreground/25" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SectionOutlineSidebar({
  sections,
  selectedId,
  dirtyIds,
  previewLang,
  onSelect,
  onToggleEnabled,
  onReorder,
  onAddTemplate,
  activeTab,
  onTabChange,
}: {
  sections: BuilderSection[];
  selectedId: string | null;
  dirtyIds: Set<string>;
  previewLang: BuilderLang;
  onSelect: (id: string) => void;
  onToggleEnabled: (id: string, enabled: boolean) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onAddTemplate: (tpl: VisualBlockTemplate) => void;
  activeTab: "layers" | "blocks";
  onTabChange: (tab: "layers" | "blocks") => void;
}) {
  const { tr } = useI18n();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  return (
    <div className="flex h-full flex-col">
      {/* Sidebar Tabs */}
      <div className="border-b border-border p-3">
        <div className="grid grid-cols-2 rounded-lg border bg-muted/40 p-0.5">
          <button
            type="button"
            onClick={() => onTabChange("layers")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition",
              activeTab === "layers"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            {tr("Sections", "الأقسام")}
            <span className="rounded-full bg-muted px-1.5 text-[10px] tabular-nums">
              {sections.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange("blocks")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition",
              activeTab === "blocks"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Plus className="h-3.5 w-3.5" />
            {tr("Ajouter", "إضافة")}
          </button>
        </div>
      </div>

      {/* Sidebar Content */}
      {activeTab === "layers" ? (
        <div className="flex-1 overflow-y-auto p-2">
          <p className="px-2 pb-2 text-[11px] text-muted-foreground">
            {tr(
              "Glissez-déposez pour réorganiser votre boutique.",
              "اسحب وأفلت لإعادة ترتيب أقسام المتجر.",
            )}
          </p>
          <ul className="space-y-1">
            {sections.map((section, index) => {
              const meta = getSectionMeta(section.section_key, tr);
              const isHero = meta.pinned;
              const isSelected = section.id === selectedId;
              const isDirty = dirtyIds.has(section.id);
              const displayTitle =
                (previewLang === "ar" ? section.title_ar : section.title_fr)?.trim() || meta.label;
              const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;

              return (
                <li
                  key={section.id}
                  draggable={!isHero}
                  onDragStart={(e) => {
                    if (isHero) return;
                    setDragIndex(index);
                    e.dataTransfer.setData(DRAG_REORDER_MIME, String(index));
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (isHero) return;
                    if (e.dataTransfer.types.includes(DRAG_REORDER_MIME)) {
                      e.preventDefault();
                      setOverIndex(index);
                    }
                  }}
                  onDragLeave={() => {
                    if (overIndex === index) setOverIndex(null);
                  }}
                  onDrop={(e) => {
                    if (isHero) return;
                    const raw = e.dataTransfer.getData(DRAG_REORDER_MIME);
                    setDragIndex(null);
                    setOverIndex(null);
                    if (!raw) return;
                    e.preventDefault();
                    onReorder(Number(raw), index);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  className={cn(
                    "group relative flex items-center gap-1.5 rounded-xl border px-2 py-2 transition",
                    isSelected
                      ? "border-primary bg-primary/8 shadow-xs"
                      : "border-transparent hover:border-border hover:bg-muted/50",
                    !section.is_enabled && "opacity-55",
                    dragIndex === index && "opacity-40",
                    isDropTarget && "border-t-2 border-t-primary",
                  )}
                >
                  {/* Drag handle or Pin */}
                  <span
                    className={cn(
                      "flex h-6 w-5 shrink-0 items-center justify-center text-muted-foreground",
                      isHero ? "opacity-50" : "cursor-grab active:cursor-grabbing",
                    )}
                    title={
                      isHero
                        ? tr("Toujours en haut de page", "ثابت في الأعلى")
                        : tr("Glisser pour déplacer", "اسحب للتحريك")
                    }
                  >
                    {isHero ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <GripVertical className="h-3.5 w-3.5" />
                    )}
                  </span>

                  {/* Select button */}
                  <button
                    type="button"
                    onClick={() => onSelect(section.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-start"
                  >
                    <span
                      className={cn(
                        "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                        isSelected
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground group-hover:text-foreground",
                      )}
                    >
                      <SectionIcon sectionKey={section.section_key} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {displayTitle}
                        </span>
                        {(isDirty || section.hasDraft) && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                            title={tr("Modifié", "معدّل")}
                          />
                        )}
                      </span>
                      <span className="block truncate text-[10px] text-muted-foreground">
                        {meta.label}
                      </span>
                    </span>
                  </button>

                  {/* Show / Hide quick toggle */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleEnabled(section.id, !section.is_enabled);
                    }}
                    title={
                      section.is_enabled
                        ? tr("Masquer ce bloc", "إخفاء هذا القسم")
                        : tr("Afficher ce bloc", "إظهار هذا القسم")
                    }
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-lg transition",
                      section.is_enabled
                        ? "text-muted-foreground opacity-0 hover:bg-background hover:text-foreground group-hover:opacity-100"
                        : "text-muted-foreground hover:bg-background hover:text-foreground",
                    )}
                  >
                    {section.is_enabled ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-3 px-1">
            <button
              type="button"
              onClick={() => onTabChange("blocks")}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/40 bg-primary/5 py-2.5 text-xs font-semibold text-primary transition hover:bg-primary/10"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr("Ajouter un nouveau bloc", "إضافة قسم جديد")}
            </button>
          </div>
        </div>
      ) : (
        /* Blocks Library Palette (Click or Drag directly onto Canvas!) */
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {tr(
              "Cliquez sur un bloc ou glissez-le directement sur la page au centre à l'endroit souhaité.",
              "انقر على أي قسم أو اسحبه مباشرة إلى المكان المطلوب في الصفحة.",
            )}
          </p>
          <div className="space-y-2">
            {VISUAL_BLOCK_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TEMPLATE_MIME, tpl.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => onAddTemplate(tpl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onAddTemplate(tpl);
                  }
                }}
                className="group cursor-grab space-y-2 rounded-xl border bg-card p-2.5 transition hover:border-primary hover:shadow-sm active:cursor-grabbing"
              >
                <TemplateMiniWireframe visual={tpl.visual} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {tr(tpl.labelFr, tpl.labelAr)}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                      {tr(tpl.descFr, tpl.descAr)}
                    </p>
                  </div>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-primary/10 text-primary opacity-70 transition group-hover:bg-primary group-hover:text-primary-foreground group-hover:opacity-100">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
