import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { activePopupsQuery, type SitePopup } from "@/lib/popups.functions";
import { pickLocale, useI18n } from "@/lib/i18n";

function deviceOf(): "desktop" | "tablet" | "mobile" {
  const w = window.innerWidth;
  return w < 768 ? "mobile" : w < 1024 ? "tablet" : "desktop";
}

/** Shows the first live pop-up for this visitor's device, once per browser session when show_once is set. */
export function SitePopups() {
  const { locale, tr } = useI18n();
  const { data } = useQuery(activePopupsQuery());
  const [current, setCurrent] = useState<SitePopup | null>(null);

  useEffect(() => {
    if (!data?.length) return;
    const device = deviceOf();
    const pick = data.find(
      (p) =>
        p.devices.includes(device) &&
        !(p.show_once && window.sessionStorage.getItem(`popup:${p.id}`)),
    );
    if (pick) {
      const timer = window.setTimeout(() => setCurrent(pick), 1500);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [data]);

  if (!current) return null;

  function close() {
    if (current?.show_once) window.sessionStorage.setItem(`popup:${current.id}`, "1");
    setCurrent(null);
  }

  const href = current.cta_href;
  const label = pickLocale(current, "cta_label", locale);
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{pickLocale(current, "title", locale)}</DialogTitle>
          <DialogDescription className="whitespace-pre-line">
            {pickLocale(current, "body", locale)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>
            {tr("Fermer", "إغلاق")}
          </Button>
          {href && label && (
            <Button asChild onClick={close}>
              <a href={href}>{label}</a>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
