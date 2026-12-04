import { getRequest } from "@tanstack/react-start/server";

type Rpc = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

function clientIp(): string {
  const h = getRequest()?.headers;
  const raw = h?.get("x-forwarded-for") ?? h?.get("x-real-ip") ?? "unknown";
  return (raw.split(",")[0] ?? "unknown").trim().slice(0, 64);
}

/**
 * Throws when the caller's IP exceeded `max` hits per `windowSeconds` for `scope`.
 * Fails open if the DB function is missing (migration 0040 not applied) or errors,
 * so a limiter outage never blocks real customers.
 */
export async function enforceRateLimit(
  sb: unknown,
  scope: "ai" | "error" | "form" | "order" | "otp" | "search" | "suggest" | "track",
  max: number,
  windowSeconds: number,
): Promise<void> {
  try {
    const { data, error } = await (sb as Rpc).rpc("rate_limit_hit", {
      _key: `${scope}:${clientIp()}`,
      _max: max,
      _window_seconds: windowSeconds,
    });
    if (!error && data === false) throw new Error("rate_limited");
  } catch (e) {
    if (e instanceof Error && e.message === "rate_limited") {
      throw new Error("Trop de requêtes. Réessayez dans quelques minutes.");
    }
  }
}
