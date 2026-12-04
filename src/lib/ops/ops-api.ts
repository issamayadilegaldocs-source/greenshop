import { supabase } from "@/integrations/supabase/client";
import { computeCodSettlement } from "./delivery-crm";
import { deleteFinanceRecord, type DeleteWithReason } from "@/lib/finance-delete";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;

export type DeliveryProviderRow = {
  id: string;
  code: string;
  name: string;
  adapter_type: "api" | "csv" | "manual";
  api_base_url: string | null;
  default_fee_tnd: number;
  cod_commission_pct: number;
  return_fee_tnd: number;
  is_active: boolean;
};

export type DeliveryShipmentRow = {
  id: string;
  order_id: string;
  order_reference: string;
  customer_name: string;
  customer_phone: string;
  city: string;
  address: string;
  provider_id: string | null;
  tracking_number: string | null;
  status:
    | "created"
    | "picked_up"
    | "in_transit"
    | "out_for_delivery"
    | "delivered"
    | "failed_delivery"
    | "returned_to_origin"
    | "lost"
    | "damaged";
  cod_amount_tnd: number;
  carrier_fee_tnd: number;
  carrier_commission_tnd: number;
  net_payable_tnd: number;
  reconciliation_status: "unreconciled" | "reconciled";
  reconciled_at: string | null;
  notes: string | null;
  created_at: string;
  delivery_providers?: { name: string; code: string } | null;
};

export type NotificationTemplateRow = {
  event_key: string;
  name_fr: string;
  name_ar: string;
  channel: "in_app" | "email" | "sms" | "whatsapp";
  subject_fr: string;
  subject_ar: string;
  body_fr: string;
  body_ar: string;
  is_active: boolean;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  event_key: string | null;
  channel: string;
  title: string;
  title_ar: string | null;
  body: string | null;
  body_ar: string | null;
  link: string | null;
  read_at: string | null;
  status: string;
  created_at: string;
};

export async function fetchDeliveryProviders(): Promise<DeliveryProviderRow[]> {
  const { data, error } = await sb()
    .from("delivery_providers")
    .select(
      "id, code, name, adapter_type, is_active, default_fee_tnd, cod_commission_pct, return_fee_tnd, api_base_url, created_at, updated_at",
    )
    .order("name");
  if (error) throw error;
  return (data ?? []) as DeliveryProviderRow[];
}

