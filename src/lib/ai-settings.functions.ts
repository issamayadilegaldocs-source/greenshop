import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DEFAULT_AI_FEATURE_FLAGS,
  getMonthlyAiSpendUsd,
  normalizeDerjaTone,
  normalizeFeatureFlags,
  resolveAiConfig,
  testOpenAiKey,
  type AiDerjaTone,
  type AiFeatureFlags,
} from "./ai/config.server";
import {
  falApiKey as envFalApiKey,
  openAiApiKey as envOpenAiApiKey,
  replicateApiToken as envReplicateApiToken,
  anthropicApiKey as envAnthropicApiKey,
  supabaseServiceRoleKey,
} from "@/integrations/supabase/secrets.server";

export type AiSettingsStatus = {
  hasOpenaiKey: boolean;
  openaiKeyHint: string | null;
  openaiEnvConfigured: boolean;
  aiModel: string;
  imageModel: string;
  hasFalKey: boolean;
  falKeyHint: string | null;
  falEnvConfigured: boolean;
  hasReplicateToken: boolean;
  replicateTokenHint: string | null;
  replicateEnvConfigured: boolean;
  assistantEnabled: boolean;
  aiEnabled: boolean;
  monthlyBudgetUsd: number | null;
  monthlySpendUsd: number;
  featureFlags: AiFeatureFlags;
  derjaTone: AiDerjaTone;
  hasServiceRole: boolean;
  updatedAt: string | null;
  hasAnthropicKey: boolean;
  anthropicKeyHint: string | null;
  anthropicEnvConfigured: boolean;
  anthropicModel: string;
  textProvider: "openai" | "anthropic";
};

const featureFlagsSchema = z
  .object({
    assistant: z.boolean().optional(),
    search_semantic: z.boolean().optional(),
    reactive_storefront: z.boolean().optional(),
    ops_copilot: z.boolean().optional(),
    creative_studio: z.boolean().optional(),
  })
  .optional()
  .nullable();

const saveSchema = z.object({
  openaiApiKey: z.string().trim().max(300).optional().nullable(),
  clearOpenaiKey: z.boolean().optional(),
  aiModel: z.string().trim().min(2).max(80).optional().nullable(),
  imageModel: z.string().trim().min(2).max(80).optional().nullable(),
  falApiKey: z.string().trim().max(300).optional().nullable(),
  clearFalKey: z.boolean().optional(),
  replicateApiToken: z.string().trim().max(300).optional().nullable(),
  clearReplicateToken: z.boolean().optional(),
  assistantEnabled: z.boolean().optional(),
  aiEnabled: z.boolean().optional(),
  monthlyBudgetUsd: z.number().min(0).max(100_000).optional().nullable(),
  clearMonthlyBudget: z.boolean().optional(),
  featureFlags: featureFlagsSchema,
  derjaTone: z.enum(["match_user", "standard_ar", "french"]).optional().nullable(),
  anthropicApiKey: z.string().trim().max(300).optional().nullable(),
  clearAnthropicKey: z.boolean().optional(),
  anthropicModel: z.string().trim().min(2).max(80).optional().nullable(),
  textProvider: z.enum(["openai", "anthropic"]).optional().nullable(),
});

export type SaveAiSettingsInput = z.input<typeof saveSchema>;

export const getAiSettingsStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiSettingsStatus> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin) throw new Error("Accès réservé aux administrateurs.");

    const [rpcV2, monthlySpendUsd, anth] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (context.supabase as any).rpc("admin_get_ai_settings_status_v2"),
      getMonthlyAiSpendUsd(context.supabase),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (context.supabase as any).rpc("admin_get_anthropic_settings"),
    ]);
    const anthRow = Array.isArray(anth?.data) ? anth.data[0] : anth?.data;
    let rpcRes = rpcV2;
    if (rpcRes.error) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rpcRes = await (context.supabase as any).rpc("admin_get_ai_settings_status");
    }
    if (rpcRes.error) throw new Error(rpcRes.error.message);
    const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;

    return {
      hasOpenaiKey: Boolean(row?.has_openai_key),
      openaiKeyHint: row?.openai_key_hint ?? null,
      openaiEnvConfigured: Boolean(envOpenAiApiKey()?.trim()),
      aiModel: row?.ai_model ?? "gpt-4o-mini",
      imageModel: row?.image_model ?? "gpt-image-1",
      hasFalKey: Boolean(row?.has_fal_key),
      falKeyHint: row?.fal_key_hint ?? null,
      falEnvConfigured: Boolean(envFalApiKey()?.trim()),
      hasReplicateToken: Boolean(row?.has_replicate_token),
      replicateTokenHint: row?.replicate_token_hint ?? null,
      replicateEnvConfigured: Boolean(envReplicateApiToken()?.trim()),
      assistantEnabled: row?.assistant_enabled ?? true,
      aiEnabled: row?.ai_enabled ?? true,
      monthlyBudgetUsd: row?.monthly_budget_usd != null ? Number(row.monthly_budget_usd) : null,
      monthlySpendUsd: Math.round(monthlySpendUsd * 10000) / 10000,
      featureFlags: row?.feature_flags
        ? normalizeFeatureFlags(row.feature_flags)
        : { ...DEFAULT_AI_FEATURE_FLAGS },
      derjaTone: normalizeDerjaTone(row?.derja_tone),
      hasServiceRole: Boolean(supabaseServiceRoleKey()),
      updatedAt: row?.updated_at ?? null,
      hasAnthropicKey: Boolean(anthRow?.has_key),
      anthropicKeyHint: anthRow?.key_hint ?? null,
      anthropicEnvConfigured: Boolean(envAnthropicApiKey()?.trim()),
      anthropicModel: anthRow?.model ?? "claude-haiku-5-5",
      textProvider: anthRow?.text_provider === "anthropic" ? "anthropic" : "openai",
    };
  });

