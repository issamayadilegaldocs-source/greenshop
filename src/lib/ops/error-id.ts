/** Short, stable reference for one error message: shown on screen and written beside the report. */
export function errorId(error: unknown): string {
  const text =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return `E-${(h >>> 0).toString(16).padStart(8, "0")}`;
}
