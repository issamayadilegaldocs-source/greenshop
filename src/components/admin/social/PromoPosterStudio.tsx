import { useEffect, useRef, useState } from "react";
import { Download, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";

export function PromoPosterStudio({
  productName,
  priceTnd,
  promoPriceTnd,
  imageUrl,
}: {
  productName: string;
  priceTnd: number;
  promoPriceTnd: number | null;
  imageUrl: string | null;
}) {
  const { tr } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<"square" | "story">("square");
  const [headline, setHeadline] = useState(productName);
  const [badgeText, setBadgeText] = useState(
    promoPriceTnd && promoPriceTnd < priceTnd
      ? `-${Math.round(((priceTnd - promoPriceTnd) / priceTnd) * 100)}% PROMO`
      : "OFFRE TUNISIE",
  );
  const [ctaText, setCtaText] = useState("Livraison 24–48h · Paiement à la livraison");

  useEffect(() => {
    setHeadline(productName);
  }, [productName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 1080;
    const h = format === "story" ? 1920 : 1080;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = (img?: HTMLImageElement) => {
      // Premium emerald-gold gradient backdrop
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#052e2b");
      grad.addColorStop(0.6, "#0f5132");
      grad.addColorStop(1, "#061a18");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Brand header
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 40px system-ui, sans-serif";
      ctx.fillText("MAISON NOURA · TUNISIE", 64, 96);

      // Promo badge pill
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.roundRect(w - 370, 48, 306, 68, 34);
      ctx.fill();
      ctx.fillStyle = "#052e2b";
      ctx.font = "900 30px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(badgeText.slice(0, 18), w - 217, 92);
      ctx.textAlign = "left";

      // Product image card
      const imgBoxY = format === "story" ? 200 : 150;
      const imgBoxH = format === "story" ? 1050 : 560;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(64, imgBoxY, w - 128, imgBoxH, 36);
      ctx.fill();

      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(64, imgBoxY, w - 128, imgBoxH, 36);
        ctx.clip();
        const scale = Math.min((w - 128) / img.width, imgBoxH / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, 64 + (w - 128 - dw) / 2, imgBoxY + (imgBoxH - dh) / 2, dw, dh);
        ctx.restore();
      }

      // Title & Price footer
      const footY = imgBoxY + imgBoxH + 84;
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 52px system-ui, sans-serif";
      ctx.fillText(headline.slice(0, 34), 64, footY);

      const activePrice = promoPriceTnd && promoPriceTnd < priceTnd ? promoPriceTnd : priceTnd;
      ctx.fillStyle = "#fbbf24";
      ctx.font = "900 76px system-ui, sans-serif";
      ctx.fillText(`${activePrice.toFixed(3)} DT`, 64, footY + 96);

      if (promoPriceTnd && promoPriceTnd < priceTnd) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 40px system-ui, sans-serif";
        const oldStr = `${priceTnd.toFixed(3)} DT`;
        ctx.fillText(oldStr, 520, footY + 90);
        const m = ctx.measureText(oldStr);
        ctx.strokeStyle = "#f87171";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(516, footY + 78);
        ctx.lineTo(524 + m.width, footY + 78);
        ctx.stroke();
      }

      // CTA bar
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.roundRect(64, footY + 132, w - 128, 76, 20);
      ctx.fill();
      ctx.fillStyle = "#ecfdf5";
      ctx.font = "600 32px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ctaText.slice(0, 56), w / 2, footY + 180);
      ctx.textAlign = "left";
    };

    if (imageUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => draw(img);
      img.onerror = () => draw();
      img.src = imageUrl;
    } else {
      draw();
    }
  }, [format, headline, badgeText, ctaText, priceTnd, promoPriceTnd, imageUrl]);

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `affiche-${format}-${Date.now()}.png`;
      a.click();
      toast.success(tr("Affiche PNG HD téléchargée !", "تم تحميل التصميم بجودة عالية!"));
    } catch {
      toast.error(tr("Export bloqué par l'image distante.", "تعذر تصدير الصورة."));
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-primary" />
          <div>
            <h3 className="font-semibold">
              {tr(
                "Générateur d'Affiches Promo & Stories (PNG HD)",
                "منشئ بوسترات العروض والستوريز",
              )}
            </h3>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Prêt pour Instagram, Facebook & WhatsApp Status — prix TND, badge promo et logo.",
                "جاهز للنشر على إنستغرام وفيسبوك وواتساب بالدينار التونسي.",
              )}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={downloadPng}>
          <Download className="h-4 w-4" /> {tr("Télécharger PNG HD", "تحميل PNG")}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">{tr("Format", "المقاس")}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as "square" | "story")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="square">Post Carré 1:1 (1080×1080)</SelectItem>
                  <SelectItem value="story">Story / Reel 9:16 (1080×1920)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{tr("Badge Promo", "شارة العرض")}</Label>
              <Input value={badgeText} onChange={(e) => setBadgeText(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{tr("Titre affiché", "العنوان")}</Label>
            <Input value={headline} onChange={(e) => setHeadline(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{tr("Bandeau bas (CTA)", "الشريط السفلي")}</Label>
            <Input value={ctaText} onChange={(e) => setCtaText(e.target.value)} />
          </div>
        </div>

        <div className="flex justify-center rounded-xl border bg-muted/30 p-3">
          <canvas
            ref={canvasRef}
            className={
              format === "story" ? "h-80 w-auto rounded-lg shadow" : "h-64 w-64 rounded-lg shadow"
            }
          />
        </div>
      </div>
    </div>
  );
}
