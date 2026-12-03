import { fetchAllRows } from "@/lib/fetch-all";
import { supabase } from "@/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;

export type MarketingCampaignRow = {
  id: string;
  name: string;
  campaign_type:
    "launch" | "promo" | "seasonal" | "flash_sale" | "retargeting" | "reactivation" | "cross_sell";
  channel: "meta_ads" | "facebook" | "instagram" | "whatsapp" | "email" | "sms";
  target_segment: string | null;
  budget_tnd: number;
  spend_tnd: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue_tnd: number;
  status: "draft" | "pending_approval" | "active" | "paused" | "completed";
  starts_at: string | null;
  ends_at: string | null;
  notes: string | null;
  utm_campaign?: string | null;
  created_at: string;
};

export type AbandonedCartRow = {
  id: string;
  session_key: string;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  items: { name?: string; qty?: number; price?: number }[];
  subtotal_tnd: number;
  status: "abandoned" | "reminded" | "recovered" | "expired";
  reminder_count: number;
  last_reminded_at: string | null;
  updated_at: string;
};

export type MetaEventLogRow = {
  id: string;
  event_id: string;
  event_name: string;
  source: string;
  value_tnd: number | null;
  status: string;
  error_message: string | null;
  created_at: string;
};

export type NewsletterSubRow = {
  id: string;
  email: string;
  locale: string;
  is_subscribed: boolean;
  subscribed_at: string;
};

export async function fetchMarketingCampaigns(): Promise<MarketingCampaignRow[]> {
  const { data, error } = await sb()
    .from("marketing_campaigns")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as MarketingCampaignRow[];
}

export async function createMarketingCampaign(input: {
  name: string;
  campaign_type: MarketingCampaignRow["campaign_type"];
  channel: MarketingCampaignRow["channel"];
  target_segment: string;
  budget_tnd: number;
  starts_at?: string | null;
  ends_at?: string | null;
  notes?: string;
}) {
  const { error } = await sb()
    .from("marketing_campaigns")
    .insert({
      name: input.name.trim(),
      campaign_type: input.campaign_type,
      channel: input.channel,
      target_segment: input.target_segment,
      budget_tnd: input.budget_tnd,
      status: "pending_approval",
      starts_at: input.starts_at || null,
      ends_at: input.ends_at || null,
      notes: input.notes?.trim() || null,
    });
  if (error) throw error;
}

export async function updateCampaignMetricsOrStatus(
  id: string,
  patch: Partial<
    Pick<
      MarketingCampaignRow,
      | "name"
      | "campaign_type"
      | "channel"
      | "target_segment"
      | "status"
      | "spend_tnd"
      | "utm_campaign"
      | "impressions"
      | "clicks"
      | "conversions"
      | "revenue_tnd"
      | "budget_tnd"
      | "notes"
    >
  >,
) {
  const { error } = await sb()
    .from("marketing_campaigns")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteMarketingCampaign(id: string) {
  const { error } = await sb().from("marketing_campaigns").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteAbandonedCart(id: string) {
  const { error } = await sb().from("abandoned_carts").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteNewsletterSubscriber(id: string) {
  const { error } = await sb().from("newsletter_subscribers").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchAbandonedCarts(): Promise<AbandonedCartRow[]> {
  const { data, error } = await sb()
    .from("abandoned_carts")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as AbandonedCartRow[];
}

export async function markCartReminded(id: string, currentCount: number) {
  const { error } = await sb()
    .from("abandoned_carts")
    .update({
      status: "reminded",
      reminder_count: currentCount + 1,
      last_reminded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function markCartRecovered(id: string) {
  const { error } = await sb()
    .from("abandoned_carts")
    .update({ status: "recovered", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function fetchMetaEventsLog(): Promise<MetaEventLogRow[]> {
  const { data, error } = await sb()
    .from("meta_events_log")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as MetaEventLogRow[];
}

export async function fetchNewsletterSubscribers(): Promise<NewsletterSubRow[]> {
  const { data, error } = await fetchAllRows<NewsletterSubRow, Error>((from, to) =>
    sb()
      .from("newsletter_subscribers")
      .select("*")
      .order("subscribed_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  if (error) throw error;
  return data;
}
