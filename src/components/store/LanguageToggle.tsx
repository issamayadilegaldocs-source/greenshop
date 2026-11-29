import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LanguageToggle({ className }: { className?: string }) {
  const { locale, setLocale } = useI18n();
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("h-8 px-1.5 text-xs sm:h-9 sm:px-3 sm:text-sm", className)}
      onClick={() => setLocale(locale === "fr" ? "ar" : "fr")}
      aria-label={locale === "fr" ? "العربية" : "Français"}
    >
      <Languages />
      <span className="font-semibold">{locale === "fr" ? "العربية" : "FR"}</span>
    </Button>
  );
}
