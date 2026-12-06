import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { invalidateServerCache, withServerCache } from "@/lib/cache/server-cache.server";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

export type PublicBlogPost = {
  id: string;
  slug: string;
  category: string;
  title_fr: string;
  title_ar: string | null;
  excerpt_fr: string;
  excerpt_ar: string | null;
  content_fr: string;
  content_ar: string | null;
  cover_image: string | null;
  author_name: string;
  seo_title_fr: string | null;
  seo_title_ar: string | null;
  seo_description_fr: string | null;
  seo_description_ar: string | null;
  seo_keywords: string[];
  is_published: boolean;
  published_at: string;
  updated_at: string;
};

export type PublicCmsPage = {
  id: string;
  slug: string;
  title_fr: string;
  title_ar: string | null;
  content_fr: string;
  content_ar: string | null;
  seo_title_fr: string | null;
  seo_description_fr: string | null;
  show_in_footer: boolean;
  is_published: boolean;
  updated_at: string;
};

export const SEEDED_BLOG_POSTS: PublicBlogPost[] = [
  {
    id: "seed-blog-air-fryer",
    slug: "guide-friteuse-sans-huile-air-fryer-tunisie",
    category: "electromenager",
    title_fr: "Comment choisir sa friteuse sans huile (Air Fryer) en Tunisie en 2026 ?",
    title_ar: "كيف تختار القلاية الهوائية (Air Fryer) المناسبة في تونس؟",
    excerpt_fr:
      "Capacité, puissance, consommation électrique et prix en TND : notre guide complet pour bien choisir votre Air Fryer en Tunisie.",
    excerpt_ar:
      "السعة، القدرة، استهلاك الكهرباء والسعر بالدينار التونسي: دليلك الشامل لاختيار القلاية الهوائية.",
    content_fr: `## Pourquoi l'Air Fryer est devenu indispensable dans les cuisines tunisiennes

La friteuse sans huile permet de préparer des plats croustillants (frites, bricks légers, poulet rôti, légumes grillés) avec jusqu'à 85 % d'huile en moins. En plus du gain santé, la cuisson est 2 fois plus rapide qu'un four classique et consomme moins d'électricité.

## Les 4 critères clés avant d'acheter en Tunisie

- **La capacité (Litres)** : Pour 1 à 2 personnes, 3,5 L suffisent. Pour une famille tunisienne de 3 à 5 personnes, choisissez **4,5 L à 6 L** comme notre Friteuse sans huile AirPure 4,5 L.
- **La puissance (Watts)** : Privilégiez au moins **1400 W à 1500 W** pour obtenir un vrai dorage uniforme sans dessécher les aliments.
- **Le revêtement antiadhésif** : Un panier amovible facile à nettoyer au quotidien est essentiel.
- **La garantie locale & SAV en Tunisie** : Achetez toujours auprès d'une boutique offrant une garantie claire et un paiement à la livraison (COD).

## Quel budget prévoir en Dinar Tunisien (TND) ?

Comptez entre **250 DT et 350 DT** pour un modèle fiable 4,5 L garanti 2 ans avec livraison sur les 24 gouvernorats.`,
    content_ar: `## لماذا أصبحت القلاية الهوائية أساسية في المطبخ التونسي؟

تسمح القلاية الهوائية بطهي الأطعمة المقرمشة بنسبة زيت أقل تصل إلى 85٪ وبسرعة مضاعفة مقارنة بالفرن التقليدي.

## أهم 4 معايير قبل الشراء في تونس

- **السعة باللتر**: لعائلة من 3 إلى 5 أفراد يُنصح بسعة **4.5 إلى 6 لتر**.
- **القدرة الكهربائية**: اختر 1400 إلى 1500 واط لطهي متوازن وسريع.
- **سهولة التنظيف**: سلة قابلة للإزالة بطبقة مانعة للالتصاق.
- **الضمان والتوصيل**: اختر متجراً موثوقاً يوفر الدفع عند الاستلام وضماناً محلياً في 24 ولاية.`,
    cover_image: "/demo/air-fryer.jpg",
    author_name: "Équipe Maison Noura",
    seo_title_fr: "Guide Air Fryer Tunisie 2026 : Prix TND & Conseils — Maison Noura",
    seo_title_ar: "دليل شراء القلاية الهوائية في تونس 2026 — دار نورة",
    seo_description_fr:
      "Comment choisir sa friteuse sans huile (Air Fryer) en Tunisie : capacité 4,5L, puissance 1500W, prix en TND et livraison 24 gouvernorats.",
    seo_description_ar:
      "دليل شامل لاختيار القلاية الهوائية في تونس: السعة، القوة، السعر بالدينار التونسي والتوصيل إلى 24 ولاية.",
    seo_keywords: [
      "air fryer tunisie",
      "friteuse sans huile prix tunisie",
      "electromenager tunisie",
      "paiement a la livraison",
    ],
    is_published: true,
    published_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
  },
  {
    id: "seed-blog-casque-anc",
    slug: "choisir-casque-bluetooth-anc-tunisie",
    category: "audio",
    title_fr:
      "Casque Bluetooth ANC : comment choisir le meilleur son pour le travail et les voyages ?",
    title_ar: "سماعات البلوتوث بعزل الضوضاء ANC: دليلك للاختيار الأمثل",
    excerpt_fr:
      "Réduction de bruit active, autonomie 40h, confort des coussinets et connexion Bluetooth 5.3 : tout savoir avant d'acheter en Tunisie.",
    excerpt_ar: "عزل الضوضاء النشط، عمر البطارية 40 ساعة، الراحة والاتصال عبر بلوتوث 5.3.",
    content_fr: `## Comprendre la réduction de bruit active (ANC)

Que vous travailliez en open-space à Tunis, dans un café ou dans les transports, la technologie ANC filtre les bruits ambiants graves pour vous permettre de rester concentré sans monter le volume.

## Autonomie & confort longue durée

- **Autonomie réelle** : Visez au moins **30 à 40 heures d'écoute** avec charge rapide USB-C.
- **Bluetooth 5.3 stable** : Connexion instantanée sans coupures sur smartphone et ordinateur.
- **Garantie 2 ans en Tunisie** : Tous nos équipements audio (Casque Aura ANC, Nuage Buds, Brise Mini) sont livrés en 24–72h avec paiement à la réception.`,
    content_ar: `## ما هي ميزة عزل الضوضاء النشط ANC؟

تساعد تقنية عزل الضوضاء على تقليل الأصوات المحيطة أثناء العمل أو الدراسة أو السفر للاستمتاع بصوت نقي ومريح.

## عمر البطارية والضمان في تونس

- بطارية تدوم حتى **40 ساعة** مع شحن سريع USB-C.
- ضمان محلي لمدة سنتين وتوصيل سريع إلى 24 ولاية.`,
    cover_image: "/demo/casque-audio.jpg",
    author_name: "Équipe Maison Noura",
    seo_title_fr: "Meilleur Casque Bluetooth ANC en Tunisie — Guide Audio Maison Noura",
    seo_title_ar: "أفضل سماعة بلوتوث بعزل الضوضاء في تونس — دار نورة",
    seo_description_fr:
      "Comparatif et guide d'achat casque sans fil Bluetooth ANC en Tunisie : autonomie 40h, garantie 2 ans, prix en TND et livraison rapide.",
    seo_description_ar: "دليل شراء سماعات الرأس اللاسلكية بعزل الضوضاء في تونس مع ضمان سنتين.",
    seo_keywords: ["casque bluetooth tunisie", "casque anc tunisie", "audio sans fil tunisie"],
    is_published: true,
    published_at: "2026-11-18T10:00:00Z",
    updated_at: "2026-11-18T10:00:00Z",
  },
  {
    id: "seed-blog-espresso",
    slug: "reussir-son-espresso-maison-tunisie",
    category: "electromenager",
    title_fr: "Réussir un vrai espresso crémeux à la maison : 5 astuces de barista",
    title_ar: "5 أسرار لتحضير قهوة إسبريسو مثالية في المنزل",
    excerpt_fr:
      "Pression 15 bars, mouture, température de l'eau et entretien : transformez votre cuisine en coffee shop à Tunis, Sousse ou Sfax.",
    excerpt_ar: "ضغط 15 بار، درجة الطحن وحرارة الماء: استمتع بقهوة إسبريسو احترافية في منزلك.",
    content_fr: `## 1. La pression idéale : 15 bars

Une extraction riche en crema dorée demande une pression stable de 15 bars et une montée en température rapide (1350 W).

## 2. Eau filtrée & préchauffage de la tasse

En Tunisie, l'eau du robinet peut être calcaire : utilisez une eau filtrée peu calcaire pour préserver votre machine Barista Compact et révéler tous les arômes du café.

## 3. Entretien simple chaque mois

Un détartrage régulier prolonge la durée de vie de votre machine espresso de plusieurs années et garantit une température constante.`,
    content_ar: `## 1. الضغط المثالي 15 بار

للحصول على كريمة غنية وذهبية، تحتاج آلة القهوة إلى ضغط مستقر بقوة 15 بار وتسخين سريع.

## 2. جودة الماء والعناية الدورية

استخدم ماءً مفلترًا ونظّف الآلة بانتظام للحفاظ على طعم القهوة وعمر الجهاز.`,
    cover_image: "/demo/machine-espresso.jpg",
    author_name: "Équipe Maison Noura",
    seo_title_fr: "Réussir son Espresso à la Maison en Tunisie — Guide Barista",
    seo_title_ar: "كيف تحضر قهوة إسبريسو مثالية في المنزل — دار نورة",
    seo_description_fr:
      "5 conseils pratiques pour réussir votre espresso maison en Tunisie avec une machine 15 bars. Livraison 24 gouvernorats et garantie 2 ans.",
    seo_description_ar: "نصائح لتحضير قهوة إسبريسو احترافية في المنزل بتونس.",
    seo_keywords: ["machine espresso tunisie", "café maison tunisie", "machine a cafe prix tnd"],
    is_published: true,
    published_at: "2026-11-15T10:00:00Z",
    updated_at: "2026-11-15T10:00:00Z",
  },
];

