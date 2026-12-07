// Home page content edited in the admin and stored in `homepage_sections.config`. Everything read
// here is untrusted: a bad value falls back to the built-in content, it never breaks the page.
import { z } from "zod";

/** A page of this site or an https address; anything else (javascript:, //host) goes to the shop. */
export function safeHref(value: unknown, fallback = "/shop"): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim();
  return /^\/(?![/\\])/.test(v) || /^https:\/\/\S+$/i.test(v) ? v : fallback;
}

const text = z.string().max(200).catch("");
const picture = z.string().refine((v) => safeHref(v, "") !== "");

const imageSchema = z.object({
  image_fr: picture,
  image_ar: z.string().catch(""),
  link: z.unknown().transform((v) => safeHref(v)),
  title_fr: text,
  title_ar: text,
  alt_fr: text,
  alt_ar: text,
});

const slideSchema = imageSchema.extend({
  eyebrow_fr: text,
  eyebrow_ar: text,
  subtitle_fr: text,
  subtitle_ar: text,
  cta_fr: text,
  cta_ar: text,
});

export type HomeImage = z.infer<typeof imageSchema>;
export type HomeSlide = z.infer<typeof slideSchema>;

function list<T extends z.ZodType>(config: unknown, key: string, schema: T): z.output<T>[] {
  const raw = (config as Record<string, unknown> | null | undefined)?.[key];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const parsed = schema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export const homeSlides = (config: unknown) => list(config, "slides", slideSchema);
export const homeImages = (config: unknown, key = "items") => list(config, key, imageSchema);

export const imageFor = (item: { image_fr: string; image_ar?: string }, locale: string) =>
  locale === "ar" && item.image_ar && safeHref(item.image_ar, "") ? item.image_ar : item.image_fr;

export const ROW_SORTS = ["new", "popular", "price_asc", "relevance"] as const;

const rowSchema = z.object({
  slug: text,
  sort: z.enum(ROW_SORTS).catch("new"),
  sale: z.boolean().catch(false),
});

export function categoryRow(config: unknown) {
  return rowSchema.catch({ slug: "", sort: "new", sale: false }).parse(config ?? {});
}

type Section = {
  section_key: string;
  is_enabled: boolean;
  title_fr?: string;
  title_ar?: string;
  config?: unknown;
};

const row = (key: string, fr: string, ar: string, config: object): Section => ({
  section_key: key,
  is_enabled: true,
  title_fr: fr,
  title_ar: ar,
  config,
});

/** What the bottom of the page showed before it became editable; mirrored by migration 0099. */
export const DEFAULT_TAIL: Section[] = [
  row("row_beaute", "Beauty Deals à Prix Fous ! 💄", "عروض الجمال بأسعار مذهلة!", {
    slug: "beaute",
  }),
  row("banner_tri", "Trois bannières", "ثلاث لافتات", {}),
  row("row_maison", "Votre Maison Mérite le Meilleur Prix ! 🏠", "منزلك يستحق أفضل سعر!", {
    slug: "maison",
  }),
  row("banner_wide", "Grande bannière", "لافتة عريضة", {}),
  row("row_femme", "Des Promos Qui Ont du Style ! 🔥", "عروض بأناقة!", {
    slug: "femme",
    sort: "price_asc",
    sale: true,
  }),
  row("row_homme", "Mode Homme", "أزياء الرجال", { slug: "homme" }),
  row("row_montres", "Votre Prochaine Montre Vous Attend ! ⌚", "ساعتك القادمة بانتظارك!", {
    slug: "montres-homme",
  }),
  row("row_parfums", "Parfums", "عطور", { slug: "parfums-femme" }),
  row("row_enfants", "Enfants", "الأطفال", { slug: "enfants" }),
];

const CORE_KEYS = [
  "hero_banner",
  "best_sellers",
  "special_offers",
  "featured_categories",
  "new_arrivals",
  "recently_viewed",
  "testimonials",
  "newsletter",
];

export const isTailKey = (key: string) =>
  key.startsWith("row_") ||
  key.startsWith("banner_") ||
  key.startsWith("grid_") ||
  key.startsWith("feature_");

/** F-49: Ready-to-insert section library templates for non-technical admins. */
export type HomeSectionTemplate = {
  id: string;
  kind: "row" | "banner";
  label_fr: string;
  label_ar: string;
  desc_fr: string;
  desc_ar: string;
  title_fr: string;
  title_ar: string;
  config: Record<string, unknown>;
};

export const HOME_SECTION_TEMPLATES: readonly HomeSectionTemplate[] = [
  {
    id: "tpl_flash_sale",
    kind: "row",
    label_fr: "Sélection Promos Flash",
    label_ar: "عروض فلاش",
    desc_fr: "Rangée dynamique affichant automatiquement les articles en promotion.",
    desc_ar: "صف ديناميكي يعرض المنتجات المخفضة تلقائياً.",
    title_fr: "Ventes Flash du moment",
    title_ar: "عروض فلاش اليوم",
    config: { slug: "", sort: "price_asc", sale: true, device_visibility: "all" },
  },
  {
    id: "tpl_trending",
    kind: "row",
    label_fr: "Bloc Tendances & Meilleures ventes",
    label_ar: "الأكثر رواجاً ومبيعاً",
    desc_fr: "Met en avant les articles les plus populaires du catalogue.",
    desc_ar: "يعرض أكثر المنتجات شعبية في المتجر.",
    title_fr: "Tendances de la semaine",
    title_ar: "الأكثر طلباً هذا الأسبوع",
    config: { slug: "", sort: "popular", sale: false, device_visibility: "all" },
  },
  {
    id: "tpl_new_arrivals",
    kind: "row",
    label_fr: "Nouveautés arrivage",
    label_ar: "وصل حديثاً",
    desc_fr: "Derniers produits publiés, triés du plus récent au plus ancien.",
    desc_ar: "أحدث المنتجات المنشورة بالترتيب الزمني.",
    title_fr: "Nouveautés Maison Noura",
    title_ar: "جديد دار نورة",
    config: { slug: "", sort: "new", sale: false, device_visibility: "all" },
  },
  {
    id: "tpl_banner_campaign",
    kind: "banner",
    label_fr: "Bannière campagne saisonnière",
    label_ar: "لافتة حملة موسمية",
    desc_fr: "Visuel plein format (Ramadan, Aïd, Rentrée, Black Friday) cliquable.",
    desc_ar: "لافتة ترويجية للمناسبات والحملات الموسمية.",
    title_fr: "Bannière campagne",
    title_ar: "لافتة الحملة",
    config: { items: [], device_visibility: "all" },
  },
  {
    id: "tpl_mobile_banner",
    kind: "banner",
    label_fr: "Bannière mobile dédiée",
    label_ar: "لافتة مخصصة للهاتف",
    desc_fr: "Visible uniquement sur smartphone (F-13 contenu par appareil).",
    desc_ar: "تظهر على الهواتف الذكية فقط.",
    title_fr: "Offre mobile exclusive",
    title_ar: "عرض حصري للهاتف",
    config: { items: [], device_visibility: "mobile" },
  },
];

export type DeviceVisibility = "all" | "mobile" | "desktop";

export function deviceVisibility(config: unknown): DeviceVisibility {
  const v = (config as Record<string, unknown> | null | undefined)?.["device_visibility"];
  return v === "mobile" || v === "desktop" ? v : "all";
}

/** Responsive Tailwind visibility class for a homepage section (F-13). */
export function deviceVisibilityClass(config: unknown): string {
  const v = deviceVisibility(config);
  if (v === "mobile") return "lg:hidden";
  if (v === "desktop") return "hidden lg:block";
  return "";
}

const footerConfigSchema = z.object({
  col1_title_fr: z.string().max(80).catch("Mon compte"),
  col1_title_ar: z.string().max(80).catch("حسابي"),
  col2_title_fr: z.string().max(80).catch("Liens utiles"),
  col2_title_ar: z.string().max(80).catch("روابط مفيدة"),
  col3_title_fr: z.string().max(80).catch("Contact"),
  col3_title_ar: z.string().max(80).catch("اتصل بنا"),
  address_fr: z.string().max(200).catch("Tunis, Tunisie"),
  address_ar: z.string().max(200).catch("تونس، الجمهورية التونسية"),
  hours_fr: z.string().max(120).catch(""),
  hours_ar: z.string().max(120).catch(""),
  show_newsletter: z.boolean().catch(true),
  show_account_col: z.boolean().catch(true),
  show_links_col: z.boolean().catch(true),
  show_contact_col: z.boolean().catch(true),
});

export type FooterConfig = z.infer<typeof footerConfigSchema>;

export const DEFAULT_FOOTER_CONFIG: FooterConfig = footerConfigSchema.parse({});

export function parseFooterConfig(raw: unknown): FooterConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const parsed = footerConfigSchema.parse({ ...DEFAULT_FOOTER_CONFIG, ...obj });
  return {
    ...parsed,
    col1_title_fr: parsed.col1_title_fr.trim() || DEFAULT_FOOTER_CONFIG.col1_title_fr,
    col1_title_ar: parsed.col1_title_ar.trim() || DEFAULT_FOOTER_CONFIG.col1_title_ar,
    col2_title_fr: parsed.col2_title_fr.trim() || DEFAULT_FOOTER_CONFIG.col2_title_fr,
    col2_title_ar: parsed.col2_title_ar.trim() || DEFAULT_FOOTER_CONFIG.col2_title_ar,
    col3_title_fr: parsed.col3_title_fr.trim() || DEFAULT_FOOTER_CONFIG.col3_title_fr,
    col3_title_ar: parsed.col3_title_ar.trim() || DEFAULT_FOOTER_CONFIG.col3_title_ar,
    address_fr: parsed.address_fr.trim() || DEFAULT_FOOTER_CONFIG.address_fr,
    address_ar: parsed.address_ar.trim() || DEFAULT_FOOTER_CONFIG.address_ar,
  };
}

