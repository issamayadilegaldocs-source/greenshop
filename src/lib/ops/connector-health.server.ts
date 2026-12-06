/**
 * Lightweight per-connector health probes (8s timeout, zero hardcoded keys).
 * Reads credentials from server environment variables or database settings.
 */

export type ConnectorProbeResult = {
  code: string;
  status: "ok" | "error" | "not_configured";
  detail?: string;
  latencyMs?: number;
};

export type ConnectorProbeContext = {
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  dbConfig?: {
    openaiApiKey?: string | null;
    emailApiKey?: string | null;
    emailProvider?: string | null;
    whatsappToken?: string | null;
    whatsappPhoneId?: string | null;
    smsApiKey?: string | null;
    paymentProvider?: string | null;
    paymentEndpoint?: string | null;
    paymentApiKey?: string | null;
    carrierEndpoint?: string | null;
    carrierApiKey?: string | null;
  };
};

async function fetchWithTimeout(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetcher(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function probeConnector(
  code: string,
  ctx: ConnectorProbeContext = {},
): Promise<ConnectorProbeResult> {
  const env = ctx.env ?? (process.env as Record<string, string | undefined>);
  const fetcher = ctx.fetcher ?? fetch;
  const timeoutMs = ctx.timeoutMs ?? 8_000;
  const started = Date.now();

  const wrap = async (fn: () => Promise<ConnectorProbeResult>): Promise<ConnectorProbeResult> => {
    try {
      const res = await fn();
      return { ...res, latencyMs: Date.now() - started };
    } catch (err) {
      const isAbort =
        err instanceof Error && (err.name === "AbortError" || /abort|timeout/i.test(err.message));
      return {
        code,
        status: "error",
        detail: isAbort ? "timeout_8s" : err instanceof Error ? err.message : "network_error",
        latencyMs: Date.now() - started,
      };
    }
  };

  if (code === "openai") {
    const apiKey = (ctx.dbConfig?.openaiApiKey || env["OPENAI_API_KEY"] || "").trim();
    if (!apiKey) return { code, status: "not_configured", detail: "missing_openai_key" };
    return wrap(async () => {
      const res = await fetchWithTimeout(
        fetcher,
        "https://api.openai.com/v1/models",
        {
          method: "GET",
          headers: { Authorization: `Bearer ${apiKey}` },
        },
        timeoutMs,
      );
      return res.ok
        ? { code, status: "ok" }
        : { code, status: "error", detail: `http_${res.status}` };
    });
  }

  if (code === "email") {
    const resendKey = (
      ctx.dbConfig?.emailProvider === "resend" ? ctx.dbConfig?.emailApiKey : env["RESEND_API_KEY"]
    )?.trim();
    const brevoKey = (
      ctx.dbConfig?.emailProvider === "brevo" ? ctx.dbConfig?.emailApiKey : env["BREVO_API_KEY"]
    )?.trim();
    if (!resendKey && !brevoKey) {
      return { code, status: "not_configured", detail: "missing_email_api_key" };
    }
    return wrap(async () => {
      if (resendKey) {
        const res = await fetchWithTimeout(
          fetcher,
          "https://api.resend.com/domains",
          { method: "GET", headers: { Authorization: `Bearer ${resendKey}` } },
          timeoutMs,
        );
        return res.ok
          ? { code, status: "ok" }
          : { code, status: "error", detail: `resend_http_${res.status}` };
      }
      const res = await fetchWithTimeout(
        fetcher,
        "https://api.brevo.com/v3/account",
        { method: "GET", headers: { "api-key": brevoKey! } },
        timeoutMs,
      );
      return res.ok
        ? { code, status: "ok" }
        : { code, status: "error", detail: `brevo_http_${res.status}` };
    });
  }

  if (code === "sms_whatsapp") {
    const waToken = (ctx.dbConfig?.whatsappToken || env["WHATSAPP_ACCESS_TOKEN"] || "").trim();
    const waPhoneId = (ctx.dbConfig?.whatsappPhoneId || env["WHATSAPP_PHONE_NUMBER_ID"] || "").trim();
    const smsKey = (ctx.dbConfig?.smsApiKey || env["SMS_API_KEY"] || "").trim();
    if (!waToken && !smsKey) {
      return { code, status: "not_configured", detail: "missing_messaging_credentials" };
    }
    return wrap(async () => {
      if (waToken && waPhoneId) {
        const res = await fetchWithTimeout(
          fetcher,
          `https://graph.facebook.com/v20.0/${encodeURIComponent(waPhoneId)}?fields=id,verified_name`,
          { method: "GET", headers: { Authorization: `Bearer ${waToken}` } },
          timeoutMs,
        );
        return res.ok
          ? { code, status: "ok" }
          : { code, status: "error", detail: `whatsapp_http_${res.status}` };
      }
      return { code, status: "ok", detail: "sms_key_present" };
    });
  }

  if (code === "online_payment" || code === "konnect" || code === "flouci" || code === "paymee") {
    const konnectKey = (env["KONNECT_API_KEY"] || ctx.dbConfig?.paymentApiKey || "").trim();
    const flouciToken = (env["FLOUCI_APP_TOKEN"] || "").trim();
    const paymeeKey = (env["PAYMEE_API_KEY"] || "").trim();
    const customUrl = (ctx.dbConfig?.paymentEndpoint || "").trim();

    if (!konnectKey && !flouciToken && !paymeeKey && !customUrl) {
      return { code, status: "not_configured", detail: "missing_payment_credentials" };
    }
    return wrap(async () => {
      const targetUrl =
        customUrl ||
        (konnectKey
          ? env["KONNECT_API_URL"] || "https://api.konnect.network/api/v2/payments/health"
          : flouciToken
            ? "https://developers.flouci.com/api/v2/generate_payment"
            : "https://app.paymee.tn/api/v2/payments/check");
      const headers: Record<string, string> = {};
      if (konnectKey) headers["x-api-key"] = konnectKey;
      if (paymeeKey) headers["Authorization"] = `Token ${paymeeKey}`;
      const res = await fetchWithTimeout(fetcher, targetUrl, { method: "HEAD", headers }, timeoutMs);
      // 2xx, 401/403/405 mean the gateway endpoint is reachable; 5xx means outage
      if (res.status >= 500) {
        return { code, status: "error", detail: `payment_http_${res.status}` };
      }
      return { code, status: "ok" };
    });
  }

  if (code === "aramex_tn" || code === "first_delivery" || code === "navex") {
    const aramexUser = (env["ARAMEX_USERNAME"] || "").trim();
    const carrierUrl = (
      ctx.dbConfig?.carrierEndpoint ||
      (code === "aramex_tn" ? env["ARAMEX_API_URL"] : undefined) ||
      (code === "first_delivery" ? env["FIRST_DELIVERY_API_URL"] : undefined) ||
      (code === "navex" ? env["NAVEX_API_URL"] : undefined) ||
      ""
    ).trim();
    const carrierKey = (
      ctx.dbConfig?.carrierApiKey ||
      aramexUser ||
      env["FIRST_DELIVERY_API_KEY"] ||
      env["NAVEX_API_KEY"] ||
      ""
    ).trim();

    if (!carrierUrl && !carrierKey) {
      return { code, status: "not_configured", detail: "missing_carrier_credentials" };
    }
    return wrap(async () => {
      const url =
        carrierUrl ||
        "https://ws.aramex.net/ShippingAPI.V2/Tracking/Service_1_0.svc/json/TrackShipments";
      const res = await fetchWithTimeout(fetcher, url, { method: "HEAD" }, timeoutMs);
      if (res.status >= 500) {
        return { code, status: "error", detail: `carrier_http_${res.status}` };
      }
      return { code, status: "ok" };
    });
  }

  return { code, status: "not_configured", detail: "unknown_connector" };
}