export const SEEDED_CMS_PAGES: PublicCmsPage[] = [
  {
    id: "seed-cms-a-propos",
    slug: "a-propos",
    title_fr: "À propos de Maison Noura",
    title_ar: "من نحن — دار نورة",
    content_fr: `## Une maison tunisienne dédiée à l'essentiel du quotidien

**Maison Noura** sélectionne avec exigence des pièces de mode, d'audio, de petit électroménager et d'art de la table pensées pour durer.

## Nos engagements en Tunisie

- **Qualité vérifiée** avant chaque expédition depuis nos entrepôts.
- **Livraison rapide 24–72h** dans les 24 gouvernorats de Tunisie.
- **Paiement en toute sérénité** : en espèces à la livraison (COD) ou en ligne en Dinar Tunisien (TND).
- **Service client humain** joignable 6j/7 par téléphone et WhatsApp.`,
    content_ar: `## دار نورة: أناقة وجودة لكل يوم في تونس

تختار **دار نورة** بعناية منتجات الأزياء، الصوتيات، الأجهزة المنزلية والديكور لتجمع بين الجودة العالية والتصميم الأنيق.

## التزاماتنا

- توصيل سريع خلال 24 إلى 72 ساعة إلى 24 ولاية.
- دفع آمن عند الاستلام أو إلكترونياً بالدينار التونسي.
- خدمة حرفاء متوفرة 6 أيام في الأسبوع عبر الهاتف وواتساب.`,
    seo_title_fr: "À propos de Maison Noura — Boutique en ligne Tunisie",
    seo_description_fr:
      "Découvrez l'histoire et les engagements de Maison Noura : mode, audio, électroménager et déco livrés partout en Tunisie avec paiement à la livraison.",
    show_in_footer: true,
    is_published: true,
    updated_at: "2026-11-20T10:00:00Z",
  },
  {
    id: "seed-cms-guide-tailles",
    slug: "guide-tailles",
    title_fr: "Guide des tailles (Mode Femme & Homme)",
    title_ar: "دليل المقاسات (أزياء النساء والرجال)",
    content_fr: `## Comment bien prendre vos mesures

Utilisez un mètre ruban souple sans serrer autour du tour de poitrine, du tour de taille et du tour de hanches.

## Correspondance des tailles standards

- **XS** : Poitrine 82–86 cm · Taille 64–68 cm
- **S** : Poitrine 86–90 cm · Taille 68–72 cm
- **M** : Poitrine 90–96 cm · Taille 72–78 cm
- **L** : Poitrine 96–102 cm · Taille 78–84 cm
- **XL** : Poitrine 102–110 cm · Taille 84–92 cm

## Un doute entre deux tailles ?

Écrivez-nous directement sur WhatsApp : notre équipe vous conseille en 2 minutes, et **l'échange de taille est accepté sous 14 jours**.`,
    content_ar: `## كيف تختار مقاسك الصحيح؟

- **XS**: الصدر 82–86 سم · الخصر 64–68 سم
- **S**: الصدر 86–90 سم · الخصر 68–72 سم
- **M**: الصدر 90–96 سم · الخصر 72–78 سم
- **L**: الصدر 96–102 سم · الخصر 78–84 سم
- **XL**: الصدر 102–110 سم · الخصر 84–92 سم

في حالة التردد بين مقاسين، تواصل معنا على واتساب مع إمكانية الاستبدال خلال 14 يوماً.`,
    seo_title_fr: "Guide des tailles Femme & Homme — Maison Noura Tunisie",
    seo_description_fr:
      "Consultez notre guide des tailles XS à XL pour bien choisir vos vêtements Maison Noura en Tunisie. Échange facile sous 14 jours.",
    show_in_footer: true,
    is_published: true,
    updated_at: "2026-11-20T10:00:00Z",
  },
];

