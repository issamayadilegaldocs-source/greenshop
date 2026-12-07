import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import {
  DEFAULT_ASSUMPTIONS,
  normalizeAssumptions,
  type CostAssumptions,
  type CustomsProfile,
  type TradeType,
} from "@/lib/erp/trade-costing";

export type TradeProfileRow = Tables<"product_trade_profiles">;

/** Editable trade profile of a product (form state: rates as typed strings). */
export type TradeProfileForm = {
  trade_type: TradeType;
  hs_code: string;
  origin_country: string;
  destination_country: string;
  customs_duty_pct: string;
  consumption_tax_pct: string;
  /** "" = store VAT rate. */
  vat_rate_pct: string;
  assumptions: CostAssumptions;
};

export const EMPTY_TRADE_PROFILE: TradeProfileForm = {
  trade_type: "LOCAL",
  hs_code: "",
  origin_country: "",
  destination_country: "",
  customs_duty_pct: "",
  consumption_tax_pct: "",
  vat_rate_pct: "",
  assumptions: DEFAULT_ASSUMPTIONS,
};

const s = (v: number | null | undefined) => (v == null ? "" : String(Number(v)));

export function tradeProfileToForm(row: TradeProfileRow | null | undefined): TradeProfileForm {
  if (!row) return EMPTY_TRADE_PROFILE;
  const t = String(row.trade_type).toUpperCase();
  return {
    trade_type: t === "IMPORT" || t === "EXPORT" ? t : "LOCAL",
    hs_code: row.hs_code ?? "",
    origin_country: row.origin_country ?? "",
    destination_country: row.destination_country ?? "",
    customs_duty_pct: Number(row.customs_duty_pct) ? s(row.customs_duty_pct) : "",
    consumption_tax_pct: Number(row.consumption_tax_pct) ? s(row.consumption_tax_pct) : "",
    vat_rate_pct: s(row.vat_rate_pct),
    assumptions: normalizeAssumptions(row.cost_assumptions),
  };
}

/** True when the form holds nothing beyond the defaults (no row needs to be written). */
export function isDefaultTradeProfile(f: TradeProfileForm): boolean {
  return JSON.stringify(f) === JSON.stringify(EMPTY_TRADE_PROFILE);
}

export async function saveTradeProfile(productId: string, f: TradeProfileForm) {
  const { error } = await supabase.rpc("save_product_trade_profile", {
    _product_id: productId,
    _profile: {
      trade_type: f.trade_type,
      hs_code: f.hs_code.trim(),
      origin_country: f.origin_country.trim(),
      destination_country: f.destination_country.trim(),
      customs_duty_pct: f.customs_duty_pct.trim() || "0",
      consumption_tax_pct: f.consumption_tax_pct.trim() || "0",
      vat_rate_pct: f.vat_rate_pct.trim(),
      cost_assumptions: normalizeAssumptions(f.assumptions),
    } as unknown as Json,
  });
  if (error) throw error;
}

/** Customs rates of several products (for the customs estimate of an import shipment). */
export async function fetchCustomsProfiles(
  productIds: string[],
): Promise<Map<string, CustomsProfile>> {
  const ids = [...new Set(productIds.filter(Boolean))];
  const map = new Map<string, CustomsProfile>();
  if (!ids.length) return map;
  const { data, error } = await supabase
    .from("product_trade_profiles")
    .select("product_id, hs_code, customs_duty_pct, consumption_tax_pct")
    .in("product_id", ids);
  if (error) throw error;
  for (const r of data ?? []) {
    map.set(r.product_id, {
      hs_code: r.hs_code,
      customs_duty_pct: Number(r.customs_duty_pct),
      consumption_tax_pct: Number(r.consumption_tax_pct),
    });
  }
  return map;
}

/** Store VAT rate (tax_settings); 19 % when the user may not read the tax settings. */
export async function fetchStoreVatRate(): Promise<number> {
  const { data } = await supabase.from("tax_settings").select("vat_rate_pct").maybeSingle();
  const v = Number(data?.vat_rate_pct);
  return Number.isFinite(v) && v >= 0 ? v : 19;
}
