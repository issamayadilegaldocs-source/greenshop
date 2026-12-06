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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("export_orders_csv");
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const keys = Object.keys(rows[0] ?? {});
    return toCsv(
      keys,
      rows.map((r) => keys.map((k) => r[k])),
    );
  },
  customers: async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("export_customers_csv");
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const keys = Object.keys(rows[0] ?? {});
    return toCsv(
      keys,
      rows.map((r) => keys.map((k) => r[k])),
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
