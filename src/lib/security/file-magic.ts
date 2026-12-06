/**
 * NF-10: Strict binary magic-byte validator for uploaded images and PDFs.
 * Prevents extension/MIME spoofing (e.g. HTML/JS or executables renamed to .jpg).
 */
export type AllowedMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export function detectFileMagicMime(bytes: Uint8Array): AllowedMime | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }
  return null;
}

export function validateUploadedBinary(
  bytes: Uint8Array,
  declaredMime: string,
  maxBytes = 10 * 1024 * 1024,
): { ok: true; mime: AllowedMime } | { ok: false; reason: string } {
  if (bytes.length === 0) return { ok: false, reason: "empty_file" };
  if (bytes.length > maxBytes) return { ok: false, reason: "file_too_large" };
  const detected = detectFileMagicMime(bytes);
  if (!detected) return { ok: false, reason: "unsupported_or_spoofed_binary" };
  const norm = declaredMime.toLowerCase().trim();
  if (norm && norm !== detected && !(norm === "image/jpg" && detected === "image/jpeg")) {
    return { ok: false, reason: "mime_mismatch" };
  }
  return { ok: true, mime: detected };
}
