import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { storeSettingsQuery, submitContactInquiry } from "@/lib/catalog.functions";
import { getInstantSupportHelp } from "@/lib/ai/support-deflection.functions";
import { buildWhatsappDirectUrl } from "@/lib/commerce/conversion";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/contact")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeSettingsQuery()),
  head: ({ match }) => ({
    meta: [
      { title: "Contact & Service Client — Maison Noura" },
      {
        name: "description",
        content:
          "Contactez l'équipe Maison Noura en Tunisie par WhatsApp, téléphone ou formulaire pour toute question produit, livraison ou SAV.",
      },
    ],
    links: buildHreflangLinks("/contact", match.search),
  }),
  component: ContactPage,
});

function ContactPage() {
  const { tr, locale } = useI18n();
  const { data: settings } = useSuspenseQuery(storeSettingsQuery());

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [message, setMessage] = useState("");
  const [sentResult, setSentResult] = useState<{ reference: string; persisted: boolean } | null>(
    null,
  );
  const [dismissedHelpKind, setDismissedHelpKind] = useState<string | null>(null);
  const [debouncedHelpInput, setDebouncedHelpInput] = useState({
    subject: "",
    message: "",
    orderRef: "",
    phone: "",
  });

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedHelpInput({
        subject: subject.trim(),
        message: message.trim(),
        orderRef: orderRef.trim(),
        phone: phone.trim(),
      });
    }, 450);
    return () => clearTimeout(t);
  }, [subject, message, orderRef, phone]);

  const shouldCheckInstantHelp =
    debouncedHelpInput.orderRef.length >= 5 ||
    `${debouncedHelpInput.subject} ${debouncedHelpInput.message}`.trim().length >= 8;

  const instantHelpQ = useQuery({
    queryKey: [
      "public",
      "contact-instant-help",
      debouncedHelpInput.subject,
      debouncedHelpInput.message,
      debouncedHelpInput.orderRef,
      debouncedHelpInput.phone,
      locale,
    ],
    queryFn: () =>
      getInstantSupportHelp({
        data: { ...debouncedHelpInput, locale },
      }),
    enabled: shouldCheckInstantHelp,
    staleTime: 60_000,
  });

  const instantHelp =
    instantHelpQ.data && instantHelpQ.data.kind !== dismissedHelpKind ? instantHelpQ.data : null;

  const sendMut = useMutation({
    mutationFn: () =>
      submitContactInquiry({
        data: {
          fullName,
          phone,
          email,
          subject: subject || tr("Demande client", "استفسار حريف"),
          orderRef,
          message,
        },
      }),
    onSuccess: (res) => {
      setSentResult({ reference: res.reference, persisted: res.persisted });
      if (res.persisted) {
        toast.success(
          tr(
            `Message envoyé (Réf. ${res.reference}) ! Notre équipe vous répondra rapidement.`,
            `تم إرسال رسالتك (المرجع ${res.reference})! سنرد عليك قريباً.`,
          ),
        );
        setMessage("");
        setSubject("");
        setOrderRef("");
      } else {
        toast.warning(
          tr(
            "Votre message n'a pas pu être enregistré en base. Utilisez WhatsApp ou réessayez.",
            "تعذّر حفظ رسالتك في قاعدة البيانات. استخدم واتساب أو أعد المحاولة.",
          ),
        );
      }
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    sendMut.mutate();
  }

  const whatsappUrl = buildWhatsappDirectUrl({
    supportPhone: settings.support_phone || "+216 70 000 021",
    message: message.trim()
      ? `${tr("Bonjour", "مرحباً")} ${settings.store_name}, ${subject ? `[${subject}] ` : ""}${message.trim()}`
      : undefined,
    locale,
  });

  return (
    <StoreLayout>
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold md:text-4xl">
            {tr("Contact & Service Client", "اتصل بنا وخدمة الحرفاء")}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {tr(
              "Une question sur un produit, une commande ou un retour ? Contactez notre équipe en Tunisie.",
              "هل لديك استفسار حول منتج أو طلبية أو إرجاع؟ تواصل مع فريقنا في تونس.",
            )}
          </p>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.35fr]">
          <div className="space-y-4">
            <div className="rounded-2xl border bg-card p-6 shadow-card">
              <h2 className="text-lg font-semibold">{tr("Nos coordonnées", "بيانات التواصل")}</h2>
              <ul className="mt-4 space-y-4 text-sm">
                <li className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <p className="font-medium">{tr("Téléphone", "الهاتف")}</p>
                    <a
                      href={`tel:${(settings.support_phone || "").replace(/\s+/g, "")}`}
                      dir="ltr"
                      className="text-muted-foreground hover:text-primary"
                    >
                      {settings.support_phone}
                    </a>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <p className="font-medium">{tr("E-mail", "البريد الإلكتروني")}</p>
                    <a
                      href={`mailto:${settings.support_email}`}
                      dir="ltr"
                      className="text-muted-foreground hover:text-primary"
                    >
                      {settings.support_email}
                    </a>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <p className="font-medium">{tr("Horaires d'ouverture", "أوقات العمل")}</p>
                    <p className="text-muted-foreground">
                      {tr("Lundi – Samedi : 09h00 – 19h00", "الإثنين – السبت: 09:00 – 19:00")}
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <p className="font-medium">{tr("Zone de livraison", "مناطق التوصيل")}</p>
                    <p className="text-muted-foreground">
                      {tr(
                        "Partout en Tunisie (24 gouvernorats)",
                        "كامل تراب الجمهورية التونسية (24 ولاية)",
                      )}
                    </p>
                  </div>
                </li>
              </ul>

              <div className="mt-6 border-t pt-5">
                <Button
                  asChild
                  className="w-full gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <a href={whatsappUrl} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-4 w-4" />
                    {tr("Discuter sur WhatsApp maintenant", "تحدث معنا على واتساب الآن")}
                  </a>
                </Button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border bg-card p-6 shadow-card md:p-8">
            <h2 className="text-lg font-semibold">{tr("Envoyer un message", "أرسل لنا رسالة")}</h2>
            {sentResult && sentResult.persisted && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {tr(
                    `Votre demande (${sentResult.reference}) a bien été enregistrée.`,
                    `تم تسجيل طلبك بنجاح (${sentResult.reference}).`,
                  )}
                </span>
              </div>
            )}
            {sentResult && !sentResult.persisted && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {tr(
                    `L'enregistrement en base a échoué (Réf. temporaire ${sentResult.reference}). Merci de réessayer ou de nous contacter directement sur WhatsApp.`,
                    `تعذّر حفظ الرسالة في قاعدة البيانات (${sentResult.reference}). يرجى المحاولة مرة أخرى أو التواصل عبر واتساب.`,
                  )}
                </span>
              </div>
            )}

            <form onSubmit={onSubmit} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="contact-name">{tr("Nom complet *", "الاسم الكامل *")}</Label>
                  <Input
                    id="contact-name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={tr("Ex. Amira Ben Ali", "مثال: أميرة بن علي")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="contact-phone">{tr("Téléphone *", "رقم الهاتف *")}</Label>
                  <Input
                    id="contact-phone"
                    required
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+216 20 000 000"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="contact-email">
                    {tr("E-mail (facultatif)", "البريد الإلكتروني (اختياري)")}
                  </Label>
                  <Input
                    id="contact-email"
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@email.tn"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="contact-order">
                    {tr("N° commande (facultatif)", "رقم الطلبية (اختياري)")}
                  </Label>
                  <Input
                    id="contact-order"
                    dir="ltr"
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                    placeholder="MN-..."
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="contact-subject">{tr("Sujet *", "الموضوع *")}</Label>
                <Input
                  id="contact-subject"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={tr(
                    "Question produit, suivi livraison, SAV...",
                    "سؤال عن منتج، توصيل، خدمة ما بعد البيع...",
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="contact-message">{tr("Message *", "الرسالة *")}</Label>
                <Textarea
                  id="contact-message"
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={tr("Décrivez votre besoin...", "اكتب استفسارك هنا...")}
                />
              </div>

              {instantHelp && (
                <div className="rounded-xl border border-[#154734]/25 bg-[#f6f9f7] p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#154734]" />
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#154734]">
                          {tr("Réponse instantanée", "إجابة فورية")}
                        </p>
                        <p className="text-sm font-semibold text-foreground">
                          {locale === "ar" ? instantHelp.titleAr : instantHelp.titleFr}
                        </p>
                        <p className="leading-relaxed text-muted-foreground">
                          {locale === "ar" ? instantHelp.bodyAr : instantHelp.bodyFr}
                        </p>
                        {instantHelp.ctaTo && (
                          <div className="pt-1.5">
                            <Button
                              asChild
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 bg-white text-xs"
                            >
                              <Link
                                to={instantHelp.ctaTo as never}
                                search={instantHelp.ctaSearch as never}
                              >
                                {locale === "ar" ? instantHelp.ctaLabelAr : instantHelp.ctaLabelFr}
                                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                              </Link>
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDismissedHelpKind(instantHelp.kind)}
                      className="rounded p-0.5 text-muted-foreground hover:bg-white hover:text-foreground"
                      aria-label={tr("Fermer", "إغلاق")}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <Button type="submit" disabled={sendMut.isPending} className="w-full sm:w-auto">
                {sendMut.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {tr("Envoyer le message", "إرسال الرسالة")}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </StoreLayout>
  );
}
