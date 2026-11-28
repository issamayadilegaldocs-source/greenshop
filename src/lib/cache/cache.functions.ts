import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getServerCacheStats, invalidateServerCache, type CacheTag } from "./server-cache.server";

const purgeSchema = z.object({
  tags: z
    .array(
      z.enum([
        "catalog",
        "categories",
        "settings",
        "home",
        "shop",
        "product",
        "promos",
        "assistant",
        "meta",
        "feeds",
      ]),
    )
    .optional(),
});

/** Admin/staff server action to purge L1 isolate + L2 Vercel Runtime Cache tags on demand. */
export const purgeStorefrontCache = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input?: { tags?: CacheTag[] }) => purgeSchema.parse(input ?? {}))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: isStaffRes, error } = await (context.supabase as any).rpc("is_staff");
    if (error || !isStaffRes) {
      throw new Error("Accès refusé : réservé à l'équipe d'administration.");
    }
    const result = await invalidateServerCache(data.tags);
    return {
      ok: true as const,
      ...result,
      stats: getServerCacheStats(),
    };
  });
