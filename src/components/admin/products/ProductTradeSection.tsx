import { useQuery } from "@tanstack/react-query";
import { Calculator, Globe2, Ship, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fetchExchangeRates, latestRateMap } from "@/lib/erp/erp-api";
import { fetchStoreVatRate, type TradeProfileForm } from "@/lib/erp/trade-api";
import {
  computeTradeCost,
  marginFromPrice,
  TRADE_TYPES,
  VAT_PRESETS,
  type CostAssumptions,
  type TradeType,
} from "@/lib/erp/trade-costing";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ICONS: Record<TradeType, typeof Ship> = { LOCAL: Store, IMPORT: Ship, EXPORT: Globe2 };
const n = (v: string) => {
  const x = Number(v.replace(",", "."));
  return Number.isFinite(x) ? x : 0;
};

function NumField({
  label,
  hint,
  value,
  onChange,
  step = "0.001",
  disabled,
  suffix,
}: {
  label: string;
  hint?: string;
  value: number | string;
  onChange: (v: string) => void;
  step?: string;
  disabled?: boolean;
  suffix?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <div className="relative">
        <Input
          type="number"
          min={0}
          step={step}
          inputMode="decimal"
          disabled={disabled}
          value={value === 0 ? "" : value}
          placeholder="0"
          onChange={(e) => onChange(e.target.value)}
          className={suffix ? "pe-12" : undefined}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Trade regime (local / import / export), customs data and the cost-price simulator of a product.
 * Controlled by the product form, saved with it.
 */
export function ProductTradeSection({
  value,
  onChange,
  currentPriceTtc,
  onApplyCost,
  onApplyPrice,
}: {
  value: TradeProfileForm;
  onChange: (v: TradeProfileForm) => void;
  /** Current selling price incl. VAT of the product (first variant), to show the real margin. */
  currentPriceTtc: number | null;
  onApplyCost: (unitCostTnd: number) => void;
  onApplyPrice: (priceTtc: number) => void;
}) {
  const { tr, locale } = useI18n();
  const vatQ = useQuery({
    queryKey: ["admin", "store-vat"],
    queryFn: fetchStoreVatRate,
    staleTime: 300_000,
  });
  const fxQ = useQuery({
    queryKey: ["erp", "exchange-rates"],
    queryFn: fetchExchangeRates,
    staleTime: 300_000,
    retry: false,
  });
  const rateMap = latestRateMap(fxQ.data ?? []);
  const storeVat = vatQ.data ?? 19;
  const vat = value.vat_rate_pct.trim() === "" ? storeVat : n(value.vat_rate_pct);
  const t = value.trade_type;
  const a = value.assumptions;

  const set = (patch: Partial<TradeProfileForm>) => onChange({ ...value, ...patch });
  const setA = (patch: Partial<CostAssumptions>) => set({ assumptions: { ...a, ...patch } });

  const r = computeTradeCost(t, a, {
    customs_duty_pct: n(value.customs_duty_pct),
    consumption_tax_pct: n(value.consumption_tax_pct),
    vat_rate_pct: vat,
  });
  const realMargin =
    currentPriceTtc != null
      ? marginFromPrice(currentPriceTtc, r.sale_vat_pct, r.unit_cost_tnd)
      : null;
  const money = (x: number) => formatTND(x, locale);
  const typeInfo = TRADE_TYPES.find((x) => x.value === t)!;

  const row = (label: string, amount: number, strong = false) => (
    <div className={cn("flex justify-between gap-3", strong && "font-semibold")}>
      <span className={strong ? undefined : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums">{money(amount)}</span>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* 1. Regime */}
      <div className="grid gap-2 sm:grid-cols-3">
        {TRADE_TYPES.map((tt) => {
          const Icon = ICONS[tt.value];
          const active = tt.value === t;
          return (
            <button
              key={tt.value}
              type="button"
              onClick={() => set({ trade_type: tt.value })}
              aria-pressed={active}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-sm transition-colors",
                active ? "border-primary bg-primary-soft/60 font-semibold" : "hover:bg-muted/60",
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              />
              {tr(tt.fr, tt.ar)}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{tr(typeInfo.hintFr, typeInfo.hintAr)}</p>

      {/* 2. Customs & tax data */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {t !== "LOCAL" && (
          <div className="space-y-1.5">
            <Label className="text-xs">
              {tr("Code SH / NGP (douane)", "رمز النظام المنسق (الديوانة)")}
            </Label>
            <Input
              dir="ltr"
              inputMode="numeric"
              maxLength={20}
              value={value.hs_code}
              onChange={(e) => set({ hs_code: e.target.value })}
              placeholder="8516.71.00"
            />
            <p className="text-[11px] text-muted-foreground">
              {tr("4 à 12 chiffres, points et espaces acceptés.", "من 4 إلى 12 رقماً.")}
            </p>
          </div>
        )}
        {t === "IMPORT" && (
          <div className="space-y-1.5">
            <Label className="text-xs">{tr("Pays d'origine", "بلد المنشأ")}</Label>
            <Input
              maxLength={80}
              value={value.origin_country}
              onChange={(e) => set({ origin_country: e.target.value })}
              placeholder={tr("Chine", "الصين")}
            />
          </div>
        )}
        {t === "EXPORT" && (
          <div className="space-y-1.5">
            <Label className="text-xs">{tr("Pays de destination", "بلد الوجهة")}</Label>
            <Input
              maxLength={80}
              value={value.destination_country}
              onChange={(e) => set({ destination_country: e.target.value })}
              placeholder={tr("France, Libye…", "فرنسا، ليبيا…")}
            />
          </div>
        )}
        {t === "IMPORT" && (
          <>
            <NumField
              label={tr("Droit de douane (DD)", "المعلوم الديواني")}
              hint={tr("Taux du tarif douanier pour ce code SH.", "نسبة التعريفة الديوانية.")}
              suffix="%"
              step="0.01"
              value={value.customs_duty_pct}
              onChange={(v) => set({ customs_duty_pct: v })}
            />
            <NumField
              label={tr("Droit de consommation (DC)", "معلوم الاستهلاك")}
              hint={tr("Seulement si le produit y est soumis.", "فقط إذا كان المنتج خاضعاً له.")}
              suffix="%"
              step="0.01"
              value={value.consumption_tax_pct}
              onChange={(v) => set({ consumption_tax_pct: v })}
            />
          </>
        )}
        <div className="space-y-1.5">
          <Label className="text-xs">{tr("TVA du produit", "الأداء على القيمة المضافة")}</Label>
          <Select
            value={value.vat_rate_pct.trim() === "" ? "store" : String(n(value.vat_rate_pct))}
            onValueChange={(v) => set({ vat_rate_pct: v === "store" ? "" : v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="store">
                {tr(`Taux de la boutique (${storeVat} %)`, `نسبة المتجر (${storeVat} %)`)}
              </SelectItem>
              {VAT_PRESETS.map((p) => (
                <SelectItem key={p} value={String(p)}>
                  {p} %
                </SelectItem>
              ))}
              {value.vat_rate_pct.trim() !== "" &&
                !VAT_PRESETS.includes(n(value.vat_rate_pct) as (typeof VAT_PRESETS)[number]) && (
                  <SelectItem value={String(n(value.vat_rate_pct))}>
                    {n(value.vat_rate_pct)} %
                  </SelectItem>
                )}
            </SelectContent>
          </Select>
          {t === "EXPORT" && (
            <p className="text-[11px] text-muted-foreground">
              {tr(
                "La vente export est calculée à 0 % (exonération).",
                "البيع للتصدير محتسب بـ 0 %.",
              )}
            </p>
          )}
        </div>
      </div>

      {/* 3. Cost simulator */}
      <div className="rounded-xl border bg-muted/30 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Calculator className="h-4 w-4 text-primary" />
          <p className="text-sm font-semibold">
            {tr("Simulateur de coût de revient", "محاكي سعر التكلفة")}
          </p>
          <Badge variant="outline" className="ms-auto text-[10px]">
            {tr("par unité", "للوحدة")}
          </Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <NumField
            label={
              t === "IMPORT"
                ? tr("Prix fournisseur (FOB)", "سعر المزوّد (FOB)")
                : tr("Prix d'achat HT", "سعر الشراء دون ضريبة")
            }
            value={a.supplier_unit_price}
            onChange={(v) => setA({ supplier_unit_price: n(v) })}
            suffix={a.currency}
          />
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs">{tr("Devise", "العملة")}</Label>
              <Select
                value={a.currency}
                onValueChange={(c) =>
                  setA({
                    currency: c as CostAssumptions["currency"],
                    exchange_rate: rateMap[c as CostAssumptions["currency"]] ?? 1,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["TND", "USD", "EUR", "CNY"] as const).map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <NumField
              label={tr("Taux → TND", "سعر الصرف")}
              step="0.0001"
              disabled={a.currency === "TND"}
              value={a.currency === "TND" ? 1 : a.exchange_rate}
              onChange={(v) => setA({ exchange_rate: n(v) })}
            />
          </div>
          <NumField
            label={
              t === "LOCAL"
                ? tr("Transport jusqu'au dépôt", "النقل إلى المستودع")
                : tr("Fret international", "الشحن الدولي")
            }
            value={a.freight_unit_tnd}
            onChange={(v) => setA({ freight_unit_tnd: n(v) })}
            suffix="TND"
          />
          {t !== "LOCAL" && (
            <NumField
              label={tr("Assurance", "التأمين")}
              hint={tr("% de la valeur d'achat", "% من قيمة الشراء")}
              step="0.01"
              value={a.insurance_pct}
              onChange={(v) => setA({ insurance_pct: n(v) })}
              suffix="%"
            />
          )}
          <NumField
            label={
              t === "IMPORT"
                ? tr("Transitaire, port, banque", "العبور، الميناء، البنك")
                : t === "EXPORT"
                  ? tr("Transit export, documents", "عبور التصدير، الوثائق")
                  : tr("Autres frais", "مصاريف أخرى")
            }
            value={a.other_fees_unit_tnd}
            onChange={(v) => setA({ other_fees_unit_tnd: n(v) })}
            suffix="TND"
          />
          <NumField
            label={tr("Marge visée", "الهامش المستهدف")}
            hint={tr("Sur le prix de vente HT", "على سعر البيع دون ضريبة")}
            step="0.1"
            value={a.target_margin_pct}
            onChange={(v) => setA({ target_margin_pct: n(v) })}
            suffix="%"
          />
          {t === "EXPORT" && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">{tr("Devise de vente", "عملة البيع")}</Label>
                <Select
                  value={a.export_currency}
                  onValueChange={(c) =>
                    setA({
                      export_currency: c as CostAssumptions["export_currency"],
                      export_rate: rateMap[c as CostAssumptions["export_currency"]] ?? 1,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["EUR", "USD", "TND"] as const).map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <NumField
                label={tr("Taux → TND", "سعر الصرف")}
                step="0.0001"
                disabled={a.export_currency === "TND"}
                value={a.export_currency === "TND" ? 1 : a.export_rate}
                onChange={(v) => setA({ export_rate: n(v) })}
              />
            </div>
          )}
          {t === "IMPORT" && (
            <div className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 sm:col-span-2 lg:col-span-1">
              <div>
                <Label className="text-xs">
                  {tr("TVA import récupérable", "أداء الاستيراد قابل للاسترجاع")}
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  {tr(
                    "Société assujettie : la TVA n'entre pas dans le coût.",
                    "لا يدخل في التكلفة.",
                  )}
                </p>
              </div>
              <Switch
                checked={a.vat_recoverable}
                onCheckedChange={(c) => setA({ vat_recoverable: c })}
              />
            </div>
          )}
        </div>

        {/* Breakdown */}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-1 rounded-lg border bg-background p-3 text-sm">
            {row(tr("Achat converti", "الشراء بالدينار"), r.purchase_tnd)}
            {r.freight_tnd > 0 && row(tr("Fret / transport", "الشحن / النقل"), r.freight_tnd)}
            {r.insurance_tnd > 0 && row(tr("Assurance", "التأمين"), r.insurance_tnd)}
            {t === "IMPORT" && (
              <>
                {row(tr("Valeur en douane (CIF)", "القيمة الديوانية (CIF)"), r.cif_tnd, true)}
                {row(
                  `${tr("Droit de douane", "المعلوم الديواني")} (${n(value.customs_duty_pct)} %)`,
                  r.customs_duty_tnd,
                )}
                {r.consumption_tax_tnd > 0 &&
                  row(
                    `${tr("Droit de consommation", "معلوم الاستهلاك")} (${n(value.consumption_tax_pct)} %)`,
                    r.consumption_tax_tnd,
                  )}
                {row(
                  `${tr("TVA import", "أداء الاستيراد")} (${vat} %)${a.vat_recoverable ? tr(" — récupérable", " — قابل للاسترجاع") : ""}`,
                  r.import_vat_tnd,
                )}
              </>
            )}
            {r.other_fees_tnd > 0 && row(tr("Autres frais", "مصاريف أخرى"), r.other_fees_tnd)}
            <div className="my-1 border-t" />
            {row(tr("Coût de revient unitaire", "سعر التكلفة للوحدة"), r.unit_cost_tnd, true)}
            <p className="text-xs text-muted-foreground">
              {tr("Charges ajoutées :", "المصاريف المضافة:")} {money(r.charges_tnd)} (+
              {r.charges_pct} %)
            </p>
          </div>
          <div className="space-y-2 rounded-lg border bg-background p-3 text-sm">
            <p className="font-semibold">{tr("Prix conseillé", "السعر المقترح")}</p>
            {r.suggested_price_ht == null ? (
              <p className="text-xs text-muted-foreground">
                {tr(
                  "Saisissez un prix d'achat pour obtenir un prix conseillé.",
                  "أدخل سعر الشراء.",
                )}
              </p>
            ) : (
              <>
                {row(tr("Prix de vente HT", "سعر البيع دون ضريبة"), r.suggested_price_ht)}
                {row(
                  `${tr("Prix de vente TTC", "سعر البيع مع الضريبة")} (${tr("TVA", "أداء")} ${r.sale_vat_pct} %)`,
                  r.suggested_price_ttc ?? 0,
                  true,
                )}
                {r.suggested_price_export != null && (
                  <div className="flex justify-between gap-3 font-semibold">
                    <span>{tr("Prix export", "سعر التصدير")}</span>
                    <span className="tabular-nums">
                      {r.suggested_price_export.toFixed(2)} {a.export_currency}
                    </span>
                  </div>
                )}
              </>
            )}
            {realMargin != null && r.unit_cost_tnd > 0 && (
              <p
                className={cn(
                  "text-xs",
                  realMargin < a.target_margin_pct
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-muted-foreground",
                )}
              >
                {tr("Marge réelle au prix actuel", "الهامش الفعلي بالسعر الحالي")} (
                {money(currentPriceTtc ?? 0)}) : {realMargin} %
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={r.unit_cost_tnd <= 0}
                onClick={() => onApplyCost(r.unit_cost_tnd)}
              >
                {tr("Utiliser comme prix d'achat", "استعمال كسعر شراء")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={r.suggested_price_ttc == null}
                onClick={() => r.suggested_price_ttc != null && onApplyPrice(r.suggested_price_ttc)}
              >
                {tr("Appliquer le prix conseillé", "تطبيق السعر المقترح")}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {tr(
                "Estimation. Le coût réel est recalculé à l'arrivage (Admin → Imports) avec les frais réels.",
                "تقدير. تُحتسب التكلفة الفعلية عند وصول الشحنة.",
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
