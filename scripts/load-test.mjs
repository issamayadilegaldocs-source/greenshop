#!/usr/bin/env node
// Lot 5 (NF-04, NF-17, NF-20): Multi-scenario storefront load & endurance test.
// Supports PRD scenarios: nominal | pic | search | endurance | catalog
//
// Usage:
//   node scripts/load-test.mjs https://staging.example.tn [--scenario=nominal] [--concurrency=20] [--seconds=60]
//
// Measures p50/p95/p99 latency, error rate, CDN cache hit ratio (NF-17), and endurance p95 drift (NF-04).

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith("--"));
const flag = (name, fallback) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
};

if (!base) {
  console.error(
    "Usage: node scripts/load-test.mjs <base-url> [--scenario=nominal|pic|search|endurance] [--concurrency=20] [--seconds=60]",
  );
  process.exit(1);
}

// Guardrail (B4): strictly refuse targeting production
const lowerBase = base.toLowerCase();
if (lowerBase.includes("greenshop-drab.vercel.app") || lowerBase.includes("msjlwxjsmijwnyywhknf")) {
  console.error(
    "REFUSED: load tests must NEVER target production (greenshop-drab.vercel.app / msjlwxjsmijwnyywhknf). Use staging URL.",
  );
  process.exit(2);
}

const scenario = flag("scenario", "nominal");
const conc = Number(flag("concurrency", args[1] && !args[1].startsWith("--") ? args[1] : "20"));
const secs = Number(flag("seconds", args[2] && !args[2].startsWith("--") ? args[2] : "60"));

const THRESHOLDS = {
  nominal: { maxP95Ms: 1500, maxErrPct: 0.5 },
  pic: { maxP95Ms: 2500, maxErrPct: 1.0 },
  search: { maxP95Ms: 500, maxErrPct: 0.5 },
  endurance: { maxP95Ms: 1500, maxErrPct: 0.5, maxDriftPct: 20 },
  catalog: { maxP95Ms: 1500, maxErrPct: 0.5 },
};
const limits = THRESHOLDS[scenario] ?? THRESHOLDS.nominal;

const root = base.replace(/\/$/, "");
const headers = { "user-agent": "maison-noura-loadtest-v2" };
if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
  headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
}

const probe = await fetch(`${root}/`, { headers, redirect: "manual" });
if (probe.status >= 300 && probe.status < 400) {
  console.error(
    `${root}/ answers ${probe.status} -> ${probe.headers.get("location")}: set VERCEL_AUTOMATION_BYPASS_SECRET or test a public URL.`,
  );
  process.exit(2);
}

const sitemap = await fetch(`${root}/sitemap.xml`, { headers })
  .then((r) => r.text())
  .catch(() => "");
const product = sitemap.match(/<loc>([^<]*\/product\/[^<]+)<\/loc>/)?.[1];

const searchPaths = [
  `${root}/shop?q=robe`,
  `${root}/shop?q=casque`,
  `${root}/shop?q=${encodeURIComponent("فستان")}`,
  `${root}/shop?sort=price_asc`,
];
const catalogPaths = [
  `${root}/`,
  `${root}/shop`,
  `${root}/categories`,
  `${root}/cart`,
  `${root}/track`,
  `${root}/sitemap.xml`,
  ...(product ? [product] : []),
];
const paths = scenario === "search" ? searchPaths : [...catalogPaths, ...searchPaths];

const times = [];
const firstHalfTimes = [];
const secondHalfTimes = [];
let errors = 0;
let cacheHits = 0;
let cacheMeasured = 0;

const start = Date.now();
const mid = start + (secs * 1000) / 2;
const end = start + secs * 1000;

async function visitor(i) {
  for (let k = i; Date.now() < end; k++) {
    const url = paths[k % paths.length];
    const t0 = performance.now();
    try {
      const res = await fetch(url, { headers, redirect: "manual" });
      await res.arrayBuffer();
      if (!res.ok) errors++;
      const xCache = (res.headers.get("x-vercel-cache") || "").toUpperCase();
      if (xCache) {
        cacheMeasured++;
        if (xCache === "HIT" || xCache === "STALE") cacheHits++;
      }
    } catch {
      errors++;
    }
    const dt = performance.now() - t0;
    times.push(dt);
    if (Date.now() < mid) firstHalfTimes.push(dt);
    else secondHalfTimes.push(dt);
  }
}

await Promise.all(Array.from({ length: conc }, (_, i) => visitor(i)));

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0);
};

const p50 = pct(times, 0.5);
const p95 = pct(times, 0.95);
const p99 = pct(times, 0.99);
const p95First = pct(firstHalfTimes, 0.95);
const p95Second = pct(secondHalfTimes, 0.95);
const driftPct = p95First > 0 ? Number((((p95Second - p95First) / p95First) * 100).toFixed(1)) : 0;
const errRate = times.length ? Number(((errors / times.length) * 100).toFixed(2)) : 100;
const cacheHitPct =
  cacheMeasured > 0 ? Number(((cacheHits / cacheMeasured) * 100).toFixed(1)) : null;

const pass =
  p95 <= limits.maxP95Ms &&
  errRate < limits.maxErrPct &&
  (limits.maxDriftPct === undefined || driftPct <= limits.maxDriftPct);

const report = {
  scenario,
  concurrency: conc,
  duration_s: secs,
  requests: times.length,
  rps: Number((times.length / Math.max(1, secs)).toFixed(1)),
  p50_ms: p50,
  p95_ms: p95,
  p99_ms: p99,
  p95_drift_pct: driftPct,
  error_rate_pct: errRate,
  cdn_cache_hit_pct: cacheHitPct,
  thresholds: limits,
  pass,
};
console.log(JSON.stringify(report, null, 2));
process.exit(pass ? 0 : 1);
