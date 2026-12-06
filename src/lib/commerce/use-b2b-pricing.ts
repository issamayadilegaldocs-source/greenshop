import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { resolveB2bPrice } from "@/lib/commerce/reference-features";

export type ApprovedB2bAccount = {
  id: string;
  company_name: string;
  discount_pct: number;
  credit_limit_tnd: number;
  credit_used_tnd: number;
  payment_terms_days: number;
};

type PriceOverrideRow = {
  variant_id: string;
  custom_price_tnd: number;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

/**
 * Loads the logged-in user's approved B2B account + negotiated price overrides.
 * Returns null account for anonymous or standard retail shoppers (zero extra queries when logged out).
 */
export function useB2bPricing() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["store", "b2b-pricing", user?.id ?? null],
    enabled: Boolean(user?.id),
    staleTime: 60_000,
    queryFn: async (): Promise<{
      account: ApprovedB2bAccount | null;
      overrides: PriceOverrideRow[];
    }> => {
      if (!user?.id) return { account: null, overrides: [] };
      const { data: acc } = await sb
        .from("b2b_accounts")
        .select(
          "id, company_name, discount_pct, credit_limit_tnd, credit_used_tnd, payment_terms_days",
        )
        .eq("user_id", user.id)
        .eq("status", "approved")
        .maybeSingle();
      if (!acc) return { account: null, overrides: [] };
      const { data: ov } = await sb
        .from("b2b_price_overrides")
        .select("variant_id, custom_price_tnd")
        .eq("b2b_account_id", acc.id);
      return {
        account: {
          id: String(acc.id),
          company_name: String(acc.company_name),
          discount_pct: Number(acc.discount_pct ?? 0),
          credit_limit_tnd: Number(acc.credit_limit_tnd ?? 0),
          credit_used_tnd: Number(acc.credit_used_tnd ?? 0),
          payment_terms_days: Number(acc.payment_terms_days ?? 30),
        },
        overrides: ((ov ?? []) as PriceOverrideRow[]).map((r) => ({
          variant_id: String(r.variant_id),
          custom_price_tnd: Number(r.custom_price_tnd),
        })),
      };
    },
  });

  const account = q.data?.account ?? null;
  const overrides = q.data?.overrides ?? [];

  function resolvePrice(
    publicPriceTnd: number,
    ids?: { productId?: string | null; variantId?: string | null },
  ): { priceTnd: number; isB2bPrice: boolean } {
    if (!account) return { priceTnd: publicPriceTnd, isB2bPrice: false };
    const match = (ids?.variantId && overrides.find((o) => o.variant_id === ids.variantId)) || null;
    const priceTnd = resolveB2bPrice({
      publicPriceTnd,
      discountPct: account.discount_pct,
      customPriceTnd: match ? match.custom_price_tnd : null,
    });
    return { priceTnd, isB2bPrice: priceTnd < publicPriceTnd || Boolean(match) };
  }

  return {
    account,
    isApprovedB2b: Boolean(account),
    creditAvailableTnd: account
      ? Math.max(0, Number((account.credit_limit_tnd - account.credit_used_tnd).toFixed(3)))
      : 0,
    resolvePrice,
  };
}
