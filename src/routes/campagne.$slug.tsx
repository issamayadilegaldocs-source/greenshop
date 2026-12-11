import { createFileRoute, notFound } from "@tanstack/react-router";
import { Phone } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { ProductGrid } from "@/components/store/ProductCard";
import { getProductsByIds } from "@/lib/catalog.functions";
import type { ProductCardData } from "@/lib/shop.functions";
import { getCampaignLanding } from "@/lib/growth/campaign-landing.functions";
import { buildBilingualSeoMeta, buildHreflangLinks } from "@/lib/growth/seo";
import { z } from "zod";
import { pickLocale, useI18n } from "@/lib/i18n";

const campaignSearchSchema = z.object({
  preview: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/campagne/$slug")({
  validateSearch: (s) => campaignSearchSchema.parse(s),
  loaderDeps: ({ search }) => ({ preview: search.preview }),
  loader: async ({ params, deps }) => {
    const landing = await getCampaignLanding({
      data: { slug: params.slug, preview: deps.preview },
    });
    if (!landing) throw notFound();
    const products: ProductCardData[] = landing.product_ids.length
      ? await getProductsByIds({ data: { ids: landing.product_ids } })
      : [];
    return { landing, products, isPreview: Boolean(landing.__preview) };
  },
  headers: ({ loaderData }) => (loaderData?.isPreview ? { "Cache-Control": "no-store" } : {}),
  head: ({ params, loaderData, match }) => ({
    meta: [
      ...buildBilingualSeoMeta({
        search: match.search,
        titleFr: `${loaderData?.landing.title_fr ?? "Campagne"} — Maison Noura`,
        titleAr: `${loaderData?.landing.title_ar ?? loaderData?.landing.title_fr ?? "حملة"} — ميزون نورا`,
        descriptionFr: loaderData?.landing.text_fr ?? "",
        descriptionAr: loaderData?.landing.text_ar ?? loaderData?.landing.text_fr ?? "",
        image: loaderData?.landing.image_url,
      }),
      ...(loaderData?.isPreview ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
    links: buildHreflangLinks(`/campagne/${params.slug}`, match.search),
  }),
  component: CampaignPage,
});

function CampaignPage() {
  const { landing, products } = Route.useLoaderData();
  const { locale, tr } = useI18n();
  const title = pickLocale(landing, "title", locale);
  const text = pickLocale(landing, "text", locale);
  return (
    <StoreLayout>
      <section
        className="mx-auto max-w-[1400px] px-4 py-10"
        style={landing.accent ? { borderTop: `6px solid ${landing.accent}` } : undefined}
      >
        {landing.image_url && (
          <img
            src={landing.image_url}
            alt=""
            className="mb-6 max-h-[360px] w-full rounded-xl object-cover"
            loading="eager"
          />
        )}
        <h1 className="text-[clamp(26px,3.4vw,40px)] font-light leading-tight">{title}</h1>
        {text && <p className="mt-3 max-w-2xl whitespace-pre-line text-[#444]">{text}</p>}
        {(landing as { order_phone?: string | null }).order_phone && (
          <a
            href={`tel:${(landing as { order_phone?: string | null }).order_phone}`}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#154734] bg-[#154734]/10 px-4 py-2 text-xs font-semibold text-[#154734]"
          >
            <Phone className="h-3.5 w-3.5" />
            {tr("Commander par téléphone :", "للطلب عبر الهاتف:")}{" "}
            {(landing as { order_phone?: string | null }).order_phone}
          </a>
        )}
        <div className="mt-8">
          {products.length ? (
            <ProductGrid products={products} />
          ) : (
            <p className="text-[#666]">{tr("Bientôt disponible.", "قريباً.")}</p>
          )}
        </div>
      </section>
    </StoreLayout>
  );
}
