import { describe, expect, it } from "vitest";
import { validateUploadedBinary } from "./file-magic";

describe("NF-10: Strict binary magic-byte file upload validation", () => {
  it("accepts valid PNG, JPEG, WebP, and PDF headers", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(validateUploadedBinary(png, "image/png")).toEqual({ ok: true, mime: "image/png" });

    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(validateUploadedBinary(jpg, "image/jpeg")).toEqual({ ok: true, mime: "image/jpeg" });

    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(validateUploadedBinary(webp, "image/webp")).toEqual({ ok: true, mime: "image/webp" });

    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);
    expect(validateUploadedBinary(pdf, "application/pdf")).toEqual({
      ok: true,
      mime: "application/pdf",
    });
  });

  it("rejects spoofed HTML/script disguised as image/jpeg and MIME mismatches", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(validateUploadedBinary(html, "image/jpeg")).toEqual({
      ok: false,
      reason: "unsupported_or_spoofed_binary",
    });

    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);
    expect(validateUploadedBinary(pdf, "image/png")).toEqual({
      ok: false,
      reason: "mime_mismatch",
    });
  });
});
