import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Banknote, Clock, MapPin, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { buildFaqJsonLd, buildHreflangLinks } from "@/lib/growth/seo";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/livraison-retours")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeSettingsQuery()),
  head: ({ match }) => ({
    meta: [
      { title: "Livraison, Retours & FAQ — Maison Noura" },
      {
        name: "description",
        content:
          "Frais et délais de livraison sur les 24 gouvernorats de Tunisie, paiement à la livraison (COD), retours simples et réponses aux questions fréquentes.",
      },
    ],
    links: buildHreflangLinks("/livraison-retours", match.search),
  }),
  component: ShippingReturnsFaqPage,
});

function ShippingReturnsFaqPage() {
  const { tr } = useI18n();
  const { data: settings } = useSuspenseQuery(storeSettingsQuery());

  const fee = formatTND(Number(settings.delivery_fee));
  const freeThreshold = formatTND(Number(settings.free_delivery_threshold));

  const faqs = [
    {
      q: tr("Quels sont les délais de livraison en Tunisie ?", "ما هي مدة التوصيل في تونس؟"),
      a: tr(
        "Grand Tunis (Tunis, Ariana, Ben Arous, Manouba) : 24 à 48 heures ouvrées. Autres gouvernorats : 48 à 72 heures ouvrées après confirmation de la commande.",
        "تونس الكبرى (تونس، أريانة، بن عروس، منوبة): من 24 إلى 48 ساعة عمل. بقية الولايات: من 48 إلى 72 ساعة عمل بعد تأكيد الطلبية.",
      ),
    },
    {
      q: tr(
        "Puis-je payer à la livraison sans carte bancaire ?",
        "هل يمكنني الدفع عند الاستلام بدون بطاقة بنكية؟",
      ),
      a: tr(
        "Oui ! Le paiement en espèces à la livraison (COD) est disponible dans les 24 gouvernorats. Vous payez directement au livreur lors de la réception de votre colis.",
        "نعم! الدفع نقداً عند الاستلام متوفر في جميع الولايات الـ 24. تدفع مباشرة للموزع عند استلام طردك.",
      ),
    },
    {
      q: tr("Comment suivre l'avancement de ma commande ?", "كيف أتتبع حالة طلبيتي؟"),
      a: tr(
        "Rendez-vous sur la page « Suivre ma commande » avec votre référence (ex. MN-...) et votre numéro de téléphone, ou connectez-vous à votre espace « Mes commandes ».",
        "توجه إلى صفحة «تتبع طلبيتي» وأدخل الرقم المرجعي ورقم هاتفك، أو سجل الدخول إلى صفحة «طلبياتي».",
      ),
    },
    {
      q: tr("Comment fonctionne le retour ou l'échange ?", "كيف يتم الإرجاع أو الاستبدال؟"),
      a: tr(
        `Vous avez ${settings.return_window_days} jours après livraison pour demander un échange de taille/couleur ou un retour. L'article doit être intact et dans son emballage d'origine.`,
        `لديك ${settings.return_window_days} يوماً بعد الاستلام لطلب استبدال المقاس أو اللون أو الإرجاع، بشرط أن يكون المنتج سليماً وفي تغليفه الأصلي.`,
      ),
    },
    {
      q: tr("Proposez-vous le retrait en magasin (Click & Collect) ?", "هل يتوفر السحب من المتجر؟"),
      a: tr(
        "Oui, lors de la validation de votre panier, vous pouvez choisir la livraison à domicile ou le retrait gratuit (Click & Collect) dans nos entrepôts / points de vente disponibles.",
        "نعم، عند تأكيد السلة يمكنك اختيار التوصيل إلى المنزل أو السحب المجاني المباشر من نقاط البيع والمستودعات المتاحة.",
      ),
    },
    {
      q: tr(
        "Comment utiliser un code promo ou mes points de fidélité ?",
        "كيف أستعمل رمز التخفيض أو نقاط الولاء؟",
      ),
      a: tr(
        "Dans la page Panier, saisissez votre code promo ou votre carte cadeau avant de confirmer la commande. Chaque commande livrée vous fait aussi gagner des points de fidélité convertibles en remise.",
        "في صفحة السلة، أدخل رمز التخفيض أو بطاقة الهدية قبل تأكيد الطلب. كما تكسب نقاط ولاء مع كل طلبية مسلمة يمكنك تحويلها إلى تخفيضات.",
      ),
    },
  ];

  return (
    <StoreLayout>
      <JsonLd data={buildFaqJsonLd(faqs)} />
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold md:text-4xl">
            {tr("Livraison, Retours & FAQ", "التوصيل، الإرجاع والأسئلة الشائعة")}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {tr(
              "Tout savoir sur la livraison partout en Tunisie, le paiement à la réception et notre politique d'échange.",
              "كل ما تحتاج معرفته حول التوصيل في جميع أنحاء تونس، الدفع عند الاستلام وسياسة الإرجاع.",
            )}
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border bg-card p-5 shadow-card">
            <Truck className="h-5 w-5 text-primary" />
            <p className="mt-3 text-sm font-semibold">{tr("Tarif national", "تعريفة وطنية")}</p>
            <p className="mt-1 text-2xl font-bold text-primary">{fee}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {tr(`Offerte dès ${freeThreshold}`, `مجانية ابتداءً من ${freeThreshold}`)}
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 shadow-card">
            <Clock className="h-5 w-5 text-primary" />
            <p className="mt-3 text-sm font-semibold">{tr("Délais rapides", "توصيل سريع")}</p>
            <p className="mt-1 text-2xl font-bold">24–72h</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {tr("Tunis 24–48h · Régions 48–72h", "تونس 24–48 ساعة · الجهات 48–72 ساعة")}
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 shadow-card">
            <Banknote className="h-5 w-5 text-primary" />
            <p className="mt-3 text-sm font-semibold">{tr("Paiement flexible", "دفع مرن")}</p>
            <p className="mt-1 text-2xl font-bold">COD / TN</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {tr("Espèces à la livraison ou en ligne", "نقداً عند الاستلام أو إلكترونياً")}
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 shadow-card">
            <RotateCcw className="h-5 w-5 text-primary" />
            <p className="mt-3 text-sm font-semibold">
              {tr("Retours & Échanges", "إرجاع واستبدال")}
            </p>
            <p className="mt-1 text-2xl font-bold">
              {settings.return_window_days} {tr("jours", "يوماً")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {tr("Demande directe en ligne", "طلب مباشر من الموقع")}
            </p>
          </div>
        </div>

        <section className="mt-10 rounded-2xl border bg-card p-6 shadow-card">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">
              {tr("Zones desservies (24 gouvernorats)", "الولايات المغطاة (24 ولاية)")}
            </h2>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {(settings.delivery_cities ?? []).map((city) => (
              <span
                key={city}
                className="rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium"
              >
                {city}
              </span>
            ))}
          </div>
        </section>

        <section className="mt-10 rounded-2xl border bg-card p-6 shadow-card md:p-8">
          <h2 className="text-xl font-semibold">
            {tr("Questions fréquentes (FAQ)", "الأسئلة الشائعة")}
          </h2>
          <Accordion type="single" collapsible className="mt-4">
            {faqs.map((item, idx) => (
              <AccordionItem key={item.q} value={`faq-${idx}`}>
                <AccordionTrigger className="text-start text-sm font-semibold">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-primary-soft/50 p-6">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <div>
              <p className="font-semibold">
                {tr("Besoin d'aide pour une commande ?", "هل تحتاج مساعدة في طلبيتك؟")}
              </p>
              <p className="text-sm text-muted-foreground">
                {tr(
                  "Notre équipe en Tunisie vous répond rapidement par WhatsApp ou formulaire.",
                  "فريقنا في تونس يجيبك بسرعة عبر واتساب أو استمارة التواصل.",
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/track-order">{tr("Suivre ma commande", "تتبع طلبيتي")}</Link>
            </Button>
            <Button asChild>
              <Link to="/contact">{tr("Nous contacter", "اتصل بنا")}</Link>
            </Button>
          </div>
        </div>
      </div>
    </StoreLayout>
  );
}
