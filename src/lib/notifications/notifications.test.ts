// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendSms, toE164Tunisia, resolveSmsProvider } from "../sms/sms.server";
import { generateOtpCode } from "../sms/otp.server";
import { sendWhatsapp } from "../whatsapp/whatsapp.server";
import { renderBilingual, renderSms, renderTemplate, type RenderCtx } from "./render";

const ctx: RenderCtx = {
  storeName: "Boutique",
  supportPhone: "+216 20 000 000",
  siteUrl: "https://shop.example/",
  reference: "WS2611-000123",
  customerName: "Amira",
  totalTnd: 123.5,
  paymentMethod: "cod",
};

const json = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as unknown as Response;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("toE164Tunisia", () => {
  it("normalises common Tunisian formats", () => {
    expect(toE164Tunisia("20 123 456")).toBe("+21620123456");
    expect(toE164Tunisia("+216 98-123-456")).toBe("+21698123456");
    expect(toE164Tunisia("0021655123456")).toBe("+21655123456");
  });
  it("rejects invalid numbers", () => {
    expect(toE164Tunisia("123")).toBeNull();
    expect(toE164Tunisia("+33612345678")).toBeNull();
    expect(toE164Tunisia("10123456")).toBeNull();
  });
});

describe("sendSms", () => {
  it("defaults to log mode and sends nothing", async () => {
    const f = vi.fn();
    const r = await sendSms({ to: "20123456", text: "x" }, undefined, f as never);
    expect(r).toMatchObject({ sent: false, simulated: true, provider: "log" });
    expect(f).not.toHaveBeenCalled();
  });

  it("env SMS_PROVIDER wins over the store setting", () => {
    vi.stubEnv("SMS_PROVIDER", "twilio");
    expect(resolveSmsProvider("log")).toBe("twilio");
  });

  it("twilio: posts form data with basic auth and returns the sid", async () => {
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC1");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "tok");
    vi.stubEnv("TWILIO_FROM", "+15550001111");
    const f = vi.fn().mockResolvedValue(json({ sid: "SM9" }));
    const r = await sendSms({ to: "20123456", text: "Code 123456" }, "twilio", f as never);
    expect(r).toEqual({ sent: true, provider: "twilio", id: "SM9" });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/Accounts/AC1/Messages.json");
    expect((init.headers as Record<string, string>)["Authorization"]).toMatch(/^Basic /);
    expect(String(init.body)).toContain("To=%2B21620123456");
  });

  it("twilio without credentials is simulated, not an error", async () => {
    const r = await sendSms({ to: "20123456", text: "x" }, "twilio", vi.fn() as never);
    expect(r).toMatchObject({ sent: false, simulated: true });
  });

  it("a gateway error throws so the outbox can retry", async () => {
    vi.stubEnv("SMS_API_URL", "https://sms.example/send");
    const f = vi.fn().mockResolvedValue(json({}, false, 502));
    await expect(sendSms({ to: "20123456", text: "x" }, "generic", f as never)).rejects.toThrow(
      "sms_gateway_502",
    );
  });

  it("refuses an invalid recipient", async () => {
    await expect(sendSms({ to: "abc", text: "x" })).rejects.toThrow("invalid_sms_recipient");
  });
});

describe("generateOtpCode", () => {
  it("is always 6 digits", () => {
    for (let i = 0; i < 200; i += 1) expect(generateOtpCode()).toMatch(/^[0-9]{6}$/);
  });
});

describe("sendWhatsapp", () => {
  it("is simulated without credentials", async () => {
    const r = await sendWhatsapp({ to: "20123456", text: "x" }, vi.fn() as never);
    expect(r).toMatchObject({ sent: false, simulated: true });
  });

  it("uses the template when configured", async () => {
    vi.stubEnv("WHATSAPP_TOKEN", "t");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    vi.stubEnv("WHATSAPP_TEMPLATE_NAME", "order_update");
    const f = vi.fn().mockResolvedValue(json({ messages: [{ id: "wamid.1" }] }));
    const r = await sendWhatsapp({ to: "20123456", text: "Bonjour" }, f as never);
    expect(r).toEqual({ sent: true, id: "wamid.1" });
    const body = JSON.parse(String((f.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.type).toBe("template");
    expect(body.to).toBe("21620123456");
  });
});

describe("notification templates", () => {
  it("SMS mentions the reference, total and the right payment wording", () => {
    const cod = renderSms("order_created", ctx);
    expect(cod).toContain("WS2611-000123");
    expect(cod).toContain("123,500 DT");
    expect(cod).toContain("paiement a la livraison");
    expect(renderSms("order_created", { ...ctx, paymentMethod: "konnect" })).not.toContain(
      "livraison",
    );
    expect(cod).toContain("https://shop.example/track-order");
  });

  it("every status event renders French and Arabic for WhatsApp/e-mail", () => {
    for (const e of [
      "status_confirmed",
      "status_shipped",
      "status_delivered",
      "status_cancelled",
    ] as const) {
      const t = renderBilingual(e, ctx);
      expect(t).toContain("WS2611-000123");
      expect(t).toMatch(/[؀-ۿ]/);
    }
  });
});

describe("renderTemplate", () => {
  const tpl = {
    channel: "sms",
    subject_fr: "Commande {{ref}}",
    subject_ar: "طلب {{ref}}",
    body_fr: "{{name}}, {{total}} DT, {{payment}} : {{tracking}}",
    body_ar: "مرحبا {{name}}",
    is_active: true,
  };

  it("fills the variables and keeps SMS French only", () => {
    expect(renderTemplate(tpl, "sms", ctx)?.text).toBe(
      "Amira, 123,500 DT, paiement à la livraison : https://shop.example/track-order",
    );
    expect(renderTemplate({ ...tpl, channel: "whatsapp" }, "whatsapp", ctx)?.text).toContain(
      "مرحبا Amira",
    );
  });

  it("falls back when inactive, missing, on another channel or with an unknown variable", () => {
    expect(renderTemplate(undefined, "sms", ctx)).toBeNull();
    expect(renderTemplate({ ...tpl, is_active: false }, "sms", ctx)).toBeNull();
    expect(renderTemplate(tpl, "email", ctx)).toBeNull();
    expect(renderTemplate({ ...tpl, body_fr: "{{sku}}" }, "sms", ctx)).toBeNull();
  });
});
