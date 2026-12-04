import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { formatDate } from "@/lib/format";
import { conflicts, time, upcoming, type CalendarEvent } from "@/lib/growth/campaign-calendar";
import { useI18n } from "@/lib/i18n";

async function fetchEvents(): Promise<CalendarEvent[]> {
  const [promos, flashes, delivery, blocks] = await Promise.all([
    supabase
      .from("promotions")
      .select("id, code, starts_at, ends_at, category_id, product_ids")
      .eq("is_active", true),
    supabase.from("flash_sales").select("id, title_fr, starts_at, ends_at").eq("is_active", true),
    supabase
      .from("delivery_campaigns")
      .select("id, name, starts_at, ends_at")
      .eq("is_active", true),
    supabase.from("homepage_sections").select("id, title_fr, config").eq("is_enabled", true),
  ]);
  const error = promos.error ?? flashes.error ?? delivery.error ?? blocks.error;
  if (error) throw error;
  const span = (from: unknown, to: unknown) => ({ start: time(from, 0), end: time(to, Infinity) });
  return [
    ...promos.data!.map((p) => ({
      id: p.id,
      kind: "promo" as const,
      label: p.code,
      ...span(p.starts_at, p.ends_at),
      scope:
        p.category_id || p.product_ids?.length
          ? [...(p.category_id ? [`c:${p.category_id}`] : []), ...(p.product_ids ?? [])]
          : ["all"],
    })),
    ...flashes.data!.map((f) => ({
      id: f.id,
      kind: "flash" as const,
      label: f.title_fr,
      ...span(f.starts_at, f.ends_at),
      scope: ["all"],
    })),
    ...delivery.data!.map((d) => ({
      id: d.id,
      kind: "delivery" as const,
      label: d.name,
      ...span(d.starts_at, d.ends_at),
      scope: ["all"],
    })),
    ...blocks.data!.flatMap((b) => {
      const c = (b.config ?? {}) as Record<string, unknown>;
      if (!c["visible_from"] && !c["visible_until"]) return [];
      return [
        {
          id: b.id,
          kind: "block" as const,
          label: b.title_fr,
          ...span(c["visible_from"], c["visible_until"]),
          scope: [],
        },
      ];
    }),
  ];
}

export function CampaignCalendar() {
  const { tr, locale } = useI18n();
  const q = useQuery({ queryKey: ["admin", "campaign-calendar"], queryFn: fetchEvents });
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return null;
  const now = Date.now();
  const kinds = {
    promo: tr("Code promo", "رمز تخفيض"),
    flash: tr("Vente flash", "تخفيض خاطف"),
    delivery: tr("Livraison", "توصيل"),
    block: tr("Bloc d'accueil", "قسم رئيسي"),
  };
  const day = (t: number) =>
    t === 0 || !Number.isFinite(t) ? "…" : formatDate(new Date(t).toISOString(), locale, true);
  const clashes = conflicts(q.data, now);
  const rows = upcoming(q.data, now);
  return (
    <div className="space-y-4 text-sm">
      {clashes.length > 0 && (
        <div role="alert" className="rounded-xl border border-destructive/40 p-4">
          <p className="font-semibold text-destructive">
            {tr("Chevauchements à vérifier", "تداخلات للمراجعة")}
          </p>
          <ul className="mt-1">
            {clashes.map(([a, b]) => (
              <li key={`${a.id}-${b.id}`}>
                {kinds[a.kind]} « {a.label} » + {kinds[b.kind]} « {b.label} »
              </li>
            ))}
          </ul>
        </div>
      )}
      {!rows.length ? (
        <p className="text-muted-foreground">
          {tr("Aucune campagne en cours ou prévue.", "لا توجد حملات جارية أو مبرمجة.")}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 p-3">
              <Badge variant="outline">{kinds[e.kind]}</Badge>
              <span className="min-w-0 flex-1 truncate font-medium">{e.label}</span>
              <span className="text-muted-foreground">
                {day(e.start)} → {day(e.end)}
              </span>
              <Badge variant={e.start <= now ? "default" : "secondary"}>
                {e.start <= now ? tr("En cours", "جارية") : tr("Prévue", "مبرمجة")}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
