import { describe, expect, it } from "vitest";
import { buildMetaEventId } from "./meta-dedup";

describe("F-37: Meta Pixel / CAPI event_id deduplication", () => {
  it("produces identical deterministic event_id for browser Pixel and server CAPI", () => {
    const browserId = buildMetaEventId("Purchase", "WS2612-000123");
    const capiId = buildMetaEventId("Purchase", "WS2612-000123");
    expect(browserId).toBe(capiId);
    expect(browserId).toBe("mn_purchase_WS2612-000123");
  });

  it("sanitizes special characters safely", () => {
    expect(buildMetaEventId("PageView", "/product/robe-lin?lang=ar")).toBe(
      "mn_pageview_productrobe-linlangar",
    );
  });
});
