import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const SELECT = "h-9 rounded-md border bg-background px-2 text-sm";

type Session = {
  id: string;
  status: "open" | "closed" | "validated";
  opening_float: number;
  opened_at: string;
  closed_at: string | null;
  counted_amount: number | null;
  expected_amount: number | null;
  variance: number | null;
  variance_reason: string | null;
};

type Movement = {
  id: string;
  kind: "sale" | "refund" | "in" | "out";
  amount: number;
  reason: string | null;
};

function useCashAction<T>(fn: (input: T) => Promise<unknown>, done: (res: unknown) => string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (res) => {
      toast.success(done(res));
      qc.invalidateQueries({ queryKey: ["pos"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as unknown;
}

const amount = (v: string) => Number(v.replace(",", "."));
const isAmount = (v: string) => v.trim() !== "" && amount(v) >= 0;

export function CashRegisterPanel() {
  const { tr, locale } = useI18n();
  const { can, isAdmin } = useAuth();
  const [float, setFloat] = useState("");
  const [kind, setKind] = useState<"in" | "out">("out");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [counted, setCounted] = useState("");

  const sessionsQ = useQuery({
    queryKey: ["pos", "cash-sessions"],
    queryFn: async () => {
      const { data, error } = await db
        .from("cash_sessions")
        .select("*")
        .order("opened_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data as Session[];
    },
  });
  const open = sessionsQ.data?.find((s) => s.status === "open") ?? null;
  const history = (sessionsQ.data ?? []).filter((s) => s.status !== "open");

  const movementsQ = useQuery({
    queryKey: ["pos", "cash-movements", open?.id],
    enabled: !!open,
    queryFn: async () => {
      const { data, error } = await db
        .from("cash_movements")
        .select("id, kind, amount, reason")
        .eq("session_id", open!.id)
        // Blind closing: listing sales and refunds would give the expected amount away.
        .in("kind", ["in", "out"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Movement[];
    },
  });

  const openM = useCashAction(
    () => rpc("open_cash_session", { _opening_float: amount(float) }),
    () => {
      setFloat("");
      return tr("Caisse ouverte", "تم فتح الصندوق");
    },
  );
  const moveM = useCashAction(
    () => rpc("add_cash_movement", { _kind: kind, _amount: amount(value), _reason: reason }),
    () => {
      setValue("");
      setReason("");
      return tr("Mouvement enregistré", "تم تسجيل العملية");
    },
  );
  const closeM = useCashAction(
    () => rpc("close_cash_session", { _counted: amount(counted) }),
    (res) => {
      setCounted("");
      const r = res as { variance: number };
      return Number(r.variance) === 0
        ? tr("Caisse fermée, aucun écart", "أُغلق الصندوق دون فارق")
        : tr(
            `Caisse fermée, écart ${formatTND(r.variance, locale)} à valider`,
            `أُغلق الصندوق، فارق ${formatTND(r.variance, locale)} بانتظار المصادقة`,
          );
    },
  );

  const label: Record<Movement["kind"], string> = {
    sale: tr("Vente", "بيع"),
    refund: tr("Remboursement", "استرجاع"),
    in: tr("Entrée", "إدخال"),
    out: tr("Sortie", "إخراج"),
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {open ? tr("Caisse ouverte", "الصندوق مفتوح") : tr("Caisse fermée", "الصندوق مغلق")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sessionsQ.error && <p className="text-destructive">{dbErrorMessage(sessionsQ.error)}</p>}
          {!open ? (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                openM.mutate(undefined);
              }}
            >
              <Input
                inputMode="decimal"
                value={float}
                onChange={(e) => setFloat(e.target.value)}
                aria-label={tr("Fond de caisse initial (DT)", "رصيد الافتتاح")}
                placeholder={tr("Fond initial (DT)", "رصيد الافتتاح")}
                className="w-44"
              />
              <Button type="submit" disabled={!isAmount(float) || openM.isPending}>
                {tr("Ouvrir la caisse", "فتح الصندوق")}
              </Button>
            </form>
          ) : (
            <>
              <p className="text-muted-foreground">
                {tr("Depuis le", "منذ")} {formatDate(open.opened_at, locale)} ·{" "}
                {tr("fond initial", "رصيد الافتتاح")} {formatTND(open.opening_float, locale)}
              </p>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  moveM.mutate(undefined);
                }}
              >
                <select
                  className={SELECT}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as "in" | "out")}
                  aria-label={tr("Type de mouvement", "نوع العملية")}
                >
                  <option value="out">{label.out}</option>
                  <option value="in">{label.in}</option>
                </select>
                <Input
                  inputMode="decimal"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  aria-label={tr("Montant (DT)", "المبلغ")}
                  placeholder={tr("Montant", "المبلغ")}
                  className="w-28"
                />
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  aria-label={tr("Motif", "السبب")}
                  placeholder={tr("Motif", "السبب")}
                  maxLength={300}
                  className="min-w-40 flex-1"
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!(amount(value) > 0) || reason.trim().length < 2 || moveM.isPending}
                >
                  {tr("Enregistrer", "حفظ")}
                </Button>
              </form>
              {(movementsQ.data?.length ?? 0) > 0 && (
                <ul className="max-h-40 divide-y overflow-y-auto rounded-lg border">
                  {movementsQ.data!.map((m) => (
                    <li key={m.id} className="flex justify-between gap-2 px-3 py-1.5">
                      <span className="truncate">
                        {label[m.kind]} · {m.reason}
                      </span>
                      <span className="tabular-nums">{formatTND(m.amount, locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="flex flex-wrap gap-2 border-t pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  closeM.mutate(undefined);
                }}
              >
                <Input
                  inputMode="decimal"
                  value={counted}
                  onChange={(e) => setCounted(e.target.value)}
                  aria-label={tr("Espèces comptées (DT)", "المبلغ المعدود")}
                  placeholder={tr("Espèces comptées", "المبلغ المعدود")}
                  className="w-44"
                />
                <Button type="submit" disabled={!isAmount(counted) || closeM.isPending}>
                  {tr("Fermer la caisse", "إغلاق الصندوق")}
                </Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      {isAdmin && <CounterRefund />}

      {history.length > 0 && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              {tr("Dernières fermetures", "آخر عمليات الإغلاق")}
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y text-sm">
            {history.map((s) => (
              <HistoryRow key={s.id} s={s} canValidate={isAdmin || can("finances.manage")} />
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function HistoryRow({ s, canValidate }: { s: Session; canValidate: boolean }) {
  const { tr, locale } = useI18n();
  const [reason, setReason] = useState("");
  const validateM = useCashAction(
    () => rpc("validate_cash_session", { _session_id: s.id, _reason: reason }),
    () => tr("Écart validé", "تمت المصادقة على الفارق"),
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
      <span>{formatDate(s.closed_at ?? s.opened_at, locale)}</span>
      <span>
        {tr("Attendu", "المنتظر")} {formatTND(s.expected_amount ?? 0, locale)}
      </span>
      <span>
        {tr("Compté", "المعدود")} {formatTND(s.counted_amount ?? 0, locale)}
      </span>
      <span className={Number(s.variance) === 0 ? "" : "font-semibold text-destructive"}>
        {tr("Écart", "الفارق")} {formatTND(s.variance ?? 0, locale)}
      </span>
      {s.status === "validated" ? (
        <span className="text-muted-foreground">
          {tr("Validé", "معتمد")}
          {s.variance_reason ? ` : ${s.variance_reason}` : ""}
        </span>
      ) : canValidate ? (
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            validateM.mutate(undefined);
          }}
        >
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label={tr("Motif de l'écart", "سبب الفارق")}
            placeholder={tr("Motif de l'écart", "سبب الفارق")}
            maxLength={500}
            className="min-w-40 flex-1"
          />
          <Button
            type="submit"
            size="sm"
            disabled={reason.trim().length < 2 || validateM.isPending}
          >
            {tr("Valider", "مصادقة")}
          </Button>
        </form>
      ) : (
        <span className="text-muted-foreground">{tr("À valider", "بانتظار المصادقة")}</span>
      )}
    </div>
  );
}

type SaleLine = {
  id: string;
  product_name: string;
  quantity: number;
  qty: number;
  condition: string;
};

function CounterRefund() {
  const { tr, locale } = useI18n();
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<SaleLine[]>([]);

  const findM = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("reference, order_items(id, product_name, quantity)")
        .eq("reference", reference.trim().toUpperCase())
        .in("payment_method", ["pos_cash", "pos_card"])
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("order_not_found");
      return data.order_items.map((i) => ({ ...i, qty: 0, condition: "resalable" }));
    },
    onSuccess: setLines,
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const picked = lines.filter((l) => l.qty > 0);
  const refundM = useCashAction(
    () =>
      rpc("pos_refund", {
        _reference: reference,
        _reason: reason,
        _items: picked.map((l) => ({
          order_item_id: l.id,
          quantity: l.qty,
          condition: l.condition,
        })),
      }),
    (res) => {
      setLines([]);
      setReference("");
      setReason("");
      const r = res as { reference: string; refund: number; payment_method: string };
      const sum = formatTND(r.refund, locale);
      return r.payment_method === "pos_card"
        ? tr(
            `Retour ${r.reference} : rembourser ${sum} sur le TPE`,
            `إرجاع ${r.reference}: استرجع ${sum} عبر جهاز الدفع`,
          )
        : tr(
            `Retour ${r.reference} : rendre ${sum} en espèces`,
            `إرجاع ${r.reference}: سلّم ${sum} نقداً`,
          );
    },
  );

  const patch = (id: string, p: Partial<SaleLine>) =>
    setLines((all) => all.map((l) => (l.id === id ? { ...l, ...p } : l)));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {tr("Retour et remboursement comptoir", "إرجاع واسترجاع في المحل")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            findM.mutate();
          }}
        >
          <Input
            dir="ltr"
            value={reference}
            onChange={(e) => {
              setReference(e.target.value);
              setLines([]);
            }}
            aria-label={tr("Référence du ticket", "مرجع التذكرة")}
            placeholder="POS-261204-1234"
          />
          <Button type="submit" variant="outline" disabled={!reference.trim() || findM.isPending}>
            {tr("Chercher", "بحث")}
          </Button>
        </form>
        {lines.length > 0 && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              refundM.mutate(undefined);
            }}
          >
            {lines.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  {l.product_name} ({l.quantity})
                </span>
                <Input
                  type="number"
                  min={0}
                  max={l.quantity}
                  value={l.qty}
                  onChange={(e) =>
                    patch(l.id, {
                      qty: Math.min(l.quantity, Math.max(0, Math.trunc(Number(e.target.value)))),
                    })
                  }
                  aria-label={tr("Quantité retournée", "الكمية المرجعة")}
                  className="w-20"
                />
                <select
                  className={SELECT}
                  value={l.condition}
                  onChange={(e) => patch(l.id, { condition: e.target.value })}
                  aria-label={tr("État", "الحالة")}
                >
                  <option value="resalable">{tr("Revendable", "قابل للبيع")}</option>
                  <option value="damaged">{tr("Endommagé", "متضرر")}</option>
                </select>
              </div>
            ))}
            <div className="flex gap-2">
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-label={tr("Motif du retour", "سبب الإرجاع")}
                placeholder={tr("Motif du retour", "سبب الإرجاع")}
                maxLength={200}
              />
              <Button
                type="submit"
                disabled={picked.length === 0 || reason.trim().length < 2 || refundM.isPending}
              >
                {tr("Rembourser", "استرجاع")}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
