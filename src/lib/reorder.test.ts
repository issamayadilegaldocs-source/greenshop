import { expect, it } from "vitest";
import { reorder } from "./reorder";

it("moves an item both ways and ignores positions outside the list", () => {
  expect(reorder(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  expect(reorder(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  expect(reorder(["a", "b"], 0, 5)).toEqual(["a", "b"]);
});
