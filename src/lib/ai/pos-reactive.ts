export type PosCatalogItem = {
  id: string;
  sku: string;
  price: number;
  promo_price: number | null;
  product_name: string;
  category_id?: string | null;
  category_name?: string | null;
  available: number;
};

export type PosCrossSellSuggestion = {
  item: PosCatalogItem;
  reasonFr: string;
  reasonAr: string;
};

function effectivePrice(item: Pick<PosCatalogItem, "price" | "promo_price">): number {
  return item.promo_price != null && item.promo_price > 0 && item.promo_price < item.price
    ? item.promo_price
    : item.price;
}

function tokenizeName(text: string): Set<string> {
  return new Set(
    (text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9\u0600-\u06ff]+/)
      .filter((t) => t.length >= 3),
  );
}

/**
 * Pure < 1 ms in-memory cross-sell recommender for the POS checkout panel.
 * Never blocks barcode scanning or triggers network calls.
 */
export function computePosCrossSell(
  cart: readonly (PosCatalogItem & { qty: number })[],
  catalog: readonly PosCatalogItem[],
  limit = 2,
): PosCrossSellSuggestion[] {
  if (cart.length === 0 || catalog.length === 0) return [];

  const inCartIds = new Set(cart.map((c) => c.id));
  const cartCategories = new Set(cart.map((c) => c.category_id).filter(Boolean));
  const cartSubtotal = cart.reduce((s, c) => s + effectivePrice(c) * c.qty, 0);
  const idealAddonMax = Math.max(35, cartSubtotal * 0.75);

  const scored = catalog
    .filter((v) => v.available > 0 && !inCartIds.has(v.id))
    .map((v) => {
      const unit = effectivePrice(v);
      let score = 0;
      let reasonFr = "Article complémentaire en stock";
      let reasonAr = "منتج مكمّل متوفر في المخزون";

      // Prefer complementary category over identical category for add-on diversity
      if (v.category_id && !cartCategories.has(v.category_id)) {
        score += 25;
        if (v.category_name) {
          reasonFr = `Complément ${v.category_name}`;
          reasonAr = `مكمّل (${v.category_name})`;
        }
      } else if (v.category_id && cartCategories.has(v.category_id)) {
        score += 12;
      }

      // Impulse-friendly price bracket relative to current ticket
      if (unit <= idealAddonMax && unit >= 8) {
        score += 30;
        if (v.promo_price != null && v.promo_price < v.price) {
          score += 12;
          reasonFr = "Prix promo comptoir · ajout rapide";
          reasonAr = "عرض خاص في الصندوق · إضافة سريعة";
        }
      } else {
        score -= Math.min(20, Math.abs(unit - idealAddonMax) / 10);
      }

      // Healthy stock bonus
      score += Math.min(10, v.available);

      return { item: v, score, reasonFr, reasonAr };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(({ item, reasonFr, reasonAr }) => ({
    item,
    reasonFr,
    reasonAr,
  }));
}

/**
 * Pure < 1 ms out-of-stock substitute finder when a cashier scans or searches an exhausted SKU.
 */
export function findPosOutOfStockAlternatives(
  target: PosCatalogItem,
  catalog: readonly PosCatalogItem[],
  limit = 2,
): PosCatalogItem[] {
  const targetPrice = effectivePrice(target);
  const targetTokens = tokenizeName(target.product_name);

  return catalog
    .filter((v) => v.id !== target.id && v.available > 0)
    .map((v) => {
      const vPrice = effectivePrice(v);
      let score = 0;
      if (target.category_id && v.category_id === target.category_id) {
        score += 45;
      }
      const vTokens = tokenizeName(v.product_name);
      for (const tok of targetTokens) {
        if (vTokens.has(tok)) score += 15;
      }
      const priceDiffRatio = targetPrice > 0 ? Math.abs(vPrice - targetPrice) / targetPrice : 0.5;
      score += Math.max(0, 30 - priceDiffRatio * 40);
      return { item: v, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}
