import { describe, expect, it } from "vitest";
import {
  buildResponsiveSrcSet,
  buildTransformedImageUrl,
  computeCenterCrop,
} from "./image-transform";

describe("image crop & CDN transform helper (F-16, NF-18)", () => {
  it("keeps full dimensions when aspect is original", () => {
    expect(computeCenterCrop(1600, 900, "original")).toEqual({
      sx: 0,
      sy: 0,
      sw: 1600,
      sh: 900,
    });
  });

  it("center-crops landscape images to 1:1 square", () => {
    expect(computeCenterCrop(1600, 1000, "1:1")).toEqual({
      sx: 300,
      sy: 0,
      sw: 1000,
      sh: 1000,
    });
  });

  it("center-crops portrait images to 16:9 banner", () => {
    const crop = computeCenterCrop(1000, 1600, "16:9");
    expect(crop.sx).toBe(0);
    expect(crop.sw).toBe(1000);
    expect(crop.sh).toBe(563);
    expect(crop.sy).toBe(518);
  });

  it("passes URLs through unchanged when provider is none", () => {
    const url = "https://x.supabase.co/storage/v1/object/sign/catalog/a.webp?token=abc";
    expect(buildTransformedImageUrl(url, { width: 600 })).toBe(url);
    expect(buildResponsiveSrcSet(url)).toBeUndefined();
  });

  it("rewrites URLs for Supabase and Vercel CDN transforms", () => {
    const url = "https://x.supabase.co/storage/v1/object/sign/catalog/a.webp?token=abc";
    const sb = buildTransformedImageUrl(url, { width: 800, quality: 75, provider: "supabase" });
    expect(sb).toContain(
      "/storage/v1/render/image/sign/catalog/a.webp?token=abc&width=800&quality=75",
    );

    const vc = buildTransformedImageUrl(url, { width: 400, quality: 80, provider: "vercel" });
    expect(vc).toContain("/_vercel/image?url=");
    expect(vc).toContain("&w=400&q=80");

    const srcSet = buildResponsiveSrcSet(url, [400, 800], "vercel");
    expect(srcSet).toContain("400w");
    expect(srcSet).toContain("800w");
  });
});
