export const DEFAULT_SITE_URL = "https://greenshop-drab.vercel.app";

export function getSiteUrl(): string {
  const configured = typeof process !== "undefined" ? process.env["VITE_SITE_URL"] : undefined;
  return (configured || DEFAULT_SITE_URL).replace(/\/$/, "");
}

export function canonicalUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${getSiteUrl()}${clean === "/" ? "" : clean}`;
}

/** Build the FR or AR alternate URL for a given path (F-03 hreflang). */
export function localeAlternateUrl(path: string, locale: "fr" | "ar"): string {
  const url = new URL(canonicalUrl(path));
  if (locale === "ar") {
    url.searchParams.set("lang", "ar");
  } else {
    url.searchParams.delete("lang");
  }
  return url.toString();
}

/** Reads ?lang= from a router search object or a query string ("fr" when absent). */
export function searchLocale(search: unknown): "fr" | "ar" {
  if (typeof search === "string")
    return new URLSearchParams(search).get("lang") === "ar" ? "ar" : "fr";
  if (search && typeof search === "object" && (search as Record<string, unknown>)["lang"] === "ar")
    return "ar";
  return "fr";
}

/** Canonical + bidirectional FR/AR hreflang <link> descriptors for TanStack Router head(). */
export function buildHreflangLinks(
  path: string,
  search?: unknown,
): { rel: string; hrefLang?: string; href: string }[] {
  const frUrl = localeAlternateUrl(path, "fr");
  const arUrl = localeAlternateUrl(path, "ar");
  // The Arabic page is its own canonical, otherwise search engines treat it as a copy of the French one.
  return [
    { rel: "canonical", href: searchLocale(search) === "ar" ? arUrl : frUrl },
    { rel: "alternate", hrefLang: "fr-TN", href: frUrl },
    { rel: "alternate", hrefLang: "fr", href: frUrl },
    { rel: "alternate", hrefLang: "ar-TN", href: arUrl },
    { rel: "alternate", hrefLang: "ar", href: arUrl },
    { rel: "alternate", hrefLang: "x-default", href: frUrl },
  ];
}

/** Bilingual title, description, and OpenGraph meta tags for FR and ?lang=ar (F-03). */
export function buildBilingualSeoMeta(input: {
  search?: unknown;
  titleFr: string;
  titleAr: string;
  descriptionFr: string;
  descriptionAr: string;
  image?: string | null | undefined;
}) {
  const isAr = searchLocale(input.search) === "ar";
  const title = isAr ? input.titleAr : input.titleFr;
  const description = (isAr ? input.descriptionAr : input.descriptionFr).slice(0, 160);
  const ogImage = absoluteAssetUrl(input.image);
  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:locale", content: isAr ? "ar_TN" : "fr_TN" },
    { property: "og:type", content: "website" },
    ...(ogImage ? [{ property: "og:image", content: ogImage }] : []),
  ];
}

export function absoluteAssetUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${getSiteUrl()}${url.startsWith("/") ? url : `/${url}`}`;
}

export function buildOrganizationJsonLd(input: {
  name: string;
  phone?: string | null | undefined;
  email?: string | null | undefined;
}) {
  const origin = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    name: input.name,
    url: origin,
    logo: `${origin}/icon.svg`,
    ...(input.phone ? { telephone: input.phone } : {}),
    ...(input.email ? { email: input.email } : {}),
    address: {
      "@type": "PostalAddress",
      addressCountry: "TN",
    },
    areaServed: {
      "@type": "Country",
      name: "Tunisia",
    },
    currenciesAccepted: "TND",
    paymentAccepted: "Cash on Delivery",
  };
}

