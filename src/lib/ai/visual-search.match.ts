const CAMERA_WORDS = ["img", "photo", "image", "screenshot", "dsc", "whatsapp", "pxl"];

/** Words worth searching in a file name; camera counters and dates are not. */
export function filenameKeywords(filename: string): string[] {
  return filename
    .replace(/\.[a-z0-9]+$/i, "")
    .split(/[^a-zA-Z0-9؀-ۿ]+/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !CAMERA_WORDS.includes(w))
    .slice(0, 5);
}

type Searchable = { name_fr: string; name_ar: string | null; description_fr: string | null };

/** Best matches first. No match means an empty list, never arbitrary products. */
export function rankByKeywords<T extends Searchable>(products: T[], keywords: string[]): T[] {
  return products
    .map((p) => {
      const hay = `${p.name_fr} ${p.name_ar ?? ""} ${p.description_fr ?? ""}`.toLowerCase();
      return { p, score: keywords.filter((k) => hay.includes(k)).length };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((s) => s.p);
}
