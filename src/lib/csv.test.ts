import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("dates the extract, escapes quotes and neutralises formulas but not negative numbers", () => {
    const csv = toCsv(["a", "b"], [['=HYPERLINK("x")', -3]], new Date("2026-12-03T00:00:00Z"));
    expect(csv).toBe(
      '\uFEFF"Extrait le";"2026-12-03T00:00:00.000Z"\r\n"a";"b"\r\n"\'=HYPERLINK(""x"")";"-3"',
    );
  });
});
