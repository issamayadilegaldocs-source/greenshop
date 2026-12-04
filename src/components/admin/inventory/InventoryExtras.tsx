import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ClipboardList, Layers, Loader2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ErrorState } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/hooks/use-auth";
import { fetchAllRows } from "@/lib/fetch-all";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type BatchRow = {
  id: string;
  batch_code: string;
  origin_type: "IMPORT" | "LOCAL" | "UNASSIGNED";
  quantity_initial: number;
  quantity_remaining: number;
  unit_landed_cost_tnd: number;
  received_at: string;
  suppliers?: { name: string } | null;
  product_variants?: {
    sku: string;
    products?: { name_fr: string; name_ar?: string | null } | null;
  } | null;
};

export function StockBatchesTab() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [originFilter, setOriginFilter] = useState<"ALL" | "IMPORT" | "LOCAL" | "UNASSIGNED">(
    "ALL",
  );
  const [onlyRemaining, setOnlyRemaining] = useState(true);
  const [assigning, setAssigning] = useState<BatchRow | null>(null);
  const [assignOrigin, setAssignOrigin] = useState<"LOCAL" | "IMPORT">("LOCAL");
  const [assignCost, setAssignCost] = useState("");

  const assignM = useMutation({
    mutationFn: async () => {
      const cost = assignCost.trim() === "" ? null : Number(assignCost.replace(",", "."));
      const { error } = await db.rpc("assign_batch_origin", {
        _batch_id: assigning!.id,
        _origin_type: assignOrigin,
        _unit_cost: cost,
        _supplier_id: null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Origine du lot enregistrée", "تم تحديد مصدر الدفعة"));
      setAssigning(null);
      qc.invalidateQueries({ queryKey: ["admin", "stock-batches"] });
      qc.invalidateQueries({ queryKey: ["admin", "finances", "origin-summary"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const q = useQuery({
    queryKey: ["admin", "stock-batches", originFilter, onlyRemaining],
    queryFn: async () => {
      let query = db
        .from("stock_batches")
        .select(
          "id, batch_code, origin_type, quantity_initial, quantity_remaining, unit_landed_cost_tnd, received_at, suppliers(name), product_variants(sku, products(name_fr, name_ar))",
        )
        .order("received_at", { ascending: false })
        .limit(200);
      if (originFilter !== "ALL") query = query.eq("origin_type", originFilter);
      if (onlyRemaining) query = query.gt("quantity_remaining", 0);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []) as BatchRow[];
    },
  });

  if (q.isError) return <ErrorState error={q.error} />;

  const rows = q.data ?? [];
  const totalValue = rows.reduce(
    (s, r) => s + Number(r.quantity_remaining) * Number(r.unit_landed_cost_tnd),
    0,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Select
            value={originFilter}
            onValueChange={(v) => setOriginFilter(v as typeof originFilter)}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{tr("Toutes origines", "كل المصادر")}</SelectItem>
              <SelectItem value="IMPORT">IMPORT</SelectItem>
              <SelectItem value="LOCAL">LOCAL</SelectItem>
              <SelectItem value="UNASSIGNED">{tr("À affecter", "غير محدد")}</SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant={onlyRemaining ? "default" : "outline"}
            onClick={() => setOnlyRemaining((v) => !v)}
          >
            {onlyRemaining
              ? tr("Lots actifs (>0)", "الدفعات النشطة")
              : tr("Tous les lots", "كل الدفعات")}
          </Button>
        </div>
        <div className="text-sm font-medium">
          {tr("Valeur stock filtrée :", "قيمة المخزون :")} {formatTND(totalValue, locale)}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={tr("Aucun lot enregistré", "لا توجد دفعات")}
          description={tr(
            "Les lots sont créés automatiquement lors des réceptions Import ou Achats Locaux.",
            "يتم إنشاء الدفعات تلقائياً عند الاستلام.",
          )}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                <th className="px-4 py-2.5 text-start">{tr("Lot", "الدفعة")}</th>
                <th className="px-4 py-2.5 text-start">{tr("Origine", "المصدر")}</th>
                <th className="px-4 py-2.5 text-start">{tr("Produit / SKU", "المنتج / SKU")}</th>
                <th className="px-4 py-2.5 text-start">{tr("Fournisseur", "المورد")}</th>
                <th className="px-4 py-2.5 text-end">{tr("Reçu", "المستلم")}</th>
                <th className="px-4 py-2.5 text-end">{tr("Restant", "المتبقي")}</th>
                <th className="px-4 py-2.5 text-end">{tr("Coût unitaire", "تكلفة الوحدة")}</th>
                <th className="px-4 py-2.5 text-end">{tr("Date", "التاريخ")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{b.batch_code}</td>
                  <td className="px-4 py-2.5">
                    {b.origin_type === "UNASSIGNED" ? (
                      <Badge variant="outline" className="border-amber-400 text-amber-700">
                        {tr("À affecter", "غير محدد")}
                      </Badge>
                    ) : (
                      <Badge variant={b.origin_type === "IMPORT" ? "default" : "secondary"}>
                        {b.origin_type}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium">
                      {locale === "ar"
                        ? (b.product_variants?.products?.name_ar ??
                          b.product_variants?.products?.name_fr ??
                          "—")
                        : (b.product_variants?.products?.name_fr ?? "—")}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {b.product_variants?.sku}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{b.suppliers?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-end tabular-nums">{b.quantity_initial}</td>
                  <td className="px-4 py-2.5 text-end font-semibold tabular-nums">
                    {b.quantity_remaining}
                  </td>
                  <td className="px-4 py-2.5 text-end tabular-nums">
                    {formatTND(Number(b.unit_landed_cost_tnd), locale)}
                  </td>
                  <td className="px-4 py-2.5 text-end text-xs text-muted-foreground">
                    {formatDate(b.received_at, locale)}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    {b.origin_type === "UNASSIGNED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAssigning(b);
                          setAssignOrigin("LOCAL");
                          setAssignCost(String(b.unit_landed_cost_tnd ?? ""));
                        }}
                      >
                        {tr("Affecter", "تحديد")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!assigning} onOpenChange={(o) => !o && setAssigning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Affecter l'origine du lot", "تحديد مصدر الدفعة")}</DialogTitle>
            <DialogDescription>
              {assigning?.batch_code} ·{" "}
              {tr(
                "Définitif. Les ventes déjà faites sur ce lot changent d'origine, pas de coût.",
                "نهائي. المبيعات السابقة تأخذ المصدر دون تغيير التكلفة.",
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{tr("Origine", "المصدر")}</Label>
              <Select
                value={assignOrigin}
                onValueChange={(v) => setAssignOrigin(v as typeof assignOrigin)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOCAL">{tr("Achat local", "شراء محلي")}</SelectItem>
                  <SelectItem value="IMPORT">{tr("Importation", "استيراد")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-cost">
                {tr("Coût unitaire réel (TND)", "التكلفة الفعلية")}
              </Label>
              <Input
                id="assign-cost"
                inputMode="decimal"
                value={assignCost}
                onChange={(e) => setAssignCost(e.target.value.replace(/[^\d.,]/g, ""))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssigning(null)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button disabled={assignM.isPending} onClick={() => assignM.mutate()}>
              {assignM.isPending && <Loader2 className="animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type CountRow = {
  id: string;
  reference: string;
  count_type: "full" | "cycle";
  status: "draft" | "validated";
  notes: string | null;
  created_at: string;
  validated_at: string | null;
};

type CountLineRow = {
  id: string;
  variant_id: string;
  expected_qty: number;
  counted_qty: number | null;
  variance_qty: number | null;
  reason: string | null;
  applied: boolean;
  product_variants?: { sku: string; products?: { name_fr: string } | null } | null;
};

export function PhysicalInventoryTab() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [selectedCountId, setSelectedCountId] = useState<string>("");
  const [countType, setCountType] = useState<"cycle" | "full">("cycle");

  const countsQ = useQuery({
    queryKey: ["admin", "inventory-counts"],
    queryFn: async () => {
      const { data, error } = await db
        .from("inventory_counts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return (data ?? []) as CountRow[];
    },
  });

  const activeCount =
    (countsQ.data ?? []).find((c) => c.id === selectedCountId) ?? (countsQ.data ?? [])[0] ?? null;

  const linesQ = useQuery({
    queryKey: ["admin", "inventory-count-lines", activeCount?.id],
    enabled: !!activeCount?.id,
    queryFn: async () => {
      const { data, error } = await db
        .from("inventory_count_lines")
        .select("*, product_variants(sku, products(name_fr))")
        .eq("count_id", activeCount!.id)
        .order("id");
      if (error) throw new Error(error.message);
      return (data ?? []) as CountLineRow[];
    },
  });

  // Blind count: theoretical quantity and variance appear to an approver once everything is counted.
  const { can, isAdmin } = useAuth();
  const lines = linesQ.data ?? [];
  const allCounted = lines.length > 0 && lines.every((l) => l.counted_qty !== null);
  const reveal =
    activeCount?.status === "validated" || (allCounted && (isAdmin || can("inventory.approve")));

  const createCountMut = useMutation({
    mutationFn: async () => {
      const ref = `INV-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${Math.floor(100 + Math.random() * 900)}`;
      const { data: cnt, error } = await db
        .from("inventory_counts")
        .insert({ reference: ref, count_type: countType })
        .select()
        .single();
      if (error) throw new Error(error.message);

      const page = (from: number, to: number) =>
        db.from("inventory").select("variant_id, available").order("variant_id").range(from, to);
      // A cycle count takes the variants counted longest ago.
      const { data: invRows, error: invErr } =
        countType === "full"
          ? await fetchAllRows(page)
          : await db.rpc("next_cycle_count_variants", { _limit: 40 });
      if (invErr) throw new Error((invErr as { message: string }).message);

      if ((invRows ?? []).length > 0) {
        const lines = (invRows as { variant_id: string; available: number }[]).map((r) => ({
          count_id: cnt.id,
          variant_id: r.variant_id,
          expected_qty: r.available,
        }));
        const { error: lErr } = await db.from("inventory_count_lines").insert(lines);
        if (lErr) throw new Error(lErr.message);
      }
      return cnt.id as string;
    },
    onSuccess: (id) => {
      setSelectedCountId(id);
      qc.invalidateQueries({ queryKey: ["admin", "inventory-counts"] });
      toast.success(tr("Feuille de comptage créée", "تم إنشاء جرد المخزون"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const updateLineMut = useMutation({
    mutationFn: async (patch: { id: string; counted_qty?: number | null; reason?: string }) => {
      const updates: Record<string, unknown> = {};
      if (patch.counted_qty !== undefined) updates["counted_qty"] = patch.counted_qty;
      if (patch.reason !== undefined) updates["reason"] = patch.reason;
      const { error } = await db.from("inventory_count_lines").update(updates).eq("id", patch.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "inventory-count-lines"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const validateMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("validate_inventory_count", { _count_id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "inventory-counts"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory-count-lines"] });
      qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
      toast.success(tr("Inventaire validé et écarts appliqués", "تم اعتماد الجرد وتطبيق الفروقات"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              {tr("Feuilles d'inventaire physique", "جرد المخزون الفعلي")}
            </CardTitle>
            <CardDescription>
              {tr(
                "Comptage tournant ou complet avec motif obligatoire sur chaque écart.",
                "جرد دوري أو شامل مع تبرير إلزامي لكل فرق.",
              )}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select value={countType} onValueChange={(v) => setCountType(v as "cycle" | "full")}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cycle">{tr("Tournant", "دوري")}</SelectItem>
                <SelectItem value="full">{tr("Complet", "شامل")}</SelectItem>
              </SelectContent>
            </Select>
            <Button
              size="sm"
              onClick={() => createCountMut.mutate()}
              disabled={createCountMut.isPending}
            >
              {createCountMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {tr("Nouveau comptage", "جرد جديد")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!activeCount ? (
            <EmptyState
              icon={ClipboardList}
              title={tr("Aucun inventaire", "لا يوجد جرد")}
              description={tr(
                "Créez une feuille de comptage pour comparer le stock physique.",
                "أنشئ ورقة جرد لمطابقة المخزون الفعلي.",
              )}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Select value={activeCount.id} onValueChange={setSelectedCountId}>
                    <SelectTrigger className="w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(countsQ.data ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.reference} ({c.status === "validated" ? "Validé" : "Brouillon"})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Badge variant={activeCount.status === "validated" ? "default" : "secondary"}>
                    {activeCount.status === "validated"
                      ? tr("Validé", "معتمد")
                      : tr("Brouillon", "مسودة")}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(activeCount.created_at, locale)}
                  </span>
                </div>
                {activeCount.status === "draft" && (
                  <Button
                    size="sm"
                    onClick={() => validateMut.mutate(activeCount.id)}
                    disabled={validateMut.isPending || !allCounted}
                  >
                    <CheckCircle2 className="me-1.5 h-4 w-4" />
                    {tr("Valider les écarts", "اعتماد الفروقات")}
                  </Button>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <th className="px-3 py-2 text-start">{tr("Produit / SKU", "المنتج")}</th>
                      {reveal && (
                        <th className="px-3 py-2 text-end">{tr("Théorique", "النظري")}</th>
                      )}
                      <th className="px-3 py-2 text-end">{tr("Compté", "المعدود")}</th>
                      {reveal && <th className="px-3 py-2 text-end">{tr("Écart", "الفرق")}</th>}
                      <th className="px-3 py-2 text-start">
                        {tr("Motif obligatoire si écart", "السبب")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(linesQ.data ?? []).map((l) => (
                      <tr key={l.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium">
                            {l.product_variants?.products?.name_fr ?? "—"}
                          </div>
                          <div className="font-mono text-xs text-muted-foreground">
                            {l.product_variants?.sku}
                          </div>
                        </td>
                        {reveal && (
                          <td className="px-3 py-2 text-end tabular-nums">{l.expected_qty}</td>
                        )}
                        <td className="px-3 py-2 text-end">
                          <Input
                            type="number"
                            min={0}
                            disabled={activeCount.status === "validated"}
                            defaultValue={l.counted_qty ?? ""}
                            className="ms-auto h-8 w-20 text-end tabular-nums"
                            onBlur={(e) => {
                              const raw = e.target.value.trim();
                              const val =
                                raw === "" ? null : Math.max(0, Math.trunc(Number(raw)) || 0);
                              if (val !== l.counted_qty) {
                                updateLineMut.mutate({ id: l.id, counted_qty: val });
                              }
                            }}
                          />
                        </td>
                        {reveal && (
                          <td
                            className={`px-3 py-2 text-end font-semibold tabular-nums ${
                              !l.variance_qty
                                ? "text-muted-foreground"
                                : (l.variance_qty ?? 0) > 0
                                  ? "text-emerald-600"
                                  : "text-red-600"
                            }`}
                          >
                            {(l.variance_qty ?? 0) > 0 ? `+${l.variance_qty}` : l.variance_qty}
                          </td>
                        )}
                        <td className="px-3 py-2">
                          <Input
                            disabled={activeCount.status === "validated"}
                            defaultValue={l.reason ?? ""}
                            placeholder={
                              reveal && l.variance_qty ? tr("Motif requis…", "السبب مطلوب…") : "—"
                            }
                            className="h-8 text-xs"
                            onBlur={(e) => {
                              if (e.target.value !== (l.reason ?? "")) {
                                updateLineMut.mutate({ id: l.id, reason: e.target.value });
                              }
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
