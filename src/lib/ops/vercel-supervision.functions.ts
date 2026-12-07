import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseVercelDeployments, type VercelSupervisionStatus } from "./vercel-supervision";

/**
 * F-44: Admin server function returning Vercel runtime info and latest deployments
 * when VERCEL_API_TOKEN & VERCEL_PROJECT_ID are configured in server environment variables.
 */
export const getVercelSupervision = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VercelSupervisionStatus> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: isStaffRes, error } = await (context.supabase as any).rpc("is_staff");
    if (error || !isStaffRes) {
      throw new Error("Accès refusé : réservé à l'équipe d'administration.");
    }

    const runtime = {
      env: process.env["VERCEL_ENV"] || process.env["NODE_ENV"] || "development",
      region: process.env["VERCEL_REGION"] || "local",
      commitSha: (process.env["VERCEL_GIT_COMMIT_SHA"] || "").slice(0, 7) || "—",
      nodeVersion: process.version,
    };

    const token = process.env["VERCEL_API_TOKEN"]?.trim();
    const projectId = process.env["VERCEL_PROJECT_ID"]?.trim();
    const teamId = process.env["VERCEL_TEAM_ID"]?.trim();

    if (!token || !projectId) {
      return { configured: false, runtime, deployments: [] };
    }

    try {
      const qs = new URLSearchParams({ projectId, limit: "5" });
      if (teamId) qs.set("teamId", teamId);
      const res = await fetch(`https://api.vercel.com/v6/deployments?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        return {
          configured: true,
          error: `Vercel API HTTP ${res.status}`,
          runtime,
          deployments: [],
        };
      }
      const json = await res.json();
      return {
        configured: true,
        runtime,
        deployments: parseVercelDeployments(json),
      };
    } catch (err) {
      return {
        configured: true,
        error: err instanceof Error ? err.message : "Erreur de connexion Vercel API",
        runtime,
        deployments: [],
      };
    }
  });
