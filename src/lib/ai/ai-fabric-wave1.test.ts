// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  buildUnderstoodSummary,
  isCloseTypo,
  parseSmartSearchQuery,
  scoreCatalogItem,
} from "./tunisian-search";
import {
  matchTunisianCity,
  parseOrderMessageLocally,
  type PasteOrderCatalogVariant,
} from "./paste-order.server";
import { evaluateProductQuality } from "./product-coach";
import {
  estimateImageCostUsd,
  estimateTextCostUsd,
  sanitizeUntrustedPromptData,
} from "./runtime.server";

describe("AI Fabric Wave 1 — Tunisian Search Intelligence", () => {
  it("understands Derja/Arabizi synonyms, budget, promo, and size", () => {
    const intent = parseSmartSearchQuery("nhab sabbat noir taille 42 moins de 150dt promo");
    expect(intent.maxPrice).toBe(150);
    expect(intent.onSale).toBe(true);
    expect(intent.sizeHint).toBe("42");
    expect(intent.colorHints).toContain("noir");
    expect(intent.expandedTerms).toContain("basket");
    expect(intent.expandedTerms).toContain("chaussure");
    expect(intent.matchedSynonyms.some((m) => m.to === "chaussures")).toBe(true);

    const summary = buildUnderstoodSummary(intent);
    expect(summary.fr).toContain("≤ 150 DT");
    expect(summary.fr).toContain("En promotion");
  });

  it("understands Arabic search queries & tolerates French typos", () => {
    const arIntent = parseSmartSearchQuery("سماعات أقل من 200 د.ت");
    expect(arIntent.isArabic).toBe(true);
    expect(arIntent.maxPrice).toBe(200);
    expect(arIntent.expandedTerms).toContain("ecouteur");
    expect(arIntent.expandedTerms).toContain("casque");

    expect(isCloseTypo("friteuze", "friteuse")).toBe(true);
    expect(isCloseTypo("casque", "chaussure")).toBe(false);
  });

  it("ranks matching catalog items above unrelated or over-budget products", () => {
    const intent = parseSmartSearchQuery("friteuze moins de 300 dt");
    const fryerScore = scoreCatalogItem(intent, {
      id: "1",
      name_fr: "Friteuse sans huile AirPure 4,5 L",
      name_ar: "قلاية هوائية بدون زيت",
      brand: "Maison Noura",
      price: 299,
      promo_price: 269,
      in_stock: true,
    });
    const espressoScore = scoreCatalogItem(intent, {
      id: "2",
      name_fr: "Machine espresso Barista",
      name_ar: "آلة قهوة",
      brand: "Maison Noura",
      price: 489,
      promo_price: null,
      in_stock: true,
    });
    expect(fryerScore).toBeGreaterThan(10);
    expect(fryerScore).toBeGreaterThan(espressoScore);
  });
});

describe("AI Fabric Wave 1 — Paste-to-Order WhatsApp/DM Parser", () => {
  const cities = ["Tunis", "Ariana", "Ben Arous", "Sousse", "Sfax", "Nabeul", "Médenine"];
  const catalog: PasteOrderCatalogVariant[] = [
    {
      id: "v-robe-m",
      sku: "MN-ROBE-M",
      productName: "Robe midi Jardin d'été",
      productNameAr: "فستان جاردان ميدي",
      variantLabel: "M / Fleuri",
      price: 149,
      promoPrice: 129,
      available: 4,
    },
    {
      id: "v-casque",
      sku: "MN-AUDIO-01",
      productName: "Casque sans fil Aura ANC",
      productNameAr: "سماعة رأس أورا",
      variantLabel: "Noir",
      price: 249,
      promoPrice: 219,
      available: 2,
    },
  ];

  it("maps Tunisian neighborhoods & delegations to official governorates", () => {
    expect(matchTunisianCity("livraison Sahloul", cities)).toBe("Sousse");
    expect(matchTunisianCity("La Marsa Rue du Parc", cities)).toBe("Tunis");
    expect(matchTunisianCity("Ennasr 2", cities)).toBe("Ariana");
    expect(matchTunisianCity("Djerba Midoun", cities)).toBe("Médenine");
  });

  it("extracts customer, normalized phone, city, address and matching variant from Derja/FR message", () => {
    const draft = parseOrderMessageLocally(
      "Salem\nAmira Ben Ali\nNhab robe jardin taille M\nAdresse: Rue 14 Janvier Sahloul\nTel: +216 22 456 789\nCode NOURA10",
      cities,
      catalog,
    );
    expect(draft.customerName).toBe("Amira Ben Ali");
    expect(draft.phone).toBe("22456789");
    expect(draft.city).toBe("Sousse");
    expect(draft.address).toContain("Rue 14 Janvier");
    expect(draft.promoCode).toBe("NOURA10");
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]?.variantId).toBe("v-robe-m");
  });

  it("matches explicit SKUs and caps quantity to available stock with warning", () => {
    const draft = parseOrderMessageLocally(
      "Client: Karim Trabelsi\n5x MN-AUDIO-01\nTunis 55112233",
      cities,
      catalog,
    );
    expect(draft.items[0]?.variantId).toBe("v-casque");
    expect(draft.items[0]?.qty).toBe(2);
    expect(draft.city).toBe("Tunis");
    expect(draft.phone).toBe("55112233");
  });
});

