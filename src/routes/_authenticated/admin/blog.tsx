import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  adminDeleteBlogPost,
  adminDeleteCmsPage,
  adminListBlogAndCms,
  adminSaveBlogPost,
  adminSaveCmsPage,
  type PublicBlogPost,
  type PublicCmsPage,
} from "@/lib/growth/cms-blog.functions";
import { analyzeSeoScore, canonicalUrl } from "@/lib/growth/seo";
import { generateSeoBlogPostDraft } from "@/lib/ai/growth-ai.functions";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/blog")({
  head: () => ({
    meta: [
      { title: "Blog SEO & Pages CMS — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminBlogCmsPage,
});

function slugify(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function AdminBlogCmsPage() {
  const { tr } = useI18n();
  const qc = useQueryClient();

  const dataQ = useQuery({
    queryKey: ["admin", "blog-cms"],
    queryFn: () => adminListBlogAndCms(),
  });

  // Blog editor state
  const [postOpen, setPostOpen] = useState(false);
  const [editPostId, setEditPostId] = useState<string | undefined>();
  const [pTitleFr, setPTitleFr] = useState("");
  const [pTitleAr, setPTitleAr] = useState("");
  const [pSlug, setPSlug] = useState("");
  const [pCategory, setPCategory] = useState("guides");
  const [pExcerptFr, setPExcerptFr] = useState("");
  const [pContentFr, setPContentFr] = useState("");
  const [pContentAr, setPContentAr] = useState("");
  const [pCover, setPCover] = useState("/demo/air-fryer.jpg");
  const [pSeoTitle, setPSeoTitle] = useState("");
  const [pSeoDesc, setPSeoDesc] = useState("");
  const [pKeywords, setPKeywords] = useState("");
  const [pPublished, setPPublished] = useState(true);
  const [aiTopic, setAiTopic] = useState("");

  const aiDraftMut = useMutation({
    mutationFn: () =>
      generateSeoBlogPostDraft({
        data: {
          topic: aiTopic.trim() || pTitleFr.trim() || "Guide achat Tunisie",
          category: pCategory || "guides",
          keywords: pKeywords,
        },
      }),
    onSuccess: (res) => {
      setPTitleFr(res.title_fr);
      setPTitleAr(res.title_ar);
      if (!editPostId) setPSlug(res.slug);
      setPExcerptFr(res.excerpt_fr);
      setPContentFr(res.content_fr);
      setPContentAr(res.content_ar);
      setPSeoTitle(res.seo_title_fr);
      setPSeoDesc(res.seo_description_fr);
      setPKeywords(res.seo_keywords.join(", "));
      toast.success(
        tr(
          `Brouillon SEO généré (${res.linkedProductsCount} produit(s) lié(s))`,
          `تم إنشاء مسودة SEO (${res.linkedProductsCount} منتجات مرتبطة)`,
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  // CMS page editor state
  const [pageOpen, setPageOpen] = useState(false);
  const [editPageId, setEditPageId] = useState<string | undefined>();
  const [cTitleFr, setCTitleFr] = useState("");
  const [cTitleAr, setCTitleAr] = useState("");
  const [cSlug, setCSlug] = useState("");
  const [cContentFr, setCContentFr] = useState("");
  const [cContentAr, setCContentAr] = useState("");
  const [cSeoTitle, setCSeoTitle] = useState("");
  const [cSeoDesc, setCSeoDesc] = useState("");
  const [cPublished, setCPublished] = useState(true);

  function openNewPost() {
    setEditPostId(undefined);
    setPTitleFr("");
    setPTitleAr("");
    setPSlug("");
    setPCategory("guides");
    setPExcerptFr("");
    setPContentFr("## Introduction\n\n");
    setPContentAr("");
    setPCover("/demo/air-fryer.jpg");
    setPSeoTitle("");
    setPSeoDesc("");
    setPKeywords("tunisie, maison noura");
    setPPublished(true);
    setPostOpen(true);
  }

  function openEditPost(p: PublicBlogPost) {
    setEditPostId(p.id.startsWith("seed-") ? undefined : p.id);
    setPTitleFr(p.title_fr);
    setPTitleAr(p.title_ar ?? "");
    setPSlug(p.slug);
    setPCategory(p.category);
    setPExcerptFr(p.excerpt_fr);
    setPContentFr(p.content_fr);
    setPContentAr(p.content_ar ?? "");
    setPCover(p.cover_image ?? "");
    setPSeoTitle(p.seo_title_fr ?? "");
    setPSeoDesc(p.seo_description_fr ?? "");
    setPKeywords((p.seo_keywords ?? []).join(", "));
    setPPublished(p.is_published);
    setPostOpen(true);
  }

  function openNewPage() {
    setEditPageId(undefined);
    setCTitleFr("");
    setCTitleAr("");
    setCSlug("");
    setCContentFr("## Présentation\n\n");
    setCContentAr("");
    setCSeoTitle("");
    setCSeoDesc("");
    setCPublished(true);
    setPageOpen(true);
  }

  function openEditPage(p: PublicCmsPage) {
    setEditPageId(p.id.startsWith("seed-") ? undefined : p.id);
    setCTitleFr(p.title_fr);
    setCTitleAr(p.title_ar ?? "");
    setCSlug(p.slug);
    setCContentFr(p.content_fr);
    setCContentAr(p.content_ar ?? "");
    setCSeoTitle(p.seo_title_fr ?? "");
    setCSeoDesc(p.seo_description_fr ?? "");
    setCPublished(p.is_published);
    setPageOpen(true);
  }

  const savePostMut = useMutation({
    mutationFn: () =>
      adminSaveBlogPost({
        data: {
          ...(editPostId ? { id: editPostId } : {}),
          slug: pSlug || slugify(pTitleFr),
          category: pCategory,
          title_fr: pTitleFr,
          title_ar: pTitleAr,
          excerpt_fr: pExcerptFr,
          content_fr: pContentFr,
          content_ar: pContentAr,
          cover_image: pCover,
          seo_title_fr: pSeoTitle,
          seo_description_fr: pSeoDesc,
          seo_keywords: pKeywords
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean),
          is_published: pPublished,
        },
      }),
    onSuccess: () => {
      setPostOpen(false);
      toast.success(tr("Article SEO enregistré & publié !", "تم حفظ المقال بنجاح!"));
      qc.invalidateQueries({ queryKey: ["admin", "blog-cms"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delPostMut = useMutation({
    mutationFn: (id: string) => adminDeleteBlogPost({ data: { id } }),
    onSuccess: () => {
      toast.success(tr("Article supprimé", "تم حذف المقال"));
      qc.invalidateQueries({ queryKey: ["admin", "blog-cms"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const savePageMut = useMutation({
    mutationFn: () =>
      adminSaveCmsPage({
        data: {
          ...(editPageId ? { id: editPageId } : {}),
          slug: cSlug || slugify(cTitleFr),
          title_fr: cTitleFr,
          title_ar: cTitleAr,
          content_fr: cContentFr,
          content_ar: cContentAr,
          seo_title_fr: cSeoTitle,
          seo_description_fr: cSeoDesc,
          is_published: cPublished,
        },
      }),
    onSuccess: () => {
      setPageOpen(false);
      toast.success(tr("Page CMS enregistrée !", "تم حفظ الصفحة بنجاح!"));
      qc.invalidateQueries({ queryKey: ["admin", "blog-cms"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delPageMut = useMutation({
    mutationFn: (id: string) => adminDeleteCmsPage({ data: { id } }),
    onSuccess: () => {
      toast.success(tr("Page supprimée", "تم حذف الصفحة"));
      qc.invalidateQueries({ queryKey: ["admin", "blog-cms"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const liveSeo = analyzeSeoScore({
    title: pTitleFr,
    metaTitle: pSeoTitle,
    metaDescription: pSeoDesc || pExcerptFr,
    slug: pSlug || slugify(pTitleFr),
    content: pContentFr,
    keywords: pKeywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean),
    coverImage: pCover,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BookOpen}
        title={tr("Blog SEO & Pages CMS Libres", "المدونة SEO وصفحات CMS")}
        description={tr(
          "Rédigez des articles optimisés Google (JSON-LD, sitemap auto, score SEO) et gérez vos pages libres.",
          "أنشئ مقالات محسّنة لمحركات البحث وصفحات حرة لمتجرك.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/blog" target="_blank">
                <ExternalLink className="h-4 w-4" />
                {tr("Voir le Blog", "عرض المدونة")}
              </Link>
            </Button>
            <Button size="sm" variant="outline" onClick={openNewPage}>
              <FileText className="h-4 w-4" />
              {tr("+ Page CMS", "+ صفحة CMS")}
            </Button>
            <Button size="sm" onClick={openNewPost}>
              <Plus className="h-4 w-4" />
              {tr("+ Nouvel article SEO", "+ مقال جديد")}
            </Button>
          </div>
        }
      />

      {dataQ.data && !dataQ.data.hasTables && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {tr(
            "Aperçu des articles & pages intégrés actifs sur le site. Pour créer/modifier vos propres articles en base de données, exécutez la migration 0038_growth_blog_cms_influencers_email.sql dans Supabase SQL Editor.",
            "يتم عرض المقالات والصفحات الافتراضية حالياً. لتفعيل الحفظ المباشر في قاعدة البيانات، يرجى تشغيل الترحيل 0038 في Supabase SQL Editor.",
          )}
        </div>
      )}

      {dataQ.error && <ErrorState error={dataQ.error} onRetry={() => dataQ.refetch()} />}

      <Tabs defaultValue="blog" className="space-y-4">
        <TabsList>
          <TabsTrigger value="blog">
            {tr("Articles Blog SEO", "مقالات المدونة")} ({dataQ.data?.posts.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="pages">
            {tr("Pages CMS libres", "صفحات CMS الحرة")} ({dataQ.data?.pages.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="blog" className="space-y-3">
          {(dataQ.data?.posts ?? []).map((p) => {
            const seo = analyzeSeoScore({
              title: p.title_fr,
              metaTitle: p.seo_title_fr,
              metaDescription: p.seo_description_fr || p.excerpt_fr,
              slug: p.slug,
              content: p.content_fr,
              keywords: p.seo_keywords,
              coverImage: p.cover_image,
            });
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{p.title_fr}</p>
                    <Badge variant={p.is_published ? "default" : "secondary"}>
                      {p.is_published ? tr("Publié", "منشور") : tr("Brouillon", "مسودة")}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={seo.score >= 80 ? "border-emerald-500 text-emerald-700" : ""}
                    >
                      SEO {seo.score}/100
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">/blog/{p.slug}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        const { data, error } = await (supabase as any).rpc(
                          "create_cms_preview_token",
                          {
                            _target_path: `/blog/${p.slug}`,
                            _draft_payload: {},
                            _entity_type: "blog",
                            _entity_id: p.id,
                          },
                        );
                        if (error) throw error;
                        const tok = (data as { token?: string })?.token;
                        if (tok)
                          window.open(
                            `/blog/${p.slug}?preview=${encodeURIComponent(tok)}`,
                            "_blank",
                            "noopener",
                          );
                      } catch (e) {
                        toast.error(dbErrorMessage(e));
                      }
                    }}
                  >
                    {tr("Prévisualiser", "معاينة")}
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/blog/$slug" params={{ slug: p.slug }} target="_blank">
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEditPost(p)}>
                    <Pencil className="h-4 w-4" />
                    {tr("Modifier", "تعديل")}
                  </Button>
                  {!p.id.startsWith("seed-") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => delPostMut.mutate(p.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </TabsContent>

        <TabsContent value="pages" className="space-y-3">
          {(dataQ.data?.pages ?? []).map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card"
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-semibold">{p.title_fr}</p>
                  <Badge variant={p.is_published ? "default" : "secondary"}>
                    {p.is_published ? tr("Publiée", "منشورة") : tr("Brouillon", "مسودة")}
                  </Badge>
                </div>
                <p className="font-mono text-xs text-muted-foreground">/page/{p.slug}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const { data, error } = await (supabase as any).rpc(
                        "create_cms_preview_token",
                        {
                          _target_path: `/page/${p.slug}`,
                          _draft_payload: {},
                          _entity_type: "page",
                          _entity_id: p.id,
                        },
                      );
                      if (error) throw error;
                      const tok = (data as { token?: string })?.token;
                      if (tok)
                        window.open(
                          `/page/${p.slug}?preview=${encodeURIComponent(tok)}`,
                          "_blank",
                          "noopener",
                        );
                    } catch (e) {
                      toast.error(dbErrorMessage(e));
                    }
                  }}
                >
                  {tr("Prévisualiser", "معاينة")}
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <Link to="/page/$slug" params={{ slug: p.slug }} target="_blank">
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="sm" variant="outline" onClick={() => openEditPage(p)}>
                  <Pencil className="h-4 w-4" />
                  {tr("Modifier", "تعديل")}
                </Button>
                {!p.id.startsWith("seed-") && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => delPageMut.mutate(p.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </TabsContent>
      </Tabs>

      {/* Blog Post Dialog with Live Google SERP Preview & SEO Score */}
      <Dialog open={postOpen} onOpenChange={setPostOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editPostId
                ? tr("Modifier l'article SEO", "تعديل المقال")
                : tr("Nouvel article SEO", "مقال SEO جديد")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary-soft/20 p-3">
                <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                <Input
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder={tr(
                    "Thème article IA (ex. Guide friteuse sans huile Tunisie)…",
                    "موضوع المقال الذكي…",
                  )}
                  className="h-8 flex-1 bg-background text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 bg-background text-xs"
                  disabled={aiDraftMut.isPending}
                  onClick={() => aiDraftMut.mutate()}
                >
                  {aiDraftMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                  )}
                  {tr("Co-rédiger SEO (IA)", "توليد مقال SEO")}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">{tr("Titre FR *", "العنوان بالفرنسية *")}</Label>
                  <Input
                    value={pTitleFr}
                    onChange={(e) => {
                      setPTitleFr(e.target.value);
                      if (!editPostId) setPSlug(slugify(e.target.value));
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{tr("Titre AR", "العنوان بالعربية")}</Label>
                  <Input dir="rtl" value={pTitleAr} onChange={(e) => setPTitleAr(e.target.value)} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Slug URL *</Label>
                  <Input dir="ltr" value={pSlug} onChange={(e) => setPSlug(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{tr("Catégorie", "القسم")}</Label>
                  <Input value={pCategory} onChange={(e) => setPCategory(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{tr("Image couverture", "صورة الغلاف")}</Label>
                  <Input dir="ltr" value={pCover} onChange={(e) => setPCover(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{tr("Extrait FR", "ملخص")}</Label>
                <Input value={pExcerptFr} onChange={(e) => setPExcerptFr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  {tr("Contenu FR (Markdown : ## Titre, - puce, **gras**)", "المحتوى بالفرنسية")}
                </Label>
                <Textarea
                  rows={7}
                  value={pContentFr}
                  onChange={(e) => setPContentFr(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  {tr("Contenu AR (facultatif)", "المحتوى بالعربية")}
                </Label>
                <Textarea
                  dir="rtl"
                  rows={4}
                  value={pContentAr}
                  onChange={(e) => setPContentAr(e.target.value)}
                />
              </div>
            </div>

            {/* SEO Inspector */}
            <div className="space-y-4 rounded-xl border bg-muted/30 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Globe className="h-4 w-4 text-primary" /> Score SEO Google
                </span>
                <Badge className={liveSeo.score >= 80 ? "bg-emerald-600 text-white" : ""}>
                  {liveSeo.score}/100
                </Badge>
              </div>
              <div className="rounded-lg border bg-white p-3 text-xs shadow-xs dark:bg-card">
                <p className="truncate text-[11px] text-emerald-700">
                  {canonicalUrl(`/blog/${pSlug || "mon-article"}`)}
                </p>
                <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-blue-700 dark:text-blue-400">
                  {pSeoTitle || pTitleFr || "Titre de votre article — Maison Noura"}
                </p>
                <p className="mt-1 line-clamp-2 text-muted-foreground">
                  {pSeoDesc || pExcerptFr || "Meta description affichée sur Google Tunisie…"}
                </p>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Meta Title (≤ 65 car.)</Label>
                <Input value={pSeoTitle} onChange={(e) => setPSeoTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Meta Description (80–160 car.)</Label>
                <Textarea rows={2} value={pSeoDesc} onChange={(e) => setPSeoDesc(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Mots-clés (séparés par virgule)</Label>
                <Input value={pKeywords} onChange={(e) => setPKeywords(e.target.value)} />
              </div>
              <ul className="space-y-1.5 text-xs">
                {liveSeo.checks.map((c) => (
                  <li key={c.id} className="flex items-center gap-1.5">
                    {c.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <span>{c.label}</span>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between border-t pt-3 text-xs">
                <span>{tr("Publié sur la boutique", "منشور على المتجر")}</span>
                <Switch checked={pPublished} onCheckedChange={setPPublished} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPostOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={savePostMut.isPending || !pTitleFr.trim() || !pContentFr.trim()}
              onClick={() => savePostMut.mutate()}
            >
              {savePostMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CMS Page Dialog */}
      <Dialog open={pageOpen} onOpenChange={setPageOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editPageId
                ? tr("Modifier la page CMS", "تعديل الصفحة")
                : tr("Nouvelle page CMS libre", "صفحة CMS جديدة")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Titre FR *</Label>
                <Input
                  value={cTitleFr}
                  onChange={(e) => {
                    setCTitleFr(e.target.value);
                    if (!editPageId) setCSlug(slugify(e.target.value));
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Titre AR</Label>
                <Input dir="rtl" value={cTitleAr} onChange={(e) => setCTitleAr(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Slug URL (/page/...)</Label>
              <Input dir="ltr" value={cSlug} onChange={(e) => setCSlug(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Meta Title SEO</Label>
                <Input value={cSeoTitle} onChange={(e) => setCSeoTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Meta Description SEO</Label>
                <Input value={cSeoDesc} onChange={(e) => setCSeoDesc(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Contenu FR *</Label>
              <Textarea
                rows={6}
                value={cContentFr}
                onChange={(e) => setCContentFr(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Contenu AR</Label>
              <Textarea
                dir="rtl"
                rows={4}
                value={cContentAr}
                onChange={(e) => setCContentAr(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span>{tr("Page publiée", "منشورة")}</span>
              <Switch checked={cPublished} onCheckedChange={setCPublished} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPageOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={savePageMut.isPending || !cTitleFr.trim() || !cContentFr.trim()}
              onClick={() => savePageMut.mutate()}
            >
              {savePageMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
