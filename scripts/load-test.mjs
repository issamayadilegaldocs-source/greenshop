#!/usr/bin/env node
// Read-only storefront load test (AUDIT TOTAL manual check `perf_load_test_500`).
// Hits home, shop, search, a product page and the sitemap with N concurrent visitors
// for D seconds and prints p50/p95/p99 and the error rate. It never creates orders.
// Run it on staging or with the owner's approval (cahier des charges §16.5).
//
//   node scripts/load-test.mjs https://staging.example.tn [concurrency=20] [seconds=60]
//
// 500 orders/day is ~1 order every 3 minutes; 20 concurrent visitors for 60 s is
// already far above that peak. Target: p95 < 1500 ms and < 1 % errors.

const [base, conc = "20", secs = "60"] = process.argv.slice(2);
if (!base) {
  console.error("Usage: node scripts/load-test.mjs <base-url> [concurrency] [seconds]");
  process.exit(1);
}

const root = base.replace(/\/$/, "");
// Vercel Deployment Protection: pass the "Protection Bypass for Automation" secret, otherwise
// every request is a redirect to the Vercel login page and the numbers mean nothing.
const headers = { "user-agent": "maison-noura-loadtest" };
if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
  headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
}
const probe = await fetch(`${root}/`, { headers, redirect: "manual" });
if (probe.status >= 300 && probe.status < 400) {
  console.error(
    `${root}/ answers ${probe.status} -> ${probe.headers.get("location")}: the site is protected. ` +
      "Set VERCEL_AUTOMATION_BYPASS_SECRET or test a public URL.",
  );
  process.exit(2);
}
const sitemap = await fetch(`${root}/sitemap.xml`, { headers })
  .then((r) => r.text())
  .catch(() => "");
const product = sitemap.match(/<loc>([^<]*\/product\/[^<]+)<\/loc>/)?.[1];
const paths = [
  `${root}/`,
  `${root}/shop`,
  `${root}/shop?q=robe`,
  `${root}/sitemap.xml`,
  ...(product ? [product] : []),
];

const times = [];
let errors = 0;
const end = Date.now() + Number(secs) * 1000;

async function visitor(i) {
  for (let k = i; Date.now() < end; k++) {
    const url = paths[k % paths.length];
    const t0 = performance.now();
    try {
      const res = await fetch(url, { headers, redirect: "manual" });
      await res.arrayBuffer();
      if (!res.ok) errors++;
    } catch {
      errors++;
    }
    times.push(performance.now() - t0);
  }
}

await Promise.all(Array.from({ length: Number(conc) }, (_, i) => visitor(i)));

times.sort((a, b) => a - b);
const pct = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))] ?? 0);
const errRate = times.length ? (errors / times.length) * 100 : 100;
const report = {
  requests: times.length,
  rps: Math.round(times.length / Number(secs)),
  p50_ms: pct(0.5),
  p95_ms: pct(0.95),
  p99_ms: pct(0.99),
  error_rate_pct: Number(errRate.toFixed(2)),
  pages: paths.map((p) => p.replace(root, "") || "/"),
};
console.log(JSON.stringify(report, null, 2));
process.exit(report.p95_ms < 1500 && errRate < 1 ? 0 : 1);
