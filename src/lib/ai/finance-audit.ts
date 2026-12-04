import { roundTnd } from "@/lib/erp/landed-cost";

export type FinancialAnomaly = {
  id: string;
  severity: "critical" | "warning" | "info";
  titleFr: string;
  titleAr: string;
  detailFr: string;
  detailAr: string;
  impactTnd?: number;
};

/**
 * Pure Tier-0 Financial Anomaly Detector for /admin/finances.
 */
export function detectFinancialAnomalies(input: {
  netSalesTnd: number;
  grossMarginPct: number;
  returnLossTnd: number;
  damageLossTnd: number;
  operatingExpensesTnd: number;
  expensesCount: number;
  unpaidDeliveredCount: number;
  unpaidDeliveredTnd: number;
  overduePayablesCount: number;
  overduePayablesTnd: number;
}): FinancialAnomaly[] {
  const anomalies: FinancialAnomaly[] = [];
  const totalLoss = roundTnd(input.returnLossTnd + input.damageLossTnd);

  if (input.unpaidDeliveredCount > 0 && input.unpaidDeliveredTnd > 0) {
    anomalies.push({
      id: "cod_unpaid",
      severity: input.unpaidDeliveredTnd >= 500 ? "critical" : "warning",
      titleFr: `${input.unpaidDeliveredCount} commande(s) livrée(s) non encaissée(s)`,
      titleAr: `${input.unpaidDeliveredCount} طلبات مسلّمة غير محصّلة`,
      detailFr: `${roundTnd(input.unpaidDeliveredTnd).toFixed(3)} DT de COD restent à réconcilier dans le Grand Livre.`,
      detailAr: `${roundTnd(input.unpaidDeliveredTnd).toFixed(3)} د.ت بانتظار التحصيل والتسوية.`,
      impactTnd: roundTnd(input.unpaidDeliveredTnd),
    });
  }

  if (input.overduePayablesCount > 0 && input.overduePayablesTnd > 0) {
    anomalies.push({
      id: "overdue_payables",
      severity: "critical",
      titleFr: `${input.overduePayablesCount} échéance(s) fournisseur dépassée(s)`,
      titleAr: `${input.overduePayablesCount} مستحقات موردين متأخرة`,
      detailFr: `${roundTnd(input.overduePayablesTnd).toFixed(3)} DT de dettes fournisseurs échues à planifier en trésorerie.`,
      detailAr: `${roundTnd(input.overduePayablesTnd).toFixed(3)} د.ت ديون موردين متأخرة.`,
      impactTnd: roundTnd(input.overduePayablesTnd),
    });
  }

  if (input.netSalesTnd > 0 && totalLoss > 0) {
    const lossPct = Math.round((totalLoss / input.netSalesTnd) * 1000) / 10;
    if (lossPct >= 4) {
      anomalies.push({
        id: "return_damage_spike",
        severity: lossPct >= 8 ? "critical" : "warning",
        titleFr: `Pertes retours/dommages élevées (${lossPct}% du CA)`,
        titleAr: `خسائر الإرجاع والتلف مرتفعة (${lossPct}% من المبيعات)`,
        detailFr: `Les pertes cumulées atteignent ${totalLoss.toFixed(3)} DT. Vérifiez les motifs de retour et le contrôle qualité transporteur.`,
        detailAr: `بلغت الخسائر ${totalLoss.toFixed(3)} د.ت. يُنصح بمراجعة أسباب الإرجاع والتغليف.`,
        impactTnd: totalLoss,
      });
    }
  }

  if (input.netSalesTnd > 100 && input.grossMarginPct < 25) {
    anomalies.push({
      id: "low_gross_margin",
      severity: input.grossMarginPct < 15 ? "critical" : "warning",
      titleFr: `Compression de marge brute (${input.grossMarginPct}%)`,
      titleAr: `انخفاض هامش الربح الإجمالي (${input.grossMarginPct}%)`,
      detailFr:
        "Votre marge brute globale est sous 25%. Contrôlez les coûts d'import (Landed Cost) et les remises cumulées.",
      detailAr: "الهامش الإجمالي أقل من 25%. راجع تكاليف الهبوط والخصومات الممنوحة.",
    });
  }

  if (input.netSalesTnd > 200 && input.expensesCount === 0) {
    anomalies.push({
      id: "missing_opex",
      severity: "info",
      titleFr: "Aucune charge d'exploitation (OPEX) saisie",
      titleAr: "لم تُسجّل أي مصاريف تشغيلية بعد",
      detailFr:
        "Saisissez vos charges (Meta Ads, loyer, emballage, salaires) pour obtenir un résultat net fidèle.",
      detailAr: "أضف مصاريف التشغيل (الإعلانات، الإيجار، التغليف، الرواتب) لحساب صافي الربح بدقة.",
    });
  } else if (input.netSalesTnd > 0 && input.operatingExpensesTnd / input.netSalesTnd > 0.45) {
    const opexPct = Math.round((input.operatingExpensesTnd / input.netSalesTnd) * 1000) / 10;
    anomalies.push({
      id: "high_opex_ratio",
      severity: "warning",
      titleFr: `Ratio charges d'exploitation élevé (${opexPct}% du CA)`,
      titleAr: `نسبة مصاريف التشغيل مرتفعة (${opexPct}% من المبيعات)`,
      detailFr: `Les OPEX représentent ${roundTnd(input.operatingExpensesTnd).toFixed(3)} DT par rapport au CA net.`,
      detailAr: `بلغت مصاريف التشغيل ${roundTnd(input.operatingExpensesTnd).toFixed(3)} د.ت مقارنة بالمبيعات.`,
      impactTnd: roundTnd(input.operatingExpensesTnd),
    });
  }

  return anomalies;
}

