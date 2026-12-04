-- 0143: the fixed "Liens utiles" footer links become editable rows (cahier des charges V2 §5.2).
-- Seeded once, only when no footer link exists yet, so an owner's edits are never overwritten.
insert into public.nav_links (location, label_fr, label_ar, href, display_order)
select v.location, v.label_fr, v.label_ar, v.href, v.ord
from (values
  ('footer', 'Retours & Échanges', 'الإرجاع والاستبدال', '/livraison-retours', 1),
  ('footer', 'Livraison à domicile', 'التوصيل إلى المنزل', '/livraison-retours', 2),
  ('footer', 'Mon compte & mes commandes', 'حسابي وطلبياتي', '/my-orders', 3),
  ('footer', 'Conditions générales de vente', 'الشروط العامة للبيع', '/cgv', 4)
) as v(location, label_fr, label_ar, href, ord)
where not exists (select 1 from public.nav_links where location = 'footer');
