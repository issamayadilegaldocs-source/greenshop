import { roundTnd } from "@/lib/erp/landed-cost";
import { getAppConfig } from "@/lib/config-center";

export function normalizeTunisianPhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.startsWith("00216")) return digits.slice(5);
  if (digits.startsWith("216") && digits.length >= 11) return digits.slice(3);
  return digits;
}

export type CodTrustResult = {
  score: number;
  tier: "blocked" | "high_risk" | "caution" | "safe";
  labelFr: string;
  labelAr: string;
};

/**
 * Deterministic Anti-Fake COD Phone Trust Score (0–100) for Tunisia COD e-commerce.
 */
export function computeCodTrustScore(input: {
  deliveredCount: number;
  cancelledCount: number;
  returnedCount: number;
  isBlacklisted: boolean;
  blacklistLevel?: "blocked" | "caution";
}): CodTrustResult {
  if (input.isBlacklisted && input.blacklistLevel !== "caution") {
    return {
      score: 0,
      tier: "blocked",
      labelFr: "Liste Noire (Bloqué)",
      labelAr: "قائمة سوداء (محظور)",
    };
  }
  const cfg = getAppConfig("cod.trust_score");
  const failures = input.cancelledCount + input.returnedCount * cfg.return_multiplier;
  const base =
    cfg.base +
    input.deliveredCount * cfg.delivered_bonus -
    failures * cfg.failed_penalty -
    (input.isBlacklisted ? cfg.blacklist_penalty : 0);
  const score = Math.max(cfg.floor, Math.min(100, base));

  if (score < cfg.high_risk_threshold) {
    return {
      score,
      tier: "high_risk",
      labelFr: "Risque élevé (Confirmation tél. requise)",
      labelAr: "خطر مرتفع (تأكيد هاتفي مطلوب)",
    };
  }
  if (score < cfg.caution_threshold) {
    return {
      score,
      tier: "caution",
      labelFr: "À vérifier",
      labelAr: "يحتاج مراجعة",
    };
  }
  return {
    score,
    tier: "safe",
    labelFr: "Client fiable",
    labelAr: "حريف موثوق",
  };
}

export function computeTunisianInvoiceTax(input: {
  totalTtcTnd: number;
  vatRatePct: number;
  stampDutyTnd: number;
  stampIncluded?: boolean;
}) {
  const ttc = Math.max(0, roundTnd(input.totalTtcTnd));
  const rate = Math.max(0, input.vatRatePct) / 100;
  const stampDutyTnd = roundTnd(Math.max(0, input.stampDutyTnd));
  const ttcExclStamp = input.stampIncluded ? Math.max(0, roundTnd(ttc - stampDutyTnd)) : ttc;
  const baseHtTnd = roundTnd(ttcExclStamp / (1 + rate));
  const vatAmountTnd = roundTnd(ttcExclStamp - baseHtTnd);
  const netToPayTnd = input.stampIncluded ? ttc : roundTnd(ttc + stampDutyTnd);
  return { totalTtcTnd: ttc, baseHtTnd, vatAmountTnd, stampDutyTnd, netToPayTnd };
}

function esc(s: string) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ISO/IEC 16388 Code-39 encoding patterns (9 elements: alternating bar/space, 'w'=3x, 'n'=1x)
const CODE39_MAP: Record<string, string> = {
  "0": "nnnwwnwnn",
  "1": "wnnwnnnnw",
  "2": "nnwwnnnnw",
  "3": "wnwwnnnnn",
  "4": "nnnwwnnnw",
  "5": "wnnwwnnnn",
  "6": "nnwwwnnnn",
  "7": "nnnwnnwnw",
  "8": "wnnwnnwnn",
  "9": "nnwwnnwnn",
  A: "wnnnnwnnw",
  B: "nnwnnwnnw",
  C: "wnwnnwnnn",
  D: "nnnnwwnnw",
  E: "wnnnwwnnn",
  F: "nnwnwwnnn",
  G: "nnnnnwwnw",
  H: "wnnnnwwnn",
  I: "nnwnnwwnn",
  J: "nnnnwwwnn",
  K: "wnnnnnnww",
  L: "nnwnnnnww",
  M: "wnwnnnnwn",
  N: "nnnnwnnww",
  O: "wnnnwnnwn",
  P: "nnwnwnnwn",
  Q: "nnnnnnwww",
  R: "wnnnnnwwn",
  S: "nnwnnnwwn",
  T: "nnnnwnwwn",
  U: "wwnnnnnnw",
  V: "nwwnnnnnw",
  W: "wwwnnnnnn",
  X: "nwnnwnnnw",
  Y: "wwnnwnnnn",
  Z: "nwwnwnnnn",
  "-": "nwnnnnwnw",
  ".": "wwnnnnwnn",
  " ": "nwwnnnwnn",
  $: "nwnwnwnnn",
  "/": "nwnwnnnwn",
  "+": "nwnnnwnwn",
  "%": "nnnwnwnwn",
  "*": "nwnnwnwnn",
};

