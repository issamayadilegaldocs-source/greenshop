import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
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

export type CampaignLanding = {
  slug: string;
  title_fr: string | null;
  title_ar: string | null;
  text_fr: string | null;
  text_ar: string | null;
  product_ids: string[];
  image_url: string | null;
  accent: string | null;
};

/** Public landing of an active campaign, or null. Only the page fields leave the database. */
export const getCampaignLanding = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string; preview?: string | undefined }) =>
    z
      .object({
        slug: z.string().regex(/^[a-z0-9-]{3,60}$/),
        preview: z.string().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<(CampaignLanding & { __preview?: boolean }) | null> => {
    const sb = publicClient();
    if (data.preview) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: draft, error: prevErr } = await (sb as any).rpc("resolve_cms_preview_entity", {
        _token: data.preview,
        _entity_type: "campaign",
        _slug: data.slug,
      });
      if (!prevErr && draft) {
        return { ...(draft as CampaignLanding), __preview: true };
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: row, error } = await (sb as any).rpc("campaign_landing", {
      _slug: data.slug,
    });
    if (error) throw new Error(error.message);
    return (row as CampaignLanding | null) ?? null;
  });
