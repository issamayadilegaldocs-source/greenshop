import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0100 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Row = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  fee: number | null;
  free_threshold: number | null;
  is_active: boolean;
};
const EMPTY = { name: "", from: "", to: "", fee: "", threshold: "" };
const amount = (v: string) => (v.trim() ? Number(v.replace(",", ".")) : null);

/** Dated delivery offers (cahier des charges §8). Hidden until migration 0100. */
export function DeliveryCampaigns() {
  const { tr, locale } = useI18n();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const key = ["admin", "delivery-campaigns"];
  const [form, setForm] = useState(EMPTY);

  const q = useQuery({
    queryKey: key,
    enabled: isAdmin,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("delivery_campaigns")
        .select("*")
        .order("starts_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data as Row[];
    },
  });
  const done = () => qc.invalidateQueries({ queryKey: key });
  const onError = (e: unknown) => toast.error(dbErrorMessage(e));
  const add = useMutation({
    mutationFn: async () => {
      const fee = amount(form.fee);
      const threshold = amount(form.threshold);
      if (fee === null && threshold === null) {
        throw new Error(tr("Indiquez un tarif ou un seuil.", "أدخل التعريفة أو العتبة."));
      }
      const { error } = await db.from("delivery_campaigns").insert({
        name: form.name,
        starts_at: new Date(form.from).toISOString(),
        ends_at: new Date(form.to).toISOString(),
        fee,
        free_threshold: threshold,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm(EMPTY);
      done();
    },
    onError,
  });
  const stop = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db
        .from("delivery_campaigns")
        .update({ is_active: false })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: done,
    onError,
  });
  if (!q.data) return null;
  const field = (k: keyof typeof EMPTY, label: string, extra: object) => (
    <label className="space-y-1">
      <span className="block">{label}</span>
      <Input
        value={form[k]}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        {...extra}
      />
    </label>
  );

  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 text-sm">
      <p className="font-semibold">{tr("Campagnes de livraison", "حملات التوصيل")}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        {field("name", tr("Nom", "الاسم"), { required: true, maxLength: 120, className: "w-48" })}
        {field("from", tr("Début", "البداية"), { required: true, type: "datetime-local" })}
        {field("to", tr("Fin", "النهاية"), { required: true, type: "datetime-local" })}
        {field("fee", tr("Tarif (TND, 0 = offert)", "التعريفة"), {
          type: "number",
          min: 0,
          step: "0.001",
          className: "w-40",
        })}
        {field("threshold", tr("Gratuit dès (TND)", "مجاني ابتداء من"), {
          type: "number",
          min: 0,
          step: "0.001",
          className: "w-36",
        })}
        <Button type="submit" disabled={add.isPending}>
          {tr("Créer", "إنشاء")}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Pendant la période, ces valeurs remplacent celles de toutes les zones. Un champ vide garde la valeur habituelle.",
          "خلال الفترة تعوض هذه القيم قيم كل المناطق.",
        )}
      </p>
      <ul className="divide-y">
        {q.data.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <b>{c.name}</b> · {formatDate(c.starts_at, locale)} → {formatDate(c.ends_at, locale)}
              {c.fee !== null && ` · ${tr("tarif", "تعريفة")} ${formatTND(Number(c.fee), locale)}`}
              {c.free_threshold !== null &&
                ` · ${tr("gratuit dès", "مجاني من")} ${formatTND(Number(c.free_threshold), locale)}`}
              {!c.is_active && ` · ${tr("arrêtée", "متوقفة")}`}
            </span>
            {c.is_active && new Date(c.ends_at) > new Date() && (
              <Button
                size="sm"
                variant="outline"
                disabled={stop.isPending}
                onClick={() => stop.mutate(c.id)}
              >
                {tr("Arrêter", "إيقاف")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
