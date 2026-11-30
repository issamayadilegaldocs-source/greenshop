-- Replace the original local green-background demo photos (/demo/*.jpg) with type-matched
-- Pexels photos so old and new articles look consistent. Idempotent: only rows still on /demo/ change.
begin;

with src as (
  select pi.id as image_id, p.slug,
         regexp_replace(pi.url, '^/demo/(lifestyle/)?|\.jpg$', '', 'g') as key,
         row_number() over (partition by pi.url order by p.slug) as rn
  from public.product_images pi
  join public.products p on p.id = pi.product_id
  where pi.url like '/demo/%'
), pool(key, ids) as (values
  ('mugs-ceramique', array[4466240,8425188,6312177,1405761,593332]),
  ('casque-audio', array[3394651,3394650,3394653,3394666]),
  ('ecouteurs-sans-fil', array[17810098,7417547,14401717,16872630,33298188]),
  ('enceinte-bluetooth', array[31683433,374606,374067]),
  ('enceinte-brise-mini', array[31683433,374606,374067]),
  ('machine-espresso', array[30153455,8429813,36040629,20123607]),
  ('bouilloire-electrique', array[885452,15206538]),
  ('air-fryer', array[35285814,29461935]),
  ('friteuse-airpure', array[35285814,29461935]),
  ('lampe-table', array[1643280,6943990,8692912,4577650]),
  ('chemise-lin', array[10512915,17822242,26934505,1980103]),
  ('robe-ete-fleurie', array[15910518,30381007,9837257,8593796,17384016,18583742]),
  ('tshirt-coton-bio', array[9558898,806626]),
  ('sweat-capuche', array[10358665,7741187,7026775]),
  ('sweat-capuche-molleton', array[10358665,7741187,7026775])
), pick as (
  select s.image_id,
         coalesce(
           case s.slug
             when 'ceinture-cuir-tresse-nabeul' then 28719728
             when 'lunettes-soleil-sidi-bou' then 19269891
             when 'echarpe-cachemire-doux' then 17446261
             when 'coffret-soin-eclat' then 7795687
             when 'carafe-verres-artisanaux' then 8183769
             when 'blender-chauffant-pro-17l' then 12689255
             when 'parka-urbaine-tunis' then 7026775
             when 'sac-cabas-cuir-carthage' then 4339598
           end,
           p.ids[((s.rn - 1) % cardinality(p.ids))::int + 1]
         ) as pid
  from src s join pool p on p.key = s.key
)
update public.product_images pi
set url = 'https://images.pexels.com/photos/' || pick.pid || '/pexels-photo-' || pick.pid || '.jpeg?auto=compress&cs=tinysrgb&w=900'
from pick
where pi.id = pick.image_id and pick.pid is not null;

update public.categories c
set image_url = 'https://images.pexels.com/photos/' || m.pid || '/pexels-photo-' || m.pid || '.jpeg?auto=compress&cs=tinysrgb&w=900'
from (values
  ('robe-ete-fleurie', 15910518), ('chemise-lin', 10512915), ('sweat-capuche', 10358665),
  ('tshirt-coton-bio', 9558898), ('casque-audio', 3394651), ('enceinte-bluetooth', 31683433),
  ('machine-espresso', 30153455), ('air-fryer', 35285814), ('lampe-table', 1643280),
  ('mugs-ceramique', 4466240), ('ecouteurs-sans-fil', 17810098), ('bouilloire-electrique', 885452)
) as m(key, pid)
where c.image_url like '/demo/%'
  and regexp_replace(c.image_url, '^/demo/(lifestyle/)?|\.jpg$', '', 'g') = m.key;

commit;
