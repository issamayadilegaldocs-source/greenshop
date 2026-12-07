/**
 * F-50: Centre de configuration unique — registre centralisé des 6 domaines (§16.1)
 * et des 15 règles métier configurables (PRD pages 11-14).
 *
 * Toutes les valeurs disposent d'une valeur par défaut typée, d'un libellé FR/AR,
 * d'une description de l'impact métier (pour l'aperçu avant enregistrement) et d'un
 * cache runtime léger synchronisé avec `public.app_settings`.
 */

export type ConfigDomainId =
  "commerce" | "clients" | "croissance" | "intelligence" | "technologie" | "management";

export type ConfigDomainMeta = {
  id: ConfigDomainId;
  code: string;
  label_fr: string;
  label_ar: string;
  description_fr: string;
  description_ar: string;
  legacyModules: { label_fr: string; label_ar: string; to: string }[];
};

export const CONFIG_DOMAINS: readonly ConfigDomainMeta[] = [
  {
    id: "commerce",
    code: "01",
    label_fr: "Commerce",
    label_ar: "التجارة",
    description_fr:
      "Livraison et zones, transporteurs, COD et score de confiance, retours, stock et seuils, panier, prix minimum, fiscalité.",
    description_ar:
      "التوصيل والمناطق، شركات الشحن، الدفع عند الاستلام، المخزون، السلة، السعر الأدنى والجباية.",
    legacyModules: [
      {
        label_fr: "Zones & transporteurs",
        label_ar: "المناطق وشركات الشحن",
        to: "/admin/delivery",
      },
      {
        label_fr: "Fiscalité & prix plancher",
        label_ar: "الجباية والحد الأدنى للأسعار",
        to: "/admin/finances",
      },
      {
        label_fr: "Frais au poids & boutique",
        label_ar: "رسوم الوزن والمتجر",
        to: "/admin/settings",
      },
    ],
  },
  {
    id: "clients",
    code: "02",
    label_fr: "Clients",
    label_ar: "الحرفاء",
    description_fr: "Segments, fidélité, conservation des données, délais du support.",
    description_ar: "الشرائح، برنامج الولاء، حفظ البيانات وآجال خدمة الحرفاء.",
    legacyModules: [
      { label_fr: "CRM & conservation", label_ar: "إدارة الحرفاء", to: "/admin/system" },
      { label_fr: "Promotions & fidélité", label_ar: "العروض والولاء", to: "/admin/promos" },
      { label_fr: "Support & SLA", label_ar: "خدمة الحرفاء", to: "/admin/support" },
    ],
  },
  {
    id: "croissance",
    code: "03",
    label_fr: "Croissance",
    label_ar: "النمو",
    description_fr:
      "Thèmes, polices, accueil, menus, pop-ups, attribution, tests A/B, campagnes, comparateur et pagination boutique.",
    description_ar: "السمات، الخطوط، الصفحة الرئيسية، القوائم، الإسناد، اختبارات A/B والمقارنة.",
    legacyModules: [
      {
        label_fr: "Thèmes, accueil & menus",
        label_ar: "السمات والصفحة الرئيسية",
        to: "/admin/settings",
      },
      { label_fr: "Marketing & campagnes", label_ar: "التسويق والحملات", to: "/admin/marketing" },
    ],
  },
  {
    id: "intelligence",
    code: "04",
    label_fr: "Intelligence",
    label_ar: "الذكاء",
    description_fr: "Fournisseur IA, budget mensuel, seuil d'alerte et automatisations.",
    description_ar: "مزود الذكاء الاصطناعي، الميزانية الشهرية، التنبيهات والأتمتة.",
    legacyModules: [
      { label_fr: "Centre IA", label_ar: "مركز الذكاء", to: "/admin/ai-center" },
      { label_fr: "Automatisations", label_ar: "الأتمتة", to: "/admin/automations" },
    ],
  },
  {
    id: "technologie",
    code: "05",
    label_fr: "Technologie",
    label_ar: "التقنية",
    description_fr:
      "Passerelles de paiement, e-mail/SMS, Meta, intégrations, maintenance, quotas et limites médias.",
    description_ar: "بوابات الدفع، البريد والرسائل، التكاملات، الصيانة وحدود الصور.",
    legacyModules: [
      { label_fr: "Passerelles de paiement", label_ar: "بوابات الدفع", to: "/admin/promos" },
      {
        label_fr: "E-mail / SMS & maintenance",
        label_ar: "البريد والصيانة",
        to: "/admin/settings",
      },
      { label_fr: "Système & quotas", label_ar: "النظام والحصص", to: "/admin/system" },
    ],
  },
  {
    id: "management",
    code: "06",
    label_fr: "Management",
    label_ar: "الإدارة",
    description_fr:
      "Entreprise et coordonnées, rôles, MFA, clôtures, double validation, journal et profondeur des rapports.",
    description_ar: "بيانات الشركة، الأدوار، التحقق الثنائي، الإغلاق المحاسبي وحدود التقارير.",
    legacyModules: [
      { label_fr: "Équipe & rôles", label_ar: "الفريق والأدوار", to: "/admin/team" },
      { label_fr: "Clôtures & finances", label_ar: "الإغلاق والمالية", to: "/admin/finances" },
      { label_fr: "Gouvernance & MFA", label_ar: "الحوكمة", to: "/admin/settings" },
    ],
  },
];

