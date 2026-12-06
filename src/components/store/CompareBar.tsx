import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Scale, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useCompare } from "@/lib/compare";
import { getAppConfig } from "@/lib/config-center";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";

export function CompareDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { items, remove, clear } = useCompare();
  const { tr, locale } = useI18n();
  const maxItems = getAppConfig("compare.max_items") ?? 4;
  const ids = items.map((i) => i.id);

  // F-57: Fetch product category & technical specifications for row-by-row comparison
  const detailsQ = useQuery({
    queryKey: ["compare", "specs", ids.join(",")],
    enabled: open && ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: prods } = await supabase
        .from("products")
        .select("id, category_id, model, warranty")
        .in("id", ids);
      const { data: attrs } = await supabase
        .from("product_attribute_values")
        .select(
          "product_id, attribute_id, option_id, value_text, value_number, value_boolean, value_date",
        )
        .in("product_id", ids);
      const attrIds = Array.from(new Set((attrs ?? []).map((a) => a.attribute_id)));
      const optIds = Array.from(
        new Set((attrs ?? []).map((a) => a.option_id).filter((x): x is string => Boolean(x))),
      );
      const [attrDefsRes, optDefsRes] = await Promise.all([
        attrIds.length
          ? supabase
              .from("category_attributes")
              .select("id, name_fr, name_ar, display_order")
              .in("id", attrIds)
          : Promise.resolve({ data: [] }),
        optIds.length
          ? supabase
              .from("category_attribute_options")
              .select("id, label_fr, label_ar")
              .in("id", optIds)
          : Promise.resolve({ data: [] }),
      ]);
      const attrDefMap = new Map((attrDefsRes.data ?? []).map((d) => [d.id, d]));
      const optDefMap = new Map((optDefsRes.data ?? []).map((o) => [o.id, o]));
      return {
        prods: (prods ?? []) as Array<{
          id: string;
          category_id: string | null;
          model: string | null;
          warranty: string | null;
        }>,
        attrs: (attrs ?? []).map((a) => ({
          product_id: a.product_id,
          value_text: a.value_text,
          value_number: a.value_number,
          value_boolean: a.value_boolean,
          value_date: a.value_date,
          attributes: attrDefMap.get(a.attribute_id) ?? null,
          attribute_options: a.option_id ? (optDefMap.get(a.option_id) ?? null) : null,
        })),
      };
    },
  });

  const prodMap = new Map((detailsQ.data?.prods ?? []).map((p) => [p.id, p]));
  const distinctCategories = new Set(
    (detailsQ.data?.prods ?? []).map((p) => p.category_id).filter(Boolean),
  );
  const mixedCategories = distinctCategories.size > 1;

  // Build ordered unique attribute rows across compared products
  const attrRowsMap = new Map<
    string,
    { label: string; sort: number; values: Record<string, string> }
  >();
  for (const a of detailsQ.data?.attrs ?? []) {
    const label =
      locale === "ar"
        ? a.attributes?.name_ar || a.attributes?.name_fr || ""
        : a.attributes?.name_fr || "";
    if (!label) continue;
    const optVal =
      locale === "ar"
        ? a.attribute_options?.label_ar || a.attribute_options?.label_fr
        : a.attribute_options?.label_fr;
    const val =
      optVal ||
      a.value_text ||
      (a.value_number != null ? String(a.value_number) : null) ||
      (a.value_boolean != null ? (a.value_boolean ? tr("Oui", "نعم") : tr("Non", "لا")) : null) ||
      a.value_date ||
      "—";
    const entry = attrRowsMap.get(label) ?? {
      label,
      sort: a.attributes?.display_order ?? 99,
      values: {},
    };
    entry.values[a.product_id] = val;
    attrRowsMap.set(label, entry);
  }
  const attrRows = Array.from(attrRowsMap.values()).sort((a, b) => a.sort - b.sort);

  return (
    <>
      {items.length > 0 && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          className="fixed bottom-20 end-4 z-40 inline-flex h-10 items-center gap-2 rounded-full border border-black bg-black px-4 text-xs font-semibold uppercase tracking-wider text-white shadow-lg transition hover:bg-[#1a1a1a] lg:bottom-5"
        >
          <Scale className="h-3.5 w-3.5" />
          {tr(`Comparer (${items.length})`, `مقارنة (${items.length})`)}
        </button>
      )}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl rounded-none p-0">
          <DialogHeader className="flex-row items-center justify-between border-b px-5 py-4 text-start">
            <DialogTitle className="text-sm font-bold uppercase tracking-wider">
              {tr("Comparateur de produits", "مقارنة المنتجات")} ({items.length}/{maxItems})
            </DialogTitle>
            {items.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clear} className="text-xs">
                <Trash2 className="h-3.5 w-3.5" /> {tr("Vider", "مسح")}
              </Button>
            )}
          </DialogHeader>
          <div className="max-h-[75vh] overflow-x-auto p-5">
            {mixedCategories && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                {tr(
                  "Attention : ces produits appartiennent à des catégories différentes. Certains attributs techniques peuvent ne pas être comparables.",
                  "تنبيه: هذه المنتجات تنتمي إلى فئات مختلفة، قد لا تكون بعض الخصائص التقنية قابلة للمقارنة المباشرة.",
                )}
              </div>
            )}
            {items.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#666666]">
                {tr(
                  "Ajoutez des produits depuis leur fiche pour les comparer côte à côte.",
                  "أضف منتجات من صفحاتها لمقارنتها جنباً إلى جنب.",
                )}
              </div>
            ) : (
              <table className="w-full min-w-[540px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="w-36 border p-3 text-start text-xs font-semibold uppercase text-[#666666]">
                      {tr("Produit", "المنتج")}
                    </th>
                    {items.map((it) => (
                      <th key={it.id} className="relative border p-3 align-top text-start">
                        <button
                          type="button"
                          onClick={() => remove(it.id)}
                          aria-label={tr("Retirer", "إزالة")}
                          className="absolute end-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-[#f8f8f8] hover:bg-black hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <Link
                          to="/product/$slug"
                          params={{ slug: it.slug }}
                          onClick={() => onOpenChange(false)}
                          className="block space-y-2"
                        >
                          <div className="aspect-[10/13] w-28 overflow-hidden bg-[#f8f8f8]">
                            {it.image && (
                              <img
                                src={it.image}
                                alt={pickLocale(it, "name", locale)}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <p className="line-clamp-2 text-xs font-medium text-black">
                            {pickLocale(it, "name", locale)}
                          </p>
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border p-3 text-xs font-semibold uppercase text-[#666666]">
                      {tr("Marque", "العلامة")}
                    </td>
                    {items.map((it) => (
                      <td key={it.id} className="border p-3 text-xs font-semibold">
                        {it.brand || "—"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border p-3 text-xs font-semibold uppercase text-[#666666]">
                      {tr("Prix", "السعر")}
                    </td>
                    {items.map((it) => (
                      <td key={it.id} className="border p-3 font-bold text-black">
                        {formatTND(it.promo_price ?? it.price, locale)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border p-3 text-xs font-semibold uppercase text-[#666666]">
                      {tr("Disponibilité", "التوفر")}
                    </td>
                    {items.map((it) => (
                      <td key={it.id} className="border p-3 text-xs">
                        {it.in_stock ? (
                          <span className="font-semibold text-[#00ba00]">
                            {tr("En stock", "متوفر")}
                          </span>
                        ) : (
                          <span className="text-[#c42020]">{tr("Épuisé", "نفد المخزون")}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border p-3 text-xs font-semibold uppercase text-[#666666]">
                      SKU
                    </td>
                    {items.map((it) => (
                      <td key={it.id} className="border p-3 font-mono text-xs text-[#666666]">
                        {it.sku}
                      </td>
                    ))}
                  </tr>
                  {attrRows.map((row) => (
                    <tr key={row.label}>
                      <td className="border p-3 text-xs font-semibold uppercase text-[#666666]">
                        {row.label}
                      </td>
                      {items.map((it) => (
                        <td key={it.id} className="border p-3 text-xs">
                          {row.values[it.id] ?? "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {items.some((it) => prodMap.get(it.id)?.warranty) && (
                    <tr>
                      <td className="border p-3 text-xs font-semibold uppercase text-[#666666]">
                        {tr("Garantie", "الضمان")}
                      </td>
                      {items.map((it) => (
                        <td key={it.id} className="border p-3 text-xs">
                          {prodMap.get(it.id)?.warranty || "—"}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
