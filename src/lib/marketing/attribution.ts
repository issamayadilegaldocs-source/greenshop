import { getAppConfig } from "@/lib/config-center";

export type Attribution = { source: string; medium?: string; campaign?: string };

const KEY = "weshop.attribution";
const keepMs = () =>
  Math.max(1, Number(getAppConfig("marketing.attribution_window_days")) || 30) * 86_400_000;

export function parseUtm(search: string): Attribution | null {
  const p = new URLSearchParams(search);
  const get = (k: string) => p.get(k)?.trim().slice(0, 100) || undefined;
  const source = get("utm_source");
  if (!source) return null;
  const medium = get("utm_medium");
  const campaign = get("utm_campaign");
  return { source, ...(medium && { medium }), ...(campaign && { campaign }) };
}

/** Remembers the last campaign link for 30 days. A visitor who refused tracking is not followed. */
export function rememberCampaign(): void {
  const found = parseUtm(window.location.search);
  if (!found || window.localStorage.getItem("weshop.tracking-consent") === "no") return;
  window.localStorage.setItem(KEY, JSON.stringify({ ...found, at: Date.now() }));
}

export function recallCampaign(now = Date.now()): Attribution | null {
  try {
    if (window.localStorage.getItem("weshop.tracking-consent") === "no") return null;
    const { at, ...saved } = JSON.parse(window.localStorage.getItem(KEY) ?? "null") ?? {};
    return saved.source && now - at < keepMs() ? (saved as Attribution) : null;
  } catch {
    return null;
  }
}