export type AuditFindingInput = {
  id: string;
  domain: string;
  title_fr: string;
  title_ar: string;
  status: "OK" | "A_SURVEILLER" | "ERREUR" | "NON_TESTE" | "NON_CONFIGURE";
  severity: "critique" | "majeur" | "mineur" | "information";
  recommended_action: string | null;
  resolution_status: string;
};

export type AuditActionStep = {
  priority: number;
  domain: string;
  severity: AuditFindingInput["severity"];
  titleFr: string;
  titleAr: string;
  actionFr: string;
  to: string;
};

const DOMAIN_ROUTE_MAP: Record<string, string> = {
  orders: "/admin/orders",
  commandes: "/admin/orders",
  inventory: "/admin/inventory",
  stock: "/admin/inventory",
  products: "/admin/products",
  catalogue: "/admin/products",
  finances: "/admin/finances",
  cod: "/admin/delivery",
  delivery: "/admin/delivery",
  livraison: "/admin/delivery",
  returns: "/admin/returns",
  retours: "/admin/returns",
  imports: "/admin/imports",
  purchases: "/admin/purchases",
  security: "/admin/settings",
  settings: "/admin/settings",
  seo: "/admin/blog",
};

export function resolveAdminRouteForDomain(domain: string): string {
  const key = (domain || "").trim().toLowerCase();
  for (const [needle, route] of Object.entries(DOMAIN_ROUTE_MAP)) {
    if (key.includes(needle)) return route;
  }
  return "/admin/settings";
}

const SEV_RANK: Record<AuditFindingInput["severity"], number> = {
  critique: 0,
  majeur: 1,
  mineur: 2,
  information: 3,
};

const STATUS_RANK: Record<AuditFindingInput["status"], number> = {
  ERREUR: 0,
  A_SURVEILLER: 1,
  NON_CONFIGURE: 2,
  NON_TESTE: 3,
  OK: 4,
};

/**
 * Pure Tier-0 top-5 remediation plan generator for /admin/audit-total.
 */
export function buildAuditExecutivePlan(findings: readonly AuditFindingInput[]): AuditActionStep[] {
  return findings
    .filter((f) => f.status !== "OK" && !["resolved", "verified"].includes(f.resolution_status))
    .slice()
    .sort((a, b) => {
      const sDiff = SEV_RANK[a.severity] - SEV_RANK[b.severity];
      if (sDiff !== 0) return sDiff;
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    })
    .slice(0, 5)
    .map((f, idx) => ({
      priority: idx + 1,
      domain: f.domain,
      severity: f.severity,
      titleFr: f.title_fr,
      titleAr: f.title_ar,
      actionFr: f.recommended_action || f.title_fr,
      to: resolveAdminRouteForDomain(f.domain),
    }));
}
