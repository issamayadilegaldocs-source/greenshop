/**
 * F-16 & NF-18: Pure image cropping geometry + CDN image transformation helper.
 * Supports aspect-ratio cropping before upload (AVIF/WebP) and optional CDN URL
 * rewriting (Supabase Image Transform / Vercel Image / custom proxy) when enabled.
 */

export type CropAspect = "original" | "1:1" | "4:3" | "3:4" | "16:9";

export const CROP_ASPECT_RATIOS: Record<Exclude<CropAspect, "original">, number> = {
  "1:1": 1,
  "4:3": 4 / 3,
  "3:4": 3 / 4,
  "16:9": 16 / 9,
};

export type CropRect = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
};

/** Computes a centered crop rectangle for a given source image and target aspect ratio. */
export function computeCenterCrop(
  srcWidth: number,
  srcHeight: number,
  aspect: CropAspect,
): CropRect {
  const w = Math.max(1, Math.round(srcWidth));
  const h = Math.max(1, Math.round(srcHeight));
  if (aspect === "original") {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }
  const targetRatio = CROP_ASPECT_RATIOS[aspect];
  const currentRatio = w / h;

  if (Math.abs(currentRatio - targetRatio) < 0.001) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }

  if (currentRatio > targetRatio) {
    // Source is wider than target: crop left/right
    const sw = Math.max(1, Math.round(h * targetRatio));
    const sx = Math.floor((w - sw) / 2);
    return { sx, sy: 0, sw, sh: h };
  }

  // Source is taller than target: crop top/bottom
  const sh = Math.max(1, Math.round(w / targetRatio));
  const sy = Math.floor((h - sh) / 2);
  return { sx: 0, sy, sw: w, sh };
}

export type ImageCdnProvider = "none" | "supabase" | "vercel";

/** Reads VITE_IMAGE_CDN_PROVIDER ("supabase" | "vercel" | "none", default "none"). */
export function getConfiguredImageCdnProvider(): ImageCdnProvider {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_IMAGE_CDN_PROVIDER"] as string | undefined)
      : undefined;
  if (raw === "supabase" || raw === "vercel") return raw;
  return "none";
}

export type TransformOptions = {
  width: number;
  quality?: number;
  provider?: ImageCdnProvider;
};

/**
 * Rewrites an image URL for CDN resizing/WebP-AVIF delivery when a transform provider
 * is configured. Defaults to pass-through ("none") so private signed URLs never break
 * on free plans without Image Transformations enabled.
 */
export function buildTransformedImageUrl(url: string, opts: TransformOptions): string {
  if (!url) return url;
  const provider = opts.provider ?? "none";
  const width = Math.max(64, Math.min(2400, Math.round(opts.width)));
  const quality = Math.max(30, Math.min(95, Math.round(opts.quality ?? 80)));

  if (provider === "none") return url;

  if (provider === "vercel") {
    return `/_vercel/image?url=${encodeURIComponent(url)}&w=${width}&q=${quality}`;
  }

  if (provider === "supabase" && url.includes("/storage/v1/object/")) {
    const transformed = url.replace("/storage/v1/object/", "/storage/v1/render/image/");
    const sep = transformed.includes("?") ? "&" : "?";
    return `${transformed}${sep}width=${width}&quality=${quality}&format=origin`;
  }

  return url;
}

/** Builds a responsive `srcSet` string for standard mobile/tablet/desktop breakpoints. */
export function buildResponsiveSrcSet(
  url: string,
  widths: readonly number[] = [400, 800, 1200],
  provider: ImageCdnProvider = "none",
  quality = 80,
): string | undefined {
  if (!url || provider === "none") return undefined;
  return widths
    .map((w) => `${buildTransformedImageUrl(url, { width: w, quality, provider })} ${w}w`)
    .join(", ");
}
