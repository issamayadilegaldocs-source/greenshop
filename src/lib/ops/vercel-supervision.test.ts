import { describe, expect, it } from "vitest";
import { parseVercelDeployments } from "./vercel-supervision";

describe("Vercel supervision parser (F-44)", () => {
  it("returns empty array for invalid or empty payloads", () => {
    expect(parseVercelDeployments(null)).toEqual([]);
    expect(parseVercelDeployments({})).toEqual([]);
    expect(parseVercelDeployments({ deployments: "bad" })).toEqual([]);
  });

  it("extracts typed deployment summaries with commit metadata", () => {
    const rows = parseVercelDeployments({
      deployments: [
        {
          uid: "dpl_123",
          url: "greenshop-abc.vercel.app",
          readyState: "READY",
          target: "production",
          created: 1733590000000,
          meta: {
            githubCommitSha: "6642bd2123456",
            githubCommitMessage: "feat: release v2",
          },
        },
        {
          uid: "dpl_456",
          url: "greenshop-err.vercel.app",
          state: "WEIRD_STATE",
        },
      ],
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      uid: "dpl_123",
      url: "greenshop-abc.vercel.app",
      state: "READY",
      target: "production",
      createdAt: 1733590000000,
      commitMessage: "feat: release v2",
      commitSha: "6642bd2",
    });
    expect(rows[1]?.state).toBe("UNKNOWN");
    expect(rows[1]?.target).toBe("preview");
  });
});
