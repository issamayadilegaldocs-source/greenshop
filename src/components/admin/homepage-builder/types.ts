import type { HomepageSectionRow } from "@/lib/rbac.functions";

export type ViewportMode = "desktop" | "tablet" | "mobile";
export type BuilderLang = "fr" | "ar";

export type BuilderSection = HomepageSectionRow & {
  hasDraft?: boolean;
};

export type SectionCategory = "hero" | "products" | "banners" | "engagement";

export type SectionMeta = {
  key: string;
  labelFr: string;
  labelAr: string;
  descFr: string;
  descAr: string;
  category: SectionCategory;
  pinned?: boolean;
};

export const BUILTIN_BANNERS = ["banner_tri", "banner_wide"];

export function getSectionMeta(
  sectionKey: string,
  tr: (fr: string, ar: string) => string,
): {
  label: string;
  desc: string;
  category: SectionCategory;
  pinned: boolean;
} {
  const map: Record<string, Omit<SectionMeta, "key">> = {
    hero_banner: {
      labelFr: "Carrousel principal & Tuiles",
      labelAr: "العارض الرئيسي والمربعات",
      descFr: "Grande bannière en haut de la boutique avec 2 tuiles promo à droite.",
      descAr: "اللافتة الكبرى أعلى المتجر مع مربعين ترويجيين.",
      category: "hero",
      pinned: true,
    },
    featured_categories: {
      labelFr: "Catégories & Marques",
      labelAr: "الأقسام والعلامات",
      descFr: "Vos univers produits, la bande des marques et les tendances.",
      descAr: "أقسام المنتجات وشريط العلامات والأكثر رواجاً.",
      category: "products",
    },
    best_sellers: {
      labelFr: "Sélection phare",
      labelAr: "الأكثر مبيعاً",
      descFr: "Met en avant vos produits vedettes et meilleures ventes.",
      descAr: "يعرض أبرز المنتجات والأكثر مبيعاً.",
      category: "products",
    },
    special_offers: {
      labelFr: "Ventes Flash & Promos",
      labelAr: "تخفيضات سريعة",
      descFr: "Affiche automatiquement les articles actuellement en promotion.",
      descAr: "يعرض المنتجات المخفضة حالياً تلقائياً.",
      category: "products",
    },
    new_arrivals: {
      labelFr: "Nouveautés & Bannières promo",
      labelAr: "وصل حديثاً ولافتات",
      descFr: "Vitrine 3D, bannières promotionnelles et derniers arrivages.",
      descAr: "عرض ثلاثي الأبعاد ولافتات ترويجية وأحدث المنتجات.",
      category: "products",
    },
    recently_viewed: {
      labelFr: "Récemment consultés",
      labelAr: "شاهدتها مؤخراً",
      descFr: "Rappelle au visiteur les articles qu'il vient de regarder.",
      descAr: "يذكر الزائر بالمنتجات التي تصفحها مؤخراً.",
      category: "products",
    },
    testimonials: {
      labelFr: "Avis clients & Étapes",
      labelAr: "آراء الحرفاء والخطوات",
      descFr: "Témoignages vérifiés et comment commander en 3 étapes.",
      descAr: "شهادات الحرفاء وكيفية الطلب في 3 خطوات.",
      category: "engagement",
    },
    newsletter: {
      labelFr: "Inscription Newsletter",
      labelAr: "النشرة البريدية",
      descFr: "Capture les e-mails pour vos offres privées et nouveautés.",
      descAr: "لجمع البريد الإلكتروني للعروض الخاصة والجديد.",
      category: "engagement",
    },
    banner_tri: {
      labelFr: "Trois bannières",
      labelAr: "ثلاث لافتات",
      descFr: "Trois visuels côte à côte cliquables vers vos collections.",
      descAr: "ثلاث صور ترويجية متجاورة قابلة للنقر.",
      category: "banners",
    },
    banner_wide: {
      labelFr: "Grande bannière large",
      labelAr: "لافتة عريضة",
      descFr: "Une grande bannière panoramique pour une campagne phare.",
      descAr: "لافتة بانورامية كبيرة لحملة رئيسية.",
      category: "banners",
    },
  };

  const found = map[sectionKey];
  if (found) {
    return {
      label: tr(found.labelFr, found.labelAr),
      desc: tr(found.descFr, found.descAr),
      category: found.category,
      pinned: Boolean(found.pinned),
    };
  }

  if (sectionKey.startsWith("row_")) {
    return {
      label: tr("Rangée de produits", "صف منتجات"),
      desc: tr(
        "Carrousel dynamique filtré par catégorie, tri ou promos.",
        "صف منتجات ديناميكي حسب القسم أو العروض.",
      ),
      category: "products",
      pinned: false,
    };
  }

  if (sectionKey.startsWith("grid_")) {
    return {
      label: tr("Grille visuelle / Catégories", "شبكة صور وأقسام"),
      desc: tr(
        "Cartes cliquables avec vos propres photos, titres et liens.",
        "بطاقات قابلة للنقر بصورك وعناوينك الخاصة.",
      ),
      category: "banners",
      pinned: false,
    };
  }

  if (sectionKey.startsWith("feature_")) {
    return {
      label: tr("Bloc Image + Texte", "كتلة صورة + نص"),
      desc: tr(
        "Section éditoriale ou promo avec photo, texte et bouton d'action.",
        "قسم ترويجي بصورة ونص وزر.",
      ),
      category: "engagement",
      pinned: false,
    };
  }

  return {
    label: tr("Bloc Bannières", "كتلة لافتات"),
    desc: tr(
      "1 à 4 images cliquables en pleine largeur ou en grille.",
      "من 1 إلى 4 صور قابلة للنقر.",
    ),
    category: "banners",
    pinned: false,
  };
}

