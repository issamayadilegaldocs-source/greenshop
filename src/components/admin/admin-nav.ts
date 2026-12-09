import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Brain,
  Briefcase,
  Building2,
  ClipboardList,
  Factory,
  FolderTree,
  Inbox,
  Instagram,
  LayoutDashboard,
  LayoutTemplate,
  Megaphone,
  MessageSquareText,
  Package,
  RotateCcw,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ship,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  Target,
  Truck,
  Users,
  Wallet,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export type AdminPath =
  | "/admin/dashboard"
  | "/admin/queue"
  | "/admin/system"
  | "/admin/audit-total"
  | "/admin/analytics"
  | "/admin/ai-center"
  | "/admin/automations"
  | "/admin/categories"
  | "/admin/products"
  | "/admin/inventory"
  | "/admin/warehouses"
  | "/admin/pos"
  | "/admin/suppliers"
  | "/admin/purchases"
  | "/admin/imports"
  | "/admin/ai-writer"
  | "/admin/social-studio"
  | "/admin/marketing"
  | "/admin/promos"
  | "/admin/homepage"
  | "/admin/blog"
  | "/admin/influencers"
  | "/admin/reference-hub"
  | "/admin/configuration"
  | "/admin/settings"
  | "/admin/orders"
  | "/admin/picking"
  | "/admin/delivery"
  | "/admin/customers"
  | "/admin/returns"
  | "/admin/reviews"
  | "/admin/finances"
  | "/admin/notifications";

export type BadgeKey = "queue" | "pendingOrders" | "pendingReturns" | "lowStock" | "pendingReviews";

export type NavItem = {
  to: AdminPath;
  icon: LucideIcon;
  fr: string;
  ar: string;
  /** Extra search terms (FR/AR) for instant sidebar filtering. */
  keywords?: string;
  badgeKey?: BadgeKey;
  /** Red badge: needs action now. Others stay neutral. */
  urgent?: boolean;
  /** Optional nested children kept for backwards compatibility. */
  children?: NavItem[];
};

export type NavSection = {
  id: string;
  group: [string, string];
  icon: LucideIcon;
  /** Always expanded (core daily workflow). */
  alwaysOpen?: boolean;
  items: NavItem[];
};

/**
 * Simplified 6-group admin navigation:
 * - "Essentiel" (5 core daily pages) is always open at the top.
 * - The 5 thematic sections stay cleanly collapsed unless active or toggled open.
 */
