-- More demo articles (own SVG artwork in public/demo/products). Same shape as 0052.
-- Demo articles for the Femme / Homme / Enfants / Beauté / Maison root categories (see 0047).
-- Additive and idempotent: one default variant per product, stock via _move_stock.
do $seed$
declare
  r record;
  v_cat uuid;
  v_pid uuid;
  v_vid uuid;
begin
  for r in
    select * from (values
      ('robe-rouge-soiree','femme','Robe de soirée - Rouge','فستان سهرة - أحمر','Atelier Soleil',159.000,119.000,60.000,'/demo/products/robe-rouge.svg',true,20),
      ('sneakers-blanches-femme','femme','Sneakers blanches - Femme','حذاء رياضي أبيض - نسائي','Urban Lab',139.000,99.000,55.000,'/demo/products/sneakers-blanches.svg',true,35),
      ('sac-cuir-bandouliere','femme','Sac bandoulière en cuir','حقيبة جلدية بحمالة كتف','Atelier Soleil',189.000,149.000,80.000,'/demo/products/sac-cuir.svg',true,15),
      ('jean-slim-homme-bleu','homme','Jean slim - Bleu délavé','جينز سليم - أزرق','Urban Lab',99.000,79.000,38.000,'/demo/products/jean-slim.svg',false,40),
      ('montre-acier-homme','homme','Montre en acier - Argent','ساعة فولاذية - فضي','Chrono Tunis',249.000,199.000,110.000,'/demo/products/montre-acier.svg',true,12),
      ('baskets-sport-homme','homme','Baskets de sport - Rouge','حذاء رياضي - أحمر','Urban Lab',169.000,129.000,70.000,'/demo/products/baskets-sport.svg',false,30),
      ('combinaison-enfant-bleue','enfants','Combinaison enfant - Bleu','بذلة أطفال - أزرق','Petit Nuage',49.000,39.000,18.000,'/demo/products/combinaison-enfant.svg',false,36),
      ('parfum-ambre-50ml','beaute','Eau de parfum Ambre - 50 ml','عطر العنبر - 50 مل','Maison Noura Beauté',189.000,149.000,75.000,'/demo/products/parfum-ambre.svg',true,22),
      ('palette-maquillage-nude','beaute','Palette maquillage - Nude','باليت مكياج - نيود','Maison Noura Beauté',69.000,49.000,22.000,'/demo/products/palette-maquillage.svg',false,45),
      ('batterie-cuisine-11p','maison','Batterie de cuisine 11 pièces','طقم أواني طبخ 11 قطعة','Maison Noura Maison',245.000,189.000,110.000,'/demo/products/batterie-cuisine.svg',true,10),
      ('drap-housse-gaufre','maison','Drap-housse gaufré - Beige','ملاءة مطاطية بملمس مضلع - بيج','Maison Noura Maison',89.000,69.000,32.000,'/demo/products/drap-housse.svg',false,28),
      ('lot-coussins-deco','maison','Lot de 2 coussins déco - Sauge','طقم وسادتين ديكور - أخضر','Maison Noura Maison',59.000,45.000,20.000,'/demo/products/coussins-deco.svg',false,33)
    ) as t(slug, root_slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock)
  loop
    select id into v_cat from public.categories where slug = r.root_slug;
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