export const getPublicBlogPosts = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicBlogPost[]> =>
    withServerCache(
      "blog:public-posts",
      { ttlSeconds: 180, swrSeconds: 600, tags: ["blog", "feeds"] },
      async () => {
        const sb = publicClient();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (sb as any)
          .from("blog_posts")
          .select("*")
          .eq("is_published", true)
          .order("published_at", { ascending: false })
          .limit(100);
        if (error || !data || data.length === 0) return SEEDED_BLOG_POSTS;
        return data as PublicBlogPost[];
      },
    ),
);

export const getBlogPostBySlug = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string; preview?: string | undefined }) =>
    z
      .object({
        slug: z.string().min(1).max(200),
        preview: z.string().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<(PublicBlogPost & { __preview?: boolean }) | null> => {
    const sb = publicClient();
    if (data.preview) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: draft, error } = await (sb as any).rpc("resolve_cms_preview_entity", {
        _token: data.preview,
        _entity_type: "blog",
        _slug: data.slug,
      });
      if (!error && draft) {
        return { ...(draft as PublicBlogPost), __preview: true };
      }
    }
    return withServerCache(
      `blog:post:${data.slug}`,
      { ttlSeconds: 180, swrSeconds: 600, tags: ["blog"] },
      async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: row, error } = await (sb as any)
          .from("blog_posts")
          .select("*")
          .eq("slug", data.slug)
          .eq("is_published", true)
          .maybeSingle();
        if (!error && row) return row as PublicBlogPost;
        return SEEDED_BLOG_POSTS.find((p) => p.slug === data.slug) ?? null;
      },
    );
  });

