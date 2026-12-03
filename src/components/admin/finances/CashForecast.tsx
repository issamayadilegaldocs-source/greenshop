import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";

type Forecast = {
  lines: {
    direction: "in" | "out";
    bucket: string;
    confirmed: boolean;
    count: number;
    amount: number;
  }[];
  actual_30d: { paid_suppliers: number; collected: number };
};

const ROWS: [direction: "in" | "out", bucket: string, fr: string, ar: string][] = [
  ["out", "overdue", "Fournisseurs : en retard", "الموردون: متأخر"],
  ["out", "d7", "Fournisseurs : sous 7 jours", "الموردون: خلال 7 أيام"],
  ["out", "d30", "Fournisseurs : 8 à 30 jours", "الموردون: من 8 إلى 30 يوماً"],
  ["out", "later", "Fournisseurs : au-delà de 30 jours", "الموردون: بعد 30 يوماً"],
  ["out", "none", "Fournisseurs : sans échéance", "الموردون: بدون تاريخ"],
  ["in", "cod", "COD à encaisser", "الدفع عند الاستلام للتحصيل"],
];

/** Cash forecast from known due dates, kept apart from actual payments (migration 0084). */
export function CashForecast() {
  const { tr, locale } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "finances", "cash-forecast"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cash_forecast");
      if (error) throw error;
      return data as unknown as Forecast;
    },
  });
  // Separate call: absent rather than blocking before migration 0092.
  const credits = useQuery({
    queryKey: ["admin", "finances", "supplier-credits"],
    retry: false,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("open_supplier_credits");
      if (error) throw error;
      return Number(data);
    },
  });
  if (q.error) return <p className="text-sm text-destructive">{dbErrorMessage(q.error)}</p>;
  if (!q.data) return null;

  const cell = (direction: string, bucket: string, confirmed: boolean) => {
    const l = q.data.lines.find(
      (x) => x.direction === direction && x.bucket === bucket && x.confirmed === confirmed,
    );
    return l ? `${formatTND(l.amount, locale)} (${l.count})` : "—";
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 text-start">{tr("Prévision", "التوقعات")}</th>
              <th className="py-1 text-end">{tr("Confirmé", "مؤكد")}</th>
              <th className="py-1 text-end">{tr("Estimation", "تقديري")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {ROWS.map(([d, b, fr, ar]) => (
              <tr key={b}>
                <td className="py-2">{tr(fr, ar)}</td>
                <td className="py-2 text-end font-mono">{cell(d, b, true)}</td>
                <td className="py-2 text-end font-mono text-muted-foreground">
                  {cell(d, b, false)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!!credits.data && (
        <p>
          {tr(
            "Avoirs fournisseur attendus (non déduits des dettes ci-dessus)",
            "إشعارات دائنة منتظرة",
          )}{" "}
          : <b>{formatTND(credits.data, locale)}</b>
        </p>
      )}
      <p>
        {tr("Réel sur 30 jours — payé aux fournisseurs", "الفعلي خلال 30 يوماً — المدفوع للموردين")}{" "}
        : <b>{formatTND(q.data.actual_30d.paid_suppliers, locale)}</b> ·{" "}
        {tr("COD encaissé", "المحصل")} : <b>{formatTND(q.data.actual_30d.collected, locale)}</b>
      </p>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Calcul : reste dû = total du bon de commande moins les paiements enregistrés, daté par l'échéance de la facture, sinon du bon, sinon la réception prévue. Les factures sans bon de commande s'ajoutent. Estimation : bon seulement envoyé, devise étrangère, facture contestée, colis non encore livré. Source : base de données, à jour à l'ouverture. Responsable : finance.",
          "الباقي = مجموع أمر الشراء ناقص الدفعات المسجلة. التقديري: أمر مرسل فقط، عملة أجنبية، فاتورة متنازع عليها، طرد لم يسلم بعد.",
        )}
      </p>
    </div>
  );
}
