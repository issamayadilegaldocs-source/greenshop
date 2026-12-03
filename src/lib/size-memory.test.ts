import { beforeEach, describe, expect, it } from "vitest";
import { isSizeAxis, readSizes, writeSizes } from "./size-memory";

describe("size memory", () => {
  beforeEach(() => localStorage.clear());
  it("detects size axes only", () => {
    expect(isSizeAxis({ name_fr: "Pointure" })).toBe(true);
    expect(isSizeAxis({ name_fr: "Couleur" })).toBe(false);
  });
  it("round-trips without duplicates and survives junk", () => {
    writeSizes(["M", "M", "38"]);
    expect(readSizes()).toEqual(["M", "38"]);
    localStorage.setItem("mn_sizes", "{oops");
    expect(readSizes()).toEqual([]);
  });
});
