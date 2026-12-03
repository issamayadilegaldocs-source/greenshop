import { describe, expect, it } from "vitest";
import { parseMeasures, readFit } from "./fit";

const spec = (name_fr: string, value_fr: string) => ({
  name_fr,
  name_ar: null,
  value_fr,
  value_ar: "",
});

describe("readFit", () => {
  it("places the cut on a 5-step scale", () => {
    const level = (v: string) => readFit([spec("Coupe", v)]).cut?.level;
    expect(level("Très petit")).toBe(0);
    expect(level("Taille petit")).toBe(1);
    expect(level("Taille normalement")).toBe(2);
    expect(level("Taille grand")).toBe(3);
    expect(level("Très grand")).toBe(4);
  });
  it("stays hidden without usable data", () => {
    expect(readFit([spec("Coupe", "Évasée")])).toEqual({ cut: null, model: null, measures: null });
  });
  it("finds the model spec", () => {
    expect(readFit([spec("Mannequin", "1,75 m, porte du S")]).model?.value_fr).toBe(
      "1,75 m, porte du S",
    );
  });
});

describe("parseMeasures", () => {
  it("splits one line per size", () => {
    expect(parseMeasures("S : poitrine 88 cm ; M: poitrine 92 cm;")).toEqual([
      { size: "S", text: "poitrine 88 cm" },
      { size: "M", text: "poitrine 92 cm" },
    ]);
    expect(parseMeasures("Taille unique")).toEqual([{ size: "", text: "Taille unique" }]);
  });
});
