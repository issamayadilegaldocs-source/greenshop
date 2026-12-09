import { describe, expect, it } from "vitest";
import { canAccessAdminPath, canOpenAdminPage } from "./admin-rbac";

describe("own MFA page", () => {
  const staff = { isAdmin: false, can: () => false };

  it("is open to any staff member, but only on the MFA tab of the settings", () => {
    expect(canOpenAdminPage("/admin/settings", "mfa", staff)).toBe(true);
    expect(canOpenAdminPage("/admin/settings/", "mfa", staff)).toBe(true);
    expect(canOpenAdminPage("/admin/settings", undefined, staff)).toBe(false);
    expect(canOpenAdminPage("/admin/settings", "rbac", staff)).toBe(false);
    expect(canOpenAdminPage("/admin/finances", "mfa", staff)).toBe(false);
  });
});

function makeAuth(isAdmin: boolean, perms: string[]) {
  return {
    isAdmin,
    can: (p: string) => isAdmin || perms.includes(p),
  };
}

describe("admin-rbac", () => {
  it("grants full access to admins across all admin paths", () => {
    const admin = makeAuth(true, []);
    for (const path of [
      "/admin/dashboard",
      "/admin/analytics",
      "/admin/finances",
      "/admin/settings",
      "/admin/suppliers",
      "/admin/purchases",
      "/admin/imports",
      "/admin/promos",
      "/admin/influencers",
      "/admin/blog",
      "/admin/marketing",
      "/admin/ai-center",
      "/admin/automations",
      "/admin/products/123",
    ]) {
      expect(canAccessAdminPath(path, admin)).toBe(true);
    }
  });

  it("restricts order_manager + warehouse_manager staff to operational pages only", () => {
    const staff = makeAuth(false, [
      "dashboard.view",
      "orders.view",
      "orders.manage",
      "delivery.manage",
      "returns.manage",
      "customers.view",
      "inventory.view",
      "inventory.manage",
      "products.view",
    ]);

    // Allowed operational paths
    for (const allowed of [
      "/admin/dashboard",
      "/admin/orders",
      "/admin/orders/abc-123",
      "/admin/picking",
      "/admin/pos",
      "/admin/delivery",
      "/admin/customers",
      "/admin/returns",
      "/admin/reviews",
      "/admin/inventory",
      "/admin/warehouses",
      "/admin/products",
      "/admin/notifications",
    ]) {
      expect(canAccessAdminPath(allowed, staff), `expected allowed: ${allowed}`).toBe(true);
    }

    // Forbidden admin / finance / ERP / marketing / AI paths
    for (const forbidden of [
      "/admin/finances",
      "/admin/analytics",
      "/admin/settings",
      "/admin/categories",
      "/admin/products/new",
      "/admin/products/df573327-ac0b-4586-2e2e-4c3b29d41395",
      "/admin/ai-writer",
      "/admin/ai-center",
      "/admin/automations",
      "/admin/suppliers",
      "/admin/purchases",
      "/admin/imports",
      "/admin/promos",
      "/admin/influencers",
      "/admin/blog",
      "/admin/marketing",
      "/admin/social-studio",
      "/admin/unknown-secret-page",
    ]) {
      expect(canAccessAdminPath(forbidden, staff), `expected forbidden: ${forbidden}`).toBe(false);
    }
  });

  it("grants specialized roles only their assigned modules", () => {
    const accountant = makeAuth(false, ["dashboard.view", "finances.view", "analytics.view"]);
    expect(canAccessAdminPath("/admin/finances", accountant)).toBe(true);
    expect(canAccessAdminPath("/admin/analytics", accountant)).toBe(true);
    expect(canAccessAdminPath("/admin/suppliers", accountant)).toBe(false);
    expect(canAccessAdminPath("/admin/marketing", accountant)).toBe(false);

    const purchasing = makeAuth(false, [
      "dashboard.view",
      "suppliers.manage",
      "purchases.manage",
      "imports.manage",
    ]);
    expect(canAccessAdminPath("/admin/suppliers", purchasing)).toBe(true);
    expect(canAccessAdminPath("/admin/purchases", purchasing)).toBe(true);
    expect(canAccessAdminPath("/admin/imports", purchasing)).toBe(true);
    expect(canAccessAdminPath("/admin/finances", purchasing)).toBe(false);
  });

  it("opens the call queue, the system hub and the home redirect to the right roles", () => {
    const agent = makeAuth(false, ["orders.manage"]);
    expect(canAccessAdminPath("/admin/queue", agent)).toBe(true);
    expect(canAccessAdminPath("/admin", agent)).toBe(true);
    expect(canAccessAdminPath("/admin/system", agent)).toBe(false);
    expect(canAccessAdminPath("/admin/queue", makeAuth(false, ["orders.view"]))).toBe(false);
    for (const perm of ["settings.manage", "rbac.manage", "audit.view", "automations.manage"]) {
      expect(canAccessAdminPath("/admin/system", makeAuth(false, [perm])), perm).toBe(true);
    }
  });
});
