import { roundTnd } from "@/lib/erp/landed-cost";

export type EmailOrderItem = {
  name: string;
  variantLabel?: string | null | undefined;
  qty: number;
  unitPriceTnd: number;
  lineTotalTnd: number;
};

export type OrderEmailPayload = {
  storeName: string;
  siteUrl: string;
  supportPhone: string;
  orderReference: string;
  customerName: string;
  city: string;
  address: string;
  items: EmailOrderItem[];
  subtotalTnd: number;
  discountTnd: number;
  deliveryFeeTnd: number;
  totalTnd: number;
  vatRatePct?: number | undefined;
  stampDutyTnd?: number | undefined;
  stampIncludedInTotal?: boolean | undefined;
  fiscalId?: string | undefined;
  locale?: "fr" | "ar" | undefined;
  deliveryMode?: string | null | undefined;
  promisedDispatchDate?: string | null | undefined;
};

export type AbandonedCartEmailPayload = {
  storeName: string;
  siteUrl: string;
  customerName?: string | null | undefined;
  itemsSummary: string;
  cartTotalTnd: number;
  promoCode?: string | null | undefined;
  locale?: "fr" | "ar" | undefined;
};

function esc(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDt(n: number): string {
  return `${roundTnd(n).toFixed(3)} TND`;
}

function wrapLayout(input: {
  title: string;
  storeName: string;
  bodyHtml: string;
  footerText: string;
  rtl: boolean;
}): string {
  return `<!DOCTYPE html>
<html lang="${input.rtl ? "ar" : "fr"}" dir="${input.rtl ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(input.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f4ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1b1f1d;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e7e2d9;">
          <tr>
            <td style="background:#154734;color:#faf8f5;padding:24px 28px;">
              <h1 style="margin:0;font-size:20px;font-weight:700;letter-spacing:0.3px;">${esc(input.storeName)}</h1>
              <p style="margin:6px 0 0;font-size:13px;opacity:0.85;">${esc(input.title)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${input.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#faf8f5;padding:18px 28px;border-top:1px solid #ece7de;font-size:12px;color:#666;">
              ${input.footerText}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOrderConfirmationEmail(p: OrderEmailPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const rtl = p.locale === "ar";
  const subject = rtl
    ? `تأكيد طلبيتك ${p.orderReference} — ${p.storeName}`
    : `Confirmation de votre commande ${p.orderReference} — ${p.storeName}`;

  const rowsHtml = p.items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:14px;">
          <strong>${esc(i.name)}</strong>${i.variantLabel ? `<br/><span style="color:#666;font-size:12px;">${esc(i.variantLabel)}</span>` : ""}
        </td>
        <td align="center" style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:14px;">×${i.qty}</td>
        <td align="right" style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:14px;font-weight:600;">${fmtDt(i.lineTotalTnd)}</td>
      </tr>`,
    )
    .join("");

  const trackUrl = `${p.siteUrl.replace(/\/$/, "")}/track-order`;
  const dispatchLineAr = p.promisedDispatchDate
    ? `<p style="font-size:13px;margin:6px 0;color:#154734;">تاريخ الشحن المتوقع (${p.deliveryMode === "express" ? "توصيل سريع" : "توصيل عادي"}): <strong>${esc(p.promisedDispatchDate)}</strong></p>`
    : "";
  const dispatchLineFr = p.promisedDispatchDate
    ? `<p style="font-size:13px;margin:6px 0;color:#154734;">Expédition prévue (${p.deliveryMode === "express" ? "livraison express" : "livraison standard"}) : <strong>${esc(p.promisedDispatchDate)}</strong></p>`
    : "";
  const bodyHtml = rtl
    ? `<p style="margin-top:0;font-size:15px;">مرحباً <strong>${esc(p.customerName)}</strong>،</p>
       <p style="font-size:14px;line-height:1.6;color:#444;">شكراً لثقتك! تم تسجيل طلبيتك رقم <strong>${esc(p.orderReference)}</strong> بنجاح وسيتم تجهيزها للشحن إلى <strong>${esc(p.city)}</strong>.</p>
       ${dispatchLineAr}
       <table width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;">${rowsHtml}</table>
       <p style="font-size:14px;margin:4px 0;">المجموع الفرعي: <strong>${fmtDt(p.subtotalTnd)}</strong></p>
       ${p.discountTnd > 0 ? `<p style="font-size:14px;margin:4px 0;color:#15803d;">تخفيض: <strong>-${fmtDt(p.discountTnd)}</strong></p>` : ""}
       <p style="font-size:14px;margin:4px 0;">التوصيل: <strong>${p.deliveryFeeTnd > 0 ? fmtDt(p.deliveryFeeTnd) : "مجاني"}</strong></p>
       ${p.stampDutyTnd && p.stampDutyTnd > 0 ? `<p style="font-size:14px;margin:4px 0;">الطابع الجبائي: <strong>${fmtDt(p.stampDutyTnd)}</strong></p>` : ""}
       <p style="font-size:18px;margin:12px 0;color:#154734;">المجموع المستحق: <strong>${fmtDt(p.totalTnd)}</strong></p>
       <p style="margin-top:22px;"><a href="${esc(trackUrl)}" style="display:inline-block;background:#154734;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;font-size:14px;">تتبع طلبيتي</a></p>`
    : `<p style="margin-top:0;font-size:15px;">Bonjour <strong>${esc(p.customerName)}</strong>,</p>
       <p style="font-size:14px;line-height:1.6;color:#444;">Merci pour votre confiance ! Votre commande <strong>${esc(p.orderReference)}</strong> est bien enregistrée et en cours de préparation pour livraison à <strong>${esc(p.city)}</strong> (${esc(p.address)}).</p>
       ${dispatchLineFr}
       <table width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;">${rowsHtml}</table>
       <p style="font-size:14px;margin:4px 0;">Sous-total : <strong>${fmtDt(p.subtotalTnd)}</strong></p>
       ${p.discountTnd > 0 ? `<p style="font-size:14px;margin:4px 0;color:#15803d;">Remise : <strong>-${fmtDt(p.discountTnd)}</strong></p>` : ""}
       <p style="font-size:14px;margin:4px 0;">Livraison : <strong>${p.deliveryFeeTnd > 0 ? fmtDt(p.deliveryFeeTnd) : "Offerte"}</strong></p>
       ${p.stampDutyTnd && p.stampDutyTnd > 0 ? `<p style="font-size:14px;margin:4px 0;">Timbre fiscal : <strong>${fmtDt(p.stampDutyTnd)}</strong></p>` : ""}
       <p style="font-size:18px;margin:12px 0;color:#154734;">Total TTC : <strong>${fmtDt(p.totalTnd)}</strong></p>
       <p style="margin-top:22px;"><a href="${esc(trackUrl)}" style="display:inline-block;background:#154734;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;font-size:14px;">Suivre ma commande</a></p>`;

  const html = wrapLayout({
    title: rtl ? `تأكيد الطلبية ${p.orderReference}` : `Commande confirmée — ${p.orderReference}`,
    storeName: p.storeName,
    bodyHtml,
    footerText: rtl
      ? `${esc(p.storeName)} · خدمة الحرفاء: ${esc(p.supportPhone)}`
      : `${esc(p.storeName)} · Service client Tunisie : ${esc(p.supportPhone)}`,
    rtl,
  });

  const text = `${p.storeName} - Commande ${p.orderReference}\nClient: ${p.customerName}\nLivraison: ${p.city} - ${p.address}\nTotal TTC: ${fmtDt(p.totalTnd)}\nSuivi: ${trackUrl}`;
  return { subject, html, text };
}