export function buildWebsiteSearchJsonLd(storeName: string) {
  const origin = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: storeName,
    url: origin,
    inLanguage: ["fr-TN", "ar-TN"],
    potentialAction: {
      "@type": "SearchAction",
      target: `${origin}/shop?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}

export function buildProductJsonLd(input: {
  name: string;
  description?: string | null | undefined;
  sku: string;
  slug: string;
  brand?: string | null | undefined;
  images: string[];
  priceTnd: number;
  promoPriceTnd?: number | null | undefined;
  inStock: boolean;
  ratingAvg?: number | undefined;
  ratingCount?: number | undefined;
}) {
  const effectivePrice =
    input.promoPriceTnd != null && input.promoPriceTnd < input.priceTnd
      ? input.promoPriceTnd
      : input.priceTnd;

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: input.name,
    description:
      input.description?.replace(/\s+/g, " ").trim().slice(0, 500) ||
      `${input.name} livré partout en Tunisie en paiement à la livraison.`,
    sku: input.sku,
    image: input.images.map((img) => absoluteAssetUrl(img)).filter(Boolean),
    brand: {
      "@type": "Brand",
      name: input.brand || "Maison Noura",
    },
    offers: {
      "@type": "Offer",
      url: canonicalUrl(`/product/${input.slug}`),
      priceCurrency: "TND",
      price: Number(effectivePrice).toFixed(3),
      availability: input.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "TN",
        },
      },
    },
    ...(input.ratingCount && input.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(input.ratingAvg ?? 5).toFixed(1),
            reviewCount: input.ratingCount,
          },
        }
      : {}),
  };
}

export function buildArticleJsonLd(input: {
  title: string;
  description: string;
  slug: string;
  coverImage?: string | null | undefined;
  publishedAt: string;
  updatedAt?: string | null | undefined;
  authorName?: string | null | undefined;
  keywords?: string[] | undefined;
  locale?: "fr" | "ar" | undefined;
}) {
  const origin = getSiteUrl();
  const img = absoluteAssetUrl(input.coverImage) || `${origin}/icon.svg`;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: input.title,
    description: input.description,
    image: [img],
    datePublished: input.publishedAt,
    dateModified: input.updatedAt || input.publishedAt,
    inLanguage: input.locale === "ar" ? "ar-TN" : "fr-TN",
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl(`/blog/${input.slug}`),
    },
    author: {
      "@type": "Organization",
      name: input.authorName || "Maison Noura",
    },
    publisher: {
      "@type": "Organization",
      name: "Maison Noura",
      logo: {
        "@type": "ImageObject",
        url: `${origin}/icon.svg`,
      },
    },
    ...(input.keywords?.length ? { keywords: input.keywords.join(", ") } : {}),
  };
}

export function buildFaqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.a,
      },
    })),
  };
}

export type SeoCheckItem = {
  id: string;
  ok: boolean;
  label: string;
};

export function analyzeSeoScore(input: {
  title: string;
  metaTitle?: string | null | undefined;
  metaDescription?: string | null | undefined;
  slug: string;
  content: string;
  keywords?: string[] | undefined;
  coverImage?: string | null | undefined;
}): { score: number; checks: SeoCheckItem[]; wordCount: number; readingMinutes: number } {
  const effectiveTitle = (input.metaTitle || input.title || "").trim();
  const desc = (input.metaDescription || "").trim();
  const words = input.content.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 180));

  const checks: SeoCheckItem[] = [
    {
      id: "title-len",
      ok: effectiveTitle.length >= 25 && effectiveTitle.length <= 65,
      label: `Titre SEO optimal (${effectiveTitle.length}/65 car.)`,
    },
    {
      id: "desc-len",
      ok: desc.length >= 80 && desc.length <= 165,
      label: `Meta description optimale (${desc.length}/160 car.)`,
    },
    {
      id: "slug-clean",
      ok: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug.trim()),
      label: "Slug URL propre (minuscules et tirets)",
    },
    {
      id: "word-count",
      ok: wordCount >= 180,
      label: `Contenu riche (${wordCount} mots, objectif ≥ 180)`,
    },
    {
      id: "keywords",
      ok: (input.keywords ?? []).filter(Boolean).length >= 2,
      label: `Mots-clés SEO définis (${(input.keywords ?? []).filter(Boolean).length})`,
    },
    {
      id: "cover",
      ok: Boolean(input.coverImage?.trim()),
      label: "Image Open Graph / couverture définie",
    },
  ];

  const passed = checks.filter((c) => c.ok).length;
  const score = Math.round((passed / checks.length) * 100);
  return { score, checks, wordCount, readingMinutes };
}
