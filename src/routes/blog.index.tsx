import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight, BookOpen, Calendar, Clock, Search } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { publicBlogPostsQuery } from "@/lib/growth/cms-blog.functions";
import { formatBlogCategory, formatReadingMinutes } from "@/lib/growth/blog-i18n";
import {
  analyzeSeoScore,
  buildBreadcrumbJsonLd,
  buildHreflangLinks,
  canonicalUrl,
} from "@/lib/growth/seo";
import { formatDate } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/blog/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(publicBlogPostsQuery()),
  head: ({ match }) => ({
    meta: [
      { title: "Blog & Guides d'achat Tunisie — Maison Noura" },
      {
        name: "description",
        content:
          "Conseils d'achat, comparatifs électroménager, audio, mode et maison en Tunisie (TND) par Maison Noura.",
      },
      { property: "og:title", content: "Blog & Guides d'achat Tunisie — Maison Noura" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonicalUrl("/blog") },
    ],
    links: buildHreflangLinks("/blog", match.search),
  }),
  component: BlogIndexPage,
});

function BlogIndexPage() {
  const { tr, locale } = useI18n();
  const { data: posts } = useSuspenseQuery(publicBlogPostsQuery());
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("all");

  const categories = ["all", ...new Set(posts.map((p) => p.category))];
  const filtered = posts.filter((p) => {
    if (cat !== "all" && p.category !== cat) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title_fr.toLowerCase().includes(q) ||
      (p.title_ar ?? "").toLowerCase().includes(q) ||
      p.excerpt_fr.toLowerCase().includes(q) ||
      (p.excerpt_ar ?? "").toLowerCase().includes(q) ||
      p.seo_keywords.some((k) => k.toLowerCase().includes(q))
    );
  });

  return (
    <StoreLayout>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Accueil", path: "/" },
          { name: "Blog & Guides", path: "/blog" },
        ])}
      />
      <div className="mx-auto max-w-7xl px-4 py-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
              <BookOpen className="h-3.5 w-3.5" />
              {tr("Magazine & Guides Tunisie", "المجلة وأدلة الشراء في تونس")}
            </span>
            <h1 className="mt-3 text-3xl font-bold md:text-4xl">
              {tr("Conseils, Guides & Tendances", "نصائح، أدلة شراء وأحدث الاتجاهات")}
            </h1>
            <p className="mt-2 text-muted-foreground">
              {tr(
                "Nos guides pratiques pour choisir vos équipements maison, audio, électroménager et mode en Tunisie.",
                "أدلة عملية لاختيار أفضل المنتجات والأجهزة المنزلية والصوتيات في تونس.",
              )}
            </p>
          </div>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Rechercher un guide…", "ابحث عن مقال…")}
              className="ps-9"
            />
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-full border px-3.5 py-1 text-xs font-medium capitalize transition ${
                cat === c
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {c === "all" ? tr("Tous les articles", "كل المقالات") : formatBlogCategory(c, locale)}
            </button>
          ))}
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((post) => {
            const title = pickLocale(post, "title", locale);
            const excerpt =
              (locale === "ar" ? post.excerpt_ar : post.excerpt_fr) || post.excerpt_fr;
            const { readingMinutes } = analyzeSeoScore({
              title: post.title_fr,
              slug: post.slug,
              content: post.content_fr,
            });
            return (
              <article
                key={post.id}
                className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card transition hover:-translate-y-0.5 hover:border-primary/30"
              >
                <Link
                  to="/blog/$slug"
                  params={{ slug: post.slug }}
                  className="aspect-[16/10] overflow-hidden bg-muted"
                >
                  {post.cover_image ? (
                    <img
                      src={post.cover_image}
                      alt={title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-primary-soft text-primary">
                      <BookOpen className="h-10 w-10 opacity-40" />
                    </div>
                  )}
                </Link>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">{formatBlogCategory(post.category, locale)}</Badge>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" /> {formatDate(post.published_at, locale)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {formatReadingMinutes(readingMinutes, locale)}
                    </span>
                  </div>
                  <h2 className="mt-3 line-clamp-2 text-lg font-semibold leading-snug">
                    <Link
                      to="/blog/$slug"
                      params={{ slug: post.slug }}
                      className="hover:text-primary"
                    >
                      {title}
                    </Link>
                  </h2>
                  <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{excerpt}</p>
                  <div className="mt-auto pt-4">
                    <Link
                      to="/blog/$slug"
                      params={{ slug: post.slug }}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                    >
                      {tr("Lire l'article", "اقرأ المقال")}
                      <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </StoreLayout>
  );
}
