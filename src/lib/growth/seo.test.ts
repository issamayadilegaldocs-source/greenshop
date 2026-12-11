import { describe, expect, it } from "vitest";
import {
  analyzeSeoScore,
  buildArticleJsonLd,
  buildHreflangLinks,
  searchLocale,
  buildProductJsonLd,
  canonicalUrl,
  localeAlternateUrl,
} from "./seo";

describe("growth SEO engine", () => {
  it("builds valid TND Product JSON-LD with promo price and availability", () => {
    const ld = buildProductJsonLd({
      name: "Casque sans fil Aura ANC",
      description: "Réduction de bruit active 40h.",
      sku: "AURA-01",
      slug: "casque-aura-anc",
      brand: "Maison Noura Audio",
      images: ["/demo/casque-audio.jpg"],
      priceTnd: 249,
      promoPriceTnd: 219,
      inStock: true,
      ratingAvg: 4.8,
      ratingCount: 12,
    });

    expect(ld["@type"]).toBe("Product");
    expect(ld.offers.priceCurrency).toBe("TND");
    expect(ld.offers.price).toBe("219.000");
    expect(ld.offers.availability).toBe("https://schema.org/InStock");
    expect(ld.aggregateRating?.reviewCount).toBe(12);
  });

  it("builds valid BlogPosting JSON-LD and canonical URL", () => {
    expect(canonicalUrl("/blog/guide-air-fryer")).toBe(
      "https://greenshop-drab.vercel.app/blog/guide-air-fryer",
    );
    const art = buildArticleJsonLd({
      title: "Guide Air Fryer Tunisie",
      description: "Comment choisir sa friteuse sans huile en Tunisie en 2026.",
      slug: "guide-air-fryer",
      publishedAt: "2026-11-20T10:00:00Z",
      keywords: ["air fryer tunisie", "cuisine saine"],
    });
    expect(art["@type"]).toBe("BlogPosting");
    expect(art.keywords).toContain("air fryer tunisie");
  });

  it("scores high-quality SEO articles at 100%", () => {
    const longText = Array.from({ length: 210 }, () => "tunisie").join(" ");
    const res = analyzeSeoScore({
      title: "Comment choisir sa machine espresso en Tunisie (Guide 2026)",
      metaDescription:
        "Découvrez tous nos conseils pour choisir une machine espresso compacte en Tunisie : pression 15 bars, entretien, prix en TND et paiement à la livraison.",
      slug: "choisir-machine-espresso-tunisie",
      content: longText,
      keywords: ["machine espresso tunisie", "café maison", "prix tnd"],
      coverImage: "/demo/machine-espresso.jpg",
    });
    expect(res.score).toBe(100);
    expect(res.readingMinutes).toBeGreaterThanOrEqual(2);
  });

  it("generates bidirectional FR/AR hreflang links and preserves query params (F-03)", () => {
    const links = buildHreflangLinks("/shop?c=mode");
    expect(links.find((l) => l.rel === "canonical")?.href).toBe(
      "https://greenshop-drab.vercel.app/shop?c=mode",
    );
    expect(links.find((l) => l.hrefLang === "fr-TN")?.href).toBe(
      "https://greenshop-drab.vercel.app/shop?c=mode",
    );
    expect(links.find((l) => l.hrefLang === "ar-TN")?.href).toBe(
      "https://greenshop-drab.vercel.app/shop?c=mode&lang=ar",
    );
    expect(links.find((l) => l.hrefLang === "x-default")?.href).toBe(
      "https://greenshop-drab.vercel.app/shop?c=mode",
    );
    expect(localeAlternateUrl("/product/robe?lang=ar", "fr")).toBe(
      "https://greenshop-drab.vercel.app/product/robe",
    );
  });

  it("makes the Arabic page its own canonical and reads ?lang from search or query string", () => {
    expect(searchLocale({ lang: "ar" })).toBe("ar");
    expect(searchLocale("?lang=ar&x=1")).toBe("ar");
    expect(searchLocale(undefined)).toBe("fr");
    const ar = buildHreflangLinks("/contact", { lang: "ar" });
    expect(ar.find((l) => l.rel === "canonical")?.href).toBe(
      "https://greenshop-drab.vercel.app/contact?lang=ar",
    );
    const fr = buildHreflangLinks("/contact", {});
    expect(fr.find((l) => l.rel === "canonical")?.href).toBe(
      "https://greenshop-drab.vercel.app/contact",
    );
  });
});
