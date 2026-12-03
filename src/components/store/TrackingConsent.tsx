import { useMeasureVisits } from "@/lib/marketing/visits";
import { useActiveExperiment } from "@/lib/marketing/experiment";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { getGoogleTrackingPublicConfig } from "@/lib/marketing/google.functions";
import { getMetaPublicConfig } from "@/lib/marketing/meta.functions";

const KEY = "weshop.tracking-consent";
const EVENT = "weshop:tracking-consent";
type Choice = "yes" | "no" | null;

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
const read = () => window.localStorage.getItem(KEY) as Choice;

export function setTrackingConsent(choice: Choice) {
  if (choice) window.localStorage.setItem(KEY, choice);
  else window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

/** The visitor's choice about audience and advertising trackers. Nothing loads without "yes". */
export function useTrackingConsent(): Choice {
  return useSyncExternalStore(subscribe, read, () => null);
}

/** Asks once, and only when a tracker is actually enabled. */
export function TrackingConsentBanner() {
  const { tr } = useI18n();
  const choice = useTrackingConsent();
  const meta = useQuery({
    queryKey: ["public", "meta-pixel-config"],
    queryFn: () => getMetaPublicConfig(),
    staleTime: 10 * 60_000,
  });
  const google = useQuery({
    queryKey: ["public", "google-tracking-config"],
    queryFn: () => getGoogleTrackingPublicConfig(),
    staleTime: 10 * 60_000,
  });
  const experiment = useActiveExperiment();
  const measuring = useMeasureVisits();
  const enabled = !!(
    meta.data?.pixel_enabled ||
    google.data?.google_enabled ||
    experiment ||
    measuring
  );
  if (!enabled || choice) return null;
  return (
    <div
      role="region"
      aria-label={tr("Mesure d'audience", "قياس الجمهور")}
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl rounded-xl border bg-background p-4 text-sm shadow-lg"
    >
      <p>
        {tr(
          "Acceptez-vous la mesure d'audience et la publicité ? Le site fonctionne aussi sans.",
          "هل توافق على قياس الجمهور والإعلانات؟ يعمل الموقع بدونها أيضاً.",
        )}{" "}
        <Link to="/politique-confidentialite" className="underline">
          {tr("En savoir plus", "المزيد")}
        </Link>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => setTrackingConsent("no")}>
          {tr("Refuser", "رفض")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setTrackingConsent("yes")}>
          {tr("Accepter", "قبول")}
        </Button>
      </div>
    </div>
  );
}
