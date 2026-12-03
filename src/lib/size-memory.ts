const KEY = "mn_sizes";

/** Size / shoe-size attribute (the catalogue names it "Taille" or "Pointure"). */
export const isSizeAxis = (a: { name_fr: string }) => /taille|pointure/i.test(a.name_fr);

export function readSizes(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function writeSizes(sizes: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set(sizes)].slice(0, 12)));
  } catch {
    /* private mode */
  }
}
