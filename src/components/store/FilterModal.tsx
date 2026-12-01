/**
 * FilterModal — drest.tn-style filter modal.
 *
 * Layout (matches drest.tn screenshot):
 *   Header:  "Filtres" + "<N> actifs" black pill + × close
 *   Chips:   "En Soldes" (Tag icon) / "En stock" rounded-md chips
 *   Body:    2-col grid — left nav rail (#f7f7f7) | right content (white)
 *     Left:   stacked tab buttons (Couleur -> Marque -> Prix -> ...)
 *             active = white bg + 3px black left border + bold + count pill
 *     Right:  uppercase tab title + search box (Marque) + checkbox / swatch list
 *   Footer:  "Voir N articles →" (black) + "EFFACER" (outline)
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Loader2, Search, Tag, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Facet } from "@/lib/shop.functions";

export type FilterDraft = {
  b: string[];
  sale: boolean;
  stock: boolean;
  f: Record<string, string[]>;
  min: number | undefined;
  max: number | undefined;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number;
  /** true while a debounced change or server request is in flight */
  pending: boolean;
  brands: { name: string; count: number }[];
  facets: Facet[];
  draft: FilterDraft;
  onChange: (next: FilterDraft) => void;
  onConfirm?: () => void;
  onClear: () => void;
};

const toggle = (list: string[], v: string): string[] =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

function DrestCheckbox({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[4px] border transition-all duration-150",
        on ? "border-black bg-black text-white" : "border-[#d4d4d4] bg-white",
      )}
    >
      <Check
        className={cn("h-3 w-3 transition-transform duration-150", on ? "scale-100" : "scale-0")}
      />
    </span>
  );
}

