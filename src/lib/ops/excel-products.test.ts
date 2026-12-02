import { describe, expect, it } from "vitest";
import { parseProductsMatrix, validateCatalogImport } from "./excel-products";

describe("excel-products", () => {
  it("parses Excel 2D rows with header, commas, and Arabic names into TND product rows", () => {
    const parsed = parseProductsMatrix([
      ["Nom FR", "Nom AR", "SKU", "Prix TND", "Coût achat TND", "Stock"],
      ["Tapis Berbère", "زربية بربرية", "mn-tap-01", "189,5", "95,25", 12],
      ["Lampe Céramique", "", "", 75, 32, 5],
      ["", "", "", "", "", ""],
    ]);

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      name_fr: "Tapis Berbère",
      name_ar: "زربية بربرية",
      sku: "MN-TAP-01",
      price_tnd: 189.5,
      cost_tnd: 95.25,
      stock: 12,
    });
    expect(parsed[1]?.name_ar).toBe("Lampe Céramique");
    expect(parsed[1]?.sku).toMatch(/^SKU-LAMPE/);
    expect(parsed[1]?.price_tnd).toBe(75);
  });

  it("validates dry-run catalog import: catches duplicate SKUs, negative margins & missing AR", () => {
    const validation = validateCatalogImport([
      {
        name_fr: "Tapis A",
        name_ar: "زربية أ",
        sku: "MN-01",
        price_tnd: 120,
        cost_tnd: 60,
        stock: 10,
      },
      {
        name_fr: "Tapis B",
        name_ar: "Tapis B",
        sku: "mn-01",
        price_tnd: 80,
        cost_tnd: 95,
        stock: 0,
      },
    ]);

    expect(validation.validCount).toBe(1);
    expect(validation.errors).toHaveLength(1);
    expect(validation.errors[0]?.message).toContain("doublon");
    expect(validation.warnings.length).toBeGreaterThanOrEqual(3);
  });
});
