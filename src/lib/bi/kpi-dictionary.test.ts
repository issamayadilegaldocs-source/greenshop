import { describe, expect, it } from "vitest";
import { KPI_DICTIONARY } from "./kpi-dictionary";

describe("Executive Dashboard KPI Dictionary (F-41)", () => {
  it("documents core KPIs with bilingual formulas, freshness, and provisional/closed semantics", () => {
    expect(KPI_DICTIONARY.length).toBeGreaterThanOrEqual(8);
    const keys = new Set(KPI_DICTIONARY.map((k) => k.key));
    expect(keys.size).toBe(KPI_DICTIONARY.length);

    for (const kpi of KPI_DICTIONARY) {
      expect(kpi.name_fr.length).toBeGreaterThan(2);
      expect(kpi.name_ar.length).toBeGreaterThan(2);
      expect(kpi.formula_fr.length).toBeGreaterThan(10);
      expect(kpi.formula_ar.length).toBeGreaterThan(5);
      expect(kpi.freshness_fr.length).toBeGreaterThan(4);
      expect(kpi.period_status_fr.length).toBeGreaterThan(10);
      expect(kpi.source.length).toBeGreaterThan(3);
    }
  });
});
