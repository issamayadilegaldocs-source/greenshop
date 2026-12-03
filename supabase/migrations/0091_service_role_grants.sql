-- 0091: the server key (service_role) could not read or write most tables created after the first
-- migrations: this project's default privileges no longer grant it. Photo search could not read the
-- OpenAI key, AI usage was not journalled and payment gateways could not read their credentials.
-- service_role is only used by server code; anon and authenticated are not touched.

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
