/**
 * F-37: Deterministic Meta Pixel + Conversions API (CAPI) event_id generator.
 * Browser Pixel (`fbq('track', eventName, payload, { eventID })`) and Server CAPI
 * (`event_id`) MUST pass the exact same ID for Meta to deduplicate the event.
 */
export function buildMetaEventId(
  eventName: "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase",
  referenceId: string,
): string {
  const clean = referenceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "anon";
  return `mn_${eventName.toLowerCase()}_${clean}`;
}
