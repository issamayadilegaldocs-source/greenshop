import { describe, expect, it, vi } from "vitest";
import { probeConnector } from "./connector-health.server";

describe("probeConnector (Point 3 & Finitions 4 #1)", () => {
  it("returns not_configured when credentials are missing (never marks as outage)", async () => {
    const res = await probeConnector("openai", { env: {} });
    expect(res.status).toBe("not_configured");
    const resPay = await probeConnector("online_payment", { env: {} });
    expect(resPay.status).toBe("not_configured");
    const resMail = await probeConnector("email", { env: {} });
    expect(resMail.status).toBe("not_configured");
    const resCarrier = await probeConnector("aramex_tn", { env: {} });
    expect(resCarrier.status).toBe("not_configured");
  });

  it("returns ok when the authenticated connector responds with 200", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    const res = await probeConnector("openai", {
      env: { OPENAI_API_KEY: "sk-test" },
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res.status).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("returns auth_error when payment, carrier, or AI key is rejected with 401 or 403", async () => {
    const fetcher401 = vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 }));
    const resPay = await probeConnector("online_payment", {
      env: { KONNECT_API_KEY: "bad-key" },
      fetcher: fetcher401 as unknown as typeof fetch,
    });
    expect(resPay.status).toBe("auth_error");
    expect(resPay.detail).toBe("auth_error");

    const fetcher403 = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    const resCarrier = await probeConnector("aramex_tn", {
      env: { ARAMEX_USERNAME: "bad-user", ARAMEX_PASSWORD: "bad" },
      fetcher: fetcher403 as unknown as typeof fetch,
    });
    expect(resCarrier.status).toBe("auth_error");
  });

  it("returns error when the external connector responds with 503", async () => {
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
