import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTrackingConsent } from "@/components/store/TrackingConsent";
import { supabase } from "@/integrations/supabase/client";

// Not in the generated types until migration 0097 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Experiment = { id: string; label_fr: string; label_ar: string };
type Enrolment = { id: string; visitor: string; variant: "a" | "b" };

const KEY = "weshop.experiment";

export function useActiveExperiment() {
  return useQuery({
    queryKey: ["public", "experiment"],
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("active_experiment");
      if (error) throw error;
      return data as Experiment | null;
    },
  }).data;
}

/** What this browser was enrolled in, for the order; nothing without consent. */
export function recallEnrolment(): { id: string; visitor: string } | null {
  try {
    if (window.localStorage.getItem("weshop.tracking-consent") !== "yes") return null;
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Enrolment | null;
    return saved ? { id: saved.id, visitor: saved.visitor } : null;
  } catch {
    return null;
  }
}

/**
 * The alternative button text for visitors in group B, else null. Assigned in the browser after
 * hydration: cached pages are always rendered with the ordinary text.
 */
export function useExperimentLabel(): { fr: string; ar: string } | null {
  const experiment = useActiveExperiment();
  const consent = useTrackingConsent();
  const [variant, setVariant] = useState<"a" | "b" | null>(null);

  useEffect(() => {
    if (!experiment || consent !== "yes") return setVariant(null);
    let saved: Enrolment | null = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Enrolment | null;
    } catch {
      saved = null;
    }
    if (saved?.id !== experiment.id) {
      saved = {
        id: experiment.id,
        visitor: crypto.randomUUID(),
        variant: Math.random() < 0.5 ? "a" : "b",
      };
      window.localStorage.setItem(KEY, JSON.stringify(saved));
    }
    setVariant(saved.variant);
    // then() is required: a supabase query is only sent once it is awaited.
    void db
      .rpc("record_experiment_visit", {
        _experiment_id: saved.id,
        _visitor: saved.visitor,
        _variant: saved.variant,
      })
      .then(() => {});
  }, [experiment, consent]);

  return variant === "b" && experiment
    ? { fr: experiment.label_fr, ar: experiment.label_ar }
    : null;
}
