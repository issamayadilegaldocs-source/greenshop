import type { Spec } from "@/lib/shop.functions";

/**
 * Fit data comes from ordinary product specs, so admins fill it with no schema change:
 * "Coupe" = "Taille petit" | "Taille normalement" | "Taille grand" (optionally "Très …"),
 * and any spec whose name contains "Mannequin" (e.g. "Mannequin" = "1,75 m, porte du S").
 * "Mesures" = "S : poitrine 88 cm ; M : poitrine 92 cm" fills the per-size table.
 */
export function readFit(specs: Spec[]) {
  const cut = specs.find((s) => /^coupe$/i.test(s.name_fr.trim()));
  const m = cut && /(tr[eè]s )?\b(petit|normal|grand)/i.exec(cut.value_fr);
  const side = m ? { petit: -1, normal: 0, grand: 1 }[m[2]!.toLowerCase() as "petit"] : 0;
  const measures = specs.find((s) => /^mesures$/i.test(s.name_fr.trim())) ?? null;
  return {
    measures,
    cut: m ? { spec: cut!, level: 2 + side * (m[1] ? 2 : 1) } : null,
    model: specs.find((s) => /mannequin/i.test(s.name_fr)) ?? null,
  };
}

export function parseMeasures(value: string) {
  return value
    .split(/[;\n]+/)
    .map((line) => {
      const i = line.indexOf(":");
      return { size: line.slice(0, Math.max(i, 0)).trim(), text: line.slice(i + 1).trim() };
    })
    .filter((r) => r.text);
}

export const FIT_LABELS = {
  [-1]: ["Taille petit", "صغير"],
  0: ["Taille normalement", "مقاس عادي"],
  1: ["Taille grand", "كبير"],
} as const;
