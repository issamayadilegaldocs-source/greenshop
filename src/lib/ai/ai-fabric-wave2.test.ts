import { describe, expect, it } from "vitest";
import { buildLocalReviewDigest } from "./review-digest";
import { analyzeTunisianAddress, detectTunisianGovernorateFromText } from "./checkout-coach";
import { buildLocalOrderScript, evaluateEnhancedCodRisk } from "./cod-risk";
import {
  analyzeReviewPreModeration,
  buildLocalReturnCustomerMessage,
  buildLocalReviewBrandReply,
  classifyReturnReason,
} from "./returns-reviews";

describe("Wave 2 — Product Review Digest (Tier 0)", () => {
  it("returns null below the 3-review honesty threshold", () => {
    expect(buildLocalReviewDigest([])).toBeNull();
    expect(
      buildLocalReviewDigest([
        { rating: 5, comment: "Super qualité", is_verified: true },
        { rating: 4, comment: "Livraison rapide", is_verified: true },
      ]),
    ).toBeNull();
  });

  it("extracts FR/AR themes, verified counts, and sizing hints from >= 3 reviews", () => {
    const digest = buildLocalReviewDigest([
      {
        rating: 5,
        comment: "Qualité magnifique et tissu très doux, livraison rapide",
        is_verified: true,
      },
      {
        rating: 4,
        comment: "Attention ça taille un peu petit, prenez une taille au-dessus",
        is_verified: true,
      },
      { rating: 5, comment: "Très confortable et conforme aux photos", is_verified: false },
      { rating: 2, comment: "Un peu serré pour un M, taille petit", is_verified: true },
    ]);

    expect(digest).not.toBeNull();
    expect(digest!.reviewCount).toBe(4);
    expect(digest!.verifiedCount).toBe(3);
    expect(digest!.averageRating).toBe(4);
    expect(digest!.prosFr.length).toBeGreaterThan(0);
    expect(digest!.prosAr.length).toBeGreaterThan(0);
    expect(digest!.sizingHintFr).toContain("taille petit");
    expect(digest!.sizingHintAr).toBeTruthy();
  });
});

describe("Wave 2 — Tunisian Checkout Address Coach (Tier 0)", () => {
  it("detects governorate mismatch for known Tunisian delegations (FR & AR)", () => {
    const check = analyzeTunisianAddress({
      address: "Résidence El Yasmine, Sahloul 3, Apt 12",
      selectedCity: "Tunis",
      allowedCities: ["Tunis", "Sousse", "Sfax"],
    });
    expect(check.status).toBe("city_mismatch");
    expect(check.suggestedCity).toBe("Sousse");
    expect(check.matchedAlias?.toLowerCase()).toBe("sahloul");

    const arCheck = analyzeTunisianAddress({
      address: "شارع البيئة ساقية الزيت",
      selectedCity: "Tunis",
      allowedCities: ["Tunis", "Sfax"],
    });
    expect(arCheck.status).toBe("city_mismatch");
    expect(arCheck.suggestedCity).toBe("Sfax");
  });

  it("matches longest delegation alias first (Route Tunis -> Sfax before Tunis)", () => {
    const detected = detectTunisianGovernorateFromText("Km 5 Route Tunis immeuble 3");
    expect(detected?.governorate).toBe("Sfax");
  });

  it("flags vague or too-short addresses while passing complete ones and Click & Collect", () => {
    const vague = analyzeTunisianAddress({ address: "Centre ville", selectedCity: "Tunis" });
    expect(vague.status).toBe("too_vague");
    expect(vague.issues.length).toBeGreaterThan(0);

    const good = analyzeTunisianAddress({
      address: "14 Rue Ibn Khaldoun, El Menzah 6",
      selectedCity: "Tunis",
    });
    expect(good.status).toBe("ok");
    expect(good.issues).toHaveLength(0);

    const pickup = analyzeTunisianAddress({
      address: "Click & Collect — Showroom Lac 2",
      selectedCity: "Tunis",
    });
    expect(pickup.status).toBe("ok");
    expect(pickup.score).toBe(100);
  });
});

