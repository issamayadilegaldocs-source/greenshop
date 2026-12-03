import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0092 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Note = {
  id: string;
  reference: string;
  quantity: number;
  amount_tnd: number;
  reason: string;
  status: "expected" | "received" | "settled" | "refused";
  created_at: string;
  suppliers: { name: string } | null;
  product_variants: { sku: string } | null;
};

const STATUS: Record<Note["status"], [fr: string, ar: string]> = {
  expected: ["Attendu", "منتظر"],
  received: ["Avoir reçu", "تم استلام الإشعار"],
  settled: ["Soldé", "مسوى"],
  refused: ["Refusé", "مرفوض"],
};

const EMPTY = { variant: "", supplier: "", qty: "1", amount: "", reason: "" };

/** Damaged units sent back to a supplier and the credit expected for them (§5.4, §6). */
export function SupplierReturns() {
  const { tr, locale } = useI18n();
  const { isAdmin, can } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);

  const q = useQuery({
    queryKey: ["erp", "supplier-returns"],
    queryFn: async () => {
      const [damaged, suppliers, notes] = await Promise.all([
        supabase
          .from("inventory")
          .select("variant_id, damaged, product_variants(sku, products(name_fr))")
          .gt("damaged", 0)
          .limit(500),
        supabase.from("suppliers").select("id, name").order("name"),
        db
          .from("supplier_credit_notes")
          .select("*, suppliers(name), product_variants(sku)")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      if (damaged.error) throw damaged.error;
      if (suppliers.error) throw suppliers.error;
      if (notes.error) throw notes.error;
      return { damaged: damaged.data, suppliers: suppliers.data, notes: notes.data as Note[] };
    },
  });
  const done = () => qc.invalidateQueries({ queryKey: ["erp", "supplier-returns"] });
  const onError = (e: unknown) => toast.error(dbErrorMessage(e));

  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("return_to_supplier", {
        _variant_id: form.variant,
        _quantity: Number(form.qty),
        _supplier_id: form.supplier,
        _amount_tnd: Number(form.amount.replace(",", ".")),
        _reason: form.reason,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (ref) => {
      setForm(EMPTY);
      toast.success(`${tr("Retour enregistré", "تم تسجيل الإرجاع")} ${ref}`);
      done();
    },
    onError,
  });

  const setStatus = useMutation({
    mutationFn: async (v: { id: string; status: Note["status"] }) => {
      const { error } = await db.rpc("set_supplier_credit_status", {
        _id: v.id,
        _status: v.status,
      });
      if (error) throw error;
    },
    onSuccess: done,
    onError,
  });

  if (q.error) return <p className="text-sm text-destructive">{dbErrorMessage(q.error)}</p>;
  if (!q.data) return null;
  const select = "h-9 rounded-md border bg-background px-2 text-sm";

  return (
    <div className="space-y-4">
      {(isAdmin || can("inventory.manage")) && (
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          <select
            required
            className={select}
            aria-label={tr("Article endommagé", "منتج تالف")}
            value={form.variant}
            onChange={(e) => setForm({ ...form, variant: e.target.value })}
          >
            <option value="">{tr("Article endommagé…", "منتج تالف…")}</option>
            {q.data.damaged.map((d) => (
              <option key={d.variant_id} value={d.variant_id}>
                {d.product_variants?.products?.name_fr} · {d.product_variants?.sku} ({d.damaged})
              </option>
            ))}
          </select>
          <select
            required
            className={select}
            aria-label={tr("Fournisseur", "المزود")}
            value={form.supplier}
            onChange={(e) => setForm({ ...form, supplier: e.target.value })}
          >
            <option value="">{tr("Fournisseur…", "المزود…")}</option>
            {q.data.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Input
            required
            type="number"
            min={1}
            className="w-24"
            aria-label={tr("Quantité", "الكمية")}
            value={form.qty}
            onChange={(e) => setForm({ ...form, qty: e.target.value })}
          />
          <Input
            required
            type="number"
            min={0}
            step="0.001"
            className="w-36"
            placeholder={tr("Avoir attendu (TND)", "الإشعار المنتظر")}
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
          <Input
            required
            minLength={2}
            maxLength={300}
            className="w-56"
            placeholder={tr("Motif", "السبب")}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
          <Button type="submit" disabled={send.isPending}>
            {tr("Renvoyer au fournisseur", "إرجاع للمزود")}
          </Button>
        </form>
      )}
      <ul className="divide-y rounded-xl border bg-card text-sm">
        {q.data.notes.length === 0 && (
          <li className="p-4 text-muted-foreground">
            {tr("Aucun retour fournisseur.", "لا توجد إرجاعات للمزودين.")}
          </li>
        )}
        {q.data.notes.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <span>
              <b>{n.reference}</b> · {n.suppliers?.name} · {n.product_variants?.sku} × {n.quantity}{" "}
              · {formatTND(Number(n.amount_tnd), locale)}
              <span className="block text-xs text-muted-foreground">
                {formatDate(n.created_at, locale)} · {n.reason}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-xs">{tr(...STATUS[n.status])}</span>
              {(isAdmin || can("finances.manage")) &&
                (n.status === "expected" || n.status === "received") &&
                (["received", "settled", "refused"] as const)
                  .filter((s) => s !== n.status)
                  .map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant="outline"
                      disabled={setStatus.isPending}
                      onClick={() => setStatus.mutate({ id: n.id, status: s })}
                    >
                      {tr(...STATUS[s])}
                    </Button>
                  ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
