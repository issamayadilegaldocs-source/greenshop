import { afterEach, describe, expect, it, vi } from "vitest";
import { sendSms } from "./sms.server";
import { sendWhatsapp } from "../whatsapp/whatsapp.server";

describe("staging simulation for SMS and WhatsApp", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  function configure() {
    process.env["SMS_PROVIDER"] = "generic";
    process.env["SMS_API_URL"] = "https://sms.example/send";
    process.env["SMS_API_KEY"] = "k";
    process.env["WHATSAPP_TOKEN"] = "t";
    process.env["WHATSAPP_PHONE_NUMBER_ID"] = "123";
  }

  it("never calls the network in staging", async () => {
    configure();
    process.env["APP_ENV"] = "staging";
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    const sms = await sendSms(
      { to: "20123456", text: "code 123456" },
      null,
      fetcher as unknown as typeof fetch,
    );
    const wa = await sendWhatsapp(
      { to: "20123456", text: "Bonjour" },
      fetcher as unknown as typeof fetch,
    );
    expect(sms).toMatchObject({ sent: false, simulated: true, reason: "staging_simulation_mode" });
    expect(wa).toMatchObject({ sent: false, simulated: true, reason: "staging_simulation_mode" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends normally outside staging", async () => {
    configure();
    delete process.env["APP_ENV"];
    delete process.env["VITE_APP_ENV"];
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    const sms = await sendSms(
      { to: "20123456", text: "code 123456" },
      null,
      fetcher as unknown as typeof fetch,
    );
    const wa = await sendWhatsapp(
      { to: "20123456", text: "Bonjour" },
      fetcher as unknown as typeof fetch,
    );
    expect(sms.sent).toBe(true);
    expect(wa.sent).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
