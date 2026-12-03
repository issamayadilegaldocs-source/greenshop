import { describe, expect, it } from "vitest";
import { originOf } from "./origin";

describe("originOf", () => {
  it("is imported as soon as one lot is", () => {
    expect(originOf([{ origin_type: "LOCAL" }, { origin_type: "IMPORT" }])).toBe("IMPORT");
    expect(originOf([])).toBe("LOCAL");
    expect(originOf(null)).toBe("LOCAL");
  });
});
