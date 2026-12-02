import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MessageSquareText,
  Sparkles,
  Star,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { AdminStatusPill } from "@/components/admin/ui";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate } from "@/lib/format";
import type { ReviewStatus } from "@/lib/orders";
import { analyzeReviewPreModeration, type ReviewTheme } from "@/lib/ai/returns-reviews";
import { draftReviewBrandReply } from "@/lib/ai/returns-reviews.functions";

export const Route = createFileRoute("/_authenticated/admin/reviews")({
  head: () => ({
    meta: [{ title: "Avis — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminReviewsPage,
});

const ALL = "__all__";

type ReviewRow = {
  id: string;
  rating: number;
  comment: string | null;
  author_name: string | null;
  status: ReviewStatus;
  is_verified: boolean;
  created_at: string;
  product_id: string;
  products: { name_fr: string; slug: string } | null;
};

const THEME_LABELS: Record<ReviewTheme, [string, string]> = {
  quality: ["Qualité", "الجودة"],
  sizing: ["Taille", "المقاس"],
  delivery: ["Livraison", "التوصيل"],
  price: ["Prix", "السعر"],
  service: ["Service", "الخدمة"],
};

function AdminReviewsPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [status, setStatus] = useState(ALL);
  const [replyDialog, setReplyDialog] = useState<{
    review: ReviewRow;
    lang: "fr" | "ar";
    reply: string;
    source: "openai" | "local_template" | null;
  } | null>(null);

  const replyMut = useMutation({
    mutationFn: (vars: { reviewId: string; lang: "fr" | "ar" }) =>
      draftReviewBrandReply({ data: { reviewId: vars.reviewId, locale: vars.lang } }),
    onSuccess: (res, vars) => {
      setReplyDialog((prev) =>
        prev && prev.review.id === vars.reviewId
          ? { ...prev, lang: vars.lang, reply: res.reply, source: res.source }
          : prev,
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function openBrandReply(review: ReviewRow) {
    const defaultLang: "fr" | "ar" = locale === "ar" ? "ar" : "fr";
    setReplyDialog({ review, lang: defaultLang, reply: "", source: null });
    replyMut.mutate({ reviewId: review.id, lang: defaultLang });
  }

  const list = useQuery({
    queryKey: ["admin", "reviews", status],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase
        .from("reviews")
        .select(
          "id, rating, comment, author_name, status, is_verified, created_at, product_id, products(name_fr, slug)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (status !== ALL) query = query.eq("status", status as ReviewStatus);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as ReviewRow[];
    },
  });

  const moderate = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: ReviewStatus }) => {
      const { error } = await supabase.from("reviews").update({ status: next }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Avis mis à jour", "تم تحديث التقييم"));
      qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div>
      <PageHeader
        icon={MessageSquareText}
        title={tr("Avis", "التقييمات")}
        description={tr(
          "Modérez les avis publiés sur les fiches produits.",
          "عدّلوا التقييمات المنشورة على صفحات المنتجات.",
        )}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { key: ALL, label: tr("Tous", "الكل") },
          { key: "published", label: tr("Publiés", "منشورة") },
          { key: "hidden", label: tr("Masqués", "مخفية") },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatus(tab.key)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all",
              status === tab.key
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {list.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState
          icon={MessageSquareText}
          title={tr("Aucun avis", "لا توجد تقييمات")}
          description={tr(
            "Les avis clients sur les produits apparaîtront ici.",
            "ستظهر هنا تقييمات الحرفاء للمنتجات.",
          )}
        />
      ) : (
        <ul className="space-y-3">
          {list.data.map((r) => {
            const mod = analyzeReviewPreModeration({
              rating: r.rating,
              comment: r.comment,
              is_verified: r.is_verified,
            });
            return (
              <li
                key={r.id}
                className={cn(
                  "rounded-xl border bg-card p-4 shadow-card",
                  mod.riskLevel === "flag" && "border-rose-300/80 bg-rose-50/20",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${i < r.rating ? "fill-current" : "opacity-30"}`}
                          />
                        ))}
                      </div>
                      <AdminStatusPill
                        label={
                          r.status === "published" ? tr("Publié", "منشور") : tr("Masqué", "مخفي")
                        }
                        tone={r.status === "published" ? "success" : "neutral"}
                      />
                      {r.is_verified && (
                        <Badge variant="outline">{tr("Achat vérifié", "شراء موثّق")}</Badge>
                      )}
                      <Badge
                        variant="secondary"
                        className={cn(
                          "border-0 text-[10px]",
                          mod.sentiment === "positive"
                            ? "bg-emerald-100 text-emerald-900"
                            : mod.sentiment === "mixed"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-rose-100 text-rose-900",
                        )}
                      >
                        {mod.sentiment === "positive"
                          ? tr("Positif", "إيجابي")
                          : mod.sentiment === "mixed"
                            ? tr("Mitigé", "متوسط")
                            : tr("Négatif", "سلبي")}
                      </Badge>
                      {mod.themes.map((th) => (
                        <Badge key={th} variant="outline" className="text-[10px] font-normal">
                          {tr(THEME_LABELS[th][0], THEME_LABELS[th][1])}
                        </Badge>
                      ))}
                      {mod.flags.map((fl) => (
                        <Badge
                          key={fl.code}
                          className="gap-1 border-0 bg-rose-100 text-[10px] text-rose-900 hover:bg-rose-100"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {tr(fl.labelFr, fl.labelAr)}
                        </Badge>
                      ))}
                    </div>
                    <p className="mt-2 font-medium">
                      {r.products ? (
                        <Link
                          to="/product/$slug"
                          params={{ slug: r.products.slug }}
                          className="text-primary hover:underline"
                          target="_blank"
                        >
                          {r.products.name_fr}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {r.author_name || tr("Anonyme", "مجهول")} ·{" "}
                      {formatDate(r.created_at, locale, true)}
                    </p>
                    {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => openBrandReply(r)}>
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      {tr("Réponse marque (IA)", "رد العلامة (IA)")}
                    </Button>
                    {r.status === "published" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={moderate.isPending}
                        onClick={() => moderate.mutate({ id: r.id, next: "hidden" })}
                      >
                        <EyeOff /> {tr("Masquer", "إخفاء")}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={moderate.isPending}
                        onClick={() => moderate.mutate({ id: r.id, next: "published" })}
                      >
                        <Eye /> {tr("Publier", "نشر")}
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={!!replyDialog}
        onOpenChange={(open) => {
          if (!open) setReplyDialog(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              {tr("Réponse de la marque (IA)", "رد العلامة التجارية (IA)")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {replyDialog?.review.comment && (
              <p className="rounded-lg bg-muted/50 p-3 text-xs italic text-muted-foreground">
                « {replyDialog.review.comment} »
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(["fr", "ar"] as const).map((lang) => (
                  <Button
                    key={lang}
                    type="button"
                    size="sm"
                    variant={replyDialog?.lang === lang ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    disabled={replyMut.isPending}
                    onClick={() => {
                      if (!replyDialog) return;
                      setReplyDialog({ ...replyDialog, lang });
                      replyMut.mutate({ reviewId: replyDialog.review.id, lang });
                    }}
                  >
                    {lang === "fr" ? "Français" : "العربية"}
                  </Button>
                ))}
              </div>
              {replyDialog?.source && (
                <span className="text-[11px] text-muted-foreground">
                  {replyDialog.source === "openai"
                    ? tr("Rédigé par IA", "مُحرّر بالذكاء الاصطناعي")
                    : tr("Modèle local", "قالب محلي")}
                </span>
              )}
            </div>

            {replyMut.isPending && !replyDialog?.reply ? (
              <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {tr("Génération de la réponse…", "جاري صياغة الرد…")}
              </div>
            ) : (
              <Textarea
                rows={4}
                value={replyDialog?.reply ?? ""}
                onChange={(e) =>
                  setReplyDialog((prev) => (prev ? { ...prev, reply: e.target.value } : prev))
                }
                className="text-sm leading-relaxed"
              />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReplyDialog(null)}>
              {tr("Fermer", "إغلاق")}
            </Button>
            <Button
              disabled={!replyDialog?.reply}
              onClick={() => {
                if (!replyDialog?.reply) return;
                void navigator.clipboard.writeText(replyDialog.reply);
                toast.success(tr("Réponse copiée", "تم نسخ الرد"));
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {tr("Copier la réponse", "نسخ الرد")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
