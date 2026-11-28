import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Clock, Copy, Flame } from "lucide-react";
import { toast } from "sonner";
import { fetchFlashSales } from "@/lib/commerce/conversion-api";
import { useI18n } from "@/lib/i18n";

export function FlashSaleBanner() {
  const { tr, locale } = useI18n();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const flashQ = useQuery({
    queryKey: ["public", "flash-sales"],
    queryFn: () => fetchFlashSales(true),
    staleTime: 3 * 60_000,
  });

  const sale = flashQ.data?.[0];

  useEffect(() => {
    if (!sale) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sale]);

  if (!sale) return null;

  const remainingMs = Math.max(0, new Date(sale.ends_at).getTime() - nowMs);
  if (remainingMs <= 0) return null;

  const totalSec = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const title = locale === "ar" ? sale.title_ar : sale.title_fr;
  const sub = locale === "ar" ? sale.subtitle_ar : sale.subtitle_fr;

  return (
    <div className="border-b bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-emerald-950">
            <Flame className="h-3.5 w-3.5" /> -{sale.discount_pct}%
          </span>
          <span className="font-semibold">{title}</span>
          {sub && <span className="hidden text-white/80 lg:inline">· {sub}</span>}
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold" dir="ltr">
            <Clock className="h-3.5 w-3.5 text-amber-300" />
            {days > 0 ? `${days}j ` : ""}
            {String(hours).padStart(2, "0")}:{String(mins).padStart(2, "0")}:
            {String(secs).padStart(2, "0")}
          </span>
          {sale.promo_code && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(sale.promo_code!);
                toast.success(
                  tr(`Code ${sale.promo_code} copié !`, `تم نسخ الرمز ${sale.promo_code}`),
                );
              }}
              className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/10 px-2 py-1 font-mono text-xs font-semibold hover:bg-white/20"
            >
              {sale.promo_code} <Copy className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
