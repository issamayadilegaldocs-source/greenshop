import type { Locale } from "@/lib/i18n";

const BLOG_CATEGORIES: Record<string, [string, string]> = {
  electromenager: ["Électroménager", "الأجهزة المنزلية"],
  audio: ["Audio & Son", "الصوتيات"],
  mode: ["Mode", "الأزياء"],
  maison: ["Maison & Déco", "المنزل والديكور"],
  guides: ["Guides d'achat", "أدلة الشراء"],
};

export function formatBlogCategory(category: string, locale: Locale): string {
  const key = category.trim().toLowerCase();
  const entry = BLOG_CATEGORIES[key];
  if (entry) return locale === "ar" ? entry[1] : entry[0];
  return category;
}

export function formatBlogAuthor(authorName: string, locale: Locale): string {
  if (locale === "ar" && authorName.trim() === "Équipe Maison Noura") {
    return "فريق دار نورة";
  }
  return authorName;
}

export function formatReadingMinutes(minutes: number, locale: Locale): string {
  return locale === "ar" ? `${minutes} دقيقة` : `${minutes} min`;
}
