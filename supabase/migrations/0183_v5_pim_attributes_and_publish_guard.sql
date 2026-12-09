-- 0183: GreenShop V5 §6.2 & §6.4 — PIM Attribute Types (RANGE, DIMENSION, STRUCTURED),
-- Comparable flag, Schema versioning, and Required-Attribute Publish Guard.

-- 1. Extend attribute_type enum with V5 §6.2 types
alter type public.attribute_type add value if not exists 'range';
alter type public.attribute_type add value if not exists 'dimension';
alter type public.attribute_type add value if not exists 'structured';

-- 2. Add V5 §6.4 metadata columns on category_attributes
alter table public.category_attributes
  add column if not exists is_comparable boolean not null default false,
  add column if not exists validation_schema jsonb,
  add column if not exists definition_version integer not null default 1 check (definition_version >= 1);

-- 3. Support structured / range / dimension JSON values on product_attribute_values
alter table public.product_attribute_values
  add column if not exists value_json jsonb;

-- 4. Publish guard: prevent publishing a product when required category attributes are missing (V5 §6.4)
create or replace function public._guard_publish_required_attributes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_missing text[];
begin
  if new.status::text <> 'published' or new.category_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status::text = 'published' then
    return new;
  end if;

  select array_agg(ca.code order by ca.display_order, ca.code)
  into v_missing
  from public.category_attributes ca
  where ca.category_id = new.category_id
    and ca.is_required = true
    and not exists (
      select 1
      from public.product_attribute_values pav
      where pav.product_id = new.id
        and pav.attribute_id = ca.id
        and (
          pav.option_id is not null
          or nullif(btrim(coalesce(pav.value_text, '')), '') is not null
          or pav.value_number is not null
          or pav.value_boolean is not null
          or pav.value_date is not null
          or pav.value_json is not null
        )
    );

  if v_missing is not null and array_length(v_missing, 1) > 0 then
    raise exception 'missing_required_category_attributes:%', array_to_string(v_missing, ',');
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_publish_required_attributes on public.products;
create trigger trg_guard_publish_required_attributes
  before insert or update of status, category_id on public.products
  for each row
  execute function public._guard_publish_required_attributes();
