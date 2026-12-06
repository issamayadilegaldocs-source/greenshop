/** Storefront theme tokens: validated before any CSS is written. Pure, shared by server and client. */
export type ThemeFont = "montserrat" | "georgia" | "fraunces" | "ibm_arabic";
export type ThemeRadius = "none" | "sm" | "md" | "lg";

export type ThemeTokens = {
  primary: string;
  primary_foreground: string;
  background: string;
  foreground: string;
  highlight: string;
  highlight_foreground: string;
  font: ThemeFont;
  radius?: ThemeRadius;
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const FONTS: Record<ThemeFont, string> = {
  montserrat: '"Montserrat", "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif',
  georgia: 'Georgia, "IBM Plex Sans Arabic", serif',
  fraunces: '"Fraunces", "IBM Plex Sans Arabic", Georgia, serif',
  ibm_arabic: '"IBM Plex Sans Arabic", "Montserrat", ui-sans-serif, system-ui, sans-serif',
};

const RADII: Record<ThemeRadius, string> = {
  none: "0px",
  sm: "0.25rem",
  md: "0.5rem",
  lg: "1rem",
};

export const DEFAULT_THEME_TOKENS: ThemeTokens = {
  primary: "#000000",
  primary_foreground: "#ffffff",
  background: "#ffffff",
  foreground: "#222222",
  highlight: "#c42020",
  highlight_foreground: "#ffffff",
  font: "montserrat",
  radius: "md",
};

/** Keeps only valid tokens; anything else falls back to the default, so no raw value reaches the CSS. */
export function sanitizeTheme(raw: unknown): ThemeTokens {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const color = (k: keyof Omit<ThemeTokens, "font" | "radius">): string => {
    const v = obj[k];
    return typeof v === "string" && HEX.test(v) ? v : DEFAULT_THEME_TOKENS[k];
  };
  const rawFont = obj["font"];
  const font: ThemeFont =
    typeof rawFont === "string" && rawFont in FONTS ? (rawFont as ThemeFont) : "montserrat";
  const rawRadius = obj["radius"];
  const radius: ThemeRadius =
    typeof rawRadius === "string" && rawRadius in RADII ? (rawRadius as ThemeRadius) : "md";
  return {
    primary: color("primary"),
    primary_foreground: color("primary_foreground"),
    background: color("background"),
    foreground: color("foreground"),
    highlight: color("highlight"),
    highlight_foreground: color("highlight_foreground"),
    font,
    radius,
  };
}

export function themeCss(raw: unknown): string {
  const t = sanitizeTheme(raw);
  const rad = RADII[t.radius ?? "md"];
  return `:root{--primary:${t.primary};--primary-foreground:${t.primary_foreground};--background:${t.background};--foreground:${t.foreground};--highlight:${t.highlight};--highlight-foreground:${t.highlight_foreground};--font-sans:${FONTS[t.font]};--font-display:${FONTS[t.font]};--radius:${rad};}`;
}

export { FONTS as THEME_FONTS, HEX as THEME_HEX, RADII as THEME_RADII };
