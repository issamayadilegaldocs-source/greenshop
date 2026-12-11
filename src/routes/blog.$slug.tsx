import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Calendar, Clock, ShoppingBag, Tag } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { blogPostQuery } from "@/lib/growth/cms-blog.functions";
import { formatBlogAuthor, formatBlogCategory, formatReadingMinutes } from "@/lib/growth/blog-i18n";
import {
  absoluteAssetUrl,
  analyzeSeoScore,
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildHreflangLinks,
  canonicalUrl,
} from "@/lib/growth/seo";
import { formatDate } from "@/lib/format";
import { z } from "zod";
import { pickLocale, useI18n } from "@/lib/i18n";

const blogSearchSchema = z.object({
  preview: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/blog/$slug")({
  validateSearch: (s) => blogSearchSchema.parse(s),
  loaderDeps: ({ search }) => ({ preview: search.preview }),
  loader: async ({ context, params, deps }) => {
    const post = await context.queryClient.ensureQueryData(
      blogPostQuery(params.slug, deps.preview),
    );
    if (!post) throw notFound();
    return {
      slug: post.slug,
      title: post.seo_title_fr || `${post.title_fr} — Maison Noura`,
      description: post.seo_description_fr || post.excerpt_fr,
      image: absoluteAssetUrl(post.cover_image),
      publishedAt: post.published_at,
      isPreview: Boolean(post.__preview),
    };
  },
  headers: ({ loaderData }) => (loaderData?.isPreview ? { "Cache-Control": "no-store" } : {}),
  head: ({ loaderData, match }) => ({
    meta: [
      { title: loaderData?.title ?? "Article — Maison Noura" },
      { name: "description", content: loaderData?.description ?? "" },
      { property: "og:title", content: loaderData?.title ?? "Article — Maison Noura" },
      { property: "og:description", content: loaderData?.description ?? "" },
      { property: "og:type", content: "article" },
      ...(loaderData?.isPreview ? [{ name: "robots", content: "noindex, nofollow" }] : []),
      ...(loaderData?.slug
        ? [{ property: "og:url", content: canonicalUrl(`/blog/${loaderData.slug}`) }]
        : []),
      ...(loaderData?.image ? [{ property: "og:image", content: loaderData.image }] : []),
      ...(loaderData?.publishedAt
        ? [{ property: "article:published_time", content: loaderData.publishedAt }]
        : []),
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: loaderData?.slug ? buildHreflangLinks(`/blog/${loaderData.slug}`, match.search) : [],
  }),
  component: BlogArticlePage,
});

function renderSimpleMarkdown(md: string) {
  const blocks = md.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  return blocks.map((block, idx) => {
    const trimmed = block.trim();
    if (trimmed.startsWith("## ")) {
      return (
        <h2 key={idx} className="mt-8 text-xl font-bold text-foreground md:text-2xl">
          {trimmed.slice(3)}
        </h2>
      );
    }
    if (trimmed.startsWith("### ")) {
      return (
        <h3 key={idx} className="mt-6 text-lg font-semibold text-foreground">
          {trimmed.slice(4)}
        </h3>
      );
    }
    const lines = trimmed.split("\n");
    if (lines.every((l) => l.trim().startsWith("- ") || /^\d+\.\s/.test(l.trim()))) {
      return (
        <ul key={idx} className="mt-4 list-disc space-y-2 ps-6 text-muted-foreground">
          {lines.map((line, i) => {
            const clean = line.trim().replace(/^(-\s+|\d+\.\s+)/, "");
            return <li key={i}>{renderInlineBold(clean)}</li>;
          })}
        </ul>
      );
    }
    return (
      <p key={idx} className="mt-4 leading-relaxed text-muted-foreground">
        {renderInlineBold(trimmed)}
      </p>
    );
  });
}

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

function BlogArticlePage() {
  const { slug } = Route.useParams();
  const { preview } = Route.useSearch();
  const { tr, locale } = useI18n();
  const { data: post } = useSuspenseQuery(blogPostQuery(slug, preview));
  if (!post) return null;

  const title = pickLocale(post, "title", locale);
  const content = (locale === "ar" ? post.content_ar : post.content_fr) || post.content_fr;
  const excerpt = (locale === "ar" ? post.excerpt_ar : post.excerpt_fr) || post.excerpt_fr;
  const { readingMinutes } = analyzeSeoScore({
    title: post.title_fr,
    slug: post.slug,
    content: post.content_fr,
  });

  return (
    <StoreLayout>
      <JsonLd
        data={[
          buildArticleJsonLd({
            title,
            description: post.seo_description_fr || excerpt,
            slug: post.slug,
            coverImage: post.cover_image,
            publishedAt: post.published_at,
            updatedAt: post.updated_at,
            authorName: post.author_name,
            keywords: post.seo_keywords,
            locale,
          }),
          buildBreadcrumbJsonLd([
            { name: "Accueil", path: "/" },
            { name: "Blog", path: "/blog" },
            { name: title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />
      <article className="mx-auto max-w-3xl px-4 py-12">
        <Link
          to="/blog"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {tr("Retour au blog", "العودة إلى المدونة")}
        </Link>

        <header className="mt-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">{formatBlogCategory(post.category, locale)}</Badge>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" /> {formatDate(post.published_at, locale)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> {formatReadingMinutes(readingMinutes, locale)}
            </span>
            <span>· {formatBlogAuthor(post.author_name, locale)}</span>
          </div>
          <h1 className="mt-3 text-3xl font-bold leading-tight md:text-4xl">{title}</h1>
          {excerpt && <p className="mt-3 text-base text-muted-foreground">{excerpt}</p>}
        </header>

        {post.cover_image && (
          <div className="mt-6 overflow-hidden rounded-2xl border bg-muted">
            <img
              src={post.cover_image}
              alt={title}
              className="aspect-[16/9] w-full object-cover"
              fetchPriority="high"
            />
          </div>
        )}

        <div className="mt-6 text-base">{renderSimpleMarkdown(content)}</div>

        {post.seo_keywords.length > 0 && (
          <div className="mt-8 flex flex-wrap items-center gap-2 border-t pt-6">
            <Tag className="h-4 w-4 text-muted-foreground" />
            {post.seo_keywords.map((kw) => (
              <Badge key={kw} variant="outline" className="text-xs">
                {kw}
              </Badge>
            ))}
          </div>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-primary-soft/60 p-6">
          <div>
            <p className="font-semibold">
              {tr(
                "Découvrez notre sélection en stock en Tunisie",
                "اكتشف منتجاتنا المتوفرة في تونس",
              )}
            </p>
            <p className="text-sm text-muted-foreground">
              {tr(
                "Livraison rapide 24–72h et paiement à la livraison dans les 24 gouvernorats.",
                "توصيل سريع خلال 24–72 ساعة والدفع عند الاستلام في 24 ولاية.",
              )}
            </p>
          </div>
          <Button asChild>
            <Link to="/shop">
              <ShoppingBag className="h-4 w-4" />
              {tr("Voir la boutique", "تصفح المتجر")}
            </Link>
          </Button>
        </div>
      </article>
    </StoreLayout>
  );
}
