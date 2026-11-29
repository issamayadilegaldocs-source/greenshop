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
    (o) =>
      (o.promo_code ?? "").trim().toUpperCase() === code &&
      o.status !== "cancelled" &&
      o.status !== "returned",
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
  kind?: string;
  handle?: string;
  platform?: InfluencerPlatform;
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
  const [{ data: orders }, { data: campRows, error: campErr }] = await Promise.all([
    supabase
      .from("orders")
      .select("promo_code, status, total")
      .is("archived_at", null)
      .limit(2000),
    sb()
      .from("marketing_campaigns")
      .select("*")
      .like("target_segment", "influencer:%")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (campErr) throw campErr;

  const orderRows = (orders ?? []).map((o) => ({
    promo_code: o.promo_code,
    status: String(o.status),
    total: Number(o.total),
  }));

  const partners: InfluencerPartner[] = ((campRows ?? []) as Record<string, unknown>[]).map((c) => {
    const meta = parseCampaignMeta((c["notes"] as string | null) ?? null);
    const seg = String(c["target_segment"] ?? "");
    const handleFromSeg = seg.startsWith("influencer:") ? seg.slice("influencer:".length) : seg;
    return {
      id: String(c["id"]),
      name: String(c["name"] ?? ""),
      handle: meta.handle || handleFromSeg || "@creator",
      platform: meta.platform || (c["channel"] as InfluencerPlatform) || "instagram",
      promo_code: String(meta.promo_code || c["name"] || "")
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, ""),
      commission_pct: Number(meta.commission_pct ?? c["budget_tnd"] ?? 10),
      fixed_fee_tnd: Number(meta.fixed_fee_tnd ?? 0),
      paid_commission_tnd: Number(c["spend_tnd"] ?? 0),
      phone: meta.phone ?? null,
      notes: meta.notes ?? null,
      is_active: String(c["status"]) !== "paused",
      source: "marketing_campaigns",
    };
  });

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

  // Persist in live marketing_campaigns respecting DB check constraints
  // (campaign_type IN ('promo', ...), channel IN ('instagram','facebook',...)).
  const dbChannel = input.platform === "facebook" ? "facebook" : "instagram";
  const meta: CampaignMeta = {
    kind: "influencer_partner",
    handle: cleanHandle,
    platform: input.platform,
    promo_code: cleanCode,
    commission_pct: Number(input.commission_pct || 0),
    fixed_fee_tnd: roundTnd(Number(input.fixed_fee_tnd || 0)),
    phone: input.phone?.trim() || null,
    notes: input.notes?.trim() || null,
  };
  const campPayload = {
    name: input.name.trim(),
    campaign_type: "promo",
    channel: dbChannel,
    target_segment: `influencer:${cleanHandle}`,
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
  _source: "influencer_partners" | "marketing_campaigns",
) {
  const { error } = await sb().from("marketing_campaigns").delete().eq("id", id);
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
