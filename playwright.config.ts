// Playwright configuration for GreenShop V5 §26 E2E acceptance suite.
// Run with: npx playwright test (set E2E_BASE_URL to staging or local dev server)
const baseURL = process.env["E2E_BASE_URL"] ?? "http://localhost:3000";

export default {
  testDir: "./e2e",
  timeout: 45_000,
  retries: process.env["CI"] ? 2 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile-chromium", use: { viewport: { width: 390, height: 844 }, isMobile: true } },
  ],
};
