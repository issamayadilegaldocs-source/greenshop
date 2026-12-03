// @vitest-environment node
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { settleFlouciPayment, startFlouciPayment, validFlouciSignature } from "./flouci.server";

type Call = { table: string; op: string; args: unknown[] };
const calls: Call[] = [];
let gateway: Record<string, unknown> | null;
let order: Record<string, unknown> | null;

function from(table: string) {
  const b: Record<string, unknown> = {};
  for (const op of ["select", "update", "insert", "eq", "neq", "not"]) {
    b[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      return b;
    };
  }
  b["maybeSingle"] = () =>
    Promise.resolve({ data: table === "payment_gateway_settings" ? gateway : order });
  b["then"] = (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res);
  return b;
}
const db = { from };

const fetchMock = vi.fn();
const reply = (body: unknown, ok = true) => ({ ok, json: () => Promise.resolve(body) });
const verified = (over: Record<string, unknown> = {}) =>
  reply({
    success: true,
    result: { status: "SUCCESS", amount: 205100, developer_tracking_id: "WS-1", ...over },
  });
const updated = () => calls.some((c) => c.table === "orders" && c.op === "update");

beforeEach(() => {
  calls.length = 0;
  gateway = { is_enabled: true, merchant_or_wallet_id: "pub", api_key: "priv" };
  order = { total: 205.1, payment_method: "flouci" };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("startFlouciPayment", () => {
  it("sends the amount in millimes with the order reference and returns the link", async () => {
    fetchMock.mockResolvedValue(
      reply({ result: { success: true, link: "https://checkout.flouci.com/x", payment_id: "p" } }),
    );
    const url = await startFlouciPayment(db, { reference: "WS-1", total: 205.1 });
    expect(url).toBe("https://checkout.flouci.com/x");
    const [endpoint, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(endpoint).toBe("https://developers.flouci.com/api/v2/generate_payment");
    expect(init.headers).toMatchObject({ Authorization: "Bearer pub:priv" });
    expect(JSON.parse(String(init.body))).toMatchObject({
      amount: "205100",
      developer_tracking_id: "WS-1",
      webhook_version: 2,
    });
  });

  it("returns null, without throwing, when disabled or when Flouci fails", async () => {
    gateway = { is_enabled: false, merchant_or_wallet_id: "pub", api_key: "priv" };
    expect(await startFlouciPayment(db, { reference: "WS-1", total: 10 })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    gateway = { is_enabled: true, merchant_or_wallet_id: "pub", api_key: "priv" };
    fetchMock.mockRejectedValue(new Error("network"));
    expect(await startFlouciPayment(db, { reference: "WS-1", total: 10 })).toBeNull();
  });
});

describe("settleFlouciPayment", () => {
  it("marks the order paid only after Flouci confirms the exact amount", async () => {
    fetchMock.mockResolvedValue(verified());
    expect(await settleFlouciPayment(db, "pay_1")).toBe("paid");
    expect(calls.find((c) => c.op === "neq")?.args).toEqual(["payment_status", "paid"]);
    expect(updated()).toBe(true);
  });

  it("accepts the amount sent back as a string", async () => {
    fetchMock.mockResolvedValue(verified({ amount: "205100" }));
    expect(await settleFlouciPayment(db, "pay_1")).toBe("paid");
  });

  it.each([
    ["wrong amount", verified({ amount: 1000 })],
    ["pending", verified({ status: "PENDING" })],
    ["no tracking id", verified({ developer_tracking_id: null })],
  ])("refuses: %s", async (_name, response) => {
    fetchMock.mockResolvedValue(response);
    expect(await settleFlouciPayment(db, "pay_1")).toBe("rejected");
    expect(updated()).toBe(false);
  });

  it("refuses a payment for an order that did not choose Flouci", async () => {
    order = { total: 205.1, payment_method: "cod" };
    fetchMock.mockResolvedValue(verified());
    expect(await settleFlouciPayment(db, "pay_1")).toBe("rejected");
    expect(updated()).toBe(false);
  });

  it("throws when Flouci cannot be reached, so the webhook is retried", async () => {
    fetchMock.mockResolvedValue(reply({}, false));
    await expect(settleFlouciPayment(db, "pay_1")).rejects.toThrow();
  });
});

describe("validFlouciSignature", () => {
  const raw = '{"payment_id":"pay_1"}';
  const now = 1_800_000_000;
  const sign = (t: number, key = "priv") =>
    `t=${t},v1=${createHmac("sha256", key).update(`${t}.${raw}`).digest("hex")}`;

  it("accepts a fresh signature and rejects a wrong key, a stale one or garbage", () => {
    expect(validFlouciSignature(sign(now), raw, "priv", now)).toBe(true);
    const upper = sign(now).replace(/v1=.*/, (v) => `v1=${v.slice(3).toUpperCase()}`);
    expect(validFlouciSignature(upper, raw, "priv", now)).toBe(true);
    expect(validFlouciSignature(sign(now, "other"), raw, "priv", now)).toBe(false);
    expect(validFlouciSignature(sign(now - 3600), raw, "priv", now)).toBe(false);
    expect(validFlouciSignature("nonsense", raw, "priv", now)).toBe(false);
  });
});