export const getPublicCmsPages = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicCmsPage[]> =>
    withServerCache(
      "cms:public-pages",
      { ttlSeconds: 300, swrSeconds: 900, tags: ["cms", "feeds"] },
      async () => {
        const sb = publicClient();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (sb as any)
          .from("cms_pages")
          .select("*")
          .eq("is_published", true)
          .order("title_fr")
          .limit(100);
        if (error || !data || data.length === 0) return SEEDED_CMS_PAGES;
        return data as PublicCmsPage[];
      },
    ),
);

export const getCmsPageBySlug = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string; preview?: string | undefined }) =>
    z
      .object({
        slug: z.string().min(1).max(200),
        preview: z.string().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<(PublicCmsPage & { __preview?: boolean }) | null> => {
    const sb = publicClient();
    if (data.preview) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: draft, error } = await (sb as any).rpc("resolve_cms_preview_entity", {
        _token: data.preview,
        _entity_type: "page",
        _slug: data.slug,
      });
      if (!error && draft) {
        return { ...(draft as PublicCmsPage), __preview: true };
      }
    }
    return withServerCache(
      `cms:page:${data.slug}`,
      { ttlSeconds: 300, swrSeconds: 900, tags: ["cms"] },
      async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: row, error } = await (sb as any)
          .from("cms_pages")
          .select("*")
          .eq("slug", data.slug)
          .eq("is_published", true)
          .maybeSingle();
        if (!error && row) return row as PublicCmsPage;
        return SEEDED_CMS_PAGES.find((p) => p.slug === data.slug) ?? null;
      },
    );
  });

export const publicBlogPostsQuery = () =>
  queryOptions({
    queryKey: ["public", "blog-posts"],
    queryFn: () => getPublicBlogPosts(),
    staleTime: 3 * 60_000,
  });

export const blogPostQuery = (slug: string, preview?: string) =>
  queryOptions({
    queryKey: ["public", "blog-post", slug, preview ?? ""],
    queryFn: () => getBlogPostBySlug({ data: { slug, preview } }),
    staleTime: preview ? 0 : 3 * 60_000,
  });

export const publicCmsPagesQuery = () =>
  queryOptions({
    queryKey: ["public", "cms-pages"],
    queryFn: () => getPublicCmsPages(),
    staleTime: 5 * 60_000,
  });

export const cmsPageQuery = (slug: string, preview?: string) =>
  queryOptions({
    queryKey: ["public", "cms-page", slug, preview ?? ""],
    queryFn: () => getCmsPageBySlug({ data: { slug, preview } }),
    staleTime: preview ? 0 : 5 * 60_000,
  });

/* ---------------- Admin CRUD ---------------- */

