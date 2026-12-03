// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scrubErrorMessage } from "./error-log.server";

describe("scrubErrorMessage", () => {
  it("removes e-mails, phone numbers and keys", () => {
    const out = scrubErrorMessage(
      new Error("echec pour a.b@mail.tn tel +216 20 111 222 cle sk-abcdefgh12345678"),
    );
    expect(out).toBe("Error: echec pour [email] tel [numéro] cle [secret]");
  });
});
