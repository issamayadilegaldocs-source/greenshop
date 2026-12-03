-- 0089: fit feedback on reviews and a per-size measurements attribute.

alter table public.reviews
  add column if not exists size_label text check (size_label is null or length(size_label) <= 80),
  add column if not exists fit smallint check (fit is null or fit between -1 and 1);

-- The size shown on a review is what the author actually received, never what a client sends.
create or replace function public.set_review_size()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select coalesce(o2.label_fr, o2.value) into new.size_label
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.variant_attribute_values vav on vav.variant_id = oi.variant_id
  join public.category_attributes a on a.id = vav.attribute_id
  join public.category_attribute_options o2 on o2.id = vav.option_id
  where oi.product_id = new.product_id and o.user_id = new.user_id and o.status = 'delivered'
    and a.name_fr ~* '(taille|pointure)'
  order by o.created_at desc
  limit 1;
  return new;
end $$;
revoke all on function public.set_review_size() from public, anon, authenticated;

drop trigger if exists trg_reviews_size on public.reviews;
create trigger trg_reviews_size before insert or update on public.reviews
for each row execute function public.set_review_size();

-- "Mesures" = e.g. "S : poitrine 88 cm ; M : poitrine 92 cm". Definition only; staff fill it.
insert into public.category_attributes (category_id, code, name_fr, name_ar, type, display_order)
select c.id, 'mesures', 'Mesures', 'القياسات', 'text', 92
from public.categories c
where c.parent_id is null and c.slug in ('femme', 'homme', 'enfants')
on conflict (category_id, code) do nothing;
