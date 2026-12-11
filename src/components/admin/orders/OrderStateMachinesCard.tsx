import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Banknote, History, LockOpen, PackageCheck, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchOrderStateEvents,
  getAllowedNextStates,
  isTerminalState,
  stateLabel,
  transitionOrderDomainState,
  type StateDomain,
} from "@/lib/state-machines";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type Props = {
  orderId: string;
  orderState: string;
  shipmentState: string;
  collectionState: string;
  isAdmin: boolean;
  onChanged?: () => void;
};

export function OrderStateMachinesCard({
  orderId,
  orderState,
  shipmentState,
  collectionState,
  isAdmin,
  onChanged,
}: Props) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [reopenDomain, setReopenDomain] = useState<StateDomain | null>(null);
  const [showLog, setShowLog] = useState(false);

  const [attemptKey, setAttemptKey] = useState(() => `${orderId}:${crypto.randomUUID()}`);

  const eventsQ = useQuery({
    queryKey: ["admin", "order-state-events", orderId],
    queryFn: () => fetchOrderStateEvents(orderId),
    enabled: showLog,
  });

  const transitionMut = useMutation({
    mutationFn: (vars: { domain: StateDomain; toState: string; allowReopen?: boolean }) =>
      transitionOrderDomainState({
        orderId,
        domain: vars.domain,
        toState: vars.toState,
        reason: reason.trim() || undefined,
        allowReopen: vars.allowReopen,
        idempotencyKey: `${attemptKey}:${vars.domain}:${vars.toState}`,
      }),
    onSuccess: (res) => {
      toast.success(
        tr(
          `Transition effectuée : ${res.from_state} → ${res.to_state}`,
          `تم التحديث: ${res.from_state} → ${res.to_state}`,
        ),
      );
      setReason("");
      setReopenDomain(null);
      setAttemptKey(`${orderId}:${crypto.randomUUID()}`);
      qc.invalidateQueries({ queryKey: ["admin", "order-state-events", orderId] });
      onChanged?.();
    },
    onError: (err) => toast.error(dbErrorMessage(err)),
  });

  const machines: {
    domain: StateDomain;
    title: string;
    current: string;
    icon: typeof PackageCheck;
    color: string;
  }[] = [
    {
      domain: "order",
      title: tr("Commande (Commercial)", "الطلب (تجاري)"),
      current: orderState,
      icon: PackageCheck,
      color: "bg-sky-50 text-sky-900 border-sky-200",
    },
    {
      domain: "shipment",
      title: tr("Expédition (Colis)", "الشحن (الطرد)"),
      current: shipmentState,
      icon: Truck,
      color: "bg-violet-50 text-violet-900 border-violet-200",
    },
    {
      domain: "collection",
      title: tr("Règlement / COD (Finance)", "التحصيل / الدفع (مالي)"),
      current: collectionState,
      icon: Banknote,
      color: "bg-emerald-50 text-emerald-900 border-emerald-200",
    },
  ];

  return (
    <div className="rounded-xl border bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            {tr("Machines d'états indépendantes (V5)", "حالات الطلب المستقلة (V5)")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {tr(
              "Commande, colis et encaissement évoluent séparément avec journal immuable.",
              "الطلب والشحن والتحصيل تتطور بشكل مستقل مع سجل غير قابل للتعديل.",
            )}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setShowLog((v) => !v)}>
          <History className="h-3.5 w-3.5 me-1.5" />
          {showLog ? tr("Masquer journal", "إخفاء السجل") : tr("Journal d'états", "سجل الحالات")}
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {machines.map(({ domain, title, current, icon: Icon, color }) => {
          const terminal = isTerminalState(domain, current);
          const reopening = reopenDomain === domain;
          const nextStates = getAllowedNextStates(domain, current, reopening);
          return (
            <div key={domain} className="rounded-lg border p-3 space-y-2.5 bg-background/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {title}
                </span>
              </div>
              <div>
                <Badge variant="outline" className={color}>
                  {stateLabel(domain, current, locale)}
                </Badge>
                <span className="ms-1.5 text-[10px] font-mono text-muted-foreground">
                  {current}
                </span>
              </div>

              {nextStates.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {nextStates.map((next) => (
                    <Button
                      key={next}
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-7 text-xs px-2"
                      disabled={transitionMut.isPending}
                      onClick={() =>
                        transitionMut.mutate({ domain, toState: next, allowReopen: reopening })
                      }
                    >
                      <ArrowRight className="h-3 w-3 me-1" />
                      {stateLabel(domain, next, locale)}
                    </Button>
                  ))}
                </div>
              )}

              {terminal && isAdmin && !reopening && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs px-2 text-amber-700"
                  onClick={() => setReopenDomain(domain)}
                >
                  <LockOpen className="h-3 w-3 me-1" />
                  {tr("Réouverture contrôlée", "إعادة فتح مراقبة")}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={tr(
            "Motif de transition (obligatoire pour réouverture d'un état terminal)…",
            "سبب التغيير (إجباري عند إعادة فتح حالة نهائية)…",
          )}
          className="h-8 text-xs"
        />
      </div>

      {showLog && (
        <div className="border-t pt-3 space-y-1.5 max-h-56 overflow-y-auto">
          {(eventsQ.data ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {tr("Aucun événement enregistré.", "لا توجد أحداث مسجلة.")}
            </p>
          ) : (
            (eventsQ.data ?? []).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs border-b pb-1 last:border-0"
              >
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {ev.domain}
                  </Badge>
                  <span className="font-mono text-[11px]">
                    {ev.from_state} → {ev.to_state}
                  </span>
                  {ev.reason && <span className="text-muted-foreground">({ev.reason})</span>}
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {formatDate(ev.created_at, locale)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
