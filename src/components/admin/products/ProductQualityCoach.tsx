import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  evaluateProductQuality,
  type ProductCoachInput,
  type ProductCoachQuickFix,
} from "@/lib/ai/product-coach";
import {
  runProductCoachQuickFix,
  type ProductQuickFixResult,
} from "@/lib/ai/product-coach.functions";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ProductQualityCoach({
  input,
  categoryLabel,
  onApplyQuickFix,
  onOpenWriter,
}: {
  input: ProductCoachInput;
  categoryLabel: string;
  onApplyQuickFix: (patch: ProductQuickFixResult) => void;
  onOpenWriter: () => void;
}) {
  const { tr, locale } = useI18n();
  const execQuickFix = useServerFn(runProductCoachQuickFix);

  const report = useMemo(() => evaluateProductQuality(input), [input]);

  const fixMut = useMutation({
    mutationFn: (mode: "complete_arabic" | "generate_seo") =>
      execQuickFix({
        data: {
          mode,
          nameFr: input.nameFr,
          nameAr: input.nameAr,
          categoryLabel,
          brand: input.brand,
          descFr: input.descFr,
          descAr: input.descAr,
        },
      }),
    onSuccess: (res, mode) => {
      onApplyQuickFix(res);
      toast.success(
        mode === "complete_arabic"
          ? tr(
              "Champs arabes complétés — relisez avant d'enregistrer.",
              "تم إكمال الحقول العربية — راجع قبل الحفظ.",
            )
          : tr("Balises SEO FR/AR générées.", "تم توليد بيانات SEO بنجاح."),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function triggerFix(action: ProductCoachQuickFix) {
    if (action === "open_writer") {
      onOpenWriter();
      return;
    }
    if (input.nameFr.trim().length < 2) {
      toast.error(tr("Saisissez d'abord le nom français du produit.", "أدخل اسم المنتج أولاً."));
      return;
    }
    fixMut.mutate(action);
  }

  const scoreTone =
    report.grade === "excellent"
      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
      : report.grade === "good"
        ? "text-amber-800 bg-amber-50 border-amber-200"
        : "text-rose-700 bg-rose-50 border-rose-200";

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">
            {tr("Coach Qualité & Marge", "مدرب الجودة والهامش")}
          </h2>
        </div>
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums",
            scoreTone,
          )}
        >
          {report.score}/100
        </span>
      </div>

      {/* Live Private Margin Strip (Admin-only) */}
      {report.margin.marginPct != null && report.margin.marginTnd != null && (
        <div
          className={cn(
            "mt-3 flex items-center justify-between rounded-xl border px-3 py-2 text-xs",
            report.margin.status === "healthy"
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
              : report.margin.status === "low"
                ? "border-amber-200 bg-amber-50/70 text-amber-950"
                : "border-rose-200 bg-rose-50/80 text-rose-950",
          )}
        >
          <span className="flex items-center gap-1.5 font-medium">
            <TrendingUp className="h-3.5 w-3.5" />
            {tr("Marge brute estimée", "الهامش المقدر")}
          </span>
          <span className="font-bold tabular-nums">
            {report.margin.marginPct}% ({formatTND(report.margin.marginTnd, locale)})
          </span>
        </div>
      )}

      {report.issues.length === 0 ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            {tr(
              "Fiche complète, bilingue et marge saine — prête à publier.",
              "البطاقة مكتملة وثنائية اللغة والهامش صحي — جاهزة للنشر.",
            )}
          </span>
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {report.issues.slice(0, 5).map((issue) => (
            <li
              key={issue.id}
              className="rounded-xl border border-border/80 bg-muted/30 p-2.5 text-xs"
            >
              <div className="flex items-start gap-2">
                {issue.severity === "critical" ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                ) : issue.severity === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                ) : (
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="font-semibold text-foreground">
                      {locale === "ar" ? issue.titleAr : issue.titleFr}
                    </p>
                    <Badge
                      variant={
                        issue.severity === "critical"
                          ? "destructive"
                          : issue.severity === "warning"
                            ? "secondary"
                            : "outline"
                      }
                      className="px-1.5 py-0 text-[10px]"
                    >
                      {issue.severity === "critical"
                        ? tr("Critique", "حرج")
                        : issue.severity === "warning"
                          ? tr("À améliorer", "مهم")
                          : tr("Conseil", "نصيحة")}
                    </Badge>
                  </div>
                  <p className="leading-snug text-muted-foreground">
                    {locale === "ar" ? issue.detailAr : issue.detailFr}
                  </p>
                  {issue.quickFix && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={fixMut.isPending}
                      onClick={() => triggerFix(issue.quickFix!)}
                      className="mt-1 h-7 gap-1.5 text-[11px]"
                    >
                      {fixMut.isPending && fixMut.variables === issue.quickFix ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3 text-primary" />
                      )}
                      {issue.quickFix === "complete_arabic"
                        ? tr("Compléter en arabe (IA)", "إكمال بالعربية (IA)")
                        : issue.quickFix === "generate_seo"
                          ? tr("Générer SEO FR/AR (IA)", "توليد SEO (IA)")
                          : tr("Ouvrir Rédacteur IA", "فتح المحرر الذكي")}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
