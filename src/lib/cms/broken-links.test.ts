import { describe, expect, it } from "vitest";
import { auditCmsBlocks } from "./broken-links";

describe("F-14 / F-05: CMS broken link, image & placeholder audit", () => {
  it("flags invalid URLs, empty images, and placeholder text", () => {
    const issues = auditCmsBlocks([
      { key: "hero", title_fr: "À renseigner", image_url: "ftp://bad", cta_url: "/shop" },
      {
        key: "banner",
        title_fr: "Collection Été",
        image_url: "https://cdn.noura.tn/hero.webp",
        cta_url: "/shop",
      },
    ]);
    expect(issues.map((i) => `${i.blockKey}:${i.issue}`)).toEqual([
      "hero:invalid_url",
      "hero:placeholder_text",
    ]);
  });
});
