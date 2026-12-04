import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { maskRef } from "@/lib/access-journal";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function FailedNotificationsCard() {
  const { tr, locale } = useI18n();
  const { can, isAdmin } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "failed-notifications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_outbox")
        .select("id, channel, event, recipient, status, attempts, last_error, created_at")
        .in("status", ["failed", "dead"])
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
  const replay = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("replay_notification", { _id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Remis dans la file d'envoi", "أُعيد إلى قائمة الإرسال"));
      qc.invalidateQueries({ queryKey: ["admin", "failed-notifications"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const allowed = isAdmin || can("automations.manage");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Envois en échec", "إرسالات فاشلة")}</CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {q.error ? (
          <p className="text-destructive">{dbErrorMessage(q.error)}</p>
        ) : !q.data?.length ? (
          <p className="text-muted-foreground">
            {tr("Aucun envoi en échec.", "لا توجد إرسالات فاشلة.")}
          </p>
        ) : (
          <ul className="divide-y">
            {q.data.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="font-medium">
                  {n.channel} · {n.event}
                </span>
                <span className="text-muted-foreground" dir="ltr">
                  {maskRef(n.recipient)}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {formatDate(n.created_at, locale, true)} · {n.attempts} · {n.last_error}
                </span>
                {allowed && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={replay.isPending}
                    onClick={() => replay.mutate(n.id)}
                  >
                    {tr("Rejouer", "إعادة المحاولة")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
