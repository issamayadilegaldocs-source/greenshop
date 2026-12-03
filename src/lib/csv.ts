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

export function downloadCsv(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
