import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  aiModel as envAiModel,
  falApiKey as envFalApiKey,
  openAiApiKey as envOpenAiApiKey,
  replicateApiToken as envReplicateApiToken,
  anthropicApiKey as envAnthropicApiKey,
  anthropicModel as envAnthropicModel,
  aiTextProvider as envAiTextProvider,
  supabaseServiceRoleKey,
} from "@/integrations/supabase/secrets.server";

export type AiFeatureFlagKey =
  "assistant" | "search_semantic" | "reactive_storefront" | "ops_copilot" | "creative_studio";

export type AiFeatureFlags = Record<AiFeatureFlagKey, boolean>;

export type AiDerjaTone = "match_user" | "standard_ar" | "french";

export const DEFAULT_AI_FEATURE_FLAGS: AiFeatureFlags = {
  assistant: true,
  search_semantic: true,
  reactive_storefront: true,
  ops_copilot: true,
  creative_studio: true,
};

export function normalizeFeatureFlags(raw: unknown): AiFeatureFlags {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    assistant: obj["assistant"] !== false,
    search_semantic: obj["search_semantic"] !== false,
    reactive_storefront: obj["reactive_storefront"] !== false,
    ops_copilot: obj["ops_copilot"] !== false,
    creative_studio: obj["creative_studio"] !== false,
  };
}

export function normalizeDerjaTone(raw: unknown): AiDerjaTone {
  if (raw === "standard_ar" || raw === "french" || raw === "match_user") return raw;
  return "match_user";
}

export type ResolvedAiConfig = {
  openaiApiKey: string | undefined;
  aiModel: string;
  imageModel: string;
  falApiKey: string | undefined;
  replicateApiToken: string | undefined;
  assistantEnabled: boolean;
  aiEnabled: boolean;
  monthlyBudgetUsd: number | null;
  featureFlags: AiFeatureFlags;
  derjaTone: AiDerjaTone;
  openaiSource: "database" | "env" | "none";
  anthropicApiKey: string | undefined;
  anthropicModel: string;
  textProvider: "openai" | "anthropic";
};

type DbRow = {
  anthropic_api_key?: string | null;
  anthropic_model?: string | null;
  text_provider?: string | null;
  openai_api_key: string | null;
  ai_model: string | null;
  image_model: string | null;
  fal_api_key: string | null;
  replicate_api_token: string | null;
  assistant_enabled: boolean | null;
  ai_enabled?: boolean | null;
  monthly_budget_usd?: number | null;
  feature_flags?: unknown;
  derja_tone?: string | null;
};

/**
 * Resolves AI provider credentials securely on the server.
 * Priority:
 *   1. Admin-configured values stored in `public.ai_provider_settings`
 *      (read via `supabaseAdmin` when service role key is set, or via the
 *       staff/admin-only `staff_get_ai_runtime_config` RPC when called with an
 *       authenticated staff/admin Supabase client).
 *   2. Server-only environment variables (`OPENAI_API_KEY`, `AI_MODEL`, `FAL_KEY`, `REPLICATE_API_TOKEN`).
 */
