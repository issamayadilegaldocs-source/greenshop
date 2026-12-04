import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { updateDeliveryShipmentStatus } from "@/lib/ops/ops-api";
import {
  planTrackingImport,
  type TrackedShipment,
  type TrackingImport,
} from "@/lib/ops/tracking-import";

type Dispute = {
  id: string;
  subject: string;
  claimed_amount_tnd: number;
  status: "open" | "resolved" | "rejected";
  delivery_shipments: { order_reference: string; tracking_number: string | null } | null;
  delivery_dispute_events: { id: string; note: string; created_at: string }[];
};

export function CarrierFollowUpPanel({ shipments }: { shipments: TrackedShipment[] }) {
  return (
    <div className="space-y-4">
      <TrackingFile shipments={shipments} />
      <Disputes />
    </div>
  );
}

function TrackingFile({ shipments }: { shipments: TrackedShipment[] }) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [plan, setPlan] = useState<TrackingImport | null>(null);
  const [refusals, setRefusals] = useState<string[]>([]);
  const apply = useMutation({
    mutationFn: async (p: TrackingImport) => {
      const refused: string[] = [];
      for (const u of p.updates) {
        const r = await updateDeliveryShipmentStatus(u.id, u.status);
        if (r.refused) refused.push(`${u.tracking} : ${dbErrorMessage(new Error(r.refused))}`);
      }
      return { n: p.updates.length, refused };
    },
    onSuccess: ({ n, refused }) => {
      setPlan(null);
      setRefusals(refused);
      toast.success(tr(`${n} colis mis à jour`, `تم تحديث ${n} طرد`));
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ops", "delivery-shipments"] }),
  });
  const problems: [string, string[]][] = plan
    ? [
        [tr("En double dans le fichier", "مكرر في الملف"), plan.duplicates],
        [tr("Numéro de suivi inconnu", "رقم تتبع غير معروف"), plan.unknownTracking],
        [tr("Statut inconnu", "حالة غير معروفة"), plan.unknownStatus],
        [tr("Colis déjà clos, ignoré", "طرد مغلق، تم تجاهله"), plan.conflicts],
      ]
    : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {tr("Importer un fichier de suivi", "استيراد ملف التتبع")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {tr(
            "CSV : une ligne par colis, « numéro de suivi ; statut ». Rien n'est modifié avant confirmation.",
            "ملف CSV: سطر لكل طرد « رقم التتبع ; الحالة ». لا تعديل قبل التأكيد.",
          )}
        </p>
        <Input
          type="file"
          accept=".csv,.txt"
          aria-label={tr("Fichier de suivi", "ملف التتبع")}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            setRefusals([]);
            setPlan(file ? planTrackingImport(await file.text(), shipments) : null);
          }}
        />
        {refusals.length > 0 && (
          <p className="break-words text-destructive">
            {tr("Commandes inchangées", "طلبات لم تتغير")} ({refusals.length}) :{" "}
            {refusals.join(", ")}
          </p>
        )}
        {plan && (
          <>
            <p>
              {tr(
                `${plan.updates.length} à mettre à jour, ${plan.unchanged} inchangés`,
                `${plan.updates.length} للتحديث، ${plan.unchanged} دون تغيير`,
              )}
            </p>
            {problems
              .filter(([, list]) => list.length > 0)
              .map(([title, list]) => (
                <p key={title} className="break-words text-destructive">
                  {title} ({list.length}) : {list.slice(0, 20).join(", ")}
                </p>
              ))}
            <Button
              disabled={!plan.updates.length || apply.isPending}
              onClick={() => apply.mutate(plan)}
            >
              {tr("Appliquer", "تطبيق")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Disputes() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [tracking, setTracking] = useState("");
  const [subject, setSubject] = useState("");
  const [amount, setAmount] = useState("");
  const list = useQuery({
    queryKey: ["ops", "delivery-disputes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("delivery_disputes")
        .select(
          "id, subject, claimed_amount_tnd, status, delivery_shipments(order_reference, tracking_number), delivery_dispute_events(id, note, created_at)",
        )
        .order("updated_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as unknown as Dispute[];
    },
  });
  const open = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("open_delivery_dispute", {
        _tracking: tracking,
        _subject: subject,
        _amount: Number(amount.replace(",", ".")) || 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTracking("");
      setSubject("");
      setAmount("");
      qc.invalidateQueries({ queryKey: ["ops", "delivery-disputes"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Litiges transporteur", "نزاعات النقل")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            open.mutate();
          }}
        >
          <Input
            required
            dir="ltr"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            aria-label={tr("N° de suivi ou référence", "رقم التتبع أو المرجع")}
            placeholder={tr("N° de suivi ou référence", "رقم التتبع أو المرجع")}
            className="w-52"
          />
          <Input
            required
            minLength={2}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            aria-label={tr("Objet du litige", "موضوع النزاع")}
            placeholder={tr("Objet du litige", "موضوع النزاع")}
            className="min-w-48 flex-1"
          />
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label={tr("Montant réclamé (DT)", "المبلغ المطالب به")}
            placeholder={tr("Montant (DT)", "المبلغ")}
            className="w-32"
          />
          <Button type="submit" disabled={open.isPending}>
            {tr("Ouvrir un litige", "فتح نزاع")}
          </Button>
        </form>
        {list.error && <p className="text-destructive">{dbErrorMessage(list.error)}</p>}
        {list.data?.map((d) => (
          <DisputeRow key={d.id} d={d} />
        ))}
      </CardContent>
    </Card>
  );
}

function DisputeRow({ d }: { d: Dispute }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [status, setStatus] = useState(d.status);
  const follow = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("follow_up_delivery_dispute", {
        _dispute_id: d.id,
        _note: note,
        _status: status,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNote("");
      qc.invalidateQueries({ queryKey: ["ops", "delivery-disputes"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const labels = {
    open: tr("Ouvert", "مفتوح"),
    resolved: tr("Résolu", "تم حله"),
    rejected: tr("Rejeté", "مرفوض"),
  };
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="font-medium">
        {d.delivery_shipments?.order_reference} · {d.delivery_shipments?.tracking_number} ·{" "}
        {formatTND(d.claimed_amount_tnd, locale)} · {labels[d.status]}
      </p>
      <ul className="text-muted-foreground">
        {[...d.delivery_dispute_events]
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((e) => (
            <li key={e.id}>
              {formatDate(e.created_at, locale)} : {e.note}
            </li>
          ))}
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          follow.mutate();
        }}
      >
        <Input
          required
          minLength={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label={tr("Relance ou réponse", "متابعة أو رد")}
          placeholder={tr("Relance ou réponse", "متابعة أو رد")}
          className="min-w-48 flex-1"
        />
        <select
          className="h-9 rounded-md border bg-background px-2"
          value={status}
          onChange={(e) => setStatus(e.target.value as Dispute["status"])}
          aria-label={tr("Statut du litige", "حالة النزاع")}
        >
          {(Object.keys(labels) as Dispute["status"][]).map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" disabled={follow.isPending}>
          {tr("Ajouter", "إضافة")}
        </Button>
      </form>
    </div>
  );
}
