import { recordVisitStep } from "@/lib/marketing/visits";
import { getAppConfig } from "@/lib/config-center";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type CartItem = {
  variantId: string;
  productId: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  label_fr: string;
  label_ar: string;
  image: string | null;
  /** price the shopper saw when adding; the server recomputes at checkout */
  unitPrice: number;
  qty: number;
  /** Optional bundle metadata when this line belongs to a product pack */
  bundleId?: string | null;
  bundleGroupId?: string | null;
  bundleName_fr?: string | null;
  bundleName_ar?: string | null;
  bundlePrice?: number | null;
  bundleComparePrice?: number | null;
  /** Component quantity per single pack (default 1) */
  bundleComponentQty?: number | null;
};

export type AddBundleInput = {
  bundleId: string;
  name_fr: string;
  name_ar: string | null;
  bundlePrice: number;
  comparePrice: number;
  components: Array<
    Omit<CartItem, "qty" | "bundleId" | "bundleGroupId"> & { componentQty?: number }
  >;
};

export const MAX_LINE_QTY = 20;
const STORAGE_KEY = "maison-noura.cart.v1";

type CartCtx = {
  items: CartItem[];
  ready: boolean;
  count: number;
  subtotal: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  openDrawer: () => void;
  add: (item: Omit<CartItem, "qty">, qty: number) => void;
  addBundle: (bundle: AddBundleInput, packQty?: number) => void;
  setQty: (variantId: string, qty: number) => void;
  setBundleQty: (bundleGroupId: string, packQty: number) => void;
  remove: (variantId: string) => void;
  removeBundle: (bundleGroupId: string) => void;
  clear: () => void;
};

const Ctx = createContext<CartCtx | null>(null);

export function clampQty(qty: number, max = getAppConfig("cart.max_line_qty")) {
  if (!Number.isFinite(qty)) return 1;
  return Math.max(1, Math.min(Math.floor(qty), Math.max(1, max)));
}

/** Adds qty to an existing line or appends a new one, never above MAX_LINE_QTY. */
export function mergeCartItem(
  items: CartItem[],
  item: Omit<CartItem, "qty">,
  qty: number,
): CartItem[] {
  const groupKey = item.bundleGroupId ?? null;
  const existing = items.find(
    (i) => i.variantId === item.variantId && (i.bundleGroupId ?? null) === groupKey,
  );
  if (existing)
    return items.map((i) =>
      i.variantId === item.variantId && (i.bundleGroupId ?? null) === groupKey
        ? { ...i, ...item, qty: clampQty(i.qty + qty) }
        : i,
    );
  return [...items, { ...item, qty: clampQty(qty) }];
}

export function computeBundleAwareSubtotal(items: CartItem[]): number {
  const seenGroups = new Set<string>();
  let total = 0;
  for (const item of items) {
    if (item.bundleGroupId && item.bundlePrice != null) {
      if (seenGroups.has(item.bundleGroupId)) continue;
      seenGroups.add(item.bundleGroupId);
      const compQty = Math.max(1, item.bundleComponentQty ?? 1);
      const packQty = Math.max(1, Math.round(item.qty / compQty));
      total += item.bundlePrice * packQty;
    } else {
      total += item.qty * item.unitPrice;
    }
  }
  return Math.round(total * 1000) / 1000;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CartItem[];
        if (Array.isArray(parsed))
          setItems(
            parsed.filter((i) => i && typeof i.variantId === "string" && i.qty > 0).slice(0, 50),
          );
      }
    } catch {
      /* ignore corrupted cart */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items, ready]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      try {
        setItems(e.newValue ? (JSON.parse(e.newValue) as CartItem[]) : []);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const add = useCallback((item: Omit<CartItem, "qty">, qty: number) => {
    recordVisitStep("cart");
    setItems((prev) => mergeCartItem(prev, item, qty));
  }, []);
  const addBundle = useCallback((bundle: AddBundleInput, packQty = 1) => {
    recordVisitStep("cart");
    const safePacks = clampQty(packQty);
    setItems((prev) => {
      const existingGroup = prev.find((i) => i.bundleId === bundle.bundleId && i.bundleGroupId);
      const groupId = existingGroup?.bundleGroupId ?? `bundle:${bundle.bundleId}`;
      let next = prev;
      for (const comp of bundle.components) {
        const compQty = Math.max(1, comp.componentQty ?? 1);
        next = mergeCartItem(
          next,
          {
            variantId: comp.variantId,
            productId: comp.productId,
            slug: comp.slug,
            name_fr: comp.name_fr,
            name_ar: comp.name_ar,
            label_fr: comp.label_fr,
            label_ar: comp.label_ar,
            image: comp.image,
            unitPrice: comp.unitPrice,
            bundleId: bundle.bundleId,
            bundleGroupId: groupId,
            bundleName_fr: bundle.name_fr,
            bundleName_ar: bundle.name_ar,
            bundlePrice: bundle.bundlePrice,
            bundleComparePrice: bundle.comparePrice,
            bundleComponentQty: compQty,
          },
          compQty * safePacks,
        );
      }
      return next;
    });
  }, []);
  const setQty = useCallback(
    (variantId: string, qty: number) =>
      setItems((prev) =>
        prev.map((i) =>
          i.variantId === variantId && !i.bundleGroupId ? { ...i, qty: clampQty(qty) } : i,
        ),
      ),
    [],
  );
  const setBundleQty = useCallback((bundleGroupId: string, packQty: number) => {
    const safePacks = clampQty(packQty);
    setItems((prev) =>
      prev.map((i) => {
        if (i.bundleGroupId !== bundleGroupId) return i;
        const compQty = Math.max(1, i.bundleComponentQty ?? 1);
        return { ...i, qty: clampQty(compQty * safePacks) };
      }),
    );
  }, []);
  const remove = useCallback(
    (variantId: string) =>
      setItems((prev) => prev.filter((i) => !(i.variantId === variantId && !i.bundleGroupId))),
    [],
  );
  const removeBundle = useCallback(
    (bundleGroupId: string) =>
      setItems((prev) => prev.filter((i) => i.bundleGroupId !== bundleGroupId)),
    [],
  );
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartCtx>(
    () => ({
      items,
      ready,
      count: items.reduce((n, i) => n + i.qty, 0),
      subtotal: computeBundleAwareSubtotal(items),
      drawerOpen,
      setDrawerOpen,
      openDrawer,
      add,
      addBundle,
      setQty,
      setBundleQty,
      remove,
      removeBundle,
      clear,
    }),
    [
      items,
      ready,
      drawerOpen,
      openDrawer,
      add,
      addBundle,
      setQty,
      setBundleQty,
      remove,
      removeBundle,
      clear,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
