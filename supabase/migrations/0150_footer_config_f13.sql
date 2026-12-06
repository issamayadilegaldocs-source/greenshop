-- 0150: Lot 1 (F-13) — Configurable footer column labels, contact block & device visibility support.
-- Stores bilingual footer labels and contact info in store_settings.footer_config so non-technical
-- admins can edit every footer column heading, address, and opening hours without code changes.

alter table public.store_settings
  add column if not exists footer_config jsonb not null default '{}'::jsonb;
