import { supabase } from "@/integrations/supabase/client";

/** Counts a search, or the first product opened from it, once per browser session. */
export function logSearchTerm(term: string, click = false) {
  const key = `search-log:${click ? "click" : "seen"}:${term.trim().toLowerCase()}`;
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Storage refused: count it anyway.
  }
  void supabase.rpc("log_search_term", { _q: term, _click: click }).then(() => undefined);
}
