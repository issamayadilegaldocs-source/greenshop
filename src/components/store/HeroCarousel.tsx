import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Carousel, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import type { CarouselApi } from "@/components/ui/carousel";
import { cn } from "@/lib/utils";
import { getAppConfig } from "@/lib/config-center";
import {
  buildResponsiveSrcSet,
  buildTransformedImageUrl,
  getConfiguredImageCdnProvider,
} from "@/lib/image-transform";
import { useI18n } from "@/lib/i18n";
import { PhotoBanner } from "./PhotoBanner";

export type HeroSlide = {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  to: "/shop" | "/categories";
  search?: { sort: "new" | "popular" | "price_asc" };
  image: string;
  photoId: number;
  extraIds?: number[];
  /** Picture uploaded in the admin: replaces the built-in artwork. */
  custom?: { src: string; href: string; eyebrow: string; alt: string };
};

export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [api, setApi] = useState<CarouselApi>();
  const [index, setIndex] = useState(0);
  const { locale } = useI18n();

  useEffect(() => {
    if (!api) return;
    const onSelect = () => setIndex(api.selectedScrollSnap());
    onSelect();
    api.on("select", onSelect);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const intervalMs = Math.max(1, Number(getAppConfig("carousel.interval_sec")) || 5) * 1000;
    const timer = reduce ? undefined : setInterval(() => api.scrollNext(), intervalMs);
    return () => {
      api.off("select", onSelect);
      if (timer) clearInterval(timer);
    };
  }, [api]);

  return (
    <section className="group/hero relative overflow-x-clip" aria-roledescription="carousel">
      {/* Embla must be told the direction, or every slide is translated off screen in Arabic. */}
      <Carousel
        setApi={setApi}
        opts={{ loop: true, align: "center", direction: locale === "ar" ? "rtl" : "ltr" }}
        className="w-full"
      >
        <CarouselContent className="ms-0">
          {slides.map((s, i) => (
            <CarouselItem key={i} className="basis-full ps-0">
              <div className="relative isolate flex min-h-[320px] items-center overflow-hidden bg-ink md:min-h-[475px]">
                {s.custom ? (
                  <CustomSlide slide={s} eager={i === 0} />
                ) : (
                  <>
                    <PhotoBanner
                      photoId={s.photoId}
                      {...(s.extraIds ? { extraIds: s.extraIds } : {})}
                      text={s.image}
                      eager={i === 0}
                      className="absolute inset-0"
                    />
                    <h2 className="sr-only">{s.title}</h2>
                    <Link
                      to={s.to}
                      search={s.search as never}
                      className="btn-animation absolute bottom-8 end-8 inline-flex h-12 items-center bg-white px-7 text-sm font-semibold uppercase tracking-wide text-ink shadow-md transition hover:bg-white/95"
                    >
                      {s.cta}
                    </Link>
                  </>
                )}
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
      {slides.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Précédent"
            onClick={() => api?.scrollPrev()}
            className="absolute start-4 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black opacity-0 shadow-md transition hover:bg-white group-hover/hero:grid group-hover/hero:opacity-100"
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
          </button>
          <button
            type="button"
            aria-label="Suivant"
            onClick={() => api?.scrollNext()}
            className="absolute end-4 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black opacity-0 shadow-md transition hover:bg-white group-hover/hero:grid group-hover/hero:opacity-100"
          >
            <ChevronRight className="h-5 w-5 rtl:rotate-180" />
          </button>
        </>
      )}
      <div className="absolute inset-x-0 bottom-1 flex justify-center">
        {slides.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${i + 1} / ${slides.length}`}
            aria-current={i === index}
            onClick={() => api?.scrollTo(i)}
            className="grid h-6 min-w-6 place-items-center"
          >
            <span
              className={cn(
                "h-2 rounded-full bg-white/50 transition-all",
                i === index ? "w-6 bg-white" : "w-2",
              )}
            />
          </button>
        ))}
      </div>
    </section>
  );
}

function CustomSlide({ slide, eager }: { slide: HeroSlide; eager: boolean }) {
  const { src, href, eyebrow } = slide.custom!;
  const hasText = Boolean(eyebrow || slide.title || slide.subtitle || slide.cta);
  const provider = getConfiguredImageCdnProvider();
  const imgSrc =
    provider !== "none" ? buildTransformedImageUrl(src, { width: 1400, provider }) : src;
  const imgSrcSet =
    provider !== "none" ? buildResponsiveSrcSet(src, [640, 1024, 1400], provider) : undefined;
  return (
    <a href={href} className="absolute inset-0 block">
      <img
        src={imgSrc}
        srcSet={imgSrcSet}
        sizes="100vw"
        alt={slide.custom!.alt || slide.title}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {hasText && (
        <span className="absolute inset-0 flex flex-col items-start justify-end gap-2 bg-gradient-to-t from-black/70 to-transparent p-8 pb-12 text-white md:p-12">
          {eyebrow && (
            <span className="text-xs font-bold uppercase tracking-[0.16em]">{eyebrow}</span>
          )}
          {slide.title && (
            <span className="text-2xl font-extrabold md:text-4xl">{slide.title}</span>
          )}
          {slide.subtitle && <span className="max-w-xl text-sm">{slide.subtitle}</span>}
          {slide.cta && (
            <span className="mt-2 inline-flex h-11 items-center bg-white px-6 text-sm font-semibold uppercase tracking-wide text-black">
              {slide.cta}
            </span>
          )}
        </span>
      )}
    </a>
  );
}
