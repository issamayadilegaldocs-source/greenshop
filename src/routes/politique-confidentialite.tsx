import { Button } from "@/components/ui/button";
import { setTrackingConsent } from "@/components/store/TrackingConsent";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { storeSettingsQuery } from "@/lib/catalog.functions";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/politique-confidentialite")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeSettingsQuery()),
  head: ({ match }) => ({
    meta: [
      { title: "Politique de confidentialité — Maison Noura" },
      {
        name: "description",
        content:
          "Comment Maison Noura protège vos données personnelles en Tunisie conformément à la loi organique sur la protection des données (INPDP).",
      },
    ],
    links: buildHreflangLinks("/politique-confidentialite", match.search),
  }),
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  const { tr } = useI18n();
  const { data: settings } = useSuspenseQuery(storeSettingsQuery());
  const storeName = settings.store_name || "Maison Noura";

  const blocks = [
    {
      title: tr("1. Données collectées", "1. البيانات التي يتم جمعها"),
      body: tr(
        `Lorsque vous passez commande ou créez un compte sur ${storeName}, nous collectons uniquement les données nécessaires à la livraison et au suivi : nom complet, numéro de téléphone tunisien, gouvernorat, adresse de livraison, adresse e-mail (facultative) et historique de commandes.`,
        `عند إتمام طلب أو إنشاء حساب في ${storeName}، نجمع فقط البيانات الضرورية للتوصيل والمتابعة: الاسم الكامل، رقم الهاتف التونسي، الولاية، عنوان التوصيل، البريد الإلكتروني (اختياري) وسجل الطلبات.`,
      ),
    },
    {
      title: tr("2. Utilisation des données", "2. استخدام البيانات"),
      body: tr(
        "Vos informations servent exclusivement à préparer vos colis, transmettre vos coordonnées au transporteur partenaire pour la livraison, envoyer les notifications de suivi (SMS / WhatsApp / e-mail), gérer vos retours et prévenir les fausses commandes COD.",
        "تُستخدم معلوماتك حصرياً لتجهيز الطرود، وتزويد شركة التوصيل بالعنوان، وإرسال إشعارات التتبع (رسائل قصيرة أو واتساب)، وإدارة الإرجاع، وحماية الخدمة من الطلبات الوهمية.",
      ),
    },
    {
      title: tr("3. Partage et sécurité", "3. المشاركة والأمان"),
      body: tr(
        "Nous ne vendons jamais vos données personnelles à des tiers. L'accès à votre compte est protégé par chiffrement HTTPS et contrôle d'accès strict. Les paiements électroniques en ligne sont traités directement par des prestataires agréés en Tunisie sans stockage de vos numéros de carte sur nos serveurs.",
        "لا نبيع بياناتك الشخصية أبداً لأي طرف ثالث. جميع الاتصالات محمية بتشفير HTTPS وصلاحيات وصول صارمة. تتم معالجة الدفع الإلكتروني مباشرة عبر مزودي الدفع المعتمدين في تونس دون حفظ بيانات بطاقتك لدينا.",
      ),
    },
    {
      title: tr("4. Cookies et préférences", "4. ملفات الارتباط والتفضيلات"),
      body: tr(
        "Nous utilisons le stockage local du navigateur pour mémoriser votre panier, vos favoris et votre langue préférée (Français ou Arabe). Si des outils de mesure publicitaire (ex. Meta Pixel) sont activés, aucune donnée personnelle sensible n'est transmise sans nécessité technique. Si vous arrivez par un lien de campagne, son nom est gardé 30 jours sur votre appareil et enregistré avec votre commande ; refuser la mesure d'audience l'empêche. Si vous acceptez la mesure d'audience, un identifiant aléatoire peut servir à comparer deux versions d'un bouton ; il est effacé de nos données après six mois. Avec ce même accord, un identifiant aléatoire sert à compter les visiteurs et la part qui commande ; il est conservé treize mois. Les erreurs techniques du navigateur sont journalisées sans identifiant pendant 30 jours.",
        "نستخدم التخزين المحلي للمتصفح لحفظ سلة التسوق والمفضلة واللغة المختارة (العربية أو الفرنسية) لتحسين سرعة وتجربة التصفح. إذا وصلت عبر رابط حملة، يُحفظ اسمها 30 يوماً على جهازك ويُسجل مع طلبيتك؛ رفض قياس الجمهور يمنع ذلك. عند قبول قياس الجمهور قد يستعمل معرف عشوائي لمقارنة نسختين من زر، ويحذف بعد ستة أشهر. وبالموافقة نفسها يستعمل معرف عشوائي لإحصاء الزوار ونسبة الطلب ويحفظ ثلاثة عشر شهرا. تسجل الأخطاء التقنية للمتصفح دون معرف لمدة 30 يوما.",
      ),
    },
    {
      title: tr("5. Vos droits (INPDP Tunisie)", "5. حقوقك في حماية المعطيات"),
      body: tr(
        `Conformément à la législation tunisienne relative à la protection des données personnelles, vous pouvez à tout moment demander l'accès, la modification ou la suppression de vos données personnelles en nous écrivant à ${settings.support_email} ou via notre page Contact.`,
        `وفقاً للقانون التونسي لحماية المعطيات الشخصية، يمكنك في أي وقت طلب الاطلاع على بياناتك أو تعديلها أو حذفها عبر مراسلتنا على ${settings.support_email} أو عبر صفحة اتصل بنا.`,
      ),
    },
  ];

  return (
    <StoreLayout>
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="mb-8 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-3xl font-bold md:text-4xl">
              {tr("Politique de confidentialité", "سياسة الخصوصية وحماية البيانات")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr(
                `Protection de vos données personnelles sur ${storeName}`,
                `حماية معطياتك الشخصية في ${storeName}`,
              )}
            </p>
          </div>
        </div>

        <div className="space-y-6 rounded-2xl border bg-card p-6 shadow-card md:p-8">
          {blocks.map((b) => (
            <section key={b.title} className="space-y-2 border-b pb-5 last:border-b-0 last:pb-0">
              <h2 className="text-lg font-semibold">{b.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{b.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-4 text-sm font-medium text-primary">
          <Button variant="outline" size="sm" onClick={() => setTrackingConsent(null)}>
            {tr("Modifier mon choix de mesure d'audience", "تغيير اختياري لقياس الجمهور")}
          </Button>
          <Link to="/desinscription" className="hover:underline">
            {tr("Se désinscrire de la newsletter", "إلغاء الاشتراك في النشرة")}
          </Link>
          <Link to="/cgv" className="hover:underline">
            {tr("Voir les CGV", "الشروط العامة للبيع")}
          </Link>
          <Link to="/contact" className="hover:underline">
            {tr("Contacter le support", "تواصل مع الدعم")}
          </Link>
        </div>
      </div>
    </StoreLayout>
  );
}
