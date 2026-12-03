import { supabase } from "@/integrations/supabase/client";
import { roundTnd } from "@/lib/erp/landed-cost";
import { slugify } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;

export type MessagingSettingsStatus = {
  whatsapp_enabled: boolean;
  whatsapp_phone_number_id: string;
  whatsapp_business_account_id: string;
  has_whatsapp_token: boolean;
  sms_enabled: boolean;
  sms_provider: "winsms" | "tunisie_sms";
  sms_sender_id: string;
  has_sms_api_key: boolean;
};

export type WarehouseRow = {
  id: string;
  code: string;
  name_fr: string;
  name_ar: string;
  city: string;
  address: string;
  phone: string | null;
  allow_click_collect: boolean;
  is_default: boolean;
  is_active: boolean;
  created_at: string;
};

export type WarehouseTransferRow = {
  id: string;
  from_warehouse_id: string | null;
  to_warehouse_id: string | null;
  variant_id: string | null;
  sku: string;
  product_name: string;
  quantity: number;
  status: "pending" | "completed";
  note: string | null;
  created_at: string;
};

export async function fetchMessagingSettings(): Promise<MessagingSettingsStatus> {
  const { data, error } = await sb().rpc("admin_get_messaging_settings");
  if (error) throw error;
  return data as MessagingSettingsStatus;
}

export async function saveMessagingSettings(input: {
  whatsapp_enabled: boolean;
  whatsapp_phone_number_id?: string;
  whatsapp_business_account_id?: string;
  whatsapp_access_token?: string;
  sms_enabled: boolean;
  sms_provider: "winsms" | "tunisie_sms";
  sms_sender_id?: string;
  sms_api_key?: string;
}) {
  const { error } = await sb().rpc("admin_save_messaging_settings", {
    _whatsapp_enabled: input.whatsapp_enabled,
    _whatsapp_phone_number_id: input.whatsapp_phone_number_id ?? null,
    _whatsapp_business_account_id: input.whatsapp_business_account_id ?? null,
    _whatsapp_access_token: input.whatsapp_access_token ?? null,
    _sms_enabled: input.sms_enabled,
    _sms_provider: input.sms_provider,
    _sms_sender_id: input.sms_sender_id ?? null,
    _sms_api_key: input.sms_api_key ?? null,
  });
  if (error) throw error;
}

export async function fetchWarehouses(): Promise<WarehouseRow[]> {
  const { data, error } = await sb()
    .from("warehouses")
    .select("*")
    .order("is_default", { ascending: false })
    .order("name_fr");
  if (error) throw error;
  return (data ?? []) as WarehouseRow[];
}

export async function fetchPublicPickupWarehouses(): Promise<WarehouseRow[]> {
  const { data, error } = await sb()
    .from("warehouses")
    .select("*")
    .eq("is_active", true)
    .eq("allow_click_collect", true)
    .order("name_fr");
  if (error) return [];
  return (data ?? []) as WarehouseRow[];
}

export async function saveWarehouse(input: {
  id?: string;
  code: string;
  name_fr: string;
  name_ar?: string;
  city: string;
  address: string;
  phone?: string;
  allow_click_collect: boolean;
  is_active: boolean;
}) {
  const payload = {
    code: input.code.trim().toUpperCase(),
    name_fr: input.name_fr.trim(),
    name_ar: (input.name_ar || input.name_fr).trim(),
    city: input.city.trim() || "Tunis",
    address: input.address.trim(),
    phone: input.phone?.trim() || null,
    allow_click_collect: input.allow_click_collect,
    is_active: input.is_active,
  };
  if (input.id) {
    const { error } = await sb().from("warehouses").update(payload).eq("id", input.id);
    if (error) throw error;
    return;
  }
  const { error } = await sb().from("warehouses").insert(payload);
  if (error) throw error;
}