export const NAV: NavSection[] = [
  {
    id: "essentials",
    group: ["Essentiel", "الأساسيات"],
    icon: LayoutDashboard,
    alwaysOpen: true,
    items: [
      {
        to: "/admin/dashboard",
        icon: LayoutDashboard,
        fr: "Accueil",
        ar: "الرئيسية",
        keywords: "dashboard tableau bord kpi",
      },
      {
        to: "/admin/queue",
        icon: Inbox,
        fr: "Ma file",
        ar: "قائمتي",
        keywords: "appels confirmation urgences",
        badgeKey: "queue",
        urgent: true,
      },
      {
        to: "/admin/orders",
        icon: ShoppingBag,
        fr: "Commandes",
        ar: "الطلبات",
        keywords: "ventes colis factures",
        badgeKey: "pendingOrders",
        urgent: true,
      },
      {
        to: "/admin/products",
        icon: Package,
        fr: "Produits",
        ar: "المنتجات",
        keywords: "articles catalogue prix variantes",
      },
      {
        to: "/admin/inventory",
        icon: Boxes,
        fr: "Stock",
        ar: "المخزون",
        keywords: "inventaire lots fifo",
        badgeKey: "lowStock",
      },
    ],
  },
  {
    id: "sales",
    group: ["Ventes & Clients", "المبيعات والحرفاء"],
    icon: Briefcase,
    items: [
      {
        to: "/admin/delivery",
        icon: Truck,
        fr: "Livraison & COD",
        ar: "التوصيل والتحصيل",
        keywords: "aramex transporteurs zones express",
      },
      {
        to: "/admin/picking",
        icon: ClipboardList,
        fr: "Picking & Packing",
        ar: "التحضير والتغليف",
        keywords: "scan barcode colis preparation entrepot",
      },
      {
        to: "/admin/pos",
        icon: Store,
        fr: "Caisse magasin",
        ar: "نقطة البيع",
        keywords: "pos caisse especes",
      },
      {
        to: "/admin/returns",
        icon: RotateCcw,
        fr: "Retours",
        ar: "الإرجاع",
        keywords: "remboursement echange",
        badgeKey: "pendingReturns",
      },
      {
        to: "/admin/customers",
        icon: Users,
        fr: "Clients",
        ar: "الحرفاء",
        keywords: "crm 360 segments",
      },
      {
        to: "/admin/reference-hub",
        icon: Briefcase,
        fr: "Devis, SAV & B2B",
        ar: "العروض والصيانة والشركات",
        keywords: "devis sav garantie b2b entreprises paiement plusieurs fois points de vente",
      },
    ],
  },
  {
    id: "catalog",
    group: ["Catalogue & Achats", "الكتالوج والمشتريات"],
    icon: FolderTree,
    items: [
      {
        to: "/admin/categories",
        icon: FolderTree,
        fr: "Catégories",
        ar: "الأقسام",
        keywords: "attributs fiches techniques",
      },
      {
        to: "/admin/warehouses",
        icon: Building2,
        fr: "Entrepôts & retrait",
        ar: "المستودعات والسحب",
        keywords: "click collect transfert magasins",
      },
      {
        to: "/admin/purchases",
        icon: ClipboardList,
        fr: "Achats",
        ar: "المشتريات",
        keywords: "bons commande reception",
      },
      {
        to: "/admin/suppliers",
        icon: Factory,
        fr: "Fournisseurs",
        ar: "الموردون",
        keywords: "avoirs retours fournisseurs",
      },
      {
        to: "/admin/imports",
        icon: Ship,
        fr: "Imports",
        ar: "الشحنات المستوردة",
        keywords: "douane devises frais approche",
      },
    ],
  },
  {
    id: "growth",
    group: ["Boutique & Marketing", "المتجر والتسويق"],
    icon: Sparkles,
    items: [
      {
        to: "/admin/homepage",
        icon: LayoutTemplate,
        fr: "Page d'accueil",
        ar: "الصفحة الرئيسية",
        keywords: "cms blocs hero banniere",
      },
      {
        to: "/admin/promos",
        icon: Tag,
        fr: "Promos & fidélité",
        ar: "العروض والولاء",
        keywords: "coupons soldes packs cadeaux points",
      },
      {
        to: "/admin/reviews",
        icon: MessageSquareText,
        fr: "Avis clients",
        ar: "التقييمات",
        keywords: "moderation notes",
        badgeKey: "pendingReviews",
      },
      {
        to: "/admin/marketing",
        icon: Target,
        fr: "Campagnes & SEO",
        ar: "الحملات والتسويق",
        keywords: "meta pixel google redirections popups",
      },
      {
        to: "/admin/influencers",
        icon: Instagram,
        fr: "Influenceurs",
        ar: "المؤثرون",
        keywords: "affilies codes",
      },
      {
        to: "/admin/blog",
        icon: BookOpen,
        fr: "Blog & pages",
        ar: "المدونة",
        keywords: "articles seo contenu",
      },
      {
        to: "/admin/ai-writer",
        icon: Sparkles,
        fr: "Rédaction IA",
        ar: "التحرير بالذكاء",
        keywords: "descriptions fiches",
      },
      {
        to: "/admin/social-studio",
        icon: Megaphone,
        fr: "Studio social",
        ar: "استوديو الإعلانات",
        keywords: "affiches video instagram",
      },
    ],
  },
  {
    id: "finance",
    group: ["Finances & Stats", "المالية والإحصائيات"],
    icon: Wallet,
    items: [
      {
        to: "/admin/finances",
        icon: Wallet,
        fr: "Finances & P&L",
        ar: "المالية والأرباح",
        keywords: "marge tva charges b2b echeancier",
      },
      {
        to: "/admin/analytics",
        icon: BarChart3,
        fr: "Analytics",
        ar: "التحليلات",
        keywords: "conversion tunnel recherches",
      },
    ],
  },
  {
    id: "system",
    group: ["Réglages & Système", "الإعدادات والنظام"],
    icon: Settings,
    items: [
      {
        to: "/admin/configuration",
        icon: SlidersHorizontal,
        fr: "Configuration",
        ar: "الإعدادات الموحدة",
        keywords: "regles seuils options features",
      },
      {
        to: "/admin/settings",
        icon: ShieldCheck,
        fr: "Paramètres & sécurité",
        ar: "الإعدادات والأمان",
        keywords: "roles mfa themes boutique",
      },
      {
        to: "/admin/automations",
        icon: Workflow,
        fr: "Automatisations",
        ar: "الأتمتة",
        keywords: "regles declencheurs",
      },
      {
        to: "/admin/notifications",
        icon: Bell,
        fr: "Notifications",
        ar: "الإشعارات",
        keywords: "email sms whatsapp",
      },
      {
        to: "/admin/ai-center",
        icon: Brain,
        fr: "Centre IA",
        ar: "مركز الذكاء",
        keywords: "budget approbations",
      },
      {
        to: "/admin/audit-total",
        icon: ShieldAlert,
        fr: "Audit Total",
        ar: "التدقيق الشامل",
        keywords: "anomalies controle qualite",
      },
      {
        to: "/admin/system",
        icon: Server,
        fr: "Système",
        ar: "النظام",
        keywords: "sante maintenance sauvegarde",
      },
    ],
  },
];

