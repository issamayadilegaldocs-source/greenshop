import { cn } from "@/lib/utils";

const pexels = (id: number, w = 800) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;

/**
 * Dark banner with red glow, a text layer on top and either one photo fading in on the right
 * or (with `extraIds`) a staggered 3-photo collage. Demo artwork: swap for real campaign visuals.
 */
export function PhotoBanner({
  photoId,
  extraIds = [],
  text,
  alt = "",
  className,
  eager = false,
}: {
  photoId: number;
  extraIds?: number[];
  text: string;
  /** Wording drawn in the text layer; leave empty when the page already says it. */
  alt?: string;
  className?: string;
  eager?: boolean;
}) {
  const collage = extraIds.length > 0;
  const ids = [photoId, ...extraIds].slice(0, 3);
  // The artwork is drawn left-to-right: mirroring it in Arabic puts the photos over the text.
  return (
    <div dir="ltr" className={cn("relative isolate overflow-hidden bg-[#141414]", className)}>
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_5%_15%,oklch(0.5_0.22_25/0.85),transparent_40%),radial-gradient(circle_at_55%_105%,oklch(0.5_0.22_25/0.7),transparent_40%)]"
      />
      {collage ? (
        <div className="absolute inset-y-0 end-[3%] flex w-[56%] items-center justify-end gap-[1.2%]">
          {ids.map((id, i) => (
            <div
              key={id}
              className={cn(
                "h-[84%] flex-1 overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/10",
                i === 0 && "-translate-y-[4%]",
                i === 1 && "translate-y-[6%]",
                i === 2 && "-translate-y-[2%]",
              )}
            >
              <img
                src={pexels(id, 520)}
                alt=""
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          ))}
        </div>
      ) : (
        <img
          src={pexels(photoId, 1000)}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-y-0 end-0 h-full w-[58%] object-cover object-top [mask-image:linear-gradient(to_right,transparent,black_45%)] rtl:[mask-image:linear-gradient(to_left,transparent,black_45%)]"
        />
      )}
      <img
        src={text}
        alt={alt}
        className="relative h-full w-full object-contain object-left rtl:object-right"
      />
    </div>
  );
}
