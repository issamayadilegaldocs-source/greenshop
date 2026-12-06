import { supabase } from "@/integrations/supabase/client";
import { roundTnd } from "@/lib/erp/landed-cost";
import { deleteFinanceRecord, type DeleteWithReason } from "@/lib/finance-delete";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;

export type PromotionRow = {
  id: string;
  code: string;
  description: string | null;
  type: "percent" | "fixed";
  value: number;
  min_order_amount: number | null;
  max_uses: number | null;
  // Present from migration 0093.
  category_id?: string | null;
  product_ids?: string[] | null;
  max_uses_per_customer?: number | null;
  used_count: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  created_at: string;
};

export type GiftCardRow = {
  id: string;
  code: string;
  initial_balance_tnd: number;
  remaining_balance_tnd: number;
  recipient_name: string | null;
  recipient_email: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
};

export type FlashSaleRow = {
  id: string;
  title_fr: string;
  title_ar: string;
  subtitle_fr: string | null;
  subtitle_ar: string | null;
  discount_pct: number;
  promo_code: string | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
};

export type ProductBundleRow = {
  id: string;
  name_fr: string;
  name_ar: string;
  description_fr: string | null;
  product_ids: string[];
  bundle_price_tnd: number;
  compare_price_tnd: number;
  is_active: boolean;
  created_at: string;
};

export type PaymentGatewayStatusRow = {
  provider_code: "konnect" | "flouci" | "paymee" | "clictopay";
  display_name: string;
  is_enabled: boolean;
  mode: "sandbox" | "live";
  merchant_or_wallet_id: string;
  has_api_key: boolean;
  api_key_hint: string;
  has_webhook_secret: boolean;
  updated_at: string;
};

export type LoyaltySummary = {
  points_balance: number;
  lifetime_points: number;
  referral_code: string;
  transactions: { id: string; points_delta: number; reason: string; created_at: string }[];
};

