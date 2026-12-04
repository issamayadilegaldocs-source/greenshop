import { describe, expect, it } from "vitest";
import { fitWithin } from "./image-fit";

describe("fitWithin", () => {
  it("scales the longest side down and keeps the ratio", () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
  });
  it("never upscales a small image", () => {
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });
});