export type VisualBlockTemplate = {
  id: string;
  kind: "row" | "banner" | "grid" | "feature";
  visual:
    | "promo-row"
    | "category-row"
    | "trending-row"
    | "new-row"
    | "wide-banner"
    | "grid-banner"
    | "mobile-banner"
    | "custom-grid"
    | "feature-split";
  labelFr: string;
  labelAr: string;
  descFr: string;
  descAr: string;
  titleFr: string;
  titleAr: string;
  config: Record<string, unknown>;
};

export const VISUAL_BLOCK_TEMPLATES: readonly VisualBlockTemplate[] = [
  {
    id: "tpl_custom_grid",
    kind: "grid",
    visual: "custom-grid",
    labelFr: "Grille Catégories / Collections",
    labelAr: "شبكة أقسام ومجموعات مخصصة",
    descFr: "Créez vos propres cartes visuelles (photos, titres, liens) sur 2 à 6 colonnes.",
    descAr: "أنشئ بطاقاتك الخاصة بالصور والعناوين والروابط.",
    titleFr: "Explorez nos collections",
    titleAr: "اكتشف مجموعاتنا",
    config: {
      columns: 4,
      aspect: "portrait",
      cards: [
        {
          image: "",
          title_fr: "Collection 1",
          title_ar: "تشكيلة 1",
          subtitle_fr: "",
          subtitle_ar: "",
          link: "/shop",
        },
        {
          image: "",
          title_fr: "Collection 2",
          title_ar: "تشكيلة 2",
          subtitle_fr: "",
          subtitle_ar: "",
          link: "/shop",
        },
        {
          image: "",
          title_fr: "Collection 3",
          title_ar: "تشكيلة 3",
          subtitle_fr: "",
          subtitle_ar: "",
          link: "/shop",
        },
        {
          image: "",
          title_fr: "Collection 4",
          title_ar: "تشكيلة 4",
          subtitle_fr: "",
          subtitle_ar: "",
          link: "/shop",
        },
      ],
      device_visibility: "all",
    },
  },
  {
    id: "tpl_feature_split",
    kind: "feature",
    visual: "feature-split",
    labelFr: "Bloc Image + Texte + Bouton",
    labelAr: "كتلة صورة + نص + زر",
    descFr: "Mettez en valeur une histoire, une offre ou un produit phare (50/50).",
    descAr: "أبرز قصة علامتك أو عرضاً خاصاً مع صورة وزر.",
    titleFr: "La qualité livrée chez vous",
    titleAr: "الجودة تصلك حتى باب منزلك",
    config: {
      image_fr: "",
      image_ar: "",
      image_side: "left",
      badge_fr: "Sélection exclusive",
      badge_ar: "اختيار حصري",
      body_fr:
        "Découvrez nos pièces soigneusement sélectionnées, livrées partout en Tunisie avec paiement à la réception.",
      body_ar: "اكتشف منتجاتنا المختارة بعناية مع التوصيل لكامل تونس والدفع عند الاستلام.",
      cta_fr: "Découvrir maintenant",
      cta_ar: "اكتشف الآن",
      link: "/shop",
      theme: "soft",
      device_visibility: "all",
    },
  },
  {
    id: "tpl_category_row",
    kind: "row",
    visual: "category-row",
    labelFr: "Rangée par Catégorie",
    labelAr: "صف حسب القسم",
    descFr: "Affiche les produits d'une catégorie au choix (Femme, Maison, Beauté…).",
    descAr: "يعرض منتجات قسم من اختيارك.",
    titleFr: "Notre sélection",
    titleAr: "اختياراتنا لك",
    config: { slug: "", sort: "new", sale: false, device_visibility: "all" },
  },
  {
    id: "tpl_flash_sale",
    kind: "row",
    visual: "promo-row",
    labelFr: "Rangée Promos Flash",
    labelAr: "صف عروض فلاش",
    descFr: "Met automatiquement en avant vos articles en promotion.",
    descAr: "يعرض المنتجات المخفضة تلقائياً.",
    titleFr: "Ventes Flash du moment 🔥",
    titleAr: "عروض فلاش اليوم 🔥",
    config: { slug: "", sort: "price_asc", sale: true, device_visibility: "all" },
  },
  {
    id: "tpl_trending",
    kind: "row",
    visual: "trending-row",
    labelFr: "Tendances & Populaires",
    labelAr: "الأكثر رواجاً ومبيعاً",
    descFr: "Les produits les plus consultés et achetés de la boutique.",
    descAr: "المنتجات الأكثر طلباً في المتجر.",
    titleFr: "Tendances de la semaine",
    titleAr: "الأكثر طلباً هذا الأسبوع",
    config: { slug: "", sort: "popular", sale: false, device_visibility: "all" },
  },
  {
    id: "tpl_new_arrivals",
    kind: "row",
    visual: "new-row",
    labelFr: "Derniers Arrivages",
    labelAr: "وصل حديثاً",
    descFr: "Les tout derniers produits ajoutés au catalogue.",
    descAr: "أحدث المنتجات المضافة للمتجر.",
    titleFr: "Nouveautés Maison Noura",
    titleAr: "جديد دار نورة",
    config: { slug: "", sort: "new", sale: false, device_visibility: "all" },
  },
  {
    id: "tpl_banner_wide",
    kind: "banner",
    visual: "wide-banner",
    labelFr: "Grande Bannière Promo",
    labelAr: "لافتة ترويجية عريضة",
    descFr: "Image pleine largeur cliquable (Soldes, Ramadan, Rentrée…).",
    descAr: "صورة عريضة قابلة للنقر للحملات والمناسبات.",
    titleFr: "Bannière campagne",
    titleAr: "لافتة الحملة",
    config: { items: [], device_visibility: "all" },
  },
  {
    id: "tpl_banner_grid",
    kind: "banner",
    visual: "grid-banner",
    labelFr: "Grille de Bannières (2–3)",
    labelAr: "شبكة لافتات (2–3)",
    descFr: "Plusieurs visuels côte à côte pour mettre en avant vos univers.",
    descAr: "عدة صور متجاورة لإبراز الأقسام.",
    titleFr: "Nos univers en images",
    titleAr: "أقسامنا بالصور",
    config: { items: [], device_visibility: "all" },
  },
  {
    id: "tpl_mobile_banner",
    kind: "banner",
    visual: "mobile-banner",
    labelFr: "Bannière Mobile Exclusive",
    labelAr: "لافتة خاصة بالهاتف",
    descFr: "Visible uniquement sur smartphone pour vos campagnes mobiles.",
    descAr: "تظهر على الهواتف الذكية فقط.",
    titleFr: "Offre mobile exclusive",
    titleAr: "عرض حصري للهاتف",
    config: { items: [], device_visibility: "mobile" },
  },
];

export const DRAG_REORDER_MIME = "application/x-visual-home-reorder";
export const DRAG_TEMPLATE_MIME = "application/x-visual-home-template";
