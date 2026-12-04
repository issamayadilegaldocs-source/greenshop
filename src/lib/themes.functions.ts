import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { queryOptions } from "@tanstack/react-query";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { sanitizeTheme, type ThemeTokens } from "@/lib/themes";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

/** Active theme tokens, sanitised. Falls back to the default when the table is unreadable. */
export const getActiveTheme = createServerFn({ method: "GET" }).handler(
  async (): Promise<ThemeTokens | null> => {
    const { data } = await publicClient()
      .from("site_themes")
      .select("tokens")
      .eq("is_active", true)
      .maybeSingle();
    return data ? sanitizeTheme(data.tokens) : null;
  },
);

export const activeThemeQuery = () =>
  queryOptions({
    queryKey: ["public", "active-theme"],
    queryFn: () => getActiveTheme(),
    staleTime: 5 * 60_000,
  });
