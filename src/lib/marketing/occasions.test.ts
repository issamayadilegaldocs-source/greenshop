import { describe, expect, it } from "vitest";
import { occasionEnd } from "./occasions";

describe("occasionEnd", () => {
  it("counts the start day as day 1", () => {
    expect(occasionEnd("2026-03-01", 30)).toBe("2026-03-30");
  });
  it("crosses month and year boundaries", () => {
    expect(occasionEnd("2026-12-28", 7)).toBe("2027-01-03");
  });
  it("a one-day occasion ends the day it starts", () => {
    expect(occasionEnd("2026-07-25", 1)).toBe("2026-07-25");
  });
});
