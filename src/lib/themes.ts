/** Storefront theme tokens: validated before any CSS is written. Pure, shared by server and client. */
export type ThemeTokens = {
  primary: string;
  primary_foreground: string;
  background: string;
  foreground: string;
  highlight: string;
  highlight_foreground: string;
  font: "montserrat" | "georgia";
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const FONTS: Record<ThemeTokens["font"], string> = {
  montserrat: '"Montserrat", "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif',
  georgia: 'Georgia, "IBM Plex Sans Arabic", serif',
};

export const DEFAULT_THEME_TOKENS: ThemeTokens = {
  primary: "#000000",
  primary_foreground: "#ffffff",
  background: "#ffffff",
  foreground: "#222222",
  highlight: "#c42020",
  highlight_foreground: "#ffffff",
  font: "montserrat",
};

/** Keeps only valid tokens; anything else falls back to the default, so no raw value reaches the CSS. */
export function sanitizeTheme(raw: unknown): ThemeTokens {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const color = (k: keyof Omit<ThemeTokens, "font">): string => {
    const v = obj[k];
    return typeof v === "string" && HEX.test(v) ? v : DEFAULT_THEME_TOKENS[k];
  };
  return {
    primary: color("primary"),
    primary_foreground: color("primary_foreground"),
    background: color("background"),
    foreground: color("foreground"),
    highlight: color("highlight"),
    highlight_foreground: color("highlight_foreground"),
    font: obj["font"] === "georgia" ? "georgia" : "montserrat",
  };
}

export function themeCss(raw: unknown): string {
  const t = sanitizeTheme(raw);
  return `:root{--primary:${t.primary};--primary-foreground:${t.primary_foreground};--background:${t.background};--foreground:${t.foreground};--highlight:${t.highlight};--highlight-foreground:${t.highlight_foreground};--font-sans:${FONTS[t.font]};--font-display:${FONTS[t.font]};}`;
}

export { FONTS as THEME_FONTS, HEX as THEME_HEX };
