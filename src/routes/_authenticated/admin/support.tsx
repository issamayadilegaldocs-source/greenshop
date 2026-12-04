import { SavedViews } from "@/components/admin/SavedViews";
import { SupportLibrary } from "@/components/admin/support/SupportLibrary";
import { SupportQuality } from "@/components/admin/support/SupportQuality";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Headset, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { AdminStatusPill, type AdminTone } from "@/components/admin/ui";
import { DeletionRequests } from "@/components/admin/DeletionRequests";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/admin/support")({
  head: () => ({
    meta: [{ title: "Service client — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminSupportPage,
});

const CATEGORIES = [
  ["order", "Commande", "طلبية"],
  ["delivery", "Livraison", "توصيل"],
  ["return", "Retour", "إرجاع"],
  ["product", "Produit", "منتج"],
  ["payment", "Paiement", "دفع"],
  ["other", "Autre", "أخرى"],
] as const;

const STATUS: Record<string, [string, string, AdminTone]> = {
  open: ["Ouvert", "مفتوح", "warning"],
  pending_customer: ["Attente client", "في انتظار الحريف", "info"],
  resolved: ["Résolu", "تمت المعالجة", "success"],
  closed: ["Fermé", "مغلق", "neutral"],
};
const PRIORITY: Record<string, [string, string]> = {
  low: ["Basse", "منخفضة"],
  normal: ["Normale", "عادية"],
  high: ["Haute", "مرتفعة"],
  urgent: ["Urgente", "عاجلة"],
};

function AdminSupportPage() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<string>("active");
  const [selected, setSelected] = useState<string | null>(null);
  const [body, setBody] = useState("");

  const ticketsQ = useQuery({
    queryKey: ["admin", "support", "tickets", filter],
    queryFn: async () => {
      let q = supabase
        .from("support_tickets")
        .select("*")
        .order("due_at", { ascending: true })
        .limit(200);
      if (filter === "active") q = q.in("status", ["open", "pending_customer"]);
      else if (filter !== "all") q = q.eq("status", filter);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
  const ticket = ticketsQ.data?.find((t) => t.id === selected) ?? null;

  const messagesQ = useQuery({
    queryKey: ["admin", "support", "messages", selected],
    enabled: !!selected,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_ticket_messages")
        .select("*")
        .eq("ticket_id", selected!)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const templatesQ = useQuery({
    queryKey: ["admin", "support", "templates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_reply_templates")
        .select("*")
        .eq("is_active", true)
        .eq("kind", "reply")
        .order("display_order");
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "support"] });
  const act = useMutation({
    mutationFn: async (
      a:
        | { kind: "reply" | "internal" | "customer" }
        | { kind: "status"; status: string }
        | { kind: "priority"; priority: string }
        | { kind: "category"; category: string },
    ) => {
      if (!ticket) return;
      const { error } =
        a.kind === "category"
          ? await supabase.rpc("set_ticket_category", {
              _ticket_id: ticket.id,
              _category: a.category,
            })
          : a.kind === "status"
            ? await supabase.rpc("support_update_ticket", {
                _ticket_id: ticket.id,
                _status: a.status,
              })
            : a.kind === "priority"
              ? await supabase.rpc("support_update_ticket", {
                  _ticket_id: ticket.id,
                  _priority: a.priority,
                })
              : a.kind === "customer"
                ? await supabase.rpc("support_log_customer_message", {
                    _ticket_id: ticket.id,
                    _body: body,
                  })
                : await supabase.rpc("support_reply", {
                    _ticket_id: ticket.id,
                    _body: body,
                    _internal: a.kind === "internal",
                  });
      if (error) throw error;
    },
    onSuccess: (_d, a) => {
      if (a.kind === "reply" || a.kind === "internal" || a.kind === "customer") setBody("");
      void refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const applyTemplate = (code: string) => {
    const t = templatesQ.data?.find((x) => x.code === code);
    if (!t || !ticket) return;
    const text = locale === "ar" ? t.body_ar : t.body_fr;
    setBody(
      text
        .replaceAll("{name}", ticket.full_name)
        .replaceAll("{reference}", ticket.reference)
        .replaceAll("{order}", ticket.order_ref ?? ""),
    );
  };

  const now = Date.now();
  return (
    <div>
      <PageHeader
        icon={Headset}
        title={tr("Service client", "خدمة الحرفاء")}
        description={tr(
          "Demandes du formulaire de contact et des appels / WhatsApp : un ticket par demande, avec délai de réponse.",
          "طلبات نموذج الاتصال والمكالمات / واتساب: تذكرة لكل طلب مع أجل للرد.",
        )}
      />
      <DeletionRequests />
      <SupportQuality />
      <SupportLibrary />
      <SavedViews storageKey="saved-views:support" current={filter} onApply={setFilter} />
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          ["active", tr("À traiter", "للمعالجة")],
          ["resolved", tr("Résolus", "تمت المعالجة")],
          ["closed", tr("Fermés", "مغلقة")],
          ["all", tr("Tous", "الكل")],
        ].map(([k = "", label]) => (
          <Button
            key={k}
            size="sm"
            variant={filter === k ? "default" : "outline"}
            onClick={() => setFilter(k)}
          >
            {label}
          </Button>
        ))}
      </div>

      {ticketsQ.isError ? (
        <ErrorState error={ticketsQ.error} onRetry={() => void ticketsQ.refetch()} />
      ) : ticketsQ.isPending ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : ticketsQ.data.length === 0 ? (
        <EmptyState icon={Headset} title={tr("Aucun ticket", "لا توجد تذاكر")} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ul className="divide-y rounded-xl border">
            {ticketsQ.data.map((t) => {
              const late = t.status === "open" && new Date(t.due_at).getTime() < now;
              const [fr, ar, tone] = STATUS[t.status] ?? [t.status, t.status, "neutral"];
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(t.id)}
                    className={cn(
                      "w-full p-3 text-start hover:bg-muted/50",
                      selected === t.id && "bg-muted",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{t.subject}</span>
                      <AdminStatusPill label={tr(fr, ar)} tone={tone} />
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      <span>{t.reference}</span>
                      <span>{t.full_name}</span>
                      <span>{tr(...(PRIORITY[t.priority] ?? ["", ""]))}</span>
                      <span className={cn(late && "font-semibold text-rose-600")}>
                        {late ? tr("En retard", "متأخر") : tr("Échéance", "الأجل")}{" "}
                        {formatDate(t.due_at)}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {ticket ? (
            <div className="space-y-4 rounded-xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {ticket.reference} — {ticket.subject}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {ticket.full_name} · {ticket.phone}
                    {ticket.email ? ` · ${ticket.email}` : ""}
                    {ticket.order_ref ? ` · ${tr("Cmd", "طلب")} ${ticket.order_ref}` : ""} ·{" "}
                    {ticket.channel}
                  </p>
                </div>
                <select
                  className="rounded-md border bg-background px-2 py-1 text-sm"
                  value={ticket.priority}
                  onChange={(e) => act.mutate({ kind: "priority", priority: e.target.value })}
                  aria-label={tr("Priorité", "الأولوية")}
                >
                  {Object.entries(PRIORITY).map(([k, [fr, ar]]) => (
                    <option key={k} value={k}>
                      {tr(fr, ar)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-[420px] space-y-2 overflow-y-auto">
                {messagesQ.data?.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "rounded-lg p-3 text-sm",
                      m.author_type === "customer" && "bg-muted",
                      m.author_type === "staff" && "ms-8 bg-primary/10",
                      m.author_type === "internal" && "ms-8 border border-dashed bg-amber-50",
                    )}
                  >
                    <p className="mb-1 text-xs text-muted-foreground">
                      {m.author_type === "customer"
                        ? tr("Client", "الحريف")
                        : m.author_type === "internal"
                          ? tr("Note interne", "ملاحظة داخلية")
                          : (m.author_email ?? tr("Équipe", "الفريق"))}{" "}
                      · {formatDate(m.created_at)}
                    </p>
                    <p className="whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))}
              </div>

              {ticket.status !== "closed" && (
                <div className="space-y-2">
                  <select
                    className="w-full rounded-md border bg-background px-2 py-1 text-sm"
                    value=""
                    onChange={(e) => applyTemplate(e.target.value)}
                    aria-label={tr("Modèle de réponse", "نموذج رد")}
                  >
                    <option value="">{tr("Insérer un modèle…", "إدراج نموذج…")}</option>
                    {templatesQ.data?.map((t) => (
                      <option key={t.code} value={t.code}>
                        {tr(t.title_fr, t.title_ar)}
                      </option>
                    ))}
                  </select>
                  <Textarea
                    rows={4}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={tr(
                      "Réponse envoyée au client par WhatsApp / e-mail / téléphone, puis enregistrée ici.",
                      "الرد المرسل للحريف عبر واتساب / البريد / الهاتف، ثم يُسجل هنا.",
                    )}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={!body.trim() || act.isPending}
                      onClick={() => act.mutate({ kind: "reply" })}
                    >
                      {tr("Enregistrer la réponse", "تسجيل الرد")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!body.trim() || act.isPending}
                      onClick={() => act.mutate({ kind: "internal" })}
                    >
                      {tr("Note interne", "ملاحظة داخلية")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!body.trim() || act.isPending}
                      onClick={() => act.mutate({ kind: "customer" })}
                    >
                      {tr("Message reçu du client", "رسالة من الحريف")}
                    </Button>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {tr("Catégorie", "الصنف")}
                <select
                  className="h-8 rounded-md border bg-background px-2 text-foreground"
                  value={ticket.category ?? ""}
                  disabled={act.isPending}
                  onChange={(e) => act.mutate({ kind: "category", category: e.target.value })}
                >
                  <option value="">—</option>
                  {CATEGORIES.map(([value, fr, ar]) => (
                    <option key={value} value={value}>
                      {tr(fr, ar)}
                    </option>
                  ))}
                </select>
                {ticket.satisfaction
                  ? `${tr("Note du client", "تقييم الحريف")} ${ticket.satisfaction}/5`
                  : ""}
              </label>
              <div className="flex flex-wrap gap-2 border-t pt-3">
                {(["open", "resolved", "closed"] as const)
                  .filter((s) => s !== ticket.status)
                  .map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant="secondary"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ kind: "status", status: s })}
                    >
                      {s === "open"
                        ? tr("Rouvrir", "إعادة فتح")
                        : s === "resolved"
                          ? tr("Marquer résolu", "تمت المعالجة")
                          : tr("Fermer", "إغلاق")}
                    </Button>
                  ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {tr("Sélectionnez un ticket.", "اختر تذكرة.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