export async function resolveAiConfig(
  authClient?: SupabaseClient<Database>,
): Promise<ResolvedAiConfig> {
  let dbRow: DbRow | null = null;

  // Path 1: Service role client (works for both admin routes and public storefront chat).
  if (supabaseServiceRoleKey()) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabaseAdmin as any)
        .from("ai_provider_settings")
        .select(
          "openai_api_key, ai_model, image_model, fal_api_key, replicate_api_token, assistant_enabled, ai_enabled, monthly_budget_usd, feature_flags, derja_tone, anthropic_api_key, anthropic_model, text_provider",
        )
        .eq("id", true)
        .maybeSingle();
      if (!error && data) {
        dbRow = data as DbRow;
      } else {
        // Fallback for databases where migration 0063 is not applied yet
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: legacy } = await (supabaseAdmin as any)
          .from("ai_provider_settings")
          .select(
            "openai_api_key, ai_model, image_model, fal_api_key, replicate_api_token, assistant_enabled, ai_enabled, monthly_budget_usd",
          )
          .eq("id", true)
          .maybeSingle();
        if (legacy) dbRow = legacy as DbRow;
      }
    } catch {
      // Fall through to RPC / env fallback.
    }
  }

  // Path 2: Authenticated staff/admin RPC (works even without SUPABASE_SERVICE_ROLE_KEY on Vercel).
  if (!dbRow && authClient) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (authClient as any).rpc("staff_get_ai_runtime_config_v2");
      if (!error && Array.isArray(data) && data.length > 0) {
        dbRow = data[0] as DbRow;
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const legacy = await (authClient as any).rpc("staff_get_ai_runtime_config");
        if (!legacy.error && Array.isArray(legacy.data) && legacy.data.length > 0) {
          dbRow = legacy.data[0] as DbRow;
        }
      }
    } catch {
      // Non-staff caller or migration not applied yet — fall back cleanly to env.
    }
  }

  // Without a service role key the Claude fields come from a separate staff-only RPC.
  if (dbRow && authClient && dbRow.anthropic_api_key === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (authClient as any).rpc("staff_get_anthropic_runtime");
      if (Array.isArray(data) && data[0]) dbRow = { ...dbRow, ...(data[0] as DbRow) };
    } catch {
      // Migration 0144 not applied yet: Claude stays on env values.
    }
  }

  const dbOpenAi = dbRow?.openai_api_key?.trim() || undefined;
  const dbAnthropic = dbRow?.anthropic_api_key?.trim() || undefined;
  const envAnthropic = envAnthropicApiKey()?.trim() || undefined;
  const dbProvider = dbRow?.text_provider;
  const textProvider: "openai" | "anthropic" =
    dbProvider === "anthropic" || dbProvider === "openai" ? dbProvider : envAiTextProvider();
  const envOpenAi = envOpenAiApiKey()?.trim() || undefined;
  const openaiApiKey = dbOpenAi ?? envOpenAi;

  const dbFal = dbRow?.fal_api_key?.trim() || undefined;
  const envFal = envFalApiKey()?.trim() || undefined;

  const dbRep = dbRow?.replicate_api_token?.trim() || undefined;
  const envRep = envReplicateApiToken()?.trim() || undefined;

  return {
    openaiApiKey,
    aiModel: dbRow?.ai_model?.trim() || envAiModel() || "gpt-4o-mini",
    imageModel: dbRow?.image_model?.trim() || "gpt-image-1",
    falApiKey: dbFal ?? envFal,
    replicateApiToken: dbRep ?? envRep,
    assistantEnabled: dbRow?.assistant_enabled ?? true,
    aiEnabled: dbRow?.ai_enabled ?? true,
    monthlyBudgetUsd: dbRow?.monthly_budget_usd != null ? Number(dbRow.monthly_budget_usd) : null,
    featureFlags: normalizeFeatureFlags(dbRow?.feature_flags),
    derjaTone: normalizeDerjaTone(dbRow?.derja_tone),
    openaiSource: dbOpenAi ? "database" : envOpenAi ? "env" : "none",
    anthropicApiKey: dbAnthropic ?? envAnthropic,
    anthropicModel: dbRow?.anthropic_model?.trim() || envAnthropicModel(),
    textProvider,
  };
}

export async function getMonthlyAiSpendUsd(authClient?: SupabaseClient<Database>): Promise<number> {
  if (supabaseServiceRoleKey()) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabaseAdmin as any)
        .from("ai_usage_logs")
        .select("estimated_cost_usd")
        .gte("created_at", monthStart.toISOString());
      return (data ?? []).reduce(
        (s: number, r: { estimated_cost_usd?: number | null }) =>
          s + Number(r.estimated_cost_usd ?? 0),
        0,
      );
    } catch {
      // Fall through to RPC path.
    }
  }

  if (authClient) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (authClient as any).rpc("get_ai_monthly_spend_usd");
      if (!error && data != null) return Number(data);
    } catch {
      // Migration 0063 may not be applied yet.
    }
  }

  return 0;
}

/**
 * Verifies that AI is globally enabled, that the requested feature flag is active,
 * and that the configured monthly USD budget ceiling has not been exceeded.
 */
export async function assertAiAllowed(
  authClient?: SupabaseClient<Database>,
  featureFlag?: AiFeatureFlagKey,
): Promise<ResolvedAiConfig> {
  const cfg = await resolveAiConfig(authClient);
  if (!cfg.aiEnabled) {
    throw new Error("Les fonctions IA sont actuellement désactivées par l'administrateur.");
  }
  if (featureFlag && !cfg.featureFlags[featureFlag]) {
    throw new Error(`Le module IA « ${featureFlag} » est désactivé dans les paramètres.`);
  }
  if (cfg.monthlyBudgetUsd !== null && cfg.monthlyBudgetUsd > 0) {
    const spent = await getMonthlyAiSpendUsd(authClient);
    if (spent >= cfg.monthlyBudgetUsd) {
      throw new Error(
        `Plafond mensuel IA atteint (${spent.toFixed(2)} / ${cfg.monthlyBudgetUsd.toFixed(2)} USD).`,
      );
    }
  }
  return cfg;
}

export async function testOpenAiKey(
  apiKey: string,
  model: string,
): Promise<{ ok: true; model: string } | { ok: false; error: string }> {
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 8,
        messages: [{ role: "user", content: "Reply OK" }],
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (res.status === 401) {
        return { ok: false, error: "Clé API OpenAI invalide ou révoquée (401)." };
      }
      if (res.status === 429) {
        return {
          ok: false,
          error:
            "Quota OpenAI dépassé ou compte sans crédit (429). Vérifiez la facturation OpenAI.",
        };
      }
      return {
        ok: false,
        error: body.error?.message || `Erreur OpenAI (${res.status}).`,
      };
    }
    return { ok: true, model };
  } catch {
    return { ok: false, error: "Impossible de contacter api.openai.com." };
  }
}
