import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  PlugZap,
  Plus,
  Save,
  Send,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  dispatchOrderViaCarrierApi,
  getCarrierApiSettings,
  saveCarrierApiSettings,
  type CarrierApiConfigSummary,
} from "@/lib/ops/carrier.functions";
import {
  findCarrierPreset,
  TUNISIAN_CARRIER_PRESETS,
  type CarrierMode,
} from "@/lib/ops/carrier-adapters";
import { createDeliveryProvider } from "@/lib/ops/ops-api";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type DispatchOrderOption = {
  id: string;
  reference: string;
  customer_name: string;
  city: string;
  total: number;
  status: string;
};

export function CarrierApiDispatchDialog({
  open,
  onOpenChange,
  orders,
  defaultOrderId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orders: DispatchOrderOption[];
  defaultOrderId?: string | undefined;
}) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const cfgQ = useQuery({
    queryKey: ["ops", "carrier-api-settings"],
    enabled: open,
    queryFn: () => getCarrierApiSettings(),
  });

  const [orderId, setOrderId] = useState(defaultOrderId ?? "");
  const [providerId, setProviderId] = useState("");
  const [autoShip, setAutoShip] = useState(true);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{
    trackingNumber: string;
    mode: CarrierMode;
    labelUrl: string | null;
    trackingUrl: string | null;
    message: string;
  } | null>(null);

  const effectiveOrderId = defaultOrderId || orderId || orders[0]?.id || "";
  const providers = (cfgQ.data ?? []).filter((p) => p.is_active);
  const effectiveProviderId = providerId || providers[0]?.id || "";
  const selectedProvider = providers.find((p) => p.id === effectiveProviderId);

  const dispatchMut = useMutation({
    mutationFn: () =>
      dispatchOrderViaCarrierApi({
        data: {
          orderId: effectiveOrderId,
          providerId: effectiveProviderId,
          autoMarkShipped: autoShip,
          note: note.trim() || undefined,
        },
      }),
    onSuccess: (res) => {
      setResult(res);
      toast.success(res.message);
      qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] });
      qc.invalidateQueries({ queryKey: ["ops", "carrier-webhook-logs"] });
      qc.invalidateQueries({ queryKey: ["ops", "orders-for-dispatch"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "order", effectiveOrderId] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          setResult(null);
          setNote("");
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PlugZap className="h-5 w-5 text-primary" />
            {tr("Expédier via API Transporteur Tunisie", "إرسال عبر API شركة التوصيل")}
          </DialogTitle>
        </DialogHeader>

        {result ? (
          <div className="space-y-4 py-3 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <div>
              <Badge variant={result.mode === "live" ? "default" : "secondary"} className="mb-2">
                {result.mode === "live"
                  ? tr("API LIVE", "API مباشر")
                  : tr("MODE SANDBOX (TEST)", "وضع تجريبي Sandbox")}
              </Badge>
              <p className="font-mono text-lg font-bold">{result.trackingNumber}</p>
              <p className="mt-1 text-xs text-muted-foreground">{result.message}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(result.trackingNumber);
                  toast.success(tr("Code-barres copié !", "تم نسخ رمز التتبع!"));
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                {tr("Copier tracking", "نسخ الرمز")}
              </Button>
              {result.labelUrl && (
                <Button asChild size="sm">
                  <a href={result.labelUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" />
                    {tr("Bordereau PDF officiel", "بوليصة PDF الرسمية")}
                  </a>
                </Button>
              )}
              {result.trackingUrl && (
                <Button asChild size="sm" variant="outline">
                  <a href={result.trackingUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" />
                    {tr("Suivi transporteur", "تتبع الناقل")}
                  </a>
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {!defaultOrderId && (
              <div className="space-y-1.5">
                <Label>{tr("Commande à expédier", "الطلبية")}</Label>
                <Select value={effectiveOrderId} onValueChange={setOrderId}>
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Choisir une commande", "اختر طلبية")} />
                  </SelectTrigger>
                  <SelectContent>
                    {orders.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.reference} — {o.customer_name} ({o.city}) · {formatTND(Number(o.total))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{tr("Transporteur tunisien", "شركة التوصيل")}</Label>
              <Select value={effectiveProviderId} onValueChange={setProviderId}>
                <SelectTrigger>
                  <SelectValue placeholder={tr("Choisir un transporteur", "اختر شركة التوصيل")} />
                </SelectTrigger>
                <SelectContent>
                  {providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.mode === "live" ? "API Live" : "Sandbox"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedProvider && (
                <p className="text-xs text-muted-foreground">
                  {selectedProvider.mode === "live"
                    ? tr(
                        `Connecté en Live sur ${selectedProvider.api_base_url}`,
                        `متصل مباشرة بـ ${selectedProvider.api_base_url}`,
                      )
                    : tr(
                        "Aucune clé API marchand configurée : le colis sera créé en mode Sandbox réaliste (code-barres + suivi simulable). Ajoutez votre clé dans l'onglet « Connecteurs API TN » dès que vous avez votre contrat.",
                        "لا يوجد مفتاح API حالياً: سيتم إنشاء الطرد في وضع Sandbox التجريبي لتجربة كامل المسار.",
                      )}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>{tr("Note / Instructions colis (facultatif)", "ملاحظات (اختياري)")}</Label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr(
                  "Fragile, appeler avant livraison…",
                  "قابل للكسر، الاتصال قبل التوصيل…",
                )}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border bg-muted/30 p-3 text-xs">
              <span>
                {tr(
                  "Passer automatiquement la commande en « Expédiée »",
                  "تحويل الطلبية تلقائياً إلى «مشحونة»",
                )}
              </span>
              <Switch checked={autoShip} onCheckedChange={setAutoShip} />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {result ? tr("Fermer", "إغلاق") : tr("Annuler", "إلغاء")}
          </Button>
          {!result && (
            <Button
              disabled={dispatchMut.isPending || !effectiveOrderId || !effectiveProviderId}
              onClick={() => dispatchMut.mutate()}
            >
              {dispatchMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {tr("Créer le colis via API", "إرسال الطرد عبر API")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CarrierApiConfigList() {
  const { tr } = useI18n();
  const qc = useQueryClient();

  const cfgQ = useQuery({
    queryKey: ["ops", "carrier-api-settings"],
    queryFn: () => getCarrierApiSettings(),
  });

  const addPresetMut = useMutation({
    mutationFn: (code: string) => {
      const preset = findCarrierPreset(code);
      if (!preset) throw new Error("Transporteur introuvable");
      return createDeliveryProvider({
        code: preset.code,
        name: preset.name,
        adapter_type: "api",
        default_fee_tnd: preset.defaultFeeTnd,
        cod_commission_pct: 1,
        return_fee_tnd: 5,
        api_base_url: preset.defaultBaseUrl,
      });
    },
    onSuccess: () => {
      toast.success(tr("Transporteur ajouté et prêt pour l'API !", "تمت إضافة شركة التوصيل!"));
      qc.invalidateQueries({ queryKey: ["ops", "carrier-api-settings"] });
      qc.invalidateQueries({ queryKey: ["ops", "delivery-providers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const existingCodes = new Set((cfgQ.data ?? []).map((c) => c.code.toLowerCase()));
  const missingPresets = TUNISIAN_CARRIER_PRESETS.filter((p) => !existingCodes.has(p.code));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-primary-soft/50 p-4 text-xs">
        <p className="font-semibold text-foreground">
          {tr(
            "Communication bidirectionnelle prête pour les transporteurs tunisiens (Sandbox & Live)",
            "التواصل المباشر جاهز مع شركات التوصيل التونسية (تجريبي ومباشر)",
          )}
        </p>
        <p className="mt-1 text-muted-foreground">
          {tr(
            "Sans clé API marchand, vous pouvez déjà tester l'envoi de colis et la synchronisation de suivi en mode Sandbox. Dès que votre transporteur (First Delivery, Aramex, Navex, Droppex, JAX, Best Delivery, Intigo) vous donne votre token API, collez-le ci-dessous et passez en mode Live.",
            "بدون مفتاح API، يمكنك اختبار إرسال الطرود وتتبعها في وضع Sandbox. وعند الحصول على مفتاح API من شركة التوصيل، أضفه هنا وانتقل إلى الوضع المباشر Live.",
          )}
        </p>
      </div>

      {missingPresets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            {tr("Ajouter en 1 clic :", "إضافة سريعة:")}
          </span>
          {missingPresets.map((p) => (
            <Button
              key={p.code}
              size="sm"
              variant="outline"
              disabled={addPresetMut.isPending}
              onClick={() => addPresetMut.mutate(p.code)}
            >
              <Plus className="h-3.5 w-3.5" />
              {p.name}
            </Button>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {(cfgQ.data ?? []).map((item) => (
          <CarrierApiCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}

function CarrierApiCard({ item }: { item: CarrierApiConfigSummary }) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const preset = findCarrierPreset(item.code);

  const [mode, setMode] = useState<CarrierMode>(item.mode);
  const [baseUrl, setBaseUrl] = useState(item.api_base_url);
  const [token, setToken] = useState("");
  const [webhookSecret, setWebhookSecret] = useState(item.webhook_secret);
  const [trackingTpl, setTrackingTpl] = useState(item.tracking_url_template);
  const [accountNum, setAccountNum] = useState(item.account_number);
  const [username, setUsername] = useState(item.username);

  const saveMut = useMutation({
    mutationFn: () =>
      saveCarrierApiSettings({
        data: {
          id: item.id,
          adapter_type: "api",
          api_base_url: baseUrl,
          webhook_secret: webhookSecret,
          mode,
          ...(token.trim() ? { api_token: token.trim() } : {}),
          account_number: accountNum,
          username,
          tracking_url_template: trackingTpl,
        },
      }),
    onSuccess: () => {
      setToken("");
      toast.success(tr(`API ${item.name} enregistrée !`, `تم حفظ إعدادات ${item.name}!`));
      qc.invalidateQueries({ queryKey: ["ops", "carrier-api-settings"] });
      qc.invalidateQueries({ queryKey: ["ops", "delivery-providers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const isAramex = item.code.toLowerCase().includes("aramex");

  return (
    <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-primary" />
          <div>
            <p className="font-semibold">{item.name}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{item.code}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant={item.mode === "live" ? "default" : "secondary"}>
            {item.mode === "live" ? "LIVE API" : "SANDBOX"}
          </Badge>
          {item.has_api_token && (
            <Badge variant="outline" className="gap-1 font-mono text-[10px]">
              <KeyRound className="h-3 w-3" /> {item.api_token_hint}
            </Badge>
          )}
        </div>
      </div>

      {preset && <p className="text-[11px] text-muted-foreground">{preset.docsNote}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">{tr("Mode d'exécution", "وضع التشغيل")}</Label>
          <Select value={mode} onValueChange={(v) => setMode(v as CarrierMode)}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sandbox">
                {tr("Sandbox / Test (sans clé API)", "تجريبي Sandbox")}
              </SelectItem>
              <SelectItem value="live">
                {tr("Live Production (API réelle)", "مباشر Live")}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">
            {preset?.authHint || tr("Clé / Token API", "مفتاح API")}
          </Label>
          <Input
            type="password"
            dir="ltr"
            className="h-9 text-xs"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={
              item.has_api_token ? "•••••••• (inchangé si vide)" : "Coller votre clé API"
            }
          />
        </div>
      </div>

      {isAramex && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Aramex AccountNumber</Label>
            <Input
              dir="ltr"
              className="h-9 text-xs"
              value={accountNum}
              onChange={(e) => setAccountNum(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Aramex UserName</Label>
            <Input
              dir="ltr"
              className="h-9 text-xs"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
        </div>
      )}

      <div className="space-y-1">
        <Label className="text-xs">{tr("URL de base API", "رابط API")}</Label>
        <Input
          dir="ltr"
          className="h-9 font-mono text-xs"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">{tr("Lien suivi client ({tracking})", "رابط التتبع")}</Label>
          <Input
            dir="ltr"
            className="h-9 font-mono text-xs"
            value={trackingTpl}
            onChange={(e) => setTrackingTpl(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Secret Webhook (`x-carrier-secret`)</Label>
          <Input
            dir="ltr"
            className="h-9 font-mono text-xs"
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
            placeholder="secret-webhook-tn"
          />
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <Button size="sm" disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
          {saveMut.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {tr("Enregistrer API", "حفظ الإعدادات")}
        </Button>
      </div>
    </div>
  );
}
