/** TOTP / MFA disabled by default at the owner's request (9 Dec 2026).
 * Enable via VITE_REQUIRE_ADMIN_MFA=true or in Admin -> Configuration (security.mfa_required_admin_finance). */
export const ADMIN_MFA_REQUIRED: boolean =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[
    "VITE_REQUIRE_ADMIN_MFA"
  ] === "true";

export type AdminRbacContext = {
  isAdmin: boolean;
  can: (permission: string) => boolean;
};

/**
 * Authoritative mapping from `/admin/*` route prefixes to the RBAC permission(s)
 * required to view/open that section (any listed permission grants access, and
 * `isAdmin` always has full access).
 *
 * Longer/more specific prefixes are checked before shorter ones.
 */
const ROUTE_PERMISSION_RULES: ReadonlyArray<{
  prefix: string;
  exact?: boolean;
  anyOf: readonly string[];
}> = [
  // Product create/edit requires products.manage; listing requires products.view
  { prefix: "/admin/products/", anyOf: ["products.manage"] },
  { prefix: "/admin/products", exact: true, anyOf: ["products.view", "products.manage"] },

  // Pilotage & BI
  { prefix: "/admin/dashboard", anyOf: ["dashboard.view"] },
  { prefix: "/admin/audit-total", anyOf: ["audit.view", "dashboard.view"] },
  { prefix: "/admin/analytics", anyOf: ["analytics.view", "finances.view"] },
  { prefix: "/admin/ai-center", anyOf: ["ai.use", "ai.approve"] },
  { prefix: "/admin/automations", anyOf: ["automations.manage"] },

  // Catalogue & Marketing
  { prefix: "/admin/categories", anyOf: ["categories.manage"] },
  { prefix: "/admin/inventory", anyOf: ["inventory.view", "inventory.manage"] },
  { prefix: "/admin/warehouses", anyOf: ["inventory.manage"] },
  { prefix: "/admin/ai-writer", anyOf: ["ai.use", "ai.approve"] },
  { prefix: "/admin/marketing", anyOf: ["marketing.manage"] },
  { prefix: "/admin/promos", anyOf: ["marketing.manage"] },
  { prefix: "/admin/homepage", anyOf: ["settings.manage"] },
  { prefix: "/admin/influencers", anyOf: ["marketing.manage"] },
  { prefix: "/admin/blog", anyOf: ["marketing.manage", "settings.manage"] },
  { prefix: "/admin/social-studio", anyOf: ["marketing.manage"] },

  // Achats & Import (ERP)
  { prefix: "/admin/suppliers", anyOf: ["suppliers.manage"] },
  { prefix: "/admin/purchases", anyOf: ["purchases.manage", "purchases.approve"] },
  { prefix: "/admin/imports", anyOf: ["imports.manage"] },

  // Ventes & Operations
  { prefix: "/admin/queue", anyOf: ["orders.manage"] },
  { prefix: "/admin/picking", anyOf: ["orders.manage", "delivery.manage", "inventory.manage"] },
  { prefix: "/admin/orders", anyOf: ["orders.view", "orders.manage"] },
  { prefix: "/admin/pos", anyOf: ["orders.manage"] },
  { prefix: "/admin/delivery", anyOf: ["delivery.manage"] },
  { prefix: "/admin/customers", anyOf: ["customers.view", "customers.manage"] },
  { prefix: "/admin/support", anyOf: ["customers.view", "customers.manage"] },
  { prefix: "/admin/returns", anyOf: ["returns.manage"] },
  { prefix: "/admin/reviews", anyOf: ["returns.manage"] },
  { prefix: "/admin/finances", anyOf: ["finances.view", "finances.manage"] },
  { prefix: "/admin/notifications", anyOf: ["dashboard.view"] },

  // Parametres & Securite
  {
    prefix: "/admin/reference-hub",
    anyOf: ["orders.manage", "returns.manage", "customers.manage", "finances.manage"],
  },
  {
    prefix: "/admin/configuration",
    anyOf: [
      "settings.manage",
      "orders.manage",
      "inventory.manage",
      "finances.manage",
      "delivery.manage",
      "marketing.manage",
      "analytics.view",
      "rbac.manage",
      "audit.view",
    ],
  },
  {
    prefix: "/admin/system",
    anyOf: ["settings.manage", "rbac.manage", "audit.view", "automations.manage"],
  },
  { prefix: "/admin/settings", anyOf: ["settings.manage", "rbac.manage", "audit.view"] },
];

export function requiredPermissionsForAdminPath(pathname: string): readonly string[] | null {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/admin") return ["dashboard.view", "orders.manage"];

  for (const rule of ROUTE_PERMISSION_RULES) {
    if (rule.exact) {
      if (normalized === rule.prefix) return rule.anyOf;
    } else if (rule.prefix.endsWith("/")) {
      if (normalized.startsWith(rule.prefix) && normalized.length > rule.prefix.length) {
        return rule.anyOf;
      }
    } else if (normalized === rule.prefix || normalized.startsWith(`${rule.prefix}/`)) {
      return rule.anyOf;
    }
  }
  return null;
}

export function canAccessAdminPath(pathname: string, auth: AdminRbacContext): boolean {
  if (auth.isAdmin) return true;
  const required = requiredPermissionsForAdminPath(pathname);
  if (!required) return false;
  return required.some((perm) => auth.can(perm));
}

/** Like canAccessAdminPath, plus every staff member's own two-factor tab (admin route guard already
 * requires a staff account). */
export function canOpenAdminPage(pathname: string, tab: unknown, auth: AdminRbacContext): boolean {
  if (tab === "mfa" && pathname.replace(/\/+$/, "") === "/admin/settings") return true;
  return canAccessAdminPath(pathname, auth);
}