/**
 * Generates a real, scanner-readable ISO/IEC 16388 Code-39 SVG barcode (zero dependencies).
 */
export function buildCode39Svg(
  rawValue: string,
  opts?: { height?: number; narrow?: number; showText?: boolean },
): string {
  const height = opts?.height ?? 48;
  const narrow = opts?.narrow ?? 2;
  const wide = narrow * 3;
  const showText = opts?.showText ?? true;

  const cleaned = String(rawValue ?? "")
    .toUpperCase()
    .replace(/[^0-9A-Z\- .$/+%]/g, "")
    .slice(0, 32);
  const payload = cleaned || "000000";
  const encoded = `*${payload}*`;

  let x = narrow * 6; // quiet zone
  const rects: string[] = [];

  for (let i = 0; i < encoded.length; i++) {
    const pat = CODE39_MAP[encoded[i]!] ?? CODE39_MAP["-"]!;
    for (let j = 0; j < pat.length; j++) {
      const w = pat[j] === "w" ? wide : narrow;
      if (j % 2 === 0) {
        rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000"/>`);
      }
      x += w;
    }
    x += narrow; // inter-character gap
  }

  const totalWidth = x + narrow * 5;
  const totalHeight = showText ? height + 18 : height;
  const label = showText
    ? `<text x="${totalWidth / 2}" y="${height + 14}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="12" font-weight="700" letter-spacing="1.5" fill="#000">${esc(payload)}</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" width="100%" height="${totalHeight}" role="img" aria-label="Barcode ${esc(payload)}" style="display:block;max-width:100%">${rects.join("")}${label}</svg>`;
}

export function openPrintableWindow(html: string) {
  if (typeof window === "undefined") return;
  const win = window.open("", "_blank", "width=850,height=900");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => win.print(), 250);
}

export type DocumentLang = "fr" | "ar";
const words = (lang: DocumentLang | undefined) => (fr: string, ar: string) =>
  lang === "ar" ? ar : fr;
const htmlTag = (lang: DocumentLang | undefined) =>
  lang === "ar" ? `<html lang="ar" dir="rtl">` : `<html lang="fr">`;
/** Numbers, references and phones read left to right inside an Arabic page. */
const ltr = (value: string) => `<bdi dir="ltr">${value}</bdi>`;

