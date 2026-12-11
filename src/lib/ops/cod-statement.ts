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

export type CodColumnMapping = {
  trackingCol?: number;
  orderCol?: number;
  collectedCol?: number;
  feeCol?: number;
  netCol?: number;
  noteCol?: number;
};

export type ParsedCodStatement = {
  lines: CodStatementInputLine[];
  errors: string[];
  fileHash: string;
  headers: string[];
  detectedMapping: Required<CodColumnMapping>;
};

export type CodStatementLineRow = {
  id: string;
  import_id: string;
  row_index: number;
  tracking_number: string | null;
  order_reference: string | null;
  carrier_reported_collected_tnd: number;
  statement_amount_tnd: number;
  carrier_fee_tnd: number;
  net_remitted_tnd: number;
  shipment_id: string | null;
  order_id: string | null;
  expected_cod_due_tnd: number;
  variance_tnd: number;
  match_status: "matched" | "partial" | "disputed" | "unmatched" | "duplicate";
  note: string | null;
  created_at: string;
};

/** Parse CSV text (comma or semicolon separated) into normalized COD statement lines. */
export function parseCodStatementCsv(
  csvText: string,
  override?: CodColumnMapping,
): ParsedCodStatement {
  const normalized = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const fileHash = computeStatementHash(normalized);
  const emptyMapping: Required<CodColumnMapping> = {
    trackingCol: -1,
    orderCol: -1,
    collectedCol: -1,
    feeCol: -1,
    netCol: -1,
    noteCol: -1,
  };
  if (!normalized) {
    return {
      lines: [],
      errors: ["Empty CSV file"],
      fileHash,
      headers: [],
      detectedMapping: emptyMapping,
    };
  }

  const rawLines = normalized.split("\n").filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) {
    return {
      lines: [],
      errors: ["CSV must contain a header row and at least one data row"],
      fileHash,
      headers: [],
      detectedMapping: emptyMapping,
    };
  }

  const sep = rawLines[0]!.includes(";") ? ";" : ",";
  const rawHeaders = rawLines[0]!.split(sep).map((h) => h.replace(/^"|"$/g, "").trim());
  const headers = rawHeaders.map((h) => h.toLowerCase());

  const findCol = (patterns: RegExp[]) => headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const trackingCol =
    override?.trackingCol !== undefined
      ? override.trackingCol
      : findCol([/track/, /suivi/, /colis/, /awb/, /barcode/]);
  const orderCol =
    override?.orderCol !== undefined
      ? override.orderCol
      : findCol([/order/, /commande/, /ref/, /num/]);
  const collectedCol =
    override?.collectedCol !== undefined
      ? override.collectedCol
      : findCol([/collect/, /cod/, /montant/, /amount/, /brut/]);
  const feeCol =
    override?.feeCol !== undefined
      ? override.feeCol
      : findCol([/fee/, /frais/, /commission/, /retenue/]);
  const netCol =
    override?.netCol !== undefined
      ? override.netCol
      : findCol([/net/, /vers/, /remit/, /recu/, /reçu/]);
  const noteCol =
    override?.noteCol !== undefined ? override.noteCol : findCol([/note/, /motif/, /comment/]);

  const detectedMapping: Required<CodColumnMapping> = {
    trackingCol,
    orderCol,
    collectedCol,
    feeCol,
    netCol,
    noteCol,
  };

  const errors: string[] = [];
  if (trackingCol === -1 && orderCol === -1) {
    errors.push("Missing tracking_number or order_reference column");
    return { lines: [], errors, fileHash, headers: rawHeaders, detectedMapping };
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
    const net =
      netCol >= 0
        ? parseAmount(cols[netCol])
        : Math.max(0, Math.round((collected - fee) * 1000) / 1000);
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

  return { lines, errors, fileHash, headers: rawHeaders, detectedMapping };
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

export async function fetchOpenCodStatementLines(): Promise<CodStatementLineRow[]> {
  const { data, error } = await db
    .from("cod_statement_lines")
    .select("*")
    .in("match_status", ["unmatched", "disputed"])
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as CodStatementLineRow[];
}

export async function resolveCodStatementLineRpc(params: {
  lineId: string;
  action: "match" | "resolve_dispute" | "ignore";
  shipmentId?: string | null | undefined;
  note?: string | null | undefined;
}): Promise<{ ok: boolean; line_id: string; match_status: string; variance_tnd?: number }> {
  const { data, error } = await db.rpc("resolve_cod_statement_line", {
    _line_id: params.lineId,
    _action: params.action,
    _shipment_id: params.shipmentId ?? null,
    _note: params.note ?? null,
  });
  if (error) throw error;
  return data;
}
