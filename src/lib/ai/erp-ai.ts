import { roundTnd } from "@/lib/erp/landed-cost";

export type ExtractedInvoiceLine = {
  sku: string;
  productName: string;
  quantity: number;
  unitCost: number;
  weightGrams: number;
  matchedVariantId?: string;
  matchedProductId?: string;
};

export type ExtractedImportExpense = {
  expenseType: "shipping" | "customs" | "insurance" | "taxes" | "handling" | "other";
  label: string;
  currency: "TND" | "USD" | "EUR" | "CNY";
  amountForeign: number;
};

export type InvoiceExtractionResult = {
  source: "openai" | "local_parser";
  currency: "TND" | "USD" | "EUR" | "CNY";
  supplierHint: string | null;
  lines: ExtractedInvoiceLine[];
  expenses: ExtractedImportExpense[];
  computedLineTotal: number;
  declaredTotal: number | null;
  mathVerified: boolean;
  warnings: string[];
};

export function detectCurrencyFromText(text: string): "TND" | "USD" | "EUR" | "CNY" {
  const upper = (text || "").toUpperCase();
  if (/\b(CNY|RMB)\b|¥/.test(upper)) return "CNY";
  if (/\bEUR\b|€/.test(upper)) return "EUR";
  if (/\b(TND|DT|DINAR)\b/.test(upper)) return "TND";
  if (/\bUSD\b|\$/.test(upper)) return "USD";
  return "USD";
}

export function verifyExtractedInvoiceMath(
  lines: readonly ExtractedInvoiceLine[],
  declaredTotal: number | null,
): { computedTotal: number; mathVerified: boolean } {
  const computedTotal = roundTnd(
    lines.reduce((s, l) => s + Math.max(0, l.quantity) * Math.max(0, l.unitCost), 0),
  );
  if (declaredTotal == null || declaredTotal <= 0) {
    return { computedTotal, mathVerified: lines.length > 0 };
  }
  const diff = Math.abs(computedTotal - declaredTotal);
  const tolerance = Math.max(0.5, declaredTotal * 0.02);
  return { computedTotal, mathVerified: diff <= tolerance };
}

/**
 * Deterministic Tier-0 parser for pasted supplier proforma / packing list text lines.
 * Supports formats like: "SKU-001 | Robe Lin | 30 | 12.50 | 450g" or "30 x SKU-001 @ 12.5 USD".
 */
