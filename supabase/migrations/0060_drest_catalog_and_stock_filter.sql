-- 0058: In-stock filter in search_products + drest.tn footwear subcategories, attributes & baskets-femme articles.
-- Additive and idempotent.

drop function if exists public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean);

create or replace function public.search_products(
  _q text default null,
  _category_id uuid default null,
  _filters jsonb default '{}'::jsonb,
  _sort text default 'relevance',
  _limit int default 24,
  _offset int default 0,
  _min_price numeric default null,
  _max_price numeric default null,
  _brands text[] default null,
  _on_sale boolean default false,
  _in_stock boolean default false
) returns table (product_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  with recursive category_tree as (
    select c.id
    from public.categories c
    where c.id = _category_id
    union all
    select c.id
    from public.categories c
    join category_tree t on c.parent_id = t.id
  ),
  base as (
    select
      p.id,
      p.category_id,
      p.name_fr,
      p.name_ar,
      p.sku,
      p.brand,
      p.price,
      p.promo_price,
      p.is_featured,
      p.rating_avg,
      p.rating_count,
      p.created_at,
      coalesce(p.published_at, p.created_at) as listed_at,
      coalesce(vp.min_variant_price, coalesce(p.promo_price, p.price)) as effective_price,
      coalesce(sold.total, 0)::bigint as sold,
      lower(btrim(coalesce(_q, ''))) as q_key,
      case
        when coalesce(nullif(btrim(_sort), ''), 'relevance') in
             ('relevance', 'new', 'price_asc', 'price_desc', 'popular', 'rating')
          then coalesce(nullif(btrim(_sort), ''), 'relevance')
        else 'relevance'
      end as sort_key
    from public.products p
    left join lateral (
      select min(coalesce(v.promo_price, v.price)) as min_variant_price
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ) vp on true
    left join lateral (
      select sum(oi.quantity) as total
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p.id
        and o.status not in ('cancelled', 'returned')
    ) sold on true
    where p.status = 'published'
      and (p.seller_id is null or exists (
        select 1 from public.seller_profiles sp
        where sp.id = p.seller_id and sp.status = 'approved'
      ))
  ),
  matched as (
    select b.*
    from base b
    where (_category_id is null or b.category_id in (select id from category_tree))
      and (
        b.q_key = ''
        or position(b.q_key in lower(b.name_fr)) > 0
        or position(b.q_key in lower(coalesce(b.name_ar, ''))) > 0
        or position(b.q_key in lower(b.sku)) > 0
        or position(b.q_key in lower(coalesce(b.brand, ''))) > 0
      )
      and (_min_price is null or b.effective_price >= _min_price)
      and (_max_price is null or b.effective_price <= _max_price)
      and (_brands is null or cardinality(_brands) = 0 or b.brand = any(_brands))
      and (not coalesce(_on_sale, false) or (b.promo_price is not null and b.promo_price < b.price))
      and (not coalesce(_in_stock, false) or exists (
        select 1
        from public.product_variants pv
        join public.inventory inv on inv.variant_id = pv.id
        where pv.product_id = b.id
          and pv.is_active
          and inv.available > 0
      ))
      and not exists (
        select 1
        from jsonb_each(
          case
            when jsonb_typeof(coalesce(_filters, '{}'::jsonb)) = 'object'
              then coalesce(_filters, '{}'::jsonb)
            else '{}'::jsonb
          end
        ) f
        where jsonb_typeof(f.value) = 'array'
          and jsonb_array_length(f.value) > 0
          and not exists (
            select 1
            from public.product_attribute_values pav
            where pav.product_id = b.id
              and pav.attribute_id::text = f.key
              and pav.option_id::text in (select jsonb_array_elements_text(f.value))
            union all
            select 1
            from public.variant_attribute_values vav
            join public.product_variants pv on pv.id = vav.variant_id
            where pv.product_id = b.id
              and pv.is_active
              and vav.attribute_id::text = f.key
              and vav.option_id::text in (select jsonb_array_elements_text(f.value))
          )
      )
  ),
  ranked as (
    select
      m.*,
      count(*) over () as total,
      case
        when m.q_key = '' then 0
        when lower(m.name_fr) = m.q_key
          or lower(coalesce(m.name_ar, '')) = m.q_key
          or lower(m.sku) = m.q_key then 0
        when starts_with(lower(m.name_fr), m.q_key)
          or starts_with(lower(coalesce(m.name_ar, '')), m.q_key) then 1
        when starts_with(lower(coalesce(m.brand, '')), m.q_key) then 2
        else 3
      end as match_rank
    from matched m
  )
  select r.id as product_id, r.total
  from ranked r
  order by
    case when r.sort_key = 'relevance' then r.match_rank end asc nulls last,
    case when r.sort_key = 'new' then r.listed_at end desc nulls last,
    case when r.sort_key = 'price_asc' then r.effective_price end asc nulls last,
    case when r.sort_key = 'price_desc' then r.effective_price end desc nulls last,
    case when r.sort_key = 'popular' then r.sold end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_avg end desc nulls last,
    case when r.sort_key = 'rating' then r.rating_count end desc nulls last,
    r.is_featured desc,
    r.listed_at desc nulls last,
    r.created_at desc,
    r.id asc
  limit least(greatest(coalesce(_limit, 24), 0), 500)
  offset greatest(coalesce(_offset, 0), 0)
$$;
revoke all on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean, boolean) from public, anon;
grant execute on function public.search_products(text, uuid, jsonb, text, int, int, numeric, numeric, text[], boolean, boolean) to anon, authenticated;

