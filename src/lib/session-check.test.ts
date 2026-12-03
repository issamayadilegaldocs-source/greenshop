import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { sessionCheck } from "./session-check";

describe("access checks run once per session, not on every click", () => {
  it("reuses the answer for the same token and asks again for a new one", async () => {
    const client = new QueryClient();
    const load = vi.fn(async () => "ok");
    await sessionCheck(client, "access", "token-a", load);
    await sessionCheck(client, "access", "token-a", load);
    expect(load).toHaveBeenCalledTimes(1);
    // MFA verification or a new sign-in issues another token.
    await sessionCheck(client, "access", "token-b", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("never remembers a refusal", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const load = vi.fn().mockRejectedValueOnce(new Error("refused")).mockResolvedValue("ok");
    await expect(sessionCheck(client, "access", "t", load)).rejects.toThrow("refused");
    await expect(sessionCheck(client, "access", "t", load)).resolves.toBe("ok");
  });
});