describe("AI Fabric Wave 1 — Product Quality & Margin Coach", () => {
  it("flags critical low margin, missing Arabic, and missing SEO with actionable quick fixes", () => {
    const report = evaluateProductQuality({
      nameFr: "Casque Bluetooth Pro",
      nameAr: "",
      categoryId: "cat-1",
      brand: "Maison Noura",
      descFr: "Casque audio léger et confortable.",
      descAr: "",
      seoTitleFr: "",
      seoTitleAr: "",
      seoDescFr: "",
      seoDescAr: "",
      weightGrams: null,
      imagesCount: 0,
      purchaseCostTnd: 90,
      variants: [{ price: 100, promoPrice: null, cost: 90, isActive: true }],
    });
    expect(report.margin.status).toBe("critical");
    expect(report.margin.marginPct).toBe(10);
    expect(report.grade).toBe("needs_work");
    expect(report.issues.some((i) => i.id === "margin_critical")).toBe(true);
    expect(report.issues.some((i) => i.quickFix === "complete_arabic")).toBe(true);
    expect(report.issues.some((i) => i.quickFix === "generate_seo")).toBe(true);
  });

  it("scores >= 90 with healthy margin when bilingual, SEO and photos are complete", () => {
    const longFr = Array.from({ length: 45 }, () => "qualite").join(" ");
    const longAr = Array.from({ length: 30 }, () => "جودة").join(" ");
    const report = evaluateProductQuality({
      nameFr: "Robe Midi Lin Naturel",
      nameAr: "فستان ميدي من الكتان الطبيعي",
      categoryId: "cat-1",
      brand: "Maison Noura",
      descFr: longFr,
      descAr: longAr,
      seoTitleFr: "Robe Midi Lin Naturel | Maison Noura",
      seoTitleAr: "فستان ميدي كتان | دار نورة",
      seoDescFr: "Découvrez notre robe midi en lin naturel livrée partout en Tunisie.",
      seoDescAr: "اكتشف فستان ميدي من الكتان مع توصيل لكل ولايات تونس.",
      weightGrams: 380,
      imagesCount: 3,
      purchaseCostTnd: 55,
      variants: [{ price: 149, promoPrice: 129, cost: 55, isActive: true }],
    });
    expect(report.margin.status).toBe("healthy");
    expect(report.score).toBe(100);
    expect(report.grade).toBe("excellent");
    expect(report.issues).toHaveLength(0);
  });
});

describe("AI Fabric Wave 1 — FinOps Cost Estimation & Prompt Hygiene", () => {
  it("estimates OpenAI token and image costs accurately", () => {
    expect(estimateTextCostUsd("gpt-4o-mini", 1000, 500)).toBe(0.0005);
    expect(estimateTextCostUsd("gpt-4.1-mini", 10_000, 2_000)).toBe(0.0072);
    expect(estimateImageCostUsd("gpt-image-1")).toBe(0.042);
    expect(estimateImageCostUsd("gpt-image-1-mini")).toBe(0.015);
  });

  it("strips control characters and truncates untrusted text safely", () => {
    expect(sanitizeUntrustedPromptData("Hello\u0000World\u0007!", 8)).toBe("Hello Wo");
  });
});
