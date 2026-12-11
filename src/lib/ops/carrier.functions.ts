import { shouldSimulateExternalDispatch } from "@/lib/env-mode";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeCodSettlement } from "./delivery-crm";
import {
  findCarrierPreset,
  mapShipmentStatusToOrderTarget,
  type CarrierMode,
  type ShipmentStatus,
} from "./carrier-adapters";
import {
  createCarrierParcel,
  trackCarrierParcel,
  type CarrierProviderConfig,
  type CarrierProviderRecord,
} from "./carrier-adapters.server";

export type CarrierApiConfigSummary = {
  id: string;
  code: string;
  name: string;
  adapter_type: "api" | "csv" | "manual";
  is_active: boolean;
  api_base_url: string;
  webhook_secret: string;
  mode: CarrierMode;
  has_api_token: boolean;
  api_token_hint: string;
  account_number: string;
  username: string;
  tracking_url_template: string;
  create_path: string;
  track_path: string;
  default_fee_tnd: number;
  cod_commission_pct: number;
  return_fee_tnd: number;
};

function maskToken(token: string | undefined): string {
  const t = (token ?? "").trim();
  if (!t) return "";
  if (t.length <= 6) return "••••••";
  return `${t.slice(0, 3)}••••${t.slice(-3)}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function requireDeliveryStaff(sb: any, requireManage = false) {
  const perms = requireManage ? ["delivery.manage"] : ["delivery.manage", "orders.manage"];
  for (const perm of perms) {
    const { data, error } = await sb.rpc("has_staff_permission", { _perm: perm });
    if (!error) {
      if (data) return;
      continue;
    }
    // Fallback if migration 0063 not applied yet
    const { data: legacyOk } = await sb.rpc("is_staff");
    if (legacyOk) return;
    throw new Error("Accès refusé : réservé à l'équipe livraison/administration.");
  }
  throw new Error("Accès refusé : permission livraison requise.");
}

async function fetchRuntimeProviders(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  providerId?: string,
): Promise<Record<string, unknown>[]> {
  const { data, error } = await sb.rpc("staff_get_delivery_providers_runtime", {
    _provider_id: providerId ?? null,
  });
  if (!error && Array.isArray(data)) {
    return data as Record<string, unknown>[];
  }
  // Fallback when migration 0063 has not been pushed yet
  let q = sb.from("delivery_providers").select("*").order("name");
  if (providerId) q = q.eq("id", providerId);
  const { data: fallback, error: fbErr } = await q;
  if (fbErr) throw new Error(fbErr.message);
  return (fallback ?? []) as Record<string, unknown>[];
}

export const getCarrierApiSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CarrierApiConfigSummary[]> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    await requireDeliveryStaff(sb);

    const rows = await fetchRuntimeProviders(sb);

    return rows.map((row) => {
      const code = String(row["code"] ?? "");
      const preset = findCarrierPreset(code);
      const cfg = ((row["config"] as CarrierProviderConfig | null) ?? {}) as CarrierProviderConfig;
      const envKey = `CARRIER_${code.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_API_KEY`;
      const envToken = process.env[envKey]?.trim() || "";
      const token = cfg.api_token?.trim() || envToken;

      return {
        id: String(row["id"]),
        code,
        name: String(row["name"] ?? ""),
        adapter_type: (row["adapter_type"] as "api" | "csv" | "manual") || "api",
        is_active: Boolean(row["is_active"]),
        api_base_url: String(row["api_base_url"] || preset?.defaultBaseUrl || ""),
        webhook_secret: String(row["webhook_secret"] || ""),
        mode: cfg.mode === "live" && Boolean(token) ? "live" : "sandbox",
        has_api_token: Boolean(token),
        api_token_hint: maskToken(token),
        account_number: cfg.account_number || "",
        username: cfg.username || "",
        tracking_url_template: cfg.tracking_url_template || preset?.trackingUrlTemplate || "",
        create_path: cfg.create_path || "",
        track_path: cfg.track_path || "",
        default_fee_tnd: Number(row["default_fee_tnd"] ?? 7),
        cod_commission_pct: Number(row["cod_commission_pct"] ?? 0),
        return_fee_tnd: Number(row["return_fee_tnd"] ?? 5),
      };
    });
  });

const saveCarrierApiSchema = z.object({
  id: z.string().uuid(),
  adapter_type: z.enum(["api", "csv", "manual"]).default("api"),
  api_base_url: z.string().trim().max(300).optional(),
  webhook_secret: z.string().trim().max(160).optional(),
  mode: z.enum(["sandbox", "live"]).default("sandbox"),
  api_token: z.string().trim().max(400).optional(),
  clear_token: z.boolean().optional(),
  account_number: z.string().trim().max(120).optional(),
  account_pin: z.string().trim().max(120).optional(),
  username: z.string().trim().max(120).optional(),
  tracking_url_template: z.string().trim().max(300).optional(),
  create_path: z.string().trim().max(160).optional(),
  track_path: z.string().trim().max(160).optional(),
});

export const saveCarrierApiSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof saveCarrierApiSchema>) =>
    saveCarrierApiSchema.parse(input),
  )
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    await requireDeliveryStaff(sb, true);

    const existingList = await fetchRuntimeProviders(sb, data.id);
    const existing = existingList[0];
    if (!existing) throw new Error("Transporteur introuvable.");

    const prevCfg = ((existing["config"] as CarrierProviderConfig | null) ??
      {}) as CarrierProviderConfig;
    const nextCfg: CarrierProviderConfig = {
      ...prevCfg,
      mode: data.mode,
      account_number: data.account_number ?? prevCfg.account_number,
      username: data.username ?? prevCfg.username,
      tracking_url_template: data.tracking_url_template ?? prevCfg.tracking_url_template,
      create_path: data.create_path ?? prevCfg.create_path,
      track_path: data.track_path ?? prevCfg.track_path,
    };

    if (data.clear_token) {
      delete nextCfg.api_token;
    } else if (data.api_token?.trim()) {
      nextCfg.api_token = data.api_token.trim();
    }
    if (data.account_pin?.trim()) {
      nextCfg.account_pin = data.account_pin.trim();
    }

    const { error: rpcErr } = await sb.rpc("staff_save_delivery_provider_api", {
      _id: data.id,
      _adapter_type: data.adapter_type,
      _api_base_url: data.api_base_url?.trim() || null,
      _webhook_secret: data.webhook_secret?.trim() || null,
      _config: nextCfg,
    });
    if (rpcErr) {
      const { error } = await sb
        .from("delivery_providers")
        .update({
          adapter_type: data.adapter_type,
          api_base_url: data.api_base_url?.trim() || null,
          webhook_secret: data.webhook_secret?.trim() || null,
          config: nextCfg,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
    }

    return { ok: true as const };
  });

const dispatchSchema = z.object({
  orderId: z.string().uuid(),
  providerId: z.string().uuid(),
  autoMarkShipped: z.boolean().default(true),
  note: z.string().trim().max(300).optional(),
});

export const dispatchOrderViaCarrierApi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof dispatchSchema>) => dispatchSchema.parse(input))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    await requireDeliveryStaff(sb);

    const [{ data: order, error: ordErr }, provList] = await Promise.all([
      sb
        .from("orders")
        .select("*, order_items(product_name, quantity)")
        .eq("id", data.orderId)
        .single(),
      fetchRuntimeProviders(sb, data.providerId),
    ]);
    const prov = provList[0] as CarrierProviderRecord | undefined;
    if (ordErr || !order) throw new Error(ordErr?.message || "Commande introuvable");
    if (!prov) throw new Error("Transporteur introuvable");

    const items = (order.order_items ?? []) as { product_name: string; quantity: number }[];
    const itemCount = items.reduce((s, i) => s + Number(i.quantity || 1), 0) || 1;
    const designation =
      items.map((i) => `${i.product_name} ×${i.quantity}`).join(", ") ||
      `Commande ${order.reference}`;

    // Point 3: When carrier connector is in degraded mode, enqueue in carrier_sync_failures retry queue
    const { data: degraded } = await sb.rpc("get_degraded_connectors");
    const provCode = String(prov.name || "")
      .toLowerCase()
      .includes("aramex")
      ? "aramex_tn"
      : String(prov.name || "")
            .toLowerCase()
            .includes("navex")
        ? "navex"
        : "first_delivery";
    if (Array.isArray(degraded) && degraded.includes(provCode)) {
      await sb.from("carrier_sync_failures").insert({
        order_id: data.orderId,
        carrier_code: provCode,
        operation: "create_parcel",
        payload: { orderReference: order.reference, providerId: data.providerId },
        error_message: "carrier_degraded_mode_queued",
        status: "pending",
      });
      throw new Error(
        "Connecteur transporteur en mode dégradé : expédition placée en file de relance.",
      );
    }

    const parcel = shouldSimulateExternalDispatch()
      ? {
          trackingNumber: `STG-${order.reference}`,
          trackingUrl: null,
          labelUrl: null,
          status: "pending" as const,
          mode: "sandbox" as const,
          message: "Mode simulation staging",
          rawResponse: { simulated: true, env: "staging" },
        }
      : await createCarrierParcel({
          provider: prov as CarrierProviderRecord,
          orderReference: String(order.reference),
          customerName: String(order.customer_name),
          phone: String(order.phone),
          city: String(order.city),
          address: String(order.address),
          codAmountTnd: Number(order.total),
          itemCount,
          designation,
          comment: data.note || order.instructions || undefined,
        });

    const { commissionTnd, netPayableTnd } = computeCodSettlement(
      Number(order.total),
      Number(prov.default_fee_tnd ?? 7),
      Number(prov.cod_commission_pct ?? 0),
    );

    const noteParts = [
      `[API ${parcel.mode.toUpperCase()}] ${parcel.message}`,
      parcel.labelUrl ? `Étiquette PDF: ${parcel.labelUrl}` : "",
      data.note || "",
    ].filter(Boolean);

    const { data: inserted, error: shipErr } = await sb
      .from("delivery_shipments")
      .insert({
        order_id: order.id,
        order_reference: order.reference,
        customer_name: order.customer_name,
        customer_phone: order.phone,
        city: order.city,
        address: order.address,
        provider_id: prov.id,
        tracking_number: parcel.trackingNumber,
        status: parcel.status,
        cod_amount_tnd: Number(order.total),
        carrier_fee_tnd: Number(prov.default_fee_tnd ?? 7),
        carrier_commission_tnd: commissionTnd,
        net_payable_tnd: netPayableTnd,
        notes: noteParts.join(" · "),
      })
      .select("id")
      .single();
    if (shipErr) throw new Error(shipErr.message);

    // Log API dispatch in carrier_webhook_logs for full auditability
    await sb.from("carrier_webhook_logs").insert({
      provider_code: prov.code,
      tracking_number: parcel.trackingNumber,
      order_reference: order.reference,
      reported_status: parcel.status,
      payload: {
        direction: "outbound_create",
        mode: parcel.mode,
        label_url: parcel.labelUrl,
        tracking_url: parcel.trackingUrl,
      },
      accepted: true,
    });

    // Advance order status safely along valid transitions toward "shipped" when requested
    if (data.autoMarkShipped) {
      const currentOrderStatus = String(order.status);
      const chain: Record<string, string[]> = {
        pending: ["confirmed", "preparing", "shipped"],
        confirmed: ["preparing", "shipped"],
        preparing: ["shipped"],
      };
      for (const nextSt of chain[currentOrderStatus] ?? []) {
        await sb.rpc("update_order_status", {
          _order_id: order.id,
          _status: nextSt,
          _note: `Expédition API ${prov.name} — Tracking ${parcel.trackingNumber}`,
        });
      }
    }

    return {
      ok: true as const,
      shipmentId: String(inserted?.id ?? ""),
      trackingNumber: parcel.trackingNumber,
      mode: parcel.mode,
      labelUrl: parcel.labelUrl,
      trackingUrl: parcel.trackingUrl,
      message: parcel.message,
    };
  });

const syncSchema = z.object({
  shipmentId: z.string().uuid().optional(),
});

export const syncCarrierTracking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input?: z.input<typeof syncSchema>) => syncSchema.parse(input ?? {}))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    await requireDeliveryStaff(sb);

    const runtimeProviders = await fetchRuntimeProviders(sb);
    const providerById = new Map(
      runtimeProviders.map((p) => [String(p["id"]), p as unknown as CarrierProviderRecord]),
    );

    let q = sb
      .from("delivery_shipments")
      .select("*, orders(id, status)")
      .not("status", "in", "(delivered,returned_to_origin)")
      .order("updated_at", { ascending: true })
      .limit(30);
    if (data.shipmentId) {
      q = sb
        .from("delivery_shipments")
        .select("*, orders(id, status)")
        .eq("id", data.shipmentId)
        .limit(1);
    }

    const { data: shipments, error } = await q;
    if (error) throw new Error(error.message);

    const rows = (shipments ?? []) as Record<string, unknown>[];
    let updatedCount = 0;
    const details: {
      orderReference: string;
      trackingNumber: string;
      previousStatus: string;
      newStatus: string;
      checkpoint: string;
      mode: CarrierMode;
    }[] = [];

    for (const s of rows) {
      const prov = providerById.get(String(s["provider_id"] ?? "")) ?? null;
      const tracking = String(s["tracking_number"] ?? "").trim();
      if (!prov || !tracking) continue;

      const prevStatus = String(s["status"] ?? "created") as ShipmentStatus;
      try {
        const res = await trackCarrierParcel({
          provider: prov,
          trackingNumber: tracking,
          currentStatus: prevStatus,
          city: String(s["city"] ?? "Tunis"),
        });

        const changed = res.status !== prevStatus;
        await sb
          .from("delivery_shipments")
          .update({
            status: res.status,
            notes: `[Sync ${res.mode.toUpperCase()} ${new Date().toLocaleTimeString("fr-TN")}] ${res.checkpoint}`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", s["id"]);

        await sb.from("carrier_webhook_logs").insert({
          provider_code: prov.code,
          tracking_number: tracking,
          order_reference: String(s["order_reference"] ?? ""),
          reported_status: res.status,
          payload: {
            direction: "outbound_sync",
            mode: res.mode,
            raw_status: res.rawStatus,
            checkpoint: res.checkpoint,
          },
          accepted: true,
        });

        // Sync order status safely if shipment progressed to shipped/delivered
        const targetOrderStatus = mapShipmentStatusToOrderTarget(res.status);
        const ordObj = Array.isArray(s["orders"]) ? s["orders"][0] : s["orders"];
        const currentOrderStatus = String((ordObj as { status?: string } | null)?.status ?? "");
        const orderId = String(s["order_id"] ?? "");

        if (orderId && targetOrderStatus && currentOrderStatus !== targetOrderStatus) {
          if (targetOrderStatus === "shipped") {
            const chain: Record<string, string[]> = {
              pending: ["confirmed", "preparing", "shipped"],
              confirmed: ["preparing", "shipped"],
              preparing: ["shipped"],
              ready_to_ship: ["shipped"],
            };
            for (const step of chain[currentOrderStatus] ?? []) {
              await sb.rpc("update_order_status", {
                _order_id: orderId,
                _status: step,
                _note: `Synchro transporteur ${prov.name} : ${res.checkpoint}`,
              });
            }
          } else if (targetOrderStatus === "delivered") {
            const chain: Record<string, string[]> = {
              pending: ["confirmed", "preparing", "shipped", "delivered"],
              confirmed: ["preparing", "shipped", "delivered"],
              preparing: ["shipped", "delivered"],
              ready_to_ship: ["shipped", "delivered"],
              shipped: ["delivered"],
              out_for_delivery: ["delivered"],
            };
            for (const step of chain[currentOrderStatus] ?? []) {
              await sb.rpc("update_order_status", {
                _order_id: orderId,
                _status: step,
                _note: `Livré confirmé par ${prov.name} (${tracking})`,
              });
            }
          } else if (targetOrderStatus === "return_in_progress") {
            const chain: Record<string, string[]> = {
              shipped: ["refused", "return_in_progress"],
              out_for_delivery: ["refused", "return_in_progress"],
              refused: ["return_in_progress"],
            };
            for (const step of chain[currentOrderStatus] ?? []) {
              await sb.rpc("update_order_status", {
                _order_id: orderId,
                _status: step,
                _note: `Retour expéditeur signalé par ${prov.name} (${tracking})`,
              });
            }
          }
        }

        if (changed) updatedCount += 1;
        details.push({
          orderReference: String(s["order_reference"] ?? ""),
          trackingNumber: tracking,
          previousStatus: prevStatus,
          newStatus: res.status,
          checkpoint: res.checkpoint,
          mode: res.mode,
        });
      } catch {
        // Continue syncing remaining shipments if one carrier API call times out.
      }
    }

    return {
      ok: true as const,
      checked: rows.length,
      updated: updatedCount,
      details,
    };
  });
