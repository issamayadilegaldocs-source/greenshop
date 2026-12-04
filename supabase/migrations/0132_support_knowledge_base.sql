-- 0132: internal knowledge base beside the reply templates (cahier des charges V2 §12.2). Both are
-- bilingual staff texts with the same access rules, so they share one table.
alter table public.support_reply_templates
  add column if not exists kind text not null default 'reply' check (kind in ('reply', 'article'));