export type CodTrustScoreConfig = {
  base: number;
  delivered_bonus: number;
  failed_penalty: number;
  return_multiplier: number;
  blacklist_penalty: number;
  floor: number;
  high_risk_threshold: number;
  caution_threshold: number;
};

export type PriceFloorPolicyConfig = {
  trigger_amount_tnd: number;
  min_margin_pct: number;
  mode: "alert" | "block";
};

export type CarrierDefaultFeesConfig = {
  default_tnd: number;
  aramex_tn_tnd: number;
};

export type LoyaltyRulesConfig = {
  points_per_tnd: number;
  redeem_step_points: number;
  redeem_value_tnd: number;
};

export type ShopPageSizesConfig = {
  shop: number;
  brand: number;
};

export type StorageImageLimitsConfig = {
  max_mb: number;
  max_side_px: number;
};

export type PosAvailabilityFeatureConfig = {
  enabled: boolean;
  low_stock_threshold: number;
  online_dispatch_hours: number;
};

export type ClickCollectFeatureConfig = {
  enabled: boolean;
  fee_tnd: number;
  ready_hours: number;
  hold_days: number;
};

export type ExpressDeliveryFeatureConfig = {
  enabled: boolean;
  surcharge_tnd: number;
  free_threshold_tnd: number;
  cutoff_hour_tunis: number;
  working_days: number[];
};

export type InstallmentsFeatureConfig = {
  enabled: boolean;
  min_order_tnd: number;
};

export type QuotesFeatureConfig = {
  enabled: boolean;
  validity_days: number;
  response_sla_hours: number;
};

export type B2bPortalFeatureConfig = {
  enabled: boolean;
  default_payment_terms_days: number;
  require_admin_validation: boolean;
};

export type StoreLocatorFeatureConfig = {
  enabled: boolean;
};

export type StockAlertsPreorderFeatureConfig = {
  enabled: boolean;
  supplier_lead_days: number;
  channel: string;
};

export type SavWarrantyFeatureConfig = {
  enabled: boolean;
  default_warranty_months: number;
  target_repair_days: number;
};

export type CommercialOpsFeatureConfig = {
  enabled: boolean;
  badge_format: "percent" | "amount";
  order_phone: string;
};

export type AppConfigMap = {
  "cod.trust_score": CodTrustScoreConfig;
  "inventory.low_stock_threshold": number;
  "cart.max_line_qty": number;
  "pricing.floor_policy": PriceFloorPolicyConfig;
  "carriers.default_fees": CarrierDefaultFeesConfig;
  "loyalty.rules": LoyaltyRulesConfig;
  "marketing.attribution_window_days": number;
  "experiments.min_visitors": number;
  "carousel.interval_sec": number;
  "compare.max_items": number;
  "shop.page_sizes": ShopPageSizesConfig;
  "themes.allowed_fonts": string[];
  "ai.budget_alert_pct": number;
  "finance.expense_dual_validation_tnd": number;
  "privacy.retention_days": {
    error_events: number;
    sensitive_access_logs: number;
    site_visits: number;
  };
  "cms.preview_ttl_hours": number;
  "storefront.trending_block": {
    enabled: boolean;
    days: number;
    limit: number;
  };
  "catalog.import_rollback_days": number;
  "promotions.stack_with_bundles": boolean;
  "ops.incidents": {
    auto_resolve: boolean;
    sources: Record<string, { enabled: boolean; severity: "low" | "medium" | "high" | "critical" }>;
  };
  "security.mfa_required_admin_finance": boolean;
  "security.enforce_sod": boolean;
  "fiscal.require_tax_id_for_invoice": boolean;
  "storage.image_limits": StorageImageLimitsConfig;
  "reports.max_rows": number;
  "features.pos_availability": PosAvailabilityFeatureConfig;
  "features.click_collect": ClickCollectFeatureConfig;
  "features.express_delivery": ExpressDeliveryFeatureConfig;
  "features.installments": InstallmentsFeatureConfig;
  "features.quotes": QuotesFeatureConfig;
  "features.b2b_portal": B2bPortalFeatureConfig;
  "features.store_locator": StoreLocatorFeatureConfig;
  "features.stock_alerts_preorder": StockAlertsPreorderFeatureConfig;
  "features.sav_warranty": SavWarrantyFeatureConfig;
  "features.commercial_ops": CommercialOpsFeatureConfig;
};

export type AppConfigKey = keyof AppConfigMap;

