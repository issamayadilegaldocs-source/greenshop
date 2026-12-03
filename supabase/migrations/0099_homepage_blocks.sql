-- 0099: the product rows and banners at the bottom of the home page become editable blocks.
-- Seeded after the existing sections, with the content that was written in the code.
-- Mirrors DEFAULT_TAIL in src/lib/home-config.ts. Safe to run twice.
insert into public.homepage_sections (section_key, title_fr, title_ar, is_enabled, display_order, config)
select v.key, v.fr, v.ar, true,
       (select coalesce(max(display_order), 0) from public.homepage_sections) + v.pos,
       v.config::jsonb
from (values
  (1, 'row_beaute', 'Beauty Deals à Prix Fous ! 💄', 'عروض الجمال بأسعار مذهلة!', '{"slug":"beaute"}'),
  (2, 'banner_tri', 'Trois bannières', 'ثلاث لافتات', '{}'),
  (3, 'row_maison', 'Votre Maison Mérite le Meilleur Prix ! 🏠', 'منزلك يستحق أفضل سعر!', '{"slug":"maison"}'),
  (4, 'banner_wide', 'Grande bannière', 'لافتة عريضة', '{}'),
  (5, 'row_femme', 'Des Promos Qui Ont du Style ! 🔥', 'عروض بأناقة!', '{"slug":"femme","sort":"price_asc","sale":true}'),
  (6, 'row_homme', 'Mode Homme', 'أزياء الرجال', '{"slug":"homme"}'),
  (7, 'row_montres', 'Votre Prochaine Montre Vous Attend ! ⌚', 'ساعتك القادمة بانتظارك!', '{"slug":"montres-homme"}'),
  (8, 'row_parfums', 'Parfums', 'عطور', '{"slug":"parfums-femme"}'),
  (9, 'row_enfants', 'Enfants', 'الأطفال', '{"slug":"enfants"}')
) as v(pos, key, fr, ar, config)
where not exists (
  select 1 from public.homepage_sections s
  where s.section_key like 'row\_%' or s.section_key like 'banner\_%'
);
