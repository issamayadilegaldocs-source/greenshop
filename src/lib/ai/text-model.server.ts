import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import {
  aiTextProvider,
  anthropicApiKey,
  anthropicModel,
} from "@/integrations/supabase/secrets.server";

/**
 * Chat model for text prompts. Claude when AI_TEXT_PROVIDER=anthropic and ANTHROPIC_API_KEY is set,
 * otherwise OpenAI with the configured model. Server-only.
 */
export function chatModel(cfg: { openaiApiKey?: string | null | undefined; aiModel: string }) {
  const claudeKey = anthropicApiKey();
  if (aiTextProvider() === "anthropic" && claudeKey) {
    return createAnthropic({ apiKey: claudeKey })(anthropicModel());
  }
  return createOpenAI(cfg.openaiApiKey ? { apiKey: cfg.openaiApiKey } : {}).chat(cfg.aiModel);
}
