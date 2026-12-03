import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Split } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";

type Line = {
  id: string;
  product_name: string;
  variant_label: string | null;
  quantity: number;
};

/** Move lines that cannot ship now into a "reliquat" order (database function split_order). */
export function SplitOrderDialog({
  orderId,
  lines,
  onDone,
}: {
  orderId: string;
  lines: Line[];
  onDone: (newOrderId: string) => void;
}) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const total = lines.reduce((s, l) => s + l.quantity, 0);
  const moved = lines.reduce((s, l) => s + (qty[l.id] ?? 0), 0);

  const split = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("split_order", {
        _order_id: orderId,
        _items: lines
          .filter((l) => (qty[l.id] ?? 0) > 0)
          .map((l) => ({ order_item_id: l.id, quantity: qty[l.id]! })),
        ...(note.trim() ? { _note: note.trim() } : {}),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (newId) => {
      setOpen(false);
      setQty({});
      setNote("");
      toast.success(tr("Reliquat créé", "تم إنشاء الطلب المتبقي"));
      onDone(newId);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Split /> {tr("Fractionner", "تقسيم الطلب")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Expédition partielle", "شحن جزئي")}</DialogTitle>
            <DialogDescription>
              {tr(
                "Indiquez les quantités à reporter dans un reliquat. Le reste part maintenant. Les frais de livraison restent sur cette commande.",
                "حدد الكميات المؤجلة في طلب متبقٍ. الباقي يُشحن الآن. تبقى رسوم التوصيل على هذا الطلب.",
              )}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {l.product_name}
                  {l.variant_label ? ` — ${l.variant_label}` : ""} (× {l.quantity})
                </span>
                <Input
                  type="number"
                  min={0}
                  max={l.quantity}
                  className="w-20"
                  aria-label={tr("Quantité à reporter", "الكمية المؤجلة")}
                  value={qty[l.id] ?? 0}
                  onChange={(e) =>
                    setQty((q) => ({
                      ...q,
                      [l.id]: Math.max(0, Math.min(l.quantity, Math.trunc(+e.target.value || 0))),
                    }))
                  }
                />
              </li>
            ))}
          </ul>
          <Input
            placeholder={tr("Motif (ex. rupture)", "السبب (مثلاً نفاد المخزون)")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <DialogFooter>
            <Button
              disabled={moved === 0 || moved >= total || split.isPending}
              onClick={() => split.mutate()}
            >
              {tr("Créer le reliquat", "إنشاء الطلب المتبقي")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
