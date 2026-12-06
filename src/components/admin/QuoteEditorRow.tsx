import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

export type EditableQuoteLine = {
  variant_id: string;
  product_name?: string;
  quantity: number;
  unit_price_tnd: number;
};

export function QuoteEditorRow({
  quoteId,
  initialItems,
  initialDiscount,
  initialValidUntil,
}: {
  quoteId: string;
  initialItems: EditableQuoteLine[];
  initialDiscount: number;
  initialValidUntil: string;
}) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [items, setItems] = useState<EditableQuoteLine[]>(
    Array.isArray(initialItems) ? initialItems : [],
  );
  const [discount, setDiscount] = useState(String(initialDiscount ?? 0));
  const [validUntil, setValidUntil] = useState(initialValidUntil?.slice(0, 10) ?? "");

  const sendMut = useMutation({
    mutationFn: async () => {
      const { error } = await sb.rpc("send_customer_quote", {
        _quote_id: quoteId,
        _items: items.map((it) => ({
          ...it,
          unit_price_tnd: Number(it.unit_price_tnd) || 0,
          quantity: Math.max(1, Number(it.quantity) || 1),
        })),
        _discount_tnd: Math.max(0, Number(discount) || 0),
        _valid_until: validUntil || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(
        tr("Devis mis à jour et envoyé au client", "تم تحديث عرض السعر وإرساله للحريف"),
      );
      void qc.invalidateQueries({ queryKey: ["admin", "ref-quotes"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (items.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-2 rounded-lg border bg-muted/20 p-3 text-xs">
      <div className="space-y-1.5">
        {items.map((it, idx) => (
          <div key={`${it.variant_id}-${idx}`} className="flex flex-wrap items-center gap-2">
            <span className="min-w-36 flex-1 truncate font-medium">
              {it.product_name ?? it.variant_id} (×{it.quantity})
            </span>
            <Input
              type="number"
              min={0}
              step="0.001"
              className="h-7 w-28 text-xs"
              value={String(it.unit_price_tnd)}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, unit_price_tnd: Number(e.target.value) || 0 };
                setItems(next);
              }}
            />
            <span className="text-muted-foreground">DT</span>
          </div>
        ))}
      </div>
      <div className="grid gap-2 border-t pt-2 sm:grid-cols-3">
        <div>
          <Label className="text-[11px]">{tr("Remise (DT)", "تخفيض (د.ت)")}</Label>
          <Input
            type="number"
            min={0}
            step="0.001"
            className="h-7 text-xs"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-[11px]">{tr("Valable jusqu'au", "صالح حتى")}</Label>
          <Input
            type="date"
            className="h-7 text-xs"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
          />
        </div>
        <div className="flex items-end">
          <Button
            size="sm"
            variant="outline"
            className="h-7 w-full gap-1 text-xs"
            disabled={sendMut.isPending}
            onClick={() => sendMut.mutate()}
          >
            <Send className="h-3 w-3" />
            {tr("Envoyer au client", "إرسال للحريف")}
          </Button>
        </div>
      </div>
    </div>
  );
}
