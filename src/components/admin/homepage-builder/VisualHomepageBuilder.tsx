import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Loader2,
  Monitor,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/admin/AdminShell";
import { HomepageHistory } from "@/components/admin/HomepageHistory";
import {
  publicCategoriesQuery,
  storeSettingsQuery,
} from "@/lib/catalog.functions";
import { homeProductsQuery } from "@/lib/shop.functions";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import {
  createHomepageSection,
  deleteHomepageSection,
  fetchHomepageSections,
  updateHomepageSection,
  type HomepageSectionPatch,
  type HomepageSectionRow,
} from "@/lib/rbac.functions";
import { deleteHomeDraft, fetchHomeDrafts, saveHomeDraft, withDrafts } from "@/lib/home-drafts";
import { deviceVisibility, isTailKey } from "@/lib/home-config";
import { reorder } from "@/lib/reorder";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  LiveSectionContent,
  StorefrontPreviewFooter,
  StorefrontPreviewHeader,
  type LiveStoreData,
} from "./LiveSectionRenderer";
import { SectionInspector } from "./SectionInspector";
import { SectionOutlineSidebar } from "./SectionOutlineSidebar";
import {
  BUILTIN_BANNERS,
  DRAG_REORDER_MIME,
  DRAG_TEMPLATE_MIME,
  getSectionMeta,
  VISUAL_BLOCK_TEMPLATES,
  type BuilderLang,
  type BuilderSection,
  type ViewportMode,
  type VisualBlockTemplate,
} from "./types";

function sortSections(list: readonly BuilderSection[]): BuilderSection[] {
  return [...list].sort(
    (a, b) =>
      Number(b.section_key === "hero_banner") - Number(a.section_key === "hero_banner") ||
      a.display_order - b.display_order,
  );
}

function sectionsEqual(a: BuilderSection, b: BuilderSection): boolean {
  return (
    a.title_fr === b.title_fr &&
    a.title_ar === b.title_ar &&
    (a.subtitle_fr ?? "") === (b.subtitle_fr ?? "") &&
    (a.subtitle_ar ?? "") === (b.subtitle_ar ?? "") &&
    a.is_enabled === b.is_enabled &&
    a.display_order === b.display_order &&
    JSON.stringify(a.config ?? {}) === JSON.stringify(b.config ?? {})
  );
}

