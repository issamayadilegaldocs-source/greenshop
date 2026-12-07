/**
 * F-44: Pure Vercel supervision payload parser & status formatter.
 * Used by vercel-supervision.functions.ts and QuotaCard.tsx.
 */

export type VercelDeploymentItem = {
  uid: string;
  url: string;
  state: "READY" | "BUILDING" | "ERROR" | "CANCELED" | "QUEUED" | "INITIALIZING" | "UNKNOWN";
  target: string;
  createdAt: number;
  commitMessage: string;
  commitSha: string;
};

export type VercelSupervisionStatus = {
  configured: boolean;
  error?: string;
  runtime: {
    env: string;
    region: string;
    commitSha: string;
    nodeVersion: string;
  };
  deployments: VercelDeploymentItem[];
};

const VALID_STATES = new Set([
  "READY",
  "BUILDING",
  "ERROR",
  "CANCELED",
  "QUEUED",
  "INITIALIZING",
]);

/** Safely parses a Vercel `/v6/deployments` JSON response into typed deployment summaries. */
export function parseVercelDeployments(raw: unknown): VercelDeploymentItem[] {
  const list = (raw as { deployments?: unknown } | null | undefined)?.deployments;
  if (!Array.isArray(list)) return [];

  return list.slice(0, 10).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const e = entry as Record<string, unknown>;
    const uid = typeof e["uid"] === "string" ? e["uid"] : "";
    const url = typeof e["url"] === "string" ? e["url"] : "";
    if (!uid) return [];
    const rawState = String(e["readyState"] ?? e["state"] ?? "UNKNOWN").toUpperCase();
    const state = (
      VALID_STATES.has(rawState) ? rawState : "UNKNOWN"
    ) as VercelDeploymentItem["state"];
    const meta = (e["meta"] && typeof e["meta"] === "object"
      ? (e["meta"] as Record<string, unknown>)
      : {}) as Record<string, unknown>;
    const commitMessage = String(meta["githubCommitMessage"] ?? meta["gitCommitMessage"] ?? "").slice(
      0,
      120,
    );
    const commitSha = String(meta["githubCommitSha"] ?? meta["gitCommitSha"] ?? "").slice(0, 7);
    const createdAt = typeof e["created"] === "number" ? e["created"] : Date.now();
    const target = typeof e["target"] === "string" ? e["target"] : "preview";
    return [{ uid, url, state, target, createdAt, commitMessage, commitSha }];
  });
}
