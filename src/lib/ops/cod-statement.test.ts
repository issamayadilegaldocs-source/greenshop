import { describe, expect, it } from "vitest";
import { computeStatementHash, parseCodStatementCsv } from "./cod-statement";

describe("COD statement CSV parser & duplicate hash", () => {
  it("parses semicolon Tunisian carrier CSV with FR headers and millimes", () => {
    const csv = [
      "Suivi;Commande;Montant COD;Frais;Net Versé",
      "TRK-1001;WS2612-001;107,000 DT;7,000;100,000",
      "TRK-1002;WS2612-002;55.500;7.000;48.500",
    ].join("\n");

    const parsed = parseCodStatementCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0]).toEqual({
      tracking_number: "TRK-1001",
      order_reference: "WS2612-001",
      carrier_reported_collected_tnd: 107,
      statement_amount_tnd: 107,
      carrier_fee_tnd: 7,
      net_remitted_tnd: 100,
    });
    expect(parsed.fileHash).toBe(computeStatementHash(csv));
  });

  it("rejects malformed CSV missing tracking and order reference columns", () => {
    const parsed = parseCodStatementCsv("foo,bar\n1,2");
    expect(parsed.lines).toEqual([]);
    expect(parsed.errors[0]).toMatch(/Missing tracking_number/);
  });
});