export function buildTunisianInvoiceHtml(input: {
  lang?: DocumentLang;
  mode: "invoice" | "delivery_note";
  storeName: string;
  fiscalId: string;
  supportPhone: string;
  orderReference: string;
  orderDate: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: { name: string; qty: number; unitPrice: number; lineTotal: number }[];
  deliveryFee: number;
  discountTotal: number;
  totalTtc: number;
  vatRatePct: number;
  stampDutyTnd: number;
  stampIncluded?: boolean;
}): string {
  const tax = computeTunisianInvoiceTax({
    totalTtcTnd: input.totalTtc,
    vatRatePct: input.vatRatePct,
    stampDutyTnd: input.mode === "invoice" ? input.stampDutyTnd : 0,
    ...(input.stampIncluded !== undefined ? { stampIncluded: input.stampIncluded } : {}),
  });
  const L = words(input.lang);
  const money = (n: number) => ltr(`${n.toFixed(3)} DT`);
  const docTitle =
    input.mode === "invoice"
      ? `${L("FACTURE N°", "فاتورة عدد")} ${ltr(`FAC-${esc(input.orderReference)}`)}`
      : `${L("BON DE LIVRAISON N°", "وصل تسليم عدد")} ${ltr(`BL-${esc(input.orderReference)}`)}`;

  const rows = input.items
    .map(
      (i) => `<tr>
      <td dir="auto">${esc(i.name)}</td>
      <td style="text-align:center">${i.qty}</td>
      <td style="text-align:end">${money(i.unitPrice)}</td>
      <td style="text-align:end"><strong>${money(i.lineTotal)}</strong></td>
    </tr>`,
    )
    .join("");

  return `<!doctype html>
${htmlTag(input.lang)}<head><meta charset="utf-8"><title>${input.mode === "invoice" ? "FAC" : "BL"}-${esc(input.orderReference)}</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;color:#111;padding:32px;max-width:780px;margin:auto}
  .top{display:flex;justify-content:space-between;border-bottom:2px solid #0f766e;padding-bottom:16px;margin-bottom:24px}
  .brand h1{margin:0;color:#0f766e;font-size:22px}
  .meta{font-size:12px;color:#555;line-height:1.6}
  .box{border:1px solid #ddd;border-radius:8px;padding:12px 16px;margin-bottom:20px;font-size:13px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px}
  th{background:#f3f4f6;text-align:start;padding:8px;border-bottom:1px solid #ccc}
  td{padding:8px;border-bottom:1px solid #eee}
  .totals{width:320px;margin-inline-start:auto;font-size:13px}
  .totals div{display:flex;justify-content:space-between;padding:4px 0}
  .totals .grand{border-top:2px solid #111;margin-top:6px;padding-top:8px;font-size:15px;font-weight:700}
  .footer{margin-top:40px;display:flex;justify-content:space-between;font-size:12px;color:#555}
</style></head><body>
  <div class="top">
    <div class="brand">
      <h1>${esc(input.storeName)}</h1>
      <div class="meta">${L("Matricule Fiscal :", "المعرف الجبائي:")} <strong>${input.fiscalId ? ltr(esc(input.fiscalId)) : L("À renseigner dans Finances → Fiscalité", "يُستكمل في المالية ← الجباية")}</strong><br>${L("Tél :", "الهاتف:")} ${ltr(esc(input.supportPhone || "+216"))} · ${L("Tunisie", "تونس")}</div>
    </div>
    <div style="text-align:end">
      <div style="font-size:16px;font-weight:700">${docTitle}</div>
      <div class="meta">${L("Date :", "التاريخ:")} ${esc(input.orderDate)}<br>${L("Réf. commande :", "مرجع الطلبية:")} ${ltr(esc(input.orderReference))}</div>
    </div>
  </div>
  <div class="box">
    <strong>${L("Client :", "الحريف:")}</strong> <bdi>${esc(input.customerName)}</bdi><br>
    <strong>${L("Téléphone :", "الهاتف:")}</strong> ${ltr(esc(input.phone))}<br>
    <strong>${L("Adresse :", "العنوان:")}</strong> <bdi>${esc(input.address)}, ${esc(input.city)}</bdi>, ${L("Tunisie", "تونس")}
  </div>
  <table>
    <thead><tr><th>${L("Désignation", "البيان")}</th><th style="text-align:center">${L("Qté", "الكمية")}</th><th style="text-align:end">${L("P.U. TTC", "سعر الوحدة")}</th><th style="text-align:end">${L("Total TTC", "المجموع")}</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>${L("Frais de livraison", "معلوم التوصيل")}</span><span>${money(input.deliveryFee)}</span></div>
    ${input.discountTotal > 0 ? `<div><span>${L("Remise", "التخفيض")}</span><span>${ltr(`-${input.discountTotal.toFixed(3)} DT`)}</span></div>` : ""}
    ${
      input.mode === "invoice"
        ? `<div><span>${L("Total Hors Taxes (HT)", "المجموع دون أداءات")}</span><span>${money(tax.baseHtTnd)}</span></div>
           <div><span>${L("TVA", "الأداء على القيمة المضافة")} (${ltr(`${input.vatRatePct}%`)})</span><span>${money(tax.vatAmountTnd)}</span></div>
           <div><span>${L("Timbre Fiscal", "الطابع الجبائي")}</span><span>${money(tax.stampDutyTnd)}</span></div>`
        : ""
    }
    <div class="grand"><span>${input.mode === "invoice" ? L("NET À PAYER (TTC)", "الصافي للدفع") : L("TOTAL COD À ENCAISSER", "المبلغ المطلوب عند التسليم")}</span><span>${money(tax.netToPayTnd)}</span></div>
  </div>
  <div class="footer">
    <div>${L("Signature & Cachet Société", "إمضاء وختم الشركة")}</div>
    <div>${L("Signature Client (Réception conforme)", "إمضاء الحريف (استلام مطابق)")}</div>
  </div>
</body></html>`;
}

