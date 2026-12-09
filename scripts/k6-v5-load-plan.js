/**
 * GreenShop V5 §25.2 — k6 Load & Stress Test Plan
 * Stages:
 *   PROFILE=baseline  -> 25 VUs
 *   PROFILE=nominal   -> 100 VUs
 *   PROFILE=elevated  -> 250 VUs
 *   PROFILE=stress    -> 500 VUs
 *   PROFILE=soak      -> 100 VUs sustained (15m)
 *
 * Usage:
 *   k6 run -e BASE_URL=https://staging.example.com -e PROFILE=nominal scripts/k6-v5-load-plan.js
 */
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const PROFILE = (__ENV.PROFILE || "baseline").toLowerCase();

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
  },
};

export default function () {
  // 1. Storefront home (40%)
  const home = http.get(`${BASE_URL}/`);
  check(home, { "home 200": (r) => r.status === 200 });
  sleep(1);

  // 2. Catalog & search (35%)
  const shop = http.get(`${BASE_URL}/shop?q=sac`);
  check(shop, { "shop search 200": (r) => r.status === 200 });
  sleep(1);

  // 3. Arabic RTL page (15%)
  const ar = http.get(`${BASE_URL}/?lang=ar`);
  check(ar, { "ar home 200": (r) => r.status === 200 });

  // 4. Health check (10%)
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, { "health 200": (r) => r.status === 200 });
  sleep(1);
}
