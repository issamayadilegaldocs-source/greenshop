import { describe, expect, it } from "vitest";
import { categoryRow, homeImages, homeOrder, homeSlides, imageFor, safeHref } from "./home-config";

describe("home page content saved from the admin", () => {
  it("keeps the built-in content when nothing or garbage is saved", () => {
    for (const config of [undefined, null, {}, "x", { slides: "x", items: 3 }]) {
      expect(homeSlides(config)).toEqual([]);
      expect(homeImages(config)).toEqual([]);
      expect(categoryRow(config)).toEqual({ slug: "", sort: "new", sale: false });
    }
  });

  it("drops entries without a usable picture and neutralises dangerous links", () => {
    const slides = homeSlides({
      slides: [
        { image_fr: "javascript:alert(1)" },
        { title_fr: "sans image" },
        { image_fr: "https://x.tn/a.jpg", link: "javascript:alert(1)" },
      ],
    });
    expect(slides).toHaveLength(1);
    expect(slides[0]!.link).toBe("/shop");
  });

  it("keeps long signed picture links in both languages", () => {
    const signed = `https://x.supabase.co/storage/v1/object/sign/catalog/home/a.jpg?token=${"t".repeat(400)}`;
    const [item] = homeImages({ items: [{ image_fr: signed, image_ar: signed, link: "/shop" }] });
    expect(item).toMatchObject({ image_fr: signed, image_ar: signed });
  });

  it("accepts only site paths and https links", () => {
    expect(safeHref("/shop?c=femme&sale=true")).toBe("/shop?c=femme&sale=true");
    expect(safeHref("https://exemple.tn/page")).toBe("https://exemple.tn/page");
    for (const bad of ["//evil.tn", "/\\evil.tn", "http://x.tn", " data:text/html,x", 4]) {
      expect(safeHref(bad)).toBe("/shop");
    }
  });

  it("uses the French picture when there is no Arabic one", () => {
    expect(imageFor({ image_fr: "/a.jpg", image_ar: "" }, "ar")).toBe("/a.jpg");
    expect(imageFor({ image_fr: "/a.jpg", image_ar: "/b.jpg" }, "ar")).toBe("/b.jpg");
  });

  it("appends the built-in rows only while the table has none", () => {
    const old = ["featured_categories", "hero_banner", "newsletter"].map((section_key) => ({
      section_key,
      is_enabled: true,
    }));
    const keys = homeOrder(old).map((s) => s.section_key);
    expect(keys.slice(0, 3)).toEqual(["featured_categories", "hero_banner", "newsletter"]);
    expect(keys).toContain("banner_tri");
    expect(keys).toContain("row_beaute");
    const migrated = [...old, { section_key: "row_x", is_enabled: false }];
    expect(homeOrder(migrated).map((s) => s.section_key)).toEqual([
      "featured_categories",
      "hero_banner",
      "newsletter",
    ]);
  });
});
