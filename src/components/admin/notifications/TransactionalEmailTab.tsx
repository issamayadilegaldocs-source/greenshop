import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Eye, Loader2, Mail, Save, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getEmailProviderStatus,
  saveEmailProviderConfig,
  sendTestEmailAction,
} from "@/lib/email/email.functions";
import {
  buildAbandonedCartEmail,
  buildInvoiceEmail,
  buildOrderConfirmationEmail,
} from "@/lib/email/templates";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function TransactionalEmailTab() {
  const { tr } = useI18n();
  const qc = useQueryClient();

  const statusQ = useQuery({
    queryKey: ["admin", "email-provider-status"],
    queryFn: () => getEmailProviderStatus(),
  });

  const [provider, setProvider] = useState<"resend" | "brevo" | "none">("resend");
  const [apiKey, setApiKey] = useState("");
  const [fromEmail, setFromEmail] = useState("commandes@maisonnoura.tn");
  const [fromName, setFromName] = useState("Maison Noura");
  const [autoConf, setAutoConf] = useState(true);
  const [autoInv, setAutoInv] = useState(true);
  const [autoCart, setAutoCart] = useState(true);
  const [synced, setSynced] = useState(false);

  const [testTo, setTestTo] = useState("");
  const [previewKind, setPreviewKind] = useState<"confirmation" | "invoice" | "abandoned_cart">(
    "confirmation",
  );

  if (statusQ.data && !synced) {
    setProvider(statusQ.data.provider === "none" ? "resend" : statusQ.data.provider);
    setFromEmail(statusQ.data.fromEmail);
    setFromName(statusQ.data.fromName);
    setAutoConf(statusQ.data.autoOrderConfirmation);
    setAutoInv(statusQ.data.autoInvoiceOnShip);
    setAutoCart(statusQ.data.autoAbandonedCart);
    setSynced(true);
  }

  const saveMut = useMutation({
    mutationFn: () =>
      saveEmailProviderConfig({
        data: {
          provider,
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          fromEmail,
          fromName,
          autoOrderConfirmation: autoConf,
          autoInvoiceOnShip: autoInv,
          autoAbandonedCart: autoCart,
        },
      }),
    onSuccess: () => {
      setApiKey("");
      toast.success(tr("Configuration e-mail enregistrée", "تم حفظ إعدادات البريد"));
      qc.invalidateQueries({ queryKey: ["admin", "email-provider-status"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const testMut = useMutation({
    mutationFn: () =>
      sendTestEmailAction({
        data: { to: testTo.trim(), kind: previewKind },
      }),
    onSuccess: (res) => {
      if (res.sent) {
        toast.success(
          tr(
            `E-mail test envoyé à ${res.to} via ${res.provider} !`,
            `تم إرسال بريد الاختبار إلى ${res.to}`,
          ),
        );
      } else {
        toast.info(res.reason);
      }
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const sampleOrder = {
    storeName: fromName || "Maison Noura",
    siteUrl: "https://greenshop-drab.vercel.app",
    supportPhone: "+216 70 000 021",
    orderReference: "MN-2026-0104",
    customerName: "Amira Ben Ali",
    city: "Tunis",
    address: "Les Berges du Lac 2",
    items: [
      {
        name: "Casque sans fil Aura ANC",
        variantLabel: "Noir mat",
        qty: 1,
        unitPriceTnd: 219,
        lineTotalTnd: 219,
      },
    ],
    subtotalTnd: 219,
    discountTnd: 0,
    deliveryFeeTnd: 8,
    totalTnd: 227,
    vatRatePct: 19,
    stampDutyTnd: 1,
  };

  const previewHtml =
    previewKind === "abandoned_cart"
      ? buildAbandonedCartEmail({
          storeName: fromName || "Maison Noura",
          siteUrl: "https://greenshop-drab.vercel.app",
          customerName: "Amira",
          itemsSummary: "Casque sans fil Aura ANC",
          cartTotalTnd: 219,
          promoCode: "RETOUR10",
        }).html
      : previewKind === "invoice"
        ? buildInvoiceEmail(sampleOrder).html
        : buildOrderConfirmationEmail(sampleOrder).html;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Provider Config */}
      <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">
              {tr(
                "E-mails Transactionnels (Resend / Brevo)",
                "البريد الإلكتروني التلقائي (Resend / Brevo)",
              )}
            </h3>
          </div>
          {statusQ.data?.isConfigured ? (
            <Badge className="gap-1 bg-emerald-600 text-white">
              <CheckCircle2 className="h-3 w-3" />
              {statusQ.data.provider.toUpperCase()} ({statusQ.data.source})
            </Badge>
          ) : (
            <Badge variant="outline">{tr("Mode aperçu (clé API à ajouter)", "وضع المعاينة")}</Badge>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {tr(
            "Connectez Resend ou Brevo (ou ajoutez RESEND_API_KEY / BREVO_API_KEY dans Vercel) pour envoyer automatiquement les confirmations de commande, factures TTC et relances de paniers abandonnés.",
            "قم بربط Resend أو Brevo لإرسال تأكيدات الطلب والفواتير وتذكير السلات المتروكة تلقائياً.",
          )}
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">{tr("Fournisseur", "المزود")}</Label>
            <Select
              value={provider}
              onValueChange={(v) => setProvider(v as "resend" | "brevo" | "none")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="resend">Resend (Recommandé)</SelectItem>
                <SelectItem value="brevo">Brevo (ex-Sendinblue)</SelectItem>
                <SelectItem value="none">{tr("Désactivé", "معطل")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{tr("Clé API secrète", "مفتاح API السري")}</Label>
            <Input
              type="password"
              dir="ltr"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={provider === "resend" ? "re_..." : "xkeysib-..."}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">{tr("Nom expéditeur", "اسم المرسل")}</Label>
            <Input value={fromName} onChange={(e) => setFromName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{tr("E-mail expéditeur", "بريد المرسل")}</Label>
            <Input dir="ltr" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2.5 rounded-xl border bg-muted/30 p-3 text-sm">
          <div className="flex items-center justify-between">
            <span>{tr("Confirmation automatique de commande", "تأكيد الطلب تلقائياً")}</span>
            <Switch checked={autoConf} onCheckedChange={setAutoConf} />
          </div>
          <div className="flex items-center justify-between">
            <span>{tr("Envoi automatique de la facture TTC", "إرسال الفاتورة تلقائياً")}</span>
            <Switch checked={autoInv} onCheckedChange={setAutoInv} />
          </div>
          <div className="flex items-center justify-between">
            <span>
              {tr("Relance paniers abandonnés (+24h Cron)", "تذكير السلات المتروكة (+24 ساعة)")}
            </span>
            <Switch checked={autoCart} onCheckedChange={setAutoCart} />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            {saveMut.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {tr("Enregistrer la configuration", "حفظ الإعدادات")}
          </Button>
        </div>

        {/* Send Test Email */}
        <div className="space-y-2 border-t pt-4">
          <Label className="text-xs font-semibold">
            {tr("Tester l'envoi d'un e-mail réel", "اختبار إرسال بريد إلكتروني")}
          </Label>
          <div className="flex gap-2">
            <Input
              type="email"
              dir="ltr"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="votre@email.tn"
            />
            <Button
              variant="outline"
              disabled={!testTo.trim() || testMut.isPending}
              onClick={() => testMut.mutate()}
            >
              {testMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {tr("Tester", "اختبار")}
            </Button>
          </div>
        </div>
      </div>

      {/* Live HTML Preview */}
      <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Eye className="h-4 w-4 text-primary" />
            {tr("Aperçu des modèles HTML (TND)", "معاينة قوالب البريد HTML")}
          </div>
          <Select
            value={previewKind}
            onValueChange={(v) =>
              setPreviewKind(v as "confirmation" | "invoice" | "abandoned_cart")
            }
          >
            <SelectTrigger className="h-8 w-52 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="confirmation">
                {tr("Confirmation commande", "تأكيد الطلب")}
              </SelectItem>
              <SelectItem value="invoice">
                {tr("Facture TTC Tunisie", "فاتورة تونسية TTC")}
              </SelectItem>
              <SelectItem value="abandoned_cart">
                {tr("Relance panier abandonné", "سلة متروكة")}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <iframe
          title="Aperçu e-mail"
          srcDoc={previewHtml}
          sandbox=""
          className="h-[440px] w-full rounded-xl border bg-white"
        />
      </div>
    </div>
  );
}
