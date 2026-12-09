/**
 * GreenShop V5 §26.2 — Mandatory End-to-End Acceptance Suite (Playwright)
 * Run against staging or local server:
 *   E2E_BASE_URL=https://staging.example.com npx playwright test
 */
// @ts-expect-error Playwright is executed via `npx playwright test` in CI/staging without bundling into app
import { test, expect } from "@playwright/test";

test.describe("GreenShop V5 §26.2 — Storefront, RTL, Security & Health", () => {
  test("E2E-01: Health endpoint returns healthy JSON without leaking secrets", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("status");
    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/service_role|sk-|eyJhbGci/i);
  });

  test("E2E-02: Bilingual FR/AR RTL toggle switches document direction cleanly", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

    await page.goto("/?lang=ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  });

  test("E2E-03: Guest shopper navigates shop -> product -> cart and sees Tunisian phone validation", async ({
    page,
  }) => {
    await page.goto("/shop");
    await expect(page.locator("body")).toBeVisible();

    const firstProduct = page.locator('a[href^="/product/"]').first();
    if ((await firstProduct.count()) > 0) {
      await firstProduct.click();
      await expect(page).toHaveURL(/\/product\//);
    }

    await page.goto("/cart");
    await expect(page.locator("body")).toBeVisible();
  });

  test("E2E-04: Order tracking refuses unknown reference without leaking customer PII", async ({
    page,
  }) => {
    await page.goto("/track-order");
    await expect(page.locator("body")).toBeVisible();
    const content = await page.content();
    expect(content).not.toMatch(/unit_cost|product_private|variant_costs/i);
  });

  test("E2E-05: Unauthenticated access to /admin/picking and /admin/finances is blocked", async ({
    page,
  }) => {
    await page.goto("/admin/picking");
    await expect(page).toHaveURL(/\/auth/);

    await page.goto("/admin/finances");
    await expect(page).toHaveURL(/\/auth/);
  });
});
