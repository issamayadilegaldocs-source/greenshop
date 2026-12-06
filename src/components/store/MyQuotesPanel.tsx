import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

type QuoteItem = {
  variant_id: string;
  product_name?: string;
  quantity: number;
  unit_price_tnd: number;
};

type CustomerQuoteRow = {
  id: string;
  quote_number: string;
  status: string;
  subtotal_tnd: number;
  discount_tnd: number;
  total_tnd: number;
  valid_until: string;
  items: QuoteItem[];
  created_at: string;
};

export function MyQuotesPanel() {
  const { user } = useAuth();
  const { locale, tr } = useI18n();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["account", "my-quotes", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async (): Promise<CustomerQuoteRow[]> => {
      const { data, error } = await sb
        .from("customer_quotes")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CustomerQuoteRow[];
    },
  });

  const acceptMut = useMutation({
    mutationFn: async (quoteId: string) => {
      const { data, error } = await sb.rpc("convert_quote_to_order", { _quote_id: quoteId });
      if (error) throw error;
      return data as { reference?: string };
    },
    onSuccess: (res) => {
      toast.success(
        tr(
          `Devis accepté et transformé en commande ${res?.reference ?? ""} !`,
          `تم قبول عرض السعر وتحويله إلى طلبية ${res?.reference ?? ""}!`,
        ),
      );
      void qc.invalidateQueries({ queryKey: ["account", "my-quotes"] });
      void qc.invalidateQueries({ queryKey: ["my-orders"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rows = q.data ?? [];
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
        <FileText className="mx-auto mb-2 h-6 w-6 opacity-50" />
        {tr("Vous n'avez aucun devis pour le moment.", "ليس لديك أي عرض سعر حالياً.")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {rows.map((quote) => (
        <div key={quote.id} className="rounded-xl border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{quote.quote_number}</p>
              <p className="text-xs text-muted-foreground">
                {tr("Valable jusqu'au", "صالح حتى")} {formatDate(quote.valid_until, locale)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{quote.status}</Badge>
              <span className="font-bold tabular-nums">
                {formatTND(Number(quote.total_tnd), locale)}
              </span>
            </div>
          </div>

          {Array.isArray(quote.items) && quote.items.length > 0 && (
            <ul className="mt-2.5 divide-y border-t pt-2 text-xs">
              {quote.items.map((it, idx) => (
                <li key={`${it.variant_id}-${idx}`} className="flex justify-between py-1">
                  <span>
                    {it.product_name ?? it.variant_id} × {it.quantity}
                  </span>
                  <span className="tabular-nums">
                    {formatTND(Number(it.unit_price_tnd) * Number(it.quantity), locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {quote.status === "sent" && (
            <div className="mt-3 flex justify-end border-t pt-3">
              <Button
                size="sm"
                disabled={acceptMut.isPending}
                onClick={() => acceptMut.mutate(quote.id)}
              >
                <ShoppingCart className="me-1.5 h-3.5 w-3.5" />
                {tr("Accepter et commander", "قبول وتأكيد الطلبية")}
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
