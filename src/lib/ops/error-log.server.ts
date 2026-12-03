import { serviceClient } from "@/lib/notifications/outbox.server";

/** Keeps an error message useful without storing personal data or secrets. */
export function scrubErrorMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text
    .replace(/[^\s@"'=]+@[^\s@"']+\.[^\s@"']+/g, "[email]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+|\b(sk|sb_secret|sbp)[-_][\w-]{8,}/g, "[secret]")
    .replace(/\+?\d[\d .-]{6,}\d/g, "[numéro]")
    .slice(0, 500);
}

/**
 * Journals a server failure (cahier des charges §18). Never throws: logging must not replace the
 * original error. Browser errors are not collected.
 */
export async function recordServerError(error: unknown, url: string): Promise<void> {
  try {
    // The path only: query strings can carry tracking numbers or tokens.
    const path = new URL(url).pathname.slice(0, 300);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (serviceClient() as any)
      .from("error_events")
      .insert({ path, message: scrubErrorMessage(error) });
  } catch {
    // Not configured or not migrated: the platform log still has the error.
  }
}
