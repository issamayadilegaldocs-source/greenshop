import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0097 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Row = { id: string; name: string; label_fr: string; active: boolean; created_at: string };
type Result = { variant: "a" | "b"; visitors: number; orders: number };
const MIN_VISITORS = 200;
const EMPTY = { name: "", label_fr: "", label_ar: "" };

/** A/B test of the "buy now" button text (cahier des charges §10). */
export function Experiments() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const key = ["admin", "experiments"];
  const [form, setForm] = useState(EMPTY);

  const q = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("experiments")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return Promise.all(
        (data as Row[]).map(async (e) => {
          const r = await db.rpc("experiment_results", { _experiment_id: e.id });
          if (r.error) throw r.error;
          return { ...e, results: r.data as Result[] };
        }),
      );
    },
  });
  const done = () => qc.invalidateQueries({ queryKey: key });
  const onError = (e: unknown) => toast.error(dbErrorMessage(e));
  const start = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("experiments").insert(form);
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
      const { error } = await db.from("experiments").update({ active: false }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: done,
    onError,
  });
  if (q.error) return <p className="text-sm text-destructive">{dbErrorMessage(q.error)}</p>;
  if (!q.data) return null;
  const running = q.data.some((e) => e.active);

  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        {tr(
          "Teste un autre texte pour le bouton « Acheter maintenant ». Seuls les visiteurs qui acceptent la mesure d'audience participent, la moitié voit le nouveau texte.",
          "اختبار نص آخر لزر الشراء. يشارك فقط من يقبل قياس الجمهور.",
        )}
      </p>
      {!running && (
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate();
          }}
        >
          {(
            [
              ["name", tr("Nom du test", "اسم الاختبار"), 120],
              ["label_fr", tr("Texte B (français)", "النص بالفرنسية"), 60],
              ["label_ar", tr("Texte B (arabe)", "النص بالعربية"), 60],
            ] as const
          ).map(([k, label, max]) => (
            <Input
              key={k}
              required
              maxLength={max}
              className="w-52"
              aria-label={label}
              placeholder={label}
              dir={k === "label_ar" ? "rtl" : undefined}
              value={form[k]}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            />
          ))}
          <Button type="submit" disabled={start.isPending}>
            {tr("Lancer le test", "بدء الاختبار")}
          </Button>
        </form>
      )}
      {q.data.map((e) => (
        <section key={e.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              <b>{e.name}</b> · « {e.label_fr} » · {formatDate(e.created_at, locale)}
            </p>
            {e.active && (
              <Button
                size="sm"
                variant="outline"
                disabled={stop.isPending}
                onClick={() => stop.mutate(e.id)}
              >
                {tr("Arrêter", "إيقاف")}
              </Button>
            )}
          </div>
          <ul>
            {(["a", "b"] as const).map((v) => {
              const r = e.results.find((x) => x.variant === v);
              const visitors = Number(r?.visitors ?? 0);
              const orders = Number(r?.orders ?? 0);
              return (
                <li key={v} className="tabular-nums">
                  {v === "a"
                    ? tr("A (texte actuel)", "أ (الحالي)")
                    : tr("B (nouveau)", "ب (الجديد)")}{" "}
                  : {visitors} {tr("visiteurs", "زائر")}, {orders} {tr("commandes", "طلبية")},{" "}
                  {visitors ? ((orders / visitors) * 100).toFixed(1) : "0"} %
                  {visitors < MIN_VISITORS && (
                    <span className="text-warning">
                      {" "}
                      · {tr("indicatif (moins de 200 visiteurs)", "إرشادي فقط")}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
