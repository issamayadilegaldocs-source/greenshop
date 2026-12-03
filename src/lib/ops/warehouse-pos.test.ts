import { validateCatalogImport } from "./excel-products";
import { describe, expect, it } from "vitest";
import { computePosChange, parseProductsCsv } from "./warehouse-pos-api";

describe("Pack C — POS Change & Bulk CSV Product Import", () => {
  it("computes exact TND change due at POS checkout", () => {
    expect(computePosChange(42.5, 50)).toBe(7.5);
    expect(computePosChange(100, 80)).toBe(0);
  });

  it("parses French/Arabic CSV rows with comma or semicolon separators", () => {
    const csv = `name_fr;name_ar;sku;price_tnd;cost_tnd;stock
Lampe Solaire;مصباح شمسي;LAMP-01;49,900;22,000;15
Sac Voyage;حقيبة سفر;SAC-02;89.000;40.000;8`;
    const rows = parseProductsCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name_fr: "Lampe Solaire",
      sku: "LAMP-01",
      price_tnd: 49.9,
      cost_tnd: 22,
      stock: 15,
    });
    expect(rows[1]?.stock).toBe(8);
  });
});

describe("product import template", () => {
  it("parses the downloadable template, decimal commas and BOM included", () => {
    const rows = parseProductsCsv(
      "\uFEFFname_fr;name_ar;sku;price_tnd;cost_tnd;stock\nExemple robe;مثال فستان;EX-001;59,900;25,000;10\n",
    );
    expect(rows).toEqual([
      {
        name_fr: "Exemple robe",
        name_ar: "مثال فستان",
        sku: "EX-001",
        price_tnd: 59.9,
        cost_tnd: 25,
        stock: 10,
      },
    ]);
  });
});

describe("product import never invents values", () => {
  it("keeps a zero stock, rejects a bad price and a missing name", () => {
    const rows = parseProductsCsv(
      "name_fr;name_ar;sku;price_tnd;cost_tnd;stock\nA;أ;A-1;abc;0;0\n;;B-1;5;0;1\n;;;;;",
    );
    expect(rows.map((r) => [r.sku, r.price_tnd, r.stock])).toEqual([
      ["A-1", 0, 0],
      ["B-1", 5, 1],
    ]);
    expect(validateCatalogImport(rows).errors.map((e) => e.row)).toEqual([1, 2]);
  });
});