export const APP_CONFIG_DEFAULTS: AppConfigMap = {
  "cod.trust_score": {
    base: 75,
    delivered_bonus: 10,
    failed_penalty: 20,
    return_multiplier: 2,
    blacklist_penalty: 25,
    floor: 5,
    high_risk_threshold: 40,
    caution_threshold: 70,
  },
  "inventory.low_stock_threshold": 5,
  "cart.max_line_qty": 20,
  "pricing.floor_policy": {
    trigger_amount_tnd: 500,
    min_margin_pct: 15,
    mode: "alert",
  },
  "carriers.default_fees": {
    default_tnd: 7,
    aramex_tn_tnd: 8,
  },
  "loyalty.rules": {
    points_per_tnd: 1,
    redeem_step_points: 100,
    redeem_value_tnd: 10,
  },
  "marketing.attribution_window_days": 30,
  "experiments.min_visitors": 200,
  "carousel.interval_sec": 5,
  "compare.max_items": 4,
  "shop.page_sizes": {
    shop: 64,
    brand: 48,
  },
  "themes.allowed_fonts": ["Montserrat", "Georgia", "Fraunces", "IBM Plex Sans Arabic"],
  "ai.budget_alert_pct": 80,
  "finance.expense_dual_validation_tnd": 500,
  "privacy.retention_days": {
    error_events: 30,
    sensitive_access_logs: 365,
    site_visits: 400,
  },
  "cms.preview_ttl_hours": 24,
  "storefront.trending_block": {
    enabled: true,
    days: 7,
    limit: 8,
  },
  "catalog.import_rollback_days": 7,
  "promotions.stack_with_bundles": false,
  "ops.incidents": {
    auto_resolve: true,
    sources: {
      carrier_failure: { enabled: true, severity: "high" },
      ai_budget: { enabled: true, severity: "medium" },
      stock_mismatch: { enabled: true, severity: "high" },
      daily_ops_cron: { enabled: true, severity: "critical" },
      expired_pickup: { enabled: true, severity: "medium" },
    },
  },
  "security.mfa_required_admin_finance": false,
  "security.enforce_sod": false,
  "fiscal.require_tax_id_for_invoice": false,
  "storage.image_limits": {
    max_mb: 5,
    max_side_px: 2000,
  },
  "reports.max_rows": 1000,
  "features.pos_availability": {
    enabled: false,
    low_stock_threshold: 3,
    online_dispatch_hours: 24,
  },
  "features.click_collect": {
    enabled: false,
    fee_tnd: 0,
    ready_hours: 4,
    hold_days: 5,
  },
  "features.express_delivery": {
    enabled: true,
    surcharge_tnd: 5,
    free_threshold_tnd: 250,
    cutoff_hour_tunis: 15,
    working_days: [1, 2, 3, 4, 5, 6],
  },
  "features.installments": {
    enabled: true,
    min_order_tnd: 200,
  },
  "features.quotes": {
    enabled: true,
    validity_days: 15,
    response_sla_hours: 24,
  },
  "features.b2b_portal": {
    enabled: true,
    default_payment_terms_days: 30,
    require_admin_validation: true,
  },
  "features.store_locator": {
    enabled: false,
  },
  "features.stock_alerts_preorder": {
    enabled: true,
    supplier_lead_days: 5,
    channel: "email",
  },
  "features.sav_warranty": {
    enabled: true,
    default_warranty_months: 12,
    target_repair_days: 7,
  },
  "features.commercial_ops": {
    enabled: true,
    badge_format: "percent",
    order_phone: "",
  },
};

export type AppSettingDescriptor<K extends AppConfigKey = AppConfigKey> = {
  key: K;
  domain: ConfigDomainId;
  label_fr: string;
  label_ar: string;
  description_fr: string;
  description_ar: string;
  impact_fr: string;
  impact_ar: string;
  requiredPermission: string;
  isPublic: boolean;
  defaultValue: AppConfigMap[K];
};