export async function fetchPromotions(): Promise<PromotionRow[]> {
  const { data, error } = await sb()
    .from("promotions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as PromotionRow[];
}

export async function savePromotion(input: {
  id?: string;
  code: string;
  description?: string;
  type: "percent" | "fixed";
  value: number;
  min_order_amount?: number | null;
  max_uses?: number | null;
  scope?: Pick<PromotionRow, "category_id" | "product_ids" | "max_uses_per_customer"> | undefined;
  ends_at?: string | null;
  is_active: boolean;
}) {
  const payload = {
    ...input.scope,
    code: input.code.trim().toUpperCase(),
    description: input.description?.trim() || null,
    type: input.type,
    value: roundTnd(input.value),
    min_order_amount: input.min_order_amount != null ? roundTnd(input.min_order_amount) : 0,
    max_uses: input.max_uses ?? null,
    ends_at: input.ends_at || null,
    is_active: input.is_active,
  };
  if (input.id) {
    const { error } = await sb().from("promotions").update(payload).eq("id", input.id);
    if (error) throw error;
    return;
  }
  const { error } = await sb().from("promotions").insert(payload);
  if (error) throw error;
}

export async function deletePromotion(id: string) {
  const { error } = await sb().from("promotions").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchGiftCards(): Promise<GiftCardRow[]> {
  const { data, error } = await sb()
    .from("gift_cards")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as GiftCardRow[];
}

export async function saveGiftCard(input: {
  id?: string;
  code?: string;
  initial_balance_tnd: number;
  remaining_balance_tnd?: number;
  recipient_name?: string;
  recipient_email?: string;
  expires_at?: string | null;
  is_active?: boolean;
}) {
  const code =
    input.code?.trim().toUpperCase() ||
    `GC-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const bal = roundTnd(input.initial_balance_tnd);
  if (input.id) {
    const { error } = await sb()
      .from("gift_cards")
      .update({
        remaining_balance_tnd: roundTnd(input.remaining_balance_tnd ?? bal),
        recipient_name: input.recipient_name?.trim() || null,
        recipient_email: input.recipient_email?.trim() || null,
        expires_at: input.expires_at || null,
        is_active: input.is_active ?? true,
      })
      .eq("id", input.id);
    if (error) throw error;
    return;
  }
  const { error } = await sb()
    .from("gift_cards")
    .insert({
      code,
      initial_balance_tnd: bal,
      remaining_balance_tnd: bal,
      recipient_name: input.recipient_name?.trim() || null,
      recipient_email: input.recipient_email?.trim() || null,
      expires_at: input.expires_at || null,
      is_active: true,
    });
  if (error) throw error;
}

export function deleteGiftCard(input: DeleteWithReason) {
  return deleteFinanceRecord("gift_cards", input);
}

export async function fetchFlashSales(activeOnly = false): Promise<FlashSaleRow[]> {
  let q = sb().from("flash_sales").select("*").order("created_at", { ascending: false });
  if (activeOnly) q = q.eq("is_active", true).gte("ends_at", new Date().toISOString());
  const { data, error } = await q.limit(50);
  if (error) throw error;
  return (data ?? []) as FlashSaleRow[];
}

export async function saveFlashSale(input: {
  id?: string;
  title_fr: string;
  title_ar: string;
  subtitle_fr?: string;
  subtitle_ar?: string;
  discount_pct: number;
  promo_code?: string;
  ends_at: string;
  is_active: boolean;
}) {
  const payload = {
    title_fr: input.title_fr.trim(),
    title_ar: (input.title_ar || input.title_fr).trim(),
    subtitle_fr: input.subtitle_fr?.trim() || null,
    subtitle_ar: input.subtitle_ar?.trim() || null,
    discount_pct: Math.max(1, Math.min(90, Math.round(input.discount_pct))),
    promo_code: input.promo_code?.trim().toUpperCase() || null,
    ends_at: input.ends_at,
    is_active: input.is_active,
  };
  if (input.id) {
    const { error } = await sb().from("flash_sales").update(payload).eq("id", input.id);
    if (error) throw error;
    return;
  }
  const { error } = await sb().from("flash_sales").insert(payload);
  if (error) throw error;
}

export async function deleteFlashSale(id: string) {
  const { error } = await sb().from("flash_sales").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchProductBundles(activeOnly = false): Promise<ProductBundleRow[]> {
  let q = sb().from("product_bundles").select("*").order("created_at", { ascending: false });
  if (activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q.limit(50);
  if (error) throw error;
  return (data ?? []) as ProductBundleRow[];
}

export async function saveProductBundle(input: {
  id?: string;
  name_fr: string;
  name_ar: string;
  description_fr?: string;
  product_ids: string[];
  bundle_price_tnd: number;
  compare_price_tnd: number;
  is_active: boolean;
}) {
  const payload = {
    name_fr: input.name_fr.trim(),
    name_ar: (input.name_ar || input.name_fr).trim(),
    description_fr: input.description_fr?.trim() || null,
    product_ids: input.product_ids,
    bundle_price_tnd: roundTnd(input.bundle_price_tnd),
    compare_price_tnd: roundTnd(Math.max(input.bundle_price_tnd, input.compare_price_tnd)),
    is_active: input.is_active,
  };
  if (input.id) {
    const { error } = await sb().from("product_bundles").update(payload).eq("id", input.id);
    if (error) throw error;
    return;
  }
  const { error } = await sb().from("product_bundles").insert(payload);
  if (error) throw error;
}

export async function deleteProductBundle(id: string) {
  const { error } = await sb().from("product_bundles").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchPaymentGatewaysAdmin(): Promise<PaymentGatewayStatusRow[]> {
  const { data, error } = await sb().rpc("admin_get_payment_gateways_status");
  if (error) throw error;
  return (data ?? []) as PaymentGatewayStatusRow[];
}

export async function savePaymentGatewayAdmin(input: {
  provider_code: string;
  is_enabled: boolean;
  mode: "sandbox" | "live";
  merchant_or_wallet_id?: string;
  api_key?: string;
  clear_api_key?: boolean;
  webhook_secret?: string;
}) {
  const { error } = await sb().rpc("admin_save_payment_gateway", {
    _provider_code: input.provider_code,
    _is_enabled: input.is_enabled,
    _mode: input.mode,
    _merchant_or_wallet_id: input.merchant_or_wallet_id ?? null,
    _api_key: input.api_key ?? null,
    _clear_api_key: input.clear_api_key ?? false,
    _webhook_secret: input.webhook_secret ?? null,
  });
  if (error) throw error;
}

export async function fetchPublicPaymentMethods(): Promise<
  { provider_code: string; display_name: string; mode: string }[]
> {
  const [{ data, error }, degradedRes] = await Promise.all([
    sb().rpc("get_public_payment_methods"),
    sb().rpc("get_degraded_connectors"),
  ]);
  if (error) return [];
  const degraded = new Set<string>(Array.isArray(degradedRes.data) ? degradedRes.data : []);
  const methods = (data ?? []) as { provider_code: string; display_name: string; mode: string }[];
  if (degraded.has("online_payment")) return [];
  return methods.filter((m) => !degraded.has(m.provider_code));
}

export async function fetchMyLoyaltySummary(): Promise<LoyaltySummary> {
  const { data, error } = await sb().rpc("get_my_loyalty_summary");
  if (error) throw error;
  return data as LoyaltySummary;
}

export async function redeemMyLoyaltyPoints(points = 100): Promise<{
  code: string;
  value_tnd: number;
  points_used: number;
}> {
  const { data, error } = await sb().rpc("redeem_loyalty_points", { _points: points });
  if (error) throw error;
  return data as { code: string; value_tnd: number; points_used: number };
}

export async function fetchAllLoyaltyAccounts() {
  const { data, error } = await sb()
    .from("loyalty_accounts")
    .select("user_id, points_balance, lifetime_points, referral_code, updated_at")
    .order("points_balance", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as {
    user_id: string;
    points_balance: number;
    lifetime_points: number;
    referral_code: string;
    updated_at: string;
  }[];
}
