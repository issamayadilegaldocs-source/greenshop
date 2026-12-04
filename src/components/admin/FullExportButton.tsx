import { logSensitiveAccess } from "@/lib/access-journal";
import { useAuth } from "@/hooks/use-auth";
import { useMutation } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { downloadCsv, toCsv } from "@/lib/csv";
import { fetchAllRows } from "@/lib/fetch-all";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Complete extracts (cahier des charges §22): every row the signed-in profile may read, no costs.
const EXPORTS = {
  orders: async () => {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("orders")
        .select(
          "reference, created_at, status, payment_status, channel, customer_name, phone, email, city, address, subtotal, discount_total, delivery_fee, total, archived_at",
        )
        .order("created_at")
        .order("id")
        .range(from, to),
    );
    if (error) throw error;
    const keys = Object.keys(data[0] ?? {}) as (keyof (typeof data)[number])[];
    return toCsv(
      keys,
      data.map((r) => keys.map((k) => r[k])),
    );
  },
  customers: async () => {
    const [profiles, orders] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase
          .from("profiles")
          .select("id, full_name, email, phone, created_at")
          .order("id")
          .range(from, to),
      ),
      fetchAllRows((from, to) =>
        supabase
          .from("orders")
          .select("user_id, customer_name, phone, email, city, total, status, created_at")
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
    ]);
    if (profiles.error) throw profiles.error;
    if (orders.error) throw orders.error;
    type C = [string, string, string, string, number, number, string];
    const map = new Map<string, C>(
      profiles.data.map((p) => [
        p.id,
        [p.full_name ?? "", p.email ?? "", p.phone ?? "", "", 0, 0, ""],
      ]),
    );
    for (const o of orders.data) {
      const key = o.user_id ?? o.phone;
      const c = map.get(key) ?? [o.customer_name, o.email ?? "", o.phone, "", 0, 0, ""];
      c[3] = o.city ?? c[3];
      c[4] += 1;
      if (o.status === "delivered") c[5] = Math.round((c[5] + Number(o.total)) * 1000) / 1000;
      c[6] = o.created_at;
      map.set(key, c);
    }
    return toCsv(
      ["nom", "email", "telephone", "ville", "commandes", "total_livre_tnd", "derniere_commande"],
      [...map.values()],
    );
  },
  stock: async () => {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("product_variants")
        .select(
          "sku, is_active, products(name_fr, status), inventory(available, reserved, damaged, incoming, low_stock_threshold)",
        )
        .order("id")
        .range(from, to),
    );
    if (error) throw error;
    return toCsv(
      ["sku", "produit", "statut", "active", "disponible", "reserve", "abime", "attendu", "seuil"],
      data.map((v) => {
        const i = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
        return [
          v.sku,
          v.products?.name_fr,
          v.products?.status,
          v.is_active,
          i?.available,
          i?.reserved,
          i?.damaged,
          i?.incoming,
          i?.low_stock_threshold,
        ];
      }),
    );
  },
};

const FILES = { orders: "commandes-complet", customers: "clients", stock: "stock" };

export function FullExportButton({ kind }: { kind: keyof typeof EXPORTS }) {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const run = useMutation({
    mutationFn: EXPORTS[kind],
    onSuccess: (csv) => {
      logSensitiveAccess("export", FILES[kind]);
      downloadCsv(FILES[kind], csv);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!isAdmin) return null;
  return (
    <Button variant="outline" size="sm" disabled={run.isPending} onClick={() => run.mutate()}>
      {run.isPending ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Download className="h-4 w-4" />
      )}
      {tr("Export complet", "تصدير كامل")}
    </Button>
  );
}
