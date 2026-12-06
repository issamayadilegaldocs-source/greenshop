import { describe, expect, it } from "vitest";
import { parseProductsMatrix, validateCatalogImport } from "./excel-products";
import { parseProductsCsv, resolveCategoryId } from "./warehouse-pos-api";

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

  it("F-11: flags unknown categories and invalid image URLs in CSV/XLSX dry-run", () => {
    const rows = parseProductsCsv(
      [
        "name_fr;name_ar;sku;price_tnd;cost_tnd;stock;category;image_url",
        "Vase Tunis;مزهرية;VAS-01;50;20;5;maison;https://example.com/vase.jpg",
        "Objet X;غرض;OBJ-02;40;15;2;categorie-inexistante;ftp://bad-image",
      ].join("\n"),
    );
    const known = [{ id: "cat-1", slug: "maison", name_fr: "Maison", name_ar: "المنزل" }];
    expect(resolveCategoryId("maison", known, "fallback").categoryId).toBe("cat-1");
    expect(resolveCategoryId("categorie-inexistante", known, "fallback").categoryId).toBeNull();

    const check = validateCatalogImport(rows, { knownCategories: known });
    expect(check.validCount).toBe(1);
    expect(check.errors).toHaveLength(1);
    expect(check.errors[0]?.message).toContain("Catégorie inconnue");
    expect(check.warnings.some((w) => w.message.includes("URL d'image invalide"))).toBe(true);
  });
});
