-- 0087: fit information on apparel product pages. Defines "Coupe" and "Mannequin" on the fashion
-- roots (sub-categories inherit them). Definitions only: staff fill the real values per product,
-- and the storefront shows nothing until they do. Safe to run twice.

insert into public.category_attributes (category_id, code, name_fr, name_ar, type, display_order)
select c.id, a.code, a.name_fr, a.name_ar, a.type::public.attribute_type, a.position
from public.categories c
cross join (values
  ('coupe_taille', 'Coupe', 'القصة', 'dropdown', 90),
  ('mannequin', 'Mannequin', 'العارض', 'text', 91)
) as a(code, name_fr, name_ar, type, position)
where c.parent_id is null and c.slug in ('femme', 'homme', 'enfants')
on conflict (category_id, code) do nothing;

insert into public.category_attribute_options (attribute_id, value, label_fr, label_ar, display_order)
select ca.id, o.value, o.label_fr, o.label_ar, o.position
from public.category_attributes ca
join public.categories c on c.id = ca.category_id
cross join (values
  ('tres_petit', 'Très petit', 'صغير جداً', 1),
  ('petit', 'Taille petit', 'صغير', 2),
  ('normal', 'Taille normalement', 'مقاس عادي', 3),
  ('grand', 'Taille grand', 'كبير', 4),
  ('tres_grand', 'Très grand', 'كبير جداً', 5)
) as o(value, label_fr, label_ar, position)
where ca.code = 'coupe_taille' and c.parent_id is null and c.slug in ('femme', 'homme', 'enfants')
on conflict (attribute_id, value) do nothing;
