-- Rollback for 20261223090000_legal_policies_cms.sql
-- WARNING: Drops legal_policy_revisions and legal_policies data. Do NOT run in production without backup & approval.

begin;

drop function if exists public.legal_policy_restore(uuid, uuid, text);
drop function if exists public.legal_policy_publish(text, text, text, text, text, text);
drop function if exists public.legal_policy_has_placeholders(text);
drop table if exists public.legal_policy_revisions;
drop table if exists public.legal_policies;

commit;
