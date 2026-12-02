import {
  Check,
  Clock,
  Navigation,
  PackageCheck,
  PhoneOff,
  PackageOpen,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  TIMELINE_STEPS,
  orderStatusBadgeClass,
  orderStatusDotClass,
  paymentStatusBadgeClass,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus | string;
  className?: string;
}) {
  const { tr } = useI18n();
  const key = status as OrderStatus;
  const label = ORDER_STATUS_LABELS[key] ?? [status, status];
  return (
    <Badge
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold shadow-none whitespace-nowrap",
        orderStatusBadgeClass(key),
        className,
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          orderStatusDotClass(key),
          key === "pending" && "animate-pulse",
        )}
      />
      {tr(label[0], label[1])}
    </Badge>
  );
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: PaymentStatus | string;
  className?: string;
}) {
  const { tr } = useI18n();
  const key = status as PaymentStatus;
  const label = PAYMENT_STATUS_LABELS[key] ?? [status, status];
  const dot =
    key === "paid" ? "bg-emerald-500" : key === "refunded" ? "bg-orange-500" : "bg-slate-400";
  return (
    <Badge
      variant="secondary"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold shadow-none whitespace-nowrap",
        paymentStatusBadgeClass(key),
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dot)} />
      {tr(label[0], label[1])}
    </Badge>
  );
}

const STEP_ICONS: Record<OrderStatus, typeof Clock> = {
  pending: Clock,
  unreachable: PhoneOff,
  confirmed: Check,
  ready_to_ship: PackageCheck,
  refused: XCircle,
  return_in_progress: RotateCcw,
  preparing: PackageOpen,
  shipped: Truck,
  out_for_delivery: Navigation,
  delivered: PackageCheck,
  cancelled: XCircle,
  returned: RotateCcw,
};

/**
 * Horizontal visual hero tracking stepper for Admin Order Detail & Tracking views.
 */
