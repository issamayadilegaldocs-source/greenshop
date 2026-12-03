import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

/** Photo turntable: only meaningful with a full rotation shot (24+ frames), see MIN_SPIN_FRAMES. */
export const MIN_SPIN_FRAMES = 24;

export function Spin360({ frames, alt }: { frames: string[]; alt: string }) {
  const { tr } = useI18n();
  const [i, setI] = useState(0);
  const last = useRef<number | null>(null);
  const turn = (d: number) => setI((v) => (v + d + frames.length) % frames.length);
  return (
    <div className="space-y-2">
      <div
        className="relative aspect-[10/13] cursor-grab touch-pan-y select-none overflow-hidden bg-[#f8f8f8]"
        onPointerDown={(e) => (last.current = e.clientX)}
        onPointerUp={() => (last.current = null)}
        onPointerLeave={() => (last.current = null)}
        onPointerMove={(e) => {
          if (last.current === null) return;
          const steps = Math.trunc((e.clientX - last.current) / 12);
          if (!steps) return;
          last.current = e.clientX;
          turn(steps);
        }}
      >
        <img src={frames[i]} alt={alt} draggable={false} className="h-full w-full object-cover" />
        <span className="absolute start-3 top-3 bg-black px-2.5 py-1 text-xs font-bold text-white">
          360°
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={frames.length - 1}
        value={i}
        onChange={(e) => setI(Number(e.target.value))}
        aria-label={tr("Faire tourner l'article", "تدوير المنتج")}
        className="h-11 w-full accent-black"
      />
      {/* Preload so dragging never flashes. */}
      <div hidden>
        {frames.map((f) => (
          <img key={f} src={f} alt="" loading="lazy" />
        ))}
      </div>
    </div>
  );
}