export type ThermalLabelInput = {
  lang?: DocumentLang;
  storeName: string;
  orderReference: string;
  trackingNumber?: string | null;
  carrierName?: string | null;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  codAmountTnd: number;
  itemCount?: number;
};

function renderThermalLabelCard(input: ThermalLabelInput): string {
  const L = words(input.lang);
  const code = input.trackingNumber || input.orderReference;
  const barcodeSvg = buildCode39Svg(code, { height: 50, narrow: 2, showText: true });
  return `<div class="lbl"${input.lang === "ar" ? ' dir="rtl"' : ""}>
    <div class="hdr">
      <strong>${esc(input.storeName)}</strong>
      <span>${esc(input.carrierName || L("Livraison Tunisie", "التوصيل بتونس"))}</span>
    </div>
    <div class="barcode">${barcodeSvg}</div>
    <div class="blk">
      <strong>${L("DESTINATAIRE :", "المرسل إليه:")}</strong><br>
      <bdi>${esc(input.customerName)}</bdi><br>
      ${L("Tél :", "الهاتف:")} <strong>${ltr(esc(input.phone))}</strong><br>
      <bdi><strong>${esc(input.city)}</strong> — ${esc(input.address)}</bdi>
    </div>
    <div class="blk sm">
      ${L("Réf. commande :", "مرجع الطلبية:")} <strong>${ltr(esc(input.orderReference))}</strong>${
        input.itemCount != null ? ` · ${input.itemCount} ${L("art.", "قطعة")}` : ""
      }
    </div>
    <div class="cod">${L("COD :", "الدفع عند الاستلام:")} ${ltr(`${Number(input.codAmountTnd).toFixed(3)} DT`)}</div>
  </div>`;
}

export function buildThermalLabelHtml(input: ThermalLabelInput): string {
  return buildBatchThermalLabelsHtml([input]);
}

