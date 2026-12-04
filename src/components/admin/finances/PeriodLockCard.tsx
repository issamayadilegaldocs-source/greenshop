import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function PeriodLockCard() {
  const { tr, locale } = useI18n();
  const { can, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");
  const lock = useQuery({
    queryKey: ["admin", "finance-period-lock"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("finance_period_lock")
        .select("locked_until, note")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (date: string | null) => {
      const { error } = await supabase.rpc("set_finance_period_lock", {
        _until: date as string,
        _note: note,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setUntil("");
      setNote("");
      toast.success(tr("Clôture enregistrée", "تم تسجيل الإقفال"));
      qc.invalidateQueries({ queryKey: ["admin", "finance-period-lock"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const locked = lock.data?.locked_until;
  const ready = note.trim().length >= 2 && !save.isPending;

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="font-semibold">{tr("Clôture de période", "إقفال الفترة")}</h2>
      <p className="text-sm text-muted-foreground">
        {locked
          ? `${tr("Écritures verrouillées jusqu'au", "القيود مقفلة إلى غاية")} ${formatDate(locked, locale)} · ${lock.data?.note ?? ""}`
          : tr("Aucune période clôturée.", "لا توجد فترة مقفلة.")}
      </p>
      {can("finances.manage") && (
        <div className="flex flex-wrap gap-2">
          <Input
            type="date"
            className="w-44"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            aria-label={tr("Clôturer jusqu'au", "الإقفال إلى غاية")}
          />
          <Input
            className="min-w-48 flex-1"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr("Motif", "السبب")}
            aria-label={tr("Motif", "السبب")}
          />
          <Button
            disabled={!ready || !until}
            onClick={() => {
              if (
                window.confirm(
                  tr(
                    "Verrouiller toutes les écritures jusqu'à cette date ?",
                    "إقفال كل القيود إلى غاية هذا التاريخ؟",
                  ),
                )
              )
                save.mutate(until);
            }}
          >
            {tr("Clôturer", "إقفال")}
          </Button>
          {isAdmin && locked && (
            <Button variant="outline" disabled={!ready} onClick={() => save.mutate(null)}>
              {tr("Rouvrir tout", "إعادة فتح الكل")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
