import { PreorderQueue } from "@/components/admin/PreorderQueue";
import { FollowUpTasks } from "@/components/admin/FollowUpTasks";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, MessageCircle, Package, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState } from "@/components/admin/AdminShell";
import { PANEL, TONE, TONE_DOT, useAdminConfirm } from "@/components/admin/ui";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { dbErrorMessage, formatAge, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/queue")({
  head: () => ({
    meta: [{ title: "Ma file — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: QueuePage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type QueueOrder = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  city: string;
  address: string;
  instructions: string | null;
  status: OrderStatus;
  total: number;
  created_at: string;
  order_items: {
    id: string;
    product_name: string;
    variant_label: string | null;
    quantity: number;
    line_total: number;
    image_url: string | null;
  }[];
};

type Attempt = { id: string; outcome: string; note: string | null; created_at: string };

type Result = "confirmed" | "unreachable" | "cancelled";

const OUTCOME_LABELS: Record<string, [string, string]> = {
  answered: ["Confirmé par client", "تم التأكيد"],
  no_answer: ["Pas de réponse", "لا يوجد رد"],
  unreachable: ["Injoignable", "غير متاح"],
  callback_requested: ["Rappel demandé", "طلب إعادة الاتصال"],
  wrong_number: ["Numéro erroné", "رقم خاطئ"],
};

const localPhone = (phone: string) => phone.replace(/\D/g, "").replace(/^216/, "");

function QueuePage() {
  const { tr, locale } = useI18n();
  const auth = useAuth();
  const qc = useQueryClient();
  const { confirm, dialog } = useAdminConfirm();
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const { data: store } = useQuery(storeSettingsQuery());

  const queue = useQuery({
    queryKey: ["admin", "orders", "queue"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select(
          `id, reference, customer_name, phone, city, address, instructions, status, total, created_at,
           order_items(id, product_name, variant_label, quantity, line_total, image_url)`,
        )
        .is("archived_at", null)
        .in("status", ["pending", "unreachable"])
        .order("created_at")
        .limit(100);
      if (error) throw error;
      // New orders first (oldest on top), then the ones already tried.
      return (data as QueueOrder[]).sort(
        (a, b) => Number(a.status === "unreachable") - Number(b.status === "unreachable"),
      );
    },
  });

  const doneToday = useQuery({
    queryKey: ["admin", "orders", "handled-today"],
    queryFn: async () => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const { data } = await db
        .from("order_contact_attempts")
        .select("order_id")
        .gte("created_at", start.toISOString());
      return new Set(((data ?? []) as { order_id: string }[]).map((r) => r.order_id)).size;
    },
  });

  const rows = queue.data ?? [];
  const { data: settings } = useQuery(storeSettingsQuery());
  const slaHours = settings?.unconfirmed_alert_hours ?? 24;
  const isLate = (o: QueueOrder) => Date.now() - Date.parse(o.created_at) > slaHours * 3_600_000;
  const lateCount = rows.filter(isLate).length;
  const index = Math.max(
    0,
    rows.findIndex((o) => o.id === selected),
  );
  const cur = rows[index];

  const history = useQuery({
    queryKey: ["admin", "orders", "customer-history", cur?.phone],
    enabled: Boolean(cur),
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select("status, created_at")
        .eq("phone", cur!.phone)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const list = data as { status: OrderStatus; created_at: string }[];
      return {
        total: list.length,
        delivered: list.filter((o) => o.status === "delivered").length,
        refused: list.filter((o) =>
          ["refused", "return_in_progress", "returned"].includes(o.status),
        ).length,
        lastDelivered: list.find((o) => o.status === "delivered")?.created_at ?? null,
      };
    },
  });

  const attempts = useQuery({
    queryKey: ["admin", "order-contact-attempts", cur?.id],
    enabled: Boolean(cur),
    queryFn: async () => {
      const { data } = await db
        .from("order_contact_attempts")
        .select("id, outcome, note, created_at")
        .eq("order_id", cur!.id)
        .order("created_at", { ascending: false });
      return (data ?? []) as Attempt[];
    },
  });

  const record = useMutation({
    mutationFn: async ({ order, result }: { order: QueueOrder; result: Result }) => {
      const trimmed = note.trim();
      // An order already marked unreachable has no new status to move to: only log the call.
      if (!(result === "unreachable" && order.status === "unreachable")) {
        const { error } = await supabase.rpc("update_order_status", {
          _order_id: order.id,
          _status: result,
          ...(trimmed ? { _note: trimmed } : {}),
        });
        if (error) throw error;
      }
      if (result === "confirmed" && trimmed) {
        const { error } = await db.rpc("add_order_delivery_note", {
          _order_id: order.id,
          _note: trimmed,
        });
        // The call result is already saved: report the note alone.
        if (error) {
          toast.warning(
            tr("Note non ajoutée à la commande.", "لم تُضف الملاحظة إلى الطلبية.") +
              ` ${dbErrorMessage(error)}`,
          );
        }
      }
      if (result !== "cancelled") {
        const outcome = result === "confirmed" ? "answered" : "unreachable";
        const { error } = await db.from("order_contact_attempts").insert({
          order_id: order.id,
          channel: "phone",
          outcome,
          reason_code: outcome,
          note: trimmed || null,
        });
        if (error) throw error;
      }
    },
    onSuccess: (_, { order }) => {
      toast.success(
        tr(`${order.reference} : résultat enregistré`, `${order.reference}: تم تسجيل النتيجة`),
      );
      setNote("");
      setSelected(rows[index + 1]?.id ?? null);
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (queue.error) return <ErrorState error={queue.error} onRetry={() => queue.refetch()} />;

  const done = doneToday.data ?? 0;
  const progress = done + rows.length ? (done / (done + rows.length)) * 100 : 100;
  const trust = history.data
    ? history.data.refused
      ? {
          label: tr(`${history.data.refused} refus passé(s)`, `${history.data.refused} رفض سابق`),
          tone: TONE.warn,
        }
      : history.data.delivered
        ? { label: tr("Client fiable", "حريف موثوق"), tone: TONE.ok }
        : { label: tr("Nouveau client", "حريف جديد"), tone: TONE.neutral }
    : null;

  const script = [
    tr(
      `Se présenter : « Bonjour, ici ${store?.store_name || "Maison Noura"}… »`,
      `التعريف: « مرحباً، معكم ${store?.store_name || "Maison Noura"}… »`,
    ),
    tr("Relire les articles, tailles et couleurs.", "مراجعة المنتجات والمقاسات والألوان."),
    tr("Vérifier l'adresse et un repère.", "التثبت من العنوان وعلامة مميزة."),
    tr("Annoncer le montant à payer à la livraison.", "إعلام الحريف بالمبلغ عند التسليم."),
    tr("Donner le délai de livraison.", "إعلامه بأجل التوصيل."),
  ];

  return (
    <div className="space-y-5">
      {dialog}
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight">
            {tr("Ma file d'appels", "قائمة مكالماتي")}
          </h1>
          <p className="text-[13px] text-muted-foreground">
            {tr(
              "Confirmer chaque commande par téléphone avant expédition",
              "تأكيد كل طلبية بالهاتف قبل الشحن",
            )}
          </p>
        </div>
        <div className="ms-auto min-w-56 space-y-1.5">
          <p className="text-[13px] font-semibold">
            {tr(
              `${done} traitées aujourd'hui · ${rows.length} restantes`,
              `${done} معالجة اليوم · ${rows.length} متبقية`,
            )}
          </p>
          <span className="block h-1.5 overflow-hidden rounded bg-muted">
            <span className="block h-1.5 bg-success" style={{ width: `${progress}%` }} />
          </span>
        </div>
        {canAccessAdminPath("/admin/dashboard", auth) && (
          <Button asChild variant="outline" className="h-10 font-semibold">
            <Link to="/admin/dashboard">{tr("Vue gérante", "عرض المسيّرة")}</Link>
          </Button>
        )}
      </div>

      {queue.isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : !cur ? (
        <EmptyState
          icon={CheckCircle2}
          title={tr("File vide, bravo !", "القائمة فارغة، أحسنت!")}
          description={tr("Aucune commande à confirmer.", "لا توجد طلبيات للتأكيد.")}
        />
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <section className={cn(PANEL, "min-w-0 flex-[1_1_240px] overflow-hidden")}>
            <div className="flex items-center justify-between gap-2 px-4 pb-2.5 pt-4">
              <h2 className="text-[15px] font-bold">
                {tr("À confirmer", "للتأكيد")}
                {lateCount > 0 && (
                  <span className={cn("ms-2 rounded-full px-2 py-0.5 text-xs", TONE.err)}>
                    {tr(
                      `${lateCount} en retard (+${slaHours} h)`,
                      `${lateCount} متأخرة (+${slaHours} س)`,
                    )}
                  </span>
                )}
              </h2>
              <span className="text-xs text-muted-foreground">
                {tr("Plus ancienne d'abord", "الأقدم أولاً")}
              </span>
            </div>
            <ul className="max-h-[70vh] space-y-1 overflow-y-auto px-2 pb-2">
              {rows.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-current={o.id === cur.id}
                    onClick={() => {
                      setSelected(o.id);
                      setNote("");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg border p-2.5 text-start",
                      o.id === cur.id
                        ? "border-primary bg-background"
                        : "border-transparent hover:bg-muted",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-2.5 w-2.5 shrink-0 rounded-full",
                        o.status === "unreachable" ? TONE_DOT.warn : TONE_DOT.neutral,
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{o.customer_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {o.reference} · {o.city}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded px-1.5 text-xs font-bold",
                        isLate(o) ? TONE.err : "text-muted-foreground",
                      )}
                    >
                      {isLate(o) && <span className="sr-only">{tr("En retard", "متأخرة")} </span>}
                      {formatAge(o.created_at, locale)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={cn(PANEL, "min-w-0 flex-[2_1_440px] space-y-4 p-5")}>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/admin/orders/$orderId"
                params={{ orderId: cur.id }}
                className="text-[13px] font-bold text-muted-foreground hover:underline"
              >
                {tr("Commande", "طلبية")} {cur.reference}
              </Link>
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", TONE.err)}>
                {tr("Attend depuis", "تنتظر منذ")} {formatAge(cur.created_at, locale)}
              </span>
              {trust && (
                <span
                  className={cn("ms-auto rounded-full px-2.5 py-0.5 text-xs font-bold", trust.tone)}
                >
                  {trust.label}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">{cur.customer_name}</h2>
                <p className="text-lg font-semibold tabular-nums" dir="ltr">
                  {cur.phone}
                </p>
              </div>
              <div className="flex gap-2">
                <Button asChild variant="outline" className="h-13 w-13" size="icon">
                  <a
                    href={`https://wa.me/216${localPhone(cur.phone)}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="WhatsApp"
                  >
                    <MessageCircle className="h-5 w-5" />
                  </a>
                </Button>
                <Button asChild className="h-13 gap-2.5 px-6 text-base font-bold">
                  <a href={`tel:+216${localPhone(cur.phone)}`}>
                    <Phone className="h-5 w-5" />
                    {tr("Appeler", "اتصال")}
                  </a>
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-background p-3.5">
                <p className="text-xs font-semibold text-muted-foreground">
                  {tr("Adresse de livraison", "عنوان التوصيل")}
                </p>
                <p className="mt-1 text-sm leading-snug">
                  {cur.address}, {cur.city}
                </p>
                {cur.instructions && <p className="mt-1 text-xs">{cur.instructions}</p>}
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <p className="text-xs font-semibold text-muted-foreground">
                  {tr("À encaisser à la livraison", "المبلغ عند التسليم")}
                </p>
                <p className="mt-1 text-2xl font-extrabold tabular-nums">
                  {formatTND(cur.total, locale)}
                </p>
              </div>
            </div>

            <ul>
              {cur.order_items.map((i) => (
                <li key={i.id} className="flex items-center gap-3 border-b py-2.5">
                  {i.image_url ? (
                    <img src={i.image_url} alt="" className="h-12 w-12 rounded-lg object-cover" />
                  ) : (
                    <span className="grid h-12 w-12 place-items-center rounded-lg bg-muted">
                      <Package className="h-5 w-5 text-muted-foreground" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{i.product_name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {i.variant_label ? `${i.variant_label} · ` : ""}×{i.quantity}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatTND(i.line_total, locale)}
                  </span>
                </li>
              ))}
            </ul>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">
                {tr("Note pour le livreur (facultatif)", "ملاحظة للناقل (اختياري)")}
              </span>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr("Ex. appeler 10 min avant, 2e étage", "مثال: الاتصال قبل 10 دقائق")}
              />
            </label>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">
                {tr("Résultat de l'appel", "نتيجة المكالمة")}
              </p>
              <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
                <Button
                  disabled={record.isPending}
                  onClick={() => record.mutate({ order: cur, result: "confirmed" })}
                  className="h-13 bg-success text-[15px] font-bold text-success-foreground hover:bg-success/90"
                >
                  {tr("Confirmée", "مؤكدة")}
                </Button>
                <Button
                  variant="outline"
                  disabled={record.isPending}
                  onClick={() => record.mutate({ order: cur, result: "unreachable" })}
                  className="h-13 border-warning text-[15px] font-bold text-warning"
                >
                  {tr("Injoignable", "غير متاح")}
                </Button>
                <Button asChild variant="outline" className="h-13 text-[15px] font-bold">
                  <Link to="/admin/orders/$orderId" params={{ orderId: cur.id }}>
                    {tr("Modifier", "تعديل")}
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  disabled={record.isPending}
                  onClick={() =>
                    confirm({
                      title: tr(`Annuler ${cur.reference} ?`, `إلغاء ${cur.reference}؟`),
                      description: tr(
                        "La commande sera annulée et le stock réservé libéré.",
                        "سيتم إلغاء الطلبية وتحرير المخزون المحجوز.",
                      ),
                      confirmLabel: tr("Annuler la commande", "إلغاء الطلبية"),
                      onConfirm: () => record.mutate({ order: cur, result: "cancelled" }),
                    })
                  }
                  className="h-13 border-destructive text-[15px] font-bold text-destructive"
                >
                  {tr("Annulée", "ملغاة")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {tr(
                  "Après chaque résultat, la commande suivante s'ouvre automatiquement.",
                  "بعد كل نتيجة تفتح الطلبية الموالية تلقائياً.",
                )}
              </p>
            </div>
          </section>

          <aside className="min-w-0 flex-[1_1_240px] space-y-4">
            <section className={cn(PANEL, "space-y-2.5 p-4")}>
              <h2 className="text-[15px] font-bold">{tr("Historique client", "سجل الحريف")}</h2>
              <div className="grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    ["total", history.data?.total, tr("commandes", "طلبيات")],
                    ["delivered", history.data?.delivered, tr("livrées", "مسلّمة")],
                    ["refused", history.data?.refused, tr("refus", "رفض")],
                  ] as const
                ).map(([key, value, label]) => (
                  <div key={key} className="rounded-lg bg-background px-1 py-2.5">
                    <p className="text-xl font-extrabold">{value ?? "…"}</p>
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
              {history.data?.lastDelivered && (
                <p className="text-[13px] text-muted-foreground">
                  {tr("Dernière livraison :", "آخر تسليم:")}{" "}
                  {formatDate(history.data.lastDelivered, locale)}
                </p>
              )}
            </section>
            <section className={cn(PANEL, "space-y-2.5 p-4")}>
              <h2 className="text-[15px] font-bold">{tr("Script d'appel", "نص المكالمة")}</h2>
              <ol className="list-decimal space-y-2 ps-4 text-[13px] leading-snug">
                {script.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
            </section>
            <section className={cn(PANEL, "space-y-2 p-4")}>
              <h2 className="text-[15px] font-bold">{tr("Tentatives", "المحاولات")}</h2>
              {!attempts.data?.length ? (
                <p className="text-[13px] text-muted-foreground">
                  {tr("Aucun appel pour cette commande.", "لا توجد مكالمات لهذه الطلبية.")}
                </p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {attempts.data.map((a) => (
                    <li key={a.id}>
                      <span className="font-semibold">
                        {tr(...(OUTCOME_LABELS[a.outcome] ?? [a.outcome, a.outcome]))}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDate(a.created_at, locale, true)}
                        {a.note ? ` — ${a.note}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}
      <PreorderQueue />
      <FollowUpTasks />
    </div>
  );
}
