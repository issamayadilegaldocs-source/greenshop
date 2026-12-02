import type { Database } from "@/integrations/supabase/types";
import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, isStepCount, tool } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const copilotInputSchema = z.object({
  query: z.string().trim().min(2).max(500),
  currentPath: z.string().trim().max(240).optional().default("/admin/dashboard"),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type CopilotLink = {
  label: string;
  to: string;
  params?: Record<string, string>;
};

export type AdminCopilotResponse = {
  mode: "openai" | "local_sql";
  answer: string;
  links: CopilotLink[];
};

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Page-aware & RBAC-scoped Admin Copilot for Ctrl+K Command Palette.
 * Strictly read-only lookups; never performs silent mutations.
 */
export const askAdminCopilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof copilotInputSchema>) => copilotInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<AdminCopilotResponse> => {
    const startedAt = Date.now();
    const sb = context.supabase;

    const [staffRes, adminRes, rbacRes] = await Promise.all([
      sb.rpc("is_staff"),
      sb.rpc("is_admin"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sb as any).rpc("get_my_rbac_profile"),
    ]);
    if (staffRes.error || !staffRes.data) throw new Error("Accès réservé à l'équipe.");

    const rbac = (!rbacRes.error && rbacRes.data ? rbacRes.data : {}) as {
      roles?: string[];
      permissions?: string[];
    };
    const roles = Array.isArray(rbac.roles) ? rbac.roles : [];
    const permissions = new Set(Array.isArray(rbac.permissions) ? rbac.permissions : []);
    const isAdmin =
      Boolean(adminRes.data) || roles.includes("super_admin") || roles.includes("admin");
    const can = (perm: string) => isAdmin || permissions.has(perm);
    const canSeeFinance = can("finances.view");

    // Extract active entity context from route path
    let pageContextNote = `Page active : ${data.currentPath}`;
    const links: CopilotLink[] = [];
    const pathUuid = data.currentPath.match(UUID_RE)?.[0] ?? null;

    if (
      pathUuid &&
      data.currentPath.includes("/admin/orders/") &&
      (can("orders.manage") || can("orders.view"))
    ) {
      const { data: ord } = await sb
        .from("orders")
        .select("id, reference, customer_name, city, status, payment_status, total")
        .eq("id", pathUuid)
        .maybeSingle();
      if (ord) {
        pageContextNote = `Commande ouverte : ${ord.reference} (${ord.customer_name}, ${ord.city}, statut=${ord.status}, paiement=${ord.payment_status}, total=${Number(ord.total).toFixed(3)} DT).`;
        links.push({
          label: `Commande ${ord.reference}`,
          to: "/admin/orders/$orderId",
          params: { orderId: ord.id },
        });
      }
    } else if (
      pathUuid &&
      data.currentPath.includes("/admin/products/") &&
      (can("products.manage") || can("inventory.view"))
    ) {
      const { data: prod } = await sb
        .from("products")
        .select("id, name_fr, sku, price, status")
        .eq("id", pathUuid)
        .maybeSingle();
      if (prod) {
        pageContextNote = `Produit ouvert : ${prod.name_fr} (SKU ${prod.sku}, prix=${Number(prod.price).toFixed(3)} DT, statut=${prod.status}).`;
        links.push({
          label: prod.name_fr,
          to: "/admin/products/$productId",
          params: { productId: prod.id },
        });
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools: Record<string, any> = {};

    if (can("orders.manage") || can("orders.view")) {
      tools["find_orders"] = tool({
        description:
          "Recherche des commandes filtrées par statut, ville ou montant minimum TND (ex: commandes en attente > 200 DT à Sousse).",
        inputSchema: z.object({
          status: z
            .enum([
              "pending",
              "unreachable",
              "confirmed",
              "preparing",
              "ready_to_ship",
              "shipped",
              "out_for_delivery",
              "refused",
              "return_in_progress",
              "delivered",
              "cancelled",
              "returned",
            ])
            .optional(),
          city: z.string().optional(),
          minTotalTnd: z.number().min(0).optional(),
          limit: z.number().int().min(1).max(10).default(5),
        }),
        execute: async ({ status, city, minTotalTnd, limit }) => {
          let q = sb
            .from("orders")
            .select("id, reference, customer_name, city, status, total, created_at")
            .is("archived_at", null)
            .order("created_at", { ascending: false })
            .limit(limit);
          // Cast until `npm run db:types` adds the 0068 statuses to the generated enum.
          if (status) q = q.eq("status", status as Database["public"]["Enums"]["order_status"]);
          if (city) q = q.ilike("city", `%${city}%`);
          if (minTotalTnd != null) q = q.gte("total", minTotalTnd);
          const { data: rows } = await q;
          for (const r of (rows ?? []).slice(0, 3)) {
            links.push({
              label: `${r.reference} (${r.city} · ${Number(r.total).toFixed(3)} DT)`,
              to: "/admin/orders/$orderId",
              params: { orderId: r.id },
            });
          }
          return rows ?? [];
        },
      });
    }

    if (can("inventory.view") || can("products.manage")) {
      tools["find_inventory_alerts"] = tool({
        description:
          "Liste les produits en rupture ou stock critique, ou recherche un produit par nom/SKU.",
        inputSchema: z.object({
          keyword: z.string().optional(),
          onlyLowStock: z.boolean().default(true),
        }),
        execute: async ({ keyword, onlyLowStock }) => {
          const { data: rows } = await sb
            .from("product_variants")
            .select(
              "id, sku, product_id, price, products(id, name_fr, status), inventory(available, low_stock_threshold)",
            )
            .eq("is_active", true)
            .limit(150);

          const matches: { productId: string; name: string; sku: string; available: number }[] = [];
          const kw = keyword?.trim().toLowerCase() ?? "";
          for (const v of rows ?? []) {
            const prod = Array.isArray(v.products) ? v.products[0] : v.products;
            const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
            const available = Number(inv?.available ?? 0);
            const thresh = Number(inv?.low_stock_threshold ?? 5);
            const name = prod?.name_fr ?? v.sku;
            if (kw && !name.toLowerCase().includes(kw) && !v.sku.toLowerCase().includes(kw)) {
              continue;
            }
            if (onlyLowStock && available > thresh) continue;
            matches.push({ productId: prod?.id ?? v.product_id, name, sku: v.sku, available });
          }
          for (const m of matches.slice(0, 3)) {
            links.push({
              label: `${m.name} (${m.available} en stock)`,
              to: "/admin/products/$productId",
              params: { productId: m.productId },
            });
          }
          return matches.slice(0, 10);
        },
      });
    }

    if (can("returns.manage")) {
      tools["find_pending_returns"] = tool({
        description: "Liste les demandes de retour ou d'échange en attente de traitement.",
        inputSchema: z.object({}),
        execute: async () => {
          const { data: rows } = await sb
            .from("returns")
            .select("reference, status, reason, resolution_type, refund_amount")
            .in("status", ["requested", "approved", "received"])
            .order("created_at", { ascending: false })
            .limit(8);
          links.push({ label: "Voir les retours", to: "/admin/returns" });
          return rows ?? [];
        },
      });
    }

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (gate.allowed && gate.config.openaiApiKey) {
      try {
        const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
        const result = await generateText({
          model: openai.chat(gate.config.aiModel),
          tools,
          stopWhen: isStepCount(4),
          system: [
            "Tu es le Copilote Admin rapide de Maison Noura (accessible via Ctrl+K).",
            pageContextNote,
            !canSeeFinance
              ? "RÈGLE RBAC : L'utilisateur n'a pas finances.view. N'évoque aucun coût d'achat ni marge."
              : "",
            data.locale === "ar"
              ? "Réponds très brièvement en arabe (2 à 4 phrases max, sans Markdown **)."
              : "Réponds très brièvement en français (2 à 4 phrases max, puces simples « • », sans Markdown **).",
          ]
            .filter(Boolean)
            .join("\n"),
          prompt: sanitizeUntrustedPromptData(data.query, 400),
          maxRetries: 0,
        });

        const text = result.text.replace(/\*\*/g, "").trim();
        const usage = result.totalUsage ?? result.usage;
        void recordAiUsage({
          authClient: sb,
          feature: "admin_copilot",
          provider: "openai",
          model: gate.config.aiModel,
          promptSummary: data.query.slice(0, 140),
          inputTokens: usage?.inputTokens ?? 0,
          outputTokens: usage?.outputTokens ?? 0,
          latencyMs: Date.now() - startedAt,
          outcome: "success",
          surface: "admin",
        });

        if (text) {
          return {
            mode: "openai",
            answer: text,
            links: links.slice(0, 4),
          };
        }
      } catch {
        // Fall through to deterministic SQL copilot
      }
    }

    // Deterministic RBAC-safe fallback
    const lower = data.query.toLowerCase();
    const parts: string[] = [pageContextNote];

    if (
      (lower.includes("stock") || lower.includes("rupture") || lower.includes("مخزون")) &&
      can("inventory.view")
    ) {
      const { count } = await sb
        .from("inventory")
        .select("variant_id", { count: "exact", head: true })
        .lte("available", 5);
      parts.push(`• ${count ?? 0} variante(s) ont un stock ≤ 5 unités.`);
      links.push({ label: "Ouvrir Stock", to: "/admin/inventory" });
    }
    if (
      (lower.includes("commande") ||
        lower.includes("attente") ||
        lower.includes("cod") ||
        lower.includes("طلب")) &&
      (can("orders.manage") || can("orders.view"))
    ) {
      const { count } = await sb
        .from("orders")
        .select("id", { count: "exact", head: true })
        .is("archived_at", null)
        .eq("status", "pending");
      parts.push(`• ${count ?? 0} commande(s) COD sont actuellement en attente de confirmation.`);
      links.push({ label: "Ouvrir Commandes", to: "/admin/orders" });
    }
    if (
      (lower.includes("retour") || lower.includes("échange") || lower.includes("إرجاع")) &&
      can("returns.manage")
    ) {
      const { count } = await sb
        .from("returns")
        .select("id", { count: "exact", head: true })
        .eq("status", "requested");
      parts.push(`• ${count ?? 0} demande(s) de retour en attente.`);
      links.push({ label: "Ouvrir Retours", to: "/admin/returns" });
    }
    if (parts.length === 1) {
      parts.push(
        data.locale === "ar"
          ? "افتح مركز الذكاء الاصطناعي (AI Center) للتحليل المفصل والرسوم البيانية."
          : "Ouvrez le Centre IA (/admin/ai-center) pour une analyse détaillée multi-domaines avec graphiques.",
      );
      if (can("dashboard.view")) {
        links.push({ label: "Centre IA & Analyste", to: "/admin/ai-center" });
      }
    }

    void recordAiUsage({
      authClient: sb,
      feature: "admin_copilot",
      provider: "local_engine",
      model: "local_sql",
      promptSummary: data.query.slice(0, 140),
      latencyMs: Date.now() - startedAt,
      outcome: gate.allowed ? "fallback" : "blocked",
      surface: "admin",
    });

    return {
      mode: "local_sql",
      answer: parts.join("\n"),
      links: links.slice(0, 4),
    };
  });
