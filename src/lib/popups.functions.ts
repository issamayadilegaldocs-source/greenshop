import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { queryOptions } from "@tanstack/react-query";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

export type SitePopup = {
  id: string;
  title_fr: string;
  title_ar: string;
  body_fr: string;
  body_ar: string;
  cta_label_fr: string | null;
  cta_label_ar: string | null;
  cta_href: string | null;
  devices: string[];
  show_once: boolean;
};

/** Live pop-ups only: the table's public policy already filters on active and window dates. */
export const getActivePopups = createServerFn({ method: "GET" }).handler(
  async (): Promise<SitePopup[]> => {
    // Extra content only: an unreadable table must never break a page.
    const { data } = await publicClient()
      .from("site_popups")
      .select(
        "id, title_fr, title_ar, body_fr, body_ar, cta_label_fr, cta_label_ar, cta_href, devices, show_once",
      )
      .order("created_at", { ascending: false })
      .limit(5);
    return (data ?? []) as SitePopup[];
  },
);

export const activePopupsQuery = () =>
  queryOptions({
    queryKey: ["public", "popups"],
    queryFn: () => getActivePopups(),
    staleTime: 5 * 60_000,
  });
