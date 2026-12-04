import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";

export function MaintenanceCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [fr, setFr] = useState<string | null>(null);
  const [ar, setAr] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "maintenance"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_settings")
        .select("id, maintenance_mode, maintenance_message_fr, maintenance_message_ar")
        .single();
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase
        .from("store_settings")
        .update({
          maintenance_mode: on,
          maintenance_message_fr: (fr ?? q.data?.maintenance_message_fr)?.trim() || null,
          maintenance_message_ar: (ar ?? q.data?.maintenance_message_ar)?.trim() || null,
        })
        .eq("id", q.data!.id);
      if (error) throw error;
      await purgeStorefrontCache({ data: { tags: ["settings"] } }).catch(() => undefined);
    },
    onSuccess: () => {
      toast.success(tr("Enregistré", "تم الحفظ"));
      qc.invalidateQueries({ queryKey: ["admin", "maintenance"] });
      qc.invalidateQueries({ queryKey: ["public"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!q.data) return null;
  const on = q.data.maintenance_mode;
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
      <h2 className="text-base font-semibold">{tr("Mode maintenance", "وضع الصيانة")}</h2>
      <p className={on ? "font-medium text-destructive" : "text-muted-foreground"}>
        {on
          ? tr(
              "Actif : les commandes en ligne sont refusées.",
              "مفعّل: الطلبات عبر الإنترنت مرفوضة.",
            )
          : tr("Inactif : la boutique prend les commandes.", "غير مفعّل: المتجر يستقبل الطلبات.")}
      </p>
      <Input
        maxLength={300}
        value={fr ?? q.data.maintenance_message_fr ?? ""}
        onChange={(e) => setFr(e.target.value)}
        placeholder={tr("Message (FR)", "الرسالة (فرنسية)")}
        aria-label={tr("Message (FR)", "الرسالة (فرنسية)")}
      />
      <Input
        dir="rtl"
        maxLength={300}
        value={ar ?? q.data.maintenance_message_ar ?? ""}
        onChange={(e) => setAr(e.target.value)}
        placeholder={tr("Message (AR)", "الرسالة (عربية)")}
        aria-label={tr("Message (AR)", "الرسالة (عربية)")}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(on)}>
          {tr("Enregistrer le message", "حفظ الرسالة")}
        </Button>
        <Button
          variant={on ? "default" : "destructive"}
          disabled={save.isPending}
          onClick={() => {
            if (
              on ||
              window.confirm(
                tr("Refuser les nouvelles commandes en ligne ?", "رفض الطلبات الجديدة؟"),
              )
            )
              save.mutate(!on);
          }}
        >
          {on ? tr("Désactiver", "إيقاف") : tr("Activer la maintenance", "تفعيل الصيانة")}
        </Button>
      </div>
    </section>
  );
}
