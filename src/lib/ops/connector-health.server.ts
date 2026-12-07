/**
 * Lightweight authenticated per-connector health probes (8s timeout, zero hardcoded keys).
 * Reads credentials from server environment variables or database settings.
 *
 * Statuses:
 * - ok: 2xx (or 404 on authenticated dummy-id lookup endpoints that validate credentials first)
 * - auth_error: 401 / 403 — invalid/expired API key; counts as outage for degraded_mode
 * - error: 5xx, network failure, or 8s timeout
 * - not_configured: credentials missing — never treated as an outage
 */

export type ConnectorProbeResult = {
  code: string;
  status: "ok" | "auth_error" | "error" | "not_configured";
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

const ARAMEX_AUTH_ERROR =
  /authenticat|invalid\s*(user|account|credential|pin|password)|user\s*name|password|unauthori[sz]ed|ERR0?1\b/i;

/** Aramex returns HasErrors + Notifications in a 200 body; only credential errors mean auth_error. */
export function classifyAramexBody(code: string, body: string): ConnectorProbeResult {
  let parsed: { HasErrors?: boolean; Notifications?: Array<{ Code?: string; Message?: string }> };
  try {
    parsed = JSON.parse(body);
  } catch {
    return { code, status: "error", detail: "carrier_invalid_body" };
  }
  if (!parsed || typeof parsed !== "object") {
    return { code, status: "error", detail: "carrier_invalid_body" };
  }
  if (parsed.HasErrors) {
    const notes = Array.isArray(parsed.Notifications) ? parsed.Notifications : [];
    const isAuth = notes.some((n) =>
      ARAMEX_AUTH_ERROR.test(`${n?.Code ?? ""} ${n?.Message ?? ""}`),
    );
    if (isAuth) return { code, status: "auth_error", detail: "auth_error" };
  }
  // Credentials accepted (an unknown dummy shipment is expected and fine).
  return { code, status: "ok" };
}

function classifyAuthenticatedStatus(
  code: string,
  httpStatus: number,
  prefix: string,
  allow404DummyLookup = false,
): ConnectorProbeResult {
  if (httpStatus === 401 || httpStatus === 403) {
    return { code, status: "auth_error", detail: "auth_error" };
  }
  if ((httpStatus >= 200 && httpStatus < 300) || (allow404DummyLookup && httpStatus === 404)) {
    return { code, status: "ok" };
  }
  return { code, status: "error", detail: `${prefix}_http_${httpStatus}` };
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
      return classifyAuthenticatedStatus(code, res.status, "openai");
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
        return classifyAuthenticatedStatus(code, res.status, "resend");
      }
      const res = await fetchWithTimeout(
        fetcher,
        "https://api.brevo.com/v3/account",
        { method: "GET", headers: { "api-key": brevoKey! } },
        timeoutMs,
      );
      return classifyAuthenticatedStatus(code, res.status, "brevo");
    });
  }

  if (code === "sms_whatsapp") {
    const waToken = (ctx.dbConfig?.whatsappToken || env["WHATSAPP_ACCESS_TOKEN"] || "").trim();
    const waPhoneId = (
      ctx.dbConfig?.whatsappPhoneId ||
      env["WHATSAPP_PHONE_NUMBER_ID"] ||
      ""
    ).trim();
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
        return classifyAuthenticatedStatus(code, res.status, "whatsapp");
      }
      // Generic Tunisian SMS gateways (WinSMS / Tunisie SMS) do not expose a uniform balance endpoint.
      return { code, status: "ok", detail: "sms_key_present" };
    });
  }

  if (code === "online_payment" || code === "konnect" || code === "flouci" || code === "paymee") {
    const konnectKey = (env["KONNECT_API_KEY"] || ctx.dbConfig?.paymentApiKey || "").trim();
    const flouciToken = (env["FLOUCI_APP_TOKEN"] || "").trim();
    const flouciSecret = (env["FLOUCI_APP_SECRET"] || "").trim();
    const paymeeKey = (env["PAYMEE_API_KEY"] || "").trim();
    const customUrl = (ctx.dbConfig?.paymentEndpoint || "").trim();

    if (!konnectKey && !flouciToken && !paymeeKey && !customUrl) {
      return { code, status: "not_configured", detail: "missing_payment_credentials" };
    }
    return wrap(async () => {
      // Authenticated lightweight status/lookup call that validates API key first (401/403 => auth_error)
      const targetUrl =
        customUrl ||
        (konnectKey
          ? env["KONNECT_API_URL"] || "https://api.konnect.network/api/v2/payments/000000000000"
          : flouciToken
            ? "https://developers.flouci.com/api/verify_payment/000000000000"
            : "https://app.paymee.tn/api/v2/payments/000000000000/check");
      const headers: Record<string, string> = { Accept: "application/json" };
      if (konnectKey) headers["x-api-key"] = konnectKey;
      if (flouciToken) {
        headers["apppublic"] = flouciToken;
        if (flouciSecret) headers["appsecret"] = flouciSecret;
      }
      if (paymeeKey) headers["Authorization"] = `Token ${paymeeKey}`;
      const res = await fetchWithTimeout(fetcher, targetUrl, { method: "GET", headers }, timeoutMs);
      return classifyAuthenticatedStatus(code, res.status, "payment", true);
    });
  }

  if (code === "aramex_tn") {
    const aramexUser = (env["ARAMEX_USERNAME"] || "").trim();
    const aramexPass = (env["ARAMEX_PASSWORD"] || "").trim();
    if (!aramexUser || !aramexPass) {
      return { code, status: "not_configured", detail: "missing_carrier_credentials" };
    }
    const url = (
      ctx.dbConfig?.carrierEndpoint ||
      env["ARAMEX_API_URL"] ||
      "https://ws.aramex.net/ShippingAPI.V2/Tracking/Service_1_0.svc/json/TrackShipments"
    ).trim();
    return wrap(async () => {
      const res = await fetchWithTimeout(
        fetcher,
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            ClientInfo: {
              UserName: aramexUser,
              Password: aramexPass,
              Version: "v1.0",
              AccountNumber: env["ARAMEX_ACCOUNT_NUMBER"] || "",
              AccountPin: env["ARAMEX_ACCOUNT_PIN"] || "",
              AccountEntity: env["ARAMEX_ACCOUNT_ENTITY"] || "TUN",
              AccountCountryCode: env["ARAMEX_COUNTRY_CODE"] || "TN",
            },
            Shipments: ["0000000000"],
          }),
        },
        timeoutMs,
      );
      if (res.status < 200 || res.status >= 300) {
        return classifyAuthenticatedStatus(code, res.status, "carrier", true);
      }
      // Aramex answers HTTP 200 even when credentials are wrong: the error is in the body.
      return classifyAramexBody(code, await res.text());
    });
  }

  if (code === "first_delivery" || code === "navex") {
    // Each carrier uses only its own endpoint and key (never another carrier's).
    const prefix = code === "first_delivery" ? "FIRST_DELIVERY" : "NAVEX";
    const defaultUrl =
      code === "first_delivery" ? "https://api.firstdeliverygroup.com/api/v2/etat/0000000000" : "";
    const url = (ctx.dbConfig?.carrierEndpoint || env[`${prefix}_API_URL`] || defaultUrl).trim();
    const key = (ctx.dbConfig?.carrierApiKey || env[`${prefix}_API_KEY`] || "").trim();
    if (!url || !key) {
      return { code, status: "not_configured", detail: "missing_carrier_credentials" };
    }
    return wrap(async () => {
      const res = await fetchWithTimeout(
        fetcher,
        url,
        { method: "GET", headers: { Accept: "application/json", Authorization: `Bearer ${key}` } },
        timeoutMs,
      );
      return classifyAuthenticatedStatus(code, res.status, "carrier", true);
    });
  }

  return { code, status: "not_configured", detail: "unknown_connector" };
}