const instant = (config: unknown, key: string) => {
  const raw = (config as Record<string, unknown> | null | undefined)?.[key];
  return typeof raw === "string" ? Date.parse(raw) : NaN;
};

/** Switched on and inside its dates; a missing or unreadable date does not limit anything. */
export function isShown(s: Section, now = Date.now()): boolean {
  const from = instant(s.config, "visible_from");
  const until = instant(s.config, "visible_until");
  return s.is_enabled && !(now < from) && !(now >= until);
}

// Tunisia keeps UTC+1 all year.
export const fromTunisInput = (value: string) =>
  value ? new Date(`${value}:00+01:00`).toISOString() : "";
export const toTunisInput = (iso: unknown) => {
  const at = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isNaN(at) ? "" : new Date(at + 3_600_000).toISOString().slice(0, 16);
};

/** Visible sections in display order. */
export function homeOrder(saved: readonly Section[], now = Date.now()): Section[] {
  const base = saved.length
    ? saved
    : CORE_KEYS.map((section_key) => ({ section_key, is_enabled: true }));
  const all = base.some((s) => isTailKey(s.section_key)) ? base : [...base, ...DEFAULT_TAIL];
  return all.filter((s) => isShown(s, now));
}

/* ─── Full Visual Builder Section Config Parsers (backward-compatible) ─── */

