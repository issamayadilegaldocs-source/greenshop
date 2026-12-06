import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Brain,
  Building2,
  ClipboardList,
  Factory,
  FolderTree,
  Inbox,
  Instagram,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  Package,
  RotateCcw,
  Settings,
  ShieldAlert,
  Ship,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Target,
  Truck,
  Users,
  Wallet,
  Workflow,
  LayoutTemplate,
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
  badgeKey?: BadgeKey;
  /** Red badge: needs action now. Others stay neutral. */
  urgent?: boolean;
  /** Related pages, shown under the item while one of the family is open. */
  children?: NavItem[];
};

export type NavSection = { id: string; group: [string, string]; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    id: "work",
    group: ["Mon travail", "عملي"],
    items: [
      { to: "/admin/dashboard", icon: LayoutDashboard, fr: "Accueil", ar: "الرئيسية" },
      {
        to: "/admin/queue",
        icon: Inbox,
        fr: "Ma file",
        ar: "قائمتي",
        badgeKey: "queue",
        urgent: true,
      },
    ],
  },
  {
    id: "sales",
    group: ["Ventes", "المبيعات"],
    items: [
      {
        to: "/admin/orders",
        icon: ShoppingBag,
        fr: "Commandes",
        ar: "الطلبات",
        badgeKey: "pendingOrders",
        urgent: true,
      },
      {
        to: "/admin/delivery",
        icon: Truck,
        fr: "Livraison & COD",
        ar: "التوصيل والتحصيل",
        children: [{ to: "/admin/pos", icon: Store, fr: "Caisse magasin", ar: "نقطة البيع" }],
      },
      {
        to: "/admin/returns",
        icon: RotateCcw,
        fr: "Retours",
        ar: "الإرجاع",
        badgeKey: "pendingReturns",
      },
      { to: "/admin/customers", icon: Users, fr: "Clients", ar: "الحرفاء" },
    ],
  },
  {
    id: "catalog",
    group: ["Catalogue", "الكتالوج"],
    items: [
      {
        to: "/admin/products",
        icon: Package,
        fr: "Produits",
        ar: "المنتجات",
        children: [
          { to: "/admin/categories", icon: FolderTree, fr: "Catégories", ar: "الأقسام" },
          { to: "/admin/warehouses", icon: Building2, fr: "Entrepôts & retrait", ar: "المستودعات" },
        ],
      },
      { to: "/admin/inventory", icon: Boxes, fr: "Stock", ar: "المخزون", badgeKey: "lowStock" },
    ],
  },
  {
    id: "growth",
    group: ["Boutique & croissance", "المتجر والنمو"],
    items: [
      { to: "/admin/homepage", icon: LayoutTemplate, fr: "Page d'accueil", ar: "الصفحة الرئيسية" },
      { to: "/admin/promos", icon: Tag, fr: "Promos & fidélité", ar: "العروض والولاء" },
      {
        to: "/admin/reviews",
        icon: MessageSquareText,
        fr: "Avis à modérer",
        ar: "تقييمات للمراجعة",
        badgeKey: "pendingReviews",
      },
      {
        to: "/admin/marketing",
        icon: Target,
        fr: "Marketing & contenu",
        ar: "التسويق والمحتوى",
        children: [
          { to: "/admin/influencers", icon: Instagram, fr: "Influenceurs", ar: "المؤثرون" },
          { to: "/admin/blog", icon: BookOpen, fr: "Blog SEO & CMS", ar: "المدونة" },
          { to: "/admin/ai-writer", icon: Sparkles, fr: "Rédaction IA", ar: "التحرير بالذكاء" },
          {
            to: "/admin/social-studio",
            icon: Megaphone,
            fr: "Studio social & vidéo",
            ar: "استوديو الإعلانات",
          },
        ],
      },
    ],
  },
  {
    id: "finance",
    group: ["Finances", "المالية"],
    items: [
      {
        to: "/admin/finances",
        icon: Wallet,
        fr: "Finances & P&L",
        ar: "المالية والأرباح",
        children: [{ to: "/admin/analytics", icon: BarChart3, fr: "Analytics", ar: "التحليلات" }],
      },
      {
        to: "/admin/purchases",
        icon: ClipboardList,
        fr: "Achats & fournisseurs",
        ar: "المشتريات والموردون",
        children: [
          { to: "/admin/suppliers", icon: Factory, fr: "Fournisseurs", ar: "الموردون" },
          { to: "/admin/imports", icon: Ship, fr: "Imports", ar: "الشحنات المستوردة" },
        ],
      },
    ],
  },
];

/** Pinned at the bottom of the sidebar; its pages are listed on the Système hub. */
export const SYSTEM_ITEM: NavItem = {
  to: "/admin/system",
  icon: Settings,
  fr: "Système",
  ar: "النظام",
  children: [
    {
      to: "/admin/configuration",
      icon: Settings,
      fr: "Configuration unique",
      ar: "الإعدادات الموحدة",
    },
    {
      to: "/admin/reference-hub",
      icon: Settings,
      fr: "Devis, SAV & B2B",
      ar: "العروض والصيانة والشركات",
    },
    { to: "/admin/settings", icon: Settings, fr: "Paramètres & sécurité", ar: "الإعدادات والأمان" },
    { to: "/admin/automations", icon: Workflow, fr: "Automatisations", ar: "الأتمتة" },
    { to: "/admin/notifications", icon: Bell, fr: "Notifications", ar: "الإشعارات" },
    { to: "/admin/ai-center", icon: Brain, fr: "Centre IA & approbations", ar: "مركز الذكاء" },
    { to: "/admin/audit-total", icon: ShieldAlert, fr: "Audit Total", ar: "التدقيق الشامل" },
  ],
};

/** Every page, flattened with its group: command palette and breadcrumb. */
export const ALL_NAV: Array<NavItem & { group: [string, string] }> = [
  ...NAV.flatMap((s) => s.items.map((item) => ({ item, group: s.group }))),
  { item: SYSTEM_ITEM, group: ["Système", "النظام"] as [string, string] },
].flatMap(({ item, group }) => [item, ...(item.children ?? [])].map((i) => ({ ...i, group })));

export function isPathIn(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}
