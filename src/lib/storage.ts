import { supabase } from "@/integrations/supabase/client";
import { getAppConfig } from "@/lib/config-center";
import { fitWithin } from "@/lib/image-fit";
import { computeCenterCrop, type CropAspect } from "@/lib/image-transform";

const TEN_YEARS = 60 * 60 * 24 * 365 * 10;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const imageLimits = () => {
  const cfg = getAppConfig("storage.image_limits");
  const maxMb = Math.max(1, Number(cfg.max_mb) || 5);
  const maxSide = Math.max(200, Number(cfg.max_side_px) || 2000);
  return { maxMb, maxBytes: maxMb * 1024 * 1024, maxSide };
};

/**
 * Re-encode (and optionally center-crop) a photo in the browser: longest side ≤ 2000 px,
 * AVIF when the browser can encode it, otherwise WebP. Returns the original file when
 * re-encoding fails or does not make it smaller (unless a crop was explicitly requested).
 */
export async function optimizeImage(file: File, aspect: CropAspect = "original"): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const crop = computeCenterCrop(bitmap.width, bitmap.height, aspect);
    const { width, height } = fitWithin(crop.sw, crop.sh, imageLimits().maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
    bitmap.close();

    const encode = (type: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = await encode("image/avif", 0.6);
    if (!blob || blob.type !== "image/avif") blob = await encode("image/webp", 0.85);
    if (!blob) return file;
    if (aspect === "original" && blob.size >= file.size) return file;

    const ext = blob.type === "image/avif" ? "avif" : "webp";
    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.${ext}`, { type: blob.type });
  } catch {
    return file;
  }
}

/**
 * Upload an image to the catalog store and return a long-lived link.
 * The store is private (workspace policy), so we keep the path to re-sign later if needed.
 */
export async function uploadCatalogImage(
  file: File,
  folder: "categories" | "products" | "home",
  aspect: CropAspect = "original",
): Promise<{ path: string; url: string }> {
  if (!ALLOWED.includes(file.type)) throw new Error("Format accepté : JPG, PNG, WEBP ou AVIF.");
  const { maxMb, maxBytes } = imageLimits();
  if (file.size > maxBytes) throw new Error(`Image trop lourde (${maxMb} Mo maximum).`);
  const optimized = await optimizeImage(file, aspect);
  const ext =
    optimized.name
      .split(".")
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("catalog")
    .upload(path, optimized, { contentType: optimized.type, upsert: false });
  if (error) throw error;
  const { data, error: signError } = await supabase.storage
    .from("catalog")
    .createSignedUrl(path, TEN_YEARS);
  if (signError || !data) throw signError ?? new Error("Lien d'image indisponible");
  return { path, url: data.signedUrl };
}