export const adminListBlogAndCms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    const [postsRes, pagesRes] = await Promise.all([
      sb.from("blog_posts").select("*").order("created_at", { ascending: false }).limit(200),
      sb.from("cms_pages").select("*").order("title_fr").limit(100),
    ]);
    const hasTables = !postsRes.error && !pagesRes.error;
    return {
      hasTables,
      posts: hasTables ? ((postsRes.data ?? []) as PublicBlogPost[]) : SEEDED_BLOG_POSTS,
      pages: hasTables ? ((pagesRes.data ?? []) as PublicCmsPage[]) : SEEDED_CMS_PAGES,
    };
  });

const saveBlogSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().min(2).max(180),
  category: z.string().trim().min(2).max(60).default("guides"),
  title_fr: z.string().trim().min(3).max(200),
  title_ar: z.string().trim().max(200).optional(),
  excerpt_fr: z.string().trim().max(400).default(""),
  excerpt_ar: z.string().trim().max(400).optional(),
  content_fr: z.string().trim().min(10),
  content_ar: z.string().trim().optional(),
  cover_image: z.string().trim().max(500).optional(),
  author_name: z.string().trim().max(120).default("Équipe Maison Noura"),
  seo_title_fr: z.string().trim().max(160).optional(),
  seo_description_fr: z.string().trim().max(240).optional(),
  seo_keywords: z.array(z.string().trim()).default([]),
  is_published: z.boolean().default(true),
});

export const adminSaveBlogPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof saveBlogSchema>) => saveBlogSchema.parse(input))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    const payload = {
      slug: data.slug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-|-$/g, ""),
      category: data.category,
      title_fr: data.title_fr,
      title_ar: data.title_ar || null,
      excerpt_fr: data.excerpt_fr,
      excerpt_ar: data.excerpt_ar || null,
      content_fr: data.content_fr,
      content_ar: data.content_ar || null,
      cover_image: data.cover_image || null,
      author_name: data.author_name,
      seo_title_fr: data.seo_title_fr || null,
      seo_description_fr: data.seo_description_fr || null,
      seo_keywords: data.seo_keywords.filter(Boolean),
      is_published: data.is_published,
      updated_at: new Date().toISOString(),
    };
    const res = data.id
      ? await sb.from("blog_posts").update(payload).eq("id", data.id)
      : await sb.from("blog_posts").insert(payload);
    if (res.error) {
      throw new Error(
        res.error.code === "PGRST205" || res.error.message?.includes("does not exist")
          ? "Exécutez la migration 0038 dans Supabase SQL Editor pour activer l'enregistrement en base."
          : res.error.message,
      );
    }
    await invalidateServerCache(["blog", "feeds"]);
    return { ok: true as const };
  });

export const adminDeleteBlogPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).from("blog_posts").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await invalidateServerCache(["blog", "feeds"]);
    return { ok: true as const };
  });

const saveCmsPageSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().min(2).max(160),
  title_fr: z.string().trim().min(2).max(200),
  title_ar: z.string().trim().max(200).optional(),
  content_fr: z.string().trim().min(10),
  content_ar: z.string().trim().optional(),
  seo_title_fr: z.string().trim().max(160).optional(),
  seo_description_fr: z.string().trim().max(240).optional(),
  show_in_footer: z.boolean().default(true),
  is_published: z.boolean().default(true),
});

export const adminSaveCmsPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof saveCmsPageSchema>) => saveCmsPageSchema.parse(input))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    const payload = {
      slug: data.slug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-|-$/g, ""),
      title_fr: data.title_fr,
      title_ar: data.title_ar || null,
      content_fr: data.content_fr,
      content_ar: data.content_ar || null,
      seo_title_fr: data.seo_title_fr || null,
      seo_description_fr: data.seo_description_fr || null,
      show_in_footer: data.show_in_footer,
      is_published: data.is_published,
      updated_at: new Date().toISOString(),
    };
    const res = data.id
      ? await sb.from("cms_pages").update(payload).eq("id", data.id)
      : await sb.from("cms_pages").insert(payload);
    if (res.error) {
      throw new Error(
        res.error.code === "PGRST205" || res.error.message?.includes("does not exist")
          ? "Exécutez la migration 0038 dans Supabase SQL Editor pour activer l'enregistrement en base."
          : res.error.message,
      );
    }
    await invalidateServerCache(["cms", "feeds"]);
    return { ok: true as const };
  });

export const adminDeleteCmsPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).from("cms_pages").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await invalidateServerCache(["cms", "feeds"]);
    return { ok: true as const };
  });
