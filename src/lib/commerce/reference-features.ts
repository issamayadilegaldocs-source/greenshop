import { roundTnd } from "@/lib/erp/landed-cost";

/**
 * F-53: Express vs Standard delivery fee & "Expédié sous 24 h" dispatch promise
 * calculated in Africa/Tunis timezone (UTC+1, no DST).
 */
export function computeExpressDispatchPromise(input: {
  now?: Date;
  cutoffHourTunis: number;
  workingDays: number[]; // 0 = Sun, 1 = Mon ... 6 = Sat
  mode: "standard" | "express";
  baseFeeTnd: number;
  expressSurchargeTnd: number;
  subtotalTnd: number;
  expressFreeThresholdTnd?: number | null;
}): {
  feeTnd: number;
  isSameDayDispatch: boolean;
  dispatchDateIso: string; // YYYY-MM-DD in Africa/Tunis
  promiseFr: string;
  promiseAr: string;
} {
  const now = input.now ?? new Date();
  // Tunisia is UTC+1 year-round
  const tunisMs = now.getTime() + 3600_000;
  const tunis = new Date(tunisMs);
  const working = new Set(input.workingDays.length ? input.workingDays : [1, 2, 3, 4, 5, 6]);

  const currentHour = tunis.getUTCHours();
  const currentDow = tunis.getUTCDay();
  const isTodayWorking = working.has(currentDow);
  const isSameDayDispatch = isTodayWorking && currentHour < input.cutoffHourTunis;

  const dispatch = new Date(
    Date.UTC(tunis.getUTCFullYear(), tunis.getUTCMonth(), tunis.getUTCDate()),
  );
  if (!isSameDayDispatch) {
    for (let i = 1; i <= 7; i++) {
      dispatch.setUTCDate(dispatch.getUTCDate() + 1);
      if (working.has(dispatch.getUTCDay())) break;
    }
  }
  const dispatchDateIso = dispatch.toISOString().slice(0, 10);

  let feeTnd = roundTnd(Math.max(0, input.baseFeeTnd));
  if (input.mode === "express") {
    const freeExpress =
      input.expressFreeThresholdTnd != null &&
      input.expressFreeThresholdTnd > 0 &&
      input.subtotalTnd >= input.expressFreeThresholdTnd;
    feeTnd = freeExpress ? 0 : roundTnd(feeTnd + Math.max(0, input.expressSurchargeTnd));
  }

  const promiseFr = isSameDayDispatch
    ? `Commandé avant ${input.cutoffHourTunis}h : expédié aujourd'hui (${dispatchDateIso})`
    : `Expédié le prochain jour ouvré (${dispatchDateIso})`;
  const promiseAr = isSameDayDispatch
    ? `الطلب قبل الساعة ${input.cutoffHourTunis}:00 يُشحن اليوم (${dispatchDateIso})`
    : `يُشحن في أول يوم عمل (${dispatchDateIso})`;

  return { feeTnd, isSameDayDispatch, dispatchDateIso, promiseFr, promiseAr };
}

/**
 * F-54: Installment payment simulator (3, 6, 9, 12+ months) with configurable annual rate.
 * Uses standard amortization formula (or exact division when rate = 0%).
 */
export function computeInstallmentSchedule(input: {
  priceTnd: number;
  months: number;
  annualRatePct: number;
}): {
  months: number;
  monthlyTnd: number;
  totalTnd: number;
  interestTnd: number;
} {
  const principal = Math.max(0, roundTnd(input.priceTnd));
  const n = Math.max(1, Math.floor(input.months));
  const rate = Math.max(0, Number(input.annualRatePct || 0));

  if (principal <= 0) {
    return { months: n, monthlyTnd: 0, totalTnd: 0, interestTnd: 0 };
  }
  if (rate === 0) {
    const monthlyTnd = roundTnd(principal / n);
    return { months: n, monthlyTnd, totalTnd: principal, interestTnd: 0 };
  }
  const r = rate / 100 / 12;
  const factor = Math.pow(1 + r, n);
  const monthlyTnd = roundTnd((principal * (r * factor)) / (factor - 1));
  const totalTnd = roundTnd(monthlyTnd * n);
  const interestTnd = roundTnd(Math.max(0, totalTnd - principal));
  return { months: n, monthlyTnd, totalTnd, interestTnd };
}

/** F-56: Computes the B2B unit price from custom price override or account discount %. */
export function resolveB2bPrice(input: {
  publicPriceTnd: number;
  discountPct: number;
  customPriceTnd?: number | null;
}): number {
  if (
    input.customPriceTnd != null &&
    Number.isFinite(input.customPriceTnd) &&
    input.customPriceTnd >= 0
  ) {
    return roundTnd(input.customPriceTnd);
  }
  const pub = Math.max(0, roundTnd(input.publicPriceTnd));
  const disc = Math.max(0, Math.min(80, Number(input.discountPct || 0)));
  return roundTnd(pub * (1 - disc / 100));
}

/** F-61: Formats a dated commercial operation discount badge in % or TND amount. */
export function formatPromoBadge(input: {
  priceTnd: number;
  promoPriceTnd: number | null | undefined;
  format: "percent" | "amount";
  locale: "fr" | "ar";
}): string | null {
  if (input.promoPriceTnd == null || input.promoPriceTnd >= input.priceTnd || input.priceTnd <= 0) {
    return null;
  }
  const diff = roundTnd(input.priceTnd - input.promoPriceTnd);
  if (input.format === "amount") {
    return input.locale === "ar" ? `-${diff.toFixed(3)} د.ت` : `-${diff.toFixed(3)} DT`;
  }
  const pct = Math.max(1, Math.round((diff / input.priceTnd) * 100));
  return `-${pct}%`;
}
