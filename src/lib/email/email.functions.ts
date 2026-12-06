import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildAbandonedCartEmail,
  buildInvoiceEmail,
  buildOrderConfirmationEmail,
} from "./templates";
import {
  resolveEnvEmailConfig,
  sendTransactionalEmail,
  type EmailProviderName,
} from "./transactional.server";

export type EmailProviderStatus = {
  provider: EmailProviderName;
  isConfigured: boolean;
  source: "env" | "db" | "none";
  fromEmail: string;
  fromName: string;
  autoOrderConfirmation: boolean;
  autoInvoiceOnShip: boolean;
  autoAbandonedCart: boolean;
  hasDbTable: boolean;
};

type DbEmailRow = {
  provider?: string;
  api_key?: string | null;
  from_email?: string | null;
  from_name?: string | null;
  auto_order_confirmation?: boolean;
  auto_invoice_on_ship?: boolean;
  auto_abandoned_cart?: boolean;
};

async function readDbEmailSettings(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
): Promise<{ row: DbEmailRow | null; hasTable: boolean }> {
  try {
    const { data, error } = await sb
      .from("email_provider_settings")
      .select(
        "provider, api_key, from_email, from_name, auto_order_confirmation, auto_invoice_on_ship, auto_abandoned_cart",
      )
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      return { row: null, hasTable: false };
    }
    return { row: (data as DbEmailRow | null) ?? null, hasTable: true };
  } catch {
    return { row: null, hasTable: false };
  }
}

/** Staff-only guard: customers can authenticate too, so a bare JWT must never reach the mail provider. */
async function assertStaff(client: unknown) {
  const { data: isStaff } = await (
    client as { rpc: (fn: string) => PromiseLike<{ data: unknown }> }
  ).rpc("is_staff");
  if (!isStaff) throw new Error("Accès refusé.");
}

export const getEmailProviderStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EmailProviderStatus> => {
    await assertStaff(context.supabase);
    const envCfg = resolveEnvEmailConfig();
    const { row, hasTable } = await readDbEmailSettings(context.supabase);

    const dbProvider =
      row?.provider === "resend" || row?.provider === "brevo" ? row.provider : "none";
    const dbHasKey = Boolean(row?.api_key?.trim());

    const activeProvider: EmailProviderName = dbHasKey ? dbProvider : envCfg.provider;

    return {
      provider: activeProvider,
      isConfigured: dbHasKey || Boolean(envCfg.apiKey),
      source: dbHasKey ? "db" : envCfg.source,
      fromEmail: row?.from_email?.trim() || envCfg.fromEmail,
      fromName: row?.from_name?.trim() || envCfg.fromName,
      autoOrderConfirmation: row?.auto_order_confirmation ?? true,
      autoInvoiceOnShip: row?.auto_invoice_on_ship ?? true,
      autoAbandonedCart: row?.auto_abandoned_cart ?? true,
      hasDbTable: hasTable,
    };
  });

const saveEmailConfigSchema = z.object({
  provider: z.enum(["resend", "brevo", "none"]),
  apiKey: z.string().trim().max(300).optional(),
  fromEmail: z.string().trim().email(),
  fromName: z.string().trim().min(2).max(120),
  autoOrderConfirmation: z.boolean().default(true),
  autoInvoiceOnShip: z.boolean().default(true),
  autoAbandonedCart: z.boolean().default(true),
});

export const saveEmailProviderConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof saveEmailConfigSchema>) =>
    saveEmailConfigSchema.parse(input),
  )
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    const { data: isStaff } = await sb.rpc("is_staff");
    if (!isStaff) throw new Error("Accès refusé.");

    const patch: Record<string, unknown> = {
      id: 1,
      provider: data.provider,
      from_email: data.fromEmail,
      from_name: data.fromName,
      auto_order_confirmation: data.autoOrderConfirmation,
      auto_invoice_on_ship: data.autoInvoiceOnShip,
      auto_abandoned_cart: data.autoAbandonedCart,
      updated_at: new Date().toISOString(),
    };
    if (data.apiKey?.trim()) patch["api_key"] = data.apiKey.trim();

    const { error } = await sb.from("email_provider_settings").upsert(patch, { onConflict: "id" });
    if (error) {
      throw new Error(
        error.message?.includes("does not exist") || error.code === "PGRST205"
          ? "Exécutez la migration 0038 dans Supabase SQL Editor, ou configurez RESEND_API_KEY / BREVO_API_KEY dans les variables d'environnement Vercel."
          : error.message,
      );
    }
    return { ok: true as const };
  });

