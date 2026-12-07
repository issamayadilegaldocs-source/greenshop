/** Storefront theme tokens: validated before any CSS is written. Pure, shared by server and client. */
export type ThemeFont = "montserrat" | "georgia" | "fraunces" | "ibm_arabic";
export type ThemeRadius = "none" | "sm" | "md" | "lg";
export type ThemeShadow = "none" | "sm" | "md" | "lg";
export type ThemeDensity = "compact" | "normal" | "relaxed";

export type ThemeTokens = {
  primary: string;
  primary_foreground: string;
  background: string;
  foreground: string;
  highlight: string;
  highlight_foreground: string;
  card?: string;
  card_foreground?: string;
  muted?: string;
  muted_foreground?: string;
  border?: string;
  font: ThemeFont;
  font_display?: ThemeFont;
  radius?: ThemeRadius;
  shadow?: ThemeShadow;
  density?: ThemeDensity;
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

const SHADOWS: Record<ThemeShadow, string> = {
  none: "none",
  sm: "0 1px 2px 0 rgb(0 0 0 / 0.06)",
  md: "0 4px 12px -2px rgb(0 0 0 / 0.10)",
  lg: "0 12px 28px -6px rgb(0 0 0 / 0.16)",
};

const DENSITIES: Record<ThemeDensity, string> = {
  compact: "1.5rem",
  normal: "2.5rem",
  relaxed: "3.5rem",
};

export const DEFAULT_THEME_TOKENS: Required<ThemeTokens> = {
  primary: "#000000",
  primary_foreground: "#ffffff",
  background: "#ffffff",
  foreground: "#222222",
  highlight: "#c42020",
  highlight_foreground: "#ffffff",
  card: "#ffffff",
  card_foreground: "#222222",
  muted: "#f4f4f5",
  muted_foreground: "#64748b",
  border: "#e4e4e7",
  font: "montserrat",
  font_display: "montserrat",
  radius: "md",
  shadow: "sm",
  density: "normal",
};

type ColorKey =
  | "primary"
  | "primary_foreground"
  | "background"
  | "foreground"
  | "highlight"
  | "highlight_foreground"
  | "card"
  | "card_foreground"
  | "muted"
  | "muted_foreground"
  | "border";

/** Keeps only valid tokens; anything else falls back to the default, so no raw value reaches the CSS. */
export function sanitizeTheme(raw: unknown): Required<ThemeTokens> {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const color = (k: ColorKey, fallback?: string): string => {
    const v = obj[k];
    return typeof v === "string" && HEX.test(v) ? v : (fallback ?? DEFAULT_THEME_TOKENS[k]);
  };
  const rawFont = obj["font"];
  const font: ThemeFont =
    typeof rawFont === "string" && rawFont in FONTS ? (rawFont as ThemeFont) : "montserrat";
  const rawDisplayFont = obj["font_display"];
  const font_display: ThemeFont =
    typeof rawDisplayFont === "string" && rawDisplayFont in FONTS
      ? (rawDisplayFont as ThemeFont)
      : font;
  const rawRadius = obj["radius"];
  const radius: ThemeRadius =
    typeof rawRadius === "string" && rawRadius in RADII ? (rawRadius as ThemeRadius) : "md";
  const rawShadow = obj["shadow"];
  const shadow: ThemeShadow =
    typeof rawShadow === "string" && rawShadow in SHADOWS ? (rawShadow as ThemeShadow) : "sm";
  const rawDensity = obj["density"];
  const density: ThemeDensity =
    typeof rawDensity === "string" && rawDensity in DENSITIES
      ? (rawDensity as ThemeDensity)
      : "normal";

  const background = color("background");
  const foreground = color("foreground");

  return {
    primary: color("primary"),
    primary_foreground: color("primary_foreground"),
    background,
    foreground,
    highlight: color("highlight"),
    highlight_foreground: color("highlight_foreground"),
    card: color("card", background),
    card_foreground: color("card_foreground", foreground),
    muted: color("muted"),
    muted_foreground: color("muted_foreground"),
    border: color("border"),
    font,
    font_display,
    radius,
    shadow,
    density,
  };
}

export function themeCss(raw: unknown): string {
  const t = sanitizeTheme(raw);
  const rad = RADII[t.radius];
  const shd = SHADOWS[t.shadow];
  const gap = DENSITIES[t.density];
  return `:root{--primary:${t.primary};--primary-foreground:${t.primary_foreground};--background:${t.background};--foreground:${t.foreground};--highlight:${t.highlight};--highlight-foreground:${t.highlight_foreground};--card:${t.card};--card-foreground:${t.card_foreground};--muted:${t.muted};--muted-foreground:${t.muted_foreground};--border:${t.border};--font-sans:${FONTS[t.font]};--font-display:${FONTS[t.font_display]};--radius:${rad};--theme-shadow:${shd};--theme-section-gap:${gap};}`;
}

export {
  DENSITIES as THEME_DENSITIES,
  FONTS as THEME_FONTS,
  HEX as THEME_HEX,
  RADII as THEME_RADII,
  SHADOWS as THEME_SHADOWS,
};
