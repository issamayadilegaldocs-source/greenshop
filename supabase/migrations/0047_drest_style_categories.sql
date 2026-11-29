-- Top-level categories in the Femme / Homme / Enfants / Beauté / Maison layout.
-- Additive only: existing categories and their products are untouched.
insert into public.categories (parent_id, name_fr, name_ar, slug, display_order, is_active)
values
  (null, 'Femme',   'نساء',    'femme',   1, true),
  (null, 'Homme',   'رجال',    'homme',   2, true),
  (null, 'Enfants', 'أطفال',   'enfants', 3, true),
  (null, 'Beauté',  'جمال',    'beaute',  4, true),
  (null, 'Maison',  'المنزل',  'maison',  5, true)
on conflict (slug) do nothing;