const sendOrderEmailSchema = z.object({
  orderId: z.string().uuid(),
  kind: z.enum(["confirmation", "invoice"]),
  recipientEmail: z.string().trim().email().optional(),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export const sendOrderEmailAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof sendOrderEmailSchema>) =>
    sendOrderEmailSchema.parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertStaff(context.supabase);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    const [{ data: order, error }, { data: settings }, { data: tax }, dbEmail] = await Promise.all([
      sb.from("orders").select("*, order_items(*)").eq("id", data.orderId).single(),
      sb.from("store_settings").select("store_name, support_phone").maybeSingle(),
      sb.from("tax_settings").select("vat_rate_pct, stamp_duty_tnd, fiscal_id").maybeSingle(),
      readDbEmailSettings(sb),
    ]);

    if (error || !order) throw new Error(error?.message || "Commande introuvable");
    // F-02: The order's own checkout locale wins (covers both guests and signed-in customers),
    // falling back to the user profile's preferred_locale for legacy orders, then the admin UI locale.
    let locale: "fr" | "ar" = data.locale;
    if (order.locale === "fr" || order.locale === "ar") {
      locale = order.locale;
    } else if (order.user_id) {
      const { data: profile } = await sb
        .from("profiles")
        .select("preferred_locale")
        .eq("id", order.user_id)
        .maybeSingle();
      if (profile?.preferred_locale === "fr" || profile?.preferred_locale === "ar")
        locale = profile.preferred_locale;
    }
    const orderStamp = Number(order.stamp_duty ?? 0);
    const stampIncludedInTotal = orderStamp > 0;
    const to = (data.recipientEmail || order.email || "").trim();
    if (!to) throw new Error("Aucune adresse e-mail renseignée pour cette commande.");

    const siteUrl = process.env["VITE_SITE_URL"] || "https://greenshop-drab.vercel.app";
    const payload = {
      storeName: settings?.store_name || "Maison Noura",
      siteUrl,
      supportPhone: settings?.support_phone || "+216 70 000 021",
      orderReference: String(order.reference),
      customerName: String(order.customer_name),
      city: String(order.city),
      address: String(order.address),
      items: (order.order_items ?? []).map(
        (i: {
          product_name: string;
          variant_label?: string | null;
          quantity: number;
          unit_price: number;
          line_total: number;
        }) => ({
          name: i.product_name,
          variantLabel: i.variant_label,
          qty: Number(i.quantity),
          unitPriceTnd: Number(i.unit_price),
          lineTotalTnd: Number(i.line_total),
        }),
      ),
      subtotalTnd: Number(order.subtotal),
      discountTnd: Number(order.discount_total ?? 0),
      deliveryFeeTnd: Number(order.delivery_fee ?? 0),
      totalTnd: Number(order.total),
      vatRatePct: Number(tax?.vat_rate_pct ?? 19),
      stampDutyTnd: stampIncludedInTotal ? orderStamp : Number(tax?.stamp_duty_tnd ?? 1),
      stampIncludedInTotal,
      fiscalId: tax?.fiscal_id || undefined,
      locale,
      deliveryMode:
        typeof (order as Record<string, unknown>)["delivery_mode"] === "string"
          ? String((order as Record<string, unknown>)["delivery_mode"])
          : null,
      promisedDispatchDate:
        typeof (order as Record<string, unknown>)["promised_dispatch_date"] === "string"
          ? String((order as Record<string, unknown>)["promised_dispatch_date"])
          : null,
    };

    const built =
      data.kind === "invoice" ? buildInvoiceEmail(payload) : buildOrderConfirmationEmail(payload);

    const dbProvider =
      dbEmail.row?.provider === "resend" || dbEmail.row?.provider === "brevo"
        ? dbEmail.row.provider
        : undefined;

    const result = await sendTransactionalEmail({
      to,
      subject: built.subject,
      html: built.html,
      text: built.text,
      overrideConfig: dbEmail.row
        ? {
            ...(dbProvider ? { provider: dbProvider } : {}),
            ...(dbEmail.row.api_key ? { apiKey: dbEmail.row.api_key } : {}),
            ...(dbEmail.row.from_email ? { fromEmail: dbEmail.row.from_email } : {}),
            ...(dbEmail.row.from_name ? { fromName: dbEmail.row.from_name } : {}),
          }
        : undefined,
    });

    return { ...result, subject: built.subject, previewHtml: built.html, to };
  });

const sendTestEmailSchema = z.object({
  to: z.string().trim().email(),
  kind: z.enum(["confirmation", "invoice", "abandoned_cart"]).default("confirmation"),
});

export const sendTestEmailAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof sendTestEmailSchema>) => sendTestEmailSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertStaff(context.supabase);
    const dbEmail = await readDbEmailSettings(context.supabase);
    const siteUrl = process.env["VITE_SITE_URL"] || "https://greenshop-drab.vercel.app";

    const sampleOrder = {
      storeName: "Maison Noura",
      siteUrl,
      supportPhone: "+216 70 000 021",
      orderReference: "MN-TEST-2026",
      customerName: "Client Test Tunisie",
      city: "Tunis",
      address: "Les Berges du Lac 2",
      items: [
        {
          name: "Casque sans fil Aura ANC",
          variantLabel: "Noir mat",
          qty: 1,
          unitPriceTnd: 219,
          lineTotalTnd: 219,
        },
      ],
      subtotalTnd: 219,
      discountTnd: 0,
      deliveryFeeTnd: 8,
      totalTnd: 227,
      vatRatePct: 19,
      stampDutyTnd: 1,
    };

    const built =
      data.kind === "abandoned_cart"
        ? buildAbandonedCartEmail({
            storeName: "Maison Noura",
            siteUrl,
            customerName: "Client Test",
            itemsSummary: "Casque sans fil Aura ANC",
            cartTotalTnd: 219,
            promoCode: "BIENVENUE10",
          })
        : data.kind === "invoice"
          ? buildInvoiceEmail(sampleOrder)
          : buildOrderConfirmationEmail(sampleOrder);

    const dbProvider =
      dbEmail.row?.provider === "resend" || dbEmail.row?.provider === "brevo"
        ? dbEmail.row.provider
        : undefined;

    const result = await sendTransactionalEmail({
      to: data.to,
      subject: built.subject,
      html: built.html,
      text: built.text,
      overrideConfig: dbEmail.row
        ? {
            ...(dbProvider ? { provider: dbProvider } : {}),
            ...(dbEmail.row.api_key ? { apiKey: dbEmail.row.api_key } : {}),
            ...(dbEmail.row.from_email ? { fromEmail: dbEmail.row.from_email } : {}),
            ...(dbEmail.row.from_name ? { fromName: dbEmail.row.from_name } : {}),
          }
        : undefined,
    });

    return { ...result, subject: built.subject, previewHtml: built.html, to: data.to };
  });
