import { shouldSimulateExternalDispatch } from "@/lib/env-mode";
import { randomInt } from "node:crypto";
import { serviceClient } from "../notifications/outbox.server";
import { sendSms } from "./sms.server";

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** 6-digit code from the OS CSPRNG (never Math.random). */
export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Stores the hashed code (service role) and texts it. The plain code never touches the database. */
export async function issuePhoneOtp(phone: string): Promise<{ sent: boolean; simulated: boolean }> {
  const admin = serviceClient();
  if (!admin) throw new Error("otp_unavailable");
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const code = generateOtpCode();
  const { error } = await rpc("otp_issue", { _phone: phone, _code: code });
  if (error) throw new Error(error.message);
  const { data: settings } = await admin
    .from("store_settings")
    .select("store_name, sms_provider" as never)
    .maybeSingle();
  const s = (settings ?? {}) as { store_name?: string; sms_provider?: string };
  if (shouldSimulateExternalDispatch()) {
    // Staging only: the SMS is simulated, so the code is shown in the server logs for testers.
    console.info(`[staging] OTP ${phone}: ${code}`);
  }
  const res = await sendSms(
    { to: phone, text: `${s.store_name || "Maison Noura"}: code ${code} (valable 5 min)` },
    s.sms_provider,
  );
  return { sent: res.sent, simulated: !res.sent };
}
