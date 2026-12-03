/** Goods origin comes from stock lots: products carry none. Any imported lot makes it "IMPORT". */
export function originOf(lots: { origin_type?: string | null }[] | null | undefined): string {
  return lots?.some((l) => l.origin_type === "IMPORT") ? "IMPORT" : "LOCAL";
}
