import { supabase } from "@/integrations/supabase/client";
import { buildCode39Svg } from "@/lib/ops/tunisia-ops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type FulfillmentTaskStatus =
  "pending" | "picking" | "picked" | "packing" | "packed" | "handed_over" | "blocked";

export type FulfillmentTaskItemRow = {
  id: string;
  task_id: string;
  order_item_id: string;
  variant_id: string | null;
  sku: string;
  product_name: string;
  variant_label: string | null;
  expected_qty: number;
  picked_qty: number;
  damaged_qty: number;
  missing_qty: number;
  status: "pending" | "partial" | "picked" | "exception";
};

export type FulfillmentTaskRow = {
  id: string;
  order_id: string;
  assigned_to: string | null;
  status: FulfillmentTaskStatus;
  packing_checklist: {
    items_verified?: boolean;
    protective_wrap?: boolean;
    invoice_enclosed?: boolean;
  };
  parcel_weight_kg: number | null;
  parcel_dimensions: string | null;
  package_type: string | null;
  exception_reason: string | null;
  carrier_handover_ref: string | null;
  handed_over_at: string | null;
  created_at: string;
  updated_at: string;
  fulfillment_task_items?: FulfillmentTaskItemRow[];
};

export type ScanPickingResult = {
  ok: boolean;
  outcome: "accepted" | "wrong_sku" | "over_quantity";
  sku?: string;
  scanned_code?: string;
  expected_skus?: string[];
  picked_qty?: number;
  expected_qty?: number;
  all_picked?: boolean;
};

export type WarehouseScanLogRow = {
  id: string;
  context: string;
  order_id: string | null;
  task_id: string | null;
  scanned_code: string;
  expected_sku: string | null;
  outcome: string;
  qty: number;
  note: string | null;
  created_at: string;
};

export async function startFulfillmentTask(
  orderId: string,
): Promise<{ task_id: string; status: string }> {
  const { data, error } = await db.rpc("start_fulfillment_task", { _order_id: orderId });
  if (error) throw error;
  return data;
}

export async function scanPickingItem(
  taskId: string,
  code: string,
  qty = 1,
  idempotencyKey?: string,
): Promise<ScanPickingResult & { idempotent_replay?: boolean }> {
  const { data, error } = await db.rpc("scan_picking_item", {
    _task_id: taskId,
    _code: code,
    _qty: qty,
    _idempotency_key: idempotencyKey ?? null,
  });
  if (error) throw error;
  return data as ScanPickingResult & { idempotent_replay?: boolean };
}

export async function reportPickingException(params: {
  taskId: string;
  taskItemId: string;
  type: "missing" | "damaged";
  qty: number;
  reason: string;
}): Promise<{ ok: boolean; task_status: string }> {
  const { data, error } = await db.rpc("report_picking_exception", {
    _task_id: params.taskId,
    _task_item_id: params.taskItemId,
    _type: params.type,
    _qty: params.qty,
    _reason: params.reason,
  });
  if (error) throw error;
  return data;
}

export async function completePackingAndHandover(params: {
  taskId: string;
  checklist?: Record<string, boolean>;
  weightKg?: number | null;
  dimensions?: string | null;
  packageType?: string | null;
  carrierRef?: string | null;
  handover?: boolean;
  approveException?: boolean;
}): Promise<{ ok: boolean; task_id: string; status: string }> {
  const { data, error } = await db.rpc("complete_packing_and_handover", {
    _task_id: params.taskId,
    _checklist: params.checklist ?? null,
    _weight_kg: params.weightKg ?? null,
    _dimensions: params.dimensions ?? null,
    _package_type: params.packageType ?? null,
    _carrier_ref: params.carrierRef ?? null,
    _handover: params.handover ?? false,
    _approve_exception: params.approveException ?? false,
  });
  if (error) throw error;
  return data;
}

export async function registerVariantBarcode(params: {
  variantId: string;
  code?: string;
  origin?: "manufacturer" | "supplier" | "internal";
  isPrimary?: boolean;
}): Promise<{ id: string; code: string; origin: string }> {
  const { data, error } = await db.rpc("register_variant_barcode", {
    _variant_id: params.variantId,
    _code: params.code ?? null,
    _origin: params.origin ?? "internal",
    _is_primary: params.isPrimary ?? true,
  });
  if (error) throw error;
  return data;
}

export function buildInternalBarcodeLabelHtml(params: {
  sku: string;
  barcode: string;
  productName: string;
  variantLabel?: string | null;
}): string {
  const svg = buildCode39Svg(params.barcode);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Label ${esc(params.sku)}</title>
<style>
  @page { size: 60mm 40mm; margin: 2mm; }
  body { font-family: system-ui, sans-serif; margin: 0; padding: 4px; text-align: center; }
  .name { font-size: 10px; font-weight: 700; margin-bottom: 2px; }
  .var { font-size: 9px; color: #444; margin-bottom: 4px; }
  .svg svg { max-width: 100%; height: auto; }
  .sku { font-size: 9px; font-family: monospace; margin-top: 2px; }
</style>
</head>
<body>
  <div class="name">${esc(params.productName)}</div>
  ${params.variantLabel ? `<div class="var">${esc(params.variantLabel)}</div>` : ""}
  <div class="svg">${svg}</div>
  <div class="sku">SKU: ${esc(params.sku)}</div>
</body>
</html>`;
}