export const APP_SETTING_REGISTRY: readonly AppSettingDescriptor[] = [
  {
    key: "cod.trust_score",
    domain: "commerce",
    label_fr: "Score de confiance COD",
    label_ar: "نقاط الثقة للدفع عند الاستلام",
    description_fr: "Barème et seuils de risque pour les commandes en paiement à la livraison.",
    description_ar: "سلم التقييم وعتبات المخاطرة لطلبات الدفع عند الاستلام.",
    impact_fr: "Recalcule immédiatement le niveau de risque affiché sur chaque fiche commande.",
    impact_ar: "يعيد فوراً حساب مستوى المخاطرة المعروض في كل طلبية.",
    requiredPermission: "orders.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["cod.trust_score"],
  },
  {
    key: "inventory.low_stock_threshold",
    domain: "commerce",
    label_fr: "Seuil de stock faible par défaut",
    label_ar: "عتبة المخزون المنخفض الافتراضية",
    description_fr: "Seuil unique utilisé dans le Centre IA, le copilote et les analyses stock.",
    description_ar: "عتبة موحدة تُستخدم في مركز الذكاء وتحليلات المخزون.",
    impact_fr: "Unifie les alertes de réapprovisionnement pour les variantes sans seuil dédié.",
    impact_ar: "يوحّد تنبيهات التزويد للمنتجات دون عتبة خاصة.",
    requiredPermission: "inventory.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["inventory.low_stock_threshold"],
  },
  {
    key: "cart.max_line_qty",
    domain: "commerce",
    label_fr: "Quantité maximale par ligne de panier",
    label_ar: "الكمية القصوى لكل سطر في السلة",
    description_fr: "Nombre maximum d'unités qu'un client peut ajouter pour une même variante.",
    description_ar: "العدد الأقصى من الوحدات لنفس الصنف في سلة التسوق.",
    impact_fr: "Appliqué dès le prochain ajout au panier sur la boutique.",
    impact_ar: "يُطبّق فوراً عند الإضافة القادمة للسلة.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["cart.max_line_qty"],
  },
  {
    key: "pricing.floor_policy",
    domain: "commerce",
    label_fr: "Seuil de prix minimum & contrôle marge (F-31)",
    label_ar: "عتبة السعر الأدنى ومراقبة الهامش",
    description_fr:
      "Montant de déclenchement (500 DT par défaut), marge minimum (%) et comportement (alerte ou blocage avec validation admin).",
    description_ar: "مبلغ التفعيل (500 د.ت افتراضياً)، الهامش الأدنى وسلوك التنبيه أو المنع.",
    impact_fr:
      "Tout article au-dessus du montant vendu sous la marge minimum déclenche une alerte ou un blocage.",
    impact_ar: "كل منتج فوق المبلغ المحدد يُباع دون الهامش الأدنى يطلق تنبيهاً أو منعاً.",
    requiredPermission: "finances.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["pricing.floor_policy"],
  },
  {
    key: "carriers.default_fees",
    domain: "commerce",
    label_fr: "Frais par défaut des transporteurs",
    label_ar: "معلوم التوصيل الافتراضي لشركات الشحن",
    description_fr:
      "Tarif TND proposé par défaut lors de la configuration d'un transporteur (standard & Aramex).",
    description_ar: "التعريفة الافتراضية بالدينار عند إضافة شركة شحن جديدة.",
    impact_fr: "Met à jour les frais par défaut des préréglages transporteurs.",
    impact_ar: "يحدّث التعريفات الافتراضية لقوالب شركات الشحن.",
    requiredPermission: "delivery.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["carriers.default_fees"],
  },
  {
    key: "loyalty.rules",
    domain: "clients",
    label_fr: "Barème du programme de fidélité",
    label_ar: "قواعد برنامج الولاء",
    description_fr: "Points gagnés par DT dépensé et palier d'échange en bon de réduction.",
    description_ar: "النقاط المكتسبة لكل دينار وعتبة الاستبدال بقسيمة خصم.",
    impact_fr: "Change le calcul des points affichés au panier et crédités à la livraison.",
    impact_ar: "يغيّر احتساب النقاط المعروضة في السلة والمضافة عند التسليم.",
    requiredPermission: "marketing.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["loyalty.rules"],
  },
  {
    key: "marketing.attribution_window_days",
    domain: "croissance",
    label_fr: "Fenêtre d'attribution marketing (jours)",
    label_ar: "نافذة الإسناد التسويقي (أيام)",
    description_fr: "Durée de conservation du lien UTM d'une campagne pour attribuer une commande.",
    description_ar: "مدة الاحتفاظ برابط الحملة لإسناد الطلبية إليها.",
    impact_fr:
      "Les visites UTM plus anciennes que ce délai ne seront plus attribuées à la campagne.",
    impact_ar: "الزيارات الأقدم من هذه المدة لن تُسند للحملة.",
    requiredPermission: "marketing.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["marketing.attribution_window_days"],
  },
  {
    key: "experiments.min_visitors",
    domain: "croissance",
    label_fr: "Visiteurs minimum pour conclure un test A/B",
    label_ar: "الحد الأدنى للزوار لحسم اختبار A/B",
    description_fr: "Seuil d'échantillon requis avant d'afficher une conclusion statistique.",
    description_ar: "العدد الأدنى من الزوار قبل عرض نتيجة إحصائية.",
    impact_fr: "Évite de conclure prématurément un test A/B avec trop peu de visites.",
    impact_ar: "يمنع استخلاص نتائج متسرعة لـ A/B test.",
    requiredPermission: "marketing.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["experiments.min_visitors"],
  },
  {
    key: "carousel.interval_sec",
    domain: "croissance",
    label_fr: "Défilement du carrousel d'accueil (secondes)",
    label_ar: "مدة تمرير شرائح الصفحة الرئيسية (ثوانٍ)",
    description_fr: "Intervalle automatique entre deux diapositives de la bannière principale.",
    description_ar: "الفاصل الزمني بين شرائح العارض الرئيسي.",
    impact_fr: "Modifie la vitesse de rotation du carrousel sur la page d'accueil.",
    impact_ar: "يغيّر سرعة تبديل الشرائح في الصفحة الرئيسية.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["carousel.interval_sec"],
  },
  {
    key: "compare.max_items",
    domain: "croissance",
    label_fr: "Produits comparés au maximum",
    label_ar: "الحد الأقصى للمنتجات في المقارنة",
    description_fr: "Nombre maximal d'articles affichés côte à côte dans le comparateur.",
    description_ar: "العدد الأقصى للمنتجات المعروضة جنباً إلى جنب في المقارنة.",
    impact_fr: "Adapte la capacité de la barre et de la fenêtre de comparaison.",
    impact_ar: "يضبط سعة شريط ونافذة المقارنة.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["compare.max_items"],
  },
  {
    key: "shop.page_sizes",
    domain: "croissance",
    label_fr: "Produits par page en boutique et par marque",
    label_ar: "عدد المنتجات في الصفحة (المتجر والعلامات)",
    description_fr: "Nombre de cartes produit chargées par page sur /shop et /brands/:slug.",
    description_ar: "عدد المنتجات المعروضة في كل صفحة بالمتجر وصفحة العلامة.",
    impact_fr: "Influence la pagination et le poids initial des pages catalogue.",
    impact_ar: "يؤثر على التصفح وحجم صفحات الكتالوج.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["shop.page_sizes"],
  },
  {
    key: "themes.allowed_fonts",
    domain: "croissance",
    label_fr: "Polices autorisées dans les thèmes",
    label_ar: "الخطوط المسموح بها في السمات",
    description_fr: "Liste des familles de polices sélectionnables dans l'éditeur de thèmes.",
    description_ar: "قائمة الخطوط المتاحة للاختيار في محرر السمات.",
    impact_fr: "Étend ou restreint les typographies autorisées sans modifier le code.",
    impact_ar: "يوسّع أو يقيّد الخطوط المتاحة دون تعديل الكود.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["themes.allowed_fonts"],
  },
  {
    key: "ai.budget_alert_pct",
    domain: "intelligence",
    label_fr: "Seuil d'alerte de budget IA (%)",
    label_ar: "عتبة تنبيه ميزانية الذكاء الاصطناعي (%)",
    description_fr: "Pourcentage du plafond mensuel IA à partir duquel une alerte est émise.",
    description_ar: "نسبة استهلاك الميزانية الشهرية التي يُطلق عندها التنبيه.",
    impact_fr: "Déclenche l'avertissement visuel et e-mail avant d'atteindre 100 % du plafond.",
    impact_ar: "يطلق التنبيه البصري والبريدي قبل بلوغ السقف.",
    requiredPermission: "settings.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["ai.budget_alert_pct"],
  },
  {
    key: "finance.expense_dual_validation_tnd",
    domain: "management",
    label_fr: "Seuil double validation dépenses (TND)",
    label_ar: "حد المصادقة المزدوجة للمصاريف (د.ت)",
    description_fr:
      "Montant à partir duquel une charge d'exploitation requiert un second valideur.",
    description_ar: "المبلغ الذي يتطلب مصادقة ثانية على المصاريف التشغيلية.",
    impact_fr: "Empêche l'auto-validation des charges importantes par un seul membre.",
    impact_ar: "يمنع المصادقة الذاتية على المصاريف الكبيرة من طرف شخص واحد.",
    requiredPermission: "finances.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["finance.expense_dual_validation_tnd"],
  },
  {
    key: "privacy.retention_days",
    domain: "technologie",
    label_fr: "Durées de conservation des journaux (jours)",
    label_ar: "مدد الاحتفاظ بالسجلات (بالأيام)",
    description_fr:
      "Durées configurables avant purge automatique (erreurs, accès sensibles, visites).",
    description_ar: "المدد القابلة للضبط قبل الحذف التلقائي للسجلات.",
    impact_fr: "Appliqué par la tâche quotidienne de purge automatique.",
    impact_ar: "يُطبق عبر مهمة الحذف التلقائي اليومية.",
    requiredPermission: "settings.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["privacy.retention_days"],
  },
  {
    key: "cms.preview_ttl_hours",
    domain: "croissance",
    label_fr: "Durée de validité d'un aperçu CMS (heures)",
    label_ar: "مدة صلاحية رابط المعاينة (ساعات)",
    description_fr: "Durée d'expiration par défaut des jetons d'aperçu avant publication.",
    description_ar: "مدة صلاحية رموز المعاينة قبل النشر.",
    impact_fr: "Expire automatiquement les liens d'aperçu partagés.",
    impact_ar: "تنتهي صلاحية روابط المعاينة تلقائياً.",
    requiredPermission: "content.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["cms.preview_ttl_hours"],
  },
  {
    key: "storefront.trending_block",
    domain: "croissance",
    label_fr: "Bloc Tendances sur l'accueil",
    label_ar: "قسم المنتجات الرائجة في الرئيسية",
    description_fr:
      "Active le bloc Tendances et règle la fenêtre en jours et le nombre de produits.",
    description_ar: "تفعيل قسم المنتجات الرائجة وتحديد عدد الأيام والمنتجات.",
    impact_fr: "Affiché sur la page d'accueil avec les produits en stock les plus vendus.",
    impact_ar: "يعرض أكثر المنتجات المتوفرة مبيعاً في الصفحة الرئيسية.",
    requiredPermission: "content.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["storefront.trending_block"],
  },
  {
    key: "catalog.import_rollback_days",
    domain: "commerce",
    label_fr: "Délai d'annulation d'un import produits (jours)",
    label_ar: "مهلة إلغاء استيراد المنتجات (أيام)",
    description_fr: "Nombre maximum de jours pour annuler un lot d'import produits.",
    description_ar: "أقصى عدد أيام مسموح به لإلغاء دفعة استيراد منتجات.",
    impact_fr: "Protège le catalogue contre l'annulation accidentelle d'anciens imports.",
    impact_ar: "يحمي الكتالوج من إلغاء دفعات استيراد قديمة عن طريق الخطأ.",
    requiredPermission: "products.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["catalog.import_rollback_days"],
  },
  {
    key: "promotions.stack_with_bundles",
    domain: "commerce",
    label_fr: "Cumul code promo avec les packs",
    label_ar: "دمج رمز التخفيض مع الباقات",
    description_fr: "Autoriser un code promo à s'appliquer sur les articles d'un pack produit.",
    description_ar: "السماح بتطبيق رمز التخفيض على منتجات الباقات.",
    impact_fr: "Par défaut, les codes promo ne s'appliquent qu'aux articles hors pack.",
    impact_ar: "بشكل افتراضي، تطبق رموز التخفيض على المنتجات خارج الباقات فقط.",
    requiredPermission: "promos.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["promotions.stack_with_bundles"],
  },
  {
    key: "ops.incidents",
    domain: "technologie",
    label_fr: "Incidents d'exploitation automatiques",
    label_ar: "حوادث التشغيل التلقائية",
    description_fr: "Activation, gravité et résolution automatique des incidents détectés.",
    description_ar: "تفعيل ودرجة خطورة وإغلاق حوادث التشغيل المكتشفة تلقائياً.",
    impact_fr: "Contrôle les alertes transporteur, budget IA, stock, cron et retraits expirés.",
    impact_ar: "يتحكم في تنبيهات الشحن وميزانية الذكاء والمخزون والمهام اليومية.",
    requiredPermission: "settings.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["ops.incidents"],
  },
  {
    key: "security.mfa_required_admin_finance",
    domain: "technologie",
    label_fr: "MFA obligatoire pour les rôles admin et finance",
    label_ar: "المصادقة الثنائية الإلزامية للمديرين والمالية",
    description_fr:
      "Exige une session vérifiée MFA (aal2) côté serveur pour les exports, validations de prix et dépenses.",
    description_ar: "يفرض مصادقة ثنائية (aal2) على الخادم للعمليات المالية والحساسة.",
    impact_fr: "Ne peut être activé que si au moins un administrateur a déjà enrôlé la MFA.",
    impact_ar: "لا يمكن تفعيله إلا بعد تسجيل مدير واحد على الأقل في المصادقة الثنائية.",
    requiredPermission: "settings.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["security.mfa_required_admin_finance"],
  },
  {
    key: "security.enforce_sod",
    domain: "technologie",
    label_fr: "Séparation des tâches (double validation)",
    label_ar: "فصل المهام (التحقق المزدوج)",
    description_fr: "Empêche le créateur d'une demande de prix ou dépense de la valider lui-même.",
    description_ar: "يمنع منشئ طلب السعر أو المصروف من الموافقة عليه بنفسه.",
    impact_fr: "Un second administrateur ou responsable est requis pour approuver.",
    impact_ar: "يتطلب مديراً أو مسؤولاً ثانياً للموافقة.",
    requiredPermission: "settings.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["security.enforce_sod"],
  },
  {
    key: "fiscal.require_tax_id_for_invoice",
    domain: "management",
    label_fr: "Exiger le matricule fiscal avant édition de facture",
    label_ar: "اشتراط المعرف الجبائي قبل إصدار الفاتورة",
    description_fr: "Bloque l'édition d'une facture tant que le matricule fiscal n'est pas saisi.",
    description_ar: "يمنع إصدار الفاتورة قبل إدخال المعرف الجبائي في الإعدادات.",
    impact_fr: "Garantit la conformité fiscale des factures émises.",
    impact_ar: "يضمن مطابقة الفواتير للقانون الجبائي.",
    requiredPermission: "finances.manage",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["fiscal.require_tax_id_for_invoice"],
  },
  {
    key: "storage.image_limits",
    domain: "technologie",
    label_fr: "Taille et dimension maximales d'une image",
    label_ar: "الحجم والأبعاد القصوى للصور المرفوعة",
    description_fr:
      "Poids maximum en Mo et côté maximum en pixels lors de l'envoi dans le catalogue.",
    description_ar: "الحجم الأقصى بالميغابايت وأقصى طول للضلع بالبكسل عند رفع الصور.",
    impact_fr: "Protège le stockage et la vitesse de chargement des pages produit.",
    impact_ar: "يحمي مساحة التخزين وسرعة تحميل صفحات المنتجات.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["storage.image_limits"],
  },
  {
    key: "reports.max_rows",
    domain: "management",
    label_fr: "Lignes lues par les rapports (tunnel & simulation)",
    label_ar: "عدد الأسطر المقروءة في التقارير والمحاكاة",
    description_fr:
      "Nombre maximum de commandes analysées par le tunnel et le simulateur de remise.",
    description_ar: "الحد الأقصى للطلبيات المحللة في قمع التحويل ومحاكاة التخفيضات.",
    impact_fr: "Augmente la profondeur des analyses au-delà de 1 000 commandes.",
    impact_ar: "يزيد من عمق التحليلات لأكثر من 1000 طلبية.",
    requiredPermission: "analytics.view",
    isPublic: false,
    defaultValue: APP_CONFIG_DEFAULTS["reports.max_rows"],
  },
  // Lot 4 (F-51 to F-61) activable reference features
  {
    key: "features.pos_availability",
    domain: "commerce",
    label_fr: "F-51 · Disponibilité par point de vente (fiche produit)",
    label_ar: "F-51 · التوفر حسب نقطة البيع",
    description_fr:
      "Affiche le stock par dépôt/magasin sur la fiche produit (désactivé par défaut tant qu'aucun magasin n'est ouvert — H8).",
    description_ar: "يعرض توفر المنتج في كل نقطة بيع على صفحة المنتج.",
    impact_fr: "Active ou masque le bloc « Disponibilité en magasin » sur les fiches produit.",
    impact_ar: "يفعّل أو يخفي قسم التوفر في الفروع.",
    requiredPermission: "inventory.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.pos_availability"],
  },
  {
    key: "features.click_collect",
    domain: "commerce",
    label_fr: "F-52 · Retrait en magasin (Click & Collect)",
    label_ar: "F-52 · السحب من المتجر",
    description_fr:
      "Active le choix d'un point de retrait au checkout, les frais et la durée de garde (H8 : désactivé par défaut).",
    description_ar: "يفعّل خيار السحب من المتجر ومدة الاحتفاظ بالطلبية.",
    impact_fr: "Permet aux clients de choisir un point de retrait lors de la commande.",
    impact_ar: "يسمح للحرفاء باختيار نقطة السحب عند إتمام الطلب.",
    requiredPermission: "delivery.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.click_collect"],
  },
  {
    key: "features.express_delivery",
    domain: "commerce",
    label_fr: "F-53 · Livraison Express 24 h & heure limite Tunis",
    label_ar: "F-53 · التوصيل السريع 24 ساعة وساعة القطع",
    description_fr:
      "Supplément express, seuil de gratuité express et heure limite de commande (Africa/Tunis).",
    description_ar: "معلوم التوصيل السريع وعتبة المجانية وساعة القطع بتوقيت تونس.",
    impact_fr:
      "Met à jour le tarif express et la date d'expédition promise sur la fiche et au panier.",
    impact_ar: "يحدّث تعريفة التوصيل السريع وتاريخ الشحن المتوقع.",
    requiredPermission: "delivery.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.express_delivery"],
  },
  {
    key: "features.installments",
    domain: "commerce",
    label_fr: "F-54 · Paiement en plusieurs fois (simulateur fiche)",
    label_ar: "F-54 · الدفع بالتقسيط",
    description_fr:
      "Affiche le tableau de mensualités pour les partenaires ayant une convention signée.",
    description_ar: "يعرض جدول الأقساط الشهرية للشركاء ذوي الاتفاقية الموقعة.",
    impact_fr: "Aucun partenaire n'est affiché sans convention signée cochée en base.",
    impact_ar: "لا يُعرض أي شريك دون اتفاقية موقعة.",
    requiredPermission: "finances.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.installments"],
  },
  {
    key: "features.quotes",
    domain: "clients",
    label_fr: "F-55 · Demandes de devis & conversion en 1 clic",
    label_ar: "F-55 · طلبات عروض الأسعار",
    description_fr: "Durée de validité d'un devis (jours) et SLA de réponse.",
    description_ar: "مدة صلاحية عرض السعر ومهلة الرد.",
    impact_fr:
      "Active le bouton « Demander un devis » sur la boutique et fixe la validité par défaut.",
    impact_ar: "يفعّل زر طلب عرض السعر ويضبط مدة الصلاحية.",
    requiredPermission: "orders.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.quotes"],
  },
  {
    key: "features.b2b_portal",
    domain: "clients",
    label_fr: "F-56 · Espace Entreprise (B2B)",
    label_ar: "F-56 · فضاء الشركات",
    description_fr: "Délai de paiement par défaut et validation admin des comptes professionnels.",
    description_ar: "أجل الدفع الافتراضي والمصادقة على حسابات الشركات.",
    impact_fr: "Active l'accès /espace-entreprise et les règles de crédit pro.",
    impact_ar: "يفعّل فضاء الشركات وقواعد الائتمان المهني.",
    requiredPermission: "customers.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.b2b_portal"],
  },
  {
    key: "features.store_locator",
    domain: "commerce",
    label_fr: "F-59 · Page « Nos points de vente »",
    label_ar: "F-59 · صفحة نقاط البيع",
    description_fr:
      "Affiche le lien vers /points-de-vente dans la boutique (H8 : désactivé par défaut).",
    description_ar: "يعرض رابط صفحة نقاط البيع في المتجر.",
    impact_fr: "Rend visible le lien « Nos points de vente » dans le pied de page.",
    impact_ar: "يُظهر رابط نقاط البيع في أسفل الصفحة.",
    requiredPermission: "settings.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.store_locator"],
  },
  {
    key: "features.stock_alerts_preorder",
    domain: "commerce",
    label_fr: "F-58 · Alertes retour en stock & précommande fournisseur",
    label_ar: "F-58 · تنبيهات العودة للمخزون والطلب المسبق",
    description_fr: "Délai fournisseur annoncé et canal de notification (e-mail/SMS).",
    description_ar: "الأجل المعلن للتزويد وقناة التنبيه.",
    impact_fr: "Centralise le délai affiché sur les articles en rupture réapprovisionnables.",
    impact_ar: "يوحّد الأجل المعروض للمنتجات غير المتوفرة مؤقتاً.",
    requiredPermission: "inventory.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.stock_alerts_preorder"],
  },
  {
    key: "features.sav_warranty",
    domain: "clients",
    label_fr: "F-60 · SAV & suivi de garantie / réparation",
    label_ar: "F-60 · خدمة ما بعد البيع والضمان",
    description_fr: "Durée de garantie par défaut (mois) et délai cible de réparation (jours).",
    description_ar: "مدة الضمان الافتراضية وأجل الإصلاح المستهدف.",
    impact_fr:
      "Met à jour la garantie affichée sur les fiches produit et l'échéance des dossiers SAV.",
    impact_ar: "يحدّث مدة الضمان المعروضة وآجال ملفات الصيانة.",
    requiredPermission: "returns.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.sav_warranty"],
  },
  {
    key: "features.commercial_ops",
    domain: "croissance",
    label_fr: "F-61 · Opérations commerciales (badges % ou DT & tél.)",
    label_ar: "F-61 · العمليات التجارية وشارات التخفيض",
    description_fr:
      "Format du badge de remise (pourcentage ou montant TND) et numéro de commande téléphonique.",
    description_ar: "صيغة شارة التخفيض (نسبة أو مبلغ) ورقم الطلب الهاتفي.",
    impact_fr: "Adapte l'affichage des badges promotionnels sur les cartes produit.",
    impact_ar: "يغيّر عرض شارات التخفيض على بطاقات المنتجات.",
    requiredPermission: "marketing.manage",
    isPublic: true,
    defaultValue: APP_CONFIG_DEFAULTS["features.commercial_ops"],
  },
];

