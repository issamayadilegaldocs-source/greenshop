/** Status colour pairs built on the admin theme tokens (light and dark). */
export const TONE = {
  err: "bg-destructive/10 text-destructive",
  warn: "bg-warning/10 text-warning",
  info: "bg-info/10 text-info",
  ok: "bg-success/10 text-success",
  neutral: "bg-muted text-foreground",
} as const;

export type Tone = keyof typeof TONE;

export const TONE_DOT: Record<Tone, string> = {
  err: "bg-destructive",
  warn: "bg-warning",
  info: "bg-info",
  ok: "bg-success",
  neutral: "bg-input",
};

export const PANEL = "rounded-xl border border-border bg-card";
