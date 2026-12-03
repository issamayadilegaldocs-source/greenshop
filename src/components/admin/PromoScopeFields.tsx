import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";

export type PromoScope = {
  category_id: string;
  product_ids: string[];
  max_uses_per_customer: string;
};
export const EMPTY_SCOPE: PromoScope = {
  category_id: "",
  product_ids: [],
  max_uses_per_customer: "",
};

/** What a coupon covers and how often one customer may use it (cahier des charges §10). */
export function PromoScopeFields({
  value,
  onChange,
}: {
  value: PromoScope;
  onChange: (v: PromoScope) => void;
}) {
  const { tr } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "promos", "scope-options"],
    queryFn: async () => {
      const [categories, products] = await Promise.all([
        supabase.from("categories").select("id, name_fr").order("name_fr"),
        // ponytail: first 1000 products by name; add a search box beyond that.
        supabase.from("products").select("id, name_fr, sku").order("name_fr").limit(1000),
      ]);
      if (categories.error) throw categories.error;
      if (products.error) throw products.error;
      return { categories: categories.data, products: products.data };
    },
  });
  const select = "w-full rounded-md border bg-background px-2 text-sm";

  return (
    <>
      <div className="space-y-1">
        <Label htmlFor="promo-category">{tr("Limité à la catégorie", "محصور في القسم")}</Label>
        <select
          id="promo-category"
          className={`h-9 ${select}`}
          value={value.category_id}
          onChange={(e) => onChange({ ...value, category_id: e.target.value })}
        >
          <option value="">{tr("Toutes les catégories", "كل الأقسام")}</option>
          {q.data?.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name_fr}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="promo-per-customer">
          {tr("Utilisations par client", "الاستعمال لكل حريف")}
        </Label>
        <Input
          id="promo-per-customer"
          type="number"
          min={1}
          placeholder={tr("Illimité", "غير محدود")}
          value={value.max_uses_per_customer}
          onChange={(e) => onChange({ ...value, max_uses_per_customer: e.target.value })}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="promo-products">
          {tr(
            "Limité aux produits (aucun choisi : tous ; Ctrl pour plusieurs)",
            "محصور في منتجات (بدون اختيار: الكل)",
          )}
        </Label>
        <select
          id="promo-products"
          multiple
          size={5}
          className={select}
          value={value.product_ids}
          onChange={(e) =>
            onChange({
              ...value,
              product_ids: Array.from(e.target.selectedOptions, (o) => o.value),
            })
          }
        >
          {q.data?.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name_fr} · {p.sku}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
