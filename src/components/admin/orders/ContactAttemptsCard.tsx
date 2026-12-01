import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { MessageCircle, Phone, PhoneCall, Plus, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AdminSectionCard, AdminStatusPill, type AdminTone } from "@/components/admin/ui";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const OUTCOMES: { value: string; fr: string; ar: string; tone: AdminTone }[] = [
  { value: "answered", fr: "Confirmé par client", ar: "تم التأكيد", tone: "success" },
  { value: "no_answer", fr: "Pas de réponse", ar: "لا يوجد رد", tone: "warning" },
  { value: "unreachable", fr: "Injoignable / éteint", ar: "غير متاح", tone: "danger" },
  { value: "callback_requested", fr: "Rappel demandé", ar: "طلب إعادة الاتصال", tone: "info" },
  { value: "wrong_number", fr: "Numéro erroné", ar: "رقم خاطئ", tone: "danger" },
];

export function ContactAttemptsCard({ orderId }: { orderId: string }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [channel, setChannel] = useState<"phone" | "whatsapp" | "sms">("phone");
  const [outcome, setOutcome] = useState<string>("no_answer");
  const [note, setNote] = useState("");

  const q = useQuery({
    queryKey: ["admin", "order-contact-attempts", orderId],
    queryFn: async () => {
      const { data, error } = await db
        .from("order_contact_attempts")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false });
      if (error) return [];
      return (data ?? []) as {
        id: string;
        channel: string;
        outcome: string;
        note: string | null;
        created_at: string;
      }[];
    },
  });

  const addMut = useMutation({
    mutationFn: async (override?: { channel?: "phone" | "whatsapp" | "sms"; outcome?: string }) => {
      const ch = override?.channel ?? channel;
      const out = override?.outcome ?? outcome;
      const { error } = await db.from("order_contact_attempts").insert({
        order_id: orderId,
        channel: ch,
        outcome: out,
        reason_code: out,
        note: note.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setNote("");
      qc.invalidateQueries({ queryKey: ["admin", "order-contact-attempts", orderId] });
      toast.success(tr("Tentative enregistrée", "تم تسجيل المحاولة"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rows = q.data ?? [];

  return (
    <AdminSectionCard
      icon={PhoneCall}
      title={tr("Tentatives de contact client", "محاولات الاتصال بالحريف")}
      description={tr(
        "Journalisez vos appels / WhatsApp avant confirmation",
        "سجّلوا مكالماتكم أو رسائل واتساب قبل التأكيد",
      )}
      actions={
        <Badge variant="secondary" className="tabular-nums">
          {rows.length} {tr(rows.length > 1 ? "essais" : "essai", "محاولات")}
        </Badge>
      }
    >
      {/* 1-click quick log buttons */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-muted-foreground">
          {tr("Saisie rapide :", "تسجيل سريع:")}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={addMut.isPending}
          onClick={() => addMut.mutate({ channel: "phone", outcome: "no_answer" })}
        >
          <Phone className="h-3 w-3 text-amber-600" />
          {tr("Pas de réponse", "لا رد")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={addMut.isPending}
          onClick={() => addMut.mutate({ channel: "whatsapp", outcome: "answered" })}
        >
          <MessageCircle className="h-3 w-3 text-emerald-600" />
          {tr("Confirmé WhatsApp", "مؤكد واتساب")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={addMut.isPending}
          onClick={() => addMut.mutate({ channel: "phone", outcome: "callback_requested" })}
        >
          <Smartphone className="h-3 w-3 text-sky-600" />
          {tr("Rappel demandé", "إعادة اتصال")}
        </Button>
      </div>

      {/* Detailed log form */}
      <div className="mb-4 flex flex-wrap gap-2 rounded-lg border bg-muted/25 p-2.5">
        <Select value={channel} onValueChange={(v) => setChannel(v as typeof channel)}>
          <SelectTrigger className="h-8 w-28 bg-card text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="phone">{tr("Téléphone", "هاتف")}</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="sms">SMS</SelectItem>
          </SelectContent>
        </Select>
        <Select value={outcome} onValueChange={setOutcome}>
          <SelectTrigger className="h-8 min-w-[150px] flex-1 bg-card text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {OUTCOMES.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {tr(o.fr, o.ar)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr("Note facultative…", "ملاحظة اختيارية…")}
          className="h-8 w-full bg-card text-xs sm:w-44"
        />
        <Button
          size="sm"
          className="h-8"
          onClick={() => addMut.mutate(undefined)}
          disabled={addMut.isPending}
        >
          <Plus className="h-3.5 w-3.5" />
          {tr("Ajouter", "إضافة")}
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {tr(
            "Aucune tentative enregistrée pour cette commande.",
            "لم يتم تسجيل أي محاولة اتصال لهذا الطلب بعد.",
          )}
        </p>
      ) : (
        <ul className="space-y-2 text-xs">
          {rows.map((r) => {
            const meta = OUTCOMES.find((o) => o.value === r.outcome);
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-foreground">
                    {r.channel}
                  </span>
                  <AdminStatusPill
                    label={meta ? tr(meta.fr, meta.ar) : r.outcome}
                    tone={meta?.tone ?? "neutral"}
                  />
                  {r.note && <span className="text-muted-foreground">— {r.note}</span>}
                </div>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {formatDate(r.created_at, locale, true)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </AdminSectionCard>
  );
}
