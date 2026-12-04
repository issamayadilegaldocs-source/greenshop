-- 0140: remember the month a budget alert was sent, so the owner gets one e-mail per month (cahier des
-- charges V2 §21.2). Server-only: the column stays under the existing ai_provider_settings lock.
alter table public.ai_provider_settings
  add column if not exists budget_alert_month text check (budget_alert_month ~ '^[0-9]{4}-[0-9]{2}$');
