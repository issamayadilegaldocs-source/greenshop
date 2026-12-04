import { expect, it } from "vitest";
import { withDrafts } from "./home-drafts";

it("lays a draft over its own block only", () => {
  const live = [
    { id: "a", title_fr: "A" },
    { id: "b", title_fr: "B" },
  ];
  expect(withDrafts(live, [{ section_id: "b", patch: { title_fr: "B2" } }])).toEqual([
    { id: "a", title_fr: "A" },
    { id: "b", title_fr: "B2" },
  ]);
  expect(withDrafts(live, undefined)).toEqual(live);
});
