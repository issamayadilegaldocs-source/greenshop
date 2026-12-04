import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTrackingConsent } from "@/components/store/TrackingConsent";
import { supabase } from "@/integrations/supabase/client";
import { storeSettingsQuery } from "@/lib/catalog.functions";

const KEY = "weshop.visitor";

/** Whether the owner switched visit counting on (false before migration 0098). */
export function useMeasureVisits(): boolean {
  const { data } = useQuery(storeSettingsQuery());
  return data?.measure_visits === true;
}

/** The id to attach to an order; nothing without consent. */
export function recallVisitor(): string | null {
  try {
    if (window.localStorage.getItem("weshop.tracking-consent") !== "yes") return null;
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Notes a step before the order, only for a consenting visitor; the database ignores it when off. */
export function recordVisitStep(step: "view" | "cart"): void {
  try {
    if (window.localStorage.getItem("weshop.tracking-consent") !== "yes") return;
    let visitor = window.localStorage.getItem(KEY);
    if (!visitor) {
      visitor = crypto.randomUUID();
      window.localStorage.setItem(KEY, visitor);
    }
    void supabase.rpc("record_visit_step", { _visitor: visitor, _step: step }).then(() => {});
  } catch {
    // Storage unavailable.
  }
}

/** Counts a consenting visitor, from the browser: cached pages never reach the server. */
export function useVisitBeacon(): void {
  const on = useMeasureVisits();
  const consent = useTrackingConsent();
  useEffect(() => {
    if (!on || consent !== "yes") return;
    let visitor = window.localStorage.getItem(KEY);
    if (!visitor) {
      visitor = crypto.randomUUID();
      window.localStorage.setItem(KEY, visitor);
    }
    // then() is required: a supabase query is only sent once it is awaited.
    void supabase.rpc("record_site_visit", { _visitor: visitor }).then(() => {});
  }, [on, consent]);
}
