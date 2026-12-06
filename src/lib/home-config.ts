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

export const isTailKey = (key: string) => key.startsWith("row_") || key.startsWith("banner_");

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
