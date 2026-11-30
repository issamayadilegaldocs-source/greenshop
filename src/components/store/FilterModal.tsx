import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Check, Loader2, Search, Tag } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  /** true while a debounced change or the server request is in flight */
  pending: boolean;
  brands: { name: string; count: number }[];
  facets: Facet[];
  draft: FilterDraft;
  onChange: (next: FilterDraft) => void;
  onClear: () => void;
};

const toggle = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

function Box({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[4px] border transition-all duration-150",
        on ? "scale-100 border-black bg-black text-white" : "border-[#cfcfcf] bg-white",
      )}
    >
      <Check
        className={cn("h-3 w-3 transition-transform duration-150", on ? "scale-100" : "scale-0")}
      />
    </span>
  );
}

/** Drest-style filter dialog: instant local selection, server applies after a short debounce. */
export function FilterModal(p: Props) {
  const { tr, locale } = useI18n();
  const { draft } = p;
  const tabs = useMemo(
    () => [
      ...p.facets.map((f) => ({
        key: f.id,
        label: pickLocale(f, "name", locale),
        n: (draft.f[f.id] ?? []).length,
      })),
      ...(p.brands.length > 0
        ? [{ key: "brand", label: tr("Marque", "العلامة"), n: draft.b.length }]
        : []),
      {
        key: "price",
        label: tr("Prix", "السعر"),
        n: (draft.min !== undefined ? 1 : 0) + (draft.max !== undefined ? 1 : 0),
      },
    ],
    [p.brands.length, p.facets, locale, tr, draft],
  );
  const [tab, setTab] = useState<string>("");
  const [brandQ, setBrandQ] = useState("");
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "price");
  const facet = p.facets.find((f) => f.id === active);
  const activeCount =
    tabs.reduce((s, t) => s + t.n, 0) + (draft.sale ? 1 : 0) + (draft.stock ? 1 : 0);

  const brandList = p.brands.filter((b) =>
    b.name.toLowerCase().includes(brandQ.trim().toLowerCase()),
  );

  function submitPrice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const num = (k: string) => {
      const v = String(fd.get(k) ?? "").trim();
      return v === "" || Number.isNaN(Number(v)) ? undefined : Number(v);
    };
    p.onChange({ ...draft, min: num("min"), max: num("max") });
  }

  const chip = (on: boolean, label: string, onClick: () => void, icon = false) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 border px-3.5 py-2.5 text-xs font-semibold transition-all duration-150 active:scale-95",
        on ? "border-black bg-black text-white" : "bg-white hover:border-black",
      )}
    >
      {icon && <Tag className="h-3.5 w-3.5" />}
      {label}
    </button>
  );

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent className="flex h-[min(640px,90vh)] w-[min(840px,94vw)] max-w-none flex-col gap-0 overflow-hidden rounded-2xl p-0 duration-300 data-[state=closed]:duration-200 sm:max-w-none">
        <DialogHeader className="flex-row items-center gap-3 border-b px-7 py-5 text-start">
          <DialogTitle className="text-2xl font-bold">{tr("Filtres", "التصفية")}</DialogTitle>
          {activeCount > 0 && (
            <span className="animate-in zoom-in-50 rounded-full bg-black px-2.5 py-0.5 text-[11px] font-bold text-white">
              {activeCount} {tr("actifs", "نشط")}
            </span>
          )}
        </DialogHeader>
        <div className="flex gap-2 border-b px-7 py-3">
          {chip(
            draft.sale,
            tr("En Soldes", "التخفيضات"),
            () => p.onChange({ ...draft, sale: !draft.sale }),
            true,
          )}
          {chip(draft.stock, tr("En stock", "متوفر"), () =>
            p.onChange({ ...draft, stock: !draft.stock }),
          )}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[150px_minmax(0,1fr)] sm:grid-cols-[190px_minmax(0,1fr)]">
          <ul className="overflow-y-auto bg-muted/40 text-[13px]">
            {tabs.map((t) => (
              <li key={t.key}>
                <button
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "flex w-full items-center justify-between border-s-[3px] px-4 py-3.5 text-start transition-all duration-200",
                    active === t.key
                      ? "border-black bg-white font-semibold"
                      : "border-transparent text-muted-foreground hover:bg-white/60",
                  )}
                >
                  <span className="truncate">{t.label}</span>
                  {t.n > 0 && (
                    <span className="animate-in zoom-in-50 ms-2 grid h-5 min-w-5 place-items-center rounded-full bg-black px-1 text-[10px] font-bold text-white">
                      {t.n}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <div
            key={active}
            className="animate-in fade-in slide-in-from-right-3 overflow-y-auto p-6 duration-200"
          >
            {active === "brand" && (
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {tr("Marque", "العلامة")}
                </p>
                <div className="relative mb-3">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={brandQ}
                    onChange={(e) => setBrandQ(e.target.value)}
                    placeholder={tr("Rechercher une marque", "ابحث عن علامة")}
                    className="h-11 rounded-full bg-muted/50 ps-10"
                  />
                </div>
                <ul className="space-y-0.5">
                  {brandList.map((b) => {
                    const on = draft.b.includes(b.name);
                    return (
                      <li key={b.name}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => p.onChange({ ...draft, b: toggle(draft.b, b.name) })}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-start text-sm transition-colors",
                            on ? "bg-muted/60 font-semibold" : "hover:bg-muted/40",
                          )}
                        >
                          <Box on={on} />
                          <span className="flex-1">{b.name}</span>
                          <span className="text-xs text-muted-foreground">{b.count}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {facet && (
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {pickLocale(facet, "name", locale)}
                </p>
                <ul className="space-y-0.5">
                  {facet.options.map((o) => {
                    const on = (draft.f[facet.id] ?? []).includes(o.id);
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() =>
                            p.onChange({
                              ...draft,
                              f: { ...draft.f, [facet.id]: toggle(draft.f[facet.id] ?? [], o.id) },
                            })
                          }
                          className={cn(
                            "flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-start text-sm transition-colors",
                            on ? "bg-muted/60 font-semibold" : "hover:bg-muted/40",
                          )}
                        >
                          <Box on={on} />
                          {facet.type === "color" && o.color_hex && (
                            <span
                              className="h-4 w-4 rounded-full border"
                              style={{ backgroundColor: o.color_hex }}
                            />
                          )}
                          <span>{(locale === "ar" && o.label_ar) || o.label_fr || o.value}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {active === "price" && (
              <form onSubmit={submitPrice} key={`${draft.min}-${draft.max}`}>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {tr("Prix (DT)", "السعر (د.ت)")}
                </p>
                <div className="flex items-center gap-3">
                  <Input
                    name="min"
                    type="number"
                    min={0}
                    placeholder="Min"
                    defaultValue={draft.min ?? ""}
                    className="h-11 rounded-lg"
                  />
                  <span>–</span>
                  <Input
                    name="max"
                    type="number"
                    min={0}
                    placeholder="Max"
                    defaultValue={draft.max ?? ""}
                    className="h-11 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="mt-4 border border-black px-5 py-2.5 text-xs font-semibold uppercase transition hover:bg-black hover:text-white active:scale-95"
                >
                  {tr("Appliquer", "تطبيق")}
                </button>
              </form>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 border-t px-7 py-4">
          <button
            type="button"
            onClick={() => p.onOpenChange(false)}
            className="flex h-12 flex-1 items-center justify-center gap-2 bg-black text-sm font-semibold text-white shadow-md transition active:scale-[0.99]"
          >
            {p.pending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                {tr(`Voir ${p.total} articles`, `عرض ${p.total} منتج`)}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </>
            )}
          </button>
          <button
            type="button"
            onClick={p.onClear}
            className="h-12 w-40 border text-xs font-semibold uppercase transition hover:border-black active:scale-95"
          >
            {tr("Effacer", "مسح")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
