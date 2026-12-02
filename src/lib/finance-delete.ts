import { supabase } from "@/integrations/supabase/client";

export type FinanceTable =
  | "suppliers"
  | "supplier_payments"
  | "supplier_invoices"
  | "operating_expenses"
  | "purchase_orders"
  | "import_shipments"
  | "import_expenses"
  | "erp_attachments"
  | "delivery_shipments"
  | "gift_cards";

export type DeleteWithReason = { id: string; reason: string };

/**
 * Financial rows are never deleted from the browser: the database refuses DELETE and keeps the
 * full row plus the reason in audit_logs (migration 0067, admin_delete_finance_record).
 */
export async function deleteFinanceRecord(table: FinanceTable, { id, reason }: DeleteWithReason) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc("admin_delete_finance_record", {
    _table: table,
    _id: id,
    _reason: reason,
  });
  if (error) throw error;
}
