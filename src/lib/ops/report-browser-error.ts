import { errorId } from "./error-id";
import { reportClientError } from "./client-error.functions";

const seen = new Set<string>();

/** Sends at most five distinct errors per page load. Never throws. */
export function reportBrowserError(error: unknown): void {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  if (!message || seen.size >= 5 || seen.has(message)) return;
  seen.add(message);
  void reportClientError({
    data: {
      path: window.location.pathname.slice(0, 300),
      message: `[${errorId(error)}] ${message}`.slice(0, 1000),
    },
  }).catch(() => {});
}

/** Uncaught errors of our own scripts; browser extensions are ignored. */
export function watchBrowserErrors(): () => void {
  const onError = (e: ErrorEvent) => {
    if (e.filename?.startsWith(window.location.origin)) reportBrowserError(e.error ?? e.message);
  };
  const onRejection = (e: PromiseRejectionEvent) => {
    const stack = (e.reason as Error | undefined)?.stack;
    if (stack?.includes(window.location.origin)) reportBrowserError(e.reason);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