export function FilterModal(p: Props) {
  const { tr, locale } = useI18n();
  const { draft, open, onOpenChange, onConfirm } = p;

  const tabs = useMemo(() => {
    const colorFacets = p.facets.filter((f) => f.type === "color");
    const otherFacets = p.facets.filter((f) => f.type !== "color");
    const toTab = (f: Facet) => ({
      key: f.id,
      label: pickLocale(f, "name", locale),
      n: (draft.f[f.id] ?? []).length,
    });
    return [
      ...colorFacets.map(toTab),
      ...(p.brands.length > 0
        ? [{ key: "brand", label: tr("Marque", "العلامة"), n: draft.b.length }]
        : []),
      {
        key: "price",
        label: tr("Prix", "السعر"),
        n: (draft.min !== undefined ? 1 : 0) + (draft.max !== undefined ? 1 : 0),
      },
      ...otherFacets.map(toTab),
    ];
  }, [p.brands.length, p.facets, locale, tr, draft]);

  const [tab, setTab] = useState<string>("");
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "price");
  const facet = p.facets.find((f) => f.id === active);

  const [brandQ, setBrandQ] = useState("");
  const brandList = p.brands.filter((b) =>
    b.name.toLowerCase().includes(brandQ.trim().toLowerCase()),
  );

  const activeCount =
    tabs.reduce((s, t) => s + t.n, 0) + (draft.sale ? 1 : 0) + (draft.stock ? 1 : 0);

  function submitPrice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const num = (k: string) => {
      const v = String(fd.get(k) ?? "").trim();
      return v === "" || Number.isNaN(Number(v)) ? undefined : Number(v);
    };
    p.onChange({ ...draft, min: num("min"), max: num("max") });
  }

  // Custom mounted + visible state drives GPU-accelerated slide-up on mobile and fade+scale on desktop.
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(closeTimer.current);
    if (open) {
      setMounted(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
    } else {
      setVisible(false);
      closeTimer.current = setTimeout(() => setMounted(false), 300);
    }
    return () => clearTimeout(closeTimer.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onConfirm?.();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onOpenChange, onConfirm]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!mounted) return null;

  const confirmAndClose = () => {
    p.onConfirm?.();
    p.onOpenChange(false);
  };

  return (
    <>
      <div
        aria-hidden
        onClick={confirmAndClose}
        className={cn(
          "fixed inset-0 z-50 bg-black/50 transition-opacity duration-300 ease-out",
          visible ? "opacity-100" : "opacity-0",
        )}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr("Filtres", "التصفية")}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden bg-white shadow-2xl transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          "bottom-0 left-0 right-0 max-h-[92vh] rounded-t-2xl",
          "sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:h-[min(640px,90vh)] sm:w-[min(820px,94vw)] sm:rounded-2xl",
          visible
            ? "translate-y-0 opacity-100 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:scale-100"
            : "translate-y-full opacity-0 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:scale-95",
        )}
      >
        <div className="flex shrink-0 items-center gap-3 px-6 pb-3.5 pt-5">
          <h2 className="text-[22px] font-bold leading-none text-black">
            {tr("Filtres", "التصفية")}
          </h2>
          {activeCount > 0 && (
            <span className="rounded-full bg-black px-2.5 py-0.5 text-[11px] font-bold text-white">
              {activeCount} {activeCount > 1 ? tr("actifs", "نشط") : tr("actif", "نشط")}
            </span>
          )}
          <button
            type="button"
            aria-label={tr("Fermer", "إغلاق")}
            onClick={confirmAndClose}
            className="ms-auto grid h-8 w-8 place-items-center rounded-full text-[#666] transition hover:bg-[#f5f5f5] hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 border-b border-[#ececec] px-6 pb-3.5">
          <button
            type="button"
            aria-pressed={draft.sale}
            onClick={() => p.onChange({ ...draft, sale: !draft.sale })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-all duration-150 active:scale-95",
              draft.sale
                ? "border-black bg-black text-white"
                : "border-[#e0e0e0] bg-white text-[#222] hover:border-black",
            )}
          >
            <Tag className="h-3.5 w-3.5" />
            {tr("En Soldes", "التخفيضات")}
          </button>
          <button
            type="button"
            aria-pressed={draft.stock}
            onClick={() => p.onChange({ ...draft, stock: !draft.stock })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-all duration-150 active:scale-95",
              draft.stock
                ? "border-black bg-black text-white"
                : "border-[#e0e0e0] bg-white text-[#222] hover:border-black",
            )}
          >
            {tr("En stock", "متوفر")}
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[135px_minmax(0,1fr)] sm:grid-cols-[185px_minmax(0,1fr)]">
          <ul className="overflow-y-auto border-e border-[#ececec] bg-[#f7f7f7] text-[13px]">
            {tabs.map((t) => {
              const isActive = active === t.key;
              return (
                <li key={t.key}>
                  <button
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={cn(
                      "flex w-full items-center gap-2 border-s-[3px] px-4 py-3.5 text-start transition-colors duration-150",
                      isActive
                        ? "border-black bg-white font-semibold text-black"
                        : "border-transparent text-[#555] hover:bg-white/60 hover:text-black",
                    )}
                  >
                    <span className="flex-1 truncate">{t.label}</span>
                    {t.n > 0 && (
                      <span className="ms-auto grid h-5 min-w-5 place-items-center rounded-full bg-black px-1 text-[10px] font-bold text-white">
                        {t.n}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div
            key={active}
            className="animate-in fade-in slide-in-from-right-2 overflow-y-auto px-5 py-5 text-sm duration-150 sm:px-6"
          >
            {active === "brand" && (
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-[#777]">
                  {tr("Marque", "العلامة")}
                </p>
                <div className="relative mb-3">
                  <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#999]" />
                  <Input
                    value={brandQ}
                    onChange={(e) => setBrandQ(e.target.value)}
                    placeholder={tr("Rechercher une marque", "ابحث عن علامة")}
                    className="h-11 rounded-full border-transparent bg-[#f4f4f4] ps-10 text-sm placeholder:text-[#999] focus-visible:border-black focus-visible:bg-white focus-visible:ring-0"
                  />
                </div>
                <ul className="space-y-1">
                  {brandList.map((b) => {
                    const on = draft.b.includes(b.name);
                    return (
                      <li key={b.name}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => p.onChange({ ...draft, b: toggle(draft.b, b.name) })}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-start text-[13px] transition-colors",
                            on
                              ? "bg-[#f6f6f6] font-semibold text-black"
                              : "text-[#222] hover:bg-[#fafafa]",
                          )}
                        >
                          <DrestCheckbox on={on} />
                          <span className="flex-1 truncate">{b.name}</span>
                        </button>
                      </li>
                    );
                  })}
                  {brandList.length === 0 && (
                    <p className="py-6 text-center text-xs text-[#999]">
                      {tr("Aucune marque trouvée", "لا توجد علامة")}
                    </p>
                  )}
                </ul>
              </div>
            )}

            {facet && (
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-[#777]">
                  {pickLocale(facet, "name", locale)}
                </p>
                {facet.type === "color" ? (
                  <ul className="space-y-1">
                    {facet.options.map((o) => {
                      const on = (draft.f[facet.id] ?? []).includes(o.id);
                      const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                      return (
                        <li key={o.id}>
                          <button
                            type="button"
                            aria-pressed={on}
                            onClick={() =>
                              p.onChange({
                                ...draft,
                                f: {
                                  ...draft.f,
                                  [facet.id]: toggle(draft.f[facet.id] ?? [], o.id),
                                },
                              })
                            }
                            className={cn(
                              "flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-start text-[13px] transition-colors",
                              on
                                ? "bg-[#f6f6f6] font-semibold text-black"
                                : "text-[#222] hover:bg-[#fafafa]",
                            )}
                          >
                            <DrestCheckbox on={on} />
                            {o.color_hex && (
                              <span
                                className="h-4 w-4 shrink-0 rounded-full border border-[#d0d0d0]"
                                style={{ backgroundColor: o.color_hex }}
                              />
                            )}
                            <span className="flex-1 truncate">{label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <ul className="space-y-1">
                    {facet.options.map((o) => {
                      const on = (draft.f[facet.id] ?? []).includes(o.id);
                      const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                      return (
                        <li key={o.id}>
                          <button
                            type="button"
                            aria-pressed={on}
                            onClick={() =>
                              p.onChange({
                                ...draft,
                                f: {
                                  ...draft.f,
                                  [facet.id]: toggle(draft.f[facet.id] ?? [], o.id),
                                },
                              })
                            }
                            className={cn(
                              "flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-start text-[13px] transition-colors",
                              on
                                ? "bg-[#f6f6f6] font-semibold text-black"
                                : "text-[#222] hover:bg-[#fafafa]",
                            )}
                          >
                            <DrestCheckbox on={on} />
                            <span className="flex-1 truncate">{label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {active === "price" && (
              <form onSubmit={submitPrice} key={`${draft.min}-${draft.max}`}>
                <p className="mb-4 text-[11px] font-semibold uppercase tracking-widest text-[#777]">
                  {tr("Prix (DT)", "السعر (د.ت)")}
                </p>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="mb-1 block text-[11px] font-semibold uppercase text-[#888]">
                      Min
                    </label>
                    <Input
                      name="min"
                      type="number"
                      min={0}
                      placeholder="0"
                      defaultValue={draft.min ?? ""}
                      className="h-11 rounded-md border-[#dcdcdc] bg-[#fafafa] text-sm"
                    />
                  </div>
                  <span className="mt-5 text-[#aaa]">—</span>
                  <div className="flex-1">
                    <label className="mb-1 block text-[11px] font-semibold uppercase text-[#888]">
                      Max
                    </label>
                    <Input
                      name="max"
                      type="number"
                      min={0}
                      placeholder="∞"
                      defaultValue={draft.max ?? ""}
                      className="h-11 rounded-md border-[#dcdcdc] bg-[#fafafa] text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="mt-5 h-11 w-full rounded-md border border-black text-xs font-bold uppercase tracking-wider text-black transition hover:bg-black hover:text-white active:scale-[0.99]"
                >
                  {tr("Appliquer", "تطبيق")}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 border-t border-[#ececec] bg-white px-6 py-4">
          <button
            type="button"
            onClick={confirmAndClose}
            className="flex h-12 flex-[2] items-center justify-center gap-2 bg-black px-4 text-sm font-medium text-white transition hover:bg-[#1a1a1a] active:scale-[0.99]"
          >
            <span>{tr(`Voir ${p.total} articles`, `عرض ${p.total} منتج`)}</span>
            {p.pending ? (
              <Loader2 className="h-4 w-4 animate-spin opacity-80" />
            ) : (
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            )}
          </button>
          <button
            type="button"
            onClick={p.onClear}
            className="h-12 w-32 border border-[#d4d4d4] bg-white text-xs font-bold uppercase tracking-wider text-black transition hover:border-black active:scale-[0.98] sm:w-44"
          >
            {tr("Effacer", "مسح")}
          </button>
        </div>
      </div>
    </>
  );
}
