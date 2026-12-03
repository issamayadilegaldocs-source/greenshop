import { useEffect, useState } from "react";

/** A filter that stays chosen between visits (cahier des charges §11). */
export function useStoredState<T extends string>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const saved = window.localStorage.getItem(`weshop.filter.${key}`);
    if (saved !== null) setValue(saved as T);
  }, [key]);
  const set = (v: T) => {
    window.localStorage.setItem(`weshop.filter.${key}`, v);
    setValue(v);
  };
  return [value, set] as const;
}