-- Footwear subcategories under chaussures-femme matching drest.tn
insert into public.categories (id, parent_id, name_fr, name_ar, slug, image_url, display_order, is_active)
select md5('cat-' || v.slug)::uuid, p.id, v.name_fr, v.name_ar, v.slug, v.image, v.ord, true
from (values
  ('ballerines-femme','Ballerines Femme','باليرينا نسائية','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',1),
  ('baskets-femme','Baskets Femme','أحذية رياضية نسائية','https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',2),
  ('bottes-et-bottines-femme','Bottes & Bottines Femme','أحذية طويلة وكاحل نسائية','https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',3),
  ('bottines-femme','Bottines Femme','أحذية كاحل نسائية','https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',4),
  ('claquettes-et-tongs-femme','Claquettes & Tongs Femme','شباشب نسائية','https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',5),
  ('escarpins-femme','Escarpins Femme','أحذية بكعب عالي نسائية','https://images.pexels.com/photos/11946032/pexels-photo-11946032.jpeg?auto=compress&cs=tinysrgb&w=900',6),
  ('espadrilles-femme','Espadrilles Femme','إسبادريل نسائية','https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',7),
  ('mocassins-femme','Mocassins Femme','موكاسان نسائية','https://images.pexels.com/photos/186035/pexels-photo-186035.jpeg?auto=compress&cs=tinysrgb&w=900',8),
  ('mules-et-sabots-femme','Mules & Sabots Femme','ميول نسائية','https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',9),
  ('sandales-femme','Sandales Femme','صنادل نسائية','https://images.pexels.com/photos/134064/pexels-photo-134064.jpeg?auto=compress&cs=tinysrgb&w=900',10)
) as v(slug, name_fr, name_ar, image, ord)
join public.categories p on p.slug = 'chaussures-femme'
on conflict (slug) do nothing;

-- Filterable & variant attributes on chaussures-femme (inherited by all subcategories)
do $attrs$
declare
  v_cat uuid;
  v_size_attr uuid;
  v_color_attr uuid;
  v_opt uuid;
  v_pid uuid;
  v_vid uuid;
  v_sz text;
  v_col_id uuid;
  r record;
  sz record;
