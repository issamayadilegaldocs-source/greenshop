import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

export type B2bAccountRow = {
  id: string;
  company_name: string;
  tax_id?: string | null;
  contact_name: string;
  email: string;
  status: string;
  discount_pct: number;
  credit_limit_tnd: number;
  credit_used_tnd: number;
  payment_terms_days: number;
};

type OverrideRow = {
  id: string;
  b2b_account_id: string;
  variant_id: string;
  custom_price_tnd: number;
  product_variants?: { sku: string; price: number; products?: { name_fr: string } | null } | null;
};

export function B2bPriceGridPanel({ account }: { account: B2bAccountRow }) {
  const { locale, tr } = useI18n();
  const qc = useQueryClient();
  const [discountPct, setDiscountPct] = useState(String(account.discount_pct ?? 0));
  const [creditLimit, setCreditLimit] = useState(String(account.credit_limit_tnd ?? 0));
  const [termsDays, setTermsDays] = useState(String(account.payment_terms_days ?? 30));
  const [variantId, setVariantId] = useState("");
  const [customPrice, setCustomPrice] = useState("");

  const variantsQ = useQuery({
    queryKey: ["admin", "b2b-variants-list"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_variants")
        .select("id, sku, price, products(name_fr)")
        .eq("is_active", true)
        .order("sku", { ascending: true })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Array<{
        id: string;
        sku: string;
        price: number;
        products?: { name_fr: string } | null;
      }>;
    },
  });

  const overridesQ = useQuery({
    queryKey: ["admin", "b2b-overrides", account.id],
    queryFn: async (): Promise<OverrideRow[]> => {
      const { data, error } = await sb
        .from("b2b_price_overrides")
        .select(
          "id, b2b_account_id, variant_id, custom_price_tnd, product_variants(sku, price, products(name_fr))",
        )
        .eq("b2b_account_id", account.id);
      if (error) throw error;
      return (data ?? []) as OverrideRow[];
    },
  });

  const saveTermsMut = useMutation({
    mutationFn: async () => {
      const { error } = await sb
        .from("b2b_accounts")
        .update({
          discount_pct: Number(discountPct) || 0,
          credit_limit_tnd: Number(creditLimit) || 0,
          payment_terms_days: Math.max(0, Number(termsDays) || 30),
        })
        .eq("id", account.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Conditions B2B enregistrées", "تم حفظ شروط الحساب"));
      void qc.invalidateQueries({ queryKey: ["admin", "ref-b2b"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const addOverrideMut = useMutation({
    mutationFn: async () => {
      if (!variantId || !customPrice) throw new Error("missing");
      const { error } = await sb.from("b2b_price_overrides").upsert(
        {
          b2b_account_id: account.id,
          variant_id: variantId,
          custom_price_tnd: Number(customPrice),
        },
        { onConflict: "b2b_account_id,variant_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setVariantId("");
      setCustomPrice("");
      toast.success(tr("Tarif négocié ajouté", "تمت إضافة السعر الخاص"));
      void qc.invalidateQueries({ queryKey: ["admin", "b2b-overrides", account.id] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delOverrideMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sb.from("b2b_price_overrides").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "b2b-overrides", account.id] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3 text-xs">
      <div className="grid gap-2 sm:grid-cols-4">
        <div>
          <Label className="text-[11px]">{tr("Remise globale (%)", "نسبة الخصم (%)")}</Label>
          <Input
            type="number"
            min={0}
            max={80}
            step="0.5"
            className="h-8 text-xs"
            value={discountPct}
            onChange={(e) => setDiscountPct(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-[11px]">{tr("Plafond crédit (DT)", "سقف الائتمان (د.ت)")}</Label>
          <Input
            type="number"
            min={0}
            step="10"
            className="h-8 text-xs"
            value={creditLimit}
            onChange={(e) => setCreditLimit(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-[11px]">{tr("Délai paiement (j)", "أجل الدفع (أيام)")}</Label>
          <Input
            type="number"
            min={0}
            max={180}
            className="h-8 text-xs"
            value={termsDays}
            onChange={(e) => setTermsDays(e.target.value)}
          />
        </div>
        <div className="flex items-end">
          <Button
            size="sm"
            variant="outline"
            className="h-8 w-full"
            disabled={saveTermsMut.isPending}
            onClick={() => saveTermsMut.mutate()}
          >
            {tr("Enregistrer conditions", "حفظ الشروط")}
          </Button>
        </div>
      </div>

      <div className="border-t pt-2.5">
        <p className="mb-2 font-semibold">
          {tr("Grille de prix négociés par produit", "جدول الأسعار التفاوضية للمنتجات")}
        </p>
        <div className="flex flex-wrap gap-2">
          <select
            className="h-8 min-w-48 flex-1 rounded-md border bg-background px-2 text-xs"
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
          >
            <option value="">{tr("Choisir une variante…", "اختر منتجاً…")}</option>
            {(variantsQ.data ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.products?.name_fr ?? v.sku} · {v.sku} ({formatTND(Number(v.price), locale)})
              </option>
            ))}
          </select>
          <Input
            type="number"
            min={0.001}
            step="0.001"
            placeholder={tr("Prix pro (DT)", "السعر الخاص (د.ت)")}
            className="h-8 w-32 text-xs"
            value={customPrice}
            onChange={(e) => setCustomPrice(e.target.value)}
          />
          <Button
            size="sm"
            className="h-8 gap-1"
            disabled={!variantId || !customPrice || addOverrideMut.isPending}
            onClick={() => addOverrideMut.mutate()}
          >
            <Plus className="h-3.5 w-3.5" />
            {tr("Ajouter", "إضافة")}
          </Button>
        </div>

        {(overridesQ.data ?? []).length > 0 && (
          <div className="mt-2 divide-y rounded-md border bg-background">
            {(overridesQ.data ?? []).map((ov) => (
              <div key={ov.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="truncate font-medium">
                  {ov.product_variants?.products?.name_fr ??
                    ov.product_variants?.sku ??
                    ov.variant_id}
                </span>
                <div className="flex items-center gap-2">
                  {ov.product_variants?.price != null && (
                    <span className="text-muted-foreground line-through">
                      {formatTND(Number(ov.product_variants.price), locale)}
                    </span>
                  )}
                  <span className="font-semibold text-[#154734]">
                    {formatTND(Number(ov.custom_price_tnd), locale)}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    onClick={() => delOverrideMut.mutate(ov.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
