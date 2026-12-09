import { supabase } from "@/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type CodStatementInputLine = {
  tracking_number?: string;
  order_reference?: string;
  carrier_reported_collected_tnd: number;
  statement_amount_tnd: number;
  carrier_fee_tnd: number;
  net_remitted_tnd: number;
  note?: string;
};

export type CodStatementImportSummary = {
  ok: boolean;
  import_id: string;
  total_rows: number;
  matched_rows: number;
  partial_rows: number;
  unmatched_rows: number;
  disputed_rows: number;
  duplicate_rows: number;
  total_net_received_tnd: number;
};

export type CodStatementImportRow = {
  id: string;
  provider_id: string | null;
  statement_ref: string;
  file_name: string;
  statement_date: string;
  total_rows: number;
  matched_rows: number;
  partial_rows: number;
  unmatched_rows: number;
  disputed_rows: number;
  duplicate_rows: number;
  total_statement_tnd: number;
  total_fees_tnd: number;
  total_net_received_tnd: number;
  status: "imported" | "reconciled" | "disputed";
  created_at: string;
};

function parseAmount(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const s = String(raw ?? "")
    .replace(/\s+/g, "")
    .replace(/DT|TND/gi, "")
    .replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

/** Deterministic FNV-1a 64-bit-style hex hash for duplicate statement file detection. */
export function computeStatementHash(content: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < content.length; i++) {
    const c = content.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export type ParsedCodStatement = {
  lines: CodStatementInputLine[];
  errors: string[];
  fileHash: string;
};

/** Parse CSV text (comma or semicolon separated) into normalized COD statement lines. */
export function parseCodStatementCsv(csvText: string): ParsedCodStatement {
  const normalized = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const fileHash = computeStatementHash(normalized);
  if (!normalized) {
    return { lines: [], errors: ["Empty CSV file"], fileHash };
  }

  const rawLines = normalized.split("\n").filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) {
    return { lines: [], errors: ["CSV must contain a header row and at least one data row"], fileHash };
  }

  const sep = rawLines[0]!.includes(";") ? ";" : ",";
  const headers = rawLines[0]!.split(sep).map((h) =>
    h
      .replace(/^"|"$/g, "")
      .trim()
      .toLowerCase(),
  );

  const findCol = (patterns: RegExp[]) => headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const trackingCol = findCol([/track/, /suivi/, /colis/, /awb/, /barcode/]);
  const orderCol = findCol([/order/, /commande/, /ref/, /num/]);
  const collectedCol = findCol([/collect/, /cod/, /montant/, /amount/, /brut/]);
  const feeCol = findCol([/fee/, /frais/, /commission/, /retenue/]);
  const netCol = findCol([/net/, /vers/, /remit/, /recu/, /reçu/]);
  const noteCol = findCol([/note/, /motif/, /comment/]);

  const errors: string[] = [];
  if (trackingCol === -1 && orderCol === -1) {
    errors.push("Missing tracking_number or order_reference column");
    return { lines: [], errors, fileHash };
  }

  const lines: CodStatementInputLine[] = [];
  for (let i = 1; i < rawLines.length; i++) {
    const cols = rawLines[i]!.split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
    const tracking = trackingCol >= 0 ? cols[trackingCol] || undefined : undefined;
    const orderRef = orderCol >= 0 ? cols[orderCol] || undefined : undefined;
    if (!tracking && !orderRef) {
      errors.push(`Row ${i + 1}: missing tracking and order reference`);
      continue;
    }
    const collected = collectedCol >= 0 ? parseAmount(cols[collectedCol]) : 0;
    const fee = feeCol >= 0 ? parseAmount(cols[feeCol]) : 0;
    const net = netCol >= 0 ? parseAmount(cols[netCol]) : Math.max(0, Math.round((collected - fee) * 1000) / 1000);
    const note = noteCol >= 0 ? cols[noteCol] || undefined : undefined;

    const line: CodStatementInputLine = {
      carrier_reported_collected_tnd: collected || net + fee,
      statement_amount_tnd: collected || net + fee,
      carrier_fee_tnd: fee,
      net_remitted_tnd: net,
    };
    if (tracking) line.tracking_number = tracking;
    if (orderRef) line.order_reference = orderRef;
    if (note) line.note = note;
    lines.push(line);
  }

  return { lines, errors, fileHash };
}

export async function importCodStatementRpc(params: {
  providerId: string | null;
  statementRef: string;
  fileName: string;
  fileHash: string;
  statementDate: string;
  lines: CodStatementInputLine[];
}): Promise<CodStatementImportSummary> {
  const { data, error } = await db.rpc("import_cod_statement", {
    _provider_id: params.providerId,
    _statement_ref: params.statementRef,
    _file_name: params.fileName,
    _file_hash: params.fileHash,
    _statement_date: params.statementDate,
    _lines: params.lines,
  });
  if (error) throw error;
  return data as CodStatementImportSummary;
}

export async function fetchCodStatementImports(): Promise<CodStatementImportRow[]> {
  const { data, error } = await db
    .from("cod_statement_imports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  return (data ?? []) as CodStatementImportRow[];
}
