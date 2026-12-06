import { roundTnd } from "@/lib/erp/landed-cost";
import { slugify } from "@/lib/format";
import { resolveCategoryId, type CategoryRef, type ParsedCsvProduct } from "./warehouse-pos-api";

export type ExcelExportProductRow = {
  name_fr: string;
  name_ar: string | null;
  sku: string | null;
  slug?: string | null;
  category?: string | null;
  price: number;
  promo_price: number | null;
  status: string;
  stock: number;
};

export type CatalogImportIssue = {
  row: number;
  sku: string;
  message: string;
};

export type CatalogImportValidation = {
  validCount: number;
  errors: CatalogImportIssue[];
  warnings: CatalogImportIssue[];
};

/**
 * Dry-run validation for bulk catalog import (§22):
 * catches duplicate SKUs, invalid prices, negative margins and missing Arabic names.
 */
export function validateCatalogImport(
  rows: ParsedCsvProduct[],
  options?: { knownCategories?: CategoryRef[] },
): CatalogImportValidation {
  const errors: CatalogImportIssue[] = [];
  const warnings: CatalogImportIssue[] = [];
  const seenSkus = new Set<string>();

  rows.forEach((r, idx) => {
    const rowNum = idx + 1;
    const skuKey = (r.sku ?? "").trim().toUpperCase();
    if (!r.name_fr.trim()) {
      errors.push({ row: rowNum, sku: skuKey || "—", message: "Nom FR manquant" });
    }
    if (!skuKey) {
      errors.push({ row: rowNum, sku: "—", message: "SKU manquant" });
    } else if (seenSkus.has(skuKey)) {
      errors.push({ row: rowNum, sku: skuKey, message: `SKU en doublon (${skuKey})` });
    } else {
      seenSkus.add(skuKey);
    }
    if (!Number.isFinite(r.price_tnd) || r.price_tnd <= 0) {
      errors.push({ row: rowNum, sku: skuKey || "—", message: "Prix de vente TND doit être > 0" });
    }
    if (r.category && options?.knownCategories?.length) {
      const cat = resolveCategoryId(r.category, options.knownCategories, "");
      if (!cat.categoryId) {
        errors.push({
          row: rowNum,
          sku: skuKey || "—",
          message: `Catégorie inconnue : « ${cat.unknownCategory} »`,
        });
      }
    }
    if (r.image_url && !/^https?:\/\/|^\//i.test(r.image_url.trim())) {
      warnings.push({
        row: rowNum,
        sku: skuKey || "—",
        message: `URL d'image invalide ignorée (${r.image_url.slice(0, 40)})`,
      });
    }
    if (r.cost_tnd > 0 && r.cost_tnd >= r.price_tnd) {
      warnings.push({
        row: rowNum,
        sku: skuKey,
        message: `Marge nulle ou négative (coût ${r.cost_tnd.toFixed(3)} ≥ prix ${r.price_tnd.toFixed(3)} TND)`,
      });
    }
    if (!r.name_ar.trim() || r.name_ar.trim() === r.name_fr.trim()) {
      warnings.push({
        row: rowNum,
        sku: skuKey,
        message: "Nom arabe non traduit (identique au FR)",
      });
    }
    if (r.stock === 0) {
      warnings.push({ row: rowNum, sku: skuKey, message: "Stock initial à 0" });
    }
  });

  const errorRows = new Set(errors.map((e) => e.row));
  return {
    validCount: Math.max(0, rows.length - errorRows.size),
    errors,
    warnings,
  };
}

export async function downloadCatalogTemplateExcel(
  filename = "modele-import-catalogue-maison-noura.xlsx",
): Promise<void> {
  const mod = await import("write-excel-file/browser");
  const writeXlsxFile = mod.default;

  const headerRow = [
    { value: "Nom FR", fontWeight: "bold" as const },
    { value: "Nom AR", fontWeight: "bold" as const },
    { value: "SKU", fontWeight: "bold" as const },
    { value: "Prix TND", fontWeight: "bold" as const },
    { value: "Coût achat TND", fontWeight: "bold" as const },
    { value: "Stock", fontWeight: "bold" as const },
  ];

  const sampleRows = [
    [
      { type: String, value: "Tapis Berbère Artisanal 160x230" },
      { type: String, value: "زربية بربرية تقليدية 160×230" },
      { type: String, value: "MN-TAP-160" },
      { type: Number, value: 249.0, format: "0.000" },
      { type: Number, value: 135.0, format: "0.000" },
      { type: Number, value: 15 },
    ],
    [
      { type: String, value: "Lampe Céramique Nabeul" },
      { type: String, value: "مصباح خزف نابل" },
      { type: String, value: "MN-LMP-NAB" },
      { type: Number, value: 89.5, format: "0.000" },
      { type: Number, value: 42.0, format: "0.000" },
      { type: Number, value: 25 },
    ],
  ];

  await writeXlsxFile([headerRow, ...sampleRows], {
    columns: [
      { width: 34 },
      { width: 32 },
      { width: 18 },
      { width: 14 },
      { width: 16 },
      { width: 10 },
    ],
  }).toFile(filename);
}