// Lightweight runtime store hydrated from DB (public settings on storefront, all settings in admin)
const runtimeOverrides: Partial<Record<AppConfigKey, unknown>> = {};

export function hydrateAppConfig(rows: { key: string; value: unknown }[] | null | undefined): void {
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    if (row.key in APP_CONFIG_DEFAULTS && row.value !== undefined && row.value !== null) {
      runtimeOverrides[row.key as AppConfigKey] = row.value;
    }
  }
}

export function getAppConfig<K extends AppConfigKey>(key: K): AppConfigMap[K] {
  const override = runtimeOverrides[key];
  if (override === undefined) return APP_CONFIG_DEFAULTS[key];
  const def = APP_CONFIG_DEFAULTS[key];
  if (
    typeof def === "object" &&
    def !== null &&
    !Array.isArray(def) &&
    typeof override === "object" &&
    override !== null &&
    !Array.isArray(override)
  ) {
    return { ...def, ...(override as Record<string, unknown>) } as AppConfigMap[K];
  }
  return override as AppConfigMap[K];
}

/** AI budget alert threshold in % of the monthly ceiling (80 by default). */
export function aiBudgetAlertPct(): number {
  return Math.min(100, Math.max(1, Number(getAppConfig("ai.budget_alert_pct")) || 80));
}

