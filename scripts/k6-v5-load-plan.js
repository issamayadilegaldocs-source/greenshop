/**
 * GreenShop V5 §25.1 & §25.2 — Realistic Mixed-Traffic k6 Load & Stress Test Plan
 * Stages:
 *   PROFILE=baseline  -> 25 VUs
 *   PROFILE=nominal   -> 100 VUs
 *   PROFILE=elevated  -> 250 VUs
 *   PROFILE=stress    -> 500 VUs
 *   PROFILE=soak      -> 100 VUs sustained (15m)
 *
 * Usage (STAGING ONLY — never target production):
 *   k6 run -e BASE_URL=https://staging.example.com -e PROFILE=nominal scripts/k6-v5-load-plan.js
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const PROFILE = (__ENV.PROFILE || "baseline").toLowerCase();
const SAMPLE_SLUG = __ENV.SAMPLE_PRODUCT_SLUG || "";

if (/greenshop-drab\.vercel\.app|msjlwxjsmijwnyywhknf/i.test(BASE_URL)) {
  throw new Error("REFUSED: k6 load plan must NEVER target production. Use Staging URL.");
}

const searchLatency = new Trend("greenshop_search_ms");
const cartLatency = new Trend("greenshop_cart_ms");
const healthLatency = new Trend("greenshop_health_ms");

const STAGE_PROFILES = {
  baseline: [
    { duration: "30s", target: 25 },
    { duration: "1m", target: 25 },
    { duration: "15s", target: 0 },
  ],
  nominal: [
    { duration: "1m", target: 100 },
    { duration: "3m", target: 100 },
    { duration: "30s", target: 0 },
  ],
  elevated: [
    { duration: "1m", target: 250 },
    { duration: "3m", target: 250 },
    { duration: "30s", target: 0 },
  ],
  stress: [
    { duration: "1m", target: 100 },
    { duration: "2m", target: 250 },
    { duration: "2m", target: 500 },
    { duration: "1m", target: 0 },
  ],
  soak: [
    { duration: "2m", target: 100 },
    { duration: "15m", target: 100 },
    { duration: "1m", target: 0 },
  ],
};

export const options = {
  stages: STAGE_PROFILES[PROFILE] || STAGE_PROFILES.baseline,
  thresholds: {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(50)<500", "p(95)<1500", "p(99)<2500"],
    greenshop_search_ms: ["p(95)<1500"],
    greenshop_cart_ms: ["p(95)<1500"],
    greenshop_health_ms: ["p(95)<500"],
  },
};

const SEARCH_TERMS = ["sac", "robe", "chaussure", "parfum", "pc", "montre"];

export default function () {
  const r = Math.random();

  // 1. Storefront home FR/AR (25%)
  if (r < 0.25) {
    const url = Math.random() < 0.35 ? `${BASE_URL}/?lang=ar` : `${BASE_URL}/`;
    const res = http.get(url);
    check(res, { "home 200": (x) => x.status === 200 });
    sleep(1);
    return;
  }

  // 2. Catalog & search with Tunisian terms (30%)
  if (r < 0.55) {
    const q = SEARCH_TERMS[Math.floor(Math.random() * SEARCH_TERMS.length)];
    const res = http.get(`${BASE_URL}/shop?q=${encodeURIComponent(q)}`);
    searchLatency.add(res.timings.duration);
    check(res, { "shop search 200": (x) => x.status === 200 });
    sleep(1);
    return;
  }

  // 3. Categories & product detail (20%)
  if (r < 0.75) {
    const cat = http.get(`${BASE_URL}/categories`);
    check(cat, { "categories 200": (x) => x.status === 200 });
    if (SAMPLE_SLUG) {
      const prod = http.get(`${BASE_URL}/product/${encodeURIComponent(SAMPLE_SLUG)}`);
      check(prod, { "product 200": (x) => x.status === 200 });
    }
    sleep(1);
    return;
  }

  // 4. Cart & Order tracking flow (15%)
  if (r < 0.9) {
    const cart = http.get(`${BASE_URL}/cart`);
    cartLatency.add(cart.timings.duration);
    check(cart, { "cart 200": (x) => x.status === 200 });
    const track = http.get(`${BASE_URL}/track-order`);
    check(track, { "track-order 200": (x) => x.status === 200 });
    sleep(1);
    return;
  }

  // 5. Health & feeds / observability (10%)
  const health = http.get(`${BASE_URL}/api/health`);
  healthLatency.add(health.timings.duration);
  check(health, { "health 200": (x) => x.status === 200 });
  sleep(1);
}
