import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getAdminBriefingInsights,
  refreshAdminBriefingInsights,
  updateAdminInsightStatus,
  type AdminBriefingInsight,
} from "@/lib/ai/insights.functions";
import { submitAiFeedback } from "@/lib/ai/feedback.functions";
import { useAuth } from "@/hooks/use-auth";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const SEVERITY_STYLES: Record<
  AdminBriefingInsight["severity"],
  {
    card: string;
    badge: string;
    labelFr: string;
    labelAr: string;
    icon: typeof ShieldAlert;
  }
> = {
  critical: {
    card: "border-rose-200/90 bg-rose-50/50 dark:border-rose-900/60 dark:bg-rose-950/20",
    badge: "bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-200",
    labelFr: "Critique",
    labelAr: "حرج",
    icon: ShieldAlert,
  },
  warning: {
    card: "border-amber-200/90 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/20",
    badge: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
    labelFr: "Attention",
    labelAr: "تنبيه",
    icon: AlertTriangle,
  },
  opportunity: {
    card: "border-emerald-200/90 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20",
    badge: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
    labelFr: "Opportunité",
    labelAr: "فرصة",
    icon: Lightbulb,
  },
  info: {
    card: "border-sky-200/90 bg-sky-50/40 dark:border-sky-900/60 dark:bg-sky-950/20",
    badge: "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200",
    labelFr: "Info",
    labelAr: "معلومة",
    icon: Sparkles,
  },
};

export function AdminMorningBriefing() {
  const { tr, locale } = useI18n();
  const { can, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [votedIds, setVotedIds] = useState<Record<string, "up" | "down">>({});

  const briefingQ = useQuery({
    queryKey: ["admin", "ai-morning-briefing"],
    queryFn: () => getAdminBriefingInsights(),
    staleTime: 120_000,
  });

  const refreshMut = useMutation({
    mutationFn: () => refreshAdminBriefingInsights(),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["admin", "ai-morning-briefing"] });
      toast.success(
        tr(
          `Briefing actualisé (${res.generated} actif(s), ${res.resolved} résolu(s))`,
          `تم تحديث الملخص (${res.generated} نشط، ${res.resolved} محلول)`,
        ),
      );
    },
    onError: () =>
      toast.error(tr("Impossible d'actualiser le briefing IA.", "تعذّر تحديث الملخص الذكي.")),
  });

  const statusMut = useMutation({
    mutationFn: (vars: { id: string; action: "snooze_24h" | "dismiss" | "act" }) =>
      updateAdminInsightStatus({ data: vars }),
    onSuccess: (_res, vars) => {
      void qc.invalidateQueries({ queryKey: ["admin", "ai-morning-briefing"] });
      if (vars.action === "snooze_24h") {
        toast.info(tr("Alerte reportée de 24h.", "تم تأجيل التنبيه لمدة 24 ساعة."));
      }
    },
  });

  const visibleInsights = (briefingQ.data?.insights ?? []).filter(
    (ins) => isAdmin || ins.targetPermission === "dashboard.view" || can(ins.targetPermission),
  );

  function vote(ins: AdminBriefingInsight, rating: "up" | "down") {
    if (votedIds[ins.id]) return;
    setVotedIds((prev) => ({ ...prev, [ins.id]: rating }));
    void submitAiFeedback({
      data: {
        feature: "morning_briefing",
        surface: "admin",
        rating,
        referenceId: ins.dedupeKey ?? ins.id,
        metadata: { domain: ins.domain, severity: ins.severity },
      },
    });
  }

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground">
              {tr("Briefing IA du jour", "ملخص الذكاء الاصطناعي اليومي")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Priorités calculées en direct sur vos commandes, encaissements, stocks et retours.",
                "أولويات محسوبة مباشرة من الطلبات والتحصيل والمخزون والمرتجعات.",
              )}
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 text-xs"
          disabled={refreshMut.isPending}
          onClick={() => refreshMut.mutate()}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshMut.isPending && "animate-spin")} />
          {tr("Actualiser", "تحديث")}
        </Button>
      </div>

      {briefingQ.isLoading ? (
        <div className="mt-3 grid gap-2.5 md:grid-cols-2">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : briefingQ.isError ? null : visibleInsights.length === 0 ? (
        <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-xs text-emerald-950">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            {tr(
              "Aucune anomalie critique détectée aujourd'hui : commandes, COD et stocks sont sous contrôle.",
              "لم تُرصد أي تنبيهات حرجة اليوم: الطلبات والتحصيل والمخزون تحت السيطرة.",
            )}
          </span>
        </div>
      ) : (
        <ul className="mt-3.5 grid gap-3 lg:grid-cols-2">
          {visibleInsights.map((ins) => {
            const style = SEVERITY_STYLES[ins.severity];
            const Icon = style.icon;
            const voted = votedIds[ins.id];
            return (
              <li
                key={ins.id}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition",
                  style.card,
                )}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        className={cn("gap-1 border-0 text-[10px] font-semibold", style.badge)}
                      >
                        <Icon className="h-3 w-3" />
                        {tr(style.labelFr, style.labelAr)}
                      </Badge>
                      {ins.impactTnd != null && ins.impactTnd > 0 && (
                        <Badge
                          variant="outline"
                          className="bg-background/80 text-[10px] tabular-nums"
                        >
                          {formatTND(ins.impactTnd, locale)}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={statusMut.isPending}
                        onClick={() => statusMut.mutate({ id: ins.id, action: "snooze_24h" })}
                        title={tr("Reporter 24h", "تأجيل 24 ساعة")}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-background/80 hover:text-foreground"
                      >
                        <Clock className="h-3 w-3" />
                        24h
                      </button>
                      <button
                        type="button"
                        disabled={statusMut.isPending}
                        onClick={() => statusMut.mutate({ id: ins.id, action: "dismiss" })}
                        aria-label={tr("Ignorer", "تجاهل")}
                        className="rounded-md p-1 text-muted-foreground hover:bg-background/80 hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    {locale === "ar" ? ins.titleAr : ins.titleFr}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {locale === "ar" ? ins.summaryAr : ins.summaryFr}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5">
                  <Button asChild size="sm" variant="outline" className="h-7 bg-background text-xs">
                    <Link to={ins.suggestedAction.to as never}>
                      {locale === "ar" ? ins.suggestedAction.labelAr : ins.suggestedAction.labelFr}
                      <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </Link>
                  </Button>
                  <div className="flex items-center gap-1 text-muted-foreground">
                    <button
                      type="button"
                      disabled={Boolean(voted)}
                      onClick={() => vote(ins, "up")}
                      aria-label={tr("Alerte pertinente", "تنبيه مفيد")}
                      className={cn(
                        "rounded p-1 hover:bg-background",
                        voted === "up" && "bg-emerald-100 text-emerald-700",
                      )}
                    >
                      <ThumbsUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(voted)}
                      onClick={() => vote(ins, "down")}
                      aria-label={tr("Alerte peu utile", "تنبيه غير مفيد")}
                      className={cn(
                        "rounded p-1 hover:bg-background",
                        voted === "down" && "bg-rose-100 text-rose-700",
                      )}
                    >
                      <ThumbsDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
