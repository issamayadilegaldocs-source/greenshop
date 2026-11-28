import { supabase } from "@/integrations/supabase/client";
import { roundTnd } from "@/lib/erp/landed-cost";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;

export type InfluencerPlatform = "instagram" | "tiktok" | "youtube" | "facebook";

export type InfluencerPartner = {
  id: string;
  name: string;
  handle: string;
  platform: InfluencerPlatform;
  promo_code: string;
  commission_pct: number;
  fixed_fee_tnd: number;
  paid_commission_tnd: number;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  source: "influencer_partners" | "marketing_campaigns";
};

export type InfluencerStatsRow = InfluencerPartner & {
  orders_count: number;
  delivered_orders: number;
  gross_revenue_tnd: number;
  commission_earned_tnd: number;
  commission_due_tnd: number;
  tracking_url: string;
};

export function computeInfluencerMetrics(
  partner: InfluencerPartner,
  orders: { promo_code: string | null; status: string; total: number }[],
  siteOrigin = "https://greenshop-drab.vercel.app",
): InfluencerStatsRow {
  const code = partner.promo_code.trim().toUpperCase();
  const matched = orders.filter(
    (o) => (o.promo_code ?? "").trim().toUpperCase() === code && o.status !== "cancelled",
  );
  const delivered = matched.filter((o) => o.status === "delivered");
  const grossRevenue = roundTnd(matched.reduce((s, o) => s + Number(o.total || 0), 0));
  const commissionEarned = roundTnd(
    (grossRevenue * Math.max(0, Number(partner.commission_pct || 0))) / 100 +
      Math.max(0, Number(partner.fixed_fee_tnd || 0)),
  );
  const commissionDue = roundTnd(
    Math.max(0, commissionEarned - Number(partner.paid_commission_tnd || 0)),
  );
  const trackingUrl = `${siteOrigin.replace(/\/$/, "")}/shop?utm_source=${partner.platform}&utm_medium=influencer&utm_campaign=${encodeURIComponent(code)}`;

  return {
    ...partner,
    orders_count: matched.length,
    delivered_orders: delivered.length,
    gross_revenue_tnd: grossRevenue,
    commission_earned_tnd: commissionEarned,
    commission_due_tnd: commissionDue,
    tracking_url: trackingUrl,
  };
}

type CampaignMeta = {
  promo_code?: string;
  commission_pct?: number;
  fixed_fee_tnd?: number;
  phone?: string | null;
  notes?: string | null;
};

function parseCampaignMeta(raw: string | null): CampaignMeta {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as CampaignMeta;
  } catch {
    return { notes: raw };
  }
}