const FONT_LABEL_TO_KEY: Record<string, string> = {
  montserrat: "montserrat",
  georgia: "georgia",
  fraunces: "fraunces",
  "ibm plex sans arabic": "ibm_arabic",
  ibm_arabic: "ibm_arabic",
};

/** Theme font keys the owner allows in the theme editor (configuration centre, all four by default). */
export function allowedThemeFontKeys(): string[] {
  const list = getAppConfig("themes.allowed_fonts");
  const keys = (Array.isArray(list) ? list : [])
    .map((f) => FONT_LABEL_TO_KEY[String(f).trim().toLowerCase()])
    .filter((k): k is string => Boolean(k));
  return keys.length ? Array.from(new Set(keys)) : ["montserrat"];
}

export function resetRuntimeAppConfig(): void {
  for (const k of Object.keys(runtimeOverrides) as AppConfigKey[]) {
    delete runtimeOverrides[k];
  }
}

/** Evaluates F-31 price floor policy: returns whether a price violates the margin floor and whether it blocks or alerts. */
export function evaluatePriceFloor(input: {
  priceTnd: number;
  costTnd: number;
  policy?: PriceFloorPolicyConfig;
}): {
  triggered: boolean;
  action: "ok" | "alert" | "block";
  marginPct: number;
  minPriceTnd: number;
} {
  const policy = input.policy ?? getAppConfig("pricing.floor_policy");
  const price = Math.max(0, Number(input.priceTnd || 0));
  const cost = Math.max(0, Number(input.costTnd || 0));
  const minPriceTnd =
    Math.round(cost * (1 + Math.max(0, policy.min_margin_pct) / 100) * 1000) / 1000;
  const marginPct = price > 0 ? Math.round(((price - cost) / price) * 1000) / 10 : 0;

  if (cost <= 0 || price >= minPriceTnd) {
    return { triggered: false, action: "ok", marginPct, minPriceTnd };
  }
  // Below margin floor: block only when price >= trigger_amount_tnd AND mode === "block", otherwise alert
  const shouldBlock = policy.mode === "block" && price >= policy.trigger_amount_tnd;
  return {
    triggered: true,
    action: shouldBlock ? "block" : "alert",
    marginPct,
    minPriceTnd,
  };
}
