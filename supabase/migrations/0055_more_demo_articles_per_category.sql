-- 2 more demo articles per sub-category (see 0054). Additive and idempotent.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      ('vetements-femme-3','vetements-femme','Robe longue satinée - Rouge','فستان ساتان طويل - أحمر','Atelier Soleil',159.000,119.000,71.550,'https://images.pexels.com/photos/38962062/pexels-photo-38962062.jpeg?auto=compress&cs=tinysrgb&w=900',false,26),
      ('vetements-femme-4','vetements-femme','Ensemble soirée - Noir','طقم سهرة - أسود','Atelier Soleil',189.000,null,85.050,'https://images.pexels.com/photos/19152363/pexels-photo-19152363.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
      ('pantalons-jeans-femme-3','pantalons-jeans-femme','Jean taille haute - Bleu clair','جينز مرتفع الخصر - أزرق فاتح','Urban Lab',115.000,89.000,51.750,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,27),
      ('pantalons-jeans-femme-4','pantalons-jeans-femme','Jean droit - Noir','جينز مستقيم - أسود','Urban Lab',105.000,null,47.250,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-femme-3','chaussures-femme','Baskets montantes - Blanc','حذاء رياضي عالي - أبيض','Urban Lab',155.000,119.000,69.750,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-femme-4','chaussures-femme','Baskets confort - Beige','حذاء رياضي مريح - بيج','Urban Lab',129.000,null,58.050,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
      ('montres-femme-3','montres-femme','Montre minimaliste - Argent','ساعة بسيطة - فضي','Chrono Tunis',169.000,129.000,76.050,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,29),
      ('montres-femme-4','montres-femme','Montre cadran bleu','ساعة بميناء أزرق','Chrono Tunis',199.000,null,89.550,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
      ('sport-femme-3','sport-femme','Ensemble sport - Bleu','طقم رياضي - أزرق','Active Lab',119.000,89.000,53.550,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,30),
      ('sport-femme-4','sport-femme','Legging seamless - Noir','ليجين بدون خياطة - أسود','Active Lab',59.000,null,26.550,'https://images.pexels.com/photos/8483347/pexels-photo-8483347.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('lingerie-3','lingerie','Soutien-gorge dentelle - Noir','صدرية دانتيل - أسود','Douceur',55.000,45.000,24.750,'https://images.pexels.com/photos/14192241/pexels-photo-14192241.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('lingerie-4','lingerie','Ensemble lingerie - Blanc','طقم ملابس داخلية - أبيض','Douceur',95.000,null,42.750,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
      ('parfums-femme-3','parfums-femme','Eau de parfum Fleur - 30 ml','عطر الزهور - 30 مل','Maison Noura Beauté',99.000,79.000,44.550,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,32),
      ('parfums-femme-4','parfums-femme','Eau de parfum Ambre - 75 ml','عطر العنبر - 75 مل','Maison Noura Beauté',179.000,null,80.550,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
      ('accessoires-femme-3','accessoires-femme','Sac bandoulière cuir - Marron','حقيبة جلد بحمالة - بني','Atelier Soleil',189.000,149.000,85.050,'https://images.pexels.com/photos/31450726/pexels-photo-31450726.jpeg?auto=compress&cs=tinysrgb&w=900',false,33),
      ('accessoires-femme-4','accessoires-femme','Sac à main structuré','حقيبة يد مهيكلة','Atelier Soleil',169.000,null,76.050,'https://images.pexels.com/photos/6650009/pexels-photo-6650009.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('vetements-homme-3','vetements-homme','Chemise lin - Écru','قميص كتان - عاجي','Urban Lab',99.000,79.000,44.550,'/demo/chemise-lin.jpg',false,34),
      ('vetements-homme-4','vetements-homme','Polo piqué - Blanc','بولو قطن - أبيض','Urban Lab',59.000,null,26.550,'/demo/tshirt-coton-bio.jpg',false,35),
      ('pantalons-jeans-homme-3','pantalons-jeans-homme','Jean slim - Noir','جينز سليم - أسود','Urban Lab',115.000,89.000,51.750,'https://images.pexels.com/photos/4109797/pexels-photo-4109797.jpeg?auto=compress&cs=tinysrgb&w=900',false,35),
      ('pantalons-jeans-homme-4','pantalons-jeans-homme','Jean regular - Bleu','جينز عادي - أزرق','Urban Lab',99.000,null,44.550,'https://images.pexels.com/photos/1082529/pexels-photo-1082529.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
      ('chaussures-homme-3','chaussures-homme','Mocassins cuir - Marron','موكاسان جلد - بني','Chrono Tunis',179.000,139.000,80.550,'https://images.pexels.com/photos/186035/pexels-photo-186035.jpeg?auto=compress&cs=tinysrgb&w=900',false,36),
      ('chaussures-homme-4','chaussures-homme','Chaussures de ville - Noir','حذاء رسمي - أسود','Chrono Tunis',199.000,null,89.550,'https://images.pexels.com/photos/7034913/pexels-photo-7034913.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('montres-homme-3','montres-homme','Montre automatique - Acier','ساعة أوتوماتيك - فولاذ','Chrono Tunis',329.000,259.000,148.050,'https://images.pexels.com/photos/128206/pexels-photo-128206.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('montres-homme-4','montres-homme','Montre cadran bleu - Homme','ساعة بميناء أزرق - رجالي','Chrono Tunis',219.000,null,98.550,'https://images.pexels.com/photos/15921384/pexels-photo-15921384.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
      ('sport-homme-3','sport-homme','Baskets training - Blanc','حذاء تدريب - أبيض','Active Lab',149.000,115.000,67.050,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,38),
      ('sport-homme-4','sport-homme','Sweat sport zippé','سويت رياضي بسحاب','Active Lab',89.000,null,40.050,'/demo/sweat-capuche.jpg',false,39),
      ('parfums-homme-3','parfums-homme','Eau de parfum Cuir - 100 ml','عطر الجلد - 100 مل','Maison Noura Beauté',209.000,169.000,94.050,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,39),
      ('parfums-homme-4','parfums-homme','Coffret parfum homme','علبة عطر رجالي','Maison Noura Beauté',159.000,null,71.550,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('accessoires-homme-3','accessoires-homme','Sac bandoulière homme','حقيبة كتف رجالية','Chrono Tunis',129.000,99.000,58.050,'https://images.pexels.com/photos/19354496/pexels-photo-19354496.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('accessoires-homme-4','accessoires-homme','Portefeuille cuir - Marron','محفظة جلد - بني','Chrono Tunis',69.000,null,31.050,'https://images.pexels.com/photos/34479698/pexels-photo-34479698.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
      ('vetements-enfants-3','vetements-enfants','Sweat enfant - Gris','سويت أطفال - رمادي','Petit Nuage',49.000,39.000,22.050,'https://images.pexels.com/photos/34043981/pexels-photo-34043981.jpeg?auto=compress&cs=tinysrgb&w=900',false,41),
      ('vetements-enfants-4','vetements-enfants','Tenue enfant - Denim','طقم أطفال - جينز','Petit Nuage',59.000,null,26.550,'https://images.pexels.com/photos/11764577/pexels-photo-11764577.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
      ('chaussures-enfants-3','chaussures-enfants','Baskets enfant - Bleu','حذاء رياضي للأطفال - أزرق','Petit Nuage',65.000,49.000,29.250,'https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',false,42),
      ('chaussures-enfants-4','chaussures-enfants','Chaussures premiers pas','حذاء للخطوات الأولى','Petit Nuage',45.000,null,20.250,'https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('jouets-3','jouets','Jeu de blocs en bois','لعبة مكعبات خشبية','Petit Nuage',45.000,35.000,20.250,'https://images.pexels.com/photos/3662649/pexels-photo-3662649.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('jouets-4','jouets','Dinosaures en bois - Set','ديناصورات خشبية - مجموعة','Petit Nuage',39.000,null,17.550,'https://images.pexels.com/photos/3661389/pexels-photo-3661389.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
      ('maquillage-3','maquillage','Palette neutre - 12 teintes','باليت ألوان محايدة - 12 لون','Maison Noura Beauté',59.000,45.000,26.550,'https://images.pexels.com/photos/4702570/pexels-photo-4702570.jpeg?auto=compress&cs=tinysrgb&w=900',false,44),
      ('maquillage-4','maquillage','Palette yeux - Rose','باليت عيون - وردي','Maison Noura Beauté',65.000,null,29.250,'https://images.pexels.com/photos/5403545/pexels-photo-5403545.jpeg?auto=compress&cs=tinysrgb&w=900',false,45),
      ('soins-visage-3','soins-visage','Crème de nuit - 50 ml','كريم ليلي - 50 مل','Maison Noura Beauté',69.000,55.000,31.050,'https://images.pexels.com/photos/5911992/pexels-photo-5911992.jpeg?auto=compress&cs=tinysrgb&w=900',false,45),
      ('soins-visage-4','soins-visage','Crème éclat - 30 ml','كريم الإشراق - 30 مل','Maison Noura Beauté',49.000,null,22.050,'https://images.pexels.com/photos/11423198/pexels-photo-11423198.jpeg?auto=compress&cs=tinysrgb&w=900',false,46),
      ('parfums-beaute-3','parfums-beaute','Eau de parfum Rose - 30 ml','عطر الورد - 30 مل','Maison Noura Beauté',99.000,79.000,44.550,'https://images.pexels.com/photos/35824747/pexels-photo-35824747.jpeg?auto=compress&cs=tinysrgb&w=900',false,46),
      ('parfums-beaute-4','parfums-beaute','Coffret cadeau parfum','علبة هدية عطر','Maison Noura Beauté',189.000,null,85.050,'https://images.pexels.com/photos/1653085/pexels-photo-1653085.jpeg?auto=compress&cs=tinysrgb&w=900',false,47),
      ('cheveux-3','cheveux','Shampoing réparateur','شامبو مصلح','Maison Noura Beauté',39.000,29.000,17.550,'https://images.pexels.com/photos/29611521/pexels-photo-29611521.jpeg?auto=compress&cs=tinysrgb&w=900',false,47),
      ('cheveux-4','cheveux','Soin cheveux - Coffret 3','عناية بالشعر - علبة 3','Maison Noura Beauté',89.000,null,40.050,'https://images.pexels.com/photos/17576517/pexels-photo-17576517.jpeg?auto=compress&cs=tinysrgb&w=900',false,48),
      ('cuisine-3','cuisine','Casseroles inox - Lot de 4','قدور ستانلس - 4 قطع','Maison Noura Maison',189.000,149.000,85.050,'https://images.pexels.com/photos/28726706/pexels-photo-28726706.jpeg?auto=compress&cs=tinysrgb&w=900',false,48),
      ('cuisine-4','cuisine','Set ustensiles de cuisine','طقم أدوات مطبخ','Maison Noura Maison',69.000,null,31.050,'https://images.pexels.com/photos/187083/pexels-photo-187083.jpeg?auto=compress&cs=tinysrgb&w=900',false,49),
      ('linge-de-lit-3','linge-de-lit','Parure de lit - Beige','طقم سرير - بيج','Maison Noura Maison',159.000,129.000,71.550,'https://images.pexels.com/photos/35747339/pexels-photo-35747339.jpeg?auto=compress&cs=tinysrgb&w=900',false,49),
      ('linge-de-lit-4','linge-de-lit','Drap-housse coton','ملاءة مطاطية قطن','Maison Noura Maison',79.000,null,35.550,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,50),
      ('decoration-3','decoration','Vases décoratifs - Lot de 3','مزهريات ديكور - 3 قطع','Maison Noura Maison',89.000,69.000,40.050,'https://images.pexels.com/photos/6580571/pexels-photo-6580571.jpeg?auto=compress&cs=tinysrgb&w=900',false,50),
      ('decoration-4','decoration','Étagère déco - Vase & plante','رف ديكور - مزهرية ونبتة','Maison Noura Maison',75.000,null,33.750,'https://images.pexels.com/photos/5598427/pexels-photo-5598427.jpeg?auto=compress&cs=tinysrgb&w=900',false,51),
      ('salle-de-bain-3','salle-de-bain','Serviettes éponge - Blanc','مناشف قطنية - أبيض','Maison Noura Maison',69.000,55.000,31.050,'https://images.pexels.com/photos/3610006/pexels-photo-3610006.jpeg?auto=compress&cs=tinysrgb&w=900',false,51),
      ('salle-de-bain-4','salle-de-bain','Linge de bain - Lot de 4','مناشف حمام - 4 قطع','Maison Noura Maison',99.000,null,44.550,'https://images.pexels.com/photos/4404973/pexels-photo-4404973.jpeg?auto=compress&cs=tinysrgb&w=900',false,52)
    ) as t(slug, cat_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.cat_slug;
    continue when v_cat is null;
    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar, brand, price, promo_price, status, has_variants, is_featured, published_at)
    values (v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now() - ((random() * 90)::int || ' days')::interval)
    on conflict (id) do nothing;
    insert into public.product_private (product_id, purchase_price, internal_notes) values (v_pid, r.cost, 'Article de démonstration') on conflict (product_id) do nothing;
    insert into public.product_images (id, product_id, url, alt, position) values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0) on conflict (id) do nothing;
    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1) on conflict (id) do nothing;
    if not exists (select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial') then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;
