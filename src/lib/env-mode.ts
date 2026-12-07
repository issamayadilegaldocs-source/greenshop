/**
 * Environment safety guards for staging vs production (NF-01).
 * In staging (`APP_ENV=staging` or `VITE_APP_ENV=staging`), external dispatches
 * (e-mail, SMS, WhatsApp, carriers) run in simulation mode and a visible banner is shown.
 */

export const PRODUCTION_SUPABASE_REF = "msjlwxjsmijwnyywhknf";
export const PRODUCTION_HOSTS = ["greenshop-drab.vercel.app"];

export function isStagingEnv(
  env?: Record<string, string | undefined>,
): boolean {
  if (env) {
    return (
      (env["APP_ENV"] ?? "").toLowerCase() === "staging" ||
      (env["VITE_APP_ENV"] ?? "").toLowerCase() === "staging"
    );
  }
  const viteVal =
    typeof import.meta !== "undefined" &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.["VITE_APP_ENV"];
  if (String(viteVal ?? "").toLowerCase() === "staging") return true;
  if (typeof process !== "undefined" && process.env) {
    return (
      (process.env["APP_ENV"] ?? "").toLowerCase() === "staging" ||
      (process.env["VITE_APP_ENV"] ?? "").toLowerCase() === "staging"
    );
  }
  return false;
}

/** Returns true when outbound SMS, WhatsApp, e-mail, and carrier API calls must be simulated. */
export function shouldSimulateExternalDispatch(
  env?: Record<string, string | undefined>,
): boolean {
  return isStagingEnv(env);
}

/** Refuses any URL pointing to the production Supabase project or production Vercel domain. */
export function assertSafeStagingTargetUrl(targetUrl: string): void {
  const normalized = (targetUrl ?? "").trim().toLowerCase();
  if (!normalized) {
    throw new Error("missing_staging_target_url");
  }
  if (normalized.includes(PRODUCTION_SUPABASE_REF)) {
    throw new Error("refused_production_target: URL contains production Supabase project ref");
  }
  for (const host of PRODUCTION_HOSTS) {
    if (normalized.includes(host)) {
      throw new Error(`refused_production_target: URL targets production host (${host})`);
    }
  }
}