export function OrderTrackingStepper({
  status,
  history,
  cancelOrReturnNote,
}: {
  status: OrderStatus | string;
  history?: { to_status: string; created_at: string; note?: string | null }[];
  cancelOrReturnNote?: string | null;
}) {
  const { tr, locale } = useI18n();
  const current = status as OrderStatus;
  const byStatus = new Map((history ?? []).map((h) => [h.to_status, h]));

  if (current === "cancelled" || current === "returned") {
    const isCancel = current === "cancelled";
    const entry = byStatus.get(current);
    const Icon = isCancel ? XCircle : RotateCcw;
    const reasonText = cancelOrReturnNote || entry?.note;
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4",
          isCancel
            ? "border-rose-200 bg-rose-50/70 text-rose-950"
            : "border-orange-200 bg-orange-50/70 text-orange-950",
        )}
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-xl",
              isCancel ? "bg-rose-100 text-rose-700" : "bg-orange-100 text-orange-700",
            )}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold">
                {isCancel
                  ? tr("Commande annulée", "تم إلغاء الطلب")
                  : tr("Commande retournée", "تم إرجاع الطلب")}
              </p>
              <OrderStatusBadge status={current} />
            </div>
            {reasonText && (
              <p className="mt-1 text-xs opacity-90">
                {tr("Motif", "السبب")} : {reasonText}
              </p>
            )}
          </div>
        </div>
        {entry?.created_at && (
          <p className="text-xs font-medium opacity-75">
            {formatDate(entry.created_at, locale, true)}
          </p>
        )}
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    TIMELINE_STEPS.findIndex((s) => s === current),
  );
  const progressPct =
    TIMELINE_STEPS.length > 1 ? (activeIdx / (TIMELINE_STEPS.length - 1)) * 100 : 0;

  return (
    <div className="rounded-xl border bg-card p-4 shadow-card sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {tr("Progression du suivi commande", "تتبع مراحل الطلب")}
        </p>
        <span className="text-xs font-semibold text-primary tabular-nums">
          {tr(
            `Étape ${activeIdx + 1} sur ${TIMELINE_STEPS.length}`,
            `المرحلة ${activeIdx + 1} من ${TIMELINE_STEPS.length}`,
          )}
        </span>
      </div>

      {/* Desktop horizontal stepper */}
      <div className="relative hidden md:block">
        <div className="absolute inset-x-8 top-5 h-1 rounded-full bg-muted" aria-hidden="true">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <ol className="relative grid grid-cols-6 gap-2">
          {TIMELINE_STEPS.map((step, i) => {
            const completed = i < activeIdx;
            const isCurrent = i === activeIdx;
            const Icon = STEP_ICONS[step];
            const entry = byStatus.get(step);
            const [fr, ar] = ORDER_STATUS_LABELS[step];
            return (
              <li key={step} className="flex flex-col items-center text-center">
                <span
                  className={cn(
                    "relative z-10 grid h-10 w-10 place-items-center rounded-full border-2 transition-all",
                    completed && "border-primary bg-primary text-primary-foreground shadow-sm",
                    isCurrent &&
                      "border-primary bg-primary-soft text-primary ring-4 ring-primary/15",
                    !completed && !isCurrent && "border-border bg-card text-muted-foreground",
                  )}
                >
                  {completed ? (
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  ) : (
                    <Icon className="h-4 w-4" />
                  )}
                </span>
                <p
                  className={cn(
                    "mt-2 text-xs font-semibold leading-tight",
                    isCurrent
                      ? "text-primary"
                      : completed
                        ? "text-foreground"
                        : "text-muted-foreground",
                  )}
                >
                  {tr(fr, ar)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {entry?.created_at
                    ? formatDate(entry.created_at, locale, true)
                    : isCurrent
                      ? tr("En cours", "حالياً")
                      : "—"}
                </p>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Mobile compact vertical stepper */}
      <ol className="space-y-3 md:hidden">
        {TIMELINE_STEPS.map((step, i) => {
          const completed = i < activeIdx;
          const isCurrent = i === activeIdx;
          const Icon = STEP_ICONS[step];
          const entry = byStatus.get(step);
          const [fr, ar] = ORDER_STATUS_LABELS[step];
          return (
            <li key={step} className="flex items-start gap-3">
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full border text-xs",
                  completed && "border-primary bg-primary text-primary-foreground",
                  isCurrent && "border-primary bg-primary-soft text-primary ring-2 ring-primary/20",
                  !completed && !isCurrent && "border-border bg-muted text-muted-foreground",
                )}
              >
                {completed ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-sm font-semibold",
                    isCurrent
                      ? "text-primary"
                      : completed
                        ? "text-foreground"
                        : "text-muted-foreground",
                  )}
                >
                  {tr(fr, ar)}
                </p>
                {entry?.created_at && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatDate(entry.created_at, locale, true)}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function OrderTimeline({
  status,
  history,
}: {
  status: OrderStatus | string;
  history?: { to_status: string; created_at: string }[];
}) {
  const { tr, locale } = useI18n();
  const current = status as OrderStatus;
  const byStatus = new Map((history ?? []).map((h) => [h.to_status, h.created_at]));

  if (current === "cancelled" || current === "returned") {
    return (
      <div className="rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        <OrderStatusBadge status={current} />
        {byStatus.get(current) && (
          <p className="mt-1 text-muted-foreground">
            {formatDate(byStatus.get(current), locale, true)}
          </p>
        )}
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    TIMELINE_STEPS.findIndex((s) => s === current),
  );

  return (
    <ol className="relative space-y-4 before:absolute before:bottom-3 before:start-3 before:top-3 before:w-0.5 before:bg-border">
      {TIMELINE_STEPS.map((step, i) => {
        const done = i <= activeIdx;
        const isCurrent = i === activeIdx;
        const at = byStatus.get(step);
        const [fr, ar] = ORDER_STATUS_LABELS[step];
        return (
          <li key={step} className="relative flex items-start gap-3">
            <span
              className={cn(
                "relative z-10 mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold",
                done
                  ? "bg-primary text-primary-foreground"
                  : "border bg-card text-muted-foreground",
                isCurrent && "ring-4 ring-primary/15",
              )}
            >
              {i < activeIdx ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "text-sm font-medium",
                  isCurrent ? "font-semibold text-primary" : !done && "text-muted-foreground",
                )}
              >
                {tr(fr, ar)}
              </p>
              {at && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(at, locale, true)}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
