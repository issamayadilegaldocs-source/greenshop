/**
 * Server-only secrets and provider settings.
 *
 * `dotenv/config` loads the local `.env` file into `process.env` during
 * development/SSR so secrets never have to be Vite-prefixed (and therefore can
 * never be inlined into the browser bundle). In production, set these values in
 * the hosting provider's environment instead.
 *
 * Never import this module from client code.
 */
import "dotenv/config";

export function supabaseServiceRoleKey(): string | undefined {
  return process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? process.env["SUPABASE_SECRET_KEY"];
}

export function openAiApiKey(): string | undefined {
  return process.env["OPENAI_API_KEY"];
}

export function aiModel(): string {
  const model = process.env["AI_MODEL"]?.trim();
  return model && model.length > 0 ? model : "gpt-4.1-mini";
}

/** Optional server-only API keys for real AI generative video (image-to-video MP4). */
export function falApiKey(): string | undefined {
  return process.env["FAL_KEY"]?.trim() || undefined;
}

export function replicateApiToken(): string | undefined {
  return process.env["REPLICATE_API_TOKEN"]?.trim() || undefined;
}

/** Optional: Claude for text generation. Used only when AI_TEXT_PROVIDER=anthropic. */
export function anthropicApiKey(): string | undefined {
  return process.env["ANTHROPIC_API_KEY"]?.trim() || undefined;
}

export function anthropicModel(): string {
  const model = process.env["ANTHROPIC_MODEL"]?.trim();
  return model && model.length > 0 ? model : "claude-haiku-5-5";
}

/** "openai" (default) or "anthropic": which provider answers text prompts. Images and video stay on OpenAI/fal/Replicate. */
export function aiTextProvider(): "openai" | "anthropic" {
  return process.env["AI_TEXT_PROVIDER"]?.trim().toLowerCase() === "anthropic"
    ? "anthropic"
    : "openai";
}
