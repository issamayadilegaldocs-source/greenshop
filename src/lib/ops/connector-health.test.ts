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

  it("reads the Aramex 200 body: credential error is auth_error, unknown shipment is ok, bad body is error", async () => {
    const env = { ARAMEX_USERNAME: "user", ARAMEX_PASSWORD: "pass" };
    const authBody = JSON.stringify({
      HasErrors: true,
      Notifications: [{ Code: "ERR01", Message: "Invalid UserName or Password" }],
    });
    const resAuth = await probeConnector("aramex_tn", {
      env,
      fetcher: vi
        .fn()
        .mockResolvedValue(new Response(authBody, { status: 200 })) as unknown as typeof fetch,
    });
    expect(resAuth.status).toBe("auth_error");

    const notFoundBody = JSON.stringify({
      HasErrors: true,
      Notifications: [{ Code: "REQ39", Message: "Shipment 0000000000 not found" }],
      TrackingResults: [],
    });
    const resOk = await probeConnector("aramex_tn", {
      env,
      fetcher: vi
        .fn()
        .mockResolvedValue(new Response(notFoundBody, { status: 200 })) as unknown as typeof fetch,
    });
    expect(resOk.status).toBe("ok");

    const resBad = await probeConnector("aramex_tn", {
      env,
      fetcher: vi
        .fn()
        .mockResolvedValue(
          new Response("<html>oops</html>", { status: 200 }),
        ) as unknown as typeof fetch,
    });
    expect(resBad.status).toBe("error");
  });

  it("never tests Navex with First Delivery's endpoint or key", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    const res = await probeConnector("navex", {
      env: { FIRST_DELIVERY_API_KEY: "fd-key", FIRST_DELIVERY_API_URL: "https://fd.example/etat" },
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res.status).toBe("not_configured");
    expect(fetcher).not.toHaveBeenCalled();

    const res2 = await probeConnector("navex", {
      env: {
        NAVEX_API_URL: "https://navex.example/status",
        NAVEX_API_KEY: "nx-key",
        FIRST_DELIVERY_API_KEY: "fd-key",
      },
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res2.status).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://navex.example/status");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer nx-key");
  });
});
