/** Semicolon CSV that spreadsheets open directly; the first line says when it was extracted. */
export function toCsv(header: string[], rows: unknown[][], extractedAt = new Date()): string {
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    // A customer-typed value must never run as a spreadsheet formula.
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [["Extrait le", extractedAt.toISOString()], header, ...rows];
  return "\uFEFF" + lines.map((l) => l.map(cell).join(";")).join("\r\n");
}

/** Same content as the CSV, as a real XLSX file; numbers stay numbers. */
export async function downloadXlsx(
  name: string,
  rows: (string | number)[][],
  extractedAt = new Date(),
): Promise<void> {
  const writeXlsxFile = (await import("write-excel-file/browser")).default;
  const sheet = [["Extrait le", extractedAt.toISOString()], ...rows].map((r) =>
    r.map((v) => (typeof v === "number" ? { type: Number, value: v } : { type: String, value: v })),
  );
  await writeXlsxFile(sheet, {}).toFile(`${name}-${extractedAt.toISOString().slice(0, 10)}.xlsx`);
}

export function downloadCsv(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
