// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; op: string; args: unknown[] };
const calls: Call[] = [];
let gateway: Record<string, unknown> | null = null;
let provider: Record<string, unknown> | null = null;

function builder(table: string) {
  const b: Record<string, unknown> = {};
  const rec =
    (op: string) =>
    (...args: unknown[]) => {
      calls.push({ table, op, args });
      return b;
    };
  for (const op of ["update", "insert", "eq", "neq", "not", "select"]) b[op] = rec(op);
  const result = () =>
    table === "payment_gateway_settings" ? gateway : table === "orders" ? { total: 100 } : provider;
  b["single"] = () => Promise.resolve({ data: result() });
  b["maybeSingle"] = () => Promise.resolve({ data: result() });
  b["then"] = (res: (v: unknown) => unknown) => Promise.resolve({ data: null }).then(res);
  return b;
}
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: builder }) }));

import { Route as PaymentRoute } from "./payment-webhook";
import { Route as CarrierRoute } from "./carrier-webhook";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const post = (route: unknown, body: unknown, headers: Record<string, string>) =>
  (route as { options: { server: { handlers: { POST: Handler } } } }).options.server.handlers.POST({
    request: new Request("http://x/api", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  });

beforeEach(() => {
  calls.length = 0;
  process.env["VITE_SUPABASE_URL"] = "http://sb";
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "svc";
  gateway = { is_enabled: true, webhook_secret: "s3cret" };
  provider = { id: "p1", webhook_secret: "carrier-s" };
});

describe("payment-webhook", () => {
  const body = { provider: "konnect", order_reference: "WS2611-000001", status: "paid" };

  it("rejects a wrong secret and never touches orders", async () => {
    const res = await post(PaymentRoute, body, { "x-webhook-secret": "nope" });
    expect(res.status).toBe(401);
    expect(calls.some((c) => c.table === "orders")).toBe(false);
  });

  it("rejects when gateway disabled", async () => {
    gateway = { is_enabled: false, webhook_secret: "s3cret" };
    const res = await post(PaymentRoute, body, { "x-webhook-secret": "s3cret" });
    expect(res.status).toBe(401);
  });

  it("never settles Flouci from the shared-secret path: only its signed webhook can", async () => {
    const res = await post(
      PaymentRoute,
      { ...body, provider: "flouci" },
      { "x-webhook-secret": "s3cret" },
    );
    expect(res.status).toBe(400);
    expect(calls.some((c) => c.table === "orders")).toBe(false);
  });

  it("rejects unknown provider / missing reference", async () => {
    expect((await post(PaymentRoute, { ...body, provider: "evil" }, {})).status).toBe(400);
    expect((await post(PaymentRoute, { ...body, order_reference: "" }, {})).status).toBe(400);
  });

  it("marks paid once, guarded against already-paid and cancelled orders", async () => {
    const res = await post(PaymentRoute, body, { "x-webhook-secret": "s3cret" });
    expect(res.status).toBe(200);
    const ops = calls.filter((c) => c.table === "orders");
    expect(ops.find((c) => c.op === "update")?.args[0]).toMatchObject({ payment_status: "paid" });
    expect(ops.find((c) => c.op === "neq")?.args).toEqual(["payment_status", "paid"]);
    expect(ops.find((c) => c.op === "not")?.args).toEqual(["status", "in", "(cancelled,returned)"]);
  });

  it("rejects a paid callback whose amount differs from the order total", async () => {
    const res = await post(PaymentRoute, { ...body, amount: 1 }, { "x-webhook-secret": "s3cret" });
    expect(res.status).toBe(409);
    expect(calls.some((c) => c.table === "orders" && c.op === "update")).toBe(false);
    const ok = await post(
      PaymentRoute,
      { ...body, amount: "100.000" },
      { "x-webhook-secret": "s3cret" },
    );
    expect(ok.status).toBe(200);
    expect(calls.some((c) => c.table === "orders" && c.op === "update")).toBe(true);
  });

  it("ignores non-success statuses", async () => {
    await post(PaymentRoute, { ...body, status: "failed" }, { "x-webhook-secret": "s3cret" });
    expect(calls.some((c) => c.table === "orders")).toBe(false);
  });
});

describe("carrier-webhook", () => {
  const body = { provider_code: "aramex", tracking_number: "T1", status: "delivered" };

  it("rejects invalid status", async () => {
    expect((await post(CarrierRoute, { ...body, status: "hacked" }, {})).status).toBe(400);
  });

  it("logs but rejects a wrong secret, no shipment update", async () => {
    const res = await post(CarrierRoute, body, { "x-carrier-secret": "bad" });
    expect(res.status).toBe(401);
    expect(calls.some((c) => c.table === "carrier_webhook_logs" && c.op === "insert")).toBe(true);
    expect(calls.some((c) => c.table === "delivery_shipments")).toBe(false);
  });

  it("updates the shipment with the right secret", async () => {
    const res = await post(CarrierRoute, body, { "x-carrier-secret": "carrier-s" });
    expect(res.status).toBe(200);
    expect(calls.find((c) => c.table === "delivery_shipments" && c.op === "update")).toBeTruthy();
    // a carrier may only touch its own shipments
    expect(
      calls.some(
        (c) =>
          c.table === "delivery_shipments" &&
          c.op === "eq" &&
          c.args[0] === "provider_id" &&
          c.args[1] === "p1",
      ),
    ).toBe(true);
  });
});

describe("cron daily-ops", () => {
  type H = Record<"GET" | "POST", Handler>;
  const h = async () =>
    (
      (await import("./cron/daily-ops")).Route as unknown as {
        options: { server: { handlers: H } };
      }
    ).options.server.handlers;
  const get = async (auth?: string) =>
    (await h()).GET({
      request: new Request("http://x/api/cron/daily-ops", {
        headers: auth ? { authorization: auth } : {},
      }),
    });

  it("GET without auth is rejected with 401 when CRON_SECRET is configured", async () => {
    process.env["CRON_SECRET"] = "cron-s";
    expect((await get()).status).toBe(401);
  });

  it("GET with a wrong bearer is rejected (Vercel Cron path)", async () => {
    process.env["CRON_SECRET"] = "cron-s";
    expect((await get("Bearer nope")).status).toBe(401);
  });

  it("refuses to run when CRON_SECRET is not configured", async () => {
    delete process.env["CRON_SECRET"];
    expect((await get("Bearer anything")).status).toBe(503);
  });
});
