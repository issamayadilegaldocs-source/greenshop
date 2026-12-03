import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Bell, Bot, Check, Mail, MessageCircle, Plus, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchMessagingSettings, saveMessagingSettings } from "@/lib/ops/warehouse-pos-api";
import { TransactionalEmailTab } from "@/components/admin/notifications/TransactionalEmailTab";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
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
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { useAdminConfirm } from "@/components/admin/ui";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate } from "@/lib/format";
import {
  createNotificationEntry,
  createNotificationTemplate,
  deleteNotification,
  deleteNotificationTemplate,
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
  const { confirm, dialog: confirmDialog } = useAdminConfirm();

  const [newTplOpen, setNewTplOpen] = useState(false);
  const [newTpl, setNewTpl] = useState({
    event_key: "",
    name_fr: "",
    name_ar: "",
    channel: "whatsapp" as NotificationTemplateRow["channel"],
    subject_fr: "",
    body_fr: "",
    body_ar: "",
  });

  const notifQ = useQuery({ queryKey: ["ops", "notifications"], queryFn: fetchNotifications });
  const tplQ = useQuery({
    queryKey: ["ops", "notification-templates"],
    queryFn: fetchNotificationTemplates,
  });
  const msgCfgQ = useQuery({
    queryKey: ["ops", "messaging-settings"],
    queryFn: fetchMessagingSettings,
  });
  const pendingOrdersQ = useQuery({
    queryKey: ["ops", "pending-cod-orders"],
    queryFn: async () => {
      const { data } = await supabase
        .from("orders")
        .select("id, reference, customer_name, phone, city, total, status")
        .eq("status", "pending")
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(25);
      return data ?? [];
    },
  });

  const [waEnabled, setWaEnabled] = useState(false);
  const [waPhoneId, setWaPhoneId] = useState("");
  const [waWabaId, setWaWabaId] = useState("");
  const [waToken, setWaToken] = useState("");
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [smsProvider, setSmsProvider] = useState<"winsms" | "tunisie_sms">("winsms");
  const [smsSender, setSmsSender] = useState("MAISONNOURA");
  const [smsKey, setSmsKey] = useState("");
  const [cfgSynced, setCfgSynced] = useState(false);

  if (msgCfgQ.data && !cfgSynced) {
    setWaEnabled(msgCfgQ.data.whatsapp_enabled);
    setWaPhoneId(msgCfgQ.data.whatsapp_phone_number_id);
    setWaWabaId(msgCfgQ.data.whatsapp_business_account_id);
    setSmsEnabled(msgCfgQ.data.sms_enabled);
    setSmsProvider(msgCfgQ.data.sms_provider);
    setSmsSender(msgCfgQ.data.sms_sender_id || "MAISONNOURA");
    setCfgSynced(true);
  }

  const saveMsgMut = useMutation({
    mutationFn: () =>
      saveMessagingSettings({
        whatsapp_enabled: waEnabled,
        whatsapp_phone_number_id: waPhoneId,
        whatsapp_business_account_id: waWabaId,
        ...(waToken.trim() ? { whatsapp_access_token: waToken.trim() } : {}),
        sms_enabled: smsEnabled,
        sms_provider: smsProvider,
        sms_sender_id: smsSender,
        ...(smsKey.trim() ? { sms_api_key: smsKey.trim() } : {}),
      }),
    onSuccess: () => {
      setWaToken("");
      setSmsKey("");
      toast.success(tr("Connecteurs WhatsApp & SMS enregistrés", "تم حفظ إعدادات واتساب وSMS"));
      qc.invalidateQueries({ queryKey: ["ops", "messaging-settings"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const confirmCodOrderMut = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase.rpc("update_order_status", {
        _order_id: orderId,
        _status: "confirmed",
        _note: "Confirmé par Agent Confirmation COD WhatsApp",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Commande marquée Confirmée !", "تم تأكيد الطلبية بنجاح!"));
      qc.invalidateQueries({ queryKey: ["ops", "pending-cod-orders"] });
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const markMut = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ops", "notifications"] }),
  });

  const delNotifMut = useMutation({
    mutationFn: deleteNotification,
    onSuccess: () => {
      toast.success(tr("Notification supprimée", "تم حذف الإشعار"));
      qc.invalidateQueries({ queryKey: ["ops", "notifications"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const createTplMut = useMutation({
    mutationFn: () =>
      createNotificationTemplate({
        event_key: newTpl.event_key || newTpl.name_fr,
        name_fr: newTpl.name_fr,
        name_ar: newTpl.name_ar || newTpl.name_fr,
        channel: newTpl.channel,
        subject_fr: newTpl.subject_fr || newTpl.name_fr,
        subject_ar: newTpl.name_ar || newTpl.name_fr,
        body_fr: newTpl.body_fr,
        body_ar: newTpl.body_ar || newTpl.body_fr,
      }),
    onSuccess: () => {
      setNewTplOpen(false);
      setNewTpl({
        event_key: "",
        name_fr: "",
        name_ar: "",
        channel: "whatsapp",
        subject_fr: "",
        body_fr: "",
        body_ar: "",
      });
      toast.success(tr("Modèle créé", "تم إنشاء القالب"));
      qc.invalidateQueries({ queryKey: ["ops", "notification-templates"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delTplMut = useMutation({
    mutationFn: deleteNotificationTemplate,
    onSuccess: () => {
      toast.success(tr("Modèle supprimé", "تم حذف القالب"));
      qc.invalidateQueries({ queryKey: ["ops", "notification-templates"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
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
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        icon={Bell}
        title={tr("Centre de Notifications FR / AR", "مركز الإشعارات (فرنسية / عربية)")}
        description={tr(
          "Alertes internes temps réel et modèles bilingues (WhatsApp, SMS, E-mail, In-App).",
          "تنبيهات داخلية فورية وقوالب رسائل ثنائية اللغة.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={testMut.isPending || !user}
              onClick={() => testMut.mutate()}
            >
              <Send className="h-4 w-4" />
              {tr("Envoyer une alerte test", "إرسال تنبيه تجريبي")}
            </Button>
            <Button onClick={() => setNewTplOpen(true)}>
              <Plus className="h-4 w-4" />
              {tr("Nouveau modèle", "قالب جديد")}
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="templates" className="space-y-6">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="templates">
            {tr("Modèles FR / AR", "القوالب")} ({tplQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="connectors">
            <MessageCircle className="me-1.5 h-4 w-4" />
            {tr("WhatsApp Cloud, SMS & Agent COD IA", "واتساب Cloud وSMS ووكيل COD")}
          </TabsTrigger>
          <TabsTrigger value="email">
            <Mail className="me-1.5 h-4 w-4" />
            {tr("E-mails (Resend / Brevo)", "البريد (Resend / Brevo)")}
          </TabsTrigger>
          <TabsTrigger value="inbox">
            {tr("Historique des alertes", "سجل الإشعارات")} ({notifQ.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="email">
          <TransactionalEmailTab />
        </TabsContent>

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
                  onDelete={() =>
                    confirm({
                      title: tr(
                        `Supprimer le modèle « ${tpl.name_fr} » ?`,
                        `حذف القالب « ${tpl.name_ar} »؟`,
                      ),
                      confirmLabel: tr("Supprimer", "حذف"),
                      destructive: true,
                      onConfirm: () => delTplMut.mutate(tpl.event_key),
                    })
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="connectors" className="space-y-6">
          {/* WhatsApp Cloud API + Tunisia SMS */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <p className="font-semibold">WhatsApp Business Cloud API (Meta)</p>
                <Switch checked={waEnabled} onCheckedChange={setWaEnabled} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Phone Number ID</Label>
                <Input dir="ltr" value={waPhoneId} onChange={(e) => setWaPhoneId(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Business Account ID (WABA)</Label>
                <Input dir="ltr" value={waWabaId} onChange={(e) => setWaWabaId(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Permanent Access Token (server-only)</Label>
                <Input
                  dir="ltr"
                  type="password"
                  placeholder={msgCfgQ.data?.has_whatsapp_token ? "Enregistré" : "EAAB..."}
                  value={waToken}
                  onChange={(e) => setWaToken(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <p className="font-semibold">
                  {tr("SMS Transactionnel Tunisie", "رسائل SMS تونس")}
                </p>
                <Switch checked={smsEnabled} onCheckedChange={setSmsEnabled} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{tr("Opérateur Tunisie", "المزوّد")}</Label>
                <Select
                  value={smsProvider}
                  onValueChange={(v) => setSmsProvider(v as "winsms" | "tunisie_sms")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="winsms">WinSMS.tn</SelectItem>
                    <SelectItem value="tunisie_sms">Tunisie SMS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Sender ID</Label>
                <Input dir="ltr" value={smsSender} onChange={(e) => setSmsSender(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">API Key (server-only)</Label>
                <Input
                  dir="ltr"
                  type="password"
                  placeholder={msgCfgQ.data?.has_sms_api_key ? "Enregistrée" : "Clé API SMS"}
                  value={smsKey}
                  onChange={(e) => setSmsKey(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button disabled={saveMsgMut.isPending} onClick={() => saveMsgMut.mutate()}>
              {tr("Enregistrer WhatsApp & SMS", "حفظ إعدادات واتساب وSMS")}
            </Button>
          </div>

          {/* Agent Confirmation COD IA */}
          <div className="rounded-2xl border border-primary/25 bg-card p-5 shadow-card space-y-3">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-primary" />
              <div>
                <p className="font-semibold">
                  {tr(
                    "Agent Confirmation COD IA (WhatsApp)",
                    "وكيل تأكيد طلبات COD بالذكاء الاصطناعي",
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Génère un message bilingue FR/AR personnalisé pour confirmer adresse & montant TND avant expédition.",
                    "ينشئ رسالة تأكيد فورية بالفرنسية والعربية قبل الشحن.",
                  )}
                </p>
              </div>
            </div>
            {!(pendingOrdersQ.data ?? []).length ? (
              <p className="text-xs text-muted-foreground">
                {tr("Aucune commande en attente de confirmation.", "لا توجد طلبات قيد الانتظار.")}
              </p>
            ) : (
              <div className="divide-y rounded-xl border">
                {(pendingOrdersQ.data ?? []).map((o) => {
                  const digits = (o.phone || "").replace(/\D/g, "");
                  const tn = digits.startsWith("216") ? digits : `216${digits}`;
                  const msg = `Bonjour ${o.customer_name} / مرحباً 👋\nVotre commande Maison Noura #${o.reference} (${Number(o.total).toFixed(3)} DT) vers ${o.city} est prête.\nMerci de confirmer par « OUI / نعم » pour lancer l'expédition.`;
                  return (
                    <div
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold">{o.reference}</p>
                        <p className="text-muted-foreground">
                          {o.customer_name} · {o.city} · {Number(o.total).toFixed(3)} DT
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button asChild size="sm" variant="outline">
                          <a
                            href={`https://wa.me/${tn}?text=${encodeURIComponent(msg)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            💬 {tr("Envoyer WhatsApp", "إرسال واتساب")}
                          </a>
                        </Button>
                        <Button
                          size="sm"
                          disabled={confirmCodOrderMut.isPending}
                          onClick={() => confirmCodOrderMut.mutate(o.id)}
                        >
                          <Check className="h-3.5 w-3.5" /> {tr("Marquer Confirmée", "تأكيد الطلب")}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
                  <div className="flex items-center gap-1">
                    {!n.read_at && (
                      <Button size="sm" variant="ghost" onClick={() => markMut.mutate(n.id)}>
                        <Check className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      aria-label={tr("Supprimer", "حذف")}
                      onClick={() => delNotifMut.mutate(n.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={newTplOpen} onOpenChange={setNewTplOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Nouveau modèle de notification", "قالب إشعار جديد")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>{tr("Nom FR *", "الاسم بالفرنسية *")}</Label>
              <Input
                value={newTpl.name_fr}
                onChange={(e) => setNewTpl({ ...newTpl, name_fr: e.target.value })}
                placeholder="Ex: Relance VIP"
              />
            </div>
            <div className="space-y-1">
              <Label>{tr("Canal", "القناة")}</Label>
              <Select
                value={newTpl.channel}
                onValueChange={(v) =>
                  setNewTpl({ ...newTpl, channel: v as NotificationTemplateRow["channel"] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="sms">SMS</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="in_app">In-App</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Objet FR", "الموضوع")}</Label>
              <Input
                value={newTpl.subject_fr}
                onChange={(e) => setNewTpl({ ...newTpl, subject_fr: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Message FR *", "الرسالة بالفرنسية *")}</Label>
              <Textarea
                rows={2}
                value={newTpl.body_fr}
                onChange={(e) => setNewTpl({ ...newTpl, body_fr: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("Message AR", "الرسالة بالعربية")}</Label>
              <Textarea
                dir="rtl"
                rows={2}
                value={newTpl.body_ar}
                onChange={(e) => setNewTpl({ ...newTpl, body_ar: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewTplOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={createTplMut.isPending || !newTpl.name_fr.trim() || !newTpl.body_fr.trim()}
              onClick={() => createTplMut.mutate()}
            >
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TemplateEditorCard({
  tpl,
  saving,
  onSave,
  onDelete,
}: {
  tpl: NotificationTemplateRow;
  saving: boolean;
  onSave: (patch: Partial<NotificationTemplateRow>) => void;
  onDelete: () => void;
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
        <div className="flex items-center gap-2">
          <Switch checked={tpl.is_active} onCheckedChange={(v) => onSave({ is_active: v })} />
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive"
            aria-label={tr("Supprimer", "حذف")}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Actif : remplace le message automatique sur le canal indiqué. Variables : {{name}}, {{ref}}, {{total}}, {{payment}}, {{tracking}}.",
          "عند التفعيل: يعوّض الرسالة الآلية على القناة المحددة. المتغيرات: {{name}}، {{ref}}، {{total}}، {{payment}}، {{tracking}}.",
        )}
      </p>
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
