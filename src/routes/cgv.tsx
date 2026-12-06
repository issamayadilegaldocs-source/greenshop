import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, ShieldCheck } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/cgv")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeSettingsQuery()),
  head: ({ match }) => ({
    meta: [
      { title: "Conditions Générales de Vente (CGV) — Maison Noura" },
      {
        name: "description",
        content:
          "Conditions générales de vente en Tunisie (TND TTC), paiement à la livraison, paiement en ligne sécurisé, livraison 24 gouvernorats et retours.",
      },
    ],
    links: buildHreflangLinks("/cgv", match.search),
  }),
  component: CgvPage,
});

function CgvPage() {
  const { tr } = useI18n();
  const { data: settings } = useSuspenseQuery(storeSettingsQuery());
  const storeName = settings.store_name || "Maison Noura";

  const sections = [
    {
      title: tr("1. Objet et champ d'application", "1. الموضوع ونطاق التطبيق"),
      body: tr(
        `Les présentes Conditions Générales de Vente (CGV) régissent l'ensemble des ventes conclues sur la boutique en ligne ${storeName} à destination des clients situés en République Tunisienne. Toute commande validée implique l'acceptation sans réserve des présentes CGV.`,
        `تنظم هذه الشروط العامة للبيع جميع عمليات الشراء التي تتم عبر المتجر الإلكتروني ${storeName} للحرفاء المقيمين في الجمهورية التونسية. يعد تأكيد الطلب موافقة صريحة على هذه الشروط.`,
      ),
    },
    {
      title: tr(
        "2. Produits et prix en Dinar Tunisien (TND)",
        "2. المنتجات والأسعار بالدينار التونسي",
      ),
      body: tr(
        `Tous les prix affichés sur ${storeName} sont exprimés en Dinar Tunisien (TND / DT) toutes taxes comprises (TTC), hors frais de livraison. Les promotions et ventes flash sont valables pendant leur durée affichée et dans la limite des stocks disponibles.`,
        `جميع الأسعار المعروضة في ${storeName} محددة بالدينار التونسي (د.ت) شاملة لجميع الأداءات، باستثناء رسوم التوصيل. العروض والتخفيضات سارية خلال المدة المعلنة وفي حدود المخزون المتاح.`,
      ),
    },
    {
      title: tr("3. Commande et confirmation", "3. الطلب والتأكيد"),
      body: tr(
        "Après validation du panier, un numéro de référence unique est généré pour suivre votre commande. Pour les commandes en paiement à la livraison (COD), notre service client peut vous contacter par téléphone ou WhatsApp afin de confirmer votre adresse et vos disponibilités avant l'expédition.",
        "بعد تأكيد السلة، يتم إنشاء رقم مرجعي فريد لتتبع طلبيتك. بالنسبة لطلبات الدفع عند الاستلام، قد يتواصل معك فريق خدمة الحرفاء عبر الهاتف أو واتساب لتأكيد العنوان قبل الشحن.",
      ),
    },
    {
      title: tr("4. Modalités de paiement", "4. طرق الدفع"),
      body: tr(
        "Vous pouvez régler vos achats soit en espèces à la livraison (COD) directement auprès du livreur, soit par paiement électronique sécurisé en Tunisie (carte bancaire / e-Dinar via Konnect, Flouci, Paymee ou ClicToPay lorsqu'activé), ou en boutique lors d'un retrait Click & Collect.",
        "يمكنك الدفع نقداً عند الاستلام مباشرة للموزع، أو عبر الدفع الإلكتروني الآمن في تونس (بطاقة بنكية أو e-Dinar عبر Konnect أو Flouci أو Paymee أو ClicToPay عند التفعيل)، أو في المتجر عند السحب المباشر.",
      ),
    },
    {
      title: tr("5. Livraison sur les 24 gouvernorats", "5. التوصيل إلى 24 ولاية"),
      body: tr(
        `Les frais de livraison standards sont de ${formatTND(Number(settings.delivery_fee))}. La livraison est offerte dès ${formatTND(Number(settings.free_delivery_threshold))} d'achats. Les délais indicatifs sont de 24 à 48 heures ouvrées sur le Grand Tunis et de 48 à 72 heures sur le reste des gouvernorats.`,
        `تبلغ رسوم التوصيل القياسية ${formatTND(Number(settings.delivery_fee))}، ويكون التوصيل مجانياً ابتداءً من ${formatTND(Number(settings.free_delivery_threshold))}. تتراوح مدة التوصيل بين 24 و48 ساعة في تونس الكبرى و48 إلى 72 ساعة في بقية الولايات.`,
      ),
    },
    {
      title: tr("6. Droit de retour et d'échange", "6. سياسة الإرجاع والاستبدال"),
      body: tr(
        `Vous disposez d'un délai de ${settings.return_window_days} jours calendaires à compter de la réception de votre colis pour demander un échange ou un retour depuis votre espace client, à condition que le produit soit neuf, non utilisé et dans son emballage d'origine complet.`,
        `لديك مهلة ${settings.return_window_days} يوماً من تاريخ استلام الطرد لطلب الإرجاع أو الاستبدال من فضاء الحريف، بشرط أن يكون المنتج في حالته الأصلية وغير مستعمل مع كامل تغليفه الأصلي.`,
      ),
    },
    {
      title: tr("7. Garantie et service après-vente", "7. الضمان وخدمة ما بعد البيع"),
      body: tr(
        "Les produits électroménagers et audio bénéficient de la garantie indiquée sur leur fiche produit. En cas de défaut constaté à la réception, contactez-nous sous 48 heures avec votre numéro de commande et une photo du produit.",
        "تستفيد الأجهزة المنزلية ومنتجات الصوت من الضمان المذكور في بطاقة المنتج. في حال وجود عيب عند الاستلام، يرجى التواصل معنا خلال 48 ساعة مع رقم الطلب وصورة للمنتج.",
      ),
    },
    {
      title: tr("8. Droit applicable et litiges", "8. القانون المعمول به"),
      body: tr(
        `Les présentes CGV sont soumises au droit tunisien. En cas de réclamation, notre équipe privilégie toujours une résolution amiable rapide via ${settings.support_email} ou ${settings.support_phone}.`,
        `تخضع هذه الشروط للقانون التونسي. في حالة أي استفسار أو شكاية، يحرص فريقنا دائماً على إيجاد حل ودي وسريع عبر ${settings.support_email} أو ${settings.support_phone}.`,
      ),
    },
  ];

  return (
    <StoreLayout>
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="mb-8 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-3xl font-bold md:text-4xl">
              {tr("Conditions Générales de Vente", "الشروط العامة للبيع")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr(
                `${storeName} — Boutique en ligne Tunisie (TND TTC)`,
                `${storeName} — متجر إلكتروني في تونس (بالدينار التونسي)`,
              )}
            </p>
          </div>
        </div>

        <div className="space-y-6 rounded-2xl border bg-card p-6 shadow-card md:p-8">
          {sections.map((s) => (
            <section key={s.title} className="space-y-2 border-b pb-5 last:border-b-0 last:pb-0">
              <h2 className="text-lg font-semibold">{s.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/40 p-4 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            {tr("Une question sur nos conditions ?", "هل لديك سؤال حول شروط البيع؟")}
          </div>
          <div className="flex gap-4 font-medium text-primary">
            <Link to="/livraison-retours" className="hover:underline">
              {tr("Livraison & Retours", "التوصيل والإرجاع")}
            </Link>
            <Link to="/contact" className="hover:underline">
              {tr("Nous contacter", "اتصل بنا")}
            </Link>
          </div>
        </div>
      </div>
    </StoreLayout>
  );
}