export function buildInvoiceEmail(p: OrderEmailPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const vatRate = p.vatRatePct ?? 19;
  const stamp = p.stampDutyTnd ?? 1;
  const totalWithStamp = p.stampIncludedInTotal
    ? roundTnd(p.totalTnd)
    : roundTnd(p.totalTnd + stamp);
  const ttcExclStamp = p.stampIncludedInTotal
    ? Math.max(0, roundTnd(p.totalTnd - stamp))
    : roundTnd(p.totalTnd);
  const netHt = roundTnd(ttcExclStamp / (1 + vatRate / 100));
  const vatAmount = roundTnd(ttcExclStamp - netHt);

  const rtl = p.locale === "ar";
  const L = (fr: string, ar: string) => (rtl ? ar : fr);
  const side = rtl ? "left" : "right";

  const subject = `${L("Facture TTC", "فاتورة")} ${p.orderReference} — ${p.storeName}`;
  const rowsHtml = p.items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:13px;">${esc(i.name)}</td>
        <td align="center" style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:13px;">${i.qty}</td>
        <td align="${side}" style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:13px;">${fmtDt(i.unitPriceTnd)}</td>
        <td align="${side}" style="padding:8px 0;border-bottom:1px solid #f0ece4;font-size:13px;font-weight:600;">${fmtDt(i.lineTotalTnd)}</td>
      </tr>`,
    )
    .join("");

  const bodyHtml = `
    <p style="margin-top:0;font-size:15px;">${L("Bonjour", "مرحباً")} <strong>${esc(p.customerName)}</strong>${L(",", "،")}</p>
    <p style="font-size:14px;color:#444;">${L("Veuillez trouver ci-dessous le récapitulatif de votre facture pour la commande", "تجد أدناه ملخص فاتورة طلبيتك")} <strong>${esc(p.orderReference)}</strong>.</p>
    ${p.fiscalId ? `<p style="font-size:12px;color:#666;">${L("Matricule Fiscal :", "المعرف الجبائي:")} <strong>${esc(p.fiscalId)}</strong></p>` : ""}
    <table width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;">
      <thead>
        <tr style="border-bottom:2px solid #154734;font-size:12px;color:#666;text-align:${rtl ? "right" : "left"};">
          <th style="padding-bottom:6px;">${L("Article", "السلعة")}</th>
          <th align="center" style="padding-bottom:6px;">${L("Qté", "الكمية")}</th>
          <th align="${side}" style="padding-bottom:6px;">${L("P.U.", "سعر الوحدة")}</th>
          <th align="${side}" style="padding-bottom:6px;">${L("Total", "المجموع")}</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="background:#faf8f5;border-radius:12px;padding:14px 16px;font-size:13px;">
      <p style="margin:4px 0;">${L("Base HT :", "المبلغ دون أداءات:")} <strong>${fmtDt(netHt)}</strong></p>
      <p style="margin:4px 0;">${L("TVA", "الأداء على القيمة المضافة")} (${vatRate}%) : <strong>${fmtDt(vatAmount)}</strong></p>
      <p style="margin:4px 0;">${L("Timbre fiscal :", "الطابع الجبائي:")} <strong>${fmtDt(stamp)}</strong></p>
      <p style="margin:10px 0 0;font-size:16px;color:#154734;">${L("Net à payer TTC :", "الصافي للدفع:")} <strong>${fmtDt(totalWithStamp)}</strong></p>
    </div>`;

  const html = wrapLayout({
    title: `${L("Facture N°", "فاتورة عدد")} ${p.orderReference}`,
    storeName: p.storeName,
    bodyHtml,
    footerText: `${esc(p.storeName)} · ${L("Facture tunisienne en TND", "فاتورة تونسية بالدينار")} · ${esc(p.supportPhone)}`,
    rtl,
  });

  const text = `${subject}\n${L("Base HT", "المبلغ دون أداءات")}: ${fmtDt(netHt)}\n${L("TVA", "الأداء")} (${vatRate}%): ${fmtDt(vatAmount)}\n${L("Timbre fiscal", "الطابع الجبائي")}: ${fmtDt(stamp)}\n${L("Net TTC", "الصافي")}: ${fmtDt(totalWithStamp)}`;
  return { subject, html, text };
}

export function buildAbandonedCartEmail(p: AbandonedCartEmailPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const rtl = p.locale === "ar";
  const cartUrl = `${p.siteUrl.replace(/\/$/, "")}/cart`;
  const subject = rtl
    ? `سلتك في انتظارك لدى ${p.storeName}`
    : `Votre panier vous attend chez ${p.storeName}`;

  const bodyHtml = rtl
    ? `<p style="margin-top:0;font-size:15px;">مرحباً${p.customerName ? ` <strong>${esc(p.customerName)}</strong>` : ""}،</p>
       <p style="font-size:14px;line-height:1.6;color:#444;">لاحظنا أنك تركت بعض المنتجات الرائعة في سلتك: <strong>${esc(p.itemsSummary)}</strong> (القيمة: <strong>${fmtDt(p.cartTotalTnd)}</strong>).</p>
       ${p.promoCode ? `<p style="background:#ecfdf5;border:1px dashed #10b981;padding:12px;border-radius:10px;font-size:14px;">استعمل رمز التخفيض: <strong style="font-family:monospace;">${esc(p.promoCode)}</strong></p>` : ""}
       <p style="margin-top:20px;"><a href="${esc(cartUrl)}" style="display:inline-block;background:#154734;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;font-size:14px;">إكمال الطلب الآن</a></p>`
    : `<p style="margin-top:0;font-size:15px;">Bonjour${p.customerName ? ` <strong>${esc(p.customerName)}</strong>` : ""},</p>
       <p style="font-size:14px;line-height:1.6;color:#444;">Vous avez laissé des articles dans votre panier : <strong>${esc(p.itemsSummary)}</strong> (montant : <strong>${fmtDt(p.cartTotalTnd)}</strong>). Paiement à la livraison disponible dans les 24 gouvernorats.</p>
       ${p.promoCode ? `<p style="background:#ecfdf5;border:1px dashed #10b981;padding:12px;border-radius:10px;font-size:14px;">Profitez de votre code promo : <strong style="font-family:monospace;">${esc(p.promoCode)}</strong></p>` : ""}
       <p style="margin-top:20px;"><a href="${esc(cartUrl)}" style="display:inline-block;background:#154734;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;font-size:14px;">Finaliser ma commande</a></p>`;

  const html = wrapLayout({
    title: rtl ? "لا تفوت منتجاتك المختارة" : "Finalisez votre panier",
    storeName: p.storeName,
    bodyHtml,
    footerText: `${esc(p.storeName)} — Livraison partout en Tunisie (TND)`,
    rtl,
  });

  const text = `${p.storeName} - Votre panier (${fmtDt(p.cartTotalTnd)}): ${p.itemsSummary}. Reprenez ici: ${cartUrl}`;
  return { subject, html, text };
}