describe("Wave 2 — Enhanced COD Risk & Tunisian Confirmation Scripts", () => {
  it("penalizes city mismatch and high first-time COD ticket and recommends phone verification", () => {
    const risk = evaluateEnhancedCodRisk({
      deliveredCount: 0,
      cancelledCount: 0,
      returnedCount: 0,
      isBlacklisted: false,
      address: "Avenue Habib Bourguiba, Sahloul 2",
      city: "Tunis",
      totalTnd: 480,
      createdAt: "2026-06-01T02:30:00.000Z", // 03:30 Tunisia time
      paymentMethod: "cod",
    });

    expect(risk.score).toBeLessThan(45);
    expect(["high_risk", "caution"]).toContain(risk.tier);
    expect(risk.reasons.some((r) => r.fr.includes("Sousse"))).toBe(true);
    expect(risk.reasons.some((r) => r.fr.includes("480.000"))).toBe(true);
    expect(risk.recommendedActionFr).toContain("Sousse");
  });

  it("scores blocked numbers at 0 and loyal customers safely", () => {
    const blocked = evaluateEnhancedCodRisk({
      deliveredCount: 0,
      cancelledCount: 2,
      returnedCount: 1,
      isBlacklisted: true,
      blacklistLevel: "blocked",
      address: "10 Rue de la Liberté, La Marsa",
      city: "Tunis",
      totalTnd: 120,
    });
    expect(blocked.score).toBe(0);
    expect(blocked.tier).toBe("blocked");

    const loyal = evaluateEnhancedCodRisk({
      deliveredCount: 4,
      cancelledCount: 0,
      returnedCount: 0,
      isBlacklisted: false,
      address: "10 Rue de la Liberté, La Marsa",
      city: "Tunis",
      totalTnd: 320,
    });
    expect(loyal.tier).toBe("safe");
    expect(loyal.score).toBeGreaterThanOrEqual(90);
  });

  it("builds localized FR, AR, and Derja confirmation scripts with city clarification", () => {
    const derja = buildLocalOrderScript({
      storeName: "Maison Noura",
      reference: "MN-1042",
      customerName: "Amira Ben Ali",
      city: "Tunis",
      address: "Sahloul 3",
      totalTnd: 145,
      itemsSummary: "1× Robe Lin (M)",
      tone: "derja",
      channel: "whatsapp",
      addressNeedsClarification: true,
      suggestedCity: "Sousse",
    });
    expect(derja).toContain("Amira");
    expect(derja).toContain("MN-1042");
    expect(derja).toContain("Sousse");

    const arCall = buildLocalOrderScript({
      storeName: "Maison Noura",
      reference: "MN-1042",
      customerName: "أميرة",
      city: "سوسة",
      address: "سهلول 3",
      totalTnd: 145,
      itemsSummary: "1× فستان",
      tone: "ar",
      channel: "call",
      addressNeedsClarification: false,
    });
    expect(arCall).toContain("MN-1042");
    expect(arCall).toContain("نص المكالمة");
  });
});

describe("Wave 2 — Returns Triage & Reviews Pre-Moderation", () => {
  it("classifies return root causes accurately and suggests exchange for sizing", () => {
    const sizing = classifyReturnReason("Taille trop petite pour moi");
    expect(sizing.category).toBe("sizing");
    expect(sizing.recommendExchange).toBe(true);

    const damaged = classifyReturnReason("المنتج وصل تالف ومكسور");
    expect(damaged.category).toBe("damaged");

    const msg = buildLocalReturnCustomerMessage({
      storeName: "Maison Noura",
      customerName: "Sarra",
      returnReference: "RET-2026-01",
      orderReference: "MN-900",
      status: "requested",
      resolutionType: "refund",
      category: "sizing",
      locale: "fr",
    });
    expect(msg).toContain("échange rapide");
  });

  it("flags PII phone/email, external URLs, and extracts review sentiment/themes", () => {
    const risky = analyzeReviewPreModeration({
      rating: 1,
      comment: "Arnaque totale appelez moi au 98 123 456 ou visitez http://spam.com",
      is_verified: false,
    });
    expect(risky.riskLevel).toBe("flag");
    expect(risky.sentiment).toBe("negative");
    const codes = risky.flags.map((f) => f.code);
    expect(codes).toContain("pii_phone");
    expect(codes).toContain("external_url");
    expect(codes).toContain("profanity");

    const clean = analyzeReviewPreModeration({
      rating: 5,
      comment: "Excellente qualité du tissu et livraison très rapide à Sousse",
      is_verified: true,
    });
    expect(clean.riskLevel).toBe("clean");
    expect(clean.sentiment).toBe("positive");
    expect(clean.themes).toContain("quality");
    expect(clean.themes).toContain("delivery");

    const replyAr = buildLocalReviewBrandReply({
      storeName: "Maison Noura",
      authorName: "نور",
      productName: "حقيبة جلدية",
      rating: 5,
      locale: "ar",
    });
    expect(replyAr).toContain("نور");
    expect(replyAr).toContain("Maison Noura");
  });
});