const longText = z.string().max(600).catch("");

const categoryCardSchema = z.object({
  image: z.string().catch(""),
  title_fr: text,
  title_ar: text,
  subtitle_fr: text,
  subtitle_ar: text,
  link: z.unknown().transform((v) => safeHref(v)),
});
export type HomeCategoryCard = z.infer<typeof categoryCardSchema>;

const featuredCategoriesSchema = z.object({
  cards: z.array(categoryCardSchema).catch([]),
  columns: z.union([z.literal(3), z.literal(4), z.literal(6)]).catch(6),
  show_brands: z.boolean().catch(true),
  brands_title_fr: text,
  brands_title_ar: text,
  custom_brands: z.array(z.string().max(80)).catch([]),
  show_trending: z.boolean().catch(true),
  trending_title_fr: text,
  trending_title_ar: text,
});
export type FeaturedCategoriesConfig = z.infer<typeof featuredCategoriesSchema>;

export function featuredCategoriesConfig(config: unknown): FeaturedCategoriesConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return featuredCategoriesSchema.parse({
    cards: [],
    columns: 6,
    show_brands: true,
    brands_title_fr: "",
    brands_title_ar: "",
    custom_brands: [],
    show_trending: true,
    trending_title_fr: "",
    trending_title_ar: "",
    ...obj,
  });
}

const perkSchema = z.object({
  title_fr: text,
  title_ar: text,
  desc_fr: text,
  desc_ar: text,
});
export type HomePerk = z.infer<typeof perkSchema>;

