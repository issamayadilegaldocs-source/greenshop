import { roundTnd } from "@/lib/erp/landed-cost";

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
  const failures = input.cancelledCount + input.returnedCount * 2;
  const base = 75 + input.deliveredCount * 10 - failures * 20 - (input.isBlacklisted ? 25 : 0);
  const score = Math.max(5, Math.min(100, base));

  if (score < 40) {
    return {
      score,
      tier: "high_risk",
      labelFr: "Risque élevé (Confirmation tél. requise)",
      labelAr: "خطر مرتفع (تأكيد هاتفي مطلوب)",
    };
  }
  if (score < 70) {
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
}) {
  const ttc = Math.max(0, roundTnd(input.totalTtcTnd));
  const rate = Math.max(0, input.vatRatePct) / 100;
  const baseHtTnd = roundTnd(ttc / (1 + rate));
  const vatAmountTnd = roundTnd(ttc - baseHtTnd);
  const stampDutyTnd = roundTnd(Math.max(0, input.stampDutyTnd));
  const netToPayTnd = roundTnd(ttc + stampDutyTnd);
  return { totalTtcTnd: ttc, baseHtTnd, vatAmountTnd, stampDutyTnd, netToPayTnd };
}

function esc(s: string) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

export function buildTunisianInvoiceHtml(input: {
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
}): string {
  const tax = computeTunisianInvoiceTax({
    totalTtcTnd: input.totalTtc,
    vatRatePct: input.vatRatePct,
    stampDutyTnd: input.mode === "invoice" ? input.stampDutyTnd : 0,
  });
  const docTitle =
    input.mode === "invoice"
      ? `FACTURE N° FAC-${esc(input.orderReference)}`
      : `BON DE LIVRAISON N° BL-${esc(input.orderReference)}`;

  const rows = input.items
    .map(
      (i) => `<tr>
      <td>${esc(i.name)}</td>
      <td style="text-align:center">${i.qty}</td>
      <td style="text-align:right">${i.unitPrice.toFixed(3)} DT</td>
      <td style="text-align:right"><strong>${i.lineTotal.toFixed(3)} DT</strong></td>
    </tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>${docTitle}</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;color:#111;padding:32px;max-width:780px;margin:auto}
  .top{display:flex;justify-content:space-between;border-bottom:2px solid #0f766e;padding-bottom:16px;margin-bottom:24px}
  .brand h1{margin:0;color:#0f766e;font-size:22px}
  .meta{font-size:12px;color:#555;line-height:1.6}
  .box{border:1px solid #ddd;border-radius:8px;padding:12px 16px;margin-bottom:20px;font-size:13px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px}
  th{background:#f3f4f6;text-align:left;padding:8px;border-bottom:1px solid #ccc}
  td{padding:8px;border-bottom:1px solid #eee}
  .totals{width:320px;margin-left:auto;font-size:13px}
  .totals div{display:flex;justify-content:space-between;padding:4px 0}
  .totals .grand{border-top:2px solid #111;margin-top:6px;padding-top:8px;font-size:15px;font-weight:700}
  .footer{margin-top:40px;display:flex;justify-content:space-between;font-size:12px;color:#555}
</style></head><body>
  <div class="top">
    <div class="brand">
      <h1>${esc(input.storeName)}</h1>
      <div class="meta">Matricule Fiscal : <strong>${esc(input.fiscalId || "À renseigner dans Finances → Fiscalité")}</strong><br>Tél : ${esc(input.supportPhone || "+216")} · Tunisie</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:16px;font-weight:700">${docTitle}</div>
      <div class="meta">Date : ${esc(input.orderDate)}<br>Réf. commande : ${esc(input.orderReference)}</div>
    </div>
  </div>
  <div class="box">
    <strong>Client :</strong> ${esc(input.customerName)}<br>
    <strong>Téléphone :</strong> ${esc(input.phone)}<br>
    <strong>Adresse :</strong> ${esc(input.address)}, ${esc(input.city)}, Tunisie
  </div>
  <table>
    <thead><tr><th>Désignation</th><th style="text-align:center">Qté</th><th style="text-align:right">P.U. TTC</th><th style="text-align:right">Total TTC</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Frais de livraison</span><span>${input.deliveryFee.toFixed(3)} DT</span></div>
    ${input.discountTotal > 0 ? `<div><span>Remise</span><span>-${input.discountTotal.toFixed(3)} DT</span></div>` : ""}
    ${
      input.mode === "invoice"
        ? `<div><span>Total Hors Taxes (HT)</span><span>${tax.baseHtTnd.toFixed(3)} DT</span></div>
           <div><span>TVA (${input.vatRatePct}%)</span><span>${tax.vatAmountTnd.toFixed(3)} DT</span></div>
           <div><span>Timbre Fiscal</span><span>${tax.stampDutyTnd.toFixed(3)} DT</span></div>`
        : ""
    }
    <div class="grand"><span>${input.mode === "invoice" ? "NET À PAYER (TTC)" : "TOTAL COD À ENCAISSER"}</span><span>${tax.netToPayTnd.toFixed(3)} DT</span></div>
  </div>
  <div class="footer">
    <div>Signature & Cachet Société</div>
    <div>Signature Client (Réception conforme)</div>
  </div>
</body></html>`;
}

export function buildThermalLabelHtml(input: {
  storeName: string;
  orderReference: string;
  trackingNumber?: string | null;
  carrierName?: string | null;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  codAmountTnd: number;
}): string {
  const code = input.trackingNumber || input.orderReference;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Étiquette ${esc(code)}</title>
<style>
  @page { size: 100mm 150mm; margin: 4mm; }
  body{font-family:system-ui,sans-serif;width:92mm;margin:auto;padding:8px;border:2px solid #000}
  .hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px}
  .barcode{font-family:monospace;font-size:20px;font-weight:900;letter-spacing:3px;text-align:center;border:1px dashed #000;padding:8px 4px;margin:10px 0}
  .cod{background:#000;color:#fff;text-align:center;padding:10px;font-size:20px;font-weight:800;margin-top:10px}
  .blk{font-size:13px;line-height:1.5;margin-bottom:6px}
</style></head><body>
  <div class="hdr">
    <strong>${esc(input.storeName)}</strong>
    <span>${esc(input.carrierName || "Livraison Tunisie")}</span>
  </div>
  <div class="barcode">|||| ${esc(code)} ||||</div>
  <div class="blk">
    <strong>DESTINATAIRE :</strong><br>
    ${esc(input.customerName)}<br>
    Tél : <strong>${esc(input.phone)}</strong><br>
    <strong>${esc(input.city)}</strong> — ${esc(input.address)}
  </div>
  <div class="blk" style="font-size:11px;border-top:1px solid #ccc;padding-top:6px">
    Réf. commande : ${esc(input.orderReference)}
  </div>
  <div class="cod">COD : ${Number(input.codAmountTnd).toFixed(3)} DT</div>
</body></html>`;
}
