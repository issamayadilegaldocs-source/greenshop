import { expect, it } from "vitest";
import { supportMetrics } from "./support-metrics";

it("measures response, resolution and satisfaction, and says nothing without data", () => {
  expect(supportMetrics([]).firstResponseHours).toBeNull();
  const base = {
    created_at: "2026-12-01T00:00:00Z",
    due_at: "2026-12-02T00:00:00Z",
    reopened_count: 0,
    satisfaction: null,
  };
  const m = supportMetrics([
    {
      ...base,
      first_response_at: "2026-12-01T02:00:00Z",
      resolved_at: "2026-12-01T10:00:00Z",
      satisfaction: 4,
    },
    { ...base, first_response_at: "2026-12-03T00:00:00Z", resolved_at: null, reopened_count: 1 },
  ]);
  expect(m).toEqual({
    firstResponseHours: 25,
    resolutionHours: 10,
    answeredInTimePct: 50,
    reopened: 1,
    satisfaction: 4,
  });
});