const heroExtrasSchema = z.object({
  show_flash_bar: z.boolean().catch(true),
  show_perks: z.boolean().catch(true),
  perks: z.array(perkSchema).catch([]),
});
export type HeroExtrasConfig = z.infer<typeof heroExtrasSchema>;

export function heroExtrasConfig(config: unknown): HeroExtrasConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return heroExtrasSchema.parse({
    show_flash_bar: true,
    show_perks: true,
    perks: [],
    ...obj,
  });
}

const reviewSchema = z.object({
  name: z.string().max(120).catch(""),
  rating: z.number().min(1).max(5).catch(5),
  text_fr: longText,
  text_ar: longText,
});
export type HomeReview = z.infer<typeof reviewSchema>;

const stepSchema = z.object({
  title_fr: text,
  title_ar: text,
  desc_fr: longText,
  desc_ar: longText,
});
export type HomeStep = z.infer<typeof stepSchema>;

const testimonialsSchema = z.object({
  badge_fr: text,
  badge_ar: text,
  reviews: z.array(reviewSchema).catch([]),
  show_steps: z.boolean().catch(true),
  steps: z.array(stepSchema).catch([]),
});
export type TestimonialsConfig = z.infer<typeof testimonialsSchema>;

export function testimonialsConfig(config: unknown): TestimonialsConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return testimonialsSchema.parse({
    badge_fr: "",
    badge_ar: "",
    reviews: [],
    show_steps: true,
    steps: [],
    ...obj,
  });
}

const newsletterSchema = z.object({
  badge_fr: text,
  badge_ar: text,
  placeholder_fr: text,
  placeholder_ar: text,
  button_fr: text,
  button_ar: text,
  theme: z.enum(["soft", "light", "dark"]).catch("soft"),
});
export type NewsletterConfig = z.infer<typeof newsletterSchema>;

export function newsletterConfig(config: unknown): NewsletterConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return newsletterSchema.parse({
    badge_fr: "",
    badge_ar: "",
    placeholder_fr: "",
    placeholder_ar: "",
    button_fr: "",
    button_ar: "",
    theme: "soft",
    ...obj,
  });
}

const customGridSchema = z.object({
  columns: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(6)]).catch(4),
  aspect: z.enum(["portrait", "square", "landscape"]).catch("portrait"),
  cards: z.array(categoryCardSchema).catch([]),
});
export type CustomGridConfig = z.infer<typeof customGridSchema>;

export function customGridConfig(config: unknown): CustomGridConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return customGridSchema.parse({
    columns: 4,
    aspect: "portrait",
    cards: [],
    ...obj,
  });
}

const featureBlockSchema = z.object({
  image_fr: z.string().catch(""),
  image_ar: z.string().catch(""),
  image_side: z.enum(["left", "right"]).catch("left"),
  badge_fr: text,
  badge_ar: text,
  body_fr: longText,
  body_ar: longText,
  cta_fr: text,
  cta_ar: text,
  link: z.unknown().transform((v) => safeHref(v)),
  theme: z.enum(["white", "soft", "dark", "accent"]).catch("soft"),
});
export type FeatureBlockConfig = z.infer<typeof featureBlockSchema>;

export function featureBlockConfig(config: unknown): FeatureBlockConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return featureBlockSchema.parse({
    image_fr: "",
    image_ar: "",
    image_side: "left",
    badge_fr: "",
    badge_ar: "",
    body_fr: "",
    body_ar: "",
    cta_fr: "",
    cta_ar: "",
    link: "/shop",
    theme: "soft",
    ...obj,
  });
}

const productSectionExtrasSchema = z.object({
  limit: z.number().min(2).max(20).catch(12),
  cta_fr: text,
  cta_ar: text,
  show_showcase_3d: z.boolean().catch(true),
  showcase_title_fr: text,
  showcase_title_ar: text,
});
export type ProductSectionExtrasConfig = z.infer<typeof productSectionExtrasSchema>;

export function productSectionExtras(config: unknown): ProductSectionExtrasConfig {
  const obj = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  return productSectionExtrasSchema.parse({
    limit: 12,
    cta_fr: "",
    cta_ar: "",
    show_showcase_3d: true,
    showcase_title_fr: "",
    showcase_title_ar: "",
    ...obj,
  });
}
