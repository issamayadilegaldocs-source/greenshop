import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Search, Wrench } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { useI18n } from "@/lib/i18n";
import { getAppConfig } from "@/lib/config-center";

export const Route = createFileRoute("/sav")({
  head: ({ match }) => ({
    meta: [
      { title: "SAV & Suivi de réparation — Maison Noura" },
      {
        name: "description",
        content:
          "Déposez une demande de SAV ou suivez l'avancement de votre réparation sous garantie.",
      },
    ],
    links: buildHreflangLinks("/sav", match.search),
  }),
  component: SavPage,
});

const SAV_STEPS = [
  ["received", "Pris en charge", "تم الاستلام"],
  ["diagnosing", "Diagnostic", "التشخيص"],
  ["waiting_parts", "Attente pièces", "في انتظار قطع الغيار"],
  ["repairing", "En réparation", "قيد الإصلاح"],
  ["ready", "Prêt au retrait", "جاهز للاستلام"],
  ["returned_to_customer", "Restitué", "تم التسليم"],
] as const;

function SavPage() {
  const { tr, locale } = useI18n();
  const [ticket, setTicket] = useState("");
  const [trackPhone, setTrackPhone] = useState("");
  const [tracked, setTracked] = useState<{
    ticket_number: string;
    product_name: string;
    status: string;
    under_warranty: boolean;
    target_date: string;
    is_overdue?: boolean;
    technician_notes: string | null;
    events?: Array<{
      from_status: string | null;
      to_status: string;
      note: string | null;
      created_at: string;
    }>;
    created_at: string;
  } | null>(null);

  const [form, setForm] = useState({
    customer_name: "",
    phone: "",
    email: "",
    product_name: "",
    serial_number: "",
    issue_description: "",
  });
  const [createdTicket, setCreatedTicket] = useState<string | null>(null);

  const trackMut = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("track_sav_repair", {
        _ticket_number: ticket.trim(),
        _phone: trackPhone.trim(),
      });
      if (error) throw error;
      if (!data) throw new Error(tr("Aucun dossier SAV trouvé.", "لم يتم العثور على ملف الصيانة."));
      return data;
    },
    onSuccess: (data) => setTracked(data),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const createMut = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("create_sav_repair", {
        _customer_name: form.customer_name,
        _phone: form.phone,
        _email: form.email || null,
        _product_name: form.product_name,
        _issue_description: form.issue_description,
        _serial_number: form.serial_number || null,
      });
      if (error) throw error;
      return data as { ticket_number: string };
    },
    onSuccess: (data) => {
      setCreatedTicket(data.ticket_number);
      setForm({
        customer_name: "",
        phone: "",
        email: "",
        product_name: "",
        serial_number: "",
        issue_description: "",
      });
      toast.success(
        tr(
          `Dossier SAV créé : ${data.ticket_number}`,
          `تم إنشاء ملف الصيانة: ${data.ticket_number}`,
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (!getAppConfig("features.sav_warranty").enabled) {
    return (
      <StoreLayout>
        <p className="mx-auto max-w-2xl px-4 py-16 text-center text-sm text-muted-foreground">
          {tr(
            "Le service après-vente en ligne n'est pas ouvert pour le moment.",
            "خدمة ما بعد البيع عبر الإنترنت غير متاحة حالياً.",
          )}
        </p>
      </StoreLayout>
    );
  }

  return (
    <StoreLayout>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {tr("SAV & Suivi de réparation (Garantie)", "خدمة ما بعد البيع ومتابعة الإصلاح")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {tr(
              "Suivez votre appareil étape par étape ou déposez une nouvelle demande de prise en charge.",
              "تابع حالة إصلاح جهازك خطوة بخطوة أو قدّم طلب صيانة جديد.",
            )}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Track existing repair */}
          <section className="space-y-4 rounded-2xl border bg-card p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Search className="h-4 w-4 text-primary" />
              {tr("Suivre une réparation", "تتبع إصلاح")}
            </h2>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                trackMut.mutate();
              }}
            >
              <Input
                required
                placeholder={tr(
                  "N° dossier SAV (ex. SAV-2612-01001)",
                  "رقم الملف (مثال SAV-2612-01001)",
                )}
                value={ticket}
                onChange={(e) => setTicket(e.target.value)}
              />
              <Input
                required
                placeholder={tr("Téléphone utilisé lors du dépôt", "رقم الهاتف")}
                value={trackPhone}
                onChange={(e) => setTrackPhone(e.target.value)}
              />
              <Button type="submit" disabled={trackMut.isPending} className="w-full">
                {trackMut.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
                {tr("Consulter l'avancement", "متابعة الحالة")}
              </Button>
            </form>

            {tracked && (
              <div className="space-y-3 rounded-xl border bg-muted/30 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>{tracked.ticket_number}</span>
                  <span>{tracked.product_name}</span>
                  {tracked.is_overdue && (
                    <span className="rounded bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                      {tr("Délai dépassé", "تجاوز الأجل")}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {tracked.under_warranty
                    ? tr("Pris en charge sous garantie", "مشمول بالضمان")
                    : tr("Hors garantie", "خارج الضمان")}
                </p>
                <ol className="space-y-1.5">
                  {SAV_STEPS.map(([code, fr, ar]) => {
                    const active = tracked.status === code;
                    return (
                      <li
                        key={code}
                        className={`rounded px-2 py-1 ${
                          active
                            ? "bg-primary font-semibold text-primary-foreground"
                            : "text-muted-foreground"
                        }`}
                      >
                        {tr(fr, ar)}
                      </li>
                    );
                  })}
                </ol>
                <p className="text-muted-foreground">
                  {tr("Délai cible :", "التاريخ المتوقع:")}{" "}
                  {formatDate(tracked.target_date, locale)}
                </p>
                {tracked.technician_notes && (
                  <p className="rounded border bg-background p-2">{tracked.technician_notes}</p>
                )}
                {tracked.events && tracked.events.length > 0 && (
                  <div className="space-y-1 border-t pt-2">
                    <p className="font-semibold">{tr("Historique des étapes", "سجل المراحل")}</p>
                    <ul className="space-y-1">
                      {tracked.events.map((ev, idx) => (
                        <li
                          key={`${ev.created_at}-${idx}`}
                          className="flex justify-between gap-2 text-[11px]"
                        >
                          <span>
                            <strong>{ev.to_status}</strong>
                            {ev.note ? ` — ${ev.note}` : ""}
                          </span>
                          <span className="text-muted-foreground">
                            {formatDate(ev.created_at, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Open new repair ticket */}
          <section className="space-y-4 rounded-2xl border bg-card p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Wrench className="h-4 w-4 text-primary" />
              {tr("Déposer une demande SAV", "تقديم طلب صيانة")}
            </h2>
            {createdTicket && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                {tr(
                  `Dossier enregistré sous la référence ${createdTicket}. Conservez ce numéro pour le suivi.`,
                  `تم تسجيل ملفك تحت الرقم ${createdTicket}.`,
                )}
              </div>
            )}
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                createMut.mutate();
              }}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">{tr("Nom complet", "الاسم الكامل")}</Label>
                  <Input
                    required
                    value={form.customer_name}
                    onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">{tr("Téléphone", "الهاتف")}</Label>
                  <Input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">{tr("Produit concerné", "المنتج")}</Label>
                  <Input
                    required
                    value={form.product_name}
                    onChange={(e) => setForm({ ...form, product_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">
                    {tr("N° de série (optionnel)", "الرقم التسلسلي")}
                  </Label>
                  <Input
                    value={form.serial_number}
                    onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs">{tr("Description de la panne", "وصف العطل")}</Label>
                <Textarea
                  required
                  rows={3}
                  value={form.issue_description}
                  onChange={(e) => setForm({ ...form, issue_description: e.target.value })}
                />
              </div>
              <Button type="submit" disabled={createMut.isPending} className="w-full">
                {createMut.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
                {tr("Créer le dossier SAV", "إنشاء ملف الصيانة")}
              </Button>
            </form>
          </section>
        </div>
      </div>
    </StoreLayout>
  );
}
