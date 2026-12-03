import { describe, expect, it } from "vitest";
import { parseUtm } from "./attribution";

describe("parseUtm", () => {
  it("reads a campaign link and ignores ordinary URLs", () => {
    expect(parseUtm("?utm_source=instagram&utm_medium=influencer&utm_campaign=NOURA10")).toEqual({
      source: "instagram",
      medium: "influencer",
      campaign: "NOURA10",
    });
    expect(parseUtm("?q=robe&utm_medium=x")).toBeNull();
    expect(parseUtm(`?utm_source=${"a".repeat(300)}`)?.source).toHaveLength(100);
  });
});
