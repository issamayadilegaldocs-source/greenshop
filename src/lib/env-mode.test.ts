import { describe, expect, it } from "vitest";
import {
  assertSafeStagingTargetUrl,
  isStagingEnv,
  PRODUCTION_SUPABASE_REF,
  shouldSimulateExternalDispatch,
} from "./env-mode";

describe("env-mode staging guards (NF-01)", () => {
  it("detects staging via APP_ENV or VITE_APP_ENV and enables simulation mode", () => {
    expect(isStagingEnv({ APP_ENV: "staging" })).toBe(true);
    expect(isStagingEnv({ VITE_APP_ENV: "staging" })).toBe(true);
    expect(shouldSimulateExternalDispatch({ APP_ENV: "staging" })).toBe(true);
    expect(isStagingEnv({ APP_ENV: "production" })).toBe(false);
    expect(shouldSimulateExternalDispatch({})).toBe(false);
  });

  it("refuses any URL targeting production Supabase ref or production Vercel host", () => {
    expect(() =>
      assertSafeStagingTargetUrl(
        `postgresql://postgres:pw@db.${PRODUCTION_SUPABASE_REF}.supabase.co:5432/postgres`,
      ),
    ).toThrow(/refused_production_target/);
    expect(() => assertSafeStagingTargetUrl("https://greenshop-drab.vercel.app")).toThrow(
      /refused_production_target/,
    );
    expect(() =>
      assertSafeStagingTargetUrl(
        "postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres",
      ),
    ).not.toThrow();
    expect(() => assertSafeStagingTargetUrl("https://greenshop-staging.vercel.app")).not.toThrow();
  });
});
