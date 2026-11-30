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
      -- slug, root category slug, name_fr, name_ar, brand, price, promo, cost, image, featured, stock
      ('robe-longue-fluide-sable','femme','Robe longue fluide - Sable','فستان طويل انسيابي - رملي','Atelier Soleil',129.000,99.000,52.000,'/demo/robe-ete-fleurie.jpg',true,24),
      ('chemise-lin-femme-ecru','femme','Chemise en lin - Écru','قميص كتان - عاجي','Atelier Soleil',89.000,null,36.000,'/demo/chemise-lin.jpg',false,30),
      ('sweat-capuche-femme-gris','femme','Sweat à capuche oversize - Gris','سويت بقبعة واسعة - رمادي','Urban Lab',79.000,59.000,31.000,'/demo/sweat-capuche.jpg',true,40),
      ('tshirt-coton-bio-femme','femme','T-shirt en coton bio - Blanc','تيشرت قطن عضوي - أبيض','Urban Lab',39.000,null,14.000,'/demo/tshirt-coton-bio.jpg',false,60),
      ('sweat-capuche-homme-noir','homme','Sweat à capuche essentiel - Noir','سويت بقبعة أساسي - أسود','Urban Lab',89.000,69.000,34.000,'/demo/sweat-capuche.jpg',true,35),
      ('tshirt-coton-bio-homme','homme','T-shirt en coton bio - Gris chiné','تيشرت قطن عضوي - رمادي','Urban Lab',45.000,35.000,16.000,'/demo/tshirt-coton-bio.jpg',false,50),
      ('chemise-lin-homme-sauge','homme','Chemise en lin - Sauge','قميص كتان - أخضر مريمية','Atelier Soleil',99.000,null,40.000,'/demo/chemise-lin.jpg',false,28),
      ('tshirt-enfant-coton-bio','enfants','T-shirt enfant coton bio','تيشرت أطفال قطن عضوي','Petit Nuage',29.000,24.000,10.000,'/demo/tshirt-coton-bio.jpg',false,45),
      ('sweat-enfant-capuche','enfants','Sweat enfant à capuche','سويت أطفال بقبعة','Petit Nuage',55.000,null,21.000,'/demo/sweat-capuche.jpg',true,32),
      ('coffret-soin-eclat','beaute','Coffret soin éclat - 3 pièces','طقم عناية بالإشراق - 3 قطع','Maison Noura Beauté',119.000,89.000,45.000,'/demo/ecouteurs-sans-fil.jpg',true,25),
      ('lampe-table-douce-lumiere','maison','Lampe de table lumière douce','مصباح طاولة بإضاءة هادئة','Maison Noura Maison',119.000,95.000,52.000,'/demo/lampe-table.jpg',true,18),
      ('mugs-gres-duo-naturel','maison','Duo de mugs en grès - Naturel','طقم كوبين من الخزف - طبيعي','Maison Noura Maison',54.000,44.000,22.000,'/demo/mugs-ceramique.jpg',false,40)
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