/** Kept for backwards compatibility with any caller importing SYSTEM_ITEM. */
export const SYSTEM_ITEM: NavItem = {
  to: "/admin/system",
  icon: Server,
  fr: "Système",
  ar: "النظام",
  children: NAV.find((s) => s.id === "system")?.items.filter((i) => i.to !== "/admin/system") ?? [],
};

export type SimpleNavItem = {
  to: AdminPath;
  icon: LucideIcon;
  fr: string;
  ar: string;
  hintFr: string;
  hintAr: string;
  badgeKey?: BadgeKey;
  urgent?: boolean;
};

/**
 * Ultra-clear 8-item navigation for everyday non-technical staff (Mode Simple).
 * Uses plain everyday language instead of technical jargon.
 */
export const SIMPLE_NAV: SimpleNavItem[] = [
  {
    to: "/admin/dashboard",
    icon: LayoutDashboard,
    fr: "Accueil",
    ar: "الرئيسية",
    hintFr: "Résumé du jour",
    hintAr: "ملخص اليوم",
  },
  {
    to: "/admin/queue",
    icon: Inbox,
    fr: "Appels à faire",
    ar: "مكالمات التأكيد",
    hintFr: "Confirmer les commandes",
    hintAr: "تأكيد الطلبيات",
    badgeKey: "queue",
    urgent: true,
  },
  {
    to: "/admin/orders",
    icon: ShoppingBag,
    fr: "Commandes",
    ar: "الطلبات",
    hintFr: "Suivre et expédier",
    hintAr: "متابعة وشحن",
    badgeKey: "pendingOrders",
    urgent: true,
  },
  {
    to: "/admin/products",
    icon: Package,
    fr: "Produits",
    ar: "المنتجات",
    hintFr: "Ajouter ou modifier",
    hintAr: "إضافة وتعديل",
  },
  {
    to: "/admin/inventory",
    icon: Boxes,
    fr: "Stock",
    ar: "المخزون",
    hintFr: "Quantités disponibles",
    hintAr: "الكميات المتوفرة",
    badgeKey: "lowStock",
  },
  {
    to: "/admin/homepage",
    icon: LayoutTemplate,
    fr: "Modifier le site",
    ar: "تعديل الموقع",
    hintFr: "Glisser-déposer visuel",
    hintAr: "سحب وإفلات بصري",
  },
  {
    to: "/admin/customers",
    icon: Users,
    fr: "Clients",
    ar: "الحرفاء",
    hintFr: "Fiches et historique",
    hintAr: "قائمة الحرفاء",
  },
  {
    to: "/admin/promos",
    icon: Tag,
    fr: "Promos & Soldes",
    ar: "العروض والتخفيضات",
    hintFr: "Codes promo et remises",
    hintAr: "أكواد وتخفيضات",
  },
  {
    to: "/admin/delivery",
    icon: Truck,
    fr: "Livraison",
    ar: "التوصيل",
    hintFr: "Colis et livreurs",
    hintAr: "الطرود والموصلون",
  },
];

