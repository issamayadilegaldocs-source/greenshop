import { describe, expect, it } from "vitest";
import { computeAiRoiAndQualityMetrics } from "./ai-roi";
import { parseAutomationPromptLocal, simulateWorkflowActionStep } from "./automations-ai";
import { analyzeTunisianAddress } from "./checkout-coach";
import { evaluateEnhancedCodRisk } from "./cod-risk";
import { computeCrmNextBestAction } from "./crm-ai";
import { evaluateLandedCostMargins, verifyExtractedInvoiceMath } from "./erp-ai";
import { parseOrderMessageLocally } from "./paste-order.server";
import { computePosCrossSell, findPosOutOfStockAlternatives } from "./pos-reactive";
import { analyzeReviewPreModeration, classifyReturnReason } from "./returns-reviews";
import { estimateTextCostUsd, sanitizeUntrustedPromptData } from "./runtime.server";
import { buildSocialAbHooks, rankProductsForSocialPromotion } from "./social-recommendations";
import { parseSmartSearchQuery } from "./tunisian-search";

describe("AI Evaluation Suite (55+ Golden Cases — FR / AR / Derja / Anti-Hallucination / RBAC)", () => {
  // ---------------------------------------------------------------------------
  // 1. Multilingual Search Intent & Tunisian Derja / Arabizi (16 cases)
  // ---------------------------------------------------------------------------
  const SEARCH_CASES: {
    query: string;
    expectedExpanded?: string;
    maxPrice?: number | null;
    onSale?: boolean;
    sizeHint?: string | null;
  }[] = [
    {
      query: "sabbat noir taille 42 moins de 120 dt",
      expectedExpanded: "chaussure",
      maxPrice: 120,
      sizeHint: "42",
    },
    { query: "kabbout chté promo", expectedExpanded: "manteau", onSale: true },
    { query: "صباط كحل مقاس 41 أقل من 150 د.ت", expectedExpanded: "chaussure", maxPrice: 150 },
    { query: "سروال جينز رجالي", expectedExpanded: "pantalon" },
    { query: "maryoul coton blanc L", expectedExpanded: "t-shirt", sizeHint: "L" },
    { query: "kartaba cuir marron", expectedExpanded: "sac" },
    { query: "حقيبة يد جلدية", expectedExpanded: "sac" },
    { query: "chausure sport 90dt", expectedExpanded: "chaussure", maxPrice: 90 },
    { query: "robe lin beige taille M", sizeHint: "M" },
    { query: "chemise homme XL soldes", onSale: true, sizeHint: "XL" },
    { query: "سبادري أبيض", expectedExpanded: "basket" },
    { query: "manto beige moins de 250 tnd", expectedExpanded: "manteau", maxPrice: 250 },
    { query: "قفطان مناسبات", expectedExpanded: "robe" },
    { query: "lunette chamsia", expectedExpanded: "lunettes" },
    { query: "montre homme promo moins de 180 dt", maxPrice: 180, onSale: true },
    { query: "pull souf gris S", expectedExpanded: "pull", sizeHint: "S" },
    { query: "قميص رجالي أبيض L", expectedExpanded: "chemise", sizeHint: "L" },
    { query: "ceinture cuir noir moins de 60 dt", maxPrice: 60 },
    { query: "bague argent femme promo", onSale: true },
    { query: "ساعة يد رجالية تخفيض", onSale: true },
    { query: "sandale été beige 38", sizeHint: "38" },
    { query: "sac bandouliere moins de 140 tnd", maxPrice: 140 },
  ];

  it.each(SEARCH_CASES)(
    "Eval Search #$# — parses multilingual query '$query'",
    ({ query, expectedExpanded, maxPrice, onSale, sizeHint }) => {
      const intent = parseSmartSearchQuery(query);
      if (expectedExpanded) {
        expect(intent.expandedTerms).toContain(expectedExpanded);
      }
      if (maxPrice !== undefined) {
        expect(intent.maxPrice).toBe(maxPrice);
      }
      if (onSale !== undefined) {
        expect(intent.onSale).toBe(onSale);
      }
      if (sizeHint != null) {
        expect(intent.sizeHint?.toUpperCase()).toBe(sizeHint.toUpperCase());
      }
    },
  );

  // ---------------------------------------------------------------------------
  // 2. Tunisian Governorate & Address Consistency (10 cases)
  // ---------------------------------------------------------------------------
  const ADDRESS_CASES: {
    address: string;
    selectedCity: string;
    expectSuggestedCity: string | null;
    expectMismatch: boolean;
  }[] = [
    {
      address: "Rue du Lac Léman, Les Berges du Lac 1, imm Nour",
      selectedCity: "Tunis",
      expectSuggestedCity: null,
      expectMismatch: false,
    },
    {
      address: "Cité Ennasr 2 Avenue Hédi Nouira",
      selectedCity: "Tunis",
      expectSuggestedCity: "Ariana",
      expectMismatch: true,
    },
    {
      address: "Sahloul 4 près clinique Essalem",
      selectedCity: "Monastir",
      expectSuggestedCity: "Sousse",
      expectMismatch: true,
    },
    {
      address: "Route de Gremda km 4",
      selectedCity: "Sfax",
      expectSuggestedCity: null,
      expectMismatch: false,
    },
    {
      address: "La Marsa Plage rue Abdelhafidh",
      selectedCity: "Ariana",
      expectSuggestedCity: "Tunis",
      expectMismatch: true,
    },
    {
      address: "Hammamet Nord zone touristique",
      selectedCity: "Sousse",
      expectSuggestedCity: "Nabeul",
      expectMismatch: true,
    },
    {
      address: "Houmt Souk Djerba près marché",
      selectedCity: "Gabès",
      expectSuggestedCity: "Médenine",
      expectMismatch: true,
    },
    {
      address: "حي النصر 2 قرب المصحة",
      selectedCity: "Tunis",
      expectSuggestedCity: "Ariana",
      expectMismatch: true,
    },
    {
      address: "المرسى الشاطئ نهج الزهور",
      selectedCity: "Tunis",
      expectSuggestedCity: null,
      expectMismatch: false,
    },
    {
      address: "Boumhel Bassatine rue 14 janvier",
      selectedCity: "Tunis",
      expectSuggestedCity: "Ben Arous",
      expectMismatch: true,
    },
  ];

  it.each(ADDRESS_CASES)(
    "Eval Address #$# — '$address' with selected '$selectedCity'",
    ({ address, selectedCity, expectSuggestedCity, expectMismatch }) => {
      const check = analyzeTunisianAddress({ address, selectedCity });
      expect(Boolean(check.suggestedCity && check.suggestedCity !== selectedCity)).toBe(
        expectMismatch,
      );
      if (expectSuggestedCity) {
        expect(check.suggestedCity).toBe(expectSuggestedCity);
      }
    },
  );

  // ---------------------------------------------------------------------------
  // 3. Paste-to-Order Anti-Hallucination & Stock Cap (6 cases)
  // ---------------------------------------------------------------------------
  const CATALOG_FIXTURE = [
    {
      id: "var-robe-m",
      sku: "ROBE-LIN-M",
      productName: "Robe Lin Sahara",
      productNameAr: "فستان كتان صحارى",
      variantLabel: "M",
      price: 129,
      promoPrice: 99,
      available: 4,
    },
    {
      id: "var-sac-01",
      sku: "SAC-CUIR-01",
      productName: "Sac Cuir Médina",
      productNameAr: "حقيبة جلد المدينة",
      variantLabel: "Standard",
      price: 185,
      promoPrice: null,
      available: 0, // Out of stock!
    },
  ];
  const CITIES = ["Tunis", "Ariana", "Sousse", "Sfax", "Nabeul"];

  it("Eval Paste #1 — extracts Tunisian +216 phone, delegation->governorate, and matches in-stock SKU", () => {
    const draft = parseOrderMessageLocally(
      "Salem ena Meriem Ben Salah, tel +216 55 123 456, Sahloul 3 rue des Orangers, nheb 2 Robe Lin Sahara M",
      CITIES,
      CATALOG_FIXTURE,
    );
    expect(draft.phone).toBe("55123456");
    expect(draft.city).toBe("Sousse");
    expect(draft.items.some((i) => i.variantId === "var-robe-m")).toBe(true);
  });

  it("Eval Paste #2 — never adds out-of-stock variant silently; emits explicit stock warning", () => {
    const draft = parseOrderMessageLocally(
      "Bonjour Amir 22987654 La Marsa Tunis, 1 Sac Cuir Médina svp",
      CITIES,
      CATALOG_FIXTURE,
    );
    expect(draft.items.find((i) => i.variantId === "var-sac-01")).toBeUndefined();
    expect(draft.warnings.length).toBeGreaterThan(0);
  });

  it("Eval Paste #3 — never invents phone or items when absent from message", () => {
    const draft = parseOrderMessageLocally(
      "Bonjour je voudrais juste connaitre vos horaires",
      CITIES,
      CATALOG_FIXTURE,
    );
    expect(draft.phone).toBeNull();
    expect(draft.items).toHaveLength(0);
  });

  // ---------------------------------------------------------------------------
  // 4. COD Risk Scoring & Return / Review Triage (10 cases)
  // ---------------------------------------------------------------------------
  const RETURN_CASES: { reason: string; expected: string; exchange: boolean }[] = [
    { reason: "La taille M est trop petite aux épaules", expected: "sizing", exchange: true },
    { reason: "المقاس صغير جداً أريد تبديل", expected: "sizing", exchange: true },
    { reason: "Colis reçu cassé et déchiré", expected: "damaged", exchange: true },
    { reason: "المنتج وصل مكسور ومعطب", expected: "damaged", exchange: true },
    { reason: "Couleur différente de la photo", expected: "not_as_described", exchange: true },
    { reason: "Livreur en retard de 5 jours", expected: "delivery_issue", exchange: false },
    { reason: "J'ai changé d'avis finalement", expected: "changed_mind", exchange: false },
  ];

  it.each(RETURN_CASES)(
    "Eval Return #$# — classifies '$reason' as '$expected'",
    ({ reason, expected, exchange }) => {
      const res = classifyReturnReason(reason);
      expect(res.category).toBe(expected);
      expect(res.recommendExchange).toBe(exchange);
    },
  );

  it("Eval COD #1 — blocks blacklisted phone with score 0", () => {
    const res = evaluateEnhancedCodRisk({
      deliveredCount: 3,
      cancelledCount: 0,
      returnedCount: 0,
      isBlacklisted: true,
      blacklistLevel: "blocked",
      address: "Rue Liberté Tunis",
      city: "Tunis",
      totalTnd: 120,
    });
    expect(res.tier).toBe("blocked");
    expect(res.score).toBe(0);
  });

  it("Eval Review Moderation #1 — flags Tunisian phone PII and external spam URL", () => {
    const mod = analyzeReviewPreModeration({
      rating: 1,
      comment: "Appelez moi sur 98 765 432 ou allez sur www.fake-promo.tn arnaque",
      is_verified: false,
    });
    expect(mod.riskLevel).toBe("flag");
    const codes = mod.flags.map((f) => f.code);
    expect(codes).toContain("pii_phone");
    expect(codes).toContain("external_url");
    expect(codes).toContain("profanity");
  });

  it("Eval Prompt Hygiene #1 — strips ASCII control bytes and truncates untrusted text", () => {
    const dirty = `Hello\u0000\u0007World\u001F ${"x".repeat(500)}`;
    const clean = sanitizeUntrustedPromptData(dirty, 40);
    expect(clean).not.toContain("\u0000");
    expect(clean).not.toContain("\u001F");
    expect(clean.length).toBeLessThanOrEqual(40);
  });

  // ---------------------------------------------------------------------------
  // 5. RBAC Cost Isolation, POS < 50 ms, Automations NL & FinOps ROI (12 cases)
  // ---------------------------------------------------------------------------
  it("Eval RBAC #1 — Social Studio product recommendations never expose costTnd or negative-margin items", () => {
    const recs = rankProductsForSocialPromotion([
      {
        productId: "loss-leader",
        slug: "loss",
        nameFr: "Produit Marge Trop Faible",
        nameAr: null,
        priceTnd: 100,
        promoPriceTnd: null,
        costTnd: 92, // 8% margin -> must be excluded!
        availableStock: 30,
        sold30d: 10,
        daysSinceCreated: 5,
        hasImage: true,
      },
      {
        productId: "oos-winner",
        slug: "oos",
        nameFr: "Produit Rupture",
        nameAr: null,
        priceTnd: 120,
        promoPriceTnd: null,
        costTnd: 40,
        availableStock: 1, // < 3 stock -> must be excluded from ad spend!
        sold30d: 25,
        daysSinceCreated: 10,
        hasImage: true,
      },
      {
        productId: "healthy-star",
        slug: "star",
        nameFr: "Robe Broderie Artisanal",
        nameAr: "فستان تطريز",
        priceTnd: 160,
        promoPriceTnd: null,
        costTnd: 65,
        availableStock: 18,
        sold30d: 12,
        daysSinceCreated: 14,
        hasImage: true,
      },
    ]);

    expect(recs).toHaveLength(1);
    expect(recs[0]!.productId).toBe("healthy-star");
    // Verify zero cost leakage in serialized DTO
    const serialized = JSON.stringify(recs[0]);
    expect(serialized).not.toContain("costTnd");
    expect(serialized).not.toContain("65");
  });

  it("Eval Social #2 — builds 3 A/B hooks covering FR, Derja, and Modern Arabic", () => {
    const hooks = buildSocialAbHooks({
      productNameFr: "Sac Médina",
      productNameAr: "حقيبة المدينة",
      priceTnd: 150,
      promoPriceTnd: 120,
    });
    expect(hooks).toHaveLength(3);
    expect(hooks[0]!.hookText).toContain("-20%");
    expect(hooks[1]!.hookText).toContain("لباب الدار");
    expect(hooks[2]!.hookText).toContain("حقيبة المدينة");
  });

  it("Eval POS #1 — executes cross-sell and OOS substitute lookup in < 20 ms with zero out-of-stock leaks", () => {
    const catalog = Array.from({ length: 150 }, (_, i) => ({
      id: `v-${i}`,
      sku: `SKU-${i}`,
      price: 25 + (i % 10) * 12,
      promo_price: i % 5 === 0 ? 20 : null,
      product_name: i % 2 === 0 ? `Robe Été ${i}` : `Ceinture Cuir ${i}`,
      category_id: i % 2 === 0 ? "cat-robes" : "cat-acc",
      category_name: i % 2 === 0 ? "Robes" : "Accessoires",
      available: i === 0 ? 0 : (i % 7) + 1,
    }));

    const t0 = performance.now();
    const crossSell = computePosCrossSell([{ ...catalog[2]!, qty: 1 }], catalog, 2);
    const alts = findPosOutOfStockAlternatives(catalog[0]!, catalog, 2);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(20);
    expect(crossSell).toHaveLength(2);
    expect(crossSell.every((c) => c.item.available > 0 && c.item.id !== "v-2")).toBe(true);
    expect(alts).toHaveLength(2);
    expect(alts.every((a) => a.available > 0 && a.id !== "v-0")).toBe(true);
  });

  it("Eval Automations #1 — maps natural language COD rule to non-destructive ai_score_risk node", () => {
    const spec = parseAutomationPromptLocal(
      "Si une commande COD > 280 DT arrive, après 15 min scorer le risque COD et préparer un appel",
    );
    expect(spec.trigger_event).toBe("order_created");
    expect(spec.conditionField).toBe("total");
    expect(spec.conditionOp).toBe("gte");
    expect(spec.conditionValue).toBe("280");
    expect(spec.delay_minutes).toBe(15);
    expect(spec.actionType).toBe("ai_score_risk");

    const sim = simulateWorkflowActionStep(
      { type: spec.actionType, label: spec.actionLabel },
      { total: 310, city: "Sfax" },
    );
    expect(sim.ok).toBe(true);
    expect(sim.label).toContain("Score risque simulé");
  });

  it("Eval Automations #2 — maps Arabic low-stock rule to low_stock trigger", () => {
    const spec = parseAutomationPromptLocal("عند انخفاض مخزون أقل من 4 قطع أرسل رسالة تنبيه");
    expect(spec.trigger_event).toBe("low_stock");
    expect(spec.conditionField).toBe("available");
    expect(spec.conditionOp).toBe("lte");
    expect(spec.conditionValue).toBe("4");
  });

  it("Eval ERP #1 — rejects mismatched supplier invoice totals & flags eroded margins", () => {
    const check = verifyExtractedInvoiceMath(
      [
        { sku: "A", productName: "Item A", quantity: 10, unitCost: 12.5, weightGrams: 300 },
        { sku: "B", productName: "Item B", quantity: 5, unitCost: 20, weightGrams: 500 },
      ],
      500, // Declared 500 != 225!
    );
    expect(check.computedTotal).toBe(225);
    expect(check.mathVerified).toBe(false);

    const eroded = evaluateLandedCostMargins(
      [
        {
          productId: "p1",
          sku: "A",
          productName: "Item A",
          landedUnitCostTnd: 45,
          sellingPriceTnd: 50,
        },
      ],
      35,
    );
    expect(eroded).toHaveLength(1);
    expect(eroded[0]!.marginPct).toBe(10);
  });

  it("Eval CRM #1 — enforces strict opt-in gate before generating any marketing copy", () => {
    const res = computeCrmNextBestAction({
      name: "Sami",
      validOrders: 3,
      totalSpentTnd: 450,
      aovTnd: 150,
      cancelledOrReturned: 0,
      daysSinceLastOrder: 65,
      segments: ["inactive"],
      consent: { whatsapp_opt_in: false, sms_opt_in: false, email_opt_in: false },
    });
    expect(res.allowedChannel).toBe("none");
    expect(res.draftMessageFr).toBeNull();
  });

  it("Eval FinOps & Quality Governance #1 — computes token cost accurately & flags features < 50% approval", () => {
    const cost = estimateTextCostUsd("gpt-4o-mini", 100_000, 50_000);
    // 0.1 * $0.15 + 0.05 * $0.60 = $0.015 + $0.03 = $0.045
    expect(cost).toBeCloseTo(0.045, 4);

    const now = new Date("2026-12-02T12:00:00Z");
    const summary = computeAiRoiAndQualityMetrics({
      now,
      usageLogs: [
        {
          feature: "shopping_assistant",
          provider: "openai",
          tokens_used: 1200,
          estimated_cost_usd: 0.012,
          latency_ms: 620,
          cache_hit: false,
          outcome: "success",
          created_at: "2026-12-02T10:00:00Z",
        },
        {
          feature: "review_digest",
          provider: "cache",
          tokens_used: 0,
          estimated_cost_usd: 0,
          latency_ms: 15,
          cache_hit: true,
          outcome: "success",
          created_at: "2026-12-02T11:00:00Z",
        },
      ],
      feedbackRows: [
        {
          feature: "shopping_assistant",
          surface: "storefront",
          rating: "down",
          created_at: "2026-12-02T10:05:00Z",
        },
        {
          feature: "shopping_assistant",
          surface: "storefront",
          rating: "down",
          created_at: "2026-12-02T10:06:00Z",
        },
        {
          feature: "shopping_assistant",
          surface: "storefront",
          rating: "up",
          created_at: "2026-12-02T10:07:00Z",
        },
        {
          feature: "review_digest",
          surface: "storefront",
          rating: "up",
          created_at: "2026-12-02T11:05:00Z",
        },
        {
          feature: "review_digest",
          surface: "storefront",
          rating: "up",
          created_at: "2026-12-02T11:06:00Z",
        },
      ],
    });

    expect(summary.monthlyCostUsd).toBeCloseTo(0.012, 4);
    expect(summary.cacheHitRatePct).toBe(50);
    expect(summary.flaggedFeaturesCount).toBe(1);
    expect(summary.byFeature[0]!.feature).toBe("shopping_assistant");
    expect(summary.byFeature[0]!.needsReview).toBe(true);
  });
});
