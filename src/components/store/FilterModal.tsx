import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Search, Tag } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Facet } from "@/lib/shop.functions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number;
  brands: { name: string; count: number }[];
  facets: Facet[];
  filters: Record<string, string[]>;
  selectedBrands: string[];
  sale: boolean;
  min: number | undefined;
  max: number | undefined;
  onToggleBrand: (name: string) => void;
  onToggleOption: (attr: string, opt: string) => void;
  onSale: (on: boolean) => void;
  onPrice: (min: number | undefined, max: number | undefined) => void;
  onClear: () => void;
};

/** Centered filter dialog: tab list on the left, options on the right, "Voir N articles" footer. */
export function FilterModal(p: Props) {
  const { tr, locale } = useI18n();
  const tabs = useMemo(
    () => [
      ...(p.brands.length > 0 ? [{ key: "brand", label: tr("Marque", "العلامة") }] : []),
      ...p.facets.map((f) => ({ key: f.id, label: pickLocale(f, "name", locale) })),
      { key: "price", label: tr("Prix", "السعر") },
    ],
    [p.brands.length, p.facets, locale, tr],
  );
  const [tab, setTab] = useState<string>(tabs[0]?.key ?? "price");
  const [brandQ, setBrandQ] = useState("");
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "price");
  const facet = p.facets.find((f) => f.id === active);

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
    p.onPrice(num("min"), num("max"));
  }

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent className="flex h-[min(620px,90vh)] w-[min(820px,94vw)] max-w-none flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-none">
        <DialogHeader className="border-b px-7 py-5 text-start">
          <DialogTitle className="text-xl font-semibold">{tr("Filtres", "التصفية")}</DialogTitle>
        </DialogHeader>
        <div className="border-b px-7 py-3">
          <button
            type="button"
            onClick={() => p.onSale(!p.sale)}
            className={cn(
              "inline-flex items-center gap-2 border px-3 py-2 text-xs font-semibold transition",
              p.sale ? "border-black bg-black text-white" : "bg-white hover:border-black",
            )}
          >
            <Tag className="h-3.5 w-3.5" />
            {tr("En Soldes", "التخفيضات")}
          </button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[170px_minmax(0,1fr)]">
          <ul className="overflow-y-auto bg-muted/40 text-[13px]">
            {tabs.map((t) => (
              <li key={t.key}>
                <button
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "w-full border-s-2 px-4 py-3 text-start transition",
                    active === t.key
                      ? "border-black bg-white font-semibold"
                      : "border-transparent text-muted-foreground hover:bg-white/60",
                  )}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="overflow-y-auto p-6">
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
                    className="h-10 rounded-full bg-muted/50 ps-9"
                  />
                </div>
                <ul className="space-y-1">
                  {brandList.map((b) => (
                    <li key={b.name}>
                      <label className="flex cursor-pointer items-center gap-3 py-1.5 text-[13px]">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-black"
                          checked={p.selectedBrands.includes(b.name)}
                          onChange={() => p.onToggleBrand(b.name)}
                        />
                        <span className="flex-1">{b.name}</span>
                        <span className="text-xs text-muted-foreground">{b.count}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {facet && (
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {pickLocale(facet, "name", locale)}
                </p>
                <ul className="space-y-1">
                  {facet.options.map((o) => {
                    const on = (p.filters[facet.id] ?? []).includes(o.id);
                    return (
                      <li key={o.id}>
                        <label className="flex cursor-pointer items-center gap-3 py-1.5 text-[13px]">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-black"
                            checked={on}
                            onChange={() => p.onToggleOption(facet.id, o.id)}
                          />
                          {facet.type === "color" && o.color_hex && (
                            <span
                              className="h-4 w-4 rounded-full border"
                              style={{ backgroundColor: o.color_hex }}
                            />
                          )}
                          <span>{(locale === "ar" && o.label_ar) || o.label_fr || o.value}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {active === "price" && (
              <form onSubmit={submitPrice} key={`${p.min}-${p.max}`}>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {tr("Prix (DT)", "السعر (د.ت)")}
                </p>
                <div className="flex items-center gap-3">
                  <Input
                    name="min"
                    type="number"
                    min={0}
                    placeholder="Min"
                    defaultValue={p.min ?? ""}
                    className="h-10 rounded-none"
                  />
                  <span>–</span>
                  <Input
                    name="max"
                    type="number"
                    min={0}
                    placeholder="Max"
                    defaultValue={p.max ?? ""}
                    className="h-10 rounded-none"
                  />
                </div>
                <button
                  type="submit"
                  className="mt-4 border border-black px-4 py-2 text-xs font-semibold uppercase hover:bg-black hover:text-white"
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
            className="flex h-11 flex-1 items-center justify-center gap-2 bg-black text-xs font-semibold text-white"
          >
            {tr(`Voir ${p.total} articles`, `عرض ${p.total} منتج`)}{" "}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </button>
          <button
            type="button"
            onClick={p.onClear}
            className="h-11 w-44 border text-xs font-semibold uppercase text-muted-foreground hover:text-foreground"
          >
            {tr("Effacer", "مسح")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
