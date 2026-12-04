-- 0136: choose which root categories appear in the header menu (cahier des charges V2 §5.2),
-- without hiding the category from the shop. Shown by default, as before.
alter table public.categories add column if not exists show_in_menu boolean not null default true;
