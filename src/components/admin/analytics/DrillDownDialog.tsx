import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BiOrder } from "@/lib/bi/bi-api";
import { formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";

export type Drill = { title: string; orders: BiOrder[] };

/** The orders that make up a figure (cahier des charges §10.1). */
export function DrillDownDialog({ drill, onClose }: { drill: Drill | null; onClose: () => void }) {
  const { tr, locale } = useI18n();
  const total = drill?.orders.reduce((s, o) => s + Number(o.total || 0), 0) ?? 0;
  return (
    <Dialog open={!!drill} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        {drill && (
          <>
            <DialogHeader>
              <DialogTitle>{drill.title}</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {drill.orders.length} {tr("commandes", "طلب")} · {formatTND(total, locale)}
              {drill.orders.length > 200 &&
                tr(" (200 plus récentes affichées)", " (أحدث 200 معروضة)")}
            </p>
            <ul className="max-h-[60vh] divide-y overflow-y-auto text-sm">
              {drill.orders.slice(0, 200).map((o) => (
                <li key={o.id}>
                  <Link
                    to="/admin/orders/$orderId"
                    params={{ orderId: o.id }}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-muted/50"
                  >
                    <span className="font-medium" dir="ltr">
                      {o.reference}
                    </span>
                    <span>{formatDate(o.created_at, locale)}</span>
                    <span>
                      {tr(...(ORDER_STATUS_LABELS[o.status as OrderStatus] ?? ["—", "—"]))}
                    </span>
                    <span className="tabular-nums">{formatTND(Number(o.total), locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
