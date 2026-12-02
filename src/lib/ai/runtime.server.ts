import type { SupabaseClient } from "@supabase/supabase-js";
import { metric } from "@vercel/functions";
import type { Database } from "@/integrations/supabase/types";
import { supabaseServiceRoleKey } from "@/integrations/supabase/secrets.server";
import {
  assertAiAllowed,
  resolveAiConfig,
  type AiFeatureFlagKey,
  type ResolvedAiConfig,
} from "./config.server";

export type AiSurface = "storefront" | "admin" | "cron";
export type AiOutcome = "success" | "fallback" | "blocked" | "error";

/** Per-1M token USD pricing estimates (input / output). */
const MODEL_PRICING_PER_1M: Record<string, { input: number; output: number }> = {
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4.1-nano": { input: 0.1, output: 0.4 },
  "gpt-4o": { input: 2.5, output: 10.0 },
  "gpt-4.1": { input: 2.0, output: 8.0 },
  "gpt-5-mini": { input: 0.25, output: 2.0 },
  "gpt-5-nano": { input: 0.05, output: 0.4 },
  "text-embedding-3-small": { input: 0.02, output: 0 },
  "text-embedding-3-large": { input: 0.13, output: 0 },
};

const IMAGE_PRICING_USD: Record<string, number> = {
  "gpt-image-1": 0.042,
  "gpt-image-1-mini": 0.015,
};

export function estimateTextCostUsd(
  model: string | null | undefined,
  inputTokens: number,
  outputTokens: number,
): number {
  const key = (model ?? "gpt-4o-mini").trim().toLowerCase();
  const pricing =
    MODEL_PRICING_PER_1M[key] ??
    Object.entries(MODEL_PRICING_PER_1M).find(([prefix]) => key.startsWith(prefix))?.[1] ??
    MODEL_PRICING_PER_1M["gpt-4o-mini"]!;
  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * pricing.input +
    (Math.max(0, outputTokens) / 1_000_000) * pricing.output;
  return Math.round(cost * 10000) / 10000;
}

export function estimateImageCostUsd(model: string | null | undefined): number {
  const key = (model ?? "gpt-image-1").trim().toLowerCase();
  return IMAGE_PRICING_USD[key] ?? 0.042;
}

export type RecordAiUsageParams = {
  authClient?: SupabaseClient<Database> | undefined;
  feature: string;
  provider: string;
  model?: string | null | undefined;
  promptSummary?: string | null | undefined;
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  estimatedCostUsd?: number | undefined;
  latencyMs?: number | undefined;
  cacheHit?: boolean | undefined;
  outcome?: AiOutcome | undefined;
  surface?: AiSurface | undefined;
};

/**
 * Unified AI Fabric telemetry:
 * 1. Emits bounded Vercel Custom Metrics (`ai.request`, `ai.duration_ms`, `ai.tokens`).
 * 2. Persists exact token/cost/latency rows to `public.ai_usage_logs` (best-effort, never breaks UX).
 */
export async function recordAiUsage(params: RecordAiUsageParams): Promise<void> {
  const inputTokens = Math.max(0, Math.round(params.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.round(params.outputTokens ?? 0));
  const totalTokens = inputTokens + outputTokens;
  const latencyMs = Math.max(0, Math.round(params.latencyMs ?? 0));
  const outcome: AiOutcome = params.outcome ?? "success";
  const surface: AiSurface = params.surface ?? "admin";
  const provider = params.provider || "local_engine";
  const estimatedCostUsd =
    params.estimatedCostUsd != null
      ? Math.max(0, Math.round(params.estimatedCostUsd * 10000) / 10000)
      : provider === "openai"
        ? estimateTextCostUsd(params.model, inputTokens, outputTokens)
        : 0;

  try {
    metric("ai.request", 1, {
      feature: params.feature,
      provider,
      outcome,
      surface,
    });
    if (latencyMs > 0) {
      metric("ai.duration_ms", latencyMs, {
        feature: params.feature,
        provider,
        outcome,
      });
    }
    if (totalTokens > 0) {
      metric("ai.tokens", totalTokens, {
        feature: params.feature,
        provider,
      });
    }
  } catch {
    // No-op outside Vercel runtime
  }

  const summary = params.promptSummary?.replace(/\s+/g, " ").trim().slice(0, 160) || null;

  if (supabaseServiceRoleKey()) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabaseAdmin as any).from("ai_usage_logs").insert({
        feature: params.feature,
        provider,
        model: params.model ?? null,
        prompt_summary: summary,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        tokens_used: totalTokens,
        estimated_cost_usd: estimatedCostUsd,
        latency_ms: latencyMs,
        cache_hit: Boolean(params.cacheHit),
        outcome,
        surface,
      });
      if (!error) return;
      // Legacy fallback if migration 0063 hasn't been pushed yet
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabaseAdmin as any).from("ai_usage_logs").insert({
        feature: params.feature,
        provider,
        model: params.model ?? null,
        prompt_summary: summary,
        tokens_used: totalTokens,
        estimated_cost_usd: estimatedCostUsd,
      });
      return;
    } catch {
      // Fall through to authClient RPC
    }
  }

  if (params.authClient) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (params.authClient as any).rpc("log_ai_usage", {
        _feature: params.feature,
        _provider: provider,
        _model: params.model ?? null,
        _prompt_summary: summary,
        _input_tokens: inputTokens,
        _output_tokens: outputTokens,
        _estimated_cost_usd: estimatedCostUsd,
        _latency_ms: latencyMs,
        _cache_hit: Boolean(params.cacheHit),
        _outcome: outcome,
        _surface: surface,
      });
      if (!error) return;
      // Legacy direct insert fallback for staff
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (params.authClient as any).from("ai_usage_logs").insert({
        feature: params.feature,
        provider,
        model: params.model ?? null,
        prompt_summary: summary,
        tokens_used: totalTokens,
        estimated_cost_usd: estimatedCostUsd,
      });
    } catch {
      // Telemetry must never interrupt user-facing flows
    }
  }
}

export type FeatureGateResult =
  | { allowed: true; config: ResolvedAiConfig }
  | { allowed: false; reason: string; config: ResolvedAiConfig };

/**
 * Checks kill switch, per-module feature flag, and monthly USD budget cap.
 * Returns a typed result so callers can degrade gracefully to Tier 0 SQL engines.
 */
export async function checkAiFeatureGate(
  featureFlag: AiFeatureFlagKey,
  authClient?: SupabaseClient<Database>,
): Promise<FeatureGateResult> {
  try {
    const config = await assertAiAllowed(authClient, featureFlag);
    return { allowed: true, config };
  } catch (err) {
    const config = await resolveAiConfig(authClient);
    return {
      allowed: false,
      reason: err instanceof Error ? err.message : "Fonction IA temporairement indisponible.",
      config,
    };
  }
}

/**
 * Strips control chars and limits length on untrusted user/customer strings
 * before passing them as data blocks to LLM prompts (prompt-injection hygiene).
 */
export function sanitizeUntrustedPromptData(raw: string, maxLen = 2000): string {
  let out = "";
  const str = raw || "";
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      out += " ";
    } else {
      out += str[i];
    }
  }
  return out.trim().slice(0, maxLen);
}
