import { normalizeCarrierStatus, type ShipmentStatus } from "./carrier-adapters";

export type TrackedShipment = { id: string; tracking_number: string | null; status: string };

export type TrackingImport = {
  updates: { id: string; tracking: string; status: ShipmentStatus }[];
  unchanged: number;
  duplicates: string[];
  unknownStatus: string[];
  unknownTracking: string[];
  /** Parcels already closed (delivered, returned) that the file would reopen. */
  conflicts: string[];
};

/** Reads a carrier file with one `tracking number ; status` pair per line, header optional. */
export function planTrackingImport(raw: string, shipments: TrackedShipment[]): TrackingImport {
  const byTracking = new Map(
    shipments.flatMap((s) => (s.tracking_number ? [[s.tracking_number.toUpperCase(), s]] : [])),
  );
  const out: TrackingImport = {
    updates: [],
    unchanged: 0,
    duplicates: [],
    unknownStatus: [],
    unknownTracking: [],
    conflicts: [],
  };
  const seen = new Set<string>();
  const lines = raw
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  lines.forEach((line, i) => {
    const sep = line.includes(";") ? ";" : line.includes("\t") ? "\t" : ",";
    const [tracking = "", label = ""] = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
    const status = normalizeCarrierStatus(label);
    const shipment = byTracking.get(tracking.toUpperCase());
    if (i === 0 && !shipment && !status) return; // header
    if (seen.has(tracking.toUpperCase())) out.duplicates.push(tracking);
    else if (!shipment) out.unknownTracking.push(tracking);
    else if (!status) out.unknownStatus.push(`${tracking} : ${label}`);
    else if (shipment.status === status) out.unchanged += 1;
    else if (shipment.status === "delivered" || shipment.status === "returned_to_origin")
      out.conflicts.push(`${tracking} : ${label}`);
    else out.updates.push({ id: shipment.id, tracking, status });
    seen.add(tracking.toUpperCase());
  });
  return out;
}
