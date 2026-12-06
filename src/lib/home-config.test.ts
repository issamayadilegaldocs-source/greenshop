import { describe, expect, it } from "vitest";
import {
  categoryRow,
  deviceVisibilityClass,
  fromTunisInput,
  homeImages,
  homeOrder,
  homeSlides,
  imageFor,
  isShown,
  parseFooterConfig,
  safeHref,
  toTunisInput,
} from "./home-config";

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

it("shows a block only between its dates, entered in Tunis time", () => {
  const start = fromTunisInput("2026-12-10T08:00");
  expect(start).toBe("2026-12-10T07:00:00.000Z");
  expect(toTunisInput(start)).toBe("2026-12-10T08:00");
  const block = {
    section_key: "banner_x",
    is_enabled: true,
    config: { visible_from: start, visible_until: fromTunisInput("2026-12-12T00:00") },
  };
  const at = (iso: string) => isShown(block, Date.parse(iso));
  expect([
    at("2026-12-10T06:59:00Z"),
    at("2026-12-10T07:00:00Z"),
    at("2026-12-11T23:00:00Z"),
  ]).toEqual([false, true, false]);
  expect(isShown({ ...block, config: { visible_from: "" } })).toBe(true);
});

it("parses configurable footer labels & device visibility classes (F-13)", () => {
  expect(deviceVisibilityClass({})).toBe("");
  expect(deviceVisibilityClass({ device_visibility: "mobile" })).toBe("lg:hidden");
  expect(deviceVisibilityClass({ device_visibility: "desktop" })).toBe("hidden lg:block");

  const def = parseFooterConfig(null);
  expect(def.col1_title_fr).toBe("Mon compte");
  expect(def.address_fr).toBe("Tunis, Tunisie");

  const custom = parseFooterConfig({
    col3_title_fr: "Service client",
    address_fr: "Les Berges du Lac 2, Tunis",
    hours_fr: "Lun-Sam 9h-18h",
    show_newsletter: false,
  });
  expect(custom.col3_title_fr).toBe("Service client");
  expect(custom.address_fr).toBe("Les Berges du Lac 2, Tunis");
  expect(custom.hours_fr).toBe("Lun-Sam 9h-18h");
  expect(custom.show_newsletter).toBe(false);
});
