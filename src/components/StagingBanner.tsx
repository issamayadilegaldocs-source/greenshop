import { isStagingEnv } from "@/lib/env-mode";
import { useI18n } from "@/lib/i18n";

export function StagingBanner() {
  const { tr } = useI18n();
  if (!isStagingEnv()) return null;
  return (
    <div
      role="status"
      className="w-full bg-amber-500 px-3 py-1.5 text-center text-xs font-bold tracking-wide text-amber-950"
    >
      {tr(
        "STAGING — Environnement de pré-production · Envois e-mail, SMS, WhatsApp et transporteurs simulés",
        "بيئة اختبار (STAGING) — جميع الإرساليات الخارجية (بريد، رسائل، شحن) في وضع المحاكاة",
      )}
    </div>
  );
}
