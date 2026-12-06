import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, ShoppingBag } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { Button } from "@/components/ui/button";
import { cmsPageQuery } from "@/lib/growth/cms-blog.functions";
import { buildBreadcrumbJsonLd, buildHreflangLinks, canonicalUrl } from "@/lib/growth/seo";
import { z } from "zod";
import { pickLocale, useI18n } from "@/lib/i18n";

const pageSearchSchema = z.object({
  preview: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/page/$slug")({
  validateSearch: (s) => pageSearchSchema.parse(s),
  loaderDeps: ({ search }) => ({ preview: search.preview }),
  loader: async ({ context, params, deps }) => {
    const page = await context.queryClient.ensureQueryData(cmsPageQuery(params.slug, deps.preview));
    if (!page) throw notFound();
    return {
      slug: page.slug,
      title: page.seo_title_fr || `${page.title_fr} — Maison Noura`,
      description: page.seo_description_fr || page.title_fr,
      isPreview: Boolean(page.__preview),
    };
  },
  headers: ({ loaderData }) =>
    loaderData?.isPreview ? { "Cache-Control": "no-store" } : {},
  head: ({ loaderData, match }) => ({
    meta: [
      { title: loaderData?.title ?? "Page — Maison Noura" },
      { name: "description", content: loaderData?.description ?? "" },
      { property: "og:title", content: loaderData?.title ?? "Page — Maison Noura" },
      { property: "og:description", content: loaderData?.description ?? "" },
      ...(loaderData?.isPreview ? [{ name: "robots", content: "noindex, nofollow" }] : []),
      ...(loaderData?.slug
        ? [{ property: "og:url", content: canonicalUrl(`/page/${loaderData.slug}`) }]
        : []),
    ],
    links: loaderData?.slug ? buildHreflangLinks(`/page/${loaderData.slug}`, match.search) : [],
  }),
  component: CmsDynamicPage,
});

function renderCmsBlocks(md: string) {
  return md
    .split(/\n{2,}/)
    .filter((b) => b.trim().length > 0)
    .map((block, idx) => {
      const trimmed = block.trim();
      if (trimmed.startsWith("## ")) {
        return (
          <h2 key={idx} className="mt-7 text-xl font-semibold text-foreground">
            {trimmed.slice(3)}
          </h2>
        );
      }
      const lines = trimmed.split("\n");
      if (lines.every((l) => l.trim().startsWith("- "))) {
        return (
          <ul key={idx} className="mt-3 list-disc space-y-1.5 ps-6 text-sm text-muted-foreground">
            {lines.map((line, i) => (
              <li key={i}>{renderBold(line.trim().slice(2))}</li>
            ))}
          </ul>
        );
      }
      return (
        <p key={idx} className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {renderBold(trimmed)}
        </p>
      );
    });
}

function renderBold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

function CmsDynamicPage() {
  const { slug } = Route.useParams();
  const { preview } = Route.useSearch();
  const { tr, locale } = useI18n();
  const { data: page } = useSuspenseQuery(cmsPageQuery(slug, preview));
  if (!page) return null;

  const title = pickLocale(page, "title", locale);
  const content = (locale === "ar" ? page.content_ar : page.content_fr) || page.content_fr;

  return (
    <StoreLayout>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Accueil", path: "/" },
          { name: title, path: `/page/${page.slug}` },
        ])}
      />
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="mb-8 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary-soft text-primary">
            <FileText className="h-5 w-5" />
          </span>
          <h1 className="text-3xl font-bold md:text-4xl">{title}</h1>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-card md:p-8">
          {renderCmsBlocks(content)}
        </div>
        <div className="mt-8 flex justify-end">
          <Button asChild>
            <Link to="/shop">
              <ShoppingBag className="h-4 w-4" />
              {tr("Découvrir la boutique", "اكتشف المتجر")}
            </Link>
          </Button>
        </div>
      </div>
    </StoreLayout>
  );
}
