import { useCallback, useEffect, useState } from "react";
import { getAppConfig } from "@/lib/config-center";

export type CompareItem = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  brand: string | null;
  price: number;
  promo_price: number | null;
  image: string | null;
  sku: string;
  warranty: string | null;
  in_stock: boolean;
};

const KEY = "maison-noura.compare.v1";
const EVENT = "mn:compare-change";
const maxCompare = () => Math.max(2, Math.min(10, Number(getAppConfig("compare.max_items")) || 4));

function readItems(): CompareItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, maxCompare()) : [];
  } catch {
    return [];
  }
}

function writeItems(items: CompareItem[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(EVENT));
}

export function useCompare() {
  const [items, setItems] = useState<CompareItem[]>([]);

  useEffect(() => {
    setItems(readItems());
    const sync = () => setItems(readItems());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const has = useCallback((id: string) => items.some((x) => x.id === id), [items]);

  const toggle = useCallback((item: CompareItem) => {
    const current = readItems();
    const exists = current.some((x) => x.id === item.id);
    if (exists) {
      writeItems(current.filter((x) => x.id !== item.id));
      return false;
    }
    const next = [...current.slice(-(maxCompare() - 1)), item];
    writeItems(next);
    return true;
  }, []);

  const remove = useCallback((id: string) => {
    writeItems(readItems().filter((x) => x.id !== id));
  }, []);

  const clear = useCallback(() => writeItems([]), []);

  return { items, has, toggle, remove, clear };
}
