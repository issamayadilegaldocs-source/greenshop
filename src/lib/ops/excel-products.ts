import { roundTnd } from "@/lib/erp/landed-cost";
import { slugify } from "@/lib/format";
import type { ParsedCsvProduct } from "./warehouse-pos-api";

export type ExcelExportProductRow = {
  name_fr: string;
  name_ar: string | null;
  sku: string | null;
  price: number;
  promo_price: number | null;
  status: string;
  stock: number;
};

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
    if (!nameFr) continue;
    const nameAr = String(cols[1] ?? "").trim() || nameFr;
    const rawSku = String(cols[2] ?? "").trim();
    const sku = (rawSku || `SKU-${slugify(nameFr).slice(0, 10)}-${i}`).toUpperCase();
    const price = roundTnd(Math.max(1, Number(String(cols[3] ?? "0").replace(",", ".")) || 10));
    const cost = roundTnd(Math.max(0, Number(String(cols[4] ?? "0").replace(",", ".")) || 0));
    const stock = Math.max(0, Math.floor(Number(String(cols[5] ?? "10")) || 10));
    out.push({ name_fr: nameFr, name_ar: nameAr, sku, price_tnd: price, cost_tnd: cost, stock });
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
    { value: "Prix (TND)", fontWeight: "bold" as const },
    { value: "Promo (TND)", fontWeight: "bold" as const },
    { value: "Stock", fontWeight: "bold" as const },
    { value: "Statut", fontWeight: "bold" as const },
  ];

  const dataRows = products.map((p) => [
    { type: String, value: p.name_fr },
    { type: String, value: p.name_ar ?? "" },
    { type: String, value: p.sku ?? "" },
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
      { width: 14 },
      { width: 14 },
      { width: 10 },
      { width: 14 },
    ],
  }).toFile(filename);
}
