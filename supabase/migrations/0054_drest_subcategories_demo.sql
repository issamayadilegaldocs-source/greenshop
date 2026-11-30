-- Drest-style sub-categories (Femme / Homme / Enfants / Beauté / Maison) with demo articles.
-- Additive and idempotent. Images: local /demo files or Pexels URLs (demo data only).
insert into public.categories (id, parent_id, name_fr, name_ar, slug, image_url, display_order, is_active)
select md5('cat-' || v.slug)::uuid, p.id, v.name_fr, v.name_ar, v.slug, v.image, v.ord, true
from (values
  ('femme','vetements-femme','Vêtements','ملابس','/demo/robe-ete-fleurie.jpg',1),
  ('femme','pantalons-jeans-femme','Pantalons & Jeans','بناطيل وجينز','https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('femme','chaussures-femme','Chaussures','أحذية','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('femme','montres-femme','Montres','ساعات','https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('femme','sport-femme','Sport','رياضة','https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',5),
  ('femme','lingerie','Lingerie','ملابس داخلية','https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',6),
  ('femme','parfums-femme','Parfums','عطور','https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',7),
  ('femme','accessoires-femme','Accessoires','إكسسوارات','https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',8),
  ('homme','vetements-homme','Vêtements','ملابس','/demo/sweat-capuche.jpg',1),
  ('homme','pantalons-jeans-homme','Pantalons & Jeans','بناطيل وجينز','https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('homme','chaussures-homme','Chaussures','أحذية','https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('homme','montres-homme','Montres','ساعات','https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('homme','sport-homme','Sport','رياضة','https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',5),
  ('homme','parfums-homme','Parfums','عطور','https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',6),
  ('homme','accessoires-homme','Accessoires','إكسسوارات','https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',7),
  ('enfants','vetements-enfants','Vêtements','ملابس','https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('enfants','chaussures-enfants','Chaussures','أحذية','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('enfants','jouets','Jouets','ألعاب','https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('beaute','maquillage','Maquillage','مكياج','https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('beaute','soins-visage','Soins du visage','العناية بالوجه','https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('beaute','parfums-beaute','Parfums','عطور','https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('beaute','cheveux','Cheveux','الشعر','https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('maison','cuisine','Cuisine','المطبخ','https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('maison','linge-de-lit','Linge de lit','مفروشات','https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('maison','decoration','Décoration','ديكور','https://images.pexels.com/photos/14715785/pexels-photo-14715785.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('maison','salle-de-bain','Salle de bain','الحمام','https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',4)
) as v(root_slug, slug, name_fr, name_ar, image, ord)
join public.categories p on p.slug = v.root_slug
on conflict (slug) do nothing;

do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      ('vetements-femme-1','vetements-femme','Robe fleurie d''été','فستان صيفي مزهر','Atelier Soleil',119.000,89.000,53.550,'/demo/robe-ete-fleurie.jpg',true,24),
      ('vetements-femme-2','vetements-femme','Blouse en lin - Écru','بلوزة كتان - عاجي','Atelier Soleil',79.000,null,35.550,'/demo/robe-ete-fleurie.jpg',false,25),
      ('pantalons-jeans-femme-1','pantalons-jeans-femme','Jean mom taille haute','جينز مرتفع الخصر','Urban Lab',109.000,85.000,49.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('pantalons-jeans-femme-2','pantalons-jeans-femme','Pantalon large fluide','بنطلون واسع انسيابي','Urban Lab',95.000,null,42.750,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-femme-1','chaussures-femme','Baskets blanches classiques','حذاء رياضي أبيض كلاسيكي','Urban Lab',139.000,109.000,62.550,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('chaussures-femme-2','chaussures-femme','Baskets plateforme','حذاء رياضي بنعل مرتفع','Urban Lab',149.000,null,67.050,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('montres-femme-1','montres-femme','Montre bracelet acier - Argent','ساعة بسوار فولاذي - فضي','Chrono Tunis',229.000,179.000,103.050,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('montres-femme-2','montres-femme','Montre élégante - Doré','ساعة أنيقة - ذهبي','Chrono Tunis',249.000,null,112.050,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('sport-femme-1','sport-femme','Legging sport taille haute','ليجين رياضي مرتفع الخصر','Active Lab',69.000,49.000,31.050,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',true,36),
      ('sport-femme-2','sport-femme','Brassière de sport','صدرية رياضية','Active Lab',45.000,null,20.250,'https://images.pexels.com/photos/11117152/pexels-photo-11117152.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('lingerie-1','lingerie','Ensemble dentelle - Blanc','طقم دانتيل - أبيض','Douceur',89.000,69.000,40.050,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',true,39),
      ('lingerie-2','lingerie','Nuisette satin','قميص نوم ساتان','Douceur',79.000,null,35.550,'https://images.pexels.com/photos/9132316/pexels-photo-9132316.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('parfums-femme-1','parfums-femme','Eau de parfum Rose - 50 ml','عطر الورد - 50 مل','Maison Noura Beauté',169.000,129.000,76.050,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',true,42),
      ('parfums-femme-2','parfums-femme','Eau de parfum Vanille - 100 ml','عطر الفانيلا - 100 مل','Maison Noura Beauté',219.000,null,98.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('accessoires-femme-1','accessoires-femme','Lunettes de soleil papillon','نظارات شمسية فراشة','Atelier Soleil',59.000,45.000,26.550,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',true,45),
      ('accessoires-femme-2','accessoires-femme','Foulard en soie - Imprimé','وشاح حرير مطبوع','Atelier Soleil',49.000,null,22.050,'https://images.pexels.com/photos/2986445/pexels-photo-2986445.jpeg?auto=compress&cs=tinysrgb&w=900',false,46),
      ('vetements-homme-1','vetements-homme','Sweat à capuche - Gris','سويت بقبعة - رمادي','Urban Lab',89.000,69.000,40.050,'/demo/sweat-capuche.jpg',true,24),
      ('vetements-homme-2','vetements-homme','T-shirt coton - Blanc','تيشرت قطن - أبيض','Urban Lab',39.000,null,17.550,'/demo/sweat-capuche.jpg',false,25),
      ('pantalons-jeans-homme-1','pantalons-jeans-homme','Jean droit - Bleu brut','جينز مستقيم - أزرق','Urban Lab',109.000,85.000,49.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('pantalons-jeans-homme-2','pantalons-jeans-homme','Chino - Beige','بنطلون شينو - بيج','Urban Lab',89.000,null,40.050,'https://images.pexels.com/photos/6764143/pexels-photo-6764143.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('chaussures-homme-1','chaussures-homme','Chaussures cuir - Marron','حذاء جلد - بني','Chrono Tunis',189.000,149.000,85.050,'https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('chaussures-homme-2','chaussures-homme','Baskets urbaines - Blanc','حذاء رياضي - أبيض','Urban Lab',139.000,null,62.550,'https://images.pexels.com/photos/293406/pexels-photo-293406.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('montres-homme-1','montres-homme','Chronographe acier - Argent','كرونوغراف فولاذي - فضي','Chrono Tunis',289.000,229.000,130.050,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('montres-homme-2','montres-homme','Montre classique - Noir','ساعة كلاسيكية - أسود','Chrono Tunis',199.000,null,89.550,'https://images.pexels.com/photos/190819/pexels-photo-190819.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('sport-homme-1','sport-homme','Baskets running','حذاء جري','Active Lab',159.000,119.000,71.550,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',true,36),
      ('sport-homme-2','sport-homme','Short de sport','شورت رياضي','Active Lab',45.000,null,20.250,'https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',false,37),
      ('parfums-homme-1','parfums-homme','Eau de parfum Bois - 100 ml','عطر الخشب - 100 مل','Maison Noura Beauté',199.000,159.000,89.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',true,39),
      ('parfums-homme-2','parfums-homme','Eau de toilette Frais - 50 ml','ماء تواليت منعش - 50 مل','Maison Noura Beauté',119.000,null,53.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,40),
      ('accessoires-homme-1','accessoires-homme','Ceinture cuir - Noir','حزام جلد - أسود','Chrono Tunis',59.000,45.000,26.550,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',true,42),
      ('accessoires-homme-2','accessoires-homme','Lunettes de soleil aviateur','نظارات شمسية طيار','Chrono Tunis',69.000,null,31.050,'https://images.pexels.com/photos/28719728/pexels-photo-28719728.jpeg?auto=compress&cs=tinysrgb&w=900',false,43),
      ('vetements-enfants-1','vetements-enfants','Ensemble jogging enfant - Bleu','طقم رياضي للأطفال - أزرق','Petit Nuage',59.000,45.000,26.550,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',true,24),
      ('vetements-enfants-2','vetements-enfants','Robe fillette - Bleu','فستان بنات - أزرق','Petit Nuage',49.000,null,22.050,'https://images.pexels.com/photos/34043977/pexels-photo-34043977.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
      ('chaussures-enfants-1','chaussures-enfants','Baskets enfant - Blanc','حذاء رياضي للأطفال - أبيض','Petit Nuage',69.000,55.000,31.050,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('chaussures-enfants-2','chaussures-enfants','Sandales enfant','صندل للأطفال','Petit Nuage',39.000,null,17.550,'https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('jouets-1','jouets','Animaux en bois - Set de 12','حيوانات خشبية - 12 قطعة','Petit Nuage',49.000,39.000,22.050,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('jouets-2','jouets','Cubes de construction en bois','مكعبات بناء خشبية','Petit Nuage',59.000,null,26.550,'https://images.pexels.com/photos/3662945/pexels-photo-3662945.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('maquillage-1','maquillage','Palette de fards - Terre','باليت ظلال - ترابي','Maison Noura Beauté',69.000,49.000,31.050,'https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',true,24),
      ('maquillage-2','maquillage','Rouge à lèvres mat - Rose','أحمر شفاه مطفي - وردي','Maison Noura Beauté',29.000,null,13.050,'https://images.pexels.com/photos/1340925/pexels-photo-1340925.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
      ('soins-visage-1','soins-visage','Crème hydratante - 50 ml','كريم مرطب - 50 مل','Maison Noura Beauté',59.000,45.000,26.550,'https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('soins-visage-2','soins-visage','Sérum éclat vitamine C','سيروم الإشراق فيتامين C','Maison Noura Beauté',79.000,null,35.550,'https://images.pexels.com/photos/7795687/pexels-photo-7795687.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('parfums-beaute-1','parfums-beaute','Coffret parfum - 3 miniatures','علبة عطور - 3 عبوات صغيرة','Maison Noura Beauté',149.000,119.000,67.050,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('parfums-beaute-2','parfums-beaute','Brume parfumée Fleurs','بخاخ معطر بالأزهار','Maison Noura Beauté',39.000,null,17.550,'https://images.pexels.com/photos/16722477/pexels-photo-16722477.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('cheveux-1','cheveux','Shampoing & après-shampoing','شامبو وبلسم','Maison Noura Beauté',49.000,39.000,22.050,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('cheveux-2','cheveux','Masque capillaire nourrissant','ماسك مغذي للشعر','Maison Noura Beauté',35.000,null,15.750,'https://images.pexels.com/photos/13573918/pexels-photo-13573918.jpeg?auto=compress&cs=tinysrgb&w=900',false,34),
      ('cuisine-1','cuisine','Batterie de cuisine inox - 8 pièces','طقم أواني ستانلس - 8 قطع','Maison Noura Maison',289.000,229.000,130.050,'https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',true,24),
      ('cuisine-2','cuisine','Set de poêles antiadhésives','طقم مقالي غير لاصقة','Maison Noura Maison',129.000,null,58.050,'https://images.pexels.com/photos/30981355/pexels-photo-30981355.jpeg?auto=compress&cs=tinysrgb&w=900',false,25),
      ('linge-de-lit-1','linge-de-lit','Parure de lit coton - Beige','طقم سرير قطن - بيج','Maison Noura Maison',149.000,119.000,67.050,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',true,27),
      ('linge-de-lit-2','linge-de-lit','Housse de couette - Blanc','غطاء لحاف - أبيض','Maison Noura Maison',99.000,null,44.550,'https://images.pexels.com/photos/4108801/pexels-photo-4108801.jpeg?auto=compress&cs=tinysrgb&w=900',false,28),
      ('decoration-1','decoration','Vase céramique - Blanc','مزهرية خزف - أبيض','Maison Noura Maison',59.000,45.000,26.550,'https://images.pexels.com/photos/14715785/pexels-photo-14715785.jpeg?auto=compress&cs=tinysrgb&w=900',true,30),
      ('decoration-2','decoration','Coussins déco - Lot de 2','وسادات ديكور - 2 قطع','Maison Noura Maison',55.000,null,24.750,'https://images.pexels.com/photos/14715785/pexels-photo-14715785.jpeg?auto=compress&cs=tinysrgb&w=900',false,31),
      ('salle-de-bain-1','salle-de-bain','Serviettes de bain - Lot de 3','مناشف حمام - 3 قطع','Maison Noura Maison',79.000,59.000,35.550,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',true,33),
      ('salle-de-bain-2','salle-de-bain','Tapis de bain antidérapant','سجادة حمام مانعة للانزلاق','Maison Noura Maison',35.000,null,15.750,'https://images.pexels.com/photos/4404976/pexels-photo-4404976.jpeg?auto=compress&cs=tinysrgb&w=900',false,34)
    ) as t(slug, cat_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.cat_slug;
    continue when v_cat is null;

    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, promo_price, status, has_variants, is_featured, published_at
    ) values (
      v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.name_fr || E'.\n\nQualité soignée, livraison partout en Tunisie et paiement à la réception.',
      r.name_ar || E'.\n\nجودة عالية، توصيل لكامل تونس والدفع عند الاستلام.',
      r.brand, r.price, r.promo, 'published', false, r.featured, now()
    ) on conflict (id) do nothing;

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, r.cost, 'Article de démonstration')
    on conflict (product_id) do nothing;

    insert into public.product_images (id, product_id, url, alt, position)
    values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0)
    on conflict (id) do nothing;

    v_vid := md5('variant-' || r.slug)::uuid;
    insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
    values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 8)) || '-DEF', r.price, r.promo, true, true, 1)
    on conflict (id) do nothing;

    if not exists (
      select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial'
    ) then
      perform public._move_stock(v_vid, null, 'available', r.stock, 'initial', 'Stock initial — démo', null, null, null);
    end if;
  end loop;
end
$seed$;
