-- 0106: legal notice and payment pages (cahier des charges §3.1), editable in the CMS like the others.
-- Legal identifiers are left as "À renseigner": only the owner can supply them. Safe to run twice.
insert into public.cms_pages (slug, title_fr, title_ar, content_fr, content_ar, show_in_footer, is_published)
values
(
  'mentions-legales',
  'Mentions légales',
  'الإشعارات القانونية',
  E'## Éditeur du site\n\n- Raison sociale : À renseigner\n- Forme juridique : À renseigner\n- Adresse du siège : À renseigner\n- Matricule fiscal : À renseigner\n- Registre national des entreprises : À renseigner\n- Responsable de la publication : À renseigner\n\n## Contact\n\nUtilisez la page Contact de la boutique.\n\n## Hébergement\n\nSite hébergé par Vercel Inc. Données hébergées par Supabase.\n\n## Propriété intellectuelle\n\nLes textes, photos et logos de ce site ne peuvent pas être reproduits sans accord écrit de l''éditeur.',
  E'## ناشر الموقع\n\n- الاسم الاجتماعي: يُستكمل\n- الشكل القانوني: يُستكمل\n- عنوان المقر: يُستكمل\n- المعرف الجبائي: يُستكمل\n- السجل الوطني للمؤسسات: يُستكمل\n- مدير النشر: يُستكمل\n\n## الاتصال\n\nاستعملوا صفحة الاتصال بالمتجر.\n\n## الاستضافة\n\nالموقع مستضاف لدى Vercel Inc. والبيانات لدى Supabase.\n\n## الملكية الفكرية\n\nلا يجوز نسخ نصوص أو صور أو شعارات الموقع دون موافقة كتابية من الناشر.',
  true, true
),
(
  'paiement',
  'Paiement',
  'الدفع',
  E'## Paiement à la livraison\n\nVous réglez en espèces au livreur, à la réception du colis. Le montant à payer figure sur votre récapitulatif de commande.\n\n## Autres moyens de paiement\n\nSeuls les moyens de paiement proposés au moment de la commande sont disponibles.\n\n## Prix\n\nLes prix sont affichés en dinar tunisien (TND). Les frais de livraison sont indiqués avant la validation.\n\n## Remboursement\n\nLes conditions de retour et de remboursement figurent sur la page Livraison et retours.',
  E'## الدفع عند الاستلام\n\nتدفعون نقداً لعون التوصيل عند استلام الطرد. المبلغ مذكور في ملخص الطلب.\n\n## وسائل دفع أخرى\n\nلا تتوفر إلا وسائل الدفع المقترحة عند تأكيد الطلب.\n\n## الأسعار\n\nالأسعار بالدينار التونسي، وتظهر مصاريف التوصيل قبل التأكيد.\n\n## الاسترجاع\n\nشروط الإرجاع واسترجاع المبلغ مبينة في صفحة التوصيل والإرجاع.',
  true, true
)
on conflict (slug) do nothing;
