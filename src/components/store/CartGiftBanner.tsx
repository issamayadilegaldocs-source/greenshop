import { useQuery } from "@tanstack/react-query";
import { Gift } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";

type GiftRuleRow = {
  id: string;
  name_fr: string;
  name_ar: string;
  min_order_tnd: number;
};

/**
 * Displays active free-gift progress or awarded notice in the cart (B2).
 * The gift itself is attached automatically server-side in Postgres on order creation.
 */
export function CartGiftBanner({ subtotalTnd }: { subtotalTnd: number }) {
  const { locale, tr } = useI18n();
  const q = useQuery({
    queryKey: ["public", "active-gift-rules"],
    staleTime: 60_000,
    queryFn: async (): Promise<GiftRuleRow[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any)
        .from("gift_rules")
        .select("id, name_fr, name_ar, min_order_tnd")
        .eq("is_active", true)
        .order("min_order_tnd", { ascending: true });
      return (data ?? []) as GiftRuleRow[];
    },
  });

  const rules = q.data ?? [];
  if (rules.length === 0 || subtotalTnd <= 0) return null;

  const unlocked = [...rules].reverse().find((r) => subtotalTnd >= Number(r.min_order_tnd));
  const nextRule = rules.find((r) => subtotalTnd < Number(r.min_order_tnd));

  if (unlocked) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
        <Gift className="h-4 w-4 shrink-0 text-emerald-700" />
        <span>
          <strong>{tr("Cadeau offert inclus :", "هدية مجانية مضافة:")}</strong>{" "}
          {pickLocale(unlocked as Record<string, unknown>, "name", locale)}
        </span>
      </div>
    );
  }

  if (nextRule) {
    const remaining = Math.max(0, Number(nextRule.min_order_tnd) - subtotalTnd);
    return (
      <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
        <Gift className="h-4 w-4 shrink-0 text-amber-700" />
        <span>
          {tr(
            `Plus que ${formatTND(remaining, locale)} pour recevoir : ${nextRule.name_fr}`,
            `بقي ${formatTND(remaining, locale)} فقط للحصول على: ${nextRule.name_ar || nextRule.name_fr}`,
          )}
        </span>
      </div>
    );
  }

  return null;
}