export const saveAiSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: SaveAiSettingsInput) => saveSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin) throw new Error("Accès réservé aux administrateurs.");

    const extendedArgs = {
      _openai_api_key: data.openaiApiKey || null,
      _clear_openai_key: Boolean(data.clearOpenaiKey),
      _ai_model: data.aiModel || null,
      _image_model: data.imageModel || null,
      _fal_api_key: data.falApiKey || null,
      _clear_fal_key: Boolean(data.clearFalKey),
      _replicate_api_token: data.replicateApiToken || null,
      _clear_replicate_token: Boolean(data.clearReplicateToken),
      _assistant_enabled: data.assistantEnabled ?? null,
      _ai_enabled: data.aiEnabled ?? null,
      _monthly_budget_usd: data.clearMonthlyBudget ? null : (data.monthlyBudgetUsd ?? null),
      _clear_monthly_budget: Boolean(data.clearMonthlyBudget),
      _feature_flags: data.featureFlags ?? null,
      _derja_tone: data.derjaTone ?? null,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc(
      "admin_save_ai_settings_v2",
      extendedArgs,
    );
    if (
      !error &&
      (data.anthropicApiKey || data.clearAnthropicKey || data.anthropicModel || data.textProvider)
    ) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const anth = await (context.supabase as any).rpc("admin_save_anthropic_settings", {
        _api_key: data.anthropicApiKey || null,
        _clear_key: Boolean(data.clearAnthropicKey),
        _model: data.anthropicModel || null,
        _text_provider: data.textProvider ?? null,
      });
      if (anth.error) throw new Error(anth.error.message);
    }
    if (error) {
      // Fallback for databases that have not pushed migration 0064 yet
      if (String(error.message || "").includes("admin_save_ai_settings")) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const legacy = await (context.supabase as any).rpc("admin_save_ai_settings", {
          _openai_api_key: data.openaiApiKey || null,
          _clear_openai_key: Boolean(data.clearOpenaiKey),
          _ai_model: data.aiModel || null,
          _image_model: data.imageModel || null,
          _fal_api_key: data.falApiKey || null,
          _clear_fal_key: Boolean(data.clearFalKey),
          _replicate_api_token: data.replicateApiToken || null,
          _clear_replicate_token: Boolean(data.clearReplicateToken),
          _assistant_enabled: data.assistantEnabled ?? null,
        });
        if (legacy.error) throw new Error(legacy.error.message);
        return { ok: true };
      }
      throw new Error(error.message);
    }
    return { ok: true };
  });

const testSchema = z.object({
  candidateKey: z.string().trim().max(300).optional().nullable(),
  candidateModel: z.string().trim().max(80).optional().nullable(),
});

export const testAiConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof testSchema>) => testSchema.parse(input))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; model: string; source: string } | { ok: false; error: string }> => {
      const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
      if (roleError || !isAdmin) return { ok: false, error: "Accès réservé aux administrateurs." };

      const cfg = await resolveAiConfig(context.supabase);
      const key = data.candidateKey?.trim() || cfg.openaiApiKey;
      const model = data.candidateModel?.trim() || cfg.aiModel || "gpt-4o-mini";

      if (!key) {
        return {
          ok: false,
          error:
            "Aucune clé OpenAI renseignée. Collez votre clé sk-... puis enregistrez ou testez.",
        };
      }
      const res = await testOpenAiKey(key, model);
      if (!res.ok) return res;
      return {
        ok: true,
        model: res.model,
        source: data.candidateKey?.trim() ? "saisie" : cfg.openaiSource,
      };
    },
  );
