-- ============================================================================
-- 0038_growth_blog_cms_influencers_email.sql
-- Blog SEO, Free CMS Pages, Influencer Commissions (IG/TikTok TN) & Email Config
-- ============================================================================

-- 1) Blog Posts (Bilingual FR/AR + SEO metadata)
CREATE TABLE IF NOT EXISTS public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'guides',
  title_fr text NOT NULL,
  title_ar text,
  excerpt_fr text NOT NULL DEFAULT '',
  excerpt_ar text,
  content_fr text NOT NULL DEFAULT '',
  content_ar text,
  cover_image text,
  author_name text NOT NULL DEFAULT 'Équipe Maison Noura',
  seo_title_fr text,
  seo_title_ar text,
  seo_description_fr text,
  seo_description_ar text,
  seo_keywords text[] NOT NULL DEFAULT '{}',
  is_published boolean NOT NULL DEFAULT true,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_published
  ON public.blog_posts (published_at DESC)
  WHERE is_published = true;

ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blog_posts_public_read" ON public.blog_posts;
CREATE POLICY "blog_posts_public_read"
  ON public.blog_posts FOR SELECT TO anon, authenticated
  USING (is_published = true OR is_staff());

DROP POLICY IF EXISTS "blog_posts_staff_all" ON public.blog_posts;
CREATE POLICY "blog_posts_staff_all"
  ON public.blog_posts FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT ON TABLE public.blog_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.blog_posts TO authenticated;

-- 2) Free CMS Pages (Bilingual FR/AR + SEO metadata)
CREATE TABLE IF NOT EXISTS public.cms_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_fr text NOT NULL,
  title_ar text,
  content_fr text NOT NULL DEFAULT '',
  content_ar text,
  seo_title_fr text,
  seo_description_fr text,
  show_in_footer boolean NOT NULL DEFAULT true,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cms_pages_public_read" ON public.cms_pages;
CREATE POLICY "cms_pages_public_read"
  ON public.cms_pages FOR SELECT TO anon, authenticated
  USING (is_published = true OR is_staff());

DROP POLICY IF EXISTS "cms_pages_staff_all" ON public.cms_pages;
CREATE POLICY "cms_pages_staff_all"
  ON public.cms_pages FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT ON TABLE public.cms_pages TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.cms_pages TO authenticated;

-- 3) Influencer & Affiliate Partners (Instagram / TikTok / YouTube Tunisie)
CREATE TABLE IF NOT EXISTS public.influencer_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  handle text NOT NULL,
  platform text NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'tiktok', 'youtube', 'facebook')),
  promo_code text NOT NULL UNIQUE,
  commission_pct numeric(5,2) NOT NULL DEFAULT 10 CHECK (commission_pct >= 0 AND commission_pct <= 50),
  fixed_fee_tnd numeric(12,3) NOT NULL DEFAULT 0,
  paid_commission_tnd numeric(12,3) NOT NULL DEFAULT 0,
  phone text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_influencer_promo_code ON public.influencer_partners (promo_code);

ALTER TABLE public.influencer_partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "influencer_partners_staff_all" ON public.influencer_partners;
CREATE POLICY "influencer_partners_staff_all"
  ON public.influencer_partners FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.influencer_partners TO authenticated;

-- 4) Transactional Email Provider Settings (Resend / Brevo)
CREATE TABLE IF NOT EXISTS public.email_provider_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider text NOT NULL DEFAULT 'resend' CHECK (provider IN ('resend', 'brevo', 'none')),
  api_key text,
  from_email text NOT NULL DEFAULT 'commandes@maisonnoura.tn',
  from_name text NOT NULL DEFAULT 'Maison Noura',
  auto_order_confirmation boolean NOT NULL DEFAULT true,
  auto_invoice_on_ship boolean NOT NULL DEFAULT true,
  auto_abandoned_cart boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_provider_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_provider_settings_staff_all" ON public.email_provider_settings;
