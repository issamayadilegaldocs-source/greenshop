// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { settleKonnectPayment, startKonnectPayment } from "./konnect.server";

type Call = { table: string; op: string };
const calls: Call[] = [];
let order: Record<string, unknown>;
let mode: string;

function from(table: string) {
  const b: Record<string, unknown> = {};
  for (const op of ["select", "update", "insert", "eq", "neq", "not"]) {
    b[op] = () => {
      calls.push({ table, op });
      return b;
    };
  }
  b["maybeSingle"] = () =>
    Promise.resolve({
      data:
        table === "payment_gateway_settings"
          ? { is_enabled: true, merchant_or_wallet_id: "wallet", api_key: "key", mode }
          : order,
    });
  b["then"] = (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res);
  return b;
}
const db = { from };
const fetchMock = vi.fn();
const reply = (body: unknown) => ({ ok: true, json: () => Promise.resolve(body) });
const details = (over: Record<string, unknown> = {}) =>
  reply({
    payment: { status: "completed", token: "TND", amount: 205100, orderId: "WS-1", ...over },
  });
const REF = "60889219a388f75c94a943ec";
const did = (table: string, op: string) => calls.some((c) => c.table === table && c.op === op);

beforeEach(() => {
  calls.length = 0;
  mode = "sandbox";
  order = { id: "o1", total: 205.1, status: "pending", payment_method: "konnect" };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("konnect", () => {
  it("opens a payment in millimes on the host that matches the mode", async () => {
    fetchMock.mockResolvedValue(reply({ payUrl: "https://pay", paymentRef: REF }));
    expect(await startKonnectPayment(db, { reference: "WS-1", total: 205.1 })).toBe("https://pay");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.sandbox.konnect.network/api/v2/payments/init-payment");
    expect(init.headers).toMatchObject({ "x-api-key": "key" });
    expect(JSON.parse(String(init.body))).toMatchObject({
      receiverWalletId: "wallet",
      amount: 205100,
      orderId: "WS-1",
    });
    mode = "live";
    await startKonnectPayment(db, { reference: "WS-1", total: 1 });
    expect(fetchMock.mock.calls[1]?.[0]).toContain("https://api.konnect.network/");
  });

  it("marks paid only what Konnect reports as completed for the exact amount", async () => {
    fetchMock.mockResolvedValue(details());
    expect(await settleKonnectPayment(db, REF)).toEqual({ result: "paid", reference: "WS-1" });
    expect(did("orders", "update")).toBe(true);
  });

  it.each([{ status: "pending" }, { amount: 1 }, { token: "EUR" }])("refuses %o", async (over) => {
    fetchMock.mockResolvedValue(details(over));
    expect((await settleKonnectPayment(db, REF)).result).toBe("rejected");
    expect(did("orders", "update")).toBe(false);
  });

  it("makes no outbound call for a malformed payment_ref", async () => {
    expect((await settleKonnectPayment(db, "../x")).result).toBe("rejected");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("journals money received on a cancelled order instead of marking it paid", async () => {
    order = { ...order, status: "cancelled" };
    fetchMock.mockResolvedValue(details());
    expect((await settleKonnectPayment(db, REF)).result).toBe("late");
    expect(did("audit_logs", "insert")).toBe(true);
    expect(did("orders", "update")).toBe(false);
  });
});