export function parseSupplierInvoiceTextLocal(
  rawText: string,
  catalogVariants: readonly {
    id: string;
    product_id: string;
    sku: string;
    name_fr: string;
    weight_grams?: number | null;
  }[],
): InvoiceExtractionResult {
  const currency = detectCurrencyFromText(rawText);
  const lines: ExtractedInvoiceLine[] = [];
  const expenses: ExtractedImportExpense[] = [];
  let declaredTotal: number | null = null;

  const skuLookup = new Map<string, (typeof catalogVariants)[number]>();
  for (const v of catalogVariants) {
    skuLookup.set(v.sku.trim().toLowerCase(), v);
  }

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.length < 4) continue;

    // Check total line
    const totMatch = line.match(
      /\b(?:total|montant\s+total|grand\s+total)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i,
    );
    if (totMatch) {
      declaredTotal = Number(totMatch[1]!.replace(",", "."));
      continue;
    }

    // Check import fee line (freight, customs, shipping, handling, insurance)
    const feeMatch = line.match(
      /\b(freight|fret|shipping|transport|douane|customs|handling|transitaire|assurance|insurance|taxes?)\b[^0-9]*(\d+(?:[.,]\d+)?)/i,
    );
    if (feeMatch) {
      const kw = feeMatch[1]!.toLowerCase();
      const amount = Number(feeMatch[2]!.replace(",", "."));
      const expenseType: ExtractedImportExpense["expenseType"] =
        kw.includes("douane") || kw.includes("customs")
          ? "customs"
          : kw.includes("assur") || kw.includes("insur")
            ? "insurance"
            : kw.includes("tax")
              ? "taxes"
              : kw.includes("handl") || kw.includes("transit")
                ? "handling"
                : "shipping";
      if (amount > 0) {
        expenses.push({
          expenseType,
          label: line.slice(0, 80),
          currency: detectCurrencyFromText(line),
          amountForeign: amount,
        });
        continue;
      }
    }

    // Structured delimiter line: SKU ; Name ; Qty ; UnitPrice ; Weight?
    const parts = line.split(/[;|,\t]+/).map((p) => p.trim());
    if (parts.length >= 3) {
      const nums = parts
        .slice(1)
        .map((p) => Number(p.replace(/[^0-9.,]/g, "").replace(",", ".")))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (nums.length >= 2) {
        const skuCandidate = parts[0]!.replace(/[^a-zA-Z0-9_-]/g, "");
        const matched = skuLookup.get(skuCandidate.toLowerCase());
        const qty = Math.max(1, Math.floor(nums[0]!));
        const unitCost = nums[1]!;
        const weight = nums[2] ? Math.floor(nums[2]) : (matched?.weight_grams ?? 400);
        lines.push({
          sku: matched?.sku ?? (skuCandidate || "SKU-AUTO"),
          productName:
            matched?.name_fr ?? (parts[1] && !/^\d/.test(parts[1]) ? parts[1] : skuCandidate),
          quantity: qty,
          unitCost,
          weightGrams: weight,
          ...(matched
            ? { matchedVariantId: matched.id, matchedProductId: matched.product_id }
            : {}),
        });
        continue;
      }
    }

    // Freeform line: "SKU-01 x 50 @ 12.5" or "50 pcs SKU-01 12.50"
    const freeMatch = line.match(
      /([A-Z0-9_-]{3,24}).*?(\d+)\s*(?:pcs|u|x)?\s*[@x]?\s*(\d+(?:[.,]\d+)?)/i,
    );
    if (freeMatch) {
      const skuCand = freeMatch[1]!;
      const matched = skuLookup.get(skuCand.toLowerCase());
      const qty = Math.max(1, Math.floor(Number(freeMatch[2]!)));
      const unitCost = Number(freeMatch[3]!.replace(",", "."));
      if (qty > 0 && unitCost > 0) {
        lines.push({
          sku: matched?.sku ?? skuCand,
          productName: matched?.name_fr ?? skuCand,
          quantity: qty,
          unitCost,
          weightGrams: matched?.weight_grams ?? 400,
          ...(matched
            ? { matchedVariantId: matched.id, matchedProductId: matched.product_id }
            : {}),
        });
      }
    }
  }

  const math = verifyExtractedInvoiceMath(lines, declaredTotal);
  const warnings: string[] = [];
  if (lines.length === 0 && expenses.length === 0) {
    warnings.push(
      "Aucune ligne exploitable détectée automatiquement — vérifiez le format ou joignez une image.",
    );
  }
  if (!math.mathVerified) {
    warnings.push(
      `Écart détecté : somme des lignes = ${math.computedTotal.toFixed(3)} ${currency} vs total déclaré = ${declaredTotal?.toFixed(3)} ${currency}.`,
    );
  }

  return {
    source: "local_parser",
    currency,
    supplierHint: null,
    lines,
    expenses,
    computedLineTotal: math.computedTotal,
    declaredTotal,
    mathVerified: math.mathVerified,
    warnings,
  };
}

export type LandedCostMarginAlert = {
  productId: string;
  sku: string;
  productName: string;
  landedUnitCostTnd: number;
  sellingPriceTnd: number;
  marginPct: number;
  suggestedPriceTnd: number;
};

export function evaluateLandedCostMargins(
  rows: readonly {
    productId: string;
    sku: string;
    productName: string;
    landedUnitCostTnd: number;
    sellingPriceTnd: number;
  }[],
  targetMarginPct = 35,
): LandedCostMarginAlert[] {
  const alerts: LandedCostMarginAlert[] = [];
  for (const r of rows) {
    if (r.sellingPriceTnd <= 0 || r.landedUnitCostTnd <= 0) continue;
    const marginPct =
      Math.round(((r.sellingPriceTnd - r.landedUnitCostTnd) / r.sellingPriceTnd) * 1000) / 10;
    if (marginPct < targetMarginPct) {
      const suggested = Math.ceil(r.landedUnitCostTnd / (1 - targetMarginPct / 100));
      alerts.push({
        productId: r.productId,
        sku: r.sku,
        productName: r.productName,
        landedUnitCostTnd: roundTnd(r.landedUnitCostTnd),
        sellingPriceTnd: roundTnd(r.sellingPriceTnd),
        marginPct,
        suggestedPriceTnd: Math.max(r.sellingPriceTnd, suggested),
      });
    }
  }
  return alerts.sort((a, b) => a.marginPct - b.marginPct);
}
