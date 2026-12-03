import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type Quote = {
  id: string;
  title: string;
  amount: number | null;
  currency: string;
  lead_time_days: number | null;
  status: keyof typeof STATUS;
  created_at: string;
  suppliers: { name: string } | null;
};

const STATUS = {
  requested: ["Demandé", "مطلوب"],
  received: ["Devis reçu", "تم استلام العرض"],
  accepted: ["Accepté", "مقبول"],
  rejected: ["Refusé", "مرفوض"],
} as const;

const EMPTY = { supplier_id: "", title: "", amount: "", currency: "TND", lead: "" };

// Not in the generated types until migration 0090 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Price requests and quotes (cahier des charges §5.2). Accepting one commits nothing. */
export function SupplierQuotes() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const q = useQuery({
    queryKey: ["admin", "supplier-quotes"],
    queryFn: async () => {
      const { data, error } = await db
        .from("supplier_quotes")
        .select("id, title, amount, currency, lead_time_days, status, created_at, suppliers(name)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as Quote[];
    },
  });
  const suppliers = useQuery({
    queryKey: ["admin", "supplier-quotes", "suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("id, name").order("name");
      if (error) throw error;
      return data;
    },
  });
  const done = () => qc.invalidateQueries({ queryKey: ["admin", "supplier-quotes"] });
  const onError = (e: unknown) => toast.error(dbErrorMessage(e));
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("supplier_quotes").insert({
        supplier_id: form.supplier_id,
        title: form.title,
        amount: form.amount ? Number(form.amount) : null,
        currency: form.currency,
        lead_time_days: form.lead ? Number(form.lead) : null,
        status: form.amount ? "received" : "requested",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm(EMPTY);
      void done();
    },
    onError,
  });
  const setStatus = useMutation({
    mutationFn: async (v: { id: string; status: string }) => {
      const { error } = await db
        .from("supplier_quotes")
        .update({ status: v.status })
        .eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: done,
    onError,
  });
  const select = "h-9 rounded-md border bg-background px-2 text-sm";

  return (
    <div className="space-y-4 text-sm">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <select
          className={select}
          required
          aria-label={tr("Fournisseur", "المزود")}
          value={form.supplier_id}
          onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
        >
          <option value="">{tr("Fournisseur…", "المزود…")}</option>
          {suppliers.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <Input
          className="min-w-48 flex-1"
          required
          maxLength={200}
          placeholder={tr("Objet de la demande", "موضوع الطلب")}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
        <Input
          className="w-28"
          type="number"
          min={0}
          step="0.001"
          placeholder={tr("Montant", "المبلغ")}
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
        <select
          className={select}
          aria-label={tr("Devise", "العملة")}
          value={form.currency}
          onChange={(e) => setForm({ ...form, currency: e.target.value })}
        >
          {["TND", "CNY", "USD", "EUR"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <Input
          className="w-28"
          type="number"
          min={0}
          max={730}
          placeholder={tr("Délai (j)", "المدة (يوم)")}
          value={form.lead}
          onChange={(e) => setForm({ ...form, lead: e.target.value })}
        />
        <Button type="submit" size="sm" disabled={add.isPending}>
          {tr("Ajouter", "إضافة")}
        </Button>
      </form>
      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data?.length ? (
        <p className="text-muted-foreground">{tr("Aucune demande de prix.", "لا توجد طلبات.")}</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {q.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span>
                <span className="font-semibold">{r.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {r.suppliers?.name} · {formatDate(r.created_at, locale)}
                  {r.amount != null ? ` · ${r.amount} ${r.currency}` : ""}
                  {r.lead_time_days != null ? ` · ${r.lead_time_days} ${tr("j", "يوم")}` : ""}
                </span>
              </span>
              <select
                className={select}
                aria-label={tr("Statut", "الحالة")}
                value={r.status}
                onChange={(e) => setStatus.mutate({ id: r.id, status: e.target.value })}
              >
                {Object.entries(STATUS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {tr(label[0], label[1])}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
