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

  it("writes CSS only from validated values including Fraunces font and radius tokens (F-49)", () => {
    const css = themeCss({
      primary: "#123456",
      font: "georgia",
      font_display: "fraunces",
      radius: "lg",
      shadow: "md",
      density: "relaxed",
      card: "#fafaf9",
      border: "#d6d3d1",
      muted: "#f5f5f4",
    });
    expect(css).toContain("--primary:#123456");
    expect(css).toContain("--card:#fafaf9");
    expect(css).toContain("--border:#d6d3d1");
    expect(css).toContain("--muted:#f5f5f4");
    expect(css).toContain("Georgia");
    expect(css).toContain("Fraunces");
    expect(css).toContain("--radius:1rem");
    expect(css).toContain("--theme-shadow:");
    expect(css).toContain("--theme-section-gap:3.5rem");
    expect(css).not.toContain("display:none");

    const f = sanitizeTheme({ font: "fraunces", radius: "evil", shadow: "evil", density: "evil" });
    expect(f.font).toBe("fraunces");
    expect(f.font_display).toBe("fraunces");
    expect(f.radius).toBe("md");
    expect(f.shadow).toBe("sm");
    expect(f.density).toBe("normal");
  });
});
