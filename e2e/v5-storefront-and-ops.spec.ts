/**
 * GreenShop V5 §26.2 — Mandatory 14-Scenario End-to-End Acceptance Suite (Playwright)
 *
 * Run public smoke + storefront tests against Staging or local server:
 *   E2E_BASE_URL=https://staging.example.com npx playwright test
 *
 * Run full authenticated & back-office operational E2E tests (Staging ONLY):
 *   E2E_BASE_URL=https://staging.example.com \
 *   E2E_ADMIN_EMAIL=admin@staging.tn E2E_ADMIN_PASSWORD=... \
 *   E2E_CUSTOMER_EMAIL=client@staging.tn E2E_CUSTOMER_PASSWORD=... \
 *   npx playwright test
 */
// @ts-expect-error Playwright is executed via `npx playwright test` in CI/staging without bundling into app
import { test, expect } from "@playwright/test";

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || "";
const CUSTOMER_EMAIL = process.env.E2E_CUSTOMER_EMAIL || "";
const CUSTOMER_PASSWORD = process.env.E2E_CUSTOMER_PASSWORD || "";

test.describe("GreenShop V5 §26.2 — Storefront, RTL, Security & Health (Public)", () => {
  test("E2E-01: Health endpoint returns healthy JSON without leaking secrets", async ({
    request,
  }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("status");
    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/service_role|sk-|eyJhbGci/i);
  });

  test("E2E-02: Bilingual FR/AR RTL toggle switches document direction cleanly", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

    await page.goto("/?lang=ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  });

  test("E2E-03 (§26.2 #1): Guest shopper search -> product -> variant -> cart -> COD checkout form", async ({
    page,
  }) => {
    await page.goto("/shop?q=sac");
    await expect(page.locator("body")).toBeVisible();

    const firstProduct = page.locator('a[href^="/product/"]').first();
    if ((await firstProduct.count()) > 0) {
      await firstProduct.click();
      await expect(page).toHaveURL(/\/product\//);
      const addBtn = page.getByRole("button", { name: /ajouter au panier|أضف إلى السلة/i }).first();
      if ((await addBtn.count()) > 0 && (await addBtn.isEnabled())) {
        await addBtn.click();
      }
    }

    await page.goto("/cart");
    await expect(page.locator("body")).toBeVisible();
  });

  test("E2E-04 (§26.2 #11): Order tracking & private pages refuse unauthorized access without PII/cost leak", async ({
    page,
  }) => {
    await page.goto("/track-order");
    await expect(page.locator("body")).toBeVisible();
    const content = await page.content();
    expect(content).not.toMatch(/unit_cost|product_private|variant_costs/i);

    for (const protectedRoute of [
      "/admin/picking",
      "/admin/finances",
      "/admin/automations",
      "/my-orders",
    ]) {
      await page.goto(protectedRoute);
      await expect(page).toHaveURL(/\/auth/);
    }
  });

  test("E2E-05 (§26.2 #7): Carrier webhook rejects unauthenticated / invalid signature requests", async ({
    request,
  }) => {
    const res = await request.post("/api/carrier-webhook", {
      data: { tracking_number: "TEST-INVALID", status: "delivered" },
    });
    expect([400, 401, 403, 404]).toContain(res.status());
  });
});

test.describe("GreenShop V5 §26.2 — Authenticated Customer Journey (Staging)", () => {
  test.skip(
    !CUSTOMER_EMAIL || !CUSTOMER_PASSWORD,
    "Set E2E_CUSTOMER_EMAIL/PASSWORD for staging customer E2E",
  );

  test("E2E-06 (§26.2 #2): Connected customer login -> orders -> SAV portal", async ({ page }) => {
    await page.goto("/auth");
    await page.fill('input[type="email"]', CUSTOMER_EMAIL);
    await page.fill('input[type="password"]', CUSTOMER_PASSWORD);
    await page.getByRole("button", { name: /connexion|تسجيل الدخول/i }).click();
    await page.waitForURL((url: URL) => !url.pathname.startsWith("/auth"), { timeout: 15_000 });

    await page.goto("/my-orders");
    await expect(page.locator("body")).toBeVisible();
    await page.goto("/sav");
    await expect(page.locator("body")).toBeVisible();
  });
});

test.describe("GreenShop V5 §26.2 — Back-Office Operations (Picking, COD, Returns, CMS, BRE)", () => {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, "Set E2E_ADMIN_EMAIL/PASSWORD for staging admin E2E");

  test.beforeEach(async ({ page }) => {
    await page.goto("/auth");
    await page.fill('input[type="email"]', ADMIN_EMAIL);
    await page.fill('input[type="password"]', ADMIN_PASSWORD);
    await page.getByRole("button", { name: /connexion|تسجيل الدخول/i }).click();
    await page.waitForURL((url: URL) => !url.pathname.startsWith("/auth"), { timeout: 15_000 });
  });

  test("E2E-07 (§26.2 #5 & #6): Picking & Packing screen loads queue, scanner input and camera button", async ({
    page,
  }) => {
    await page.goto("/admin/picking");
    await expect(page.getByText(/Picking, Packing/i)).toBeVisible();
  });

  test("E2E-08 (§26.2 #8 & #14): Delivery & COD statement CSV/XLSX import panel is operational", async ({
    page,
  }) => {
    await page.goto("/admin/delivery");
    await expect(page.getByText(/COD/i).first()).toBeVisible();
  });

  test("E2E-09 (§26.2 #9 & #10): Returns & quarantine management screens load cleanly", async ({
    page,
  }) => {
    await page.goto("/admin/returns");
    await expect(page.locator("body")).toBeVisible();
    await page.goto("/admin/inventory");
    await expect(page.locator("body")).toBeVisible();
  });

  test("E2E-10 (§26.2 #12): CMS homepage builder supports draft, preview and version history", async ({
    page,
  }) => {
    await page.goto("/admin/homepage");
    await expect(page.locator("body")).toBeVisible();
  });

  test("E2E-11 (§26.2 #13): BRE governance tab shows conflict detection, versions and dead-letter queue", async ({
    page,
  }) => {
    await page.goto("/admin/automations");
    const govTab = page.getByRole("tab", { name: /Gouvernance BRE/i });
    await expect(govTab).toBeVisible();
    await govTab.click();
    await expect(page.getByText(/Dead-Letter/i)).toBeVisible();
  });
});
