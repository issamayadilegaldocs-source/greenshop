import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/admin/AdminShell";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";

export type DeliveryZoneRow = {
  id: string;
  governorate: string;
  delegation: string | null;
  fee: number;
  express_surcharge_tnd?: number | null;
  eta_min_days: number | null;
  eta_max_days: number | null;
  free_threshold: number | null;
  is_active: boolean;
};

type Filter = { eq: (c: string, v: string) => Promise<{ error: { message: string } | null }> };
type Zones = {
  select: (c: string) => {
    order: (
      c: string,
      o: { ascending: boolean },
    ) => {
      order: (
        c: string,
        o: { ascending: boolean },
      ) => PromiseLike<{ data: DeliveryZoneRow[] | null; error: { message: string } | null }>;
    };
  };
  insert: (v: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
  update: (v: Record<string, unknown>) => Filter;
  delete: () => Filter;
};
// delivery_zones ships with migration 0048; regenerate types.ts (npm run db:types) to drop this cast.
const zones = () => (supabase as unknown as { from: (t: string) => Zones }).from("delivery_zones");

const num = (v: string): number | null => (v.trim() === "" ? null : Number(v));

export function DeliveryZonesPanel() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "delivery-zones"],
    queryFn: async () => {
      const { data, error } = await zones()
        .select("*")
        .order("governorate", { ascending: true })
        .order("delegation", { ascending: true });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "delivery-zones"] });

  const save = useMutation({
    mutationFn: async (p: { id: string; patch: Record<string, unknown> }) => {
      const { error } = await zones().update(p.patch).eq("id", p.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(tr("Zone enregistrée", "تم حفظ المنطقة"));
      void refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await zones().delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void refresh(),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const [form, setForm] = useState({
    governorate: "",
    delegation: "",
    fee: "7",
    express: "",
    free: "",
  });
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await zones().insert({
        governorate: form.governorate.trim(),
        delegation: form.delegation.trim() || null,
        fee: Number(form.fee),
        express_surcharge_tnd: num(form.express),
        free_threshold: num(form.free),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setForm({ governorate: "", delegation: "", fee: "7", express: "", free: "" });
      void refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (q.isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {tr(
          "Tarif, délai et seuil de gratuité par gouvernorat (et délégation). Le prix est calculé côté serveur; une ville sans zone utilise le tarif par défaut des paramètres.",
          "التعريفة والمدة وحد التوصيل المجاني لكل ولاية (ومعتمدية). يُحسب السعر على الخادم؛ المدينة بدون منطقة تستخدم التعريفة الافتراضية.",
        )}
      </p>

      <form
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="dz-gov">{tr("Gouvernorat", "الولاية")}</Label>
          <Input
            id="dz-gov"
            required
            minLength={2}
            maxLength={80}
            value={form.governorate}
            onChange={(e) => setForm((f) => ({ ...f, governorate: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="dz-del">{tr("Délégation (option)", "المعتمدية (اختياري)")}</Label>
          <Input
            id="dz-del"
            maxLength={80}
            value={form.delegation}
            onChange={(e) => setForm((f) => ({ ...f, delegation: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="dz-fee">{tr("Tarif (DT)", "التعريفة (د.ت)")}</Label>
          <Input
            id="dz-fee"
            type="number"
            min={0}
            step="0.001"
            required
            value={form.fee}
            onChange={(e) => setForm((f) => ({ ...f, fee: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="dz-express">{tr("Suppl. express (DT)", "إضافة السريع (د.ت)")}</Label>
          <Input
            id="dz-express"
            type="number"
            min={0}
            step="0.001"
            placeholder={tr("Défaut", "افتراضي")}
            value={form.express}
            onChange={(e) => setForm((f) => ({ ...f, express: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="dz-free">{tr("Gratuit dès (DT)", "مجاني من (د.ت)")}</Label>
          <Input
            id="dz-free"
            type="number"
            min={0}
            step="0.001"
            value={form.free}
            onChange={(e) => setForm((f) => ({ ...f, free: e.target.value }))}
          />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={add.isPending} className="w-full">
            {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            {tr("Ajouter", "إضافة")}
          </Button>
        </div>
      </form>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-start text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-2 text-start">{tr("Zone", "المنطقة")}</th>
              <th className="p-2 text-start">{tr("Tarif", "التعريفة")}</th>
              <th className="p-2 text-start">{tr("Suppl. express", "إضافة السريع")}</th>
              <th className="p-2 text-start">{tr("Gratuit dès", "مجاني من")}</th>
              <th className="p-2 text-start">{tr("Délai (j)", "المدة (أيام)")}</th>
              <th className="p-2 text-start">{tr("Active", "مفعلة")}</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {(q.data ?? []).map((z) => (
              <ZoneRow
                key={`${z.id}:${z.fee}:${z.express_surcharge_tnd}:${z.free_threshold}:${z.eta_min_days}:${z.eta_max_days}`}
                zone={z}
                onSave={(patch) => save.mutate({ id: z.id, patch })}
                onDelete={() => {
                  if (window.confirm(tr("Supprimer cette zone ?", "حذف هذه المنطقة؟")))
                    del.mutate(z.id);
                }}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ZoneRow({
  zone,
  onSave,
  onDelete,
}: {
  zone: DeliveryZoneRow;
  onSave: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const { tr } = useI18n();
  const [fee, setFee] = useState(String(zone.fee));
  const [express, setExpress] = useState(
    zone.express_surcharge_tnd == null ? "" : String(zone.express_surcharge_tnd),
  );
  const [free, setFree] = useState(zone.free_threshold == null ? "" : String(zone.free_threshold));
  const [min, setMin] = useState(zone.eta_min_days == null ? "" : String(zone.eta_min_days));
  const [max, setMax] = useState(zone.eta_max_days == null ? "" : String(zone.eta_max_days));
  const dirty =
    fee !== String(zone.fee) ||
    express !== (zone.express_surcharge_tnd == null ? "" : String(zone.express_surcharge_tnd)) ||
    free !== (zone.free_threshold == null ? "" : String(zone.free_threshold)) ||
    min !== (zone.eta_min_days == null ? "" : String(zone.eta_min_days)) ||
    max !== (zone.eta_max_days == null ? "" : String(zone.eta_max_days));
  return (
    <tr className="border-t">
      <td className="p-2 font-medium">
        {zone.governorate}
        {zone.delegation ? ` — ${zone.delegation}` : ""}
      </td>
      <td className="p-2">
        <Input
          aria-label={tr("Tarif", "التعريفة")}
          type="number"
          min={0}
          step="0.001"
          className="h-8 w-24"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
        />
      </td>
      <td className="p-2">
        <Input
          aria-label={tr("Suppl. express", "إضافة السريع")}
          type="number"
          min={0}
          step="0.001"
          placeholder={tr("Défaut", "افتراضي")}
          className="h-8 w-24"
          value={express}
          onChange={(e) => setExpress(e.target.value)}
        />
      </td>
      <td className="p-2">
        <Input
          aria-label={tr("Gratuit dès", "مجاني من")}
          type="number"
          min={0}
          step="0.001"
          className="h-8 w-28"
          value={free}
          onChange={(e) => setFree(e.target.value)}
        />
      </td>
      <td className="p-2">
        <div className="flex items-center gap-1">
          <Input
            aria-label="min"
            type="number"
            min={0}
            max={60}
            className="h-8 w-16"
            value={min}
            onChange={(e) => setMin(e.target.value)}
          />
          <span>–</span>
          <Input
            aria-label="max"
            type="number"
            min={0}
            max={60}
            className="h-8 w-16"
            value={max}
            onChange={(e) => setMax(e.target.value)}
          />
        </div>
      </td>
      <td className="p-2">
        <Switch
          aria-label={tr("Active", "مفعلة")}
          checked={zone.is_active}
          onCheckedChange={(v) => onSave({ is_active: v })}
        />
      </td>
      <td className="flex gap-1 p-2">
        <Button
          size="sm"
          disabled={!dirty}
          onClick={() =>
            onSave({
              fee: Number(fee),
              express_surcharge_tnd: num(express),
              free_threshold: num(free),
              eta_min_days: num(min),
              eta_max_days: num(max),
            })
          }
        >
          {tr("Enregistrer", "حفظ")}
        </Button>
        <Button size="icon" variant="ghost" aria-label={tr("Supprimer", "حذف")} onClick={onDelete}>
          <Trash2 />
        </Button>
      </td>
    </tr>
  );
}