export async function fetchInfluencersWithStats(): Promise<InfluencerStatsRow[]> {
  const [{ data: orders }, dedicatedRes] = await Promise.all([
    supabase.from("orders").select("promo_code, status, total").limit(2000),
    sb()
      .from("influencer_partners")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const orderRows = (orders ?? []).map((o) => ({
    promo_code: o.promo_code,
    status: String(o.status),
    total: Number(o.total),
  }));

  let partners: InfluencerPartner[] = [];

  if (!dedicatedRes.error && Array.isArray(dedicatedRes.data)) {
    partners = (dedicatedRes.data as Record<string, unknown>[]).map((r) => ({
      id: String(r["id"]),
      name: String(r["name"] ?? ""),
      handle: String(r["handle"] ?? ""),
      platform: (r["platform"] as InfluencerPlatform) || "instagram",
      promo_code: String(r["promo_code"] ?? "").toUpperCase(),
      commission_pct: Number(r["commission_pct"] ?? 10),
      fixed_fee_tnd: Number(r["fixed_fee_tnd"] ?? 0),
      paid_commission_tnd: Number(r["paid_commission_tnd"] ?? 0),
      phone: (r["phone"] as string | null) ?? null,
      notes: (r["notes"] as string | null) ?? null,
      is_active: Boolean(r["is_active"] ?? true),
      source: "influencer_partners",
    }));
  } else {
    // Seamless live persistence on existing marketing_campaigns table until 0038 is executed
    const { data: campRows, error: campErr } = await sb()
      .from("marketing_campaigns")
      .select("*")
      .eq("campaign_type", "influencer")
      .order("created_at", { ascending: false })
      .limit(200);
    if (campErr) throw campErr;

    partners = ((campRows ?? []) as Record<string, unknown>[]).map((c) => {
      const meta = parseCampaignMeta((c["notes"] as string | null) ?? null);
      return {
        id: String(c["id"]),
        name: String(c["name"] ?? ""),
        handle: String(c["target_segment"] ?? ""),
        platform: (c["channel"] as InfluencerPlatform) || "instagram",
        promo_code: String(meta.promo_code || c["name"] || "")
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, ""),
        commission_pct: Number(meta.commission_pct ?? c["budget_tnd"] ?? 10),
        fixed_fee_tnd: Number(meta.fixed_fee_tnd ?? 0),
        paid_commission_tnd: Number(c["spend_tnd"] ?? 0),
        phone: meta.phone ?? null,
        notes: meta.notes ?? null,
        is_active: String(c["status"]) !== "paused",
        source: "marketing_campaigns",
      };
    });
  }

  return partners.map((p) => computeInfluencerMetrics(p, orderRows));
}

export async function saveInfluencerPartner(input: {
  id?: string | undefined;
  source?: "influencer_partners" | "marketing_campaigns" | undefined;
  name: string;
  handle: string;
  platform: InfluencerPlatform;
  promo_code: string;
  commission_pct: number;
  fixed_fee_tnd?: number | undefined;
  paid_commission_tnd?: number | undefined;
  phone?: string | undefined;
  notes?: string | undefined;
  is_active: boolean;
}) {
  const cleanCode = input.promo_code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
  const cleanHandle = input.handle.trim().startsWith("@")
    ? input.handle.trim()
    : `@${input.handle.trim()}`;

  // Try dedicated table first unless explicitly updating a marketing_campaigns row
  if (input.source !== "marketing_campaigns") {
    const payload = {
      name: input.name.trim(),
      handle: cleanHandle,
      platform: input.platform,
      promo_code: cleanCode,
      commission_pct: Number(input.commission_pct || 0),
      fixed_fee_tnd: roundTnd(Number(input.fixed_fee_tnd || 0)),
      paid_commission_tnd: roundTnd(Number(input.paid_commission_tnd || 0)),
      phone: input.phone?.trim() || null,
      notes: input.notes?.trim() || null,
      is_active: input.is_active,
      updated_at: new Date().toISOString(),
    };
    const res = input.id
      ? await sb().from("influencer_partners").update(payload).eq("id", input.id)
      : await sb().from("influencer_partners").insert(payload);

    if (!res.error) return;
    if (res.error.code !== "PGRST205" && !res.error.message?.includes("does not exist")) {
      throw res.error;
    }
  }

  // Fallback persistence in existing marketing_campaigns table
  const meta: CampaignMeta = {
    promo_code: cleanCode,
    commission_pct: Number(input.commission_pct || 0),
    fixed_fee_tnd: roundTnd(Number(input.fixed_fee_tnd || 0)),
    phone: input.phone?.trim() || null,
    notes: input.notes?.trim() || null,
  };
  const campPayload = {
    name: input.name.trim(),
    campaign_type: "influencer",
    channel: input.platform,
    target_segment: cleanHandle,
    budget_tnd: Number(input.commission_pct || 0),
    spend_tnd: roundTnd(Number(input.paid_commission_tnd || 0)),
    status: input.is_active ? "active" : "paused",
    notes: JSON.stringify(meta),
    updated_at: new Date().toISOString(),
  };
  const campRes = input.id
    ? await sb().from("marketing_campaigns").update(campPayload).eq("id", input.id)
    : await sb().from("marketing_campaigns").insert(campPayload);
  if (campRes.error) throw campRes.error;
}

export async function deleteInfluencerPartner(
  id: string,
  source: "influencer_partners" | "marketing_campaigns",
) {
  const table = source === "influencer_partners" ? "influencer_partners" : "marketing_campaigns";
  const { error } = await sb().from(table).delete().eq("id", id);
  if (error) throw error;
}

export async function ensureInfluencerPromoCode(input: {
  code: string;
  influencerName: string;
  discountPct?: number;
}) {
  const cleanCode = input.code.trim().toUpperCase();
  const { data: existing } = await sb()
    .from("promotions")
    .select("id")
    .eq("code", cleanCode)
    .maybeSingle();
  if (existing?.id) return { created: false as const };

  const { error } = await sb()
    .from("promotions")
    .insert({
      code: cleanCode,
      description: `Code influenceur ${input.influencerName}`,
      type: "percent",
      value: input.discountPct ?? 10,
      is_active: true,
    });
  if (error) throw error;
  return { created: true as const };
}
