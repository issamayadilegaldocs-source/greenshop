import { useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Horizontal product strip with smooth snapping and hover arrows (desktop). */
export function ScrollRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * el.clientWidth * 0.8, behavior: "smooth" });
  };
  const btn =
    "absolute top-[38%] z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/95 shadow-md ring-1 ring-black/5 transition hover:scale-105 group-hover/row:grid";
  return (
    <div className="group/row relative">
      <div
        ref={ref}
        className="-mx-4 flex snap-x scroll-smooth gap-0.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      <button
        type="button"
        aria-label="Précédent"
        onClick={() => go(-1)}
        className={`${btn} start-2`}
      >
        <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
      </button>
      <button type="button" aria-label="Suivant" onClick={() => go(1)} className={`${btn} end-2`}>
        <ChevronRight className="h-5 w-5 rtl:rotate-180" />
      </button>
    </div>
  );
}

export const ROW_ITEM = "w-[46%] shrink-0 snap-start sm:w-[31%] lg:w-[calc(20%-2px)]";