export async function updateDeliveryProvider(
  id: string,
  patch: Partial<
    Pick<
      DeliveryProviderRow,
      "default_fee_tnd" | "cod_commission_pct" | "return_fee_tnd" | "api_base_url" | "is_active"
    >
  >,
) {
  const { error } = await sb()
    .from("delivery_providers")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function fetchDeliveryShipments(): Promise<DeliveryShipmentRow[]> {
  const { data, error } = await sb()
    .from("delivery_shipments")
    .select("*, delivery_providers(name, code)")
    .order("created_at", { ascending: false })
    .limit(120);
  if (error) throw error;
  return (data ?? []) as DeliveryShipmentRow[];
}

export async function fetchOrdersForDispatch() {
  const { data, error } = await supabase
    .from("orders")
    .select("id, reference, customer_name, phone, city, address, total, status, created_at")
    .not("status", "in", "(cancelled,returned)")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw error;
  return data ?? [];
}

export async function createDeliveryShipment(input: {
  order_id: string;
  order_reference: string;
  customer_name: string;
  customer_phone: string;
  city: string;
  address: string;
  provider: DeliveryProviderRow;
  cod_amount_tnd: number;
  tracking_number?: string;
  notes?: string;
}) {
  const { commissionTnd, netPayableTnd } = computeCodSettlement(
    input.cod_amount_tnd,
    Number(input.provider.default_fee_tnd),
    Number(input.provider.cod_commission_pct),
  );
  const tracking =
    input.tracking_number?.trim() ||
    `${input.provider.code.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

  const { error } = await sb()
    .from("delivery_shipments")
    .insert({
      order_id: input.order_id,
      order_reference: input.order_reference,
      customer_name: input.customer_name,
      customer_phone: input.customer_phone,
      city: input.city,
      address: input.address,
      provider_id: input.provider.id,
      tracking_number: tracking,
      cod_amount_tnd: input.cod_amount_tnd,
      carrier_fee_tnd: Number(input.provider.default_fee_tnd),
      carrier_commission_tnd: commissionTnd,
      net_payable_tnd: netPayableTnd,
      notes: input.notes?.trim() || null,
    });
  if (error) throw error;
}

/** Updates the parcel and moves its order. `refused` holds why the order could not follow. */
export async function updateDeliveryShipmentStatus(
  id: string,
  status: DeliveryShipmentRow["status"],
): Promise<{ refused: string | null }> {
  const { data, error } = await sb().rpc("set_shipment_status", {
    _shipment_id: id,
    _status: status,
  });
  if (error) throw error;
  return data as { refused: string | null };
}

export async function reconcileCodShipmentRpc(id: string) {
  const { data, error } = await sb().rpc("reconcile_cod_shipment", { _shipment_id: id });
  if (error) throw error;
  return data;
}

export type CodRemittanceRow = {
  id: string;
  reference: string;
  provider_id: string;
  remittance_date: string;
  shipment_count: number;
  gross_cod_tnd: number;
  carrier_fees_tnd: number;
  expected_net_tnd: number;
  received_tnd: number;
  variance_tnd: number;
  bank_reference: string | null;
  status: "draft" | "reconciled" | "disputed";
  notes: string | null;
  reconciled_at: string;
  created_at: string;
  delivery_providers?: { name: string; code: string } | null;
};

export async function fetchCodRemittances(): Promise<CodRemittanceRow[]> {
  const { data, error } = await sb()
    .from("cod_remittances")
    .select("*, delivery_providers(name, code)")
    .order("remittance_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw error;
  return (data ?? []) as CodRemittanceRow[];
}

export async function reconcileCodRemittanceRpc(input: {
  provider_id: string;
  shipment_ids: string[];
  received_tnd: number;
  bank_reference?: string;
  remittance_date?: string;
  notes?: string;
}) {
  const { data, error } = await sb().rpc("reconcile_cod_remittance", {
    _provider_id: input.provider_id,
    _shipment_ids: input.shipment_ids,
    _received_tnd: input.received_tnd,
    _bank_reference: input.bank_reference?.trim() || null,
    _remittance_date: input.remittance_date || new Date().toISOString().slice(0, 10),
    _notes: input.notes?.trim() || null,
  });
  if (error) throw error;
  return data as {
    id: string;
    reference: string;
    shipment_count: number;
    expected_net_tnd: number;
    received_tnd: number;
    variance_tnd: number;
    status: string;
  };
}

export async function fetchCustomerNotes(customerKey: string) {
  const { data, error } = await sb()
    .from("customer_notes")
    .select("*")
    .eq("customer_key", customerKey)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as {
    id: string;
    author_email: string | null;
    channel: string;
    note: string;
    created_at: string;
  }[];
}

export async function addCustomerNote(input: {
  customer_key: string;
  author_id?: string | null;
  author_email?: string | null;
  channel: string;
  note: string;
}) {
  const { error } = await sb()
    .from("customer_notes")
    .insert({
      customer_key: input.customer_key,
      author_id: input.author_id || null,
      author_email: input.author_email || null,
      channel: input.channel,
      note: input.note.trim(),
    });
  if (error) throw error;
}

export async function fetchCustomerConsent(customerKey: string) {
  const { data } = await sb()
    .from("customer_consents")
    .select("*")
    .eq("customer_key", customerKey)
    .maybeSingle();
  return (
    (data as {
      email_opt_in: boolean;
      sms_opt_in: boolean;
      whatsapp_opt_in: boolean;
    } | null) ?? { email_opt_in: true, sms_opt_in: true, whatsapp_opt_in: true }
  );
}

export async function saveCustomerConsent(
  customerKey: string,
  consent: { email_opt_in: boolean; sms_opt_in: boolean; whatsapp_opt_in: boolean },
) {
  const { error } = await sb()
    .from("customer_consents")
    .upsert(
      { customer_key: customerKey, ...consent, updated_at: new Date().toISOString() },
      { onConflict: "customer_key" },
    );
  if (error) throw error;
}

export async function fetchNotificationTemplates(): Promise<NotificationTemplateRow[]> {
  const { data, error } = await sb().from("notification_templates").select("*").order("event_key");
  if (error) throw error;
  return (data ?? []) as NotificationTemplateRow[];
}

export async function updateNotificationTemplate(
  eventKey: string,
  patch: Partial<NotificationTemplateRow>,
) {
  const { error } = await sb()
    .from("notification_templates")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("event_key", eventKey);
  if (error) throw error;
}

export async function fetchNotifications(): Promise<NotificationRow[]> {
  const { data, error } = await sb()
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as NotificationRow[];
}

export async function createNotificationEntry(input: {
  user_id: string;
  event_key: string;
  channel: string;
  title: string;
  title_ar: string;
  body: string;
  body_ar: string;
  link?: string;
}) {
  const { error } = await sb()
    .from("notifications")
    .insert({
      user_id: input.user_id,
      event_key: input.event_key,
      channel: input.channel,
      title: input.title,
      title_ar: input.title_ar,
      body: input.body,
      body_ar: input.body_ar,
      link: input.link ?? null,
      status: "sent",
    });
  if (error) throw error;
}

export async function markNotificationRead(id: string) {
  const { error } = await sb()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteNotification(id: string) {
  const { error } = await sb().from("notifications").delete().eq("id", id);
  if (error) throw error;
}

export async function createNotificationTemplate(input: {
  event_key: string;
  name_fr: string;
  name_ar: string;
  channel: NotificationTemplateRow["channel"];
  subject_fr: string;
  subject_ar: string;
  body_fr: string;
  body_ar: string;
}) {
  const { error } = await sb()
    .from("notification_templates")
    .insert({
      event_key: input.event_key
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_"),
      name_fr: input.name_fr.trim(),
      name_ar: input.name_ar.trim() || input.name_fr.trim(),
      channel: input.channel,
      subject_fr: input.subject_fr.trim(),
      subject_ar: input.subject_ar.trim() || input.subject_fr.trim(),
      body_fr: input.body_fr.trim(),
      body_ar: input.body_ar.trim() || input.body_fr.trim(),
      is_active: true,
    });
  if (error) throw error;
}

export async function deleteNotificationTemplate(eventKey: string) {
  const { error } = await sb().from("notification_templates").delete().eq("event_key", eventKey);
  if (error) throw error;
}

export async function createDeliveryProvider(input: {
  code: string;
  name: string;
  adapter_type: DeliveryProviderRow["adapter_type"];
  default_fee_tnd: number;
  cod_commission_pct: number;
  return_fee_tnd: number;
  api_base_url?: string | null;
}) {
  const { error } = await sb()
    .from("delivery_providers")
    .insert({
      code: input.code
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_"),
      name: input.name.trim(),
      adapter_type: input.adapter_type,
      default_fee_tnd: input.default_fee_tnd,
      cod_commission_pct: input.cod_commission_pct,
      return_fee_tnd: input.return_fee_tnd,
      api_base_url: input.api_base_url?.trim() || null,
      is_active: true,
    });
  if (error) throw error;
}

export async function deleteDeliveryProvider(id: string) {
  const { error } = await sb().from("delivery_providers").delete().eq("id", id);
  if (error) throw error;
}

export function deleteDeliveryShipment(input: DeleteWithReason) {
  return deleteFinanceRecord("delivery_shipments", input);
}

export type CrmContactRow = {
  id: string;
  customer_key: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
};

export async function fetchCrmContacts(): Promise<CrmContactRow[]> {
  const { data, error } = await sb()
    .from("crm_contacts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as CrmContactRow[];
}

export async function upsertCrmContact(input: {
  customer_key?: string;
  user_id?: string | null;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  address?: string | null;
  notes?: string | null;
}) {
  const digits = (input.phone ?? "").replace(/\D/g, "");
  const key =
    input.customer_key ||
    (digits
      ? `phone:${digits}`
      : `crm:${Date.now().toString(36)}-${Math.floor(100 + Math.random() * 900)}`);

  if (input.user_id) {
    const { error: profErr } = await sb().rpc("admin_update_customer_profile", {
      _user_id: input.user_id,
      _full_name: input.full_name.trim(),
      _phone: input.phone?.trim() || null,
    });
    if (profErr) throw profErr;
  }

  const { error } = await sb()
    .from("crm_contacts")
    .upsert(
      {
        customer_key: key,
        full_name: input.full_name.trim(),
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        city: input.city?.trim() || null,
        address: input.address?.trim() || null,
        notes: input.notes?.trim() || null,
        is_archived: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "customer_key" },
    );
  if (error) throw error;
  return key;
}

export async function deleteOrArchiveCustomer(input: {
  customer_key: string;
  hasOrdersOrAccount: boolean;
  full_name: string;
}) {
  if (!input.hasOrdersOrAccount) {
    const { error } = await sb()
      .from("crm_contacts")
      .delete()
      .eq("customer_key", input.customer_key);
    if (error) throw error;
    return "deleted";
  }
  const { error } = await sb().from("crm_contacts").upsert(
    {
      customer_key: input.customer_key,
      full_name: input.full_name,
      is_archived: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "customer_key" },
  );
  if (error) throw error;
  return "archived";
}

export async function deleteCustomerNote(id: string) {
  const { error } = await sb().from("customer_notes").delete().eq("id", id);
  if (error) throw error;
}

export type CodBlacklistRow = {
  id: string;
  phone_normalized: string;
  phone_display: string;
  risk_level: "blocked" | "caution";
  reason: string;
  created_at: string;
};

export type CarrierWebhookLogRow = {
  id: string;
  provider_code: string;
  tracking_number: string | null;
  order_reference: string | null;
  reported_status: string;
  accepted: boolean;
  created_at: string;
};

export async function fetchCodBlacklist(): Promise<CodBlacklistRow[]> {
  const { data, error } = await sb()
    .from("cod_phone_blacklist")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as CodBlacklistRow[];
}

export async function addCodBlacklistEntry(input: {
  phone_normalized: string;
  phone_display: string;
  risk_level: "blocked" | "caution";
  reason: string;
}) {
  const { error } = await sb()
    .from("cod_phone_blacklist")
    .upsert(
      {
        phone_normalized: input.phone_normalized,
        phone_display: input.phone_display.trim(),
        risk_level: input.risk_level,
        reason: input.reason.trim() || "Refus répétés COD",
      },
      { onConflict: "phone_normalized" },
    );
  if (error) throw error;
}

export async function deleteCodBlacklistEntry(id: string) {
  const { error } = await sb().from("cod_phone_blacklist").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchCarrierWebhookLogs(): Promise<CarrierWebhookLogRow[]> {
  const { data, error } = await sb()
    .from("carrier_webhook_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as CarrierWebhookLogRow[];
}