begin
  select id into v_cat from public.categories where slug = 'chaussures-femme';
  if v_cat is null then return; end if;

  insert into public.category_attributes (id, category_id, code, name_fr, name_ar, type, is_filterable, is_variant, display_order)
  values
    (md5('attr-chaussures-pointure')::uuid, v_cat, 'pointure', 'Taille / Pointure', 'المقاس', 'dropdown', true, true, 1),
    (md5('attr-chaussures-couleur')::uuid, v_cat, 'couleur', 'Couleur', 'اللون', 'color', true, true, 2)
  on conflict (category_id, code) do nothing;

  select id into v_size_attr from public.category_attributes where category_id = v_cat and code = 'pointure';
  select id into v_color_attr from public.category_attributes where category_id = v_cat and code = 'couleur';

  for sz in
    select * from (values
      ('36','36','36',1),('37','37','37',2),('38','38','38',3),('39','39','39',4),('40','40','40',5),('41','41','41',6)
    ) as t(val, fr, ar, ord)
  loop
    insert into public.category_attribute_options (id, attribute_id, value, label_fr, label_ar, display_order)
    values (md5('opt-pointure-' || sz.val)::uuid, v_size_attr, sz.val, sz.fr, sz.ar, sz.ord)
    on conflict (attribute_id, value) do nothing;
  end loop;

  for sz in
    select * from (values
      ('noir','Noir','أسود','#111111',1),
      ('blanc','Blanc','أبيض','#ffffff',2),
      ('ivoire','Ivoire','عاجي','#f3efe6',3),
      ('beige','Beige','بيج','#d6c2a8',4),
      ('rose','Rose','وردي','#e598a6',5)
    ) as t(val, fr, ar, hex, ord)
  loop
    insert into public.category_attribute_options (id, attribute_id, value, label_fr, label_ar, color_hex, display_order)
    values (md5('opt-couleur-' || sz.val)::uuid, v_color_attr, sz.val, sz.fr, sz.ar, sz.hex, sz.ord)
    on conflict (attribute_id, value) do nothing;
  end loop;

  select id into v_cat from public.categories where slug = 'baskets-femme';
  if v_cat is null then return; end if;

  for r in
    select * from (values
      ('baskets-femme-strass-noir','Baskets femme à strass P26-G1256 - Noir','حذاء رياضي نسائي مرصع - أسود','Seaside',109.900,54.950,42.000,'noir','https://images.pexels.com/photos/10726876/pexels-photo-10726876.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Ces baskets femme à strass apportent une touche glamour à toutes vos tenues. Leur finition scintillante capte la lumière à chaque pas, tandis que leur semelle épaisse assure un confort optimal au quotidien. Parfaites pour dynamiser un look casual chic avec élégance.',
       'يضفي هذا الحذاء الرياضي النسائي المرصع لمسة أناقة على جميع إطلالاتك، مع نعل سميك مريح للارتداء اليومي طوال اليوم.',true),
      ('baskets-daim-monogram-ivoire','Baskets en daim monogramme - Ivoire','حذاء رياضي من الشمواه - عاجي','Urban Lab',249.000,219.000,115.000,'ivoire','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Confectionnées en daim souple avec empiècements contrastants, ces baskets femme associent allure sportive et finitions soignées. Doublure respirante et semelle extérieure en caoutchouc adhérent pour un confort durable.',
       'مصنوع من الشمواه الناعم بتفاصيل متناسقة ونعل مطاطي مريح وثابت للاستخدام اليومي.',true),
      ('baskets-course-cuir-noir-rose','Baskets de course décontractées en cuir - Noir/Rose','حذاء جري جلد كاجوال - أسود ووردي','Active Lab',229.000,199.000,104.000,'rose','https://images.pexels.com/photos/12628400/pexels-photo-12628400.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Alliez maintien et légèreté avec ces baskets de course en cuir souple rehaussées de touches pastel. Semelle intermédiaire amortissante conçue pour vous accompagner toute la journée en ville.',
       'يجمع بين الخفة والثبات بجلد ناعم ولمسات عصرية مع نعل مبطن يمتص الصدمات.',false),
      ('baskets-plateforme-beige','Baskets plateforme minimalistes - Beige','حذاء رياضي بنعل مرتفع - بيج','Atelier Soleil',169.000,139.000,74.000,'beige','https://images.pexels.com/photos/7034913/pexels-photo-7034913.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Ligne épurée et semelle plateforme discrète pour allonger la silhouette sans compromis sur le confort. S''associe facilement avec un jean droit, un pantalon fluide ou une robe midi.',
       'تصميم أنيق بنعل مرتفع يمنحك طولاً وراحة مثالية مع الجينز أو الفساتين.',true),
      ('baskets-urbaines-blanches','Baskets urbaines intemporelles - Blanc','حذاء رياضي كلاسيكي - أبيض','Urban Lab',149.000,null,64.000,'blanc','https://images.pexels.com/photos/10497369/pexels-photo-10497369.jpeg?auto=compress&cs=tinysrgb&w=900',
       'Un essentiel du vestiaire féminin en similicuir lisse blanc facile d''entretien. Semelle cousue résistante et col rembourré pour un maintien parfait de la cheville.',
       'قطعة أساسية بتصميم كلاسيكي باللون الأبيض السهل التنسيق مع بطانة مريحة للكاحل.',false)
    ) as t(slug, name_fr, name_ar, brand, price, promo, cost, col_val, image, desc_fr, desc_ar, featured)
  loop
    v_pid := md5('product-' || r.slug)::uuid;
    insert into public.products (
      id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar,
      brand, price, promo_price, status, has_variants, is_featured, published_at
    ) values (
      v_pid, v_cat, r.name_fr, r.name_ar, r.slug, 'MN-' || upper(left(md5(r.slug), 8)),
      r.desc_fr, r.desc_ar, r.brand, r.price, r.promo, 'published', true, r.featured, now()
    ) on conflict (id) do nothing;

    insert into public.product_private (product_id, purchase_price, internal_notes)
    values (v_pid, r.cost, 'Catalogue Baskets Femme')
    on conflict (product_id) do nothing;

    insert into public.product_images (id, product_id, url, alt, position)
    values (md5('img-' || r.slug)::uuid, v_pid, r.image, r.name_fr, 0)
    on conflict (id) do nothing;

    select id into v_col_id from public.category_attribute_options where attribute_id = v_color_attr and value = r.col_val;

    foreach v_sz in array array['37','38','39','40']
    loop
      v_vid := md5('variant-' || r.slug || '-' || v_sz)::uuid;
      insert into public.product_variants (id, product_id, sku, price, promo_price, is_active, is_default, position)
      values (v_vid, v_pid, 'MN-' || upper(left(md5(r.slug), 6)) || '-' || v_sz, r.price, r.promo, true, v_sz = '38', v_sz::int - 36)
      on conflict (id) do nothing;

      select id into v_opt from public.category_attribute_options where attribute_id = v_size_attr and value = v_sz;
      if v_opt is not null then
        insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
        values (v_vid, v_size_attr, v_opt)
        on conflict (variant_id, attribute_id) do nothing;
      end if;
      if v_col_id is not null then
        insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
        values (v_vid, v_color_attr, v_col_id)
        on conflict (variant_id, attribute_id) do nothing;
      end if;

      if not exists (
        select 1 from public.inventory_movements where variant_id = v_vid and movement_type = 'initial'
      ) then
        perform public._move_stock(v_vid, null, 'available', 8, 'initial', 'Stock initial — démo', null, null, null);
      end if;
    end loop;
  end loop;
end
$attrs$;
