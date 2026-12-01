import { Link } from "@tanstack/react-router";
import { Scale, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompare } from "@/lib/compare";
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
              {tr("Comparateur de produits", "مقارنة المنتجات")} ({items.length}/4)
            </DialogTitle>
            {items.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clear} className="text-xs">
                <Trash2 className="h-3.5 w-3.5" /> {tr("Vider", "مسح")}
              </Button>
            )}
          </DialogHeader>
          <div className="max-h-[75vh] overflow-x-auto p-5">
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
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
