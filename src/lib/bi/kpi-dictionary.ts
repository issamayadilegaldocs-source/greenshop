/**
 * F-41: Executive Dashboard KPI Dictionary.
 * Documents every indicator's formula, data source, freshness and provisional vs closed-period status.
 */

export type KpiEntry = {
  key: string;
  domain: "sales" | "margin" | "cod" | "stock" | "marketing";
  name_fr: string;
  name_ar: string;
  formula_fr: string;
  formula_ar: string;
  source: string;
  freshness_fr: string;
  freshness_ar: string;
  period_status_fr: string;
  period_status_ar: string;
};

export const KPI_DICTIONARY: readonly KpiEntry[] = [
  {
    key: "gross_revenue",
    domain: "sales",
    name_fr: "Chiffre d'affaires engagé (brut)",
    name_ar: "رقم المعاملات الإجمالي",
    formula_fr:
      "Somme des totaux commandes hors statuts annulé, refusé, retourné (TND TTC, timbre inclus).",
    formula_ar: "مجموع الطلبات باستثناء الملغاة والمرفوضة والمرتجعة (بالدينار التونسي).",
    source: "orders (archived_at IS NULL)",
    freshness_fr: "Temps réel (requête directe)",
    freshness_ar: "فوري (استعلام مباشر)",
    period_status_fr: "Provisoire jusqu'à clôture de période comptable (figé après clôture).",
    period_status_ar: "مؤقت حتى إغلاق الفترة المحاسبية (ثابت بعد الإغلاق).",
  },
  {
    key: "estimated_margin",
    domain: "margin",
    name_fr: "Marge estimée",
    name_ar: "الهامش التقديري",
    formula_fr:
      "∑(line_total − quantity × unit_cost) sur les lignes non annulées disposant d'un coût unitaire.",
    formula_ar: "مجموع (قيمة السطر − الكمية × تكلفة الوحدة) للطلبات غير الملغاة.",
    source: "order_items + orders",
    freshness_fr: "Temps réel · taux de complétude affiché",
    freshness_ar: "فوري · مع عرض نسبة اكتمال البيانات",
    period_status_fr: "Provisoire (basé sur le coût catalogue au moment de la commande).",
    period_status_ar: "مؤقت (مبني على تكلفة الكتالوج وقت الطلب).",
  },
  {
    key: "realised_margin",
    domain: "margin",
    name_fr: "Marge réalisée (FIFO)",
    name_ar: "الهامش المحقق (FIFO)",
    formula_fr: "∑(line_total − coût FIFO des lots alloués) sur les commandes livrées uniquement.",
    formula_ar: "مجموع (قيمة السطر − تكلفة الدفعات FIFO) للطلبات المسلمة فقط.",
    source: "order_items + order_batch_allocations",
    freshness_fr: "Temps réel · recalculé à chaque livraison",
    freshness_ar: "فوري · يُحسب عند كل تسليم",
    period_status_fr:
      "Clôturé dès que la période comptable est verrouillée ; ajustements via écriture dédiée.",
    period_status_ar: "مغلق بمجرد قفل الفترة المحاسبية؛ أي تصحيح يتم بقيد تسوية.",
  },
  {
    key: "cod_outstanding",
    domain: "cod",
    name_fr: "COD restant dû (transporteurs)",
    name_ar: "المبالغ المستحقة عند الاستلام (شركات التوصيل)",
    formula_fr:
      "COD encaissé sur commandes livrées − montants reversés et rapprochés en banque/caisse.",
    formula_ar: "المبالغ المحصلة عند التسليم − المبالغ المحولة والمطابقة.",
    source: "orders + cod_remittances + financial_entries",
    freshness_fr: "Temps réel (mis à jour à chaque rapprochement)",
    freshness_ar: "فوري (يتحدث عند كل مطابقة)",
    period_status_fr: "Provisoire tant que le bordereau transporteur n'est pas validé.",
    period_status_ar: "مؤقت حتى تأكيد كشف شركة التوصيل.",
  },
  {
    key: "stock_valuation_fifo",
    domain: "stock",
    name_fr: "Valeur du stock (FIFO)",
    name_ar: "قيمة المخزون (FIFO)",
    formula_fr:
      "∑(quantité restante du lot × coût rendu TND du lot) sur tous les lots actifs non expirés.",
    formula_ar: "مجموع (الكمية المتبقية في الدفعة × التكلفة النهائية بالدينار).",
    source: "inventory_batches (FIFO)",
    freshness_fr: "Temps réel (à chaque réception ou mouvement de stock)",
    freshness_ar: "فوري (عند كل استلام أو حركة مخزون)",
    period_status_fr: "Instantané à la date de consultation ; figé lors de la clôture mensuelle.",
    period_status_ar: "لحظي وقت المعاينة؛ يُثبّت عند الإغلاق الشهري.",
  },
  {
    key: "return_rate",
    domain: "cod",
    name_fr: "Taux de retour / refus",
    name_ar: "نسبة الإرجاع والرفض",
    formula_fr: "(Commandes retournées + refusées) ÷ Commandes expédiées × 100.",
    formula_ar: "(الطلبات المرتجعة + المرفوضة) ÷ الطلبات المشحونة × 100.",
    source: "orders + return_requests",
    freshness_fr: "Temps réel",
    freshness_ar: "فوري",
    period_status_fr: "Provisoire sur les 14 derniers jours (délai légal de retour encore ouvert).",
    period_status_ar: "مؤقت خلال آخر 14 يوماً (مهلة الإرجاع لا تزال مفتوحة).",
  },
  {
    key: "cac_roas",
    domain: "marketing",
    name_fr: "CAC & ROAS marketing",
    name_ar: "تكلفة الاستحواذ والعائد الإعلاني",
    formula_fr:
      "CAC = Dépenses campagne ÷ Nouveaux clients attribués · ROAS = CA attribué ÷ Dépenses.",
    formula_ar: "CAC = مصاريف الحملة ÷ العملاء الجدد · ROAS = المبيعات المنسوبة ÷ المصاريف.",
    source: "marketing_campaigns + order_attribution",
    freshness_fr: "Quotidien / à la saisie des dépenses campagne",
    freshness_ar: "يومي / عند إدخال مصاريف الحملة",
    period_status_fr: "Provisoire pendant la fenêtre d'attribution (30 j par défaut, réglable).",
    period_status_ar: "مؤقت طوال نافذة الإسناد (30 يوماً افتراضياً، قابلة للتعديل).",
  },
  {
    key: "cart_abandonment",
    domain: "marketing",
    name_fr: "Taux d'abandon de panier (estimation)",
    name_ar: "نسبة التخلي عن السلة (تقدير)",
    formula_fr: "Paniers abandonnés enregistrés ÷ (Paniers abandonnés + Commandes créées) × 100.",
    formula_ar: "السلال المتروكة ÷ (السلال المتروكة + الطلبات المنشأة) × 100.",
    source: "abandoned_carts + orders",
    freshness_fr: "Temps réel (estimation soumise au consentement mesure)",
    freshness_ar: "فوري (تقدير خاضع لموافقة القياس)",
    period_status_fr: "Indicateur indicatif (non comptable).",
    period_status_ar: "مؤشر استرشادي (غير محاسبي).",
  },
];