/** Plain-language 1-line helper shown at the top of key pages in Simple Mode. */
export const PAGE_GUIDES: Partial<Record<AdminPath, { fr: string; ar: string }>> = {
  "/admin/queue": {
    fr: "Appelez les clients ci-dessous un par un pour confirmer leur commande avant l'envoi.",
    ar: "اتصل بالحرفاء واحداً تلو الآخر لتأكيد طلباتهم قبل الشحن.",
  },
  "/admin/orders": {
    fr: "Cliquez sur une commande pour voir les articles, changer le statut (Confirmée → Expédiée → Livrée) ou imprimer le bon.",
    ar: "انقر على أي طلبية لعرض التفاصيل وتغيير الحالة أو طباعة الوصل.",
  },
  "/admin/products": {
    fr: "Cliquez sur « Nouveau produit » pour ajouter un article avec ses photos et prix, ou cliquez sur un article pour le modifier.",
    ar: "اضغط «منتج جديد» لإضافة منتج بصوره وسعره، أو انقر على منتج لتعديله.",
  },
  "/admin/inventory": {
    fr: "Les lignes en alerte indiquent un stock bas. Ajustez les quantités disponibles en un clic.",
    ar: "المنتجات المحددة تشير إلى مخزون منخفض. يمكنك تعديل الكمية بسهولة.",
  },
  "/admin/categories": {
    fr: "Organisez les rayons de votre boutique (ex. Femme, Homme, Maison) et leurs photos.",
    ar: "نظّم أقسام متجرك وصورها بسهولة.",
  },
  "/admin/customers": {
    fr: "Retrouvez vos clients, leur téléphone et l'historique complet de leurs commandes.",
    ar: "تصفح قائمة الحرفاء وأرقام هواتفهم وسجل طلباتهم.",
  },
  "/admin/promos": {
    fr: "Créez ici vos codes promo (ex. RAMADAN10) et réductions temporaires.",
    ar: "أنشئ هنا أكواد الخصم والعروض المؤقتة.",
  },
  "/admin/delivery": {
    fr: "Suivez vos colis chez les transporteurs et les montants à encaisser à la livraison.",
    ar: "تابع شحناتك لدى شركات التوصيل والمبالغ المحصلة عند الاستلام.",
  },
  "/admin/returns": {
    fr: "Traitez ici les demandes d'échange ou de retour des clients étape par étape.",
    ar: "عالج هنا طلبات الإرجاع والاستبدال خطوة بخطوة.",
  },
};

/** Every page, flattened with its group: command palette and breadcrumb. */
export const ALL_NAV: Array<NavItem & { group: [string, string] }> = NAV.flatMap((s) =>
  s.items.map((item) => ({ ...item, group: s.group })),
);

export function isPathIn(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}
