import { expect, it } from "vitest";
import { planTrackingImport } from "./tracking-import";

const ships = [
  { id: "1", tracking_number: "FD1", status: "in_transit" },
  { id: "2", tracking_number: "FD2", status: "delivered" },
  { id: "3", tracking_number: "FD3", status: "in_transit" },
  { id: "4", tracking_number: "FD4", status: "in_transit" },
];

it("sorts a carrier file into updates and problems", () => {
  const r = planTrackingImport(
    "Suivi;Statut\nfd1;Colis perdu en transit\nFD1;Livré\nFD2;En transit\nFD3;En transit\nFD4;??\nZZ9;Livré\n",
    ships,
  );
  expect(r.updates).toEqual([{ id: "1", tracking: "fd1", status: "lost" }]);
  expect([r.unchanged, r.duplicates, r.conflicts.length]).toEqual([1, ["FD1"], 1]);
  expect([r.unknownStatus, r.unknownTracking]).toEqual([["FD4 : ??"], ["ZZ9"]]);
});
