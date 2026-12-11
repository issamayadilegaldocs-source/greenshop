import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Building2, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { useAdminConfirm } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchCatalogVariantsForPo } from "@/lib/erp/erp-api";
import {
  createWarehouseTransfer,
  deleteWarehouse,
  fetchWarehouses,
  fetchWarehouseTransfers,
  saveWarehouse,
} from "@/lib/ops/warehouse-pos-api";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/warehouses")({
  head: () => ({
    meta: [
      { title: "Entrepôts & Click & Collect — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WarehousesPage,
});

function WarehousesPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [whOpen, setWhOpen] = useState(false);
  const [whForm, setWhForm] = useState({
    id: "",
    code: "",
    name_fr: "",
    name_ar: "",
    city: "Tunis",
    address: "",
    phone: "",
    allow_click_collect: true,
    is_active: true,
  });

  const [trFrom, setTrFrom] = useState("");
  const [trTo, setTrTo] = useState("");
  const [trVariant, setTrVariant] = useState("");
  const [trQty, setTrQty] = useState("5");
  const [trNote, setTrNote] = useState("");

  const warehousesQ = useQuery({ queryKey: ["ops", "warehouses"], queryFn: fetchWarehouses });
  const transfersQ = useQuery({
    queryKey: ["ops", "warehouse-transfers"],
    queryFn: fetchWarehouseTransfers,
  });
  const variantsQ = useQuery({
    queryKey: ["erp", "variants-for-po"],
    queryFn: fetchCatalogVariantsForPo,
  });

  const saveWhM = useMutation({
    mutationFn: () =>
      saveWarehouse({
        ...(whForm.id ? { id: whForm.id } : {}),
        code: whForm.code || `WH-${whForm.city.slice(0, 4).toUpperCase()}`,
        name_fr: whForm.name_fr,
        name_ar: whForm.name_ar || whForm.name_fr,
        city: whForm.city,
        address: whForm.address,
        phone: whForm.phone,
        allow_click_collect: whForm.allow_click_collect,
        is_active: whForm.is_active,
      }),
    onSuccess: () => {
      setWhOpen(false);
      toast.success(tr("Entrepôt / Point de retrait enregistré", "تم حفظ المستودع"));
      qc.invalidateQueries({ queryKey: ["ops", "warehouses"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delWhM = useMutation({
    mutationFn: deleteWarehouse,
    onSuccess: () => {
      toast.success(tr("Entrepôt supprimé", "تم حذف المستودع"));
      qc.invalidateQueries({ queryKey: ["ops", "warehouses"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const transferM = useMutation({
    mutationFn: () => {
      const v = variantsQ.data?.find((x) => x.id === trVariant);
      if (!v || !trFrom || !trTo || trFrom === trTo) {
        throw new Error(
          tr("Sélectionnez deux dépôts différents et un SKU.", "اختر مستودعين مختلفين ومنتجاً."),
        );
      }
      return createWarehouseTransfer({
        from_warehouse_id: trFrom,
        to_warehouse_id: trTo,
        variant_id: v.id,
        sku: v.sku,
        product_name: v.products?.name_fr ?? v.sku,
        quantity: Number(trQty || 1),
        note: trNote,
      });
    },
    onSuccess: () => {
      setTrNote("");
      toast.success(tr("Transfert inter-dépôts enregistré", "تم تسجيل التحويل بين المستودعات"));
      qc.invalidateQueries({ queryKey: ["ops", "warehouse-transfers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const whMap = new Map((warehousesQ.data ?? []).map((w) => [w.id, w.name_fr]));

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Building2}
        title={tr("Multi-Entrepôts & Click & Collect", "المستودعات ونقاط السحب")}
        description={tr(
          "Gérez vos dépôts, vos showrooms Click & Collect gratuits (affichés à la caisse) et vos transferts de stock.",
          "إدارة المستودعات ونقاط السحب المجانية والتحويلات بين الفروع.",
        )}
        actions={
          <Button
            onClick={() => {
              setWhForm({
                id: "",
                code: "",
                name_fr: "",
                name_ar: "",
                city: "Tunis",
                address: "",
                phone: "",
                allow_click_collect: true,
                is_active: true,
              });
              setWhOpen(true);
            }}
          >
            <Plus /> {tr("Nouveau dépôt / showroom", "مستودع جديد")}
          </Button>
        }
      />

      <Tabs defaultValue="warehouses" className="space-y-5">
        <TabsList>
          <TabsTrigger value="warehouses">
            {tr("Entrepôts & Retrait", "المستودعات")} ({warehousesQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="transfers">
            <ArrowRightLeft className="me-1.5 h-4 w-4" />
            {tr("Transferts inter-dépôts", "التحويلات")} ({transfersQ.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="warehouses">
          {warehousesQ.error ? (
            <ErrorState error={warehousesQ.error} onRetry={() => warehousesQ.refetch()} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(warehousesQ.data ?? []).map((w) => (
                <Card key={w.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">
                          {locale === "ar" ? w.name_ar : w.name_fr}
                        </CardTitle>
                        <CardDescription className="font-mono text-xs">
                          {w.code} · {w.city}
                        </CardDescription>
                      </div>
                      <div className="flex gap-1">
                        {w.allow_click_collect && (
                          <Badge variant="default" className="text-[10px]">
                            Click & Collect
                          </Badge>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={() => {
                            setWhForm({
                              id: w.id,
                              code: w.code,
                              name_fr: w.name_fr,
                              name_ar: w.name_ar,
                              city: w.city,
                              address: w.address,
                              phone: w.phone ?? "",
                              allow_click_collect: w.allow_click_collect,
                              is_active: w.is_active,
                            });
                            setWhOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {!w.is_default && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive"
                            onClick={() =>
                              confirm({
                                title: tr(
                                  `Supprimer l'entrepôt « ${w.name_fr} » ?`,
                                  `حذف المستودع « ${w.name_fr} »؟`,
                                ),
                                confirmLabel: tr("Supprimer", "حذف"),
                                destructive: true,
                                onConfirm: () => delWhM.mutate(w.id),
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground space-y-1">
                    <p>{w.address || "—"}</p>
                    {w.phone && <p dir="ltr">{w.phone}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="transfers" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {tr("Nouveau transfert inter-dépôts", "تحويل مخزون جديد")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3 md:grid-cols-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  transferM.mutate();
                }}
              >
                <Select value={trFrom} onValueChange={setTrFrom}>
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Dépôt source", "من مستودع")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(warehousesQ.data ?? []).map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name_fr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={trTo} onValueChange={setTrTo}>
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Dépôt destination", "إلى مستودع")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(warehousesQ.data ?? []).map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name_fr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={trVariant} onValueChange={setTrVariant}>
                  <SelectTrigger>
                    <SelectValue placeholder="SKU / Produit" />
                  </SelectTrigger>
                  <SelectContent>
                    {(variantsQ.data ?? []).map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.products?.name_fr ?? v.sku} ({v.sku})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  min="1"
                  value={trQty}
                  onChange={(e) => setTrQty(e.target.value)}
                  placeholder="Qté"
                />
                <Button type="submit" disabled={transferM.isPending}>
                  {tr("Transférer", "تحويل")}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            {!(transfersQ.data ?? []).length ? (
              <EmptyState
                icon={ArrowRightLeft}
                title={tr("Aucun transfert enregistré", "لا توجد تحويلات بعد")}
              />
            ) : (
              <table className="w-full text-xs">
                <thead className="border-b bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Date</th>
                    <th className="px-4 py-2.5 text-start">Produit / SKU</th>
                    <th className="px-4 py-2.5 text-start">Trajet</th>
                    <th className="px-4 py-2.5 text-end">Qté</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(transfersQ.data ?? []).map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {formatDate(t.created_at, locale, true)}
                      </td>
                      <td className="px-4 py-2.5 font-medium">
                        {t.product_name} ({t.sku})
                      </td>
                      <td className="px-4 py-2.5">
                        {whMap.get(t.from_warehouse_id ?? "") ?? "—"} →{" "}
                        {whMap.get(t.to_warehouse_id ?? "") ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-end font-bold">{t.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={whOpen} onOpenChange={setWhOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {whForm.id
                ? tr("Modifier dépôt", "تعديل المستودع")
                : tr("Nouveau dépôt / Click & Collect", "مستودع جديد")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Code *</Label>
              <Input
                value={whForm.code}
                onChange={(e) => setWhForm({ ...whForm, code: e.target.value.toUpperCase() })}
                placeholder="SH-SFAX"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Ville *", "المدينة *")}</Label>
              <Input
                value={whForm.city}
                onChange={(e) => setWhForm({ ...whForm, city: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Nom FR *", "الاسم بالفرنسية *")}</Label>
              <Input
                value={whForm.name_fr}
                onChange={(e) => setWhForm({ ...whForm, name_fr: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Adresse", "العنوان")}</Label>
              <Input
                value={whForm.address}
                onChange={(e) => setWhForm({ ...whForm, address: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Téléphone", "الهاتف")}</Label>
              <Input
                dir="ltr"
                value={whForm.phone}
                onChange={(e) => setWhForm({ ...whForm, phone: e.target.value })}
              />
            </div>
            <label className="flex items-center justify-between rounded-lg border p-3 text-xs sm:col-span-2">
              <span>
                {tr(
                  "Autoriser le retrait client Click & Collect (gratuit)",
                  "تفعيل السحب المجاني من المتجر",
                )}
              </span>
              <Switch
                checked={whForm.allow_click_collect}
                onCheckedChange={(v) => setWhForm({ ...whForm, allow_click_collect: v })}
              />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWhOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={saveWhM.isPending || !whForm.name_fr.trim()}
              onClick={() => saveWhM.mutate()}
            >
              {saveWhM.isPending && <Loader2 className="animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
