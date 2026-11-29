import { describe, expect, it } from "vitest";
import { formatBlogAuthor, formatBlogCategory, formatReadingMinutes } from "./blog-i18n";

describe("blog-i18n helpers", () => {
  it("translates known blog categories in FR and AR", () => {
    expect(formatBlogCategory("electromenager", "fr")).toBe("Électroménager");
    expect(formatBlogCategory("electromenager", "ar")).toBe("الأجهزة المنزلية");
    expect(formatBlogCategory("audio", "fr")).toBe("Audio & Son");
    expect(formatBlogCategory("audio", "ar")).toBe("الصوتيات");
    expect(formatBlogCategory("mode", "ar")).toBe("الأزياء");
    expect(formatBlogCategory("maison", "ar")).toBe("المنزل والديكور");
    expect(formatBlogCategory("guides", "ar")).toBe("أدلة الشراء");
    expect(formatBlogCategory("custom-cat", "ar")).toBe("custom-cat");
  });

  it("translates Maison Noura author name in AR", () => {
    expect(formatBlogAuthor("Équipe Maison Noura", "fr")).toBe("Équipe Maison Noura");
    expect(formatBlogAuthor("Équipe Maison Noura", "ar")).toBe("فريق دار نورة");
    expect(formatBlogAuthor("Autre Auteur", "ar")).toBe("Autre Auteur");
  });

  it("formats reading minutes in FR and AR", () => {
    expect(formatReadingMinutes(3, "fr")).toBe("3 min");
    expect(formatReadingMinutes(3, "ar")).toBe("3 دقيقة");
  });
});
