import { supabase } from "@/integrations/supabase/client";

/** Counts a block shown or clicked, once per browser session. Never blocks the page. */
export function logRecommendation(block: "also_like", click = false): void {
  try {
    const key = `reco-log:${block}:${click ? "click" : "shown"}`;
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    return;
  }
  void supabase.rpc("log_recommendation", { _block: block, _click: click }).then(() => {});
}
