import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Bell, Check, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate } from "@/lib/format";
import {
  createNotificationEntry,
  fetchNotifications,
  fetchNotificationTemplates,
  markNotificationRead,
  updateNotificationTemplate,
  type NotificationTemplateRow,
} from "@/lib/ops/ops-api";

export const Route = createFileRoute("/_authenticated/admin/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications & Modèles — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();

  const notifQ = useQuery({ queryKey: ["ops", "notifications"], queryFn: fetchNotifications });
  const tplQ = useQuery({
    queryKey: ["ops", "notification-templates"],
    queryFn: fetchNotificationTemplates,
  });

  const markMut = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ops", "notifications"] }),
  });

  const testMut = useMutation({
    mutationFn: () =>
      createNotificationEntry({
        user_id: user!.id,
        event_key: "system_test",
        channel: "in_app",
        title: "Test centre de notifications Maison Noura",
        title_ar: "اختبار مركز إشعارات دار نورة",
        body: "Les alertes commandes, stock faible et arrivages Chine sont actives.",
        body_ar: "تنبيهات الطلبات والمخزون والشحنات مفعلة بنجاح.",
        link: "/admin/dashboard",
      }),
    onSuccess: () => {
      toast.success(tr("Notification de test envoyée", "تم إرسال إشعار تجريبي"));
      qc.invalidateQueries({ queryKey: ["ops", "notifications"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const saveTplMut = useMutation({
    mutationFn: ({ key, patch }: { key: string; patch: Partial<NotificationTemplateRow> }) =>
      updateNotificationTemplate(key, patch),
    onSuccess: () => {
      toast.success(tr("Modèle enregistré", "تم حفظ القالب"));
      qc.invalidateQueries({ queryKey: ["ops", "notification-templates"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Bell}
        title={tr("Centre de Notifications FR / AR", "مركز الإشعارات (فرنسية / عربية)")}
        description={tr(
          "Alertes internes temps réel et modèles bilingues (WhatsApp, SMS, E-mail, In-App).",
          "تنبيهات داخلية فورية وقوالب رسائل ثنائية اللغة.",
        )}
        actions={
          <Button
            variant="outline"
            disabled={testMut.isPending || !user}
            onClick={() => testMut.mutate()}
          >
            <Send className="h-4 w-4" />
            {tr("Envoyer une alerte test", "إرسال تنبيه تجريبي")}
          </Button>
        }
      />

      <Tabs defaultValue="templates" className="space-y-6">
        <TabsList>
          <TabsTrigger value="templates">
            {tr("Modèles FR / AR", "القوالب")} ({tplQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="inbox">
            {tr("Historique des alertes", "سجل الإشعارات")} ({notifQ.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="templates">
          {tplQ.error ? (
            <ErrorState error={tplQ.error} onRetry={() => tplQ.refetch()} />
          ) : tplQ.isLoading ? (
            <Skeleton className="h-80 rounded-2xl" />
          ) : (
            <div className="space-y-4">
              {(tplQ.data ?? []).map((tpl) => (
                <TemplateEditorCard
                  key={tpl.event_key}
                  tpl={tpl}
                  saving={saveTplMut.isPending}
                  onSave={(patch) => saveTplMut.mutate({ key: tpl.event_key, patch })}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="inbox">
          {notifQ.isLoading ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : !(notifQ.data ?? []).length ? (
            <EmptyState
              icon={Bell}
              title={tr("Aucune notification", "لا توجد إشعارات بعد")}
              description={tr(
                "Cliquez sur « Envoyer une alerte test » pour vérifier la réception.",
                "انقر على «إرسال تنبيه تجريبي» للتأكد من عمل الإشعارات.",
              )}
            />
          ) : (
            <div className="divide-y rounded-2xl border bg-card shadow-card">
              {(notifQ.data ?? []).map((n) => (
                <div key={n.id} className="flex items-start justify-between gap-3 p-4 text-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {n.channel}
                      </Badge>
                      <p className="font-semibold">
                        {locale === "ar" && n.title_ar ? n.title_ar : n.title}
                      </p>
                      {!n.read_at && <Badge className="text-[10px]">{tr("Nouveau", "جديد")}</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {locale === "ar" && n.body_ar ? n.body_ar : n.body}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDate(n.created_at, locale)}
                    </p>
                  </div>
                  {!n.read_at && (
                    <Button size="sm" variant="ghost" onClick={() => markMut.mutate(n.id)}>
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TemplateEditorCard({
  tpl,
  saving,
  onSave,
}: {
  tpl: NotificationTemplateRow;
  saving: boolean;
  onSave: (patch: Partial<NotificationTemplateRow>) => void;
}) {
  const { tr, locale } = useI18n();
  const [bodyFr, setBodyFr] = useState(tpl.body_fr);
  const [bodyAr, setBodyAr] = useState(tpl.body_ar);
  const [subjFr, setSubjFr] = useState(tpl.subject_fr);
  const dirty = bodyFr !== tpl.body_fr || bodyAr !== tpl.body_ar || subjFr !== tpl.subject_fr;

  return (
    <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="font-semibold">{locale === "ar" ? tpl.name_ar : tpl.name_fr}</p>
          <Badge variant="outline" className="font-mono text-[10px]">
            {tpl.event_key}
          </Badge>
          <Badge variant="secondary" className="uppercase text-[10px]">
            {tpl.channel}
          </Badge>
        </div>
        <Switch checked={tpl.is_active} onCheckedChange={(v) => onSave({ is_active: v })} />
      </div>
      <Input value={subjFr} onChange={(e) => setSubjFr(e.target.value)} className="h-8 text-xs" />
      <div className="grid gap-3 md:grid-cols-2">
        <Textarea
          rows={2}
          value={bodyFr}
          onChange={(e) => setBodyFr(e.target.value)}
          className="text-xs"
        />
        <Textarea
          dir="rtl"
          rows={2}
          value={bodyAr}
          onChange={(e) => setBodyAr(e.target.value)}
          className="text-xs"
        />
      </div>
      {dirty && (
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={saving}
            onClick={() => onSave({ subject_fr: subjFr, body_fr: bodyFr, body_ar: bodyAr })}
          >
            {tr("Enregistrer le modèle", "حفظ القالب")}
          </Button>
        </div>
      )}
    </div>
  );
}
