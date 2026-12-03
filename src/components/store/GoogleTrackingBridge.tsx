import { useTrackingConsent } from "./TrackingConsent";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { getGoogleTrackingPublicConfig } from "@/lib/marketing/google.functions";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __ga4LoadedId?: string;
    __gtmLoadedId?: string;
  }
}

/**
 * Loads Google Analytics 4 (gtag.js), Google Tag Manager (GTM), and Google Search Console
 * verification meta tag only when configured & enabled in /admin/marketing.
 */
export function GoogleTrackingBridge() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const q = useQuery({
    queryKey: ["public", "google-tracking-config"],
    queryFn: () => getGoogleTrackingPublicConfig(),
    staleTime: 10 * 60_000,
  });

  const allowed = useTrackingConsent() === "yes" && !!q.data?.google_enabled;
  const ga4Id = allowed ? q.data!.ga4_measurement_id : null;
  const gtmId = allowed ? q.data!.gtm_container_id : null;
  const verification = q.data?.google_site_verification ?? null;

  // Inject Google Search Console verification meta tag whenever configured
  useEffect(() => {
    if (!verification || typeof document === "undefined") return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="google-site-verification"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "google-site-verification";
      document.head.appendChild(meta);
    }
    meta.content = verification;
  }, [verification]);

  // Inject GA4 gtag.js + track SPA route page views
  useEffect(() => {
    if (!ga4Id || typeof window === "undefined") return;
    if (window.__ga4LoadedId !== ga4Id) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
      document.head.appendChild(script);
      window.gtag("js", new Date());
      window.gtag("config", ga4Id, { send_page_view: false });
      window.__ga4LoadedId = ga4Id;
    }
    window.gtag?.("event", "page_view", {
      page_path: pathname,
      page_location: window.location.href,
    });
  }, [ga4Id, pathname]);

  // Inject Google Tag Manager container script
  useEffect(() => {
    if (!gtmId || typeof window === "undefined") return;
    if (window.__gtmLoadedId !== gtmId) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
      document.head.appendChild(script);
      window.__gtmLoadedId = gtmId;
    } else {
      window.dataLayer?.push({ event: "virtual_page_view", page_path: pathname });
    }
  }, [gtmId, pathname]);

  return null;
}
