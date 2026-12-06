import { describe, expect, it, vi } from "vitest";
import { probeConnector } from "./connector-health.server";

describe("probeConnector (Point 3)", () => {
  it("returns not_configured when credentials are missing (never marks as outage)", async () => {
    const res = await probeConnector("openai", { env: {} });
    expect(res.status).toBe("not_configured");
    const resPay = await probeConnector("online_payment", { env: {} });
    expect(resPay.status).toBe("not_configured");
    const resMail = await probeConnector("email", { env: {} });
    expect(resMail.status).toBe("not_configured");
  });

  it("returns ok when the external connector responds with 200", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    const res = await probeConnector("openai", {
      env: { OPENAI_API_KEY: "sk-test" },
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res.status).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("returns error when the external connector responds with 500", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("boom", { status: 503 }));
    const res = await probeConnector("online_payment", {
      env: { KONNECT_API_KEY: "k-test" },
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res.status).toBe("error");
    expect(res.detail).toBe("payment_http_503");
  });

  it("returns timeout_8s error when the request exceeds timeoutMs", async () => {
    const fetcher = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("The operation was aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );
    const res = await probeConnector("email", {
      env: { RESEND_API_KEY: "re_test" },
      fetcher: fetcher as unknown as typeof fetch,
      timeoutMs: 30,
    });
    expect(res.status).toBe("error");
    expect(res.detail).toBe("timeout_8s");
  });
});
