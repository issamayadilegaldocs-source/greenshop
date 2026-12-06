import { useTrackingConsent } from "./TrackingConsent";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { getMetaPublicConfig } from "@/lib/marketing/meta.functions";
import { buildMetaEventId } from "@/lib/marketing/meta-dedup";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
  }
}

/**
 * Loads official Meta Pixel only when explicitly enabled & configured by the admin.
 * Fires PageView on route navigation without sending personal customer PII.
 */
export function MetaPixelBridge() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const q = useQuery({
    queryKey: ["public", "meta-pixel-config"],
    queryFn: () => getMetaPublicConfig(),
    staleTime: 10 * 60_000,
  });

  const consent = useTrackingConsent();
  const pixelId = consent === "yes" && q.data?.pixel_enabled ? q.data.pixel_id : null;

  useEffect(() => {
    if (!pixelId || typeof window === "undefined") return;
    if (!window.fbq) {
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(script);
      const fn = function (...args: unknown[]) {
        ((fn as unknown as { queue: unknown[][] }).queue ||= []).push(args);
      };
      window.fbq = fn;
      window._fbq = fn;
      window.fbq("init", pixelId);
    }
    window.fbq("track", "PageView", {}, { eventID: buildMetaEventId("PageView", pathname) });
  }, [pixelId, pathname]);

  return null;
}
