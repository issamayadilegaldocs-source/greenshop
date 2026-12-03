import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ProductCardData } from "@/lib/shop.functions";
import { pickLocale, useI18n } from "@/lib/i18n";
import { formatTND } from "@/lib/format";

const RADIUS = 360;

/** Rotating 3D ring of products (tablet and up; the page's grids cover phones). */
export function Showcase3D({ products, title }: { products: ProductCardData[]; title: string }) {
  const { tr, locale } = useI18n();
  const items = products.filter((p) => p.image).slice(0, 8);
  const step = 360 / Math.max(1, items.length);
  const dir = locale === "ar" ? -1 : 1;
  const [angle, setAngle] = useState(0);
  const [auto, setAuto] = useState(false);
  const [dragging, setDragging] = useState(false);
  const last = useRef(0);
  const moved = useRef(0);

  useEffect(() => {
    setAuto(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (!auto || dragging) return;
    const id = setInterval(() => setAngle((a) => a + step), 3200);
    return () => clearInterval(id);
  }, [auto, dragging, step]);

  if (items.length < 5) return null;

  const turn = (n: number) => {
    setAuto(false);
    setAngle((a) => Math.round(a / step + n) * step);
  };
  const end = () => {
    if (!dragging) return;
    setDragging(false);
    setAngle((a) => Math.round(a / step) * step);
  };
  const button =
    "grid h-12 w-12 place-items-center border border-white hover:bg-white hover:text-black";

  return (
    <section className="mt-16 hidden overflow-hidden bg-black py-12 text-white md:block">
      <div className="mx-auto flex max-w-[1360px] items-end justify-between gap-4 px-8">
        <h2 className="text-3xl font-extrabold tracking-tight">{title}</h2>
        <div className="flex gap-2">
          <button
            type="button"
            className={button}
            aria-label={tr("Article précédent", "المنتج السابق")}
            onClick={() => turn(-1)}
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={auto}
            aria-label={auto ? tr("Pause", "إيقاف") : tr("Lecture", "تشغيل")}
            onClick={() => setAuto((v) => !v)}
          >
            {auto ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            className={button}
            aria-label={tr("Article suivant", "المنتج التالي")}
            onClick={() => turn(1)}
          >
            <ChevronRight className="h-5 w-5 rtl:rotate-180" />
          </button>
        </div>
      </div>
      <div
        dir="ltr"
        className="relative mt-4 h-[480px] cursor-grab touch-pan-y select-none [perspective:1400px]"
        onPointerDown={(e: PointerEvent) => {
          setDragging(true);
          setAuto(false);
          last.current = e.clientX;
          moved.current = 0;
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          const dx = e.clientX - last.current;
          last.current = e.clientX;
          moved.current += Math.abs(dx);
          setAngle((a) => a - dx * 0.25);
        }}
        onPointerUp={end}
        onPointerLeave={end}
        onClickCapture={(e) => moved.current > 8 && e.preventDefault()}
      >
        <div
          className="absolute inset-0 [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-700"
          style={{
            transform: `translateZ(-${RADIUS}px) rotateY(${-angle * dir}deg)`,
            ...(dragging ? { transition: "none" } : {}),
          }}
        >
          {items.map((p, i) => (
            <Link
              key={p.id}
              to="/product/$slug"
              params={{ slug: p.slug }}
              draggable={false}
              onFocus={() => {
                setAuto(false);
                setAngle(i * step * dir);
              }}
              dir={locale === "ar" ? "rtl" : "ltr"}
              className="absolute left-1/2 top-1/2 -ml-[120px] -mt-[200px] flex h-[400px] w-[240px] flex-col bg-white text-black [backface-visibility:hidden]"
              style={{ transform: `rotateY(${i * step}deg) translateZ(${RADIUS}px)` }}
            >
              <img
                src={p.image!.replace("w=900", "w=520")}
                alt=""
                loading="lazy"
                draggable={false}
                className="min-h-0 flex-1 object-cover"
              />
              <span className="flex flex-col gap-0.5 p-3 text-[13px]">
                <span className="truncate">{pickLocale(p, "name", locale)}</span>
                <span className="font-bold">{formatTND(p.promo_price ?? p.price, locale)}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