export function VisualHomepageBuilder() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  // Admin sections & drafts
  const sectionsQ = useQuery({
    queryKey: ["admin", "homepage-sections"],
    queryFn: fetchHomepageSections,
  });
  const draftsQ = useQuery({
    queryKey: ["admin", "homepage-drafts"],
    queryFn: fetchHomeDrafts,
  });

  // Live storefront catalog data for the WYSIWYG canvas
  const categoriesQ = useQuery(publicCategoriesQuery());
  const settingsQ = useQuery(storeSettingsQuery());
  const productsQ = useQuery(homeProductsQuery());

  // Studio UI states
  const [working, setWorking] = useState<BuilderSection[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [previewLang, setPreviewLang] = useState<BuilderLang>(locale === "ar" ? "ar" : "fr");
  const [showHidden, setShowHidden] = useState(true);
  const [leftTab, setLeftTab] = useState<"layers" | "blocks">("layers");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [insertMenuAfterIdx, setInsertMenuAfterIdx] = useState<number | null>(null);

  // Canvas drag state
  const [canvasDragIdx, setCanvasDragIdx] = useState<number | null>(null);
  const [dropSlotIdx, setDropSlotIdx] = useState<number | null>(null);

  // Local Undo/Redo history snapshots
  const [undoStack, setUndoStack] = useState<BuilderSection[][]>([]);
  const [redoStack, setRedoStack] = useState<BuilderSection[][]>([]);

  const sectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Build baseline merged with saved drafts
  const serverBaseline = useMemo<BuilderSection[]>(() => {
    if (!sectionsQ.data) return [];
    const draftIds = new Set((draftsQ.data ?? []).map((d) => d.section_id));
    const merged = withDrafts(sectionsQ.data, draftsQ.data).map((s) => ({
      ...s,
      hasDraft: draftIds.has(s.id),
    }));
    return sortSections(merged);
  }, [sectionsQ.data, draftsQ.data]);

  // Sync initial server state once loaded (or after explicit save/publish/add/delete)
  useEffect(() => {
    if (!initialized && sectionsQ.data && !draftsQ.isLoading) {
      setWorking(serverBaseline);
      if (serverBaseline[0]) setSelectedId(serverBaseline[0].id);
      setInitialized(true);
    }
  }, [initialized, sectionsQ.data, draftsQ.isLoading, serverBaseline]);

  // Compute which sections have unsaved local modifications compared to live DB
  const liveById = useMemo(
    () => new Map((sectionsQ.data ?? []).map((s) => [s.id, s])),
    [sectionsQ.data],
  );

  const dirtyIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of working) {
      const live = liveById.get(s.id);
      if (!live || !sectionsEqual(s, live)) {
        set.add(s.id);
      }
    }
    return set;
  }, [working, liveById]);

  const hasUnsavedChanges = dirtyIds.size > 0;

  // Helper to apply local state mutations with Undo support
  const commitLocal = useCallback((updater: (prev: BuilderSection[]) => BuilderSection[]) => {
    setWorking((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-24), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1]!;
      setWorking((curr) => {
        setRedoStack((r) => [...r, curr]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1]!;
      setWorking((curr) => {
        setUndoStack((u) => [...u, curr]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleSelectSection = useCallback((id: string, shouldScroll = true) => {
    setSelectedId(id);
    setRightOpen(true);
    if (shouldScroll) {
      const el = sectionRefs.current.get(id);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, []);

  const handlePatchSection = useCallback(
    (id: string, patch: Partial<BuilderSection>) => {
      commitLocal((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    },
    [commitLocal],
  );

  const handleReorder = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      commitLocal((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex >= prev.length ||
          prev[fromIndex]?.section_key === "hero_banner" ||
          prev[toIndex]?.section_key === "hero_banner"
        ) {
          return prev;
        }
        const reordered = reorder(prev, fromIndex, toIndex);
        return reordered.map((s, i) => ({ ...s, display_order: i + 1 }));
      });
    },
    [commitLocal],
  );

  async function refreshQueries() {
    await qc.invalidateQueries({ queryKey: ["admin", "homepage-sections"] });
    await qc.invalidateQueries({ queryKey: ["admin", "homepage-drafts"] });
    qc.invalidateQueries({ queryKey: ["public", "homepage-sections"] });
    await purgeStorefrontCache({ data: { tags: ["home"] } }).catch(() => undefined);
  }

  // Add a new block from template at an optional target index
  const addBlockMut = useMutation({
    mutationFn: async ({
      tpl,
      insertAtIndex,
    }: {
      tpl: VisualBlockTemplate;
      insertAtIndex?: number;
    }) => {
      const nextOrder = Math.max(0, ...working.map((s) => s.display_order)) + 1;
      const newKey = `${tpl.kind}_${crypto.randomUUID().slice(0, 8)}`;
      await createHomepageSection({
        section_key: newKey,
        title_fr: tpl.titleFr,
        title_ar: tpl.titleAr,
        display_order: nextOrder,
        is_enabled: true,
        config: tpl.config as HomepageSectionRow["config"],
      });
      const fresh = sortSections(await fetchHomepageSections());
      const created = fresh.find((s) => s.section_key === newKey);
      if (created && insertAtIndex !== undefined) {
        const safeTarget = Math.max(1, Math.min(insertAtIndex, fresh.length - 1));
        const currentIdx = fresh.findIndex((s) => s.id === created.id);
        if (currentIdx !== -1 && currentIdx !== safeTarget) {
          const moved = reorder(fresh, currentIdx, safeTarget);
          await Promise.all(
            moved.map((s, i) =>
              s.display_order === i + 1
                ? null
                : updateHomepageSection(s.id, { display_order: i + 1 }),
            ),
          );
        }
      }
      return created?.id ?? null;
    },
    onSuccess: async (createdId) => {
      setInsertMenuAfterIdx(null);
      await refreshQueries();
      const updated = sortSections(await fetchHomepageSections());
      setWorking(updated);
      if (createdId) {
        setSelectedId(createdId);
        setRightOpen(true);
        setTimeout(() => {
          sectionRefs.current.get(createdId)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }, 120);
      }
      toast.success(tr("Nouveau bloc ajouté à la page !", "تمت إضافة القسم الجديد!"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  // Duplicate a custom section
  const duplicateMut = useMutation({
    mutationFn: async (section: BuilderSection) => {
      const kind = section.section_key.startsWith("row_")
        ? "row"
        : section.section_key.startsWith("grid_")
          ? "grid"
          : section.section_key.startsWith("feature_")
            ? "feature"
            : "banner";
      const newKey = `${kind}_${crypto.randomUUID().slice(0, 8)}`;
      const nextOrder = Math.max(0, ...working.map((s) => s.display_order)) + 1;
      await createHomepageSection({
        section_key: newKey,
        title_fr: `${section.title_fr} (copie)`,
        title_ar: `${section.title_ar} (نسخة)`,
        display_order: nextOrder,
        is_enabled: section.is_enabled,
        config: section.config,
      });
      const fresh = sortSections(await fetchHomepageSections());
      return fresh.find((s) => s.section_key === newKey)?.id ?? null;
    },
    onSuccess: async (createdId) => {
      await refreshQueries();
      const updated = sortSections(await fetchHomepageSections());
      setWorking(updated);
      if (createdId) setSelectedId(createdId);
      toast.success(tr("Bloc dupliqué", "تم تكرار القسم"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  // Delete a custom section
  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      await deleteHomeDraft(id).catch(() => undefined);
      await deleteHomepageSection(id);
      return id;
    },
    onSuccess: async (deletedId) => {
      await refreshQueries();
      setWorking((prev) => prev.filter((s) => s.id !== deletedId));
      if (selectedId === deletedId) setSelectedId(null);
      toast.success(tr("Bloc supprimé", "تم حذف القسم"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  // Publish ALL local changes to the live storefront
  const publishMut = useMutation({
    mutationFn: async () => {
      const tasks: Promise<unknown>[] = [];
      for (const s of working) {
        const live = liveById.get(s.id);
        if (!live || !sectionsEqual(s, live) || s.hasDraft) {
          const patch: HomepageSectionPatch = {
            title_fr: s.title_fr.trim() || live?.title_fr || "Section",
            title_ar: s.title_ar.trim() || live?.title_ar || "قسم",
            subtitle_fr: s.subtitle_fr?.trim() || null,
            subtitle_ar: s.subtitle_ar?.trim() || null,
            is_enabled: s.is_enabled,
            display_order: s.display_order,
            ...(s.config !== undefined ? { config: s.config } : {}),
          };
          tasks.push(
            updateHomepageSection(s.id, patch).then(() =>
              deleteHomeDraft(s.id).catch(() => undefined),
            ),
          );
        }
      }
      await Promise.all(tasks);
    },
    onSuccess: async () => {
      await refreshQueries();
      setWorking((prev) => prev.map((s) => ({ ...s, hasDraft: false })));
      setUndoStack([]);
      setRedoStack([]);
      toast.success(
        tr("Page d'accueil publiée en direct sur la boutique !", "تم نشر الصفحة الرئيسية على المتجر!"),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  // Save ALL local changes as drafts (previewable at /?apercu=1 without affecting live shoppers)
  const draftMut = useMutation({
    mutationFn: async () => {
      const tasks: Promise<unknown>[] = [];
      for (const s of working) {
        const live = liveById.get(s.id);
        if (!live || !sectionsEqual(s, live)) {
          tasks.push(
            saveHomeDraft(s.id, {
              title_fr: s.title_fr,
              title_ar: s.title_ar,
              subtitle_fr: s.subtitle_fr,
              subtitle_ar: s.subtitle_ar,
              is_enabled: s.is_enabled,
              display_order: s.display_order,
              config: s.config,
            }),
          );
        }
      }
      await Promise.all(tasks);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "homepage-drafts"] });
      setWorking((prev) =>
        prev.map((s) => (dirtyIds.has(s.id) ? { ...s, hasDraft: true } : s)),
      );
      toast.success(tr("Brouillon enregistré", "تم حفظ المسودة"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (sectionsQ.error) {
    return (
      <div className="p-6">
        <ErrorState error={sectionsQ.error} onRetry={() => sectionsQ.refetch()} />
      </div>
    );
  }

  if (!initialized || categoriesQ.isLoading || settingsQ.isLoading || productsQ.isLoading) {
    return (
      <div className="flex h-full flex-col gap-4 p-6">
        <Skeleton className="h-12 w-full rounded-xl" />
        <div className="grid flex-1 grid-cols-[260px_1fr_340px] gap-4">
          <Skeleton className="h-full rounded-xl" />
          <Skeleton className="h-full rounded-xl" />
          <Skeleton className="h-full rounded-xl" />
        </div>
      </div>
    );
  }

  const liveData: LiveStoreData = {
    categories: categoriesQ.data ?? [],
    settings: settingsQ.data ?? ({} as LiveStoreData["settings"]),
    home: productsQ.data ?? { featured: [], newest: [], best: { items: [] } },
  };

  const selectedSection = working.find((s) => s.id === selectedId) ?? null;
  const busy =
    publishMut.isPending ||
    draftMut.isPending ||
    addBlockMut.isPending ||
    duplicateMut.isPending ||
    deleteMut.isPending;

  const viewportWidthClass =
    viewport === "mobile"
      ? "w-[390px] max-w-full rounded-[2rem] border-[8px] border-neutral-900 shadow-2xl"
      : viewport === "tablet"
        ? "w-[768px] max-w-full rounded-2xl border border-border shadow-xl"
        : "w-full max-w-[1360px] rounded-xl border border-border shadow-lg";

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* ─── TOP STUDIO TOOLBAR ─── */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 md:px-4">
        {/* Left: Panel toggle + Title + Status */}
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant={leftOpen ? "secondary" : "ghost"}
            className="h-8 w-8 shrink-0"
            onClick={() => setLeftOpen((v) => !v)}
            title={tr("Afficher/masquer la structure", "إظهار/إخفاء الأقسام")}
          >
            <PanelLeft className="h-4 w-4" />
          </Button>
          <div className="hidden min-w-0 sm:block">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold text-foreground">
                {tr("Éditeur visuel du site", "المحرر البصري للموقع")}
              </h1>
              {hasUnsavedChanges ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  {tr(`${dirtyIds.size} modif.`, `${dirtyIds.size} تعديل`)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  {tr("En ligne", "منشور")}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center: Viewport + Language + Undo/Redo */}
        <div className="flex items-center gap-1.5">
          {/* Viewport switcher */}
          <div className="flex items-center rounded-lg border bg-muted/40 p-0.5">
            {(
              [
                ["desktop", Monitor, tr("Ordinateur", "حاسوب")],
                ["tablet", Tablet, tr("Tablette", "لوحة")],
                ["mobile", Smartphone, tr("Mobile", "هاتف")],
              ] as const
            ).map(([mode, Icon, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewport(mode)}
                title={label}
                aria-label={label}
                className={cn(
                  "flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition",
                  viewport === mode
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{label}</span>
              </button>
            ))}
          </div>

          {/* Language preview switcher */}
          <div className="flex items-center rounded-lg border bg-muted/40 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setPreviewLang("fr")}
              className={cn(
                "h-7 rounded-md px-2 transition",
                previewLang === "fr"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => setPreviewLang("ar")}
              className={cn(
                "h-7 rounded-md px-2 transition",
                previewLang === "ar"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              عربي
            </button>
          </div>

          {/* Undo / Redo */}
          <div className="hidden items-center gap-0.5 md:flex">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={undoStack.length === 0 || busy}
              onClick={handleUndo}
              title={tr("Annuler (Ctrl+Z)", "تراجع")}
            >
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={redoStack.length === 0 || busy}
              onClick={handleRedo}
              title={tr("Rétablir (Ctrl+Shift+Z)", "إعادة")}
            >
              <Redo2 className="h-4 w-4" />
            </Button>
          </div>

          {/* Show hidden toggle */}
          <Button
            type="button"
            size="icon"
            variant={showHidden ? "secondary" : "ghost"}
            className="hidden h-8 w-8 lg:inline-flex"
            onClick={() => setShowHidden((v) => !v)}
            title={
              showHidden
                ? tr("Masquer les blocs désactivés de l'aperçu", "إخفاء الأقسام المعطلة")
                : tr("Afficher les blocs désactivés", "إظهار الأقسام المعطلة")
            }
          >
            {showHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </Button>
        </div>

        {/* Right: History + View Live + Draft + Publish + Right Panel toggle */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden h-8 w-8 md:inline-flex"
            onClick={() => setHistoryOpen(true)}
            title={tr("Historique des versions", "سجل الإصدارات")}
          >
            <History className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden h-8 w-8 md:inline-flex"
            asChild
            title={tr("Ouvrir la boutique dans un nouvel onglet", "فتح المتجر في تبويب جديد")}
          >
            <a href={`/?apercu=1&lang=${previewLang}`} target="_blank" rel="noreferrer">
              <ExternalLink className="h-4 w-4" />
            </a>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!hasUnsavedChanges || busy}
            onClick={() => draftMut.mutate()}
            className="hidden h-8 gap-1.5 text-xs sm:inline-flex"
          >
            {draftMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {tr("Brouillon", "مسودة")}
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={(!hasUnsavedChanges && !working.some((s) => s.hasDraft)) || busy}
            onClick={() => publishMut.mutate()}
            className="h-8 gap-1.5 text-xs font-bold shadow-xs"
          >
            {publishMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {tr("Publier", "نشر")}
          </Button>

          <Button
            type="button"
            size="icon"
            variant={rightOpen ? "secondary" : "ghost"}
            className="h-8 w-8 shrink-0"
            onClick={() => setRightOpen((v) => !v)}
            title={tr("Afficher/masquer l'éditeur du bloc", "إظهار/إخفاء خصائص القسم")}
          >
            <PanelRight className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* ─── 3-PANE STUDIO WORKSPACE ─── */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANE: Structure Outline + Drag-and-Drop Blocks Palette */}
        {leftOpen && (
          <aside className="w-64 shrink-0 border-e border-border bg-card xl:w-72">
            <SectionOutlineSidebar
              sections={working}
              selectedId={selectedId}
              dirtyIds={dirtyIds}
              previewLang={previewLang}
              onSelect={(id) => handleSelectSection(id, true)}
              onToggleEnabled={(id, enabled) => handlePatchSection(id, { is_enabled: enabled })}
              onReorder={handleReorder}
              onAddTemplate={(tpl) => addBlockMut.mutate({ tpl })}
              activeTab={leftTab}
              onTabChange={setLeftTab}
            />
          </aside>
        )}

        {/* CENTER PANE: LIVE INTERACTIVE STOREFRONT CANVAS */}
        <main
          className="relative flex-1 overflow-y-auto bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px] p-4 dark:bg-[radial-gradient(#334155_1px,transparent_1px)] md:p-6"
          onClick={() => setInsertMenuAfterIdx(null)}
        >
          <div className="mx-auto flex flex-col items-center">
            <div
              dir={previewLang === "ar" ? "rtl" : "ltr"}
              className={cn(
                "overflow-hidden bg-white text-black transition-[width] duration-300",
                viewportWidthClass,
              )}
            >
              {/* Storefront Top Header */}
              <StorefrontPreviewHeader
                settings={liveData.settings}
                categories={liveData.categories}
                previewLang={previewLang}
                isMobile={viewport === "mobile"}
              />

              {/* Interactive Live Sections */}
              <div className="relative">
                {working.map((section, index) => {
                  const meta = getSectionMeta(section.section_key, tr);
                  const isHero = meta.pinned;
                  const isSelected = section.id === selectedId;
                  const canDelete =
                    isTailKey(section.section_key) &&
                    !BUILTIN_BANNERS.includes(section.section_key);
                  const devTarget = deviceVisibility(section.config);
                  const deviceMismatch =
                    (devTarget === "mobile" && viewport !== "mobile") ||
                    (devTarget === "desktop" && viewport === "mobile");

                  if (!section.is_enabled && !showHidden) return null;

                  return (
                    <div key={section.id} className="relative">
                      {/* Drop zone indicator BEFORE this section (for non-hero slots) */}
                      {!isHero && (
                        <div
                          onDragOver={(e) => {
                            if (
                              e.dataTransfer.types.includes(DRAG_REORDER_MIME) ||
                              e.dataTransfer.types.includes(DRAG_TEMPLATE_MIME)
                            ) {
                              e.preventDefault();
                              setDropSlotIdx(index);
                            }
                          }}
                          onDragLeave={() => {
                            if (dropSlotIdx === index) setDropSlotIdx(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDropSlotIdx(null);
                            const reorderRaw = e.dataTransfer.getData(DRAG_REORDER_MIME);
                            if (reorderRaw) {
                              handleReorder(Number(reorderRaw), index);
                              return;
                            }
                            const tplId = e.dataTransfer.getData(DRAG_TEMPLATE_MIME);
                            if (tplId) {
                              const tpl = VISUAL_BLOCK_TEMPLATES.find((t) => t.id === tplId);
                              if (tpl) addBlockMut.mutate({ tpl, insertAtIndex: index });
                            }
                          }}
                          className={cn(
                            "transition-all",
                            dropSlotIdx === index
                              ? "my-1 flex h-12 items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/15 text-xs font-bold text-primary"
                              : "h-1",
                          )}
                        >
                          {dropSlotIdx === index &&
                            tr("Déposer le bloc ici", "أفلت القسم هنا")}
                        </div>
                      )}

                      {/* Live Interactive Section Block */}
                      <div
                        ref={(el) => {
                          if (el) sectionRefs.current.set(section.id, el);
                          else sectionRefs.current.delete(section.id);
                        }}
                        draggable={!isHero}
                        onDragStart={(e) => {
                          if (isHero) return;
                          setCanvasDragIdx(index);
                          e.dataTransfer.setData(DRAG_REORDER_MIME, String(index));
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => {
                          if (isHero) return;
                          if (
                            e.dataTransfer.types.includes(DRAG_REORDER_MIME) ||
                            e.dataTransfer.types.includes(DRAG_TEMPLATE_MIME)
                          ) {
                            e.preventDefault();
                            setDropSlotIdx(index);
                          }
                        }}
                        onDrop={(e) => {
                          if (isHero) return;
                          e.preventDefault();
                          setDropSlotIdx(null);
                          setCanvasDragIdx(null);
                          const reorderRaw = e.dataTransfer.getData(DRAG_REORDER_MIME);
                          if (reorderRaw) {
                            handleReorder(Number(reorderRaw), index);
                            return;
                          }
                          const tplId = e.dataTransfer.getData(DRAG_TEMPLATE_MIME);
                          if (tplId) {
                            const tpl = VISUAL_BLOCK_TEMPLATES.find((t) => t.id === tplId);
                            if (tpl) addBlockMut.mutate({ tpl, insertAtIndex: index });
                          }
                        }}
                        onDragEnd={() => {
                          setCanvasDragIdx(null);
                          setDropSlotIdx(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectSection(section.id, false);
                        }}
                        className={cn(
                          "group/block relative cursor-pointer transition-all",
                          isSelected
                            ? "z-10 ring-2 ring-inset ring-primary"
                            : "hover:ring-2 hover:ring-inset hover:ring-primary/45",
                          canvasDragIdx === index && "opacity-40",
                          (!section.is_enabled || deviceMismatch) && "opacity-50",
                        )}
                      >
                        {/* Floating Builder Action Bar (appears on hover or when selected) */}
                        <div
                          dir="ltr"
                          className={cn(
                            "absolute start-3 top-3 z-30 flex items-center gap-1 rounded-full bg-neutral-950/95 px-2 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur-xs transition",
                            isSelected
                              ? "opacity-100"
                              : "opacity-0 group-hover/block:opacity-100",
                          )}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!isHero && (
                            <span
                              className="flex cursor-grab items-center pe-1 text-white/70 hover:text-white active:cursor-grabbing"
                              title={tr("Glisser pour déplacer", "اسحب للتحريك")}
                            >
                              <GripVertical className="h-3.5 w-3.5" />
                            </span>
                          )}
                          <span className="max-w-[160px] truncate px-1">{meta.label}</span>

                          {!section.is_enabled && (
                            <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                              {tr("Masqué", "مخفي")}
                            </span>
                          )}
                          {deviceMismatch && (
                            <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                              {devTarget === "mobile"
                                ? tr("Mobile seul.", "للهاتف فقط")
                                : tr("PC seul.", "للحاسوب فقط")}
                            </span>
                          )}

                          <span className="mx-1 h-3.5 w-px bg-white/20" />

                          {!isHero && (
                            <>
                              <button
                                type="button"
                                disabled={index <= 1}
                                onClick={() => handleReorder(index, index - 1)}
                                className="rounded p-1 hover:bg-white/15 disabled:opacity-30"
                                title={tr("Monter", "أعلى")}
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={index >= working.length - 1}
                                onClick={() => handleReorder(index, index + 1)}
                                className="rounded p-1 hover:bg-white/15 disabled:opacity-30"
                                title={tr("Descendre", "أسفل")}
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              handlePatchSection(section.id, { is_enabled: !section.is_enabled })
                            }
                            className="rounded p-1 hover:bg-white/15"
                            title={
                              section.is_enabled
                                ? tr("Masquer", "إخفاء")
                                : tr("Afficher", "إظهار")
                            }
                          >
                            {section.is_enabled ? (
                              <Eye className="h-3 w-3" />
                            ) : (
                              <EyeOff className="h-3 w-3 text-amber-300" />
                            )}
                          </button>

                          {canDelete && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => duplicateMut.mutate(section)}
                                className="rounded p-1 hover:bg-white/15"
                                title={tr("Dupliquer", "تكرار")}
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      tr("Supprimer définitivement ce bloc ?", "حذف هذا القسم نهائياً؟"),
                                    )
                                  ) {
                                    deleteMut.mutate(section.id);
                                  }
                                }}
                                className="rounded p-1 text-rose-400 hover:bg-rose-500/20"
                                title={tr("Supprimer", "حذف")}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>

                        {/* Non-navigating content wrapper so clicking anywhere selects the block */}
                        <div className="pointer-events-none select-none">
                          <LiveSectionContent
                            section={section}
                            data={liveData}
                            previewLang={previewLang}
                            onSelectForEdit={() => handleSelectSection(section.id, false)}
                          />
                        </div>
                      </div>

                      {/* Inline "+ Ajouter un bloc ici" divider between every section */}
                      <div
                        className="group/insert relative z-20 flex h-3 items-center justify-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="h-px w-full bg-transparent transition group-hover/insert:bg-primary/50" />
                        <button
                          type="button"
                          onClick={() =>
                            setInsertMenuAfterIdx((cur) => (cur === index ? null : index))
                          }
                          className={cn(
                            "absolute inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-md transition",
                            insertMenuAfterIdx === index
                              ? "scale-100 opacity-100"
                              : "scale-90 opacity-0 group-hover/insert:scale-100 group-hover/insert:opacity-100",
                          )}
                        >
                          <Plus className="h-3 w-3" />
                          {tr("Ajouter un bloc ici", "إضافة قسم هنا")}
                        </button>

                        {/* Quick inline block picker popover */}
                        {insertMenuAfterIdx === index && (
                          <div
                            dir={locale === "ar" ? "rtl" : "ltr"}
                            className="absolute top-6 z-40 w-[340px] max-w-[92vw] rounded-2xl border border-border bg-card p-3 text-foreground shadow-2xl"
                          >
                            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold">
                              <Sparkles className="h-3.5 w-3.5 text-primary" />
                              {tr("Insérer un bloc à cet endroit", "إدراج قسم في هذا المكان")}
                            </p>
                            <div className="grid grid-cols-1 gap-1.5">
                              {VISUAL_BLOCK_TEMPLATES.map((tpl) => (
                                <button
                                  key={tpl.id}
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    addBlockMut.mutate({ tpl, insertAtIndex: index + 1 })
                                  }
                                  className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-start transition hover:border-primary hover:bg-primary/5"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold">
                                      {tr(tpl.labelFr, tpl.labelAr)}
                                    </p>
                                    <p className="truncate text-[10px] text-muted-foreground">
                                      {tr(tpl.descFr, tpl.descAr)}
                                    </p>
                                  </div>
                                  <Plus className="h-3.5 w-3.5 shrink-0 text-primary" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Storefront Footer Preview */}
              <StorefrontPreviewFooter
                settings={liveData.settings}
                previewLang={previewLang}
              />
            </div>
          </div>
        </main>

        {/* RIGHT PANE: Visual Inspector for the Selected Block */}
        {rightOpen && (
          <aside className="w-80 shrink-0 border-s border-border bg-card xl:w-[360px]">
            <SectionInspector
              section={selectedSection}
              previewLang={previewLang}
              onPreviewLangChange={setPreviewLang}
              onChange={(patch) => {
                if (selectedSection) handlePatchSection(selectedSection.id, patch);
              }}
              onDuplicate={
                selectedSection ? () => duplicateMut.mutate(selectedSection) : undefined
              }
              onDelete={
                selectedSection
                  ? () => {
                      if (
                        window.confirm(
                          tr("Supprimer définitivement ce bloc ?", "حذف هذا القسم نهائياً؟"),
                        )
                      ) {
                        deleteMut.mutate(selectedSection.id);
                      }
                    }
                  : undefined
              }
            />
          </aside>
        )}
      </div>

      {/* Version History Drawer */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side={locale === "ar" ? "left" : "right"} className="w-full max-w-lg overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle>{tr("Historique des versions", "سجل الإصدارات")}</SheetTitle>
          </SheetHeader>
          <HomepageHistory />
        </SheetContent>
      </Sheet>
    </div>
  );
}
