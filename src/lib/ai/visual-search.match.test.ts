import { describe, expect, it } from "vitest";
import { filenameKeywords, rankByKeywords } from "./visual-search.match";

const catalog = [
  { id: "1", name_fr: "Robe midi", name_ar: "فستان", description_fr: null },
  { id: "2", name_fr: "Baskets en daim", name_ar: null, description_fr: "Chaussures" },
];

describe("photo search matching", () => {
  it("returns nothing rather than arbitrary products when no keyword matches", () => {
    expect(rankByKeywords(catalog, ["0001"])).toEqual([]);
    expect(rankByKeywords(catalog, [])).toEqual([]);
  });

  it("returns only the matching products", () => {
    expect(rankByKeywords(catalog, ["baskets"]).map((p) => p.id)).toEqual(["2"]);
  });

  it("ignores camera file names and keeps real words", () => {
    expect(filenameKeywords("IMG_20261203_0001.png")).toEqual([]);
    expect(filenameKeywords("robe-rouge.jpg")).toEqual(["robe", "rouge"]);
  });
});
