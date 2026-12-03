-- 0080: journal of staff sign-ins and of price changes (cahier des charges §17).
-- Both go to audit_logs, so they appear in Paramètres > Journal d'audit.
-- Only successful sign-ins create a session: failed attempts stay in the Supabase Auth logs
-- (manual check sec_login_attempts). Customer sign-ins are not recorded (data minimisation).

create or replace function public._trg_log_staff_login()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb := to_jsonb(new);
begin
  if exists (select 1 from public.user_roles where user_id = new.user_id and role::text in ('admin', 'staff'))
     or exists (select 1 from public.user_rbac_roles where user_id = new.user_id) then
    insert into public.audit_logs (actor_id, actor_email, module, action, entity, entity_id, summary, details)
    values (
      new.user_id,
      (select email from public.profiles where id = new.user_id),
      'auth', 'login', 'session', v_row->>'id', 'Connexion au back-office',
      jsonb_build_object('ip', v_row->>'ip', 'user_agent', left(coalesce(v_row->>'user_agent', ''), 200))
    );
  end if;
  return new;
exception when others then
  -- A journal failure must never block a sign-in.
  return new;
end;
$$;
revoke all on function public._trg_log_staff_login() from public, anon, authenticated;

drop trigger if exists trg_log_staff_login on auth.sessions;
create trigger trg_log_staff_login
  after insert on auth.sessions
  for each row execute function public._trg_log_staff_login();

create or replace function public._trg_log_price_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (actor_id, actor_email, module, action, entity, entity_id, summary, details)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    'catalog', 'price.changed', tg_table_name, new.id::text,
    format('Prix %s : %s → %s (promo %s → %s)', coalesce(to_jsonb(new)->>'sku', new.id::text),
      old.price, new.price, coalesce(old.promo_price::text, '-'), coalesce(new.promo_price::text, '-')),
    jsonb_build_object('before', jsonb_build_object('price', old.price, 'promo_price', old.promo_price),
                       'after', jsonb_build_object('price', new.price, 'promo_price', new.promo_price))
  );
  return new;
end;
$$;
revoke all on function public._trg_log_price_change() from public, anon, authenticated;

drop trigger if exists trg_log_price_change on public.products;
create trigger trg_log_price_change
  after update of price, promo_price on public.products
  for each row when (old.price is distinct from new.price or old.promo_price is distinct from new.promo_price)
  execute function public._trg_log_price_change();
drop trigger if exists trg_log_price_change on public.product_variants;
create trigger trg_log_price_change
  after update of price, promo_price on public.product_variants
  for each row when (old.price is distinct from new.price or old.promo_price is distinct from new.promo_price)
  execute function public._trg_log_price_change();
