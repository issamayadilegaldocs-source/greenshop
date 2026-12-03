import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { recordServerError } from "./lib/ops/error-log.server";
import { matchUrlRedirect } from "./lib/growth/redirects.server";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
  url: string,
): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const error = consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(error);
  await recordServerError(error, url);
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const PUBLIC_HTML_PREFIXES = ["/product/", "/blog/", "/page/"];
const PUBLIC_HTML_EXACT = new Set([
  "/",
  "/shop",
  "/categories",
  "/blog",
  "/cgv",
  "/politique-confidentialite",
  "/livraison-retours",
  "/contact",
]);
const PRIVATE_PREFIXES = [
  "/admin",
  "/auth",
  "/cart",
  "/my-orders",
  "/account",
  "/wishlist",
  "/track-order",
];

function isPublicCacheableHtmlRoute(pathname: string): boolean {
  if (PUBLIC_HTML_EXACT.has(pathname)) return true;
  return PUBLIC_HTML_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isPrivateRoute(pathname: string): boolean {
  return PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function hasAuthCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return /sb-[a-z0-9_-]+-auth-token/i.test(cookieHeader);
}

function withPerformanceHeaders(
  request: Request,
  response: Response,
  durationMs: number,
): Response {
  const headers = new Headers(response.headers);
  headers.set("Server-Timing", `ssr;dur=${Math.max(1, Math.round(durationMs))}`);

  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  let pathname = "/";
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    pathname = "/";
  }

  const contentType = headers.get("content-type") ?? "";
  const isHtml = contentType.includes("text/html");
  const existingCacheControl = headers.get("cache-control");

  if (isPrivateRoute(pathname)) {
    headers.set("Cache-Control", "private, no-store");
  } else if (
    response.status === 200 &&
    isHtml &&
    !existingCacheControl &&
    isPublicCacheableHtmlRoute(pathname) &&
    !request.headers.get("authorization") &&
    !hasAuthCookie(request.headers.get("cookie"))
  ) {
    // Browser revalidates cheaply while Vercel Edge CDN caches SSR HTML for 60s
    // and serves stale-while-revalidate for 10 minutes (~30-80ms global TTFB).
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    headers.set("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=600");
    headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=600");
    headers.set("X-GreenShop-Cache", "edge-swr");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const startedAt = performance.now();
    try {
      const redirect = await matchUrlRedirect(request);
      if (redirect) return redirect;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response, request.url);
      return withPerformanceHeaders(request, normalized, performance.now() - startedAt);
    } catch (error) {
      console.error(error);
      await recordServerError(error, request.url);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  },
};
