#!/usr/bin/env node
// Lot 5 (PRD pages 21-22): Deterministic test dataset generator for Staging.
// Generates:
//  - 200 clients across all 24 Tunisian governorates (+216 + 8 digits, 30% Arabic, 10% duplicates)
//  - 50 products / 150 variants (10 SKUs with both IMPORT USD/CNY and LOCAL lots)
//  - 3,000 orders over 30 days (100/day, peak 20h-22h Africa/Tunis, 15-900 DT in millimes)
//  - Delivery outcome distribution: 70% delivered, 10% refused, 8% unreachable, 7% returned, 3% cancelled, 1% lost, 1% unknown
//  - 20 COD carrier bordereaux (2 with amount discrepancy, 1 missing order)
//
// Usage: node scripts/generate-test-dataset.mjs [output-dir=./tmp-dataset]

import fs from "node:fs";
import path from "node:path";

const GOVERNORATES = [
  "Tunis",
  "Ariana",
  "Ben Arous",
  "Manouba",
  "Nabeul",
  "Zaghouan",
  "Bizerte",
  "Béja",
  "Jendouba",
  "Le Kef",
  "Siliana",
  "Sousse",
  "Monastir",
  "Mahdia",
  "Sfax",
  "Kairouan",
  "Kasserine",
  "Sidi Bouzid",
  "Gabès",
  "Médenine",
  "Tataouine",
  "Gafsa",
  "Tozeur",
  "Kébili",
];

// Deterministic PRNG (Mulberry32)
function rng(seed = 20261204) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = rng();
const round3 = (n) => Math.round(n * 1000) / 1000;

export function generateDataset() {
  // 1. 200 clients (24 governorates, 30% AR, 10% deliberate duplicates)
  const clients = [];
  for (let i = 0; i < 200; i++) {
    const isDup = i >= 180;
    const baseIdx = isDup ? i - 180 : i;
    const isAr = baseIdx % 10 < 3;
    const gov = GOVERNORATES[baseIdx % GOVERNORATES.length];
    const phone = `+2162${String(1000000 + baseIdx * 137).slice(0, 7)}`;
    clients.push({
      id: `CLI-${String(i + 1).padStart(4, "0")}`,
      name: isAr ? `حريف تجريبي ${baseIdx + 1}` : `Client Test ${baseIdx + 1}`,
      locale: isAr ? "ar" : "fr",
      phone,
      governorate: gov,
      is_duplicate: isDup,
    });
  }

  // 2. 50 products, 150 variants, 10 dual-origin SKUs (IMPORT + LOCAL)
  const products = [];
  for (let p = 0; p < 50; p++) {
    const variants = [];
    for (let v = 0; v < 3; v++) {
      const sku = `MN-${String(p + 1).padStart(3, "0")}-V${v + 1}`;
      const price = round3(25 + rand() * 450);
      const isDual = p < 10 && v === 0;
      const lots = isDual
        ? [
            {
              origin: "IMPORT",
              currency: p % 2 === 0 ? "USD" : "CNY",
              qty: 20,
              unit_cost_tnd: round3(price * 0.45),
            },
            { origin: "LOCAL", currency: "TND", qty: 15, unit_cost_tnd: round3(price * 0.55) },
          ]
        : [
            {
              origin: p % 2 === 0 ? "IMPORT" : "LOCAL",
              currency: "TND",
              qty: 25,
              unit_cost_tnd: round3(price * 0.5),
            },
          ];
      variants.push({ sku, price_tnd: price, lots });
    }
    products.push({
      slug: `produit-test-${p + 1}`,
      name_fr: `Produit Test ${p + 1}`,
      name_ar: `منتج تجريبي ${p + 1}`,
      variants,
    });
  }

  // 3. 3,000 orders over 30 days (100/day, peak 20h-22h, exact delivery outcome distribution)
  const outcomes = [
    ...Array(70).fill("delivered"),
    ...Array(10).fill("refused"),
    ...Array(8).fill("unreachable"),
    ...Array(7).fill("returned"),
    ...Array(3).fill("cancelled"),
    ...Array(1).fill("lost"),
    ...Array(1).fill("unknown"),
  ];
  const orders = [];
  const now = Date.UTC(2026, 11, 4, 12, 0, 0);
  for (let i = 0; i < 3000; i++) {
    const dayOffset = Math.floor(i / 100);
    const isPeak = i % 100 < 30; // 30% concentrated in 20h-22h Tunis
    const hourTunis = isPeak ? 20 + (i % 2) : Math.floor(rand() * 20);
    const createdAt = new Date(
      now - dayOffset * 86_400_000 + (hourTunis - 13) * 3600_000,
    ).toISOString();
    const total = round3(15 + rand() * 885);
    orders.push({
      reference: `WS2612-${String(i + 1).padStart(6, "0")}`,
      client_id: clients[i % clients.length].id,
      total_tnd: total,
      stamp_duty_tnd: 1.0,
      delivery_outcome: outcomes[i % 100],
      created_at: createdAt,
    });
  }

  // 4. 20 COD bordereaux (2 with amount discrepancy, 1 missing order)
  const bordereaux = [];
  for (let b = 0; b < 20; b++) {
    const slice = orders.slice(b * 10, b * 10 + 10);
    const expected = round3(slice.reduce((s, o) => s + o.total_tnd, 0));
    const hasDiff = b < 2;
    const hasMissing = b === 2;
    bordereaux.push({
      bordereau_ref: `COD-2026-${String(b + 1).padStart(3, "0")}`,
      expected_tnd: expected,
      remitted_tnd: hasDiff ? round3(expected - 12.5) : expected,
      missing_order_ref: hasMissing ? "WS2612-999999" : null,
    });
  }

  return {
    generated_at: new Date().toISOString(),
    summary: {
      clients: clients.length,
      governorates: new Set(clients.map((c) => c.governorate)).size,
      products: products.length,
      variants: products.reduce((s, p) => s + p.variants.length, 0),
      orders: orders.length,
      bordereaux: bordereaux.length,
    },
    clients,
    products,
    orders,
    bordereaux,
  };
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` ||
  process.argv[1]?.endsWith("generate-test-dataset.mjs")
) {
  const outDir = path.resolve(process.argv[2] || "./tmp-dataset");
  fs.mkdirSync(outDir, { recursive: true });
  const data = generateDataset();
  fs.writeFileSync(
    path.join(outDir, "maison-noura-test-dataset.json"),
    JSON.stringify(data, null, 2),
  );
  console.log("Dataset generated:", JSON.stringify(data.summary));
}
