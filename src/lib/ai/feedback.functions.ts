import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { metric } from "@vercel/functions";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { enforceRateLimit } from "../rate-limit.server";

const optionalAuthClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  const authHeader = getRequest()?.headers?.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const hasValidJwt = token.split(".").length === 3;
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: createSupabaseFetch(key),
      ...(hasValidJwt ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    },
  });
});

const feedbackInputSchema = z.object({
  feature: z.string().trim().min(2).max(80),
  surface: z.enum(["storefront", "admin"]),
  rating: z.enum(["up", "down"]),
  referenceId: z.string().trim().max(120).optional().nullable(),
  editedBeforeApply: z.boolean().optional(),
  reason: z.string().trim().max(500).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type AiFeedbackInput = z.input<typeof feedbackInputSchema>;

/** Records user or staff thumbs up/down feedback on any AI output (non-blocking). */
export const submitAiFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: AiFeedbackInput) => feedbackInputSchema.parse(input))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const sb = optionalAuthClient();
    await enforceRateLimit(sb, "ai", 60, 600);
    try {
      metric("ai.feedback", 1, {
        feature: data.feature,
        surface: data.surface,
        rating: data.rating,
      });
    } catch {
      // No-op outside Vercel
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (sb as any).rpc("record_ai_feedback", {
        _feature: data.feature,
        _surface: data.surface,
        _rating: data.rating,
        _reference_id: data.referenceId ?? null,
        _edited_before_apply: Boolean(data.editedBeforeApply),
        _reason: data.reason ?? null,
        _metadata: data.metadata ?? {},
      });
      if (error) return { ok: false };
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