CREATE POLICY "email_provider_settings_staff_all"
  ON public.email_provider_settings FOR ALL TO authenticated
  USING (is_staff())
  WITH CHECK (is_staff());

GRANT SELECT, INSERT, UPDATE ON TABLE public.email_provider_settings TO authenticated;

INSERT INTO public.email_provider_settings (id, provider, from_email, from_name)
VALUES (1, 'resend', 'commandes@maisonnoura.tn', 'Maison Noura')
ON CONFLICT (id) DO NOTHING;

-- Seed initial SEO blog articles & CMS pages
INSERT INTO public.blog_posts (
  slug, category, title_fr, title_ar, excerpt_fr, excerpt_ar, content_fr, content_ar,
  cover_image, seo_title_fr, seo_description_fr, seo_keywords, is_published
) VALUES
(
  'guide-friteuse-sans-huile-air-fryer-tunisie',
  'electromenager',
  'Comment choisir sa friteuse sans huile (Air Fryer) en Tunisie en 2026 ?',
  'كيف تختار القلاية الهوائية (Air Fryer) المناسبة في تونس؟',
  'Capacité, puissance, consommation électrique et prix en TND : notre guide complet pour bien choisir votre Air Fryer en Tunisie.',
  'السعة، القدرة، استهلاك الكهرباء والسعر بالدينار التونسي: دليلك الشامل لاختيار القلاية الهوائية.',
  E'## Pourquoi l''Air Fryer est devenu indispensable dans les cuisines tunisiennes\n\nLa friteuse sans huile permet de préparer des plats croustillants (frites, bricks légers, poulet rôti, légumes grillés) avec jusqu''à 85 % d''huile en moins. En plus du gain santé, la cuisson est 2 fois plus rapide qu''un four classique.\n\n## Les 4 critères clés avant d''acheter en Tunisie\n\n1. **La capacité (Litres)** : Pour 1 à 2 personnes, 3,5 L suffisent. Pour une famille tunisienne de 3 à 5 personnes, choisissez **4,5 L à 6 L** comme notre AirPure 4,5 L.\n2. **La puissance (Watts)** : Privilégiez au moins **1400 W à 1500 W** pour obtenir un vrai dorage uniforme sans dessécher les aliments.\n3. **Le revêtement antiadhésif** : Un panier amovible facile à nettoyer au quotidien est essentiel.\n4. **La garantie locale & SAV en Tunisie** : Achetez toujours auprès d''une boutique offrant une garantie claire et un paiement sécurisé à la livraison (COD).\n\n## Quel budget prévoir en Dinar Tunisien (TND) ?\n\nComptez entre **250 DT et 350 DT** pour un modèle fiable 4,5 L garanti 2 ans avec livraison sur les 24 gouvernorats.',
  E'## لماذا أصبحت القلاية الهوائية أساسية في المطبخ التونسي؟\n\nتسمح القلاية الهوائية بطهي الأطعمة المقرمشة بنسبة زيت أقل تصل إلى 85٪ وبسرعة مضاعفة مقارنة بالفرن التقليدي.\n\n## أهم 4 معايير قبل الشراء في تونس\n\n1. **السعة باللتر**: لعائلة من 3 إلى 5 أفراد يُنصح بسعة **4.5 إلى 6 لتر**.\n2. **القدرة الكهربائية**: اختر 1400 إلى 1500 واط لطهي متوازن وسريع.\n3. **سهولة التنظيف**: سلة قابلة للإزالة بطبقة مانعة للالتصاق.\n4. **الضمان والتوصيل**: اختر متجراً موثوقاً يوفر الدفع عند الاستلام وضماناً محلياً.',
  '/demo/air-fryer.jpg',
  'Guide Air Fryer Tunisie 2026 : Prix TND & Conseils — Maison Noura',
  'Comment choisir sa friteuse sans huile (Air Fryer) en Tunisie : capacité 4,5L, puissance 1500W, prix en TND et livraison 24 gouvernorats.',
  ARRAY['air fryer tunisie', 'friteuse sans huile prix tunisie', 'electromenager tunisie', 'paiement a la livraison'],
  true
),
(
  'choisir-casque-bluetooth-anc-tunisie',
  'audio',
  'Casque Bluetooth ANC : comment choisir le meilleur son pour le travail et les voyages ?',
  'سماعات البلوتوث بعزل الضوضاء ANC: دليلك للاختيار الأمثل',
  'Réduction de bruit active, autonomie 40h, confort des coussinets et connexion Bluetooth 5.3 : tout savoir avant d''acheter.',
  'عزل الضوضاء النشط، عمر البطارية 40 ساعة، الراحة والاتصال عبر بلوتوث 5.3.',
  E'## Comprendre la réduction de bruit active (ANC)\n\nQue vous travailliez en open-space à Tunis, dans un café ou dans les transports, la technologie ANC filtre les bruits ambiants graves pour vous permettre de rester concentré sans monter le volume.\n\n## Autonomie & confort longue durée\n\nUn bon casque sans fil doit offrir **au moins 30 à 40 heures d''autonomie** avec charge rapide USB-C et des coussinets souples qui ne chauffent pas les oreilles.\n\n## Pourquoi acheter sur Maison Noura ?\n\nTous nos équipements audio (Casque Aura ANC, Nuage Buds, Brise Mini) sont couverts par une **garantie 2 ans** et livrés en 24 à 72h partout en Tunisie.',
  E'## ما هي ميزة عزل الضوضاء النشط ANC؟\n\nتساعد تقنية عزل الضوضاء على تقليل الأصوات المحيطة أثناء العمل أو الدراسة أو السفر للاستمتاع بصوت نقي دون الحاجة لرفع الصوت.\n\n## عمر البطارية والراحة\n\nاختر سماعة توفر بطارية تدوم من 30 إلى 40 ساعة مع شحن سريع USB-C وضمان لمدة سنتين في تونس.',
  '/demo/casque-audio.jpg',
  'Meilleur Casque Bluetooth ANC en Tunisie — Guide Audio Maison Noura',
  'Comparatif et guide d''achat casque sans fil Bluetooth ANC en Tunisie : autonomie 40h, garantie 2 ans, prix en TND et livraison rapide.',
  ARRAY['casque bluetooth tunisie', 'casque anc tunisie', 'audio sans fil tunisie'],
  true
),
(
  'reussir-son-espresso-maison-tunisie',
  'electromenager',
  'Réussir un vrai espresso crémeux à la maison : 5 astuces de barista',
  '5 أسرار لتحضير قهوة إسبريسو مثالية في المنزل',
  'Pression 15 bars, mouture, température de l''eau et entretien : transformez votre cuisine en coffee shop à Tunis, Sousse ou Sfax.',
  'ضغط 15 بار، درجة الطحن وحرارة الماء: استمتع بقهوة إسبريسو احترافية في منزلك.',
  E'## 1. La pression idéale : 15 bars\n\nUne extraction riche en crema dorée demande une pression stable de 15 bars et une montée en température rapide (1350 W).\n\n## 2. Une eau filtrée et une tasse préchauffée\n\nEn Tunisie, l''eau du robinet peut être calcaire : utilisez de l''eau filtrée ou minérale peu calcaire pour préserver votre machine et révéler les arômes du café.\n\n## 3. Le tassage régulier\n\nTassez la mouture de façon droite et uniforme sans forcer excessivement pour que l''extraction dure environ 25 secondes.',
  E'## 1. الضغط المثالي 15 بار\n\nللحصول على كريمة غنية وذهبية، تحتاج آلة القهوة إلى ضغط مستقر بقوة 15 بار.\n\n## 2. جودة الماء وتسخين الفنجان\n\nاستخدم ماءً مفلترًا للحفاظ على الآلة وإبراز نكهة القهوة الأصلية.',
  '/demo/machine-espresso.jpg',
  'Réussir son Espresso à la Maison en Tunisie — Guide Barista',
  '5 conseils pratiques pour réussir votre espresso maison en Tunisie avec une machine 15 bars. Livraison 24 gouvernorats et garantie 2 ans.',
  ARRAY['machine espresso tunisie', 'café maison tunisie', 'machine a cafe prix tnd'],
  true
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cms_pages (
  slug, title_fr, title_ar, content_fr, content_ar, seo_title_fr, seo_description_fr, show_in_footer, is_published
) VALUES
(
  'a-propos',
  'À propos de Maison Noura',
  'من نحن — دار نورة',
  E'## Une maison tunisienne dédiée à l''essentiel du quotidien\n\n**Maison Noura** sélectionne avec exigence des pièces de mode, d''audio, de petit électroménager et d''art de la table pensées pour durer.\n\n## Nos engagements en Tunisie\n\n- **Qualité vérifiée** avant chaque expédition depuis nos entrepôts.\n- **Livraison rapide 24–72h** dans les 24 gouvernorats de Tunisie.\n- **Paiement en toute sérénité** : en espèces à la livraison (COD) ou en ligne en Dinar Tunisien (TND).\n- **Service client humain** joignable 6j/7 par téléphone et WhatsApp.',
  E'## دار نورة: أناقة وجودة لكل يوم في تونس\n\nتختار **دار نورة** بعناية منتجات الأزياء، الصوتيات، الأجهزة المنزلية والديكور لتجمع بين الجودة العالية والتصميم الأنيق.\n\n## التزاماتنا\n\n- توصيل سريع خلال 24 إلى 72 ساعة إلى 24 ولاية.\n- دفع آمن عند الاستلام أو إلكترونياً بالدينار التونسي.\n- خدمة حرفاء متوفرة 6 أيام في الأسبوع عبر الهاتف وواتساب.',
  'À propos de Maison Noura — Boutique en ligne Tunisie',
  'Découvrez l''histoire et les engagements de Maison Noura : mode, audio, électroménager et déco livrés partout en Tunisie avec paiement à la livraison.',
  true,
  true
),
(
  'guide-tailles',
  'Guide des tailles (Mode Femme & Homme)',
  'دليل المقاسات (أزياء النساء والرجال)',
  E'## Comment bien prendre vos mesures\n\nUtilisez un mètre ruban souple sans serrer autour du tour de poitrine, du tour de taille et du tour de hanches.\n\n## Correspondance des tailles standards\n\n- **XS** : Poitrine 82–86 cm · Taille 64–68 cm\n- **S** : Poitrine 86–90 cm · Taille 68–72 cm\n- **M** : Poitrine 90–96 cm · Taille 72–78 cm\n- **L** : Poitrine 96–102 cm · Taille 78–84 cm\n- **XL** : Poitrine 102–110 cm · Taille 84–92 cm\n\n## Un doute entre deux tailles ?\n\nÉcrivez-nous directement sur WhatsApp : notre équipe vous conseille en 2 minutes, et **l''échange de taille est accepté sous 14 jours**.',
  E'## كيف تختار مقاسك الصحيح؟\n\n- **XS**: الصدر 82–86 سم · الخصر 64–68 سم\n- **S**: الصدر 86–90 سم · الخصر 68–72 سم\n- **M**: الصدر 90–96 سم · الخصر 72–78 سم\n- **L**: الصدر 96–102 سم · الخصر 78–84 سم\n- **XL**: الصدر 102–110 سم · الخصر 84–92 سم\n\nفي حالة التردد بين مقاسين، تواصل معنا على واتساب مع إمكانية الاستبدال خلال 14 يوماً.',
  'Guide des tailles Femme & Homme — Maison Noura Tunisie',
  'Consultez notre guide des tailles XS à XL pour bien choisir vos vêtements Maison Noura en Tunisie. Échange facile sous 14 jours.',
  true,
  true
)
ON CONFLICT (slug) DO NOTHING;
