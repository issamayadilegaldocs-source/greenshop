import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, Package, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
const tbl = (name: string) => sb.from(name);

export function BundlesAndGiftsPanel() {
  const { locale, tr } = useI18n();
  const qc = useQueryClient();

  const [bNameFr, setBNameFr] = useState("");
  const [bNameAr, setBNameAr] = useState("");
  const [bPrice, setBPrice] = useState("");
  const [bCompare, setBCompare] = useState("");
  const [bProdIds, setBProdIds] = useState<string[]>([]);

  const [gNameFr, setGNameFr] = useState("");
  const [gNameAr, setGNameAr] = useState("");
  const [gMinOrder, setGMinOrder] = useState("150");
  const [gVariantId, setGVariantId] = useState("");
  const [gMaxRed, setGMaxRed] = useState("");

  const productsQ = useQuery({
    queryKey: ["admin", "bg-products"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select("id, name_fr, price")
        .eq("status", "published")
        .order("name_fr")
        .limit(150);
      return data ?? [];
    },
  });

  const variantsQ = useQuery({
    queryKey: ["admin", "bg-variants"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("product_variants")
        .select("id, sku, price, products(name_fr)")
        .eq("is_active", true)
        .order("sku")
        .limit(150);
      return (data ?? []) as Array<{
        id: string;
        sku: string;
        price: number;
        products?: { name_fr: string } | null;
      }>;
    },
  });

  const bundlesQ = useQuery({
    queryKey: ["admin", "product-bundles"],
    queryFn: async () => {
      const { data, error } = await tbl("product_bundles")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as Array<{
        id: string;
        name_fr: string;
        name_ar: string;
        product_ids: string[];
        bundle_price_tnd: number;
        compare_price_tnd: number;
        is_active: boolean;
      }>;
      const margins = await Promise.all(
        rows.map(async (b) => {
          const { data: m } = await sb.rpc("get_bundle_margin", { _bundle_id: b.id });
          return [
            b.id,
            m as { margin_tnd?: number; margin_pct?: number; cost_sum_tnd?: number } | null,
          ] as const;
        }),
      );
      return { rows, marginMap: new Map(margins) };
    },
  });

  const giftsQ = useQuery({
    queryKey: ["admin", "gift-rules"],
    queryFn: async () => {
      const { data, error } = await tbl("gift_rules")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as Array<{
        id: string;
        name_fr: string;
        name_ar: string;
        min_order_tnd: number;
        gift_variant_id: string;
        max_redemptions: number | null;
        redemptions_count: number;
        is_active: boolean;
      }>;
      const previews = await Promise.all(
        rows.map(async (g) => {
          const { data: p } = await sb.rpc("preview_gift_margin", { _gift_rule_id: g.id });
          return [
            g.id,
            p as {
              gift_cost_tnd?: number;
              cost_ratio_pct?: number;
              overlapping_active_promos?: number;
            } | null,
          ] as const;
        }),
      );
      return { rows, previewMap: new Map(previews) };
    },
  });

  const addBundleMut = useMutation({
    mutationFn: async () => {
      if (!bNameFr.trim() || bProdIds.length < 2) throw new Error("invalid_bundle");
      const { error } = await tbl("product_bundles").insert({
        name_fr: bNameFr.trim(),
        name_ar: (bNameAr || bNameFr).trim(),
        product_ids: bProdIds,
        bundle_price_tnd: Number(bPrice),
        compare_price_tnd: Math.max(Number(bCompare || bPrice), Number(bPrice)),
        is_active: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBNameFr("");
      setBNameAr("");
      setBPrice("");
      setBCompare("");
      setBProdIds([]);
      toast.success(tr("Pack créé", "تم إنشاء الباقة"));
      void qc.invalidateQueries({ queryKey: ["admin", "product-bundles"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delBundleMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await tbl("product_bundles").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "product-bundles"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const addGiftMut = useMutation({
    mutationFn: async () => {
      if (!gNameFr.trim() || !gVariantId) throw new Error("invalid_gift");
      const { error } = await tbl("gift_rules").insert({
        name_fr: gNameFr.trim(),
        name_ar: (gNameAr || gNameFr).trim(),
        min_order_tnd: Math.max(0, Number(gMinOrder) || 0),
        gift_variant_id: gVariantId,
        max_redemptions: gMaxRed ? Number(gMaxRed) : null,
        is_active: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setGNameFr("");
      setGNameAr("");
      setGVariantId("");
      setGMaxRed("");
      toast.success(tr("Règle cadeau créée", "تم إنشاء قاعدة الهدية"));
      void qc.invalidateQueries({ queryKey: ["admin", "gift-rules"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delGiftMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await tbl("gift_rules").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "gift-rules"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Packs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Package className="h-4 w-4 text-[#154734]" />
            {tr("Packs produits & marge", "الباقات والهامش")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label className="text-xs">{tr("Nom FR", "الاسم (فرنسية)")}</Label>
              <Input
                className="h-8 text-xs"
                value={bNameFr}
                onChange={(e) => setBNameFr(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{tr("Nom AR", "الاسم (عربية)")}</Label>
              <Input
                className="h-8 text-xs"
                value={bNameAr}
                onChange={(e) => setBNameAr(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{tr("Prix du pack (DT)", "سعر الباقة (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                className="h-8 text-xs"
                value={bPrice}
                onChange={(e) => setBPrice(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{tr("Prix barré (DT)", "السعر الأصلي (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                className="h-8 text-xs"
                value={bCompare}
                onChange={(e) => setBCompare(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label className="text-xs">
              {tr("Produits inclus (min. 2)", "المنتجات المشمولة (2 على الأقل)")}
            </Label>
            <div className="mt-1 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border p-2">
              {(productsQ.data ?? []).map((p) => {
                const selected = bProdIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setBProdIds((prev) =>
                        selected ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                      )
                    }
                    className={`rounded-full border px-2 py-0.5 text-[11px] ${
                      selected ? "border-[#154734] bg-[#154734] text-white" : "bg-background"
                    }`}
                  >
                    {p.name_fr}
                  </button>
                );
              })}
            </div>
          </div>
          <Button
            size="sm"
            disabled={!bNameFr.trim() || !bPrice || bProdIds.length < 2 || addBundleMut.isPending}
            onClick={() => addBundleMut.mutate()}
          >
            <Plus className="me-1 h-3.5 w-3.5" />
            {tr("Créer le pack", "إنشاء الباقة")}
          </Button>

          <div className="divide-y border-t pt-2">
            {(bundlesQ.data?.rows ?? []).map((b) => {
              const m = bundlesQ.data?.marginMap.get(b.id);
              const lowMargin = (m?.margin_pct ?? 100) < 15;
              return (
                <div key={b.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-semibold">{b.name_fr}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatTND(Number(b.bundle_price_tnd), locale)} · {b.product_ids.length}{" "}
                      {tr("articles", "منتجات")}
                      {m && (
                        <span
                          className={lowMargin ? " ms-2 font-semibold text-destructive" : " ms-2"}
                        >
                          · {tr("Marge :", "الهامش:")}{" "}
                          {formatTND(Number(m.margin_tnd ?? 0), locale)} ({m.margin_pct ?? 0}%)
                        </span>
                      )}
                    </p>
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => delBundleMut.mutate(b.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Cadeaux */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Gift className="h-4 w-4 text-[#154734]" />
            {tr("Règles cadeaux offerts", "قواعد الهدايا المجانية")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label className="text-xs">{tr("Libellé FR", "العنوان (فرنسية)")}</Label>
              <Input
                className="h-8 text-xs"
                value={gNameFr}
                onChange={(e) => setGNameFr(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{tr("Libellé AR", "العنوان (عربية)")}</Label>
              <Input
                className="h-8 text-xs"
                value={gNameAr}
                onChange={(e) => setGNameAr(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{tr("Panier min. (DT)", "الحد الأدنى (د.ت)")}</Label>
              <Input
                type="number"
                step="0.001"
                className="h-8 text-xs"
                value={gMinOrder}
                onChange={(e) => setGMinOrder(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{tr("Stock max cadeaux", "الحد الأقصى للهدايا")}</Label>
              <Input
                type="number"
                className="h-8 text-xs"
                placeholder={tr("Illimité", "غير محدود")}
                value={gMaxRed}
                onChange={(e) => setGMaxRed(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label className="text-xs">{tr("Produit offert", "المنتج المهدى")}</Label>
            <select
              className="mt-1 h-8 w-full rounded-md border bg-background px-2 text-xs"
              value={gVariantId}
              onChange={(e) => setGVariantId(e.target.value)}
            >
              <option value="">{tr("Choisir une variante…", "اختر منتجاً…")}</option>
              {(variantsQ.data ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.products?.name_fr ?? v.sku} · {v.sku}
                </option>
              ))}
            </select>
          </div>
          <Button
            size="sm"
            disabled={!gNameFr.trim() || !gVariantId || addGiftMut.isPending}
            onClick={() => addGiftMut.mutate()}
          >
            <Plus className="me-1 h-3.5 w-3.5" />
            {tr("Créer la règle cadeau", "إنشاء قاعدة الهدية")}
          </Button>

          <div className="divide-y border-t pt-2">
            {(giftsQ.data?.rows ?? []).map((g) => {
              const pr = giftsQ.data?.previewMap.get(g.id);
              return (
                <div key={g.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-semibold">{g.name_fr}</p>
                    <p className="text-xs text-muted-foreground">
                      {tr("Dès", "ابتداءً من")} {formatTND(Number(g.min_order_tnd), locale)} ·{" "}
                      {g.redemptions_count}
                      {g.max_redemptions ? `/${g.max_redemptions}` : ""} {tr("offerts", "ممنوحة")}
                      {pr && (
                        <span className="ms-2">
                          · {tr("Coût :", "التكلفة:")}{" "}
                          {formatTND(Number(pr.gift_cost_tnd ?? 0), locale)} (
                          {pr.cost_ratio_pct ?? 0}%)
                        </span>
                      )}
                    </p>
                    {(pr?.overlapping_active_promos ?? 0) > 0 && (
                      <Badge variant="outline" className="mt-1 text-[10px] text-amber-700">
                        {tr(
                          `${pr?.overlapping_active_promos} promo(s) active(s) simultanée(s)`,
                          `${pr?.overlapping_active_promos} عروض نشطة متزامنة`,
                        )}
                      </Badge>
                    )}
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => delGiftMut.mutate(g.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
