import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type Task = {
  id: string;
  title: string;
  due_at: string;
  assigned_to: string | null;
  orders: { reference: string } | null;
};

// Not in the generated types until migration 0090 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Dated call-backs (cahier des charges §9), for one order or for the whole team. */
export function FollowUpTasks({ orderId }: { orderId?: string }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const key = ["admin", "follow-ups", orderId ?? "all"];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      let query = db
        .from("follow_up_tasks")
        .select("id, title, due_at, assigned_to, orders(reference)")
        .is("done_at", null)
        .order("due_at")
        .limit(100);
      if (orderId) query = query.eq("order_id", orderId);
      const { data, error } = await query;
      if (error) throw error;
      return data as Task[];
    },
  });
  const done = () => qc.invalidateQueries({ queryKey: ["admin", "follow-ups"] });
  const onError = (e: unknown) => toast.error(dbErrorMessage(e));
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await db
        .from("follow_up_tasks")
        .insert({ title, due_at: new Date(due).toISOString(), order_id: orderId ?? null });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle("");
      setDue("");
      void done();
    },
    onError,
  });
  const close = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db
        .from("follow_up_tasks")
        .update({ done_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: done,
    onError,
  });

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-bold">{tr("Rappels à faire", "تذكيرات للإنجاز")}</h2>
      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data?.length ? (
        <p className="text-muted-foreground">{tr("Aucun rappel ouvert.", "لا توجد تذكيرات.")}</p>
      ) : (
        <ul className="divide-y">
          {q.data.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-semibold">{t.title}</span>
                <span
                  className={
                    new Date(t.due_at) < new Date()
                      ? "block text-xs text-destructive"
                      : "block text-xs text-muted-foreground"
                  }
                >
                  {formatDate(t.due_at, locale, true)}
                  {t.orders ? ` · ${t.orders.reference}` : ""}
                </span>
              </span>
              <Button size="sm" variant="outline" onClick={() => close.mutate(t.id)}>
                {tr("Fait", "تم")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Input
          className="min-w-40 flex-1"
          required
          maxLength={200}
          placeholder={tr("Rappeler pour…", "تذكير من أجل…")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Input
          className="w-52"
          type="datetime-local"
          required
          aria-label={tr("Échéance", "الموعد")}
          value={due}
          onChange={(e) => setDue(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={add.isPending}>
          {tr("Ajouter", "إضافة")}
        </Button>
      </form>
    </section>
  );
}
