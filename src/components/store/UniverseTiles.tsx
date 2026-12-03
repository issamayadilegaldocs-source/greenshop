import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { PublicCategory } from "@/lib/catalog.functions";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const UNIVERSE_SLUGS = ["femme", "homme", "enfants"];

/** Femme / Homme / Enfants switch with tall photo tiles of the chosen universe's sub-categories. */
export function UniverseTiles({
  universes,
  categories,
  title,
}: {
  universes: PublicCategory[];
  categories: PublicCategory[];
  title: string;
}) {
  const { tr, locale } = useI18n();
  const [active, setActive] = useState(universes[0]!.id);
  const current = universes.find((u) => u.id === active) ?? universes[0]!;
  const tiles = categories.filter((c) => c.parent_id === current.id).slice(0, 6);

  return (
    <section className="mx-auto w-full max-w-[1360px] px-4 pt-14 md:px-8">
      <div
        role="group"
        aria-label={tr("Univers", "الأقسام")}
        className="flex justify-center gap-2 border-b border-[#e5e5e5]"
      >
        {universes.map((u) => (
          <button
            key={u.id}
            type="button"
            aria-pressed={u.id === current.id}
            onClick={() => setActive(u.id)}
            className={cn(
              "-mb-px h-12 border-b-2 px-5 text-sm uppercase tracking-wide",
              u.id === current.id
                ? "border-black font-extrabold text-black"
                : "border-transparent font-medium text-[#666666] hover:text-black",
            )}
          >
            {pickLocale(u, "name", locale)}
          </button>
        ))}
      </div>
      <div className="mb-5 mt-8 flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-extrabold tracking-tight text-black md:text-[26px]">{title}</h2>
        <Link to="/shop" search={{ c: current.slug }} className="text-sm font-semibold underline">
          {tr("Tout voir", "عرض الكل")}
        </Link>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] lg:grid lg:grid-cols-6 lg:overflow-visible">
        {(tiles.length ? tiles : [current]).map((c) => (
          <Link
            key={c.id}
            to="/shop"
            search={{ c: c.slug }}
            className="group flex w-32 shrink-0 flex-col gap-2.5 lg:w-auto"
          >
            <span className="relative block aspect-[3/4] overflow-hidden bg-[#f3f3f3]">
              {c.image_url && (
                <img
                  src={c.image_url.replace("w=900", "w=500")}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              )}
            </span>
            <span className="text-sm font-bold text-black">{pickLocale(c, "name", locale)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
