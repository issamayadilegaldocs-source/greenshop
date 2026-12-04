import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";

/**
 * Chat model for text prompts: Claude when the admin (or AI_TEXT_PROVIDER) chose it and a key exists,
 * otherwise OpenAI with the configured model. Images and video are not routed here. Server-only.
 */
export function chatModel(cfg: {
  openaiApiKey?: string | null | undefined;
  aiModel: string;
  anthropicApiKey?: string | null | undefined;
  anthropicModel?: string | null | undefined;
  textProvider?: "openai" | "anthropic" | undefined;
}) {
  if (cfg.textProvider === "anthropic" && cfg.anthropicApiKey) {
    return createAnthropic({ apiKey: cfg.anthropicApiKey })(
      cfg.anthropicModel || "claude-haiku-5-5",
    );
  }
  return createOpenAI(cfg.openaiApiKey ? { apiKey: cfg.openaiApiKey } : {}).chat(cfg.aiModel);
}