export async function deleteWarehouse(id: string) {
  const { error } = await sb().from("warehouses").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchWarehouseTransfers(): Promise<WarehouseTransferRow[]> {
  const { data, error } = await sb()
    .from("warehouse_transfers")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as WarehouseTransferRow[];
}

export async function createWarehouseTransfer(input: {
  from_warehouse_id: string;
  to_warehouse_id: string;
  variant_id: string;
  sku: string;
  product_name: string;
  quantity: number;
  note?: string;
}) {
  const { error } = await sb()
    .from("warehouse_transfers")
    .insert({
      from_warehouse_id: input.from_warehouse_id,
      to_warehouse_id: input.to_warehouse_id,
      variant_id: input.variant_id,
      sku: input.sku,
      product_name: input.product_name,
      quantity: Math.max(1, Math.floor(input.quantity)),
      status: "completed",
      note: input.note?.trim() || null,
    });
  if (error) throw error;
}

export async function executePosSaleRpc(input: {
  customer_name: string;
  phone: string;
  city: string;
  payment_method: "pos_cash" | "pos_card";
  items: { variant_id: string; quantity: number }[];
  note?: string;
}): Promise<{ order_id: string; reference: string; total: number }> {
  const { data, error } = await sb().rpc("create_pos_sale", {
    _customer_name: input.customer_name,
    _phone: input.phone,
    _city: input.city,
    _payment_method: input.payment_method,
    _items: input.items,
    _note: input.note ?? null,
  });
  if (error) throw error;
  return data as { order_id: string; reference: string; total: number };
}

export type ParsedCsvProduct = {
  name_fr: string;
  name_ar: string;
  sku: string;
  price_tnd: number;
  cost_tnd: number;
  stock: number;
};

export function parseProductsCsv(raw: string): ParsedCsvProduct[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const startIdx = /name_fr|nom|sku|price/i.test(lines[0] ?? "") ? 1 : 0;
  const out: ParsedCsvProduct[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const sep = (lines[i] ?? "").includes(";") ? ";" : ",";
    const cols = (lines[i] ?? "").split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
    const nameFr = cols[0] ?? "";
    if (cols.every((c) => !c)) continue;
    const nameAr = cols[1] || nameFr;
    const sku = (cols[2] || `SKU-${slugify(nameFr).slice(0, 10)}-${i}`).toUpperCase();
    const price = roundTnd(Math.max(0, Number((cols[3] || "0").replace(",", ".")) || 0));
    const cost = roundTnd(Math.max(0, Number((cols[4] || "0").replace(",", ".")) || 0));
    const stock = Math.max(0, Math.floor(Number(cols[5] || "0") || 0));
    out.push({ name_fr: nameFr, name_ar: nameAr, sku, price_tnd: price, cost_tnd: cost, stock });
  }
  return out;
}

export function computePosChange(totalTnd: number, cashTenderedTnd: number): number {
  return roundTnd(Math.max(0, cashTenderedTnd - totalTnd));
}

export async function bulkImportCsvProducts(
  rows: ParsedCsvProduct[],
  categoryId: string,
): Promise<{ imported: number; failed: number }> {
  let imported = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      const slug = `${slugify(r.name_fr)}-${Math.floor(100 + Math.random() * 900)}`;
      const { error } = await sb().rpc("save_product", {
        _product: {
          name_fr: r.name_fr,
          name_ar: r.name_ar,
          slug,
          sku: r.sku,
          category_id: categoryId,
          price: r.price_tnd,
          status: "published",
          purchase_price: r.cost_tnd,
        },
        _attributes: [],
        _variants: [
          {
            sku: r.sku,
            price: r.price_tnd,
            cost: r.cost_tnd,
            initial_stock: r.stock,
            is_active: true,
            options: [],
          },
        ],
        _images: [],
      });
      if (error) failed += 1;
      else imported += 1;
    } catch {
      failed += 1;
    }
  }
  return { imported, failed };
}
