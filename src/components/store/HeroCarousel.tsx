import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Carousel, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import type { CarouselApi } from "@/components/ui/carousel";
import { cn } from "@/lib/utils";

export type HeroSlide = {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  to: "/shop" | "/categories";
  search?: { sort: "new" | "popular" | "price_asc" };
  image: string;
};

const AUTOPLAY_MS = 5000;

export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [api, setApi] = useState<CarouselApi>();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!api) return;
    const onSelect = () => setIndex(api.selectedScrollSnap());
    onSelect();
    api.on("select", onSelect);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = reduce ? undefined : setInterval(() => api.scrollNext(), AUTOPLAY_MS);
    return () => {
      api.off("select", onSelect);
      if (timer) clearInterval(timer);
    };
  }, [api]);

  return (
    <section className="relative overflow-x-clip" aria-roledescription="carousel">
      <Carousel setApi={setApi} opts={{ loop: true, align: "center" }} className="w-full">
        <CarouselContent className="ms-0">
          {slides.map((s, i) => (
            <CarouselItem key={s.title} className="basis-[92%] ps-0 pe-2 md:basis-[80%]">
              <div className="relative isolate flex min-h-[320px] items-center overflow-hidden bg-ink md:min-h-[460px]">
                <img
                  src={s.image}
                  alt=""
                  width={1600}
                  height={1008}
                  fetchPriority={i === 0 ? "high" : "auto"}
                  loading={i === 0 ? "eager" : "lazy"}
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover object-right opacity-90 rtl:-scale-x-100"
                />
                <div aria-hidden className="bg-hero-overlay absolute inset-0 rtl:-scale-x-100" />
                <div className="relative max-w-xl px-6 py-12 md:px-16">
                  <span className="label-stamp text-xs text-ink-foreground/80">{s.eyebrow}</span>
                  <h2 className="mt-3 text-3xl font-bold leading-[1.05] text-ink-foreground md:text-5xl">
                    {s.title}
                  </h2>
                  <p className="mt-3 max-w-md text-sm text-ink-foreground/80 md:text-base">
                    {s.subtitle}
                  </p>
                  <Link
                    to={s.to}
                    search={s.search as never}
                    className="mt-6 inline-flex h-11 items-center rounded-full bg-white px-7 text-sm font-semibold text-ink transition hover:bg-white/90"
                  >
                    {s.cta}
                  </Link>
                </div>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
      <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
        {slides.map((s, i) => (
          <button
            key={s.title}
            type="button"
            aria-label={`${i + 1} / ${slides.length}`}
            aria-current={i === index}
            onClick={() => api?.scrollTo(i)}
            className={cn(
              "h-2 rounded-full bg-white/60 transition-all",
              i === index ? "w-6 bg-white" : "w-2",
            )}
          />
        ))}
      </div>
    </section>
  );
}
