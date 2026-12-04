import { describe, expect, it } from "vitest";
import { sanitizeTheme, themeCss, DEFAULT_THEME_TOKENS } from "@/lib/themes";

describe("theme tokens", () => {
  it("drops anything that is not a 6-digit hex colour or a known font", () => {
    const t = sanitizeTheme({
      primary: "red;}body{display:none",
      highlight: "#e0301e",
      font: "comic",
    });
    expect(t.primary).toBe(DEFAULT_THEME_TOKENS.primary);
    expect(t.highlight).toBe("#e0301e");
    expect(t.font).toBe("montserrat");
  });

  it("writes CSS only from validated values", () => {
    const css = themeCss({ primary: "#123456", font: "georgia" });
    expect(css).toContain("--primary:#123456");
    expect(css).toContain("Georgia");
    expect(css).not.toContain("display:none");
  });
});