/**
 * Converts a 2D spreadsheet matrix (e.g. from `read-excel-file`) into `ParsedCsvProduct[]`.
 * Expected columns: Nom FR | Nom AR | SKU | Prix TND | Coût achat TND | Stock
 */
export function parseProductsMatrix(rows: unknown[][]): ParsedCsvProduct[] {
  if (!rows.length) return [];
  const firstRowText = (rows[0] ?? []).map((c) => String(c ?? "")).join(" ");
  const startIdx = /name_fr|nom|sku|prix|price/i.test(firstRowText) ? 1 : 0;
  const out: ParsedCsvProduct[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const cols = rows[i] ?? [];
    const nameFr = String(cols[0] ?? "").trim();
    if (cols.every((c) => String(c ?? "").trim() === "")) continue;
    const nameAr = String(cols[1] ?? "").trim() || nameFr;
    const rawSku = String(cols[2] ?? "").trim();
    const sku = (rawSku || `SKU-${slugify(nameFr).slice(0, 10)}-${i}`).toUpperCase();
    const price = roundTnd(Math.max(0, Number(String(cols[3] ?? "0").replace(",", ".")) || 0));
    const cost = roundTnd(Math.max(0, Number(String(cols[4] ?? "0").replace(",", ".")) || 0));
    const stock = Math.max(0, Math.floor(Number(String(cols[5] ?? "0")) || 0));
    const category = String(cols[6] ?? "").trim();
    const imageUrl = String(cols[7] ?? "").trim();
    out.push({
      name_fr: nameFr,
      name_ar: nameAr,
      sku,
      price_tnd: price,
      cost_tnd: cost,
      stock,
      ...(category ? { category } : {}),
      ...(imageUrl ? { image_url: imageUrl } : {}),
    });
  }
  return out;
}

export async function parseExcelProductsFile(file: File): Promise<ParsedCsvProduct[]> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = await readSheet(file);
  return parseProductsMatrix(rows as unknown[][]);
}

export async function exportProductsToExcel(
  products: ExcelExportProductRow[],
  filename = `produits-maison-noura-${new Date().toISOString().slice(0, 10)}.xlsx`,
): Promise<void> {
  const mod = await import("write-excel-file/browser");
  const writeXlsxFile = mod.default;

  const headerRow = [
    { value: "Nom FR", fontWeight: "bold" as const },
    { value: "Nom AR", fontWeight: "bold" as const },
    { value: "SKU", fontWeight: "bold" as const },
    { value: "Slug", fontWeight: "bold" as const },
    { value: "Catégorie", fontWeight: "bold" as const },
    { value: "Prix (TND)", fontWeight: "bold" as const },
    { value: "Promo (TND)", fontWeight: "bold" as const },
    { value: "Stock", fontWeight: "bold" as const },
    { value: "Statut", fontWeight: "bold" as const },
  ];

  const dataRows = products.map((p) => [
    { type: String, value: p.name_fr },
    { type: String, value: p.name_ar ?? "" },
    { type: String, value: p.sku ?? "" },
    { type: String, value: p.slug ?? "" },
    { type: String, value: p.category ?? "" },
    { type: Number, value: Number(p.price), format: "0.000" },
    p.promo_price != null
      ? { type: Number, value: Number(p.promo_price), format: "0.000" }
      : { type: String, value: "" },
    { type: Number, value: Number(p.stock) },
    { type: String, value: p.status },
  ]);

  await writeXlsxFile([headerRow, ...dataRows], {
    columns: [
      { width: 34 },
      { width: 30 },
      { width: 20 },
      { width: 26 },
      { width: 24 },
      { width: 14 },
      { width: 14 },
      { width: 10 },
      { width: 14 },
    ],
  }).toFile(filename);
}