export function buildBatchThermalLabelsHtml(labels: ThermalLabelInput[]): string {
  const title =
    labels.length === 1
      ? `Étiquette ${esc(labels[0]!.trackingNumber || labels[0]!.orderReference)}`
      : `Étiquettes (${labels.length})`;
  const blocks = labels.map(renderThermalLabelCard).join("");
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>${title}</title>
<style>
  @page { size: 100mm 150mm; margin: 4mm; }
  body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:0;color:#000}
  .lbl{width:92mm;margin:0 auto 6mm;padding:8px;border:2px solid #000;page-break-after:always;box-sizing:border-box}
  .lbl:last-child{page-break-after:auto}
  .hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px;font-size:13px}
  .barcode{border:1px solid #000;padding:6px 4px 4px;margin:8px 0;background:#fff}
  .cod{background:#000;color:#fff;text-align:center;padding:10px;font-size:19px;font-weight:800;margin-top:10px}
  .blk{font-size:13px;line-height:1.45;margin-bottom:6px}
  .sm{font-size:11px;border-top:1px solid #ccc;padding-top:6px}
</style></head><body>${blocks}</body></html>`;
}

export type PickingSlipInput = {
  lang?: DocumentLang;
  storeName: string;
  orderReference: string;
  orderDate: string;
  channel?: string | null;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  instructions?: string | null;
  items: { sku?: string | null; name: string; variant?: string | null; qty: number }[];
};

export function buildPickingSlipHtml(orders: PickingSlipInput | PickingSlipInput[]): string {
  const list = Array.isArray(orders) ? orders : [orders];
  const pages = list
    .map((o) => {
      const L = words(o.lang);
      const totalQty = o.items.reduce((s, i) => s + Number(i.qty || 0), 0);
      const barcodeSvg = buildCode39Svg(o.orderReference, {
        height: 40,
        narrow: 1.6,
        showText: true,
      });
      const rows = o.items
        .map(
          (i) => `<tr>
            <td style="text-align:center;font-size:18px">&#9744;</td>
            <td style="font-family:monospace;font-size:12px">${esc(i.sku || "—")}</td>
            <td dir="auto"><strong>${esc(i.name)}</strong>${i.variant ? `<div style="font-size:11px;color:#555">${esc(i.variant)}</div>` : ""}</td>
            <td style="text-align:center;font-size:16px;font-weight:700">${i.qty}</td>
          </tr>`,
        )
        .join("");

      return `<div class="page">
        <div class="top">
          <div>
            <div class="kicker">${L("BON DE PRÉPARATION (PICKING SLIP)", "وصل التحضير")}</div>
            <h1><bdi>${esc(o.storeName)}</bdi> — ${ltr(esc(o.orderReference))}</h1>
            <div class="meta">${L("Date :", "التاريخ:")} ${esc(o.orderDate)}${o.channel ? ` · ${L("Canal :", "القناة:")} ${esc(o.channel.toUpperCase())}` : ""} · ${L("Total pièces :", "عدد القطع:")} <strong>${totalQty}</strong></div>
          </div>
          <div class="bc">${barcodeSvg}</div>
        </div>
        <div class="box">
          <strong>${L("Client :", "الحريف:")}</strong> <bdi>${esc(o.customerName)}</bdi> · <strong>${L("Tél :", "الهاتف:")}</strong> ${ltr(esc(o.phone))}<br>
          <strong>${L("Destination :", "الوجهة:")}</strong> <bdi>${esc(o.city)} — ${esc(o.address)}</bdi>
          ${o.instructions ? `<div class="note"><strong>${L("Instructions :", "تعليمات:")}</strong> <bdi>${esc(o.instructions)}</bdi></div>` : ""}
        </div>
        <table>
          <thead><tr><th style="width:40px;text-align:center">OK</th><th style="width:140px">SKU</th><th>${L("Article / Variante", "السلعة / الصنف")}</th><th style="width:70px;text-align:center">${L("Qté", "الكمية")}</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="sign">
          <div>${L("Préparé par :", "حضّرها:")} ______________________</div>
          <div>${L("Contrôlé / Emballé le :", "روقبت وغُلّفت في:")} ____ / ____ / ________</div>
        </div>
      </div>`;
    })
    .join("");

  const lang = list[0]?.lang;
  return `<!doctype html>${htmlTag(lang)}<head><meta charset="utf-8"><title>${words(lang)("Bon de préparation", "وصل التحضير")} (${list.length})</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body{font-family:system-ui,-apple-system,sans-serif;color:#111;margin:0;padding:0}
    .page{max-width:760px;margin:0 auto 24px;page-break-after:always}
    .page:last-child{page-break-after:auto}
    .top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:16px}
    .kicker{font-size:11px;font-weight:700;letter-spacing:1.2px;color:#0f766e}
    h1{margin:4px 0;font-size:20px}
    .meta{font-size:12px;color:#555}
    .bc{width:230px;flex-shrink:0}
    .box{border:1px solid #d1d5db;border-radius:8px;padding:10px 14px;margin-bottom:16px;font-size:13px;line-height:1.5}
    .note{margin-top:6px;padding:6px 8px;background:#fef3c7;border-radius:4px;font-size:12px}
    table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:24px}
    th{background:#f3f4f6;text-align:start;padding:8px;border-bottom:1px solid #9ca3af}
    td{padding:10px 8px;border-bottom:1px solid #e5e7eb}
    .sign{display:flex;justify-content:space-between;margin-top:32px;font-size:12px;color:#444}
  </style></head><body>${pages}</body></html>`;
}
